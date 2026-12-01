import assert from "node:assert/strict";
import test from "node:test";
import { leniencyFrom, totalsBy } from "../lib/professor-baseline.ts";
import { GET } from "../app/api/professor-compare/route.ts";

const totals = (gpa, students) => ({ points: gpa * students, students });

test("grade rows are summed per course and per instructor, whatever the spacing or capitals", () => {
  const rows = [
    { course: "CMSC131", professor: "Nelson  Padua-Perez", semester: "202308", A: 10, B: 10 },
    { course: "cmsc 131", professor: "nelson padua-perez", semester: "202401", A: 20, W: 5 },
    { course: "CMSC132", professor: null, semester: "202401", C: 4 },
    null,
  ];
  // Each group keeps the name as written and the last term it has grades for.
  assert.deepEqual([...totalsBy(rows, "course")], [["CMSC131", { points: 150, students: 40, label: "CMSC131", latest: "202401" }], ["CMSC132", { points: 8, students: 4, label: "CMSC132", latest: "202401" }]]);
  // Withdrawals are not grades, and rows naming nobody are kept together rather than dropped.
  assert.deepEqual([...totalsBy(rows, "professor")], [["nelson padua-perez", { points: 150, students: 40, label: "Nelson Padua-Perez", latest: "202401" }], ["", { points: 8, students: 4, label: "", latest: "202401" }]]);
});

test("an instructor is set against the others in each course, weighted by their own students", () => {
  const own = new Map([["CMSC131", totals(3.2, 300)], ["CMSC216", totals(2.6, 100)]]);
  const courses = new Map([
    ["CMSC131", new Map([["me", totals(3.2, 300)], ["a", totals(3.0, 500)], ["b", totals(2.8, 500)]])],
    ["CMSC216", new Map([["me", totals(2.6, 100)], ["a", totals(2.8, 400)]])],
  ]);
  // +0.3 over 300 students and -0.2 over 100: (90 - 20) / 400.
  assert.deepEqual(leniencyFrom(own, courses, "me"), { delta: 0.18, students: 400, courses: 2, coverage: 100 });
  // Their own students are not part of what they are compared with.
  assert.equal(leniencyFrom(new Map([["CMSC131", totals(4, 300)]]), new Map([["CMSC131", new Map([["me", totals(4, 300)], ["a", totals(3, 300)]])]]), "me").delta, 1);
});

test("a course nobody else has taught enough, or that was not looked up, is left out and lowers the coverage", () => {
  const own = new Map([["CMSC131", totals(3, 150)], ["CMSC498X", totals(3.8, 50)], ["CMSC389N", totals(3.5, 50)]]);
  const courses = new Map([
    ["CMSC131", new Map([["me", totals(3, 150)], ["a", totals(2.9, 600)]])],
    // Only twelve students under anyone else: not a baseline.
    ["CMSC498X", new Map([["me", totals(3.8, 50)], ["a", totals(2, 12)]])],
  ]);
  assert.deepEqual(leniencyFrom(own, courses, "me"), { delta: 0.1, students: 150, courses: 1, coverage: 60 });
  assert.equal(leniencyFrom(new Map([["CMSC498X", totals(3.8, 50)]]), courses, "me"), null);
  assert.equal(leniencyFrom(new Map(), courses, "me"), null);
});

const request = (params) => new Request("http://localhost/api/professor-compare?" + new URLSearchParams(params).toString());

// PlanetTerp answered from fixtures: the instructor, their own grade rows, and each course's rows.
const stubPlanetTerp = ({ professor, own, courses }) => async (input) => {
  const url = new URL(String(input));
  if (url.pathname === "/api/v1/professor") return professor ? Response.json(professor) : new Response("", { status: 404 });
  if (url.pathname === "/api/v1/grades") {
    const course = url.searchParams.get("course"), name = url.searchParams.get("professor");
    if (course && name) return Response.json(own.filter((row) => row.course === course));
    if (name) return Response.json(own);
    if (courses[course] === "down") return new Response("", { status: 500 });
    return Response.json(courses[course] ?? []);
  }
  throw new Error(`Unexpected upstream: ${url.pathname}`);
};

const reviews = (count) => Array.from({ length: count }, (_, index) => ({ course: "BSCI170", rating: 5, created: "2024-05-01T00:00:00", review: `Clear lectures and fair exams, review number ${index} says the homework matched the class.` }));

test("the compare card adds the adjusted rating and grading next to the same courses' other instructors", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = stubPlanetTerp({
    professor: { name: "Ada Baseline", slug: "baseline_ada", average_rating: 5, review_count: 2, reviews: reviews(2) },
    own: [{ course: "BSCI170", professor: "Ada Baseline", semester: "202308", A: 60, B: 40 }, { course: "BSCI171", professor: "Ada Baseline", semester: "202308", B: 50 }],
    courses: {
      BSCI170: [{ course: "BSCI170", professor: "Ada Baseline", semester: "202308", A: 60, B: 40 }, { course: "BSCI170", professor: "Other One", semester: "202308", B: 100 }],
      BSCI171: [{ course: "BSCI171", professor: "Ada Baseline", semester: "202308", B: 50 }, { course: "BSCI171", professor: "Other Two", semester: "202308", A: 25, B: 25 }],
    },
  });
  try {
    const response = await GET(request({ name: "Ada Baseline", course: "BSCI170" }));
    const card = await response.json();
    assert.equal(card.matched, true);
    assert.equal(card.gpa.scope, "course");
    assert.equal(card.gpa.gpa, 3.6);
    // Two perfect reviews, pulled most of the way back to the average across all instructors.
    assert.ok(card.ratingPrior > 3 && card.ratingPrior < 5);
    assert.ok(card.adjustedRating < 4.5 && card.adjustedRating > card.ratingPrior);
    // +0.6 over 100 students in BSCI170 and -0.5 over 50 in BSCI171.
    assert.deepEqual(card.leniency, { delta: 0.23, students: 150, courses: 2, coverage: 100 });
    assert.match(response.headers.get("cache-control"), /s-maxage=\d+/);
  } finally { globalThis.fetch = originalFetch; }
});

test("when a course's grades cannot be read the card still comes back, without the comparison and uncached", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = stubPlanetTerp({
    professor: { name: "Bea Halfway", slug: "halfway_bea", average_rating: 4, review_count: 3, reviews: reviews(3) },
    own: [{ course: "BSCI222", professor: "Bea Halfway", semester: "202308", A: 40, B: 40 }],
    courses: { BSCI222: "down" },
  });
  try {
    const response = await GET(request({ name: "Bea Halfway" }));
    const card = await response.json();
    assert.equal(card.matched, true);
    assert.equal(card.averageRating, 4);
    assert.equal(card.gpa.gpa, 3.5);
    assert.equal(card.leniency, null);
    assert.equal(response.headers.get("cache-control"), "no-store");
  } finally { globalThis.fetch = originalFetch; }
});

test("an unmatched instructor has nothing to adjust or compare, and bad input never reaches PlanetTerp", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = stubPlanetTerp({ professor: null, own: [], courses: {} });
  try {
    const card = await (await GET(request({ name: "Nobody Compared" }))).json();
    assert.equal(card.matched, false);
    assert.equal(card.adjustedRating, null);
    assert.equal(card.leniency, null);
  } finally { globalThis.fetch = originalFetch; }
  globalThis.fetch = async () => { throw new Error("no upstream call expected"); };
  try {
    assert.equal((await GET(request({ name: "" }))).status, 400);
    assert.equal((await GET(request({ name: "x".repeat(121) }))).status, 400);
    assert.equal((await GET(request({ name: "Ada Baseline", course: "not-a-course" }))).status, 400);
  } finally { globalThis.fetch = originalFetch; }
});

test("the page asks in two steps: the card without the grading comparison, then that one number", async () => {
  const originalFetch = globalThis.fetch;
  const asked = [];
  const upstream = stubPlanetTerp({
    professor: { name: "Cora Twostep", slug: "twostep_cora", average_rating: 4.5, review_count: 12, reviews: reviews(12) },
    own: [{ course: "BSCI330", professor: "Cora Twostep", semester: "202308", A: 60, B: 40 }],
    courses: { BSCI330: [{ course: "BSCI330", professor: "Cora Twostep", semester: "202308", A: 60, B: 40 }, { course: "BSCI330", professor: "Other One", semester: "202308", B: 100 }] },
  });
  globalThis.fetch = async (input) => { const url = new URL(String(input)); asked.push(url.searchParams.get("professor") ? "own" : url.searchParams.get("course") ? "course" : "professor"); return upstream(input); };
  try {
    const first = await GET(request({ name: "Cora Twostep", part: "card" }));
    const card = await first.json();
    assert.equal(card.matched, true);
    assert.ok(card.adjustedRating > 4 && card.gpa.gpa === 3.6);
    assert.equal("leniency" in card, false, "left out, not null: it has not been asked for");
    assert.equal(asked.includes("course"), false, "no course's grades are read for the card");
    assert.match(first.headers.get("cache-control"), /s-maxage=\d+/);
    const second = await GET(request({ name: card.name, part: "leniency" }));
    assert.deepEqual(await second.json(), { leniency: { delta: 0.6, students: 100, courses: 1, coverage: 100 } });
    assert.match(second.headers.get("cache-control"), /s-maxage=\d+/);
    assert.equal((await GET(request({ name: "Cora Twostep", part: "everything" }))).status, 400);
  } finally { globalThis.fetch = originalFetch; }
});

test("a grading comparison that could not be worked out says so, and is asked for again next time", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = stubPlanetTerp({ professor: null, own: [{ course: "BSCI440", professor: "Dee Stalled", semester: "202308", A: 40, B: 40 }], courses: { BSCI440: "down" } });
  try {
    const response = await GET(request({ name: "Dee Stalled", part: "leniency" }));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { leniency: null });
  } finally { globalThis.fetch = originalFetch; }
});
