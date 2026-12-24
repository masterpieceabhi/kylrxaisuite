/**
 * App owner dashboard: how many companies use Onn HR, how many are live, active, on trial, past due or suspended,
 * people, recurring revenue, and trials that end soon. Also manual entries the app owner adds for deals or
 * companies that are not in the app (for example a contract signed by hand), so they can be counted in one place.
 * Read-only except the manual entries. Platform operators only (routes/ops.js).
 */
const { rawCollection } = require('../config/firebase');
const billing = require('./billing-service');
const logger = require('../utils/logger');

const MANUAL = 'platform_manual_entries';
const DAY_MS = 86400000;
const exists = (snap) => (typeof snap.exists === 'function' ? snap.exists() : snap.exists);
const clean = (v, max) => String(v == null ? '' : v).replace(/[<>]/g, '').trim().slice(0, max);

async function overview({ now = new Date() } = {}) {
    const today = now.toISOString().slice(0, 10);
    const [orgsSnap, usersSnap, accountsSnap, summary, manualSnap] = await Promise.all([
        rawCollection('organizations').get(),
        rawCollection('users').get(),
        billing.accounts().get(),
        billing.platformSummary(),
        rawCollection(MANUAL).get()
    ]);
    const orgs = orgsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const accounts = new Map(accountsSnap.docs.map((d) => [d.data().orgId || d.id, d.data()]));

    // People per company, not counting terminated people. Demo people are counted separately.
    const people = { live: 0, demo: 0 };
    const orgDemo = new Map(orgs.map((o) => [o.id, o.demo === true]));
    for (const d of usersSnap.docs) {
        const u = d.data();
        if (!u.orgId || /^terminated$/i.test(String(u.status || ''))) continue;
        if (u.demoPerson === true || orgDemo.get(u.orgId)) people.demo += 1; else people.live += 1;
    }

    // Companies by stage: demo (not taken live), then the billing state for live companies.
    const stages = { demo: 0, noPlan: 0, trial: 0, active: 0, past_due: 0, suspended: 0, cancelled: 0 };
    let liveCompanies = 0;
    for (const o of orgs) {
        if (o.demo === true) { stages.demo += 1; continue; }
        liveCompanies += 1;
        const a = accounts.get(o.id);
        if (!a || !a.state || a.state === 'none') stages.noPlan += 1;
        else if (stages[a.state] !== undefined) stages[a.state] += 1;
        else stages.noPlan += 1;
    }

    // Trials that end in the next 7 days, and companies with a failed payment.
    const trialsEndingSoon = [];
    for (const [orgId, a] of accounts) {
        if (a.state === 'trial' && a.trialEndsAt && a.trialEndsAt >= today) {
            const days = Math.round((Date.parse(a.trialEndsAt) - Date.parse(today)) / DAY_MS);
            if (days <= 7) trialsEndingSoon.push({ orgId, name: (orgs.find((o) => o.id === orgId) || {}).name || orgId, endsOn: a.trialEndsAt, daysLeft: days });
        }
    }
    const atRisk = summary.atRisk || [];

    // Companies that signed up in the last 7 and 30 days (where the record has a creation date).
    const since = (days) => now.getTime() - days * DAY_MS;
    const created = (o) => (o.createdAt ? Date.parse(o.createdAt) : NaN);
    const newLast7 = orgs.filter((o) => created(o) >= since(7)).length;
    const newLast30 = orgs.filter((o) => created(o) >= since(30)).length;

    // Recent companies (newest first), with their stage.
    const recent = orgs.slice()
        .sort((x, y) => (created(y) || 0) - (created(x) || 0))
        .slice(0, 15)
        .map((o) => {
            const a = accounts.get(o.id);
            return { orgId: o.id, name: o.displayName || o.name || o.legalName || o.id, demo: o.demo === true, state: o.demo === true ? 'demo' : (a && a.state) || 'noPlan', createdAt: o.createdAt || null };
        });

    // Recurring revenue from the app's own billing (active and past due companies, as the billing summary counts them).
    const appMrrCents = summary.mrrCents || 0;

    // Manual entries the app owner added (outside the app).
    const manual = manualSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const manualActive = manual.filter((m) => m.status === 'active');
    const manualMrrCents = manualActive.reduce((t, m) => t + (Number(m.monthlyCents) || 0), 0);

    return {
        asOf: today,
        companies: { total: orgs.length, live: liveCompanies, demo: stages.demo, newLast7, newLast30 },
        stages,
        people,
        revenue: {
            appMrrCents, appArrCents: appMrrCents * 12,
            manualMrrCents, manualArrCents: manualMrrCents * 12,
            totalMrrCents: appMrrCents + manualMrrCents, totalArrCents: (appMrrCents + manualMrrCents) * 12
        },
        attention: { trialsEndingSoon: trialsEndingSoon.sort((a, b) => a.daysLeft - b.daysLeft), atRisk: atRisk.length },
        recent,
        manual: manual.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    };
}

/** Add a manual entry: a company or deal that is outside the app. Validated; never touches a real company. */
async function addManual(body, actorId) {
    const kind = body.kind === 'revenue' ? 'revenue' : 'company';
    const status = ['active', 'trial', 'cancelled'].includes(body.status) ? body.status : 'active';
    const monthlyCents = Math.round(Number(body.monthlyCents) || 0);
    if (monthlyCents < 0 || monthlyCents > 100000000) throw Object.assign(new Error('Monthly amount must be between 0 and 1,000,000 dollars'), { statusCode: 400 });
    const name = clean(body.name, 80);
    if (!name) throw Object.assign(new Error('Name is required'), { statusCode: 400 });
    const entry = { kind, name, status, monthlyCents, plan: clean(body.plan, 40) || null, country: clean(body.country, 2).toUpperCase() || null, note: clean(body.note, 200) || null, createdAt: new Date().toISOString(), createdBy: actorId || null };
    const ref = rawCollection(MANUAL).doc();
    await ref.set(entry);
    return { id: ref.id, ...entry };
}

async function deleteManual(id, actorId) {
    const ref = rawCollection(MANUAL).doc(String(id));
    const snap = await ref.get();
    if (!exists(snap)) throw Object.assign(new Error('Entry not found'), { statusCode: 404 });
    await ref.delete();
    logger.info('[PlatformDashboard] manual entry ' + id + ' removed by ' + (actorId || 'operator'));
    return { deleted: true };
}

module.exports = { overview, addManual, deleteManual, MANUAL };
