// GUSTO_ENABLED=off: payroll through Gusto is refused before it can call Gusto (services/gusto/switch.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sw = require('../services/gusto/switch.js');

function fakeRes() {
    return {
        statusCode: null,
        body: null,
        status(c) { this.statusCode = c; return this; },
        json(b) { this.body = b; return this; }
    };
}

test('on by default, and for any value other than off', () => {
    assert.equal(sw.enabled({}), true);
    assert.equal(sw.enabled({ GUSTO_ENABLED: '' }), true);
    assert.equal(sw.enabled({ GUSTO_ENABLED: 'on' }), true);
    assert.equal(sw.enabled({ GUSTO_ENABLED: 'yes' }), true);
});

test('off, in any letter case and with spaces around it, turns it off', () => {
    assert.equal(sw.enabled({ GUSTO_ENABLED: 'off' }), false);
    assert.equal(sw.enabled({ GUSTO_ENABLED: 'OFF' }), false);
    assert.equal(sw.enabled({ GUSTO_ENABLED: '  off ' }), false);
});

test('guard passes the request on when Gusto is on', () => {
    const prev = process.env.GUSTO_ENABLED;
    delete process.env.GUSTO_ENABLED;
    try {
        let called = false;
        sw.guard({}, fakeRes(), () => { called = true; });
        assert.equal(called, true);
    } finally {
        if (prev === undefined) delete process.env.GUSTO_ENABLED; else process.env.GUSTO_ENABLED = prev;
    }
});

test('guard answers 503 gusto_off and does not call next when Gusto is off', () => {
    const prev = process.env.GUSTO_ENABLED;
    process.env.GUSTO_ENABLED = 'off';
    try {
        let called = false;
        const res = fakeRes();
        sw.guard({}, res, () => { called = true; });
        assert.equal(called, false);
        assert.equal(res.statusCode, 503);
        assert.equal(res.body.code, 'gusto_off');
        assert.equal(res.body.success, false);
    } finally {
        if (prev === undefined) delete process.env.GUSTO_ENABLED; else process.env.GUSTO_ENABLED = prev;
    }
});
