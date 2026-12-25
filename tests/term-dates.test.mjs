import assert from "node:assert/strict";
import test from "node:test";
import { DEADLINES, nextDatedTerm, TERM_DATES, TERM_DATES_SOURCE, upcomingDates } from "../lib/term-dates.ts";
import { TERM_CALENDARS } from "../lib/term-calendar.ts";
import { REGISTRATION_TERM } from "../lib/terms.ts";
import { buildDaysIcs } from "../lib/ics.ts";

test("each term's dates are in order, have a source and agree with the class calendar", () => {
  assert.ok(TERM_DATES[REGISTRATION_TERM], "the term being registered for has its dates");
  for (const [term, dates] of Object.entries(TERM_DATES)) {
    assert.ok(TERM_DATES_SOURCE[term]?.startsWith("https://"));
    for (const [index, item] of dates.entries()) {
      assert.match(item.date, /^\d{4}-\d{2}-\d{2}$/);
      if (item.end) assert.ok(item.end > item.date);
      if (index) assert.ok(item.date >= dates[index - 1].date);
    }
    const calendar = TERM_CALENDARS[term];
    assert.equal(dates.find((item) => item.kind === "firstDay").date, calendar.firstDay);
    assert.equal(dates.find((item) => item.kind === "lastDay").date, calendar.lastDay);
    assert.deepEqual(dates.filter((item) => item.kind === "break" || item.kind === "noClass").map((item) => [item.date, item.end ?? item.date]), calendar.noClasses);
  }
});

test("a deadline lasts until midnight in College Park, whatever the device's time zone", () => {
  const at = (iso) => upcomingDates("202701", new Date(iso)).find((item) => item.kind === "addDrop");
  assert.equal(at("2027-02-09T04:30:00Z").daysLeft, 1); // still the 8th at UMD
  assert.equal(at("2027-02-10T04:30:00Z").daysLeft, 0); // 11:30pm on the 9th
  assert.equal(at("2027-02-10T05:30:00Z"), undefined);
  assert.equal(upcomingDates("202701", new Date("2027-03-16T15:00:00Z"))[0].kind, "break"); // under way
  assert.deepEqual(upcomingDates("209901", new Date()), []);
  assert.equal(nextDatedTerm(new Date("2027-01-10T15:00:00Z")), "202612");
  assert.equal(nextDatedTerm(new Date("2027-01-25T15:00:00Z")), "202701");
  assert.equal(nextDatedTerm(new Date("2028-01-25T15:00:00Z")), null);
});

test("the calendar file has all-day events with an exclusive end, and alerts on deadlines only", () => {
  const ics = buildDaysIcs(TERM_DATES["202701"].map((item) => ({ uid: item.kind, date: item.date, end: item.end, summary: item.kind, description: "", alert: DEADLINES.has(item.kind) })), "Dates", new Date("2026-12-24T00:00:00Z"));
  assert.match(ics, /DTSTART;VALUE=DATE:20270314\r\nDTEND;VALUE=DATE:20270322/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270209\r\nDTEND;VALUE=DATE:20270210/);
  assert.equal(ics.match(/BEGIN:VALARM/g).length, 2 * 5);
});

test("waitlist ranges and partial drop deadlines are specific to each term", () => {
  assert.equal(TERM_DATES["202612"].find(d => d.kind === "waitlist").end, "2027-01-05");
  assert.equal(TERM_DATES["202701"].find(d => d.kind === "waitlist").end, "2027-02-10");
  assert.equal(TERM_DATES["202701"].find(d => d.kind === "drop80").date, "2027-02-09");
});
