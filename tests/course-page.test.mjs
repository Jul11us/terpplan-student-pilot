import assert from "node:assert/strict";
import test from "node:test";
import { coursePage, coursePageIds, prerequisiteLeaves, unlockIndex, unlocksFor } from "../lib/course-page.ts";
import { GET as courseSitemap } from "../app/sitemap-courses.xml/route.ts";

test("a rule's courses are read with whether the rule can be met without each", () => {
  const leaves = (rule) => prerequisiteLeaves(rule).map((leaf) => [leaf.code, leaf.optional, leaf.sameTerm]);
  assert.deepEqual(leaves("MATH140"), [["MATH140", false, false]]);
  assert.deepEqual(leaves(["&", ["|", "CMSC131", "CMSC133"], "~MATH140"]), [["CMSC131", true, false], ["CMSC133", true, false], ["MATH140", false, true]]);
  // "Or higher" is dropped from the code; two of three is a choice, three of three is not.
  assert.deepEqual(leaves([2, "A", "B", "MATH113+"]), [["A", true, false], ["B", true, false], ["MATH113", true, false]]);
  assert.deepEqual(leaves([3, "A", "B", "C"]).map((leaf) => leaf[1]), [false, false, false]);
  assert.deepEqual(leaves(["|", "A"]), [["A", false, false]]);
  // A choice inside an alternative stays a choice all the way down.
  assert.deepEqual(leaves(["|", ["&", "A", "B"], "C"]).map((leaf) => leaf[1]), [true, true, true]);
});

const courses = [
  { course_id: "CMSC131", name: "OOP I", credits: "4" },
  { course_id: "CMSC132", name: "OOP II", credits: "4", pr: ["&", ["|", "CMSC131", "CMSC133"], "MATH140"] },
  { course_id: "CMSC250", name: "Discrete Structures", credits: "4", pr: ["&", "CMSC131", "~MATH141"] },
  { course_id: "CMSC216", name: "Computer Systems", credits: "4", pr: ["&", "CMSC132", "MATH141"] },
  { course_id: "CMSC298", name: "Either Way", credits: "1", pr: ["|", "CMSC131", ["&", "CMSC131", "CMSC250"]] },
  { course_id: "CMSC299", name: "Self Reference", credits: "1", pr: "CMSC299" },
];

test("prerequisites read backwards list what a course leads to, needed-for before one-way-in", () => {
  const index = unlockIndex(courses);
  assert.deepEqual(unlocksFor(index, "CMSC131").map((item) => [item.id, item.how]), [["CMSC250", "needed"], ["CMSC132", "option"], ["CMSC298", "option"]]);
  assert.deepEqual(unlocksFor(index, "CMSC133").map((item) => [item.id, item.how]), [["CMSC132", "option"]]);
  assert.deepEqual(unlocksFor(index, "CMSC132").map((item) => [item.id, item.title, item.credits, item.rule]), [["CMSC216", "Computer Systems", "4", ["&", "CMSC132", "MATH141"]]]);
  // A course that may be taken alongside says so; one that names itself is not its own unlock.
  assert.deepEqual(unlocksFor(index, "MATH141").map((item) => [item.id, item.sameTerm]), [["CMSC216", false], ["CMSC250", true]]);
  assert.deepEqual(unlocksFor(index, "CMSC299"), []);
  assert.deepEqual(unlocksFor(index, "CMSC216"), []);
});

test("an honors version leads wherever the plain course does", () => {
  const index = unlockIndex(courses);
  assert.deepEqual(unlocksFor(index, "CMSC131H").map((item) => item.id), ["CMSC250", "CMSC132", "CMSC298"]);
});

test("a course page is built from the bundled catalogs alone", () => {
  const course = coursePage(" cmsc 216 ");
  assert.equal(course.id, "CMSC216");
  assert.equal(course.title, "Introduction to Computer Systems");
  assert.equal(course.credits, "4");
  assert.deepEqual(course.prerequisite, ["&", "CMSC132", "MATH141"]);
  assert.deepEqual(course.requires.map((item) => [item.id, item.credits]), [["CMSC132", "4"], ["MATH141", "4"]]);
  assert.ok(course.terms.length >= 1 && course.terms.every((term) => /^\d{6}$/.test(term)));
  assert.ok(course.unlocks.some((item) => item.id === "CMSC330" && item.how === "needed"));
  assert.ok(course.unlocks.every((item) => item.id !== "CMSC216"));
  assert.equal(coursePage("NOPE999"), null);
  assert.equal(coursePage(""), null);
});

test("the course sitemap lists every course page once", async () => {
  const ids = coursePageIds();
  assert.ok(ids.length > 4000);
  assert.equal(new Set(ids).size, ids.length);
  const response = courseSitemap();
  assert.match(response.headers.get("content-type"), /xml/);
  const xml = await response.text();
  assert.equal((xml.match(/<loc>/g) ?? []).length, ids.length);
  assert.ok(xml.includes("<loc>https://terpplan.com/course/CMSC216</loc>"));
  // Course codes are letters and digits, so nothing in the list needs escaping.
  assert.ok(ids.every((id) => /^[A-Z0-9]+$/.test(id)));
});
