/**
 * Self-employed business and offline payment routes (mounted at /api/se).
 * Everything is keyed by the signed-in person's own ID, so no company (org) is needed.
 *
 * Collections:
 *   se_businesses  one per owner (doc id = owner uid)
 *   se_payments    offline payment records (append-only; a correction sets `superseded` on the old one)
 *   se_handlers    payment handlers (doc id = businessId_uid)
 *   se_audit       every change, with who made it
 */
const express = require('express');
const router = express.Router();
const { admin, rawCollection } = require('../config/firebase');
const { verifyToken } = require('../middleware/authMiddleware');
const SE = require('../services/self-employed');
const OP = require('../services/offline-payments');
const CAT = require('../services/business-category');

router.use(verifyToken);

const NOTE = 'Offline payments are recorded for your own books. The app does not move money. Confirm amounts with your bank or payment app.';
const NAME_NOTICE = 'Check your business name with your state\'s business filing office before you use it officially. This app does not register a business name.';
const todayIso = () => new Date().toISOString().slice(0, 10);
const isMonth = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ''));
const currentMonth = () => todayIso().slice(0, 7);
const now = () => new Date().toISOString();

async function audit(businessId, actorId, action, targetId, extra = {}) {
    try { await rawCollection('se_audit').add({ businessId, actorId, action, targetId: targetId || null, at: now(), ...extra }); } catch (_) { /* audit must not block the action */ }
}

/** Who is this person for their business? { business, role: 'owner' | 'handler' | null, handler } */
async function accessFor(uid) {
    const own = await rawCollection('se_businesses').where('ownerUid', '==', uid).limit(1).get();
    if (!own.empty) { const d = own.docs[0]; return { business: { id: d.id, ...d.data() }, role: 'owner', handler: null }; }
    const h = await rawCollection('se_handlers').where('userId', '==', uid).get();
    const active = h.docs.map((d) => ({ id: d.id, ...d.data() })).find((x) => x.active !== false);
    if (!active) return { business: null, role: null, handler: null };
    const biz = await rawCollection('se_businesses').where('businessId', '==', active.businessId).limit(1).get();
    if (biz.empty) return { business: null, role: null, handler: null };
    const d = biz.docs[0];
    return { business: { id: d.id, ...d.data() }, role: 'handler', handler: active };
}

const forbidden = (res, msg = 'You do not have permission to do this') => res.status(403).json({ success: false, error: msg });

/** Who am I, and what is my business? */
router.get('/me', async (req, res) => {
    const a = await accessFor(req.user.id);
    const out = { success: true, role: a.role, note: NOTE };
    if (a.business) {
        const b = a.business;
        out.business = { businessId: b.businessId, legalName: b.legalName, businessName: b.businessName || '', workState: b.workState, businessType: b.businessType, serviceDescription: b.serviceDescription || '', category: b.category || null, categoryLabel: b.categoryLabel || null, idCheck: { status: (b.idCheck && b.idCheck.status) || 'not_started', method: (b.idCheck && b.idCheck.method) || null, checkedAt: (b.idCheck && b.idCheck.checkedAt) || null }, taxNumberOnFile: b.taxNumberOnFile === true, taxFormsAvailable: SE.canFileTaxForms(b) };
    }
    if (a.role === 'owner') {
        const hs = await rawCollection('se_handlers').where('businessId', '==', a.business.businessId).get();
        out.handlers = hs.docs.map((d) => ({ id: d.id, ...d.data() })).filter((h) => h.active !== false).map((h) => ({ userId: h.userId, email: h.email, scope: h.scope }));
    }
    res.set('Cache-Control', 'no-store');
    res.json(out);
});

/** Suggest categories from the owner's own description of the work. Nothing is saved. */
router.post('/classify', (req, res) => {
    const description = String((req.body && req.body.description) || '').slice(0, 300);
    const out = CAT.suggestCategories(description);
    res.json({ success: true, ...out, note: 'Suggestions only. Pick the one that fits, or the general option.' });
});

/** Create the business for this person (one per person). The business ID is random. */
router.post('/business', async (req, res) => {
    const existing = await accessFor(req.user.id);
    if (existing.business) return res.status(409).json({ success: false, error: 'You already have a business set up' });
    const { errors, value } = SE.validateBusinessProfile(req.body);
    if (!value.serviceDescription || value.serviceDescription.length < 3) errors.push('describe what you do (at least 3 characters) so we can suggest a category');
    if (!value.category) errors.push('confirm a category from the suggestions');
    // This app does not register a business name. The owner must check it with the state before using it officially.
    if (!(req.body && req.body.nameAcknowledged === true)) errors.push(NAME_NOTICE);
    if (errors.length) return res.status(400).json({ success: false, errors });
    value.categoryLabel = CAT.labelFor(value.category);
    value.nameAcknowledgedAt = now();
    value.nameCheckedWithState = false;
    let businessId = null;
    for (let i = 0; i < 5 && !businessId; i++) {
        const candidate = SE.generateBusinessId();
        const clash = await rawCollection('se_businesses').where('businessId', '==', candidate).limit(1).get();
        if (clash.empty) businessId = candidate;
    }
    if (!businessId) return res.status(500).json({ success: false, error: 'Could not make a business ID, try again' });
    const doc = { ...value, businessId, ownerUid: req.user.id, idCheck: { status: 'not_started', method: null, checkedAt: null, checkedBy: null }, taxNumberOnFile: false, createdAt: now(), updatedAt: now() };
    await rawCollection('se_businesses').doc(req.user.id).set(doc);
    await audit(businessId, req.user.id, 'business_created', businessId);
    res.status(201).json({ success: true, businessId });
});

/** Update the business profile (owner only). Changing the ID or tax status here is not allowed. */
router.put('/business', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (a.role !== 'owner') return forbidden(res);
    const { errors, value } = SE.validateBusinessProfile({ ...a.business, ...req.body });
    if (errors.length) return res.status(400).json({ success: false, errors });
    await rawCollection('se_businesses').doc(req.user.id).set({ ...value, updatedAt: now() }, { merge: true });
    await audit(a.business.businessId, req.user.id, 'business_updated', a.business.businessId);
    res.json({ success: true });
});

/** Record the result of the identity check (owner only). The license number and birth date are never stored. */
router.post('/idcheck', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (a.role !== 'owner') return forbidden(res);
    const { errors, value } = SE.validateIdCheck(req.body);
    if (errors.length) return res.status(400).json({ success: false, errors });
    const idCheck = { ...value, checkedBy: req.user.id, checkedAt: now() };
    await rawCollection('se_businesses').doc(req.user.id).set({ idCheck }, { merge: true });
    await audit(a.business.businessId, req.user.id, 'idcheck_recorded', a.business.businessId, { status: value.status, method: value.method });
    res.json({ success: true, idCheck: { status: idCheck.status, method: idCheck.method, checkedAt: idCheck.checkedAt } });
});

/** Add a payment handler by their sign-in email (owner only). They must already have an account. */
router.post('/handlers', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (a.role !== 'owner') return forbidden(res);
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ success: false, errors: ['email is not valid'] });
    let uid;
    try { uid = (await admin.auth().getUserByEmail(email)).uid; } catch (_) { return res.status(404).json({ success: false, error: 'That person needs to create an account first' }); }
    if (uid === req.user.id) return res.status(400).json({ success: false, error: 'You are already the owner' });
    const id = `${a.business.businessId}_${uid}`;
    await rawCollection('se_handlers').doc(id).set({ businessId: a.business.businessId, userId: uid, email, scope: SE.HANDLER_SCOPES, active: true, addedBy: req.user.id, addedAt: now() });
    await audit(a.business.businessId, req.user.id, 'handler_added', uid);
    res.status(201).json({ success: true, handler: { userId: uid, email, scope: SE.HANDLER_SCOPES } });
});

/** Remove a payment handler (owner only). Their past records stay, with their name on them. */
router.delete('/handlers/:uid', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (a.role !== 'owner') return forbidden(res);
    const id = `${a.business.businessId}_${req.params.uid}`;
    const snap = await rawCollection('se_handlers').doc(id).get();
    if (!snap.exists) return res.status(404).json({ success: false, error: 'Handler not found' });
    await rawCollection('se_handlers').doc(id).update({ active: false, removedBy: req.user.id, removedAt: now() });
    await audit(a.business.businessId, req.user.id, 'handler_removed', req.params.uid);
    res.json({ success: true });
});

/** Items for a month, with the paid and not-paid totals (owner or handler) */
router.get('/payments', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (!a.business) return res.status(404).json({ success: false, error: 'Set up your business first' });
    const month = isMonth(req.query.month) ? req.query.month : currentMonth();
    const snap = await rawCollection('se_payments').where('businessId', '==', a.business.businessId).get();
    const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const rows = all.filter((r) => String(r.date || '').startsWith(month)).sort((x, y) => y.date.localeCompare(x.date));
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, role: a.role, month, summary: OP.summarize(all, month), data: rows.map(publicPayment) });
});

function publicPayment(r) {
    return { id: r.id, payerName: r.payerName, amount: r.amount, date: r.date, method: r.method || null, note: r.note || '', status: r.status, recordedBy: r.recordedBy, updatedAt: r.updatedAt || r.createdAt, updatedBy: r.updatedBy || null };
}

/** Load an item for an action, only if it belongs to this person's business */
async function itemFor(businessId, id) {
    const snap = await rawCollection('se_payments').doc(id).get();
    if (!snap.exists || snap.data().businessId !== businessId) return null;
    return { id: snap.id, ...snap.data() };
}

/** Add an item (owner or a handler). It starts as not paid unless marked paid. */
router.post('/payments', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (!a.business) return res.status(404).json({ success: false, error: 'Set up your business first' });
    if (a.role === 'handler' && !SE.handlerCan(a.handler, 'record')) return forbidden(res);
    const { errors, value } = OP.validateItem(req.body, todayIso());
    if (errors.length) return res.status(400).json({ success: false, errors });
    const doc = { ...value, businessId: a.business.businessId, recordedBy: req.user.id, recordedRole: a.role, createdAt: now(), updatedAt: now(), updatedBy: req.user.id, paidAt: value.status === 'paid' ? now() : null };
    const ref = await rawCollection('se_payments').add(doc);
    await audit(a.business.businessId, req.user.id, 'item_added', ref.id, { status: value.status, amount: value.amount });
    res.status(201).json({ success: true, payment: publicPayment({ id: ref.id, ...doc }) });
});

/** Mark paid or not paid, and change the note. Every change is logged with the previous status. */
router.put('/payments/:id', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (!a.business) return res.status(404).json({ success: false, error: 'Set up your business first' });
    if (a.role === 'handler' && !SE.handlerCan(a.handler, 'record')) return forbidden(res);
    const item = await itemFor(a.business.businessId, req.params.id);
    if (!item) return res.status(404).json({ success: false, error: 'Item not found' });
    const b = req.body || {};
    const patch = { updatedAt: now(), updatedBy: req.user.id };
    if (b.status !== undefined) {
        if (!OP.STATUSES.includes(b.status)) return res.status(400).json({ success: false, errors: [`status must be paid or not_paid`] });
        patch.status = b.status;
        patch.paidAt = b.status === 'paid' ? now() : null;
    }
    if (b.note !== undefined) patch.note = String(b.note || '').trim().slice(0, 200);
    if (Object.keys(patch).length === 2) return res.status(400).json({ success: false, errors: ['nothing to change'] });
    await rawCollection('se_payments').doc(item.id).update(patch);
    await audit(a.business.businessId, req.user.id, 'item_updated', item.id, { from: item.status, to: patch.status || item.status });
    res.json({ success: true, payment: publicPayment({ ...item, ...patch }) });
});


/** Year-end totals per customer (owner only). Paid items only. The W-9 flag comes from se_w9. No tax number is stored. */
router.get('/yearend', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (!a.business) return res.status(404).json({ success: false, error: 'Set up your business first' });
    if (a.role !== 'owner') return forbidden(res);
    const year = /^\d{4}$/.test(String(req.query.year || '')) ? String(req.query.year) : String(new Date().getUTCFullYear());
    const bid = a.business.businessId;
    const [items, w9] = await Promise.all([
        rawCollection('se_payments').where('businessId', '==', bid).get(),
        rawCollection('se_w9').where('businessId', '==', bid).get()
    ]);
    const flags = {};
    w9.docs.forEach((d) => { const x = d.data(); flags[x.payerKey] = x.received === true; });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, ...OP.yearEndSummary(items.docs.map((d) => d.data()), year, flags) });
});

/** Mark that a customer's W-9 is on file (owner only). Only the yes or no is stored, never the tax number. */
router.put('/yearend/w9', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (!a.business) return res.status(404).json({ success: false, error: 'Set up your business first' });
    if (a.role !== 'owner') return forbidden(res);
    const name = String((req.body && req.body.payerName) || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (name.length < 2) return res.status(400).json({ success: false, errors: ['payerName is required'] });
    const key = name.toLowerCase();
    const bid = a.business.businessId;
    await rawCollection('se_w9').doc(`${bid}_${encodeURIComponent(key)}`).set({ businessId: bid, payerKey: key, payerName: name, received: req.body.received === true, updatedAt: now(), updatedBy: req.user.id });
    await audit(bid, req.user.id, 'w9_flag', key, { received: req.body.received === true });
    res.json({ success: true });
});

module.exports = router;
