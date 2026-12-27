/**
 * Billing rules (pure, no I/O). Money is always whole cents.
 *
 * Plan = base fee + per-active-employee price per month, with a monthly minimum, a trial length and
 * an annual-prepay discount. The plan catalog is DATA (editable by the platform operator), never code.
 * Prices, taxes and dunning timing below are defaults, not advice: confirm tax handling with an advisor.
 */

const DAY = 86400000;

/**
 * Onn HR: one plan. $99 a month flat includes up to 9 employees; each employee above 9 is $9 a month.
 * Yearly: $999 up front for the base plan (introductory price, valid 6 months, then reviewed); extra employees
 * above 9 are still billed monthly at $9 each, times 12.
 */
const DEFAULT_PLANS = [
    { id: 'onnhr', name: 'Onn HR', baseFeeCents: 9900, includedEmployees: 9, perEmployeeCents: 900, minimumCents: 9900, annualPriceCents: 99900, trialDays: 14, annualDiscountPct: 0, active: false },
    { id: 'starter', name: 'Starter', pricing: 'per_location', locationCents: 2900, maxEmployees: 15, minLocations: 1, baseFeeCents: 0, includedEmployees: 0, perEmployeeCents: 0, minimumCents: 0, annualPriceCents: null, annualDiscountPct: 0, trialDays: 14, active: true },
    { id: 'growth', name: 'Growth', pricing: 'per_location', locationCents: 5900, maxEmployees: null, minLocations: 1, baseFeeCents: 0, includedEmployees: 0, perEmployeeCents: 0, minimumCents: 0, annualPriceCents: null, annualDiscountPct: 0, trialDays: 14, active: true },
    { id: 'multisite', name: 'Multi-Site', pricing: 'per_location', locationCents: 4900, maxEmployees: null, minLocations: 3, baseFeeCents: 0, includedEmployees: 0, perEmployeeCents: 0, minimumCents: 0, annualPriceCents: null, annualDiscountPct: 0, trialDays: 14, active: true }
];

/** Dunning: days after the first failed payment on which a retry runs, and when the account goes read-only */
const DEFAULT_DUNNING = { retryAfterDays: [1, 3, 5, 7], graceDays: 14, reminderEmailDays: [0, 3, 7, 12] };

const STATES = ['trial', 'active', 'past_due', 'suspended', 'cancelled'];
const INTERVALS = ['monthly', 'annual'];

const isInt = (n) => Number.isInteger(n);

function validatePlan(input) {
    const errors = [];
    const b = input || {};
    const id = String(b.id || '').trim().toLowerCase();
    if (!/^[a-z0-9_-]{2,32}$/.test(id)) errors.push('id must be 2-32 letters, numbers, - or _');
    const name = String(b.name || '').trim();
    if (!name) errors.push('name is required');
    const money = (k) => {
        const v = Number(b[k]);
        if (!isInt(v) || v < 0 || v > 100000000) { errors.push(`${k} must be a whole number of cents, 0 or more`); return 0; }
        return v;
    };
    const perLocation = b.pricing === 'per_location';
    const baseFeeCents = (perLocation && b.baseFeeCents === undefined) ? 0 : money('baseFeeCents');
    const perEmployeeCents = (perLocation && b.perEmployeeCents === undefined) ? 0 : money('perEmployeeCents');
    const minimumCents = b.minimumCents === undefined ? 0 : money('minimumCents');
    const includedEmployees = b.includedEmployees === undefined ? 0 : Number(b.includedEmployees);
    if (!isInt(includedEmployees) || includedEmployees < 0 || includedEmployees > 100000) errors.push('includedEmployees must be a whole number, 0 or more');
    const annualPriceCents = (b.annualPriceCents === undefined || b.annualPriceCents === null) ? null : money('annualPriceCents');
    const trialDays = b.trialDays === undefined ? 14 : Number(b.trialDays);
    if (!isInt(trialDays) || trialDays < 0 || trialDays > 120) errors.push('trialDays must be a whole number from 0 to 120');
    const annualDiscountPct = b.annualDiscountPct === undefined ? 0 : Number(b.annualDiscountPct);
    if (!(annualDiscountPct >= 0 && annualDiscountPct <= 60)) errors.push('annualDiscountPct must be between 0 and 60');
    const pricing = b.pricing === 'per_location' ? 'per_location' : 'flat';
    const locationCents = b.locationCents === undefined ? 0 : money('locationCents');
    const maxEmployees = (b.maxEmployees === undefined || b.maxEmployees === null) ? null : Number(b.maxEmployees);
    if (maxEmployees !== null && (!isInt(maxEmployees) || maxEmployees < 1)) errors.push('maxEmployees must be a whole number of 1 or more, or empty for unlimited');
    const minLocations = b.minLocations === undefined ? 1 : Number(b.minLocations);
    if (!isInt(minLocations) || minLocations < 1 || minLocations > 1000) errors.push('minLocations must be a whole number from 1 to 1000');
    if (pricing === 'per_location' && locationCents <= 0) errors.push('locationCents is required for per-location plans');
    return { errors, value: errors.length ? null : { id, name: name.slice(0, 60), baseFeeCents, includedEmployees, perEmployeeCents, minimumCents, annualPriceCents, trialDays, annualDiscountPct, active: b.active !== false, pricing, locationCents, maxEmployees, minLocations } };
}

/** Who counts as billable headcount on the billing-day snapshot */
function countBillable(people, opts = {}) {
    let employees = 0; let contractors = 0;
    for (const p of people || []) {
        if (!p || !p.employeeId) continue;
        if (/^terminated$/i.test(String(p.status || ''))) continue;
        const contractor = (p.usProfile && p.usProfile.classification === '1099') || /^(contractor|1099)$/i.test(String(p.employeeType || p.workerType || ''));
        if (contractor) contractors += 1; else employees += 1;
    }
    const billable = employees + (opts.includeContractors ? contractors : 0);
    return { employees, contractors, billable, includeContractors: Boolean(opts.includeContractors) };
}

/** One month at a given headcount. Annual: 12 months with the annual discount, charged up front. */
function priceCycle(plan, headcount, interval = 'monthly', locations = 1) {
    if (plan.pricing === 'per_location') {
        const sites = Math.max(plan.minLocations || 1, Math.floor(locations || 1));
        const monthly = plan.locationCents * sites;
        if (interval === 'annual') {
            const gross = monthly * 12;
            const discount = Math.round(gross * (plan.annualDiscountPct || 0) / 100);
            return { baseCents: gross, usageCents: 0, minimumTopUpCents: 0, discountCents: discount, totalCents: gross - discount, extraEmployees: 0, locations: sites };
        }
        return { baseCents: monthly, usageCents: 0, minimumTopUpCents: 0, discountCents: 0, totalCents: monthly, extraEmployees: 0, locations: sites };
    }
    const extra = Math.max(0, Math.floor(headcount || 0) - (plan.includedEmployees || 0));
    const usage = extra * plan.perEmployeeCents;
    const monthly = Math.max(plan.baseFeeCents + usage, plan.minimumCents || 0);
    if (interval === 'annual' && plan.annualPriceCents != null) {
        return { baseCents: plan.annualPriceCents, usageCents: usage * 12, minimumTopUpCents: 0, discountCents: 0, totalCents: plan.annualPriceCents + usage * 12, extraEmployees: extra };
    }
    if (interval === 'annual') {
        const gross = monthly * 12;
        const discount = Math.round(gross * (plan.annualDiscountPct || 0) / 100);
        return { baseCents: plan.baseFeeCents * 12, usageCents: usage * 12, minimumTopUpCents: Math.max(0, (monthly - plan.baseFeeCents - usage)) * 12, discountCents: discount, totalCents: gross - discount, extraEmployees: extra };
    }
    return { baseCents: plan.baseFeeCents, usageCents: usage, minimumTopUpCents: Math.max(0, monthly - plan.baseFeeCents - usage), discountCents: 0, totalCents: monthly, extraEmployees: extra };
}

/** Null when the company fits the plan; otherwise the reason it does not, shown to the owner. */
function planFit(plan, headcount, locations) {
    if (!plan || plan.pricing !== 'per_location') return null;
    if (plan.maxEmployees != null && headcount > plan.maxEmployees) return `${plan.name} covers up to ${plan.maxEmployees} people. Choose Growth for unlimited staff.`;
    if ((locations || 1) < (plan.minLocations || 1)) return `${plan.name} needs at least ${plan.minLocations} locations.`;
    return null;
}

const iso = (d) => d.toISOString().slice(0, 10);
const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s)); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; };
const addDays = (d, n) => new Date(d.getTime() + n * DAY);
const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** Same calendar day next month/year, clamped to the month's length (31st -> 28th/30th) */
function addMonths(d, n) {
    const y = d.getUTCFullYear(); const m = d.getUTCMonth() + n;
    const yy = y + Math.floor(m / 12); const mm = ((m % 12) + 12) % 12;
    return new Date(Date.UTC(yy, mm, Math.min(d.getUTCDate(), daysInMonth(yy, mm))));
}

/** The billing period [start, end) of the given interval that contains `onDate`, anchored on `anchorIso` */
function periodFor(anchorIso, interval, onDateIso) {
    const anchor = parse(anchorIso); const on = parse(onDateIso);
    const step = interval === 'annual' ? 12 : 1;
    let k = Math.max(0, Math.floor(((on.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + (on.getUTCMonth() - anchor.getUTCMonth())) / step));
    let start = addMonths(anchor, k * step);
    while (start > on && k > 0) { k -= 1; start = addMonths(anchor, k * step); }
    while (addMonths(anchor, (k + 1) * step) <= on) { k += 1; start = addMonths(anchor, k * step); }
    return { start: iso(start), end: iso(addMonths(anchor, (k + 1) * step)) };
}

/**
 * Plan change in the middle of a period: credit the unused part of what was paid, charge the rest of
 * the period on the new plan. Returns two signed amounts and their net (positive = customer owes).
 */
function prorate(oldTotalCents, newTotalCents, periodStartIso, periodEndIso, changeIso) {
    const s = parse(periodStartIso); const e = parse(periodEndIso); const c = parse(changeIso);
    const total = Math.round((e - s) / DAY);
    const left = Math.min(total, Math.max(0, Math.round((e - c) / DAY)));
    if (total <= 0) return { daysTotal: 0, daysLeft: 0, creditCents: 0, chargeCents: 0, netCents: 0 };
    const creditCents = Math.round(oldTotalCents * left / total);
    const chargeCents = Math.round(newTotalCents * left / total);
    return { daysTotal: total, daysLeft: left, creditCents, chargeCents, netCents: chargeCents - creditCents };
}

/**
 * Builds invoice lines and totals. `credits` are account credits applied (never below zero total).
 * Tax is a PLACEHOLDER: pass taxRatePct (default 0) once a tax service/advisor says what applies.
 */
function buildInvoice({ plan, interval = 'monthly', headcount, locations = 1, period, adjustments = [], creditAvailableCents = 0, taxRatePct = 0, trial = false }) {
    const lines = [];
    const price = priceCycle(plan, headcount, interval, locations);
    const unit = interval === 'annual' ? 'year' : 'month';
    if (trial) {
        lines.push({ key: 'trial', description: `${plan.name} plan trial (${period.start} to ${period.end})`, quantity: 1, unitCents: 0, amountCents: 0 });
    } else {
        const yearlyFlat = interval === 'annual' && plan.annualPriceCents != null;
        const included = plan.includedEmployees || 0;
        if (yearlyFlat) lines.push({ key: 'base', description: `${plan.name} plan yearly price (up to ${included} employees)`, quantity: 1, unitCents: plan.annualPriceCents, amountCents: price.baseCents });
        else if (plan.pricing === 'per_location') lines.push({ key: 'base', description: `${plan.name} plan: ${price.locations} location${price.locations === 1 ? '' : 's'} at $${(plan.locationCents / 100).toFixed(2)} per location per ${unit}`, quantity: price.locations * (interval === 'annual' ? 12 : 1), unitCents: plan.locationCents, amountCents: price.baseCents });
        else lines.push({ key: 'base', description: included ? `${plan.name} plan base fee per ${unit} (up to ${included} employees)` : `${plan.name} plan base fee per ${unit}`, quantity: interval === 'annual' ? 12 : 1, unitCents: plan.baseFeeCents, amountCents: price.baseCents });
        if (price.usageCents > 0) lines.push({ key: 'usage', description: `Employees above ${included} (${price.extraEmployees} on ${period.snapshotDate || period.start}) at ${(plan.perEmployeeCents / 100).toFixed(2)} per employee per month`, quantity: price.extraEmployees * (interval === 'annual' ? 12 : 1), unitCents: plan.perEmployeeCents, amountCents: price.usageCents });
        if (price.minimumTopUpCents > 0) lines.push({ key: 'minimum', description: `Minimum charge top-up (minimum ${(plan.minimumCents / 100).toFixed(2)} per month)`, quantity: 1, unitCents: price.minimumTopUpCents, amountCents: price.minimumTopUpCents });
        if (price.discountCents > 0) lines.push({ key: 'discount', description: `Annual prepay discount (${plan.annualDiscountPct}%)`, quantity: 1, unitCents: -price.discountCents, amountCents: -price.discountCents });
    }
    for (const a of adjustments) lines.push({ key: a.key || 'adjustment', description: String(a.description).slice(0, 160), quantity: 1, unitCents: a.amountCents, amountCents: a.amountCents });
    const subtotalCents = lines.reduce((s, l) => s + l.amountCents, 0);
    const taxableCents = Math.max(0, subtotalCents);
    const taxCents = Math.round(taxableCents * (taxRatePct || 0) / 100);
    const gross = Math.max(0, subtotalCents) + taxCents;
    const creditAppliedCents = Math.min(Math.max(0, creditAvailableCents), gross);
    return {
        lines, subtotalCents, taxCents, taxRatePct: taxRatePct || 0, taxNote: 'Tax is a placeholder. Confirm sales tax handling with a US tax advisor.',
        creditAppliedCents, totalCents: gross - creditAppliedCents,
        negativeCreditCents: subtotalCents < 0 ? -subtotalCents : 0
    };
}

const isReadOnly = (state) => state === 'suspended' || state === 'cancelled';

/** Where a trial ends (ISO date) */
const trialEnd = (startIso, trialDays) => iso(addDays(parse(startIso), trialDays));

/**
 * Account state after something happened. Pure state machine:
 *  trial_ended(hasPaymentMethod)  trial -> active (paid next) or past_due when no payment method
 *  payment_succeeded               any except cancelled -> active, clears dunning
 *  payment_failed                  trial/active -> past_due, starts the grace clock; stays put otherwise
 *  grace_expired                   past_due -> suspended
 *  cancel                          any -> cancelled
 *  reactivate                      cancelled/suspended -> active after payment (use payment_succeeded)
 */
function nextState(account, event, nowIso, dunning = DEFAULT_DUNNING) {
    const a = { ...account };
    const now = String(nowIso).slice(0, 10);
    switch (event.type) {
        case 'trial_ended':
            if (a.state === 'trial') { a.state = event.hasPaymentMethod ? 'active' : 'past_due'; if (a.state === 'past_due') { a.firstFailedAt = a.firstFailedAt || now; a.graceEndsAt = iso(addDays(parse(now), dunning.graceDays)); } }
            break;
        case 'payment_succeeded':
            if (a.state !== 'cancelled') { a.state = 'active'; a.firstFailedAt = null; a.graceEndsAt = null; a.dunningAttempts = 0; }
            break;
        case 'payment_failed':
            if (a.state === 'trial' || a.state === 'active') { a.state = 'past_due'; a.firstFailedAt = now; a.graceEndsAt = iso(addDays(parse(now), dunning.graceDays)); }
            a.dunningAttempts = (a.dunningAttempts || 0) + 1;
            break;
        case 'grace_expired':
            if (a.state === 'past_due') a.state = 'suspended';
            break;
        case 'cancel':
            a.state = 'cancelled';
            break;
        default: break;
    }
    return a;
}

/** What dunning should do today for an account: retry a charge, send a reminder, or suspend */
function dunningAction(account, todayIso, dunning = DEFAULT_DUNNING) {
    if (account.state !== 'past_due' || !account.firstFailedAt) return { action: 'none' };
    const since = Math.round((parse(todayIso) - parse(account.firstFailedAt)) / DAY);
    if (account.graceEndsAt && todayIso >= account.graceEndsAt) return { action: 'suspend', daysSinceFailure: since };
    const retry = dunning.retryAfterDays.includes(since);
    const remind = dunning.reminderEmailDays.includes(since);
    return { action: retry ? 'retry' : (remind ? 'remind' : 'none'), remind, daysSinceFailure: since, daysToSuspension: account.graceEndsAt ? Math.round((parse(account.graceEndsAt) - parse(todayIso)) / DAY) : null };
}

/** Is the account due a new invoice today? (period end reached) */
function invoiceDue(account, todayIso) {
    if (['cancelled', 'suspended'].includes(account.state)) return false;
    if (account.state === 'trial') return Boolean(account.trialEndsAt) && todayIso >= account.trialEndsAt;
    return Boolean(account.currentPeriodEnd) && todayIso >= account.currentPeriodEnd;
}

function money(cents, cur = 'USD') {
    const sign = cents < 0 ? '-' : '';
    return `${sign}$${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${cur === 'USD' ? '' : ' ' + cur}`;
}

module.exports = { DEFAULT_PLANS, planFit, DEFAULT_DUNNING, STATES, INTERVALS, validatePlan, countBillable, priceCycle, periodFor, addMonths, prorate, buildInvoice, isReadOnly, trialEnd, nextState, dunningAction, invoiceDue, money, iso, parse, addDays };
