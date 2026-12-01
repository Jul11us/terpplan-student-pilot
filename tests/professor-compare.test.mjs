import assert from "node:assert/strict";
import test from "node:test";
import { compareCourse, compareHref, compareNames, compareProfessors, withdrawRate } from "../lib/professor-compare.ts";

// A card as /api/professor-card returns it, with only the fields the comparison reads filled in.
const card = ({ name = "Someone", rating = 4, reviews = 40, gpa = 3, students = 200, a = 40, withdrew = 10, scope = "course", matched = true } = {}) => ({
  name, matched, status: matched ? "ok" : "unmatched", averageRating: matched ? rating : null, reviewCount: matched ? reviews : null, sourceUrl: null, highlights: [],
  gpa: matched && gpa !== null ? { gpa, students, scope } : null,
  grades: matched && gpa !== null ? {
    scope, students, withdrew, semesters: 4,
    bands: [{ band: "A", students: 0, percent: a }, { band: "B", students: 0, percent: 100 - a }, { band: "C", students: 0, percent: 0 }, { band: "D", students: 0, percent: 0 }, { band: "F", students: 0, percent: 0 }],
  } : null,
  courseId: "CMSC131",
});

const row = (comparison, metric) => comparison.rows.find((item) => item.metric === metric);
const leads = (comparison, metric) => row(comparison, metric).cells.map((cell) => cell.lead);

test("names from the address are tidied, deduplicated, stripped of TBA and capped at four", () => {
  assert.deepEqual(compareNames(["  Nelson   Padua-Perez ", "nelson padua-perez", "", "TBA", "Elias Gonzalez"]), ["Nelson Padua-Perez", "Elias Gonzalez"]);
  assert.deepEqual(compareNames(["A B", "C D", "E F", "G H", "I J"]), ["A B", "C D", "E F", "G H"]);
  assert.deepEqual(compareNames(["x".repeat(121)]), []);
});

test("a comparison link carries every name and the course", () => {
  assert.equal(compareHref(["Nelson Padua-Perez", "Elias Gonzalez"], "CMSC131"), "/instructor/compare?p=Nelson+Padua-Perez&p=Elias+Gonzalez&course=CMSC131");
  assert.equal(compareHref([]), "/instructor/compare");
});

test("a typed course becomes a course id, and anything else is ignored", () => {
  assert.equal(compareCourse(" cmsc 131 "), "CMSC131");
  assert.equal(compareCourse("CMSC132H"), "CMSC132H");
  for (const text of ["", "CMSC", "131", "CMSC13", "computer science", "CMSC131" + "X".repeat(6)]) assert.equal(compareCourse(text), "");
});

test("the withdrawal rate is a share of everyone enrolled, graded or not", () => {
  assert.equal(withdrawRate({ students: 90, withdrew: 10 }), 10);
  assert.equal(withdrawRate({ students: 0, withdrew: 0 }), null);
  assert.equal(withdrawRate(null), null);
});

test("the highest rating, GPA and A share lead, and the lowest withdrawal rate does", () => {
  const comparison = compareProfessors([
    card({ rating: 4.6, gpa: 2.8, a: 30, students: 180, withdrew: 20 }),
    card({ rating: 3.1, gpa: 3.4, a: 55, students: 196, withdrew: 4 }),
  ]);
  assert.deepEqual(leads(comparison, "rating"), [true, false]);
  assert.deepEqual(leads(comparison, "gpa"), [false, true]);
  assert.deepEqual(leads(comparison, "aShare"), [false, true]);
  assert.deepEqual(leads(comparison, "withdrawRate"), [false, true]);
  assert.deepEqual(row(comparison, "withdrawRate").cells.map((cell) => cell.value), [10, 2]);
  assert.equal(comparison.gradeScope, "course");
  // A review count is context, never a contest.
  assert.deepEqual(leads(comparison, "reviews"), [false, false]);
});

test("values within the margin are called close and nobody leads", () => {
  const comparison = compareProfessors([card({ rating: 4.21, gpa: 3.3 }), card({ rating: 4.25, gpa: 3.25 })]);
  assert.equal(row(comparison, "rating").close, true);
  assert.deepEqual(leads(comparison, "rating"), [false, false]);
  // 3.30 against 3.25 is exactly the margin, which counts as a lead.
  assert.equal(row(comparison, "gpa").close, false);
  assert.deepEqual(leads(comparison, "gpa"), [true, false]);
});

test("a top value built on too little data is flagged and does not lead, nor hand the lead to second place", () => {
  const comparison = compareProfessors([card({ rating: 5, reviews: 2, gpa: 3.9, students: 12 }), card({ rating: 4.1, reviews: 80, gpa: 3.1, students: 400 })]);
  assert.deepEqual(row(comparison, "rating").cells.map((cell) => cell.thin), [true, false]);
  assert.deepEqual(leads(comparison, "rating"), [false, false]);
  assert.deepEqual(leads(comparison, "gpa"), [false, false]);
  // The other way round, the well-supported leader keeps its lead over a thin runner-up.
  const reversed = compareProfessors([card({ rating: 3, reviews: 2 }), card({ rating: 4.1, reviews: 80 })]);
  assert.deepEqual(leads(reversed, "rating"), [false, true]);
});

test("grades for one course are never ranked against grades across all courses", () => {
  const comparison = compareProfessors([card({ gpa: 2.6, scope: "course" }), card({ gpa: 3.6, scope: "all" })]);
  assert.equal(comparison.gradeScope, "mixed");
  for (const metric of ["gpa", "aShare", "withdrawRate"]) assert.deepEqual(leads(comparison, metric), [false, false]);
  // The rating does not depend on the grade scope.
  assert.deepEqual(leads(compareProfessors([card({ rating: 4.8, scope: "course" }), card({ rating: 3, scope: "all" })]), "rating"), [true, false]);
});

test("loading, unmatched and grade-less instructors keep their column and are left out of the ranking", () => {
  const comparison = compareProfessors([card({ rating: 4.5 }), null, card({ matched: false }), card({ rating: 3.5, gpa: null })]);
  for (const item of comparison.rows) assert.equal(item.cells.length, 4);
  assert.deepEqual(row(comparison, "rating").cells.map((cell) => cell.value), [4.5, null, null, 3.5]);
  assert.deepEqual(leads(comparison, "rating"), [true, false, false, false]);
  // Only one instructor has grades: there is nothing to rank.
  assert.deepEqual(leads(comparison, "gpa"), [false, false, false, false]);
  assert.equal(compareProfessors([null, null]).gradeScope, null);
});
