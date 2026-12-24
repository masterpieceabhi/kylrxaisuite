/**
 * Customer billing (owner only: billing.manage). Plan, usage, invoices, payment method.
 * Platform-operator views and the provider webhook live in routes/ops.js (not under the customer login).
 */
const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/authMiddleware');
const { requireUsOrg, audit } = require('./us-hr').helpers;
const { requirePermission } = require('../services/permissions');
const S = require('../services/billing-service');
const R = require('../services/billing-rules');

router.use(verifyToken);

const guard = [requirePermission('billing.manage'), requireUsOrg];
const fail = (res, e) => res.status(e.statusCode || 500).json({ success: false, error: e.statusCode ? e.message : 'Billing request failed' });
const publicInvoice = (id, i) => ({
    id, number: i.number, kind: i.kind, status: i.status, period: i.period, planName: i.planName, interval: i.interval, headcount: i.headcount, lines: i.lines,
    subtotalCents: i.subtotalCents, taxCents: i.taxCents, creditAppliedCents: i.creditAppliedCents, totalCents: i.totalCents, issuedAt: i.issuedAt, paidAt: i.paidAt, attempts: i.attempts, lastFailureReason: i.lastFailureReason || null
});

router.get('/billing', ...guard, async (req, res) => {
    res.json({ success: true, billing: await S.summary(req.orgId) });
});

router.get('/billing/plans', ...guard, async (req, res) => {
    res.json({ success: true, data: (await S.loadPlans()).plans, note: 'Prices are set by the platform. Taxes are not calculated here.' });
});

router.post('/billing/subscribe', ...guard, async (req, res) => {
    try {
        const a = await S.subscribe(req.orgId, req.org, { planId: req.body.planId, interval: req.body.interval, includeContractors: req.body.includeContractors === true, by: req.user.id });
        if (a && a.stopped) {
            audit(req.orgId, req, 'billing_test_quote', req.orgId, { planId: a.quote.planId, interval: a.quote.interval });
            return res.status(200).json({ success: true, stoppedBeforeCharge: true, quote: a.quote, billing: await S.summary(req.orgId) });
        }
        audit(req.orgId, req, 'billing_subscribed', req.orgId, { planId: a.planId, interval: a.interval, state: a.state });
        res.status(201).json({ success: true, billing: await S.summary(req.orgId) });
    } catch (e) { fail(res, e); }
});

router.post('/billing/activate', ...guard, async (req, res) => {
    try {
        const r = await S.activateTrial(req.orgId, { by: req.user.id });
        if (r.stopped) return res.status(200).json({ success: true, stoppedBeforeCharge: true, quote: r.quote, billing: await S.summary(req.orgId) });
        audit(req.orgId, req, 'billing_activated', req.orgId, { planId: r.account.planId, interval: r.account.interval });
        res.json({ success: true, billing: await S.summary(req.orgId) });
    } catch (e) { fail(res, e); }
});

router.put('/billing/plan', ...guard, async (req, res) => {
    try {
        const r = await S.changePlan(req.orgId, { planId: req.body.planId, interval: req.body.interval, by: req.user.id });
        audit(req.orgId, req, 'billing_plan_changed', req.orgId, { from: r.previousPlanId, to: r.planId, netCents: r.proration ? r.proration.netCents : 0 });
        res.json({ success: true, result: r, billing: await S.summary(req.orgId) });
    } catch (e) { fail(res, e); }
});

router.put('/billing/settings', ...guard, async (req, res) => {
    if (typeof req.body.includeContractors !== 'boolean') return res.status(400).json({ success: false, error: 'includeContractors must be true or false' });
    if (!(await S.getAccount(req.orgId))) return res.status(409).json({ success: false, error: 'Start a subscription first' });
    await S.saveAccount(req.orgId, { includeContractors: req.body.includeContractors });
    audit(req.orgId, req, 'billing_settings_updated', req.orgId, { includeContractors: req.body.includeContractors });
    res.json({ success: true, billing: await S.summary(req.orgId) });
});

/** Mock mode accepts test tokens (pm_card_visa ...). With the real provider the browser collects the card and sends a pm_ id. */
router.post('/billing/payment-method', ...guard, async (req, res) => {
    const token = String(req.body.token || '');
    if (!/^pm_[A-Za-z0-9_]{2,80}$/.test(token)) return res.status(400).json({ success: false, error: 'A payment method token is required' });
    try {
        const pm = await S.setPaymentMethod(req.orgId, token);
        audit(req.orgId, req, 'billing_payment_method_updated', req.orgId, { brand: pm.brand, last4: pm.last4 });
        res.json({ success: true, paymentMethod: pm });
    } catch (e) { fail(res, e); }
});

/**
 * The provider's hosted card page (Stripe Checkout in setup mode): the card is typed on Stripe's page, never on ours.
 * Returns { url } to open; url is null in practice mode, where the page offers test cards instead.
 */
const appUrl = (req) => String(process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
router.post('/billing/card-session', ...guard, async (req, res) => {
    try {
        const base = `${appUrl(req)}/admin-us-owner.html`;
        const r = await S.startCardSession(req.orgId, { successUrl: `${base}?card=done&session={CHECKOUT_SESSION_ID}#bill`, cancelUrl: `${base}?card=cancelled#bill` });
        res.json({ success: true, url: r.url, provider: require('../services/billing-stripe').getProvider().name });
    } catch (e) { fail(res, e); }
});

router.post('/billing/card-session/finish', ...guard, async (req, res) => {
    try {
        const pm = await S.finishCardSession(req.orgId, String(req.body.sessionId || '').slice(0, 250));
        audit(req.orgId, req, 'billing_payment_method_updated', req.orgId, { brand: pm.brand, last4: pm.last4, via: 'card_page' });
        res.json({ success: true, paymentMethod: pm, billing: await S.summary(req.orgId) });
    } catch (e) { fail(res, e); }
});

/** Kept for older pages: same as POST /billing/card-session. */
router.get('/billing/payment-method-link', ...guard, async (req, res) => {
    try {
        const base = `${appUrl(req)}/admin-us-owner.html`;
        const r = await S.startCardSession(req.orgId, { successUrl: `${base}?card=done&session={CHECKOUT_SESSION_ID}#bill`, cancelUrl: `${base}?card=cancelled#bill` });
        res.json({ success: true, url: r.url, provider: require('../services/billing-stripe').getProvider().name });
    } catch (e) { fail(res, e); }
});

router.post('/billing/cancel', ...guard, async (req, res) => {
    if (req.body.confirm !== 'CANCEL') return res.status(400).json({ success: false, error: 'Send confirm: "CANCEL" to cancel the subscription' });
    try { await S.cancel(req.orgId, req.user.id); audit(req.orgId, req, 'billing_cancelled', req.orgId); res.json({ success: true, billing: await S.summary(req.orgId) }); } catch (e) { fail(res, e); }
});

router.get('/billing/invoices', ...guard, async (req, res) => {
    const snap = await S.invoices().where('orgId', '==', req.orgId).get();
    const rows = snap.docs.map((d) => publicInvoice(d.id, d.data())).sort((a, b) => String(b.issuedAt).localeCompare(String(a.issuedAt)));
    res.json({ success: true, count: rows.length, data: rows.slice(0, 200) });
});

async function loadInvoice(req, res) {
    const snap = await S.invoices().doc(String(req.params.id)).get();
    const ok = (typeof snap.exists === 'function' ? snap.exists() : snap.exists) && snap.data().orgId === req.orgId;
    if (!ok) { res.status(404).json({ success: false, error: 'Invoice not found' }); return null; }
    return { id: snap.id, ...snap.data() };
}

router.get('/billing/invoices/:id', ...guard, async (req, res) => {
    const inv = await loadInvoice(req, res); if (!inv) return;
    res.json({ success: true, invoice: publicInvoice(inv.id, inv) });
});

router.get('/billing/invoices/:id/download', ...guard, async (req, res) => {
    const inv = await loadInvoice(req, res); if (!inv) return;
    audit(req.orgId, req, 'billing_invoice_downloaded', inv.id, { number: inv.number });
    res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Disposition': `attachment; filename="${inv.number}.html"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.send(S.renderInvoiceHtml(inv, req.org));
});

router.post('/billing/invoices/:id/pay', ...guard, async (req, res) => {
    const inv = await loadInvoice(req, res); if (!inv) return;
    if (inv.status === 'paid') return res.status(409).json({ success: false, error: 'This invoice is already paid' });
    try {
        const r = await S.chargeInvoice(req.orgId, inv.id);
        audit(req.orgId, req, 'billing_invoice_pay_attempt', inv.id, { paid: r.paid });
        res.status(r.paid ? 200 : 402).json({ success: r.paid, paid: r.paid, error: r.paid ? undefined : 'The payment did not go through. Update the payment method and try again.', billing: await S.summary(req.orgId) });
    } catch (e) { fail(res, e); }
});

router.get('/billing/status', ...guard, async (req, res) => {
    res.json({ success: true, ...(await S.getBillingState(req.orgId)), states: R.STATES });
});

module.exports = router;
