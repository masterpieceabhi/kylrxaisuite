// Text and WhatsApp sign-in codes are off unless PHONE_SIGNIN_CODES=on (services/pin-signin.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pinSignin = require('../services/pin-signin.js');

test('text and WhatsApp are off by default', () => {
    delete process.env.PHONE_SIGNIN_CODES;
    assert.equal(pinSignin.phoneCodesOn(), false);
});

test('only the exact value "on" switches them on', () => {
    try {
        for (const v of ['', 'off', 'true', 'yes', '1']) {
            process.env.PHONE_SIGNIN_CODES = v;
            assert.equal(pinSignin.phoneCodesOn(), false, `value ${JSON.stringify(v)} must stay off`);
        }
        process.env.PHONE_SIGNIN_CODES = ' ON ';
        assert.equal(pinSignin.phoneCodesOn(), true);
    } finally { delete process.env.PHONE_SIGNIN_CODES; }
});

test('a text or WhatsApp request is refused while off, and nothing is sent', async () => {
    delete process.env.PHONE_SIGNIN_CODES;
    let sent = 0;
    const person = { uid: 'u1', email: 'ana@shop.test', phone: '4145136375', active: true, pinHash: null, hasPin: false };
    const service = pinSignin.create({
        findPerson: async (email) => (email === person.email ? person : null),
        findPersonByPhone: async () => null,
        sendCode: async () => true,
        sendText: async () => { sent += 1; return true; },
        sendWhatsApp: async () => { sent += 1; return true; },
        otp: { generateOtp: () => ({ code: '123456', otpId: 'x' }), verifyOtp: () => ({ success: false }) },
        ways: () => ({ text: true, whatsapp: true }),
        note: () => {},
        secret: "test-secret"
    });
    const a = await service.start({ email: person.email, pin: '' });
    const ch = a.challenge;
    for (const via of ['phone', 'whatsapp']) {
        await assert.rejects(service.requestCode({ challenge: ch, via, phone: '4145136375' }), (e) => e.code === 'channel_off');
    }
    assert.equal(sent, 0);
});
