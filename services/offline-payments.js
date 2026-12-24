/**
 * Offline payment records (pure). The app records money that was paid OUTSIDE the app (cash, check, Zelle, Venmo,
 * Cash App, other). It never moves money. A record starts as "recorded". It becomes "confirmed" only when evidence
 * is attached that matches the record, and a person other than the one who recorded it confirms it (or the owner
 * confirms their own record with evidence, marked "self_evidence" so it is never counted as third-party proof).
 *
 * Records are never edited or deleted. A correction is a new record with `replaces` pointing at the old one.
 */

const METHODS = ['cash', 'check', 'zelle', 'venmo', 'cash_app', 'other'];
// Methods whose payment has a transaction or check number that must match the evidence
const NEEDS_REFERENCE = ['check', 'zelle', 'venmo', 'cash_app'];
// Evidence types a confirmer can attach, and which methods each one can confirm
const EVIDENCE = {
    app_transaction: { label: 'Transaction screen or statement line', methods: ['zelle', 'venmo', 'cash_app', 'other'] },
    bank_statement: { label: 'Bank statement line', methods: ['check', 'zelle', 'venmo', 'cash_app', 'other'] },
    check_deposit: { label: 'Check image and deposit slip', methods: ['check'] },
    signed_receipt: { label: 'Signed cash receipt', methods: ['cash', 'other'] }
};
const STATUSES = ['recorded', 'confirmed', 'disputed'];
// Fields that must never be sent with a payment record (personal identifiers and bank details)
const FORBIDDEN_FIELDS = ['ssn', 'socialSecurity', 'dob', 'dateOfBirth', 'birthdate', 'driversLicense', 'license', 'licenseNumber', 'bankAccount', 'accountNumber', 'routing', 'routingNumber', 'cardNumber'];

const round2 = (n) => Math.round(n * 100) / 100;
const normRef = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const isIsoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** Checks one payment as entered. Returns { errors, value }. `todayIso` stops future dates. */
function validatePayment(input, todayIso) {
    const errors = [];
    const b = input || {};
    const value = {};
    Object.keys(b).forEach((k) => {
        if (FORBIDDEN_FIELDS.some((f) => f.toLowerCase() === k.toLowerCase())) errors.push(`${k} is not allowed here: do not send personal ID or bank details`);
    });
    const payer = String(b.payerName || '').trim();
    if (payer.length < 2 || payer.length > 80) errors.push('payerName must be 2 to 80 characters');
    else value.payerName = payer;
    const amount = Number(b.amount);
    if (!(amount >= 0.01 && amount <= 100000)) errors.push('amount must be between 0.01 and 100000');
    else value.amount = round2(amount);
    if (!isIsoDate(b.date)) errors.push('date must be a valid date (YYYY-MM-DD)');
    else if (todayIso && b.date > todayIso) errors.push('date cannot be in the future');
    else value.date = b.date;
    if (!METHODS.includes(b.method)) errors.push(`method must be one of: ${METHODS.join(', ')}`);
    else value.method = b.method;
    const ref = String(b.reference || '').trim().slice(0, 64);
    if (value.method && NEEDS_REFERENCE.includes(value.method) && normRef(ref).length < 4) errors.push(`${value.method} payments need the transaction or check number (at least 4 letters or digits)`);
    value.reference = ref;
    value.note = String(b.note || '').trim().slice(0, 200);
    return { errors, value };
}

/**
 * Can this evidence confirm this record? Returns { errors }.
 * Cash needs a signed receipt; the receipt number must be given. Other methods need the reference number on the
 * evidence to match the record's reference (ignoring spaces, case and punctuation).
 */
function validateEvidence(record, evidence) {
    const errors = [];
    const e = evidence || {};
    const kind = EVIDENCE[e.type];
    if (!kind) return { errors: [`evidenceType must be one of: ${Object.keys(EVIDENCE).join(', ')}`] };
    if (!kind.methods.includes(record.method)) errors.push(`${kind.label} cannot confirm a ${record.method} payment`);
    const evRef = normRef(e.evidenceRef);
    if (evRef.length < 4) errors.push('evidenceRef is required: the transaction, check or receipt number from the evidence');
    if (record.method !== 'cash' && normRef(record.reference) && evRef !== normRef(record.reference)) {
        errors.push('the evidence number does not match the reference on this payment');
    }
    if (record.method === 'cash' && e.type !== 'signed_receipt') errors.push('cash payments need a signed receipt');
    return { errors };
}

/**
 * Confirmation trust. A confirmer who is someone else is third-party evidence; the person who recorded it may still
 * confirm with evidence, but it is marked self_evidence and is shown separately.
 */
function confirmationTrust(record, confirmerId) {
    return record.recordedBy === confirmerId ? 'self_evidence' : 'third_party';
}

/** Duplicate check: same method and same normalized reference (or same payer, amount and date when there is none) */
function findDuplicate(records, candidate) {
    return (records || []).find((r) => {
        if (r.superseded) return false;
        if (r.method !== candidate.method) return false;
        if (normRef(candidate.reference) && normRef(r.reference) === normRef(candidate.reference)) return true;
        return !normRef(candidate.reference) && r.payerName === candidate.payerName && r.amount === candidate.amount && r.date === candidate.date;
    });
}

/**
 * Totals for a month ('YYYY-MM'). Superseded records (replaced by a correction) are left out. Only third-party
 * confirmed amounts count as "confirmed". Self-evidence and unconfirmed amounts are shown apart so they are never
 * mistaken for proof.
 */
function summarize(records, month) {
    const live = (records || []).filter((r) => !r.superseded && String(r.date || '').startsWith(month));
    const sum = (list) => round2(list.reduce((s, r) => s + Number(r.amount || 0), 0));
    const confirmed = live.filter((r) => r.status === 'confirmed' && r.trust === 'third_party');
    const selfEvidence = live.filter((r) => r.status === 'confirmed' && r.trust === 'self_evidence');
    const unconfirmed = live.filter((r) => r.status === 'recorded');
    const disputed = live.filter((r) => r.status === 'disputed');
    return {
        month, count: live.length,
        confirmedTotal: sum(confirmed), selfEvidenceTotal: sum(selfEvidence), unconfirmedTotal: sum(unconfirmed), disputedTotal: sum(disputed),
        byMethod: METHODS.map((m) => ({ method: m, total: sum(live.filter((r) => r.method === m)), count: live.filter((r) => r.method === m).length })).filter((x) => x.count > 0)
    };
}

module.exports = { METHODS, NEEDS_REFERENCE, EVIDENCE, STATUSES, FORBIDDEN_FIELDS, validatePayment, validateEvidence, confirmationTrust, findDuplicate, summarize, normRef };
