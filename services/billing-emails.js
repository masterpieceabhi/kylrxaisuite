/**
 * Billing emails for owners: the upcoming charge, a receipt, a failed payment, a reminder, and suspension.
 * They go through the same sender as the other Onn HR emails. Nothing is sent when email is not set up,
 * when the company has turned notices off, or in a test run that passes its own sender.
 * A failed send is only logged: it never changes a charge or an account state.
 */
const R = require('./billing-rules');

let testSender = null;
/** Tests only: capture the emails instead of sending them. */
function setSenderForTests(fn) { testSender = fn; }

const DAY_MS = 86400000;
const daysBetween = (fromIso, toIso) => Math.round((Date.parse(toIso) - Date.parse(fromIso)) / DAY_MS);
const money = (cents) => R.money(cents || 0);
const cardLine = (pm) => (pm && pm.last4 ? (pm.brand || 'card') + ' ending ' + pm.last4 : 'the card on file');
const who = (org) => String((org && (org.Display_Name || org.displayName || org.name || org.Legal_Name)) || 'your company').trim();

/** Who gets billing mail: the billing email on the company, else the owner's work email. */
function recipientFor(org, people) {
    const owner = (people || []).find((p) => /owner/i.test(String(p.role || '')) && p.email);
    return (org && (org.billingEmail || org.email)) || (owner && owner.email) || null;
}

async function deliver(org, mail) {
    if (!mail || !mail.to) return false;
    if (org && org.noticesEmail === false) return false;
    if (!testSender) {
        if (process.env.NOTICES_EMAIL === 'off') return false;
        if (!((process.env.SMTP_USER && process.env.SMTP_PASS) || process.env.RESEND_API_KEY)) return false;
    }
    try {
        await (testSender || require('../utils/email').sendEmail)(mail);
        return true;
    } catch (e) {
        require('../utils/logger').warn('[BillingEmail] ' + String(mail.subject).slice(0, 60) + ' could not be sent: ' + String(e.message).slice(0, 160));
        return false;
    }
}

function upcomingMail({ to, org, plan, interval, chargeDate, amountCents, periodStart, periodEnd, people, pm, isTrial }) {
    const cadence = interval === 'annual' ? 'yearly' : 'monthly';
    const lines = [
        isTrial ? 'Your free trial of ' + plan.name + ' ends on ' + chargeDate + '.' : 'Your ' + plan.name + ' plan renews on ' + chargeDate + '.',
        'On ' + chargeDate + ' we will charge ' + money(amountCents) + ' (' + cadence + ', before any tax) to ' + cardLine(pm) + '.',
        'It covers ' + periodStart + ' to ' + periodEnd + ' for ' + people + ' billed ' + (people === 1 ? 'person' : 'people') + '. ' + (plan.pricing === 'per_location' ? 'The price is ' + money(plan.locationCents) + ' per location a month, with ' + (plan.maxEmployees ? 'up to ' + plan.maxEmployees + ' people' : 'unlimited staff') : 'The base price includes up to ' + plan.includedEmployees + ' people, and each person after that adds ' + money(plan.perEmployeeCents)) + '.',
        'To change the plan or the card, open Owner settings in Onn HR before that date.'
    ];
    return { to, subject: 'Onn HR: your charge of ' + money(amountCents) + ' on ' + chargeDate, text: 'Hello,\n\n' + lines.join('\n\n') + '\n\nOnn HR\n' + who(org) };
}

function receiptMail({ to, org, invoice, pm }) {
    const p = invoice.period || {};
    const lines = [
        'We received your payment of ' + money(invoice.totalCents) + '. Invoice ' + invoice.number + '.',
        'Plan: ' + invoice.planName + ' (' + (invoice.interval === 'annual' ? 'yearly' : 'monthly') + ').',
        'Period: ' + p.start + ' to ' + p.end + '. Billed people: ' + (invoice.headcount && invoice.headcount.billable != null ? invoice.headcount.billable : 'n/a') + '.',
        'Paid with ' + cardLine(pm) + '.'
    ];
    return { to, subject: 'Onn HR: receipt for invoice ' + invoice.number, text: 'Hello,\n\n' + lines.join('\n\n') + '\n\nOnn HR\n' + who(org) };
}

function failedMail({ to, org, invoice, pm, graceEndsAt }) {
    const reason = invoice.lastFailureReason === 'card_declined' ? 'the card was declined' : 'the payment did not go through';
    const lines = [
        'We could not charge ' + money(invoice.totalCents) + ' for invoice ' + invoice.number + ' to ' + cardLine(pm) + ': ' + reason + '.',
        'We will try again automatically. To avoid a pause, update your card in Owner settings' + (graceEndsAt ? ' before ' + graceEndsAt : '') + '.',
        'If the payment is still unpaid after that, the account becomes read-only until the balance is paid.'
    ];
    return { to, subject: 'Onn HR: payment failed for invoice ' + invoice.number, text: 'Hello,\n\n' + lines.join('\n\n') + '\n\nOnn HR\n' + who(org) };
}

function reminderMail({ to, org, invoice, graceEndsAt }) {
    const lines = [
        'Invoice ' + invoice.number + ' for ' + money(invoice.totalCents) + ' is still unpaid.',
        'Please update your card in Owner settings. The account becomes read-only after ' + (graceEndsAt || 'the grace period') + '.'
    ];
    return { to, subject: 'Onn HR: reminder, invoice ' + invoice.number + ' is unpaid', text: 'Hello,\n\n' + lines.join('\n\n') + '\n\nOnn HR\n' + who(org) };
}

function suspendedMail({ to, org, invoice }) {
    const lines = [
        'The account is now read-only because invoice ' + invoice.number + ' (' + money(invoice.totalCents) + ') was not paid within the grace period.',
        'Update your card and pay the balance in Owner settings to restore full access. Your data is kept.'
    ];
    return { to, subject: 'Onn HR: your account is read-only', text: 'Hello,\n\n' + lines.join('\n\n') + '\n\nOnn HR\n' + who(org) };
}


function subscribedMail({ to, org, plan, interval, firstChargeDate, amountCents, isTrial, people }) {
    const cadence = interval === 'annual' ? 'yearly' : 'monthly';
    const lines = [
        'Thank you for choosing ' + plan.name + ' (' + cadence + ') for ' + who(org) + '.',
        isTrial
            ? 'Your free trial runs until ' + firstChargeDate + '. Your first invoice of ' + money(amountCents) + ' (before any tax) is issued that day and charged to your card on file.'
            : 'Your first invoice of ' + money(amountCents) + ' (before any tax) is issued now and charged to your card on file.',
        (plan.pricing === 'per_location' ? 'The price is ' + money(plan.locationCents) + ' per location a month, with ' + (plan.maxEmployees ? 'up to ' + plan.maxEmployees + ' people' : 'unlimited staff') + ' (' + people + ' billed now).' : 'The base price includes up to ' + plan.includedEmployees + ' people (' + people + ' billed now). Each person after that adds ' + money(plan.perEmployeeCents) + ' a month.'),
        'You will get an email before each charge, and an invoice and receipt for each payment.'
    ];
    return { to, subject: 'Onn HR: your subscription to ' + plan.name + ' has started', text: 'Hello,\n\n' + lines.join('\n\n') + '\n\nOnn HR\n' + who(org) };
}

function invoiceMail({ to, org, invoice, pm, chargeDate }) {
    const p = invoice.period || {};
    const lines = [
        'Invoice ' + invoice.number + ' for ' + money(invoice.totalCents) + ' (' + invoice.planName + ', ' + (invoice.interval === 'annual' ? 'yearly' : 'monthly') + ').',
        'Period: ' + p.start + ' to ' + p.end + '. Billed people: ' + (invoice.headcount && invoice.headcount.billable != null ? invoice.headcount.billable : 'n/a') + '.',
        (invoice.totalCents > 0 ? 'We will charge ' + cardLine(pm) + (chargeDate ? ' on ' + chargeDate : ' now') + '.' : 'No charge is due for this period.')
    ];
    return { to, subject: 'Onn HR: invoice ' + invoice.number + ' for ' + money(invoice.totalCents), text: 'Hello,\n\n' + lines.join('\n\n') + '\n\nOnn HR\n' + who(org) };
}

function upgradeMail({ to, org, plan, people, locations, reason }) {
    const lines = [
        'Your renewal date has arrived, but ' + who(org) + ' no longer fits the ' + plan.name + ' plan (' + people + ' people, ' + locations + (locations === 1 ? ' location' : ' locations') + ').',
        reason + ' No invoice was issued and nothing was charged.',
        'Open Owner settings and choose Growth (unlimited staff) to renew. Renewal runs again once the plan changes.'
    ];
    return { to, subject: 'Onn HR: upgrade needed to renew', text: 'Hello,\n\n' + lines.join('\n\n') + '\n\nOnn HR\n' + who(org) };
}

module.exports = { upgradeMail, setSenderForTests, recipientFor, deliver, daysBetween, upcomingMail, receiptMail, failedMail, reminderMail, suspendedMail, subscribedMail, invoiceMail };
