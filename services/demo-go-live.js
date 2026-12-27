/**
 * Demo to live: the owner turns a Try Now demo into a real company. The company keeps its ID and every record.
 *
 *   Only a demo company can be taken live, and only by its owner (billing.manage).
 *   A plan must already be chosen: the billing account must be in trial or active (routes/us-billing.js subscribe).
 *   The owner picks which fictional people to keep. Everyone else from the demo is set to Inactive, not deleted,
 *   so nothing is lost and it can be undone by an admin. The owner is never changed.
 *   The company then stops being a demo: no expiry, and notices are switched on.
 */
const { admin, db, rawCollection } = require('../config/firebase');
const billingService = require('./billing-service');
const R = require('./billing-rules');

const exists = (snap) => (typeof snap.exists === 'function' ? snap.exists() : snap.exists);

/** Who is in the demo, and whether the company can go live. Pure: returns what would happen. */
function plan({ org, people, billing, keepIds }) {
    if (!org || org.demo !== true) return { ok: false, status: 409, error: 'This company is not a demo' };
    if (!billing || !['trial', 'active'].includes(billing.state)) return { ok: false, status: 402, error: 'Choose a plan before you go live', code: 'plan_required' };
    const demoPeople = people.filter((p) => p.demoPerson === true);
    const demoIds = new Set(demoPeople.map((p) => p.id));
    const keep = [...new Set((keepIds || []).map(String))];
    const unknown = keep.filter((id) => !demoIds.has(id));
    if (unknown.length) return { ok: false, status: 400, error: 'Some people you chose to keep are not in the demo', code: 'unknown_keep' };
    const remove = demoPeople.filter((p) => !keep.includes(p.id)).map((p) => p.id);
    return { ok: true, keep, remove, demoCount: demoPeople.length };
}

async function loadState(orgId) {
    const orgSnap = await rawCollection('organizations').doc(orgId).get();
    const org = exists(orgSnap) ? orgSnap.data() : null;
    const usersSnap = await rawCollection('users').where('orgId', '==', orgId).get();
    const people = usersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const billing = await billingService.getAccount(orgId).catch(() => null);
    return { org, people, billing };
}

/** The list the owner sees before going live: the demo people and whether each is kept by default. */
async function preview(orgId) {
    const { org, people, billing } = await loadState(orgId);
    const check = plan({ org, people, billing, keepIds: [] });
    const locs = await require('./people-data-store').listByOrg('locations', orgId);
    const locations = Math.max(1, locs.filter((l) => l && l.active !== false).length);
    if (!check.ok && check.code !== 'unknown_keep') return check;
    const planRow = billing && billing.planId ? await billingService.planById(billing.planId) : null;
    // Everyone who is not a demo person (the owner included) is billed no matter what the owner keeps.
    const others = R.countBillable(people.filter((p) => !p.demoPerson), { includeContractors: Boolean(billing && billing.includeContractors) });
    const pricing = planRow ? { planName: planRow.name, interval: billing.interval === 'annual' ? 'annual' : 'monthly', monthlyBaseCents: planRow.baseFeeCents, minimumCents: planRow.minimumCents || 0, annualPriceCents: planRow.annualPriceCents || null, includedPeople: planRow.includedEmployees || 0, perPersonCents: planRow.perEmployeeCents || 0, pricingModel: planRow.pricing || 'flat', perLocationCents: planRow.locationCents || 0, locations, maxPeople: planRow.maxEmployees || null, minLocations: planRow.minLocations || 1, otherBillable: others.billable } : null;
    return { ok: true, plan: billing ? billing.state : 'none', pricing, demoPeople: people.filter((p) => p.demoPerson).map((p) => ({ id: p.id, name: p.name, title: p.jobTitle || null, role: p.role })) };
}

async function goLive(orgId, { keepIds = [], actorId } = {}) {
    const { org, people, billing } = await loadState(orgId);
    const check = plan({ org, people, billing, keepIds });
    if (!check.ok) return check;
    const now = new Date().toISOString();
    const batch = db.batch();
    for (const id of check.remove) {
        batch.set(rawCollection('users').doc(id), { status: 'Inactive', demoRemovedAt: now, demoRemovedBy: actorId || null }, { merge: true });
    }
    batch.set(rawCollection('organizations').doc(orgId), { demo: false, demoExpiresAt: null, noticesEmail: true, demoConvertedAt: now, demoConvertedBy: actorId || null }, { merge: true });
    await batch.commit();
    return { ok: true, kept: check.keep.length, removed: check.remove.length, convertedAt: now };
}

module.exports = { plan, preview, goLive };
