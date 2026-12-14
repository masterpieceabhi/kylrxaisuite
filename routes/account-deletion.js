/**
 * An employee deletes their own account. The owner cannot: the owner closes the company instead
 * (routes/us-company-data.js). See services/person-deletion.js.
 *   GET    /api/me/account-deletion   the request, if any
 *   POST   /api/me/account-deletion   { confirm: "DELETE MY ACCOUNT" } schedules it, stops sign-in now
 *   DELETE /api/me/account-deletion   cancels it before its day
 */
const express = require('express');
const { verifyToken } = require('../middleware/authMiddleware');
const { canonicalRole } = require('../services/permissions');
const P = require('../services/person-deletion');

const router = express.Router();
router.use(verifyToken);

const CONFIRM = 'DELETE MY ACCOUNT';
const fail = (res, e) => res.status(e.statusCode || 500).json({ success: false, error: e.statusCode ? e.message : 'That did not work. Try again.' });

function ownerBlocked(req, res) {
    if (canonicalRole(req.user && req.user.role) === 'super_admin') {
        res.status(409).json({ success: false, error: 'The owner closes the company instead: Owner > Company data > Close account.' });
        return true;
    }
    return false;
}

router.get('/', async (req, res) => {
    try { res.set('Cache-Control', 'no-store'); res.json({ success: true, deletion: await P.live().status(req.orgId, req.user.id) }); } catch (e) { fail(res, e); }
});

router.post('/', async (req, res) => {
    if (ownerBlocked(req, res)) return;
    if (String((req.body && req.body.confirm) || '').trim() !== CONFIRM) {
        return res.status(400).json({ success: false, error: `Type ${CONFIRM} to confirm.` });
    }
    try { res.json({ success: true, deletion: await P.live().request(req.orgId, req.user.id) }); } catch (e) { fail(res, e); }
});

router.delete('/', async (req, res) => {
    try { res.json({ success: true, deletion: await P.live().cancel(req.orgId, req.user.id) }); } catch (e) { fail(res, e); }
});

module.exports = router;
