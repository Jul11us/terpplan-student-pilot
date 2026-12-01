import assert from "node:assert/strict";
import test from "node:test";
import { MAX_PAST, listCourseInstructors, pastInstructors } from "../lib/course-instructors.ts";
import { totalsBy } from "../lib/professor-baseline.ts";
import { creditsLabel } from "../lib/plan-credits.ts";
import { GET } from "../app/api/course-instructors/route.ts";

const graded = totalsBy([
  { course: "CMSC132", professor: "Larry Herman", semester: "202508", B: 100 },
  { course: "CMSC132", professor: "Elias Gonzalez", semester: "202501", A: 50, B: 50 },
  { course: "CMSC132", professor: "Elias Gonzalez", semester: "202401", A: 100 },
  { course: "CMSC132", professor: "Fawzi Emad", semester: "202308", C: 300 },
  { course: "CMSC132", professor: "Long Gone", semester: "201201", A: 900 },
  { course: "CMSC132", professor: null, semester: "202508", A: 40 },
  { course: "CMSC132", professor: "Only Withdrawals", semester: "202508", W: 9 },
], "professor");

const rated = (name, averageRating) => ({ name, matched: true, status: averageRating === null ? "empty" : "ok", averageRating, reviewCount: null, sourceUrl: null });

test("earlier instructors are the named, graded ones not teaching now, most recent first", () => {
  assert.deepEqual(pastInstructors(graded, ["larry  herman"]).map((totals) => [totals.label, totals.latest]), [["Elias Gonzalez", "202501"], ["Fawzi Emad", "202308"], ["Long Gone", "201201"]]);
  assert.deepEqual(pastInstructors(null, ["Larry Herman"]), []);
  const many = totalsBy(Array.from({ length: MAX_PAST + 5 }, (_, index) => ({ professor: `Person ${String(index).padStart(2, "0")}`, semester: "202401", A: 10 + index })), "professor");
  const offered = pastInstructors(many, []);
  assert.equal(offered.length, MAX_PAST);
  // The same last term: the one with more students comes first.
  assert.equal(offered[0].label, `Person ${MAX_PAST + 4}`);
});

test("this term's instructors come first, best rated first, each with the GPA they gave in this course", () => {
  const current = ["Larry Herman", "ELIAS GONZALEZ", "New Hire"];
  const ratings = { "larry herman": rated("Larry Herman", 3.15), "elias gonzalez": rated("Elias Gonzalez", 4.47), "fawzi emad": rated("Fawzi Emad", 3.74), "new hire": { name: "New Hire", matched: false, status: "unmatched", averageRating: null, reviewCount: null, sourceUrl: null } };
  const people = listCourseInstructors(current, pastInstructors(graded, current), graded, ratings);
  assert.deepEqual(people.map((person) => [person.name, person.teaching, person.rating, person.gpa, person.students, person.latest]), [
    // PlanetTerp's spelling replaces Testudo's capitals; 150 As and 50 Bs is 3.75.
    ["Elias Gonzalez", true, 4.47, 3.75, 200, "202501"],
    ["Larry Herman", true, 3.15, 3, 100, "202508"],
    // Teaching it for the first time: no rating and no grades in this course yet.
    ["New Hire", true, null, null, 0, null],
    ["Fawzi Emad", false, 3.74, 2, 300, "202308"],
    ["Long Gone", false, null, 4, 900, "201201"],
  ]);
  // With no grade data at all, this term's instructors are still listed.
  assert.deepEqual(listCourseInstructors(["Larry Herman"], [], null, ratings).map((person) => [person.name, person.gpa]), [["Larry Herman", null]]);
});

test("credits read as the catalog writes them, in either language", () => {
  assert.equal(creditsLabel("4", "en"), "4 credits");
  assert.equal(creditsLabel("1", "en"), "1 credit");
  assert.equal(creditsLabel("1–3", "en"), "1–3 credits");
  assert.equal(creditsLabel("3", "zh"), "3 学分");
});

const request = (params) => new Request("http://localhost/api/course-instructors?" + new URLSearchParams(params).toString());

test("the course's instructors come with its title and credits, and say when this term could not be read", async () => {
  const originalFetch = globalThis.fetch;
  // Testudo is down; PlanetTerp's grade data for the course still answers.
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === "planetterp.com" && url.pathname === "/api/v1/grades") return Response.json([{ course: "CMSC132", professor: "Larry Herman", semester: "202508", A: 30, B: 30 }]);
    if (url.hostname === "planetterp.com") return new Response("", { status: 404 });
    return new Response("", { status: 503 });
  };
  try {
    const response = await GET(request({ id: "cmsc 132" }));
    const body = await response.json();
    assert.equal(body.courseId, "CMSC132");
    assert.equal(body.title, "Object-Oriented Programming II");
    assert.equal(body.credits, "4");
    assert.equal(body.sectionsRead, false);
    assert.deepEqual(body.people.map((person) => [person.name, person.teaching, person.gpa, person.students]), [["Larry Herman", false, 3.5, 60]]);
    // Half an answer is shown but not kept.
    assert.equal(response.headers.get("cache-control"), "no-store");
  } finally { globalThis.fetch = originalFetch; }
});

test("a bad course code or term never reaches an upstream", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("no upstream call expected"); };
  try {
    assert.equal((await GET(request({ id: "organic chemistry" }))).status, 400);
    assert.equal((await GET(request({ id: "" }))).status, 400);
    assert.equal((await GET(request({ id: "CMSC132", term: "spring" }))).status, 400);
  } finally { globalThis.fetch = originalFetch; }
});
