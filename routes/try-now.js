/**
 * "Try Now" demo companies (mounted from routes/auth.js, so the paths start with /api/auth).
 *   POST /try/start    { name, email, company, country }   emails a verification link (same answer every time)
 *   POST /try/verify   { token }                           builds the demo company once; the owner gets a set-up link
 * No sign-in needed. Rate limited per address. The token travels in the body, never in the address.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const svc = require('../services/try-now-service');

const WINDOW_MS = 15 * 60 * 1000;
const limit = (max) => rateLimit({ windowMs: WINDOW_MS, max, standardHeaders: true, legacyHeaders: false, message: { success: false, error: 'Too many tries. Wait 15 minutes and try again.' } });
const startLimiter = limit(10);
const verifyLimiter = limit(30);

router.post('/try/start', startLimiter, async (req, res) => {
    try {
        const r = await svc.startTry(req.body);
        if (!r.ok) return res.status(r.status || 400).json({ success: false, error: r.error });
        res.json({ success: true, message: r.message });
    } catch (e) {
        res.status(500).json({ success: false, error: 'Could not start the demo. Try again in a minute.' });
    }
});

router.post('/try/verify', verifyLimiter, async (req, res) => {
    try {
        const r = await svc.verifyTry(req.body && req.body.token);
        if (!r.ok) return res.status(r.status || 400).json({ success: false, error: r.error });
        res.json({ success: true, message: r.message, existing: Boolean(r.existing) });
    } catch (e) {
        res.status(500).json({ success: false, error: 'Could not build the demo. Try again in a minute.' });
    }
});

module.exports = router;
