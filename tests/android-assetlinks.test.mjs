// Digital Asset Links route for the Android app (routes/android-assetlinks.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/** One request with no keep-alive, so nothing stays open when the server closes (Windows teardown) */
function get(port, path) {
    return new Promise((resolve, reject) => {
        const req = http.get({ host: '127.0.0.1', port, path, agent: false }, (res) => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', (c) => { body += c; });
            res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'] || '', body }));
        });
        req.on('error', reject);
    });
}

async function withServer(fn) {
    const app = express();
    app.use(require('../routes/android-assetlinks.js'));
    const server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try { await fn(server.address().port); } finally { await new Promise((r) => server.close(r)); }
}

test('answers 404 when no fingerprint is configured (no placeholder in production)', async () => {
    delete process.env.ANDROID_APP_SHA256;
    await withServer(async (port) => {
        const r = await get(port, '/.well-known/assetlinks.json');
        assert.equal(r.status, 404);
    });
});

test('lists the package and every configured signing fingerprint as JSON', async () => {
    process.env.ANDROID_APP_SHA256 = 'AA:BB, CC:DD';
    delete process.env.ANDROID_PACKAGE;
    try {
        await withServer(async (port) => {
            const r = await get(port, '/.well-known/assetlinks.json');
            assert.equal(r.status, 200);
            assert.match(r.type, /application\/json/);
            const body = JSON.parse(r.body);
            assert.equal(body[0].target.package_name, 'com.onnhr.app');
            assert.deepEqual(body[0].target.sha256_cert_fingerprints, ['AA:BB', 'CC:DD']);
            assert.equal(body[0].relation[0], 'delegate_permission/common.handle_all_urls');
        });
    } finally {
        delete process.env.ANDROID_APP_SHA256;
    }
});
