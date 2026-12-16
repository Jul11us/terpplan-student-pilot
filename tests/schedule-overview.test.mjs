import assert from "node:assert/strict";
import test from "node:test";
import { weekPreviews, coursePalette, sectionChanges, duration } from "../lib/schedule-overview.ts";
import { sortOptions } from "../lib/option-sort.ts";

const section = (course_id, number, days, start_time, end_time) => ({
  course_id, section_id: course_id + "-" + number,
  meetings: [{ days, start_time, end_time }],
});

test("class previews share hour limits and day columns, including weekend classes", () => {
  const a = section("MATH141", "0101", "MWF", "9:30am", "10:45am");
  const b = section("MATH141", "0201", "TuTh", "1:00pm", "2:15pm");
  const c = section("CMSC132", "0301", "Sa", "17:30", "18:45");
  const grid = weekPreviews([[a], [b, c]]);
  assert.deepEqual([grid.first, grid.last], [540, 1140]);
  assert.deepEqual(grid.days, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
  assert.deepEqual(grid.columns[0].map(m => m.day), ["Mon", "Wed", "Fri"]);
  assert.deepEqual(grid.columns[1].map(m => m.day), ["Tue", "Thu", "Sat"]);
  assert.equal(grid.columns[1][0].start, 780);
});

test("asynchronous, unknown and invalid meetings do not become timed blocks", () => {
  const noFixedTime = { course_id: "COMM107", meetings: [{ building: "ONLINE" }, { days: "Tu", start_time: "TBA" }] };
  const bad = section("MATH141", "0101", "Sa", "15:00", "14:00");
  const grid = weekPreviews([[noFixedTime, bad], []]);
  assert.deepEqual(grid.columns, [[], []]);
  assert.equal(grid.days.length, 5);
  assert.ok(grid.last > grid.first);
});

test("course rows align by id, including a course absent from one result and a change of section", () => {
  const a = section("CMSC132", "0101", "M", "9:00am", "9:50am");
  const b = section("CMSC132", "0201", "M", "9:00am", "9:50am");
  const shared = section("COMM107", "0101", "W", "1:00pm", "1:50pm");
  const extra = section("ENGL101", "0101", "F", "1:00pm", "1:50pm");
  const original = [{ selectedSections: [a, shared, extra], gapMinutes: 100 }, { selectedSections: [shared, b], gapMinutes: 50 }];
  const sorted = sortOptions(original, "fewestGaps");
  const ids = ["COMM107", "CMSC132", "ENGL101"];
  const rows = sectionChanges(sorted, ids);
  assert.deepEqual(rows.map(row => row.changed), [false, true, true]);
  assert.deepEqual(rows[1].sections, [b, a]);
  assert.deepEqual(rows[2].sections, [undefined, extra]);
  assert.deepEqual(sorted.map(option => original.indexOf(option) + 1), [2, 1]);
  assert.equal(coursePalette([...ids, ...ids]).size, 3);
});

test("duration shows hours and minutes without losing zero-minute totals", () => {
  assert.equal(duration(650, true), "10小时50分钟");
  assert.equal(duration(600, false), "10h");
  assert.equal(duration(0, true), "0分钟");
  assert.equal(duration(75, false), "1h 15m");
});
