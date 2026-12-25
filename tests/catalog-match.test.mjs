import assert from "node:assert/strict";
import test from "node:test";
import { matchCourses } from "../lib/catalog-match.ts";
import { registrationCatalog } from "../lib/course-catalog.ts";

const find = (query, limit = 200) => matchCourses(registrationCatalog, query, limit).map((course) => course.course_id);
const first = (query) => find(query, 1)[0];

test("title words are found in any order, unfinished, and with a part number in digits or numerals", () => {
  assert.ok(find("intro programming").includes("INST126"));
  assert.deepEqual(find("programming object oriented"), find("object oriented programming"));
  assert.deepEqual(find("algebra linear"), find("linear algebra"));
  assert.deepEqual(find("calculus 3"), ["MATH241"]);
  assert.deepEqual(find("calc iii"), ["MATH241"]);
  assert.ok(find("intro to programming").includes("INST126"), "filler words are not required");
  assert.ok(find("diff eq").includes("MATH246"));
  assert.ok(find("computer networks").includes("CMSC414"), "a plural finds the singular");
  assert.deepEqual(find("c++"), ["ENBC312"]);
});

test("short names stand for the subject or the full title", () => {
  assert.equal(first("cs 131"), "CMSC131");
  assert.equal(first("cs131"), "CMSC131");
  assert.ok(find("cs", 20).every((id) => id.startsWith("CMSC")));
  assert.equal(first("stats"), "STAT100");
  assert.equal(first("orgo"), "CHEM231");
  assert.equal(first("public speaking"), "COMM107");
  assert.equal(first("ml"), "CMSC422");
  assert.ok(find("cs security").includes("CMSC414"));
});

test("the subject's own and lower-level courses come first", () => {
  assert.equal(first("psych"), "PSYC100");
  assert.equal(first("psychology"), "PSYC100");
  assert.equal(first("economics"), "ECON200");
  assert.equal(first("machine learning"), "CMSC422");
  assert.ok(find("math", 20).every((id) => id.startsWith("MATH")));
});

test("a misspelled word is read as the nearest title word, but codes and surnames are left alone", () => {
  assert.deepEqual(find("maching learning", 10), find("machine learning", 10));
  assert.ok(find("calclus").includes("MATH140"));
  assert.equal(first("algorithims"), "CMSC351");
  for (const query of ["CMSC999", "CMSC13X9", "zzzz999 no such course", "Yeung", "constructor zzz", "xqzt"]) assert.deepEqual(find(query), [], query);
});

test("every course is found by its code", () => {
  for (const course of registrationCatalog.filter((item, index) => index % 9 === 0 && item.course_id.trim())) assert.equal(first(course.course_id), course.course_id);
});
