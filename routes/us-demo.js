/**
 * Demo to live (mounted at /api/us). Owner only.
 *   GET  /api/us/demo/go-live     the demo people, and whether the company can go live
 *   POST /api/us/demo/go-live     { keepIds: [...] }  takes the company live; the other demo people become Inactive
 */
const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/authMiddleware');
const { requireUsOrg, audit } = require('./us-hr').helpers;
const { requirePermission } = require('../services/permissions');
const demo = require('../services/demo-go-live');

const guard = [verifyToken, requirePermission('billing.manage'), requireUsOrg];

router.get('/demo/go-live', ...guard, async (req, res) => {
    try {
        const r = await demo.preview(req.orgId);
        if (!r.ok) return res.status(r.status || 400).json({ success: false, error: r.error, code: r.code });
        res.json({ success: true, ...r });
    } catch (e) { res.status(500).json({ success: false, error: 'Could not load the demo' }); }
});

router.post('/demo/go-live', ...guard, async (req, res) => {
    try {
        const keepIds = Array.isArray((req.body || {}).keepIds) ? req.body.keepIds : [];
        const r = await demo.goLive(req.orgId, { keepIds, actorId: req.user.id });
        if (!r.ok) return res.status(r.status || 400).json({ success: false, error: r.error, code: r.code });
        audit(req.orgId, req, 'demo_went_live', req.orgId, { kept: r.kept, removed: r.removed });
        res.json({ success: true, kept: r.kept, removed: r.removed, convertedAt: r.convertedAt });
    } catch (e) { res.status(500).json({ success: false, error: 'Could not take the company live. Nothing was changed.' }); }
});

module.exports = router;
