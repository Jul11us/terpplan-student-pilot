import assert from "node:assert/strict";
import test from "node:test";
import { calculate, changeCourseId, cleanDecimal, combinedGpa, GRADE_POINTS, neededAverage, parseSavedGpa, showGpa, termGpa } from "../lib/gpa.ts";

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

test("a repeat of an early course replaces the earlier grade; a later one counts both", () => {
  // 60 points over 20 credits, 4 of them a D (4 points).
  const form = (courses) => ({ current: "3", credits: "20", target: "", courses });
  const again = (grade, repeat) => ({ id: "MATH140", credits: 4, grade, repeat });
  const total = (courses) => calculate(form(courses)).total;
  assert.ok(Math.abs(total([again("A", { grade: "D", early: true })]).gpa - 72 / 20) < 1e-9);
  assert.equal(total([again("A", { grade: "D", early: true })]).credits, 20);
  assert.ok(Math.abs(total([again("A", { grade: "D", early: false })]).gpa - 76 / 24) < 1e-9);
  // Worse the second time: the most recent grade, as the university policy says.
  assert.ok(Math.abs(total([again("F", { grade: "D", early: true })]).gpa - 56 / 20) < 1e-9);
  // Withdrawn, or no earlier grade given: the earlier attempt stays.
  assert.equal(total([again("W", { grade: "D", early: true })]).gpa, 3);
  assert.ok(Math.abs(total([again("A", { grade: "", early: true })]).gpa - 76 / 24) < 1e-9);
  // The earlier attempt had other credits: 60 - 3 over 17, and 16 over 4.
  assert.ok(Math.abs(total([again("A", { grade: "D", early: true, creditText: "3" })]).gpa - 73 / 21) < 1e-9);
});

test("a repeat without a grade yet replaces the earlier one only in what is still needed", () => {
  const open = { id: "MATH140", credits: 4, grade: "", repeat: { grade: "D", early: true } };
  const result = calculate({ current: "3", credits: "20", target: "3.4", courses: [open] });
  assert.equal(result.total.gpa, 3);
  // (3.4 * 20 - 56) / 4
  assert.ok(Math.abs(result.need.average - 3) < 1e-9);
});

test("an earlier attempt the transcript cannot contain is reported, not guessed", () => {
  const again = { id: "MATH140", credits: 4, grade: "A", repeat: { grade: "B", early: true } };
  for (const history of [{ current: "", credits: "" }, { current: "3", credits: "3" }, { current: "1", credits: "5" }]) {
    const result = calculate({ ...history, target: "3", courses: [again] });
    assert.equal(result.badRepeat, true);
    assert.equal(result.total, null);
  }
  // The only course so far, with a GPA cut to three decimals.
  const only = calculate({ current: "2.7", credits: "4", target: "", courses: [{ ...again, repeat: { grade: "B-", early: true } }] });
  assert.equal(only.badRepeat, false);
  assert.equal(only.total.gpa, 4);
});

test("a repeat is saved with its course and dropped when the course is changed", () => {
  const repeat = { grade: "D", early: true, creditText: "3" };
  const saved = parseSavedGpa({ version: 2, courses: [{ id: "MATH140", credits: 4, grade: "", repeat }, { id: "CMSC131", credits: 4, grade: "", repeat: { grade: "Z" } }] });
  assert.deepEqual(saved.courses.map((item) => item.repeat), [repeat, undefined]);
  assert.equal(changeCourseId(saved.courses[0], "MATH141").repeat, undefined);
});
