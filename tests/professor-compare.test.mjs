import assert from "node:assert/strict";
import test from "node:test";
import { PRIOR_REVIEWS, adjustedRating, compareCourse, compareHref, compareNames, compareProfessors, withdrawRate } from "../lib/professor-compare.ts";

const PRIOR = 3.95;

// A card as /api/professor-compare returns it, with only the fields the comparison reads filled in.
const card = ({ name = "Someone", rating = 4, reviews = 40, gpa = 3, students = 200, a = 40, withdrew = 10, scope = "course", matched = true, leniency = null } = {}) => ({
  name, matched, status: matched ? "ok" : "unmatched", averageRating: matched ? rating : null, reviewCount: matched ? reviews : null, sourceUrl: null, highlights: [],
  adjustedRating: matched ? adjustedRating(rating, reviews, PRIOR) : null, ratingPrior: PRIOR, leniency: matched ? leniency : null,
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
  assert.deepEqual(leads(comparison, "adjusted"), [true, false]);
  assert.deepEqual(leads(comparison, "gpa"), [false, true]);
  assert.deepEqual(leads(comparison, "aShare"), [false, true]);
  assert.deepEqual(leads(comparison, "withdrawRate"), [false, true]);
  assert.deepEqual(row(comparison, "withdrawRate").cells.map((cell) => cell.value), [10, 2]);
  assert.equal(comparison.gradeScope, "course");
  // A review count is context, never a contest, and neither is the plain average the adjusted one replaces.
  assert.deepEqual(leads(comparison, "reviews"), [false, false]);
  assert.deepEqual(leads(comparison, "rating"), [false, false]);
});

test("values within the margin are called close and nobody leads", () => {
  const comparison = compareProfessors([card({ rating: 4.21, gpa: 3.3 }), card({ rating: 4.25, gpa: 3.25 })]);
  assert.equal(row(comparison, "adjusted").close, true);
  assert.deepEqual(leads(comparison, "adjusted"), [false, false]);
  // 3.30 against 3.25 is exactly the margin, which counts as a lead.
  assert.equal(row(comparison, "gpa").close, false);
  assert.deepEqual(leads(comparison, "gpa"), [true, false]);
});

test("a rating is pulled toward the campus average by how few reviews it rests on", () => {
  // Two perfect reviews move a sixth of the way from the average; two hundred reviews barely move at all.
  assert.equal(adjustedRating(5, 2, PRIOR), Math.round(((5 * 2 + PRIOR * PRIOR_REVIEWS) / (2 + PRIOR_REVIEWS)) * 100) / 100);
  assert.equal(adjustedRating(5, 2, PRIOR), 4.13);
  assert.equal(adjustedRating(4.5, 200, PRIOR), 4.47);
  assert.ok(adjustedRating(4.5, 200, PRIOR) > adjustedRating(5, 2, PRIOR));
  // A low average is pulled up the same way, and no reviews means nothing to adjust.
  assert.equal(adjustedRating(1, 1, PRIOR), 3.68);
  for (const reviews of [0, null]) assert.equal(adjustedRating(4, reviews, PRIOR), null);
  assert.equal(adjustedRating(null, 12, PRIOR), null);
});

test("a perfect average from two reviews does not outrank a strong one from two hundred", () => {
  const comparison = compareProfessors([card({ rating: 5, reviews: 2 }), card({ rating: 4.5, reviews: 200 })]);
  // The plain average is still shown, flagged as resting on little data.
  assert.deepEqual(row(comparison, "rating").cells.map((cell) => [cell.value, cell.thin]), [[5, true], [4.5, false]]);
  assert.deepEqual(row(comparison, "adjusted").cells.map((cell) => cell.value), [4.13, 4.47]);
  assert.deepEqual(leads(comparison, "adjusted"), [false, true]);
});

test("a top grade number built on too few students is flagged and does not lead, nor hand the lead to second place", () => {
  const comparison = compareProfessors([card({ gpa: 3.9, students: 12 }), card({ gpa: 3.1, students: 400 })]);
  assert.deepEqual(row(comparison, "gpa").cells.map((cell) => cell.thin), [true, false]);
  assert.deepEqual(leads(comparison, "gpa"), [false, false]);
  // The other way round, the well-supported leader keeps its lead over a thin runner-up.
  assert.deepEqual(leads(compareProfessors([card({ gpa: 2.5, students: 12 }), card({ gpa: 3.1, students: 400 })]), "gpa"), [false, true]);
});

test("grading next to the same courses' other instructors is ranked even when the chosen course's grades are not", () => {
  const generous = { delta: 0.21, students: 900, courses: 4, coverage: 100 }, strict = { delta: -0.12, students: 1200, courses: 5, coverage: 96 };
  const comparison = compareProfessors([card({ gpa: 2.6, scope: "course", leniency: strict }), card({ gpa: 3.6, scope: "all", leniency: generous })]);
  assert.equal(comparison.gradeScope, "mixed");
  assert.deepEqual(leads(comparison, "gpa"), [false, false]);
  assert.deepEqual(row(comparison, "leniency").cells.map((cell) => cell.value), [-0.12, 0.21]);
  assert.deepEqual(leads(comparison, "leniency"), [false, true]);
  // Built on a handful of students it is flagged and leads nothing; without one the cell is empty.
  const thin = compareProfessors([card({ leniency: { delta: 0.6, students: 14, courses: 1, coverage: 100 } }), card({ leniency: strict }), card()]);
  assert.deepEqual(row(thin, "leniency").cells.map((cell) => [cell.value, cell.thin, cell.lead]), [[0.6, true, false], [-0.12, false, false], [null, false, false]]);
});

test("grades for one course are never ranked against grades across all courses", () => {
  const comparison = compareProfessors([card({ gpa: 2.6, scope: "course" }), card({ gpa: 3.6, scope: "all" })]);
  assert.equal(comparison.gradeScope, "mixed");
  for (const metric of ["gpa", "aShare", "withdrawRate"]) assert.deepEqual(leads(comparison, metric), [false, false]);
  // The rating does not depend on the grade scope.
  assert.deepEqual(leads(compareProfessors([card({ rating: 4.8, scope: "course" }), card({ rating: 3, scope: "all" })]), "adjusted"), [true, false]);
});

test("loading, unmatched and grade-less instructors keep their column and are left out of the ranking", () => {
  const comparison = compareProfessors([card({ rating: 4.5 }), null, card({ matched: false }), card({ rating: 3.5, gpa: null })]);
  for (const item of comparison.rows) assert.equal(item.cells.length, 4);
  assert.deepEqual(row(comparison, "rating").cells.map((cell) => cell.value), [4.5, null, null, 3.5]);
  assert.deepEqual(leads(comparison, "adjusted"), [true, false, false, false]);
  // Only one instructor has grades: there is nothing to rank.
  assert.deepEqual(leads(comparison, "gpa"), [false, false, false, false]);
  assert.equal(compareProfessors([null, null]).gradeScope, null);
});

test("the leniency row waits for every matched instructor's number before it is ranked", async () => {
  const { leniencyPending } = await import("../lib/professor-compare.ts");
  const arrived = card({ leniency: { delta: 0.2, students: 300, courses: 3, coverage: 100 } });
  const waiting = card();
  delete waiting.leniency;
  assert.equal(leniencyPending([arrived, waiting]), true);
  assert.equal(leniencyPending([arrived, card({ leniency: null })]), false, "null is an answer: nothing to compare");
  assert.equal(leniencyPending([arrived, null]), false, "a card still loading is not counted, its column says so itself");
  const unmatched = card({ matched: false });
  delete unmatched.leniency;
  assert.equal(leniencyPending([arrived, unmatched]), false, "an unmatched instructor will never have one");
});
