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

/** Payments for a month, with the totals (owner or handler) */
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
    return { id: r.id, payerName: r.payerName, amount: r.amount, date: r.date, method: r.method, reference: r.reference || '', note: r.note || '', status: r.status, trust: r.trust || null, evidenceType: r.evidenceType || null, evidenceRef: r.evidenceRef || null, recordedBy: r.recordedBy, recordedAt: r.createdAt, superseded: r.superseded === true, replaces: r.replaces || null, reason: r.reason || null };
}

/** Load a record for an action, only if it belongs to this person's business */
async function recordFor(businessId, id) {
    const snap = await rawCollection('se_payments').doc(id).get();
    if (!snap.exists || snap.data().businessId !== businessId) return null;
    return { id: snap.id, ...snap.data() };
}

/** Record a payment received outside the app (owner or a handler who can record) */
router.post('/payments', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (!a.business) return res.status(404).json({ success: false, error: 'Set up your business first' });
    if (a.role === 'handler' && !SE.handlerCan(a.handler, 'record')) return forbidden(res);
    const { errors, value } = OP.validatePayment(req.body, todayIso());
    if (errors.length) return res.status(400).json({ success: false, errors });
    const existing = await rawCollection('se_payments').where('businessId', '==', a.business.businessId).get();
    const dup = OP.findDuplicate(existing.docs.map((d) => ({ id: d.id, ...d.data() })), value);
    if (dup) return res.status(409).json({ success: false, error: 'A payment with this method and number is already recorded', existingId: dup.id });
    const doc = { ...value, businessId: a.business.businessId, status: 'recorded', trust: null, recordedBy: req.user.id, recordedRole: a.role, createdAt: now(), superseded: false, replaces: null };
    const ref = await rawCollection('se_payments').add(doc);
    await audit(a.business.businessId, req.user.id, 'payment_recorded', ref.id, { amount: value.amount, method: value.method });
    res.status(201).json({ success: true, payment: publicPayment({ id: ref.id, ...doc }) });
});

/** A correction: a new record that replaces an old one. The old one is marked superseded, nothing else in it changes. */
router.post('/payments/:id/correct', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (!a.business) return res.status(404).json({ success: false, error: 'Set up your business first' });
    if (a.role === 'handler' && !SE.handlerCan(a.handler, 'record')) return forbidden(res);
    const old = await recordFor(a.business.businessId, req.params.id);
    if (!old || old.superseded) return res.status(404).json({ success: false, error: 'Payment not found' });
    const { errors, value } = OP.validatePayment(req.body, todayIso());
    if (errors.length) return res.status(400).json({ success: false, errors });
    const doc = { ...value, businessId: a.business.businessId, status: 'recorded', trust: null, recordedBy: req.user.id, recordedRole: a.role, createdAt: now(), superseded: false, replaces: old.id, reason: String((req.body && req.body.reason) || '').trim().slice(0, 200) };
    const ref = await rawCollection('se_payments').add(doc);
    await rawCollection('se_payments').doc(old.id).update({ superseded: true, supersededBy: ref.id, supersededAt: now() });
    await audit(a.business.businessId, req.user.id, 'payment_corrected', old.id, { replacedBy: ref.id });
    res.status(201).json({ success: true, payment: publicPayment({ id: ref.id, ...doc }) });
});

/** Confirm a recorded payment with evidence (owner or a handler who can confirm) */
router.post('/payments/:id/confirm', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (!a.business) return res.status(404).json({ success: false, error: 'Set up your business first' });
    if (a.role === 'handler' && !SE.handlerCan(a.handler, 'confirm')) return forbidden(res);
    const rec = await recordFor(a.business.businessId, req.params.id);
    if (!rec || rec.superseded) return res.status(404).json({ success: false, error: 'Payment not found' });
    if (rec.status !== 'recorded') return res.status(409).json({ success: false, error: `This payment is already ${rec.status}` });
    const evidence = { type: String((req.body && req.body.evidenceType) || ''), evidenceRef: String((req.body && req.body.evidenceRef) || '') };
    const { errors } = OP.validateEvidence(rec, evidence);
    if (errors.length) return res.status(400).json({ success: false, errors });
    const trust = OP.confirmationTrust(rec, req.user.id);
    const patch = { status: 'confirmed', trust, evidenceType: evidence.type, evidenceRef: evidence.evidenceRef.trim().slice(0, 64), confirmedBy: req.user.id, confirmedAt: now() };
    await rawCollection('se_payments').doc(rec.id).update(patch);
    await audit(a.business.businessId, req.user.id, 'payment_confirmed', rec.id, { trust, evidenceType: evidence.type });
    res.json({ success: true, payment: publicPayment({ ...rec, ...patch }) });
});

/** Mark a payment as disputed, with a reason */
router.post('/payments/:id/dispute', async (req, res) => {
    const a = await accessFor(req.user.id);
    if (!a.business) return res.status(404).json({ success: false, error: 'Set up your business first' });
    if (a.role === 'handler' && !SE.handlerCan(a.handler, 'confirm')) return forbidden(res);
    const rec = await recordFor(a.business.businessId, req.params.id);
    if (!rec || rec.superseded) return res.status(404).json({ success: false, error: 'Payment not found' });
    const reason = String((req.body && req.body.reason) || '').trim().slice(0, 200);
    if (reason.length < 3) return res.status(400).json({ success: false, errors: ['reason is required'] });
    const patch = { status: 'disputed', reason, disputedBy: req.user.id, disputedAt: now() };
    await rawCollection('se_payments').doc(rec.id).update(patch);
    await audit(a.business.businessId, req.user.id, 'payment_disputed', rec.id);
    res.json({ success: true, payment: publicPayment({ ...rec, ...patch }) });
});

module.exports = router;
