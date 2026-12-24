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

/** The team a demo starts with. Names and addresses are fictional; example.com is reserved for this. */
const TEMPLATE = [
    { key: 'mgr1', name: 'Dana Reyes', title: 'Store Manager', manager: null, role: 'manager' },
    { key: 'mgr2', name: 'Chris Nolan', title: 'Shift Lead', manager: 'mgr1', role: 'manager' },
    { key: 'st1', name: 'Maria Lopez', title: 'Cashier', manager: 'mgr2', role: 'employee' },
    { key: 'st2', name: 'Sam Okafor', title: 'Stock Associate', manager: 'mgr2', role: 'employee' },
    { key: 'st3', name: 'Priya Shah', title: 'Cashier', manager: 'mgr2', role: 'employee' },
    { key: 'st4', name: 'Leo Martin', title: 'Delivery Driver', manager: 'mgr1', role: 'employee' },
    { key: 'st5', name: 'Ana Costa', title: 'Barista', manager: 'mgr1', role: 'employee' }
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateInput(body) {
    const b = body || {};
    const name = clip(b.name, 80);
    const email = clip(b.email, 200).toLowerCase();
    const company = clip(b.company, 120);
    const country = String(b.country || '').trim().toUpperCase();
    if (name.length < 2) return { error: 'Enter your name' };
    if (!EMAIL_RE.test(email)) return { error: 'Enter a work email address' };
    if (company.length < 2) return { error: 'Enter your company name' };
    if (!COUNTRIES.includes(country)) return { error: 'Choose United States or Canada' };
    return { value: { name, email, company, country } };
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
        demo: true, demoExpiresAt: expiresAt, noticesEmail: false, createdAt: now.toISOString(), createdFrom: 'try-now'
    });

    const ownerUid = (await admin.auth().createUser({ email: r.email, displayName: r.name, emailVerified: true, password: crypto.randomBytes(24).toString('hex') })).uid;
    await admin.auth().setCustomUserClaims(ownerUid, { role: 'super_admin', orgId });
    await rawCollection('users').doc(ownerUid).set({ id: ownerUid, uid: ownerUid, email: r.email, name: r.name, role: 'super_admin', orgId, status: 'Active', jobTitle: 'Owner', employeeId: 'DEMO-OWNER', createdAt: now.toISOString() });

    const ids = {};
    for (const p of TEMPLATE) ids[p.key] = `demo_${slug}_${p.key}`;
    for (const p of TEMPLATE) {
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

module.exports = { startTry, verifyTry, buildDemo, validateInput, TEMPLATE, DEMO_DAYS, REQUEST_HOURS };
