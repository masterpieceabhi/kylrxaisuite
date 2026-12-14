/**
 * Rules for an employee deleting their own account (pure: no database, easy to test).
 *
 * Flow: the person asks to delete. Their sign-in stops at once. Their personal details are removed after WAIT_DAYS.
 * They can cancel until that day. Payroll, tax, time and other records the employer must keep by law are NOT deleted:
 * they stay with the company under its retention rules, keyed to the employee number, with no personal identifiers.
 */

const WAIT_DAYS = 30;

/** Person-record fields that identify the person. Cleared when the deletion runs. */
const PERSONAL_FIELDS = [
    'name', 'displayName', 'firstName', 'lastName', 'middleName', 'preferredName',
    'email', 'personalEmail', 'workEmail', 'phone', 'mobile', 'personalPhone',
    'address', 'addressLine1', 'addressLine2', 'street', 'city', 'zip', 'postalCode',
    'dob', 'dateOfBirth', 'birthDate', 'photo', 'photoUrl', 'avatarUrl',
    'emergencyContact', 'emergencyContactName', 'emergencyContactPhone',
    'pin', 'pinHash', 'totp', 'deviceCookie'
];

const DAY = 24 * 60 * 60 * 1000;

/** The calendar day (UTC, yyyy-mm-dd) of a date */
function dayOf(date) {
    return new Date(date).toISOString().slice(0, 10);
}

/** A new request, recorded on the person's record */
function newRequest({ now = new Date() } = {}) {
    const requested = new Date(now);
    const deleteOn = dayOf(new Date(requested.getTime() + WAIT_DAYS * DAY));
    return { state: 'scheduled', requestedAt: requested.toISOString(), deleteOn, waitDays: WAIT_DAYS };
}

/** Only a scheduled request can be cancelled, and only before its day */
function canCancel(request, today = dayOf(new Date())) {
    return Boolean(request) && request.state === 'scheduled' && today < request.deleteOn;
}

/** Due on or after its day, and still scheduled */
function isDue(request, today = dayOf(new Date())) {
    return Boolean(request) && request.state === 'scheduled' && today >= request.deleteOn;
}

/** The fields to write when the deletion runs: personal details blanked, the record kept for the employer's records */
function anonymisedPatch(now = new Date()) {
    const patch = {};
    for (const f of PERSONAL_FIELDS) patch[f] = null;
    patch.deletion = { state: 'done', deletedAt: new Date(now).toISOString() };
    patch.disabled = true;
    return patch;
}

module.exports = { WAIT_DAYS, PERSONAL_FIELDS, dayOf, newRequest, canCancel, isDue, anonymisedPatch };
