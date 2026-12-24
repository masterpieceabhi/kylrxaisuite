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
    for (const field of ['ssn', 'dob', 'driversLicense', 'ein', 'bankAccount']) {
        const bad = SE.validateBusinessProfile({ ...good, [field]: 'x' });
        assert.ok(bad.errors.some((e) => e.includes(field)), `${field} must be refused`);
    }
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

test('payment entry checks amount, date, method, reference and personal fields', () => {
    assert.deepEqual(OP.validatePayment(base, TODAY).errors, []);
    assert.ok(OP.validatePayment({ ...base, amount: 0 }, TODAY).errors.length > 0);
    assert.ok(OP.validatePayment({ ...base, amount: 200000 }, TODAY).errors.length > 0);
    assert.ok(OP.validatePayment({ ...base, date: '2027-01-01' }, TODAY).errors.some((e) => e.includes('future')));
    assert.ok(OP.validatePayment({ ...base, method: 'bitcoin' }, TODAY).errors.length > 0);
    assert.ok(OP.validatePayment({ ...base, reference: '' }, TODAY).errors.some((e) => e.includes('transaction or check number')));
    assert.deepEqual(OP.validatePayment({ ...base, method: 'cash', reference: '' }, TODAY).errors, [], 'cash needs no reference to be entered');
    assert.ok(OP.validatePayment({ ...base, dob: '1980-01-01' }, TODAY).errors.some((e) => e.includes('dob')));
    assert.ok(OP.validatePayment({ ...base, bankAccount: '123' }, TODAY).errors.some((e) => e.includes('bankAccount')));
});

test('evidence must fit the method and carry the same number', () => {
    const zelle = { ...base, method: 'zelle', reference: 'ZL-4481 22' };
    assert.deepEqual(OP.validateEvidence(zelle, { type: 'app_transaction', evidenceRef: 'zl448122' }).errors, []);
    assert.ok(OP.validateEvidence(zelle, { type: 'app_transaction', evidenceRef: 'ZL-9999-00' }).errors.some((e) => e.includes('does not match')));
    assert.ok(OP.validateEvidence(zelle, { type: 'check_deposit', evidenceRef: 'ZL448122' }).errors.some((e) => e.includes('cannot confirm')));
    const cash = { ...base, method: 'cash', reference: '' };
    assert.ok(OP.validateEvidence(cash, { type: 'bank_statement', evidenceRef: 'RCPT-0001' }).errors.some((e) => e.includes('signed receipt')));
    assert.deepEqual(OP.validateEvidence(cash, { type: 'signed_receipt', evidenceRef: 'RCPT-0001' }).errors, []);
    assert.ok(OP.validateEvidence(zelle, { type: 'app_transaction', evidenceRef: '12' }).errors.some((e) => e.includes('evidenceRef')));
});

test('a confirmation by the person who recorded it is self-evidence only', () => {
    const rec = { recordedBy: 'owner1' };
    assert.equal(OP.confirmationTrust(rec, 'owner1'), 'self_evidence');
    assert.equal(OP.confirmationTrust(rec, 'handler9'), 'third_party');
});

test('duplicates are caught by normalized reference, and by payer, amount and date when no reference', () => {
    const existing = [{ id: 'a', method: 'zelle', reference: 'ZL-4481 22', payerName: 'Maria Lopez', amount: 125.5, date: '2026-12-10' }];
    assert.equal(OP.findDuplicate(existing, { method: 'zelle', reference: 'zl448122' }).id, 'a');
    assert.equal(OP.findDuplicate(existing, { method: 'venmo', reference: 'ZL448122' }), undefined, 'a different method is not a duplicate');
    const cash = [{ id: 'c', method: 'cash', reference: '', payerName: 'Sam Oak', amount: 40, date: '2026-12-02' }];
    assert.equal(OP.findDuplicate(cash, { method: 'cash', reference: '', payerName: 'Sam Oak', amount: 40, date: '2026-12-02' }).id, 'c');
    assert.equal(OP.findDuplicate([{ ...existing[0], superseded: true }], { method: 'zelle', reference: 'ZL448122' }), undefined, 'a replaced record does not block');
});

test('totals count only third-party confirmed money as confirmed, and skip replaced records', () => {
    const recs = [
        { id: '1', method: 'zelle', amount: 100, date: '2026-12-01', status: 'confirmed', trust: 'third_party' },
        { id: '2', method: 'cash', amount: 50, date: '2026-12-02', status: 'confirmed', trust: 'self_evidence' },
        { id: '3', method: 'check', amount: 25, date: '2026-12-03', status: 'recorded' },
        { id: '4', method: 'venmo', amount: 10, date: '2026-12-04', status: 'disputed' },
        { id: '5', method: 'cash', amount: 999, date: '2026-12-05', status: 'recorded', superseded: true },
        { id: '6', method: 'cash', amount: 77, date: '2027-01-02', status: 'confirmed', trust: 'third_party' }
    ];
    const s = OP.summarize(recs, '2026-12');
    assert.equal(s.confirmedTotal, 100);
    assert.equal(s.selfEvidenceTotal, 50);
    assert.equal(s.unconfirmedTotal, 25);
    assert.equal(s.disputedTotal, 10);
    assert.equal(s.count, 4);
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

test('a payment handler may record and confirm, never more; a removed handler has no access', () => {
    assert.equal(SE.handlerCan({ scope: ['record', 'confirm'], active: true }, 'record'), true);
    assert.equal(SE.handlerCan({ scope: ['record'], active: true }, 'confirm'), false);
    assert.equal(SE.handlerCan({ scope: ['record', 'confirm'], active: false }, 'record'), false);
    assert.equal(SE.handlerCan(null, 'record'), false);
});
