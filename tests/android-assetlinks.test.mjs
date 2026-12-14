// Digital Asset Links route for the Android app (routes/android-assetlinks.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

async function withServer(fn) {
    const app = express();
    app.use(require('../routes/android-assetlinks.js'));
    const server = app.listen(0);
    const base = `http://127.0.0.1:${server.address().port}`;
    try { await fn(base); } finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
}

test('answers 404 when no fingerprint is configured (no placeholder in production)', async () => {
    delete process.env.ANDROID_APP_SHA256;
    await withServer(async (base) => {
        const r = await fetch(`${base}/.well-known/assetlinks.json`);
        assert.equal(r.status, 404);
    });
});

test('lists the package and every configured signing fingerprint as JSON', async () => {
    process.env.ANDROID_APP_SHA256 = 'AA:BB, CC:DD';
    delete process.env.ANDROID_PACKAGE;
    try {
        await withServer(async (base) => {
            const r = await fetch(`${base}/.well-known/assetlinks.json`);
            assert.equal(r.status, 200);
            assert.match(r.headers.get('content-type'), /application\/json/);
            const body = await r.json();
            assert.equal(body[0].target.package_name, 'com.onnhr.app');
            assert.deepEqual(body[0].target.sha256_cert_fingerprints, ['AA:BB', 'CC:DD']);
            assert.equal(body[0].relation[0], 'delegate_permission/common.handle_all_urls');
        });
    } finally {
        delete process.env.ANDROID_APP_SHA256;
    }
});
