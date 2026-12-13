/**
 * Digital Asset Links for the Android app (the Onn HR Trusted Web Activity, see mobile/android-twa).
 *
 * Android opens the app full-screen only when this file lists the app's signing certificate.
 * The fingerprints come from the environment (ANDROID_APP_SHA256, comma-separated, from Play App Signing),
 * so no placeholder ever reaches production. Without them the path answers 404.
 */
const express = require('express');

const router = express.Router();

router.get('/.well-known/assetlinks.json', (req, res) => {
    const fingerprints = String(process.env.ANDROID_APP_SHA256 || '')
        .split(',').map((s) => s.trim()).filter(Boolean);
    if (!fingerprints.length) return res.status(404).end();
    res.set('Cache-Control', 'public, max-age=3600');
    res.type('application/json').send(JSON.stringify([{
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
            namespace: 'android_app',
            package_name: process.env.ANDROID_PACKAGE || 'com.onnhr.app',
            sha256_cert_fingerprints: fingerprints,
        },
    }]));
});

module.exports = router;
