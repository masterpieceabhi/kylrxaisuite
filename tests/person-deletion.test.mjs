// An employee deletes their own account (services/person-deletion.js, person-deletion-rules.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const R = require('../services/person-deletion-rules.js');
const { createPersonDeletion } = require('../services/person-deletion.js');

/** A tiny in-memory stand-in for the parts of Firestore this code uses */
function fakeDb(seed) {
    const cols = {};
    for (const [name, docs] of Object.entries(seed)) cols[name] = new Map(Object.entries(docs).map(([k, v]) => [k, structuredClone(v)]));
    const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
    const rawCollection = (name) => {
        const col = cols[name] || (cols[name] = new Map());
        const ref = (id) => ({
            id, get: async () => snap(id),
            set: async (data, opts) => { const prev = col.get(id) || {}; col.set(id, opts && opts.merge ? deepMerge(prev, data) : structuredClone(data)); },
        });
        const snap = (id) => { const d = col.get(id); return { id, exists: d !== undefined, data: () => structuredClone(d), ref: ref(id) }; };
        return {
            doc: (id) => ref(String(id)),
            where: (field, op, value) => ({
                get: async () => {
                    const docs = [...col.entries()].filter(([, d]) => op === '==' && getPath(d, field) === value).map(([id]) => snap(id));
                    return { docs };
                },
            }),
        };
    };
    return { rawCollection, cols };
}
function deepMerge(a, b) {
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' ? deepMerge(a[k], v) : v;
    return out;
}
function fakeAuth() {
    const calls = [];
    return { calls, updateUser: async (uid, patch) => { calls.push(['update', uid, patch]); }, deleteUser: async (uid) => { calls.push(['delete', uid]); } };
}
const quiet = { warn: () => {}, info: () => {} };
const NOW = new Date('2026-12-01T10:00:00Z');

test('a request runs 30 days and is recorded with its day', () => {
    const r = R.newRequest({ now: NOW });
    assert.equal(r.state, 'scheduled');
    assert.equal(r.deleteOn, '2026-12-31');
    assert.equal(r.waitDays, 30);
});

test('a scheduled request can be cancelled before its day, not on or after it', () => {
    const r = R.newRequest({ now: NOW });
    assert.equal(R.canCancel(r, '2026-12-30'), true);
    assert.equal(R.canCancel(r, r.deleteOn), false);
    assert.equal(R.canCancel(null, '2026-12-01'), false);
});

test('anonymising blanks personal fields and keeps the record marked done and disabled', () => {
    const p = R.anonymisedPatch(NOW);
    for (const f of ['name', 'email', 'phone', 'address', 'dob', 'photo']) assert.equal(p[f], null, f);
    assert.equal(p.disabled, true);
    assert.equal(p.deletion.state, 'done');
});

test('request stops sign-in and records the day; a second request is refused', async () => {
    const db = fakeDb({ users: { u1: { orgId: 'org1', name: 'Ana', email: 'a@x.com' } } });
    const auth = fakeAuth();
    const svc = createPersonDeletion({ rawCollection: db.rawCollection, auth, logger: quiet });
    const r = await svc.request('org1', 'u1', { now: NOW });
    assert.equal(r.state, 'scheduled');
    assert.deepEqual(auth.calls[0], ['update', 'u1', { disabled: true }]);
    await assert.rejects(svc.request('org1', 'u1', { now: NOW }), /already set/);
});

test('cancel before the day re-enables sign-in; after the day it is refused', async () => {
    const db = fakeDb({ users: { u1: { orgId: 'org1' } } });
    const auth = fakeAuth();
    const svc = createPersonDeletion({ rawCollection: db.rawCollection, auth, logger: quiet });
    await svc.request('org1', 'u1', { now: NOW });
    await svc.cancel('org1', 'u1', { now: new Date('2026-12-05T10:00:00Z') });
    assert.deepEqual(auth.calls.at(-1), ['update', 'u1', { disabled: false }]);
    assert.equal((await svc.status('org1', 'u1')).state, 'cancelled');
    await svc.request('org1', 'u1', { now: NOW });
    await assert.rejects(svc.cancel('org1', 'u1', { now: new Date('2026-12-31T10:00:00Z') }), /no deletion to cancel/);
});

test('a person of another company cannot be reached', async () => {
    const db = fakeDb({ users: { u1: { orgId: 'org2' } } });
    const svc = createPersonDeletion({ rawCollection: db.rawCollection, auth: fakeAuth(), logger: quiet });
    await assert.rejects(svc.status('org1', 'u1'), /not found/);
});

test('the daily run removes personal details and the sign-in only when the day has come', async () => {
    const db = fakeDb({
        users: {
            due: { orgId: 'org1', name: 'Due Person', email: 'd@x.com', accountDeletion: R.newRequest({ now: NOW }) },
            early: { orgId: 'org1', name: 'Early Person', email: 'e@x.com', accountDeletion: R.newRequest({ now: new Date('2026-12-20T10:00:00Z') }) },
            kept: { orgId: 'org1', name: 'Kept Person', accountDeletion: { state: 'cancelled' } },
        },
    });
    const auth = fakeAuth();
    const svc = createPersonDeletion({ rawCollection: db.rawCollection, auth, logger: quiet });
    const done = await svc.runDue({ today: '2026-12-31', now: new Date('2026-12-31T06:00:00Z') });
    assert.equal(done, 1);
    const due = db.cols.users.get('due');
    assert.equal(due.name, null);
    assert.equal(due.email, null);
    assert.equal(due.accountDeletion.state, 'done');
    assert.equal(db.cols.users.get('early').name, 'Early Person');
    assert.equal(db.cols.users.get('kept').name, 'Kept Person');
    assert.deepEqual(auth.calls, [['delete', 'due']]);
});
