/**
 * Self-employed accounts (pure). A person running a small business who has no company, EIN or bank set up with the app.
 *
 * - The business ID is random, made by the server (crypto), never derived from a date of birth, license or any
 *   other personal detail. It is only a reference number inside the app, not a tax number.
 * - The app does not collect or store a date of birth, driver's license number or Social Security number. Identity
 *   is checked once by a person on the owner's side, and only the result is kept (status, method, who checked, when).
 * - Tax reporting (1099 forms) stays off until a tax number is added. That number is not stored here yet; the
 *   owner decides how it is handled (see the open questions in the plan).
 * - A payment handler is someone the owner names to record and confirm offline payments. A handler cannot change the
 *   business profile or add other handlers.
 */
const crypto = require('crypto');
const CATEGORY = require('./business-category');

// Legal structure, set by law (not a category of work). What the business does is classified from its description
// (services/business-category.js), so it is not a list here.
const BUSINESS_TYPES = ['sole_proprietor', 'single_member_llc', 'other'];
const ID_STATUSES = ['not_started', 'pending_review', 'verified', 'rejected'];
const ID_METHODS = ['in_person_license_check', 'verification_service', 'other'];
// A handler (a team member the owner names) may add items and mark them paid or not paid. Nothing else.
const HANDLER_SCOPES = ['record'];
// Never accepted in a profile
const FORBIDDEN_FIELDS = ['ssn', 'socialsecurity', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate', 'driverslicense', 'license', 'licensenumber', 'licensenum', 'bankaccount', 'accountnumber', 'routing', 'routingnumber'];
// Letters and digits without the easily confused ones (0, O, 1, I, L)
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** A new business reference like SE-K7MX-2QAB-9TRD (random, from the server's crypto) */
function generateBusinessId(randomBytes = crypto.randomBytes) {
    const bytes = randomBytes(12);
    let out = '';
    for (let i = 0; i < 12; i++) {
        out += ALPHABET[bytes[i] % ALPHABET.length];
        if (i % 4 === 3 && i < 11) out += '-';
    }
    return `SE-${out}`;
}

const isBusinessId = (s) => /^SE-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(String(s || ''));

/** Checks the business profile as entered. Returns { errors, value }. */
function validateBusinessProfile(input) {
    const errors = [];
    const b = input || {};
    const value = {};
    Object.keys(b).forEach((k) => {
        if (FORBIDDEN_FIELDS.includes(k.toLowerCase())) errors.push(`${k} is not allowed here: the app does not store personal ID, birth date or tax numbers`);
    });
    const legal = String(b.legalName || '').trim();
    if (legal.length < 2 || legal.length > 80) errors.push('legalName must be 2 to 80 characters');
    else value.legalName = legal;
    value.businessName = String(b.businessName || '').trim().slice(0, 80);
    const state = String(b.workState || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(state)) errors.push('workState must be a 2-letter state code, for example WI');
    else value.workState = state;
    if (!BUSINESS_TYPES.includes(b.businessType)) errors.push(`businessType must be one of: ${BUSINESS_TYPES.join(', ')}`);
    else value.businessType = b.businessType;
    value.serviceDescription = String(b.serviceDescription || '').trim().slice(0, 200);
    // The owner's confirmed category (from the suggestions). Optional at this step; the route requires it on create.
    if (b.category !== undefined && b.category !== null && b.category !== '') {
        if (!CATEGORY.isKnownCategory(b.category)) errors.push('category must be one of the suggested categories');
        else value.category = b.category;
    }
    // Optional business EIN (12-3456789). Dashes required so a Social Security number (123-45-6789) cannot be entered as one.
    const einRaw = String(b.ein === undefined || b.ein === null ? '' : b.ein).trim();
    if (einRaw !== '') {
        if (!/^\d{2}-\d{7}$/.test(einRaw)) errors.push('EIN must look like 12-3456789. Leave it empty if you do not have one yet. Never enter a Social Security number here.');
        else value.ein = einRaw;
    }
    const phone = String(b.phone || '').replace(/\D/g, '');
    if (phone && phone.length !== 10 && phone.length !== 11) errors.push('phone must be 10 digits');
    else value.phone = phone;
    const email = String(b.email || '').trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('email is not valid');
    else value.email = email;
    return { errors, value };
}

/** Identity check result, as recorded by the owner's side. Never stores the license number or birth date. */
function validateIdCheck(input) {
    const errors = [];
    const b = input || {};
    Object.keys(b).forEach((k) => {
        if (FORBIDDEN_FIELDS.includes(k.toLowerCase())) errors.push(`${k} is not allowed here: only the result of the check is kept`);
    });
    if (!ID_STATUSES.includes(b.status)) errors.push(`status must be one of: ${ID_STATUSES.join(', ')}`);
    if (!ID_METHODS.includes(b.method)) errors.push(`method must be one of: ${ID_METHODS.join(', ')}`);
    return { errors, value: { status: b.status, method: b.method, note: String(b.note || '').trim().slice(0, 200) } };
}

/** A handler may record and confirm; never change the profile or other handlers. */
function handlerCan(handler, action) {
    if (!handler || handler.active === false) return false;
    return (handler.scope || []).includes(action);
}

/** Tax reporting only once a tax number exists; this stays false until the owner adds one */
const canFileTaxForms = (profile) => Boolean(profile && profile.taxNumberOnFile === true);

module.exports = { BUSINESS_TYPES, ID_STATUSES, ID_METHODS, HANDLER_SCOPES, FORBIDDEN_FIELDS, generateBusinessId, isBusinessId, validateBusinessProfile, validateIdCheck, handlerCan, canFileTaxForms };
