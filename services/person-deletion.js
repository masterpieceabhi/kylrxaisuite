/**
 * An employee deletes their own account (see person-deletion-rules.js for the rules).
 *
 * request(): records the request on the person's record and stops their sign-in at once.
 * cancel():  undoes it before its day and lets them sign in again.
 * runDue():  daily. For each request whose day has come: clears the personal details and removes the sign-in.
 *
 * The database and the sign-in service are passed in (createPersonDeletion), so tests can run without Firebase.
 */
const R = require('./person-deletion-rules');
const { stamp: sessionStamp } = require('./session-cutoff');

function createPersonDeletion({ rawCollection, auth, logger = console }) {
    const exists = (snap) => (typeof snap.exists === 'function' ? snap.exists() : snap.exists);

    /** The signed-in person's record, only if it belongs to this company */
    async function ownRecord(orgId, uid) {
        const snap = await rawCollection('users').doc(String(uid)).get();
        if (!exists(snap) || snap.data().orgId !== orgId) return null;
        return { id: snap.id, ref: snap.ref, data: snap.data() };
    }

    async function status(orgId, uid) {
        const rec = await ownRecord(orgId, uid);
        if (!rec) throw Object.assign(new Error('Account not found'), { statusCode: 404 });
        const r = rec.data.accountDeletion || null;
        return { state: r ? r.state : 'none', requestedAt: r ? r.requestedAt : null, deleteOn: r ? r.deleteOn : null, waitDays: R.WAIT_DAYS };
    }

    async function request(orgId, uid, { now = new Date() } = {}) {
        const rec = await ownRecord(orgId, uid);
        if (!rec) throw Object.assign(new Error('Account not found'), { statusCode: 404 });
        if (rec.data.accountDeletion && rec.data.accountDeletion.state === 'scheduled') {
            throw Object.assign(new Error(`Deletion is already set for ${rec.data.accountDeletion.deleteOn}`), { statusCode: 409 });
        }
        const r = R.newRequest({ now });
        // the sign-in stops now: disable the sign-in, and end sessions already in use
        await rec.ref.set({ accountDeletion: r, ...sessionStamp(now) }, { merge: true });
        try { await auth.updateUser(String(uid), { disabled: true }); } catch (e) { logger.warn(`[PersonDeletion] sign-in not disabled for ${uid}: ${e.message}`); }
        return r;
    }

    async function cancel(orgId, uid, { now = new Date() } = {}) {
        const rec = await ownRecord(orgId, uid);
        if (!rec) throw Object.assign(new Error('Account not found'), { statusCode: 404 });
        const cur = rec.data.accountDeletion;
        if (!R.canCancel(cur, R.dayOf(now))) throw Object.assign(new Error('There is no deletion to cancel'), { statusCode: 409 });
        await rec.ref.set({ accountDeletion: { ...cur, state: 'cancelled', cancelledAt: new Date(now).toISOString() } }, { merge: true });
        try { await auth.updateUser(String(uid), { disabled: false }); } catch (e) { logger.warn(`[PersonDeletion] sign-in not re-enabled for ${uid}: ${e.message}`); }
        return { state: 'cancelled' };
    }

    /** Deletes the personal details of every person whose day has come. Returns how many. */
    async function runDue({ today = R.dayOf(new Date()), now = new Date() } = {}) {
        const snap = await rawCollection('users').where('accountDeletion.state', '==', 'scheduled').get();
        let done = 0;
        for (const d of snap.docs) {
            const r = d.data().accountDeletion;
            if (!R.isDue(r, today)) continue;
            await d.ref.set({ ...R.anonymisedPatch(now), accountDeletion: { ...r, state: 'done', deletedAt: new Date(now).toISOString() } }, { merge: true });
            try { await auth.deleteUser(String(d.id)); } catch (e) { logger.warn(`[PersonDeletion] sign-in not removed for ${d.id}: ${e.message}`); }
            done += 1;
        }
        return done;
    }

    return { status, request, cancel, runDue };
}

/** The live instance, on the real database and sign-in service */
function live() {
    const fb = require('../config/firebase');
    return createPersonDeletion({ rawCollection: (c) => require('../config/firebase').rawCollection(c), auth: fb.admin.auth() });
}

module.exports = { createPersonDeletion, live };
