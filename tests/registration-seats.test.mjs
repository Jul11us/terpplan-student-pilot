import assert from "node:assert/strict";
import test from "node:test";
import { liveRegistration } from "../lib/registration-seats.ts";

const meet = (days, start_time, end_time) => [{ days, start_time, end_time, building: "IRB", room: "0324" }];
const slot = (id, open, meetings) => ({ id, open, meetings });
const course = (courseId, section, backups = []) => ({ courseId, title: courseId, section, full: false, backups: backups.map((item) => ({ section: item, full: false })) });
const day = { courses: [course("MATH141", "0101", ["0301"]), course("CMSC132", "0201")] };
const math = (open) => ({ sections: 5, openSections: 0, openSeats: 0, unknownSections: 0, slots: [
  slot("MATH141-0101", open, meet("MWF", "10:00am", "10:50am")),
  slot("MATH141-0201", 9, meet("MWF", "9:00am", "9:50am")), // clashes with CMSC132
  slot("MATH141-0301", 1, meet("TuTh", "11:00am", "12:15pm")),
  slot("MATH141-0401", 7, meet("MWF", "1:00pm", "1:50pm")),
  slot("MATH141-0501", 0, meet("MWF", "3:00pm", "3:50pm")),
  slot("MATH141-0601", 8, meet("TBA", "TBA", "TBA")),
  slot("MATH141-0701", 5, meet("Sa", "10:00am", "11:00am")),
] });
const cmsc = { sections: 1, openSections: 1, openSeats: 3, unknownSections: 0, slots: [slot("CMSC132-0201", 3, meet("MWF", "9:00am", "9:50am"))] };

test("a section with seats offers no replacements; a full one offers open sections that fit, saved backups first", () => {
  const [open, other] = liveRegistration(day, { MATH141: math(4), CMSC132: cmsc });
  assert.deepEqual([open.state, open.open, open.alternatives.length], ["open", 4, 0]);
  assert.deepEqual([other.state, other.open], ["open", 3]);
  const [full] = liveRegistration(day, { MATH141: math(0), CMSC132: cmsc });
  assert.equal(full.state, "full");
  assert.deepEqual(full.alternatives.map((item) => [item.section, item.saved]), [["0301", true], ["0401", false], ["0701", false]]);
});

test("personal commitments rule a section out, on the days they are on only", () => {
  const busy = [{ id: "job", days: ["Tue", "Thu"], start: "11:30", end: "14:00" }, { id: "club", days: ["Sat"], start: "10:30", end: "12:00" }];
  const [full] = liveRegistration(day, { MATH141: math(0), CMSC132: cmsc }, busy);
  assert.deepEqual(full.alternatives.map((item) => item.section), ["0401"]);
  // Saturday is not read as Tuesday as well.
  const [weekend] = liveRegistration(day, { MATH141: math(0), CMSC132: cmsc }, [{ id: "club", days: ["Sat"], start: "11:00", end: "12:30" }]);
  assert.ok(weekend.alternatives.some((item) => item.section === "0301"));
});

test("no answer is unknown; a section Testudo stopped listing is gone and still gets replacements", () => {
  assert.equal(liveRegistration(day, {})[0].state, "unknown");
  assert.equal(liveRegistration(day, { MATH141: math(null), CMSC132: cmsc })[0].state, "unknown");
  const [gone] = liveRegistration({ courses: [course("MATH141", "0999"), day.courses[1]] }, { MATH141: math(2), CMSC132: cmsc });
  assert.equal(gone.state, "gone");
  assert.equal(gone.alternatives[0].section, "0401");
});

test("a Freshman Connection section is not reported as gone: seat readings leave those out", () => {
  const [item] = liveRegistration({ courses: [course("MATH141", "FC01")] }, { MATH141: math(2) });
  assert.deepEqual([item.state, item.alternatives.length], ["unknown", 0]);
});

test("replacements name the courses they could not be checked against", () => {
  assert.deepEqual(liveRegistration(day, { MATH141: math(0), CMSC132: cmsc })[0].unchecked, []);
  assert.deepEqual(liveRegistration(day, { MATH141: math(0) })[0].unchecked, ["CMSC132"]);
  const tba = { ...cmsc, slots: [slot("CMSC132-0201", 3, meet("TBA", "TBA", "TBA"))] };
  assert.deepEqual(liveRegistration(day, { MATH141: math(0), CMSC132: tba })[0].unchecked, ["CMSC132"]);
  const online = { ...cmsc, slots: [slot("CMSC132-0201", 3, [{ days: null, start_time: null, end_time: null, building: "ONLINE", room: null }])] };
  assert.deepEqual(liveRegistration(day, { MATH141: math(0), CMSC132: online })[0].unchecked, []);
});
