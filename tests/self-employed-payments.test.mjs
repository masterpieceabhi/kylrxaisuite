import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const OP = require('../services/offline-payments.js');
const SE = require('../services/self-employed.js');

const TODAY = '2026-12-20';
const base = { payerName: 'Maria Lopez', amount: 125.5, date: '2026-12-10', method: 'zelle', reference: 'ZL-4481 22', note: '' };

test('business ID is random, well formed, and not built from personal details', () => {
    const id = SE.generateBusinessId();
    assert.match(id, /^SE-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.equal(SE.isBusinessId(id), true);
    assert.equal(SE.isBusinessId('SE-1234-0000-OOOO'), false, 'confusable characters are not used');
    // A fixed input gives a fixed ID: the ID comes only from the random bytes, never from anything about the person
    const fixed = SE.generateBusinessId(() => Buffer.alloc(12, 7));
    assert.equal(fixed, SE.generateBusinessId(() => Buffer.alloc(12, 7)));
    const seen = new Set(Array.from({ length: 500 }, () => SE.generateBusinessId()));
    assert.equal(seen.size, 500);
});

test('business profile rejects personal ID, birth date, license and tax number fields', () => {
    const good = { legalName: 'Ana Ruiz', businessName: 'Ana Cleaning', workState: 'wi', businessType: 'sole_proprietor', phone: '(414) 555-0101', email: 'ana@example.com' };
    const ok = SE.validateBusinessProfile(good);
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.value.workState, 'WI');
    assert.equal(ok.value.phone, '4145550101');
    for (const field of ['ssn', 'dob', 'driversLicense', 'bankAccount']) {
        const bad = SE.validateBusinessProfile({ ...good, [field]: 'x' });
        assert.ok(bad.errors.some((e) => e.includes(field)), `${field} must be refused`);
    }
});

test('EIN is optional and must be in EIN form; a Social Security number is refused', () => {
    const base = { legalName: 'Ray Landscape', workState: 'WI', businessType: 'sole_proprietor', serviceDescription: 'lawn care', category: 'lawn_outdoor' };
    assert.deepEqual(SE.validateBusinessProfile(base).errors, [], 'no EIN is fine');
    assert.deepEqual(SE.validateBusinessProfile({ ...base, ein: '' }).errors, []);
    const ok = SE.validateBusinessProfile({ ...base, ein: '12-3456789' });
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.value.ein, '12-3456789');
    assert.ok(SE.validateBusinessProfile({ ...base, ein: '123-45-6789' }).errors.length > 0, 'SSN shape refused');
    assert.ok(SE.validateBusinessProfile({ ...base, ein: '123456789' }).errors.length > 0, 'no dash refused');
});

test('year-end: paid items only, grouped by customer, flagged at the threshold, W-9 shown', () => {
    const items = [
        { payerName: 'Acme Co', amount: 1500, date: '2026-03-01', status: 'paid' },
        { payerName: 'acme  co', amount: 600, date: '2026-06-01', status: 'paid' },
        { payerName: 'Bob', amount: 300, date: '2026-02-01', status: 'paid' },
        { payerName: 'Bob', amount: 900, date: '2026-02-02', status: 'not_paid' },
        { payerName: 'Old', amount: 5000, date: '2025-12-31', status: 'paid' }
    ];
    const r = OP.yearEndSummary(items, '2026', { 'acme co': true });
    assert.equal(r.rows.length, 2);
    assert.equal(r.rows[0].total, 2100);
    assert.equal(r.rows[0].w9Received, true);
    assert.equal(r.rows[0].needs1099, true);
    assert.equal(r.rows[1].needs1099, false, 'Bob is under the threshold');
    assert.equal(r.notPaidCount, 1, 'not-paid items are counted but not totalled');
    assert.equal(r.flagged, 1);
});

test('identity check keeps only the result, never a license number', () => {
    assert.deepEqual(SE.validateIdCheck({ status: 'verified', method: 'in_person_license_check', note: 'checked at desk' }).errors, []);
    assert.ok(SE.validateIdCheck({ status: 'verified', method: 'in_person_license_check', licenseNumber: 'X1234567' }).errors.length > 0);
    assert.ok(SE.validateIdCheck({ status: 'maybe', method: 'in_person_license_check' }).errors.length > 0);
});

test('tax forms stay off until a tax number is on file', () => {
    assert.equal(SE.canFileTaxForms({}), false);
    assert.equal(SE.canFileTaxForms({ taxNumberOnFile: false }), false);
    assert.equal(SE.canFileTaxForms({ taxNumberOnFile: true }), true);
});

test('an item is paid or not paid, with an optional note; personal fields are refused', () => {
    const base = { payerName: 'Maria Lopez', amount: 125.5, date: '2026-12-10', note: '' };
    const ok = OP.validateItem(base, TODAY);
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.value.status, 'not_paid', 'a new item starts as not paid');
    assert.equal(OP.validateItem({ ...base, status: 'paid' }, TODAY).value.status, 'paid');
    assert.equal(OP.validateItem({ ...base, status: 'bogus' }, TODAY).value.status, 'not_paid');
    assert.deepEqual(OP.validateItem({ ...base, note: 'Paid cash at the door' }, TODAY).value.note, 'Paid cash at the door');
    assert.equal(OP.validateItem({ ...base, method: 'bitcoin' }, TODAY).value.method, null, 'method is optional and only for the record');
    assert.ok(OP.validateItem({ ...base, amount: 0 }, TODAY).errors.length > 0);
    assert.ok(OP.validateItem({ ...base, date: '2027-01-01' }, TODAY).errors.some((e) => e.includes('future')));
    assert.ok(OP.validateItem({ ...base, dob: '1980-01-01' }, TODAY).errors.some((e) => e.includes('dob')));
    assert.ok(OP.validateItem({ ...base, bankAccount: '123' }, TODAY).errors.some((e) => e.includes('bankAccount')));
});

test('totals show paid and not-paid amounts for the month', () => {
    const items = [
        { amount: 100, date: '2026-12-01', status: 'paid' },
        { amount: 50, date: '2026-12-02', status: 'not_paid' },
        { amount: 25, date: '2026-12-03', status: 'not_paid' },
        { amount: 77, date: '2027-01-02', status: 'paid' }
    ];
    const s = OP.summarize(items, '2026-12');
    assert.equal(s.paidTotal, 100);
    assert.equal(s.notPaidTotal, 75);
    assert.equal(s.paidCount, 1);
    assert.equal(s.notPaidCount, 2);
    assert.equal(s.count, 3);
});

test('a payment handler may only add items and mark them; a removed handler has no access', () => {
    assert.equal(SE.handlerCan({ scope: ['record'], active: true }, 'record'), true);
    assert.equal(SE.handlerCan({ scope: ['record'], active: true }, 'confirm'), false, 'handlers cannot confirm anything else');
    assert.equal(SE.handlerCan({ scope: ['record'], active: false }, 'record'), false);
    assert.equal(SE.handlerCan(null, 'record'), false);
});

const CAT = require('../services/business-category.js');

test('a business is classified from its own words, not from a fixed list', () => {
    assert.equal(CAT.suggestCategories('I run a taco truck at lunch').suggestions[0].id, 'mobile_food');
    assert.equal(CAT.suggestCategories('I fix tires in my driveway').suggestions[0].id, 'tire_wheel');
    assert.equal(CAT.suggestCategories('I sublease a room to students').suggestions[0].id, 'property_income');
    assert.equal(CAT.suggestCategories('oil change and brakes, mostly').suggestions[0].id, 'auto_repair');
    assert.equal(CAT.suggestCategories('Mobile mechanic').suggestions[0].id, 'auto_repair');
    const why = CAT.suggestCategories('I run a taco truck at lunch').suggestions[0];
    assert.ok(why.matched.includes('taco truck'), 'the reason is shown: the matched words');
});

test('words are matched whole, and a description with no match falls back to general', () => {
    // "tire" must not match inside "entire"; "rim" must not match inside "primary"
    assert.equal(CAT.suggestCategories('entire primary school work').suggestions.length, 0);
    const none = CAT.suggestCategories('I sell things I make in my spare time');
    assert.equal(none.suggestions.length, 0);
    assert.equal(none.fallback, 'general_small_business');
    assert.equal(none.needsReview, true);
    assert.equal(CAT.suggestCategories('').needsReview, true);
    assert.equal(CAT.isKnownCategory('general_small_business'), true);
    assert.equal(CAT.isKnownCategory('made_up_category'), false);
});

test('an unknown category is refused when saving a business', () => {
    const ok = SE.validateBusinessProfile({ legalName: 'Ana Ruiz', workState: 'WI', businessType: 'sole_proprietor', serviceDescription: 'tires', category: 'tire_wheel' });
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.value.category, 'tire_wheel');
    assert.ok(SE.validateBusinessProfile({ legalName: 'Ana Ruiz', workState: 'WI', businessType: 'sole_proprietor', category: 'invented' }).errors.length > 0);
});

