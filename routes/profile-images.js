/**
 * Profile pictures and banners (mounted at /api/profile).
 *   GET  /api/profile/me                 your photo and banner
 *   PUT  /api/profile/me/:kind           { dataUrl }  kind = photo | banner. Anyone signed in, for themselves only.
 *   GET  /api/profile/company            the company's banner and logo (for your company)
 *   PUT  /api/profile/company/:kind      { dataUrl }  kind = banner | logo. Needs org.settings (owner).
 *   GET  /api/profile/business           the self-employed business's banner and logo (its owner)
 *   PUT  /api/profile/business/:kind     { dataUrl }  owner of the business only.
 * A person's picture is never changed by the company. Images are checked by services/profile-images.js.
 */
const express = require('express');
const router = express.Router();
const { rawCollection } = require('../config/firebase');
const { verifyToken } = require('../middleware/authMiddleware');
const { requirePermission } = require('../services/permissions');
const IMG = require('../services/profile-images');

const exists = (snap) => (typeof snap.exists === 'function' ? snap.exists() : snap.exists);
const coll = () => rawCollection('profile_images');

async function readPictures(scope, id, kinds) {
    const out = {};
    for (const k of kinds) {
        const snap = await coll().doc(IMG.docId(scope, id, k)).get();
        out[k] = exists(snap) ? snap.data().dataUrl : null;
    }
    return out;
}

async function writePicture(scope, id, kind, dataUrl, by) {
    const c = IMG.checkImage(dataUrl, kind);
    if (!c.ok) return c;
    await coll().doc(IMG.docId(scope, id, kind)).set({ scope, ownerId: String(id), kind, mime: c.mime, dataUrl: c.dataUrl, updatedAt: new Date().toISOString(), updatedBy: by });
    return { ok: true };
}

router.use(verifyToken);

router.get('/me', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, ...(await readPictures('me', req.user.id, ['photo', 'banner'])) });
});

router.put('/me/:kind', async (req, res) => {
    const r = await writePicture('me', req.user.id, req.params.kind === 'banner' ? 'banner' : 'photo', (req.body || {}).dataUrl, req.user.id);
    if (!r.ok) return res.status(400).json({ success: false, error: r.error });
    res.json({ success: true });
});

router.get('/company', async (req, res) => {
    if (!req.user.orgId) return res.status(404).json({ success: false, error: 'No company for this user' });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, ...(await readPictures('company', req.user.orgId, ['banner', 'logo'])) });
});

router.put('/company/:kind', requirePermission('org.settings'), async (req, res) => {
    if (!req.user.orgId) return res.status(404).json({ success: false, error: 'No company for this user' });
    if (!['banner', 'logo'].includes(req.params.kind)) return res.status(400).json({ success: false, error: 'Unknown picture type' });
    const r = await writePicture('company', req.user.orgId, req.params.kind, (req.body || {}).dataUrl, req.user.id);
    if (!r.ok) return res.status(400).json({ success: false, error: r.error });
    res.json({ success: true });
});

async function ownsBusiness(uid) {
    const snap = await rawCollection('se_businesses').doc(uid).get();
    return exists(snap);
}

router.get('/business', async (req, res) => {
    if (!(await ownsBusiness(req.user.id))) return res.status(403).json({ success: false, error: 'Only the owner of a self-employed business can see this' });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, ...(await readPictures('business', req.user.id, ['banner', 'logo'])) });
});

router.put('/business/:kind', async (req, res) => {
    if (!(await ownsBusiness(req.user.id))) return res.status(403).json({ success: false, error: 'Only the owner of a self-employed business can change this' });
    if (!['banner', 'logo'].includes(req.params.kind)) return res.status(400).json({ success: false, error: 'Unknown picture type' });
    const r = await writePicture('business', req.user.id, req.params.kind, (req.body || {}).dataUrl, req.user.id);
    if (!r.ok) return res.status(400).json({ success: false, error: r.error });
    res.json({ success: true });
});

module.exports = router;
