import assert from "node:assert/strict";
import test from "node:test";
import { cleanDecimal, combinedGpa, GRADE_POINTS, neededAverage, parseSavedGpa, showGpa, termGpa } from "../lib/gpa.ts";

const course = (credits, grade = "") => ({ id: "X", credits, grade });

test("grade values are the catalog's, and the GPA weighs by credits", () => {
  assert.equal(GRADE_POINTS["A+"], 4);
  assert.equal(GRADE_POINTS["A-"], 3.7);
  assert.equal(GRADE_POINTS["D-"], 0.7);
  const term = termGpa([course(4, "A"), course(3, "B"), course(3)]);
  assert.equal(term.credits, 7);
  assert.equal(showGpa(term.gpa), "3.571");
  assert.deepEqual(termGpa([course(3)]), { gpa: null, credits: 0 });
  assert.equal(termGpa([course(3, "F")]).gpa, 0);
  assert.equal(showGpa(combinedGpa({ gpa: 3, credits: 30 }, term).gpa), "3.108");
  assert.equal(combinedGpa({ gpa: null, credits: 30 }, term).credits, 7, "credits without a GPA do not count as zeros");
});

test("what is still needed: the average, the lowest even grade, and when it cannot be done", () => {
  const before = { gpa: 3.2, credits: 45 };
  const result = neededAverage(3.3, before, [course(4), course(4), course(3), course(4, "A")]);
  assert.equal(result.state, "needed");
  assert.equal(result.credits, 11);
  const after = combinedGpa(before, termGpa([course(4, result.grade), course(4, result.grade), course(3, result.grade), course(4, "A")]));
  assert.ok(after.gpa >= 3.3);
  assert.ok(Math.abs((before.gpa * 45 + 16 + result.average * 11) / 60 - 3.3) < 1e-9);
  const never = neededAverage(3.9, before, [course(15)]);
  assert.equal(never.state, "impossible");
  assert.equal(showGpa(never.best), "3.400");
  assert.deepEqual(neededAverage(2, { gpa: 4, credits: 100 }, [course(3)]), { state: "reached" });
  assert.deepEqual(neededAverage(3, before, [course(3, "A")]), { state: "none" });
  assert.equal(neededAverage(4, { gpa: 4, credits: 30 }, [course(3)]).grade, "A");
});

test("what is shown never rounds up past a threshold", () => {
  assert.equal(showGpa(3.4999), "3.499");
  assert.equal(showGpa(3.5), "3.500");
  assert.equal(showGpa(3.3), "3.300");
});

test("a damaged saved copy keeps only what is valid", () => {
  assert.equal(parseSavedGpa(null), null);
  assert.deepEqual(parseSavedGpa({ current: "3.41", credits: "abc", target: 3, courses: [{ id: "CMSC132", credits: 4, grade: "Z" }, { id: 5 }, { id: "MATH141", credits: 99, grade: "A" }] }),
    { current: "3.41", credits: "", target: "", courses: [{ id: "CMSC132", credits: 4, grade: "" }] });
});

test("pasted numbers are preserved for correction across reloads", () => {
  for (const typed of ["3.2567", "1..2", "abc", ".5", "1234", "-3.5", "3.5/4.0"]) {
    assert.equal(cleanDecimal(typed), typed);
    assert.equal(parseSavedGpa({ version: 2, current: typed, courses: [] }).current, typed);
  }
  assert.equal(cleanDecimal("3,5"), "3.5");
});
