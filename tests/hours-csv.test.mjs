// Approved hours by day for a payroll tool the company runs itself (services/hours-csv.js). Pure functions, no Firestore.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const H = require('../services/hours-csv.js');

const ORG = 'org_1';
const hourly = (id, extra = {}) => H.personFromRecord(id, { orgId: ORG, employeeId: `E${id}`, name: `Person ${id}`, email: `${id}@x.test`, usProfile: { classification: 'W2', payType: 'hourly', flsaStatus: 'non-exempt' }, ...extra });
const day = (date, over = {}) => ({ date, regularHours: 8, overtimeHours: 0, doubleTimeHours: 0, startAt: `${date}T13:00:00.000Z`, endAt: `${date}T21:30:00.000Z`, ...over });
const week = (userId, over = {}) => ({ id: `${userId}_w`, orgId: ORG, userId, weekStart: '2027-01-04', weekEnd: '2027-01-10', status: 'approved', timeZone: 'America/Chicago', days: [day('2027-01-04'), day('2027-01-05')], ...over });

test('an approved hourly day becomes one row, split into the three kinds of hours', () => {
    const people = [hourly('a')];
    const weeks = [week('a', { days: [day('2027-01-04', { regularHours: 8, overtimeHours: 1.5, doubleTimeHours: 0.25 })] })];
    const { rows, counts } = H.hoursByDay({ orgId: ORG, start: '2027-01-01', end: '2027-01-10', people, weeks });
    assert.equal(rows.length, 1);
    assert.deepEqual(
        { id: rows[0].employeeId, name: rows[0].name, date: rows[0].workDate, reg: rows[0].regular, ot: rows[0].overtime, dt: rows[0].doubleTime, total: rows[0].total, tz: rows[0].timeZone },
        { id: 'Ea', name: 'Person a', date: '2027-01-04', reg: 8, ot: 1.5, dt: 0.25, total: 9.75, tz: 'America/Chicago' }
    );
    assert.equal(rows[0].clockIn, '2027-01-04T13:00:00.000Z');
    assert.equal(rows[0].clockOut, '2027-01-04T21:30:00.000Z');
    assert.deepEqual(counts, { weeksNotApproved: 0, weeksSalaried: 0, weeksNoDayDetail: 0, weeksNoPerson: 0, weeksContractor: 0, daysNoShiftTimes: 0 });
});

test('days outside the period are not exported', () => {
    const people = [hourly('a')];
    const weeks = [week('a', { days: [day('2027-01-04'), day('2027-01-11')] })];
    const { rows } = H.hoursByDay({ orgId: ORG, start: '2027-01-04', end: '2027-01-08', people, weeks });
    assert.deepEqual(rows.map((r) => r.workDate), ['2027-01-04']);
});

test('weeks that are not approved are counted and left out', () => {
    const people = [hourly('a')];
    const weeks = [week('a', { status: 'submitted' })];
    const { rows, counts } = H.hoursByDay({ orgId: ORG, start: '2027-01-01', end: '2027-01-10', people, weeks });
    assert.equal(rows.length, 0);
    assert.equal(counts.weeksNotApproved, 1);
});

test('salaried and exempt people are counted and left out', () => {
    const people = [hourly('s', { usProfile: { classification: 'W2', payType: 'salary' } }), hourly('x', { usProfile: { classification: 'W2', payType: 'hourly', flsaStatus: 'exempt' } })];
    const weeks = [week('s'), week('x')];
    const { rows, counts } = H.hoursByDay({ orgId: ORG, start: '2027-01-01', end: '2027-01-10', people, weeks });
    assert.equal(rows.length, 0);
    assert.equal(counts.weeksSalaried, 2);
});

test('contractors, people not found, and weeks without day detail are counted and left out', () => {
    const people = [hourly('c', { usProfile: { classification: '1099' } }), hourly('old')];
    const weeks = [week('c'), week('ghost'), week('old', { days: undefined })];
    const { rows, counts } = H.hoursByDay({ orgId: ORG, start: '2027-01-01', end: '2027-01-10', people, weeks });
    assert.equal(rows.length, 0);
    assert.equal(counts.weeksContractor, 1);
    assert.equal(counts.weeksNoPerson, 1);
    assert.equal(counts.weeksNoDayDetail, 1);
});

test('a day with hours but no clock times is counted, not exported with made-up times', () => {
    const people = [hourly('a')];
    const weeks = [week('a', { days: [day('2027-01-04', { startAt: null })] })];
    const { rows, counts } = H.hoursByDay({ orgId: ORG, start: '2027-01-01', end: '2027-01-10', people, weeks });
    assert.equal(rows.length, 0);
    assert.equal(counts.daysNoShiftTimes, 1);
});

test('a day with no hours at all is not a row and not counted', () => {
    const people = [hourly('a')];
    const weeks = [week('a', { days: [day('2027-01-04', { regularHours: 0 })] })];
    const { rows, counts } = H.hoursByDay({ orgId: ORG, start: '2027-01-01', end: '2027-01-10', people, weeks });
    assert.equal(rows.length, 0);
    assert.equal(counts.daysNoShiftTimes, 0);
});

test('weeks of another company are ignored', () => {
    const people = [hourly('a')];
    const weeks = [week('a', { orgId: 'org_other' })];
    const { rows } = H.hoursByDay({ orgId: ORG, start: '2027-01-01', end: '2027-01-10', people, weeks });
    assert.equal(rows.length, 0);
});

test('text that a spreadsheet would run as a formula is made harmless', () => {
    assert.equal(H.safeText('=HYPERLINK("x")'), '\'=HYPERLINK("x")');
    assert.equal(H.safeText('+1'), '\'+1');
    assert.equal(H.safeText('-cmd'), '\'-cmd');
    assert.equal(H.safeText('@SUM'), '\'@SUM');
    assert.equal(H.safeText('Ana Lopez'), 'Ana Lopez');
    assert.equal(H.safeText(null), '');
});

test('the CSV has the header, quotes names with commas, and ends with a newline', () => {
    const people = [hourly('a', { name: 'Lopez, Ana' })];
    const weeks = [week('a', { days: [day('2027-01-04')] })];
    const { rows } = H.hoursByDay({ orgId: ORG, start: '2027-01-01', end: '2027-01-10', people, weeks });
    const csv = H.hoursCsv(rows);
    const lines = csv.split('\n');
    assert.equal(lines[0], 'Employee ID,Name,Email,Work date,Week starting,Clock in (UTC),Clock out (UTC),Time zone,Regular hours,Overtime hours,Double overtime hours,Total hours');
    assert.ok(lines[1].startsWith('Ea,"Lopez, Ana",a@x.test,2027-01-04,2027-01-04'));
    assert.equal(csv.endsWith('\n'), true);
});
