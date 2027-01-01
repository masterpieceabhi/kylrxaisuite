/**
 * Approved hours by day, as rows for a CSV file. For a company that runs payroll in its own payroll tool.
 * Reads our data only; nothing is sent to Gusto or anywhere else.
 *
 * The rules are the ones the Gusto hours send uses (services/gusto/time-sheets.js buildShifts):
 *   - only approved weeks
 *   - hourly people only: W-2, not salaried, not exempt (contractors are paid by invoice, not by time sheet)
 *   - one row per person per local work day, split into regular, overtime and double overtime hours
 * Anything left out is counted in `counts` and written to the X-Hours-Export-Counts header, so it is never dropped silently.
 */
const { toCsv } = require('./us-reports');

const CLASSES = [['regularHours', 'regular'], ['overtimeHours', 'overtime'], ['doubleTimeHours', 'doubleTime']];
const COLUMNS = [
    { key: 'employeeId', label: 'Employee ID' },
    { key: 'name', label: 'Name' },
    { key: 'email', label: 'Email' },
    { key: 'workDate', label: 'Work date' },
    { key: 'weekStart', label: 'Week starting' },
    { key: 'clockIn', label: 'Clock in (UTC)' },
    { key: 'clockOut', label: 'Clock out (UTC)' },
    { key: 'timeZone', label: 'Time zone' },
    { key: 'regular', label: 'Regular hours' },
    { key: 'overtime', label: 'Overtime hours' },
    { key: 'doubleTime', label: 'Double overtime hours' },
    { key: 'total', label: 'Total hours' }
];

const round3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
const isW2 = (p) => p.classification === 'W2' || !p.classification;

/** Spreadsheets run a cell that starts with = + - @ as a formula; such text gets a leading apostrophe. */
const safeText = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};

/** The fields this export needs from a user record (same meaning as services/gusto/mapping.js personFromDoc) */
function personFromRecord(id, d = {}) {
    const p = d.usProfile || {};
    return {
        id,
        employeeId: d.employeeId || null,
        name: d.name || null,
        email: d.email || null,
        classification: p.classification || null,
        payType: p.payType || null,
        flsa: p.flsaStatus || null,
        active: !/^(terminated|inactive|offboarded)$/i.test(String(d.status || 'Active'))
    };
}

/**
 * Rows and counts for one company and period (start and end are YYYY-MM-DD, both included).
 * `people` and `weeks` are what the company has; this function only sorts them out.
 */
function hoursByDay({ orgId, start, end, people, weeks }) {
    const byId = new Map(people.map((p) => [p.id, p]));
    const counts = { weeksNotApproved: 0, weeksSalaried: 0, weeksNoDayDetail: 0, weeksNoPerson: 0, weeksContractor: 0, daysNoShiftTimes: 0 };
    const rows = [];

    const ordered = weeks.filter((w) => w.orgId === orgId).sort((a, b) => String(a.weekStart).localeCompare(String(b.weekStart)));
    for (const w of ordered) {
        const weekEnd = w.weekEnd || addDays(w.weekStart, 6);
        if (weekEnd < start || w.weekStart > end) continue;
        const p = byId.get(w.userId);
        if (!p) { counts.weeksNoPerson++; continue; }
        if (!isW2(p)) { counts.weeksContractor++; continue; }
        if (w.status !== 'approved') { counts.weeksNotApproved++; continue; }
        if (p.payType === 'salary' || p.flsa === 'exempt' || w.exempt) { counts.weeksSalaried++; continue; }
        if (!Array.isArray(w.days)) { counts.weeksNoDayDetail++; continue; }

        for (const d of w.days) {
            if (!d || d.date < start || d.date > end) continue;
            const hours = Object.fromEntries(CLASSES.map(([k, name]) => [name, round3(d[k])]));
            const total = round3(hours.regular + hours.overtime + hours.doubleTime);
            if (total <= 0) continue;
            if (!d.startAt || !d.endAt || !(Date.parse(d.endAt) > Date.parse(d.startAt))) { counts.daysNoShiftTimes++; continue; }
            rows.push({
                employeeId: safeText(p.employeeId), name: safeText(p.name), email: safeText(p.email),
                workDate: d.date, weekStart: w.weekStart,
                clockIn: new Date(d.startAt).toISOString(), clockOut: new Date(d.endAt).toISOString(),
                timeZone: w.timeZone || 'UTC',
                regular: hours.regular, overtime: hours.overtime, doubleTime: hours.doubleTime, total
            });
        }
    }
    rows.sort((a, b) => (a.workDate === b.workDate ? String(a.name).localeCompare(String(b.name)) : a.workDate.localeCompare(b.workDate)));
    return { rows, counts };
}

/** CSV text for the rows, with the same escaping the other reports use */
function hoursCsv(rows) {
    return toCsv(COLUMNS, rows);
}

function addDays(iso, n) {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}

module.exports = { COLUMNS, personFromRecord, hoursByDay, hoursCsv, safeText };
