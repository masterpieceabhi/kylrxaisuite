/**
 * Offline payment status (pure). Simple by design: each item (a job, a bill, a sale) is either PAID or NOT PAID, with an
 * optional note. The app does not check bank or payment-app transactions and does not move money. Anyone the owner
 * allows (a payment handler or a team member) can mark an item paid.
 *
 * Every change is kept in the audit log by the route, so nothing is lost when a status changes.
 */

const METHODS = ['cash', 'check', 'zelle', 'venmo', 'cash_app', 'other'];
const STATUSES = ['not_paid', 'paid'];
// Fields that must never be sent with a record (personal identifiers and bank details)
const FORBIDDEN_FIELDS = ['ssn', 'socialSecurity', 'dob', 'dateOfBirth', 'birthdate', 'driversLicense', 'license', 'licenseNumber', 'bankAccount', 'accountNumber', 'routing', 'routingNumber', 'cardNumber'];

const round2 = (n) => Math.round(n * 100) / 100;
const isIsoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** Checks one item as entered. Returns { errors, value }. */
function validateItem(input, todayIso) {
    const errors = [];
    const b = input || {};
    const value = {};
    Object.keys(b).forEach((k) => {
        if (FORBIDDEN_FIELDS.some((f) => f.toLowerCase() === k.toLowerCase())) errors.push(`${k} is not allowed here: do not send personal ID or bank details`);
    });
    const payer = String(b.payerName || '').trim();
    if (payer.length < 2 || payer.length > 80) errors.push('name must be 2 to 80 characters');
    else value.payerName = payer;
    const amount = Number(b.amount);
    if (!(amount >= 0.01 && amount <= 100000)) errors.push('amount must be between 0.01 and 100000');
    else value.amount = round2(amount);
    if (!isIsoDate(b.date)) errors.push('date must be a valid date (YYYY-MM-DD)');
    else if (todayIso && b.date > todayIso) errors.push('date cannot be in the future');
    else value.date = b.date;
    // How it was paid is optional and only for the record
    value.method = METHODS.includes(b.method) ? b.method : null;
    value.note = String(b.note || '').trim().slice(0, 200);
    value.status = STATUSES.includes(b.status) ? b.status : 'not_paid';
    return { errors, value };
}

/** Totals for a month ('YYYY-MM'): what is paid and what is still not paid */
function summarize(items, month) {
    const mine = (items || []).filter((r) => String(r.date || '').startsWith(month));
    const sum = (list) => round2(list.reduce((s, r) => s + Number(r.amount || 0), 0));
    const paid = mine.filter((r) => r.status === 'paid');
    const notPaid = mine.filter((r) => r.status !== 'paid');
    return { month, count: mine.length, paidCount: paid.length, notPaidCount: notPaid.length, paidTotal: sum(paid), notPaidTotal: sum(notPaid) };
}

module.exports = { METHODS, STATUSES, FORBIDDEN_FIELDS, validateItem, summarize };
