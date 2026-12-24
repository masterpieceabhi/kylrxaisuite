/**
 * Individual sign-up for a self-employed person with no company (no EIN and no company set up yet).
 * Creates the sign-in account and a user record with NO organization. The person then sets up their business
 * at se-payments.html. Nothing here gives access to any company page.
 */
const bcrypt = require('bcrypt');
const { admin, db } = require('../config/firebase');
const { weakPin } = require('../services/pin-signin');
const { unknownPassword } = require('../services/us-people-service');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

exports.registerSelfEmployed = async (req, res) => {
    if (!admin.apps.length) return res.status(503).json({ success: false, error: 'Sign-up is not available right now' });
    const b = req.body || {};
    const name = String(b.fullName || '').trim();
    const email = String(b.email || '').trim().toLowerCase();
    const pin = typeof b.pin === 'string' ? b.pin : '';
    const errors = [];
    if (name.length < 2 || name.length > 80) errors.push('Your full name must be 2 to 80 characters');
    if (!EMAIL.test(email)) errors.push('Enter a valid email');
    if (!b.agreed) errors.push('Agree to the Terms and Privacy Policy to continue');
    const weak = pin ? weakPin(pin) : 'Choose a PIN';
    if (weak) errors.push(weak);
    if (errors.length) return res.status(400).json({ success: false, errors });

    let uid;
    try {
        // The password is unknown to everyone: the person signs in with the email and PIN, as company accounts do
        const user = await admin.auth().createUser({ email, password: unknownPassword(), displayName: name });
        uid = user.uid;
    } catch (err) {
        if (err.code === 'auth/email-already-exists') return res.status(409).json({ success: false, code: 'auth/email-already-in-use', error: 'An account with this email already exists. Please sign in.' });
        if (err.code === 'auth/invalid-email') return res.status(400).json({ success: false, errors: ['Enter a valid email'] });
        return res.status(500).json({ success: false, error: 'Could not create the account. Try again.' });
    }

    try {
        await admin.auth().setCustomUserClaims(uid, { selfEmployed: true });
        const now = new Date().toISOString();
        await db.collection('users').doc(uid).set({
            uid, name, displayName: name, email, role: 'self_employed', selfEmployed: true, status: 'active',
            pinHash: await bcrypt.hash(pin, 10), pinAttempts: 0, pinLockedUntil: null, pinSetAt: now,
            createdAt: now, updatedAt: now
        });
    } catch (err) {
        // do not leave a half-made account behind
        await admin.auth().deleteUser(uid).catch(() => {});
        return res.status(500).json({ success: false, error: 'Could not create the account. Try again.' });
    }
    res.status(201).json({ success: true, message: 'Account created. Sign in with your email and PIN.' });
};
