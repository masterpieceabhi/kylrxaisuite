/**
 * "Try Now": a visitor gets a demo Onn HR company in one step.
 *
 *   startTry    the visitor gives a name, a work email and a country (US or CA). Nothing is created except a
 *               pending request. A verification link goes to that address only, and the answer is the same whether
 *               or not the address already has an account (so the form cannot be used to find accounts).
 *   verifyTry   the link is clicked. A demo company is built from the template below: an owner (the visitor, who sets
 *               a PIN through the usual set-up link) plus fake managers and staff with job titles. The demo is marked
 *               demo, sends no notices, and expires after DEMO_DAYS.
 *
 * Demo staff have no sign-in. Only the owner can sign in. Expired demos are not removed yet (see the sweeper note in
 * the release notes): they stay until a later clean-up job deletes them.
 */
const crypto = require('crypto');
const { admin, rawCollection } = require('../config/firebase');
const { getCountryConfig } = require('../country-config');
const L = require('./access-link-rules');
const logger = require('../utils/logger');

const DEMO_DAYS = 14;
const REQUEST_HOURS = 24;
const COUNTRIES = ['US', 'CA'];
const REQUESTS = 'try_requests';
const appUrl = () => String(process.env.APP_URL || 'https://app.onnhr.com').replace(/\/+$/, '');
const exists = (snap) => (typeof snap.exists === 'function' ? snap.exists() : snap.exists);
const clip = (s, n) => String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);

/* Business types a visitor can pick. Each has its own job titles and a manager for the floor, so the demo looks like
   their business. "Other" uses a generic team. Titles are suggestions: every one is editable in the demo. */
const BUSINESS_TYPES = {
    retail: { label: 'Retail or café', managers: ['Store Manager', 'Shift Lead'], staff: ['Cashier', 'Stock Associate', 'Barista', 'Sales Associate'] },
    restaurant: { label: 'Restaurant or bar', managers: ['General Manager', 'Shift Supervisor'], staff: ['Server', 'Cook', 'Dishwasher', 'Host', 'Bartender'] },
    trades: { label: 'Trades or home services', managers: ['Operations Manager', 'Crew Lead'], staff: ['Plumber', 'Electrician', 'Technician', 'Apprentice', 'Dispatcher'] },
    warehouse: { label: 'Warehouse or delivery', managers: ['Warehouse Manager', 'Shift Supervisor'], staff: ['Picker', 'Packer', 'Forklift Operator', 'Delivery Driver'] },
    office: { label: 'Office or professional', managers: ['Team Manager', 'Team Lead'], staff: ['Accountant', 'Admin Assistant', 'Account Executive', 'Analyst'] },
    care: { label: 'Care or health', managers: ['Care Manager', 'Shift Lead'], staff: ['Caregiver', 'Nurse Aide', 'Receptionist', 'Support Worker'] },
    other: { label: 'Other', managers: ['Manager', 'Team Lead'], staff: ['Team Member', 'Assistant', 'Specialist', 'Associate'] }
};
const HEADCOUNT = { '1-5': 5, '6-20': 8, '21-50': 14, '51-100': 20, 'over-100': 24 }; // total people, owner included

const FIRST = ['Dana', 'Chris', 'Maria', 'Sam', 'Priya', 'Leo', 'Ana', 'Omar', 'Lena', 'Ravi', 'Grace', 'Tom', 'Yuki', 'Ben', 'Sofia', 'Kai', 'Nina', 'Eli', 'Zoe', 'Hugo', 'Amara', 'Jonah', 'Mei', 'Felix', 'Ruth', 'Diego'];
const LAST = ['Reyes', 'Nolan', 'Lopez', 'Okafor', 'Shah', 'Martin', 'Costa', 'Haddad', 'Brandt', 'Iyer', 'Kim', 'Walsh', 'Sato', 'Fox', 'Rossi', 'Mensah', 'Ortiz', 'Park', 'Dunn', 'Laurent', 'Adeyemi', 'Quinn', 'Chen', 'Berg', 'Holt', 'Vega'];

/** The fictional team for a business type and headcount band: managers first, then staff, each reporting to a manager. */
function teamFor(businessType, band) {
    const type = BUSINESS_TYPES[businessType] || BUSINESS_TYPES.other;
    const total = HEADCOUNT[band] || HEADCOUNT['6-20'];
    const people = [];
    const managerCount = total >= 14 ? 2 : 1;
    for (let i = 0; i < managerCount; i += 1) people.push({ key: 'm' + (i + 1), title: type.managers[i], role: 'manager', manager: i === 0 ? null : 'm1' });
    let staffNo = 0;
    while (people.length < total - 1) {
        const i = people.length;
        people.push({ key: 's' + (staffNo + 1), title: type.staff[staffNo % type.staff.length], role: 'employee', manager: people.length % managerCount === 0 ? 'm1' : 'm' + (1 + (people.length % managerCount)) });
        staffNo += 1;
    }
    return people.map((p, i) => ({ ...p, name: FIRST[(i * 7) % FIRST.length] + ' ' + LAST[(i * 5) % LAST.length] }));
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateInput(body) {
    const b = body || {};
    const name = clip(b.name, 80);
    const email = clip(b.email, 200).toLowerCase();
    const company = clip(b.company, 120);
    const country = String(b.country || '').trim().toUpperCase();
    const businessType = String(b.businessType || '').trim();
    const headcountBand = String(b.headcountBand || '').trim();
    if (name.length < 2) return { error: 'Enter your name' };
    if (!EMAIL_RE.test(email)) return { error: 'Enter a work email address' };
    if (company.length < 2) return { error: 'Enter your company name' };
    if (!COUNTRIES.includes(country)) return { error: 'Choose United States or Canada' };
    if (!BUSINESS_TYPES[businessType]) return { error: 'Choose the kind of business' };
    if (!HEADCOUNT[headcountBand]) return { error: 'Choose how many people work for you' };
    return { value: { name, email, company, country, businessType, headcountBand } };
}

const hashOf = (token) => L.hashToken(token);

/** Step 1: store a pending request and email the verification link. Always returns the same answer. */
async function startTry(body, { send } = {}) {
    const v = validateInput(body);
    if (v.error) return { ok: false, status: 400, error: v.error };
    const { token, hash } = L.newToken();
    const expiresAt = new Date(Date.now() + REQUEST_HOURS * 3600000).toISOString();
    await rawCollection(REQUESTS).doc(hash).set({ ...v.value, createdAt: new Date().toISOString(), expiresAt, usedAt: null });
    const url = `${appUrl()}/try.html#v=${token}`;
    const message = {
        to: v.value.email,
        subject: 'Confirm your Onn HR demo'.slice(0, 180),
        text: `Hi ${v.value.name.split(' ')[0]},\n\nClick this link to start your Onn HR demo company for ${v.value.company}. It works once and for ${REQUEST_HOURS} hours:\n\n${url}\n\nIf you did not ask for this, ignore this email.\n\nOnn HR`
    };
    try {
        await (send || require('../utils/email').sendEmail)(message);
    } catch (e) {
        logger.warn(`[TryNow] verification email not sent: ${String(e.message).slice(0, 160)}`);
    }
    return { ok: true, message: 'Check your email for the link to start your demo.' };
}

/** Step 2: the link is clicked. Builds the demo company once. */
async function verifyTry(token, { send } = {}) {
    if (!L.tokenLooksRight(token)) return { ok: false, status: 400, error: 'This link does not work. Start the demo again.' };
    const ref = rawCollection(REQUESTS).doc(hashOf(token));
    const snap = await ref.get();
    if (!exists(snap)) return { ok: false, status: 400, error: 'This link does not work. Start the demo again.' };
    const r = snap.data();
    if (r.usedAt || new Date(r.expiresAt) < new Date()) return { ok: false, status: 400, error: 'This link has expired. Start the demo again.' };
    await ref.set({ usedAt: new Date().toISOString() }, { merge: true });

    // An address that already has an account is not used again: the owner is told to sign in instead.
    let existing = null;
    try { existing = await admin.auth().getUserByEmail(r.email); } catch (_) { existing = null; }
    const sender = send || require('../utils/email').sendEmail;
    if (existing) {
        try {
            await sender({ to: r.email, subject: 'Your Onn HR sign-in'.slice(0, 180), text: `Hi ${r.name.split(' ')[0]},\n\nThis email already has an Onn HR account, so no demo was made. Sign in at ${appUrl()}.\n\nOnn HR` });
        } catch (e) { logger.warn(`[TryNow] existing-account email not sent: ${String(e.message).slice(0, 160)}`); }
        return { ok: true, existing: true, message: 'Your email already has an account. We sent you a sign-in reminder.' };
    }

    const { orgId, ownerUid, setupToken, expiresAt } = await buildDemo(r);
    const owner = {
        to: r.email,
        subject: `Set up your Onn HR demo for ${r.company}`.slice(0, 180),
        text: `Hi ${r.name.split(' ')[0]},\n\nYour demo company is ready. Set your PIN here (the link works once and until ${expiresAt.slice(0, 10)}):\n\n${appUrl()}/join.html#s=${setupToken}\n\nThe demo lasts ${DEMO_DAYS} days. It sends no email to anyone else.\n\nOnn HR`
    };
    try { await sender(owner); } catch (e) { logger.warn(`[TryNow] owner setup email not sent: ${String(e.message).slice(0, 160)}`); }
    return { ok: true, orgId, message: 'Your demo is ready. Check your email for the sign-in link.' };
}

/** Writes the company, its owner (with Firebase sign-in) and the fictional team. Returns the owner's set-up token. */
async function buildDemo(r) {
    const slug = crypto.randomBytes(4).toString('hex');
    const orgId = `org_demo_${slug}`;
    const country = getCountryConfig(r.country);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + DEMO_DAYS * 86400000).toISOString();
    await rawCollection('organizations').doc(orgId).set({
        orgId, displayName: r.company, legalName: r.company, name: r.company, country: country.name, timezone: country.timeZones[0],
        currency: country.currency, financialYearStart: '01-01', orgConfigured: true,
        demo: true, demoExpiresAt: expiresAt, noticesEmail: false, createdAt: now.toISOString(), createdFrom: 'try-now',
        businessType: r.businessType, headcountBand: r.headcountBand
    });

    const ownerUid = (await admin.auth().createUser({ email: r.email, displayName: r.name, emailVerified: true, password: crypto.randomBytes(24).toString('hex') })).uid;
    await admin.auth().setCustomUserClaims(ownerUid, { role: 'super_admin', orgId });
    await rawCollection('users').doc(ownerUid).set({ id: ownerUid, uid: ownerUid, email: r.email, name: r.name, role: 'super_admin', orgId, status: 'Active', jobTitle: 'Owner', employeeId: 'DEMO-OWNER', createdAt: now.toISOString() });

    const team = teamFor(r.businessType, r.headcountBand);
    const ids = {};
    for (const p of team) ids[p.key] = `demo_${slug}_${p.key}`;
    for (const p of team) {
        const managerUid = p.manager ? ids[p.manager] : ownerUid;
        await rawCollection('users').doc(ids[p.key]).set({
            id: ids[p.key], uid: ids[p.key], email: `demo-${slug}-${p.key}@example.com`, name: p.name, role: p.role, orgId,
            status: 'Active', jobTitle: p.title, employeeId: `DEMO-${p.key.toUpperCase()}`, demoPerson: true,
            usProfile: { managerId: managerUid }, createdAt: now.toISOString()
        });
    }

    const { createSetupLink } = require('./us-people-service');
    const { token, expiresAt: setupExpires } = await createSetupLink(orgId, ownerUid, 'try-now');
    return { orgId, ownerUid, setupToken: token, expiresAt: setupExpires };
}

module.exports = { startTry, verifyTry, buildDemo, validateInput, teamFor, BUSINESS_TYPES, HEADCOUNT, DEMO_DAYS, REQUEST_HOURS };
