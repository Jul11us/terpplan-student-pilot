import assert from "node:assert/strict";
import test from "node:test";
import { calculate, parseSavedGpa, importCourses, termGpa, showGpa, creditInput } from "../lib/gpa.ts";

const base = { current: "", credits: "", target: "3.5", courses: [{ id:"A", credits:3, grade:"A" }, { id:"B", credits:3, grade:"" }] };
test("invalid history never supplies a cumulative GPA or a target recommendation", () => {
  for (const [current, credits] of [["4.1","30"],["3.5",""],["","30"],["3","0"],[".","1"],["-3.2","5"],["3.5/4.0","2"],["3.1459","1"],["3","1e2"]]) {
    const value = calculate({ ...base, current, credits });
    assert.equal(value.term.gpa,4);
    assert.equal(value.total,null);
    assert.equal(value.need,null);
  }
  assert.equal(calculate({ ...base, current:"0", credits:"3" }).total.gpa,2);
  assert.equal(calculate({ ...base, target:"-2" }).need,null);
});
test("missing or zero credits block projections, and excluded grades do not enter the denominator", () => {
  for (const raw of ["","0","-3","3e1","3.5/4","21"]) {
    const form = { ...base, courses: [base.courses[0],{ id:"F",grade:"F",...creditInput(raw) }] };
    const result = calculate(parseSavedGpa(form));
    assert.deepEqual(result.missing,[1]);
    assert.equal(result.term,null);
    assert.equal(result.need,null);
  }
  for (const grade of ["P","S","W","I","NGR","EX"]) {
    const result = calculate({...base,courses:[base.courses[0],{id:"X",credits:3,grade}]});
    assert.equal(result.term.gpa,4);
    assert.equal(result.need.state,"met");
  }
  assert.equal(termGpa([{credits:3,grade:"XF"}]).gpa,0);
});
test("target separates a common grade from a mixed example and measures the final shortfall", () => {
  const open = { ...base,courses:base.courses.map(c=>({...c,grade:""})) };
  const result = calculate(open);
  assert.equal(result.need.grade,"A-");
  assert.equal(result.need.average,3.5);
  assert.deepEqual(result.example.map(c=>c.grade).sort(),["A-","B+"]);
  assert.equal(calculate({...base,courses:[base.courses[0],{id:"B",grade:"B",credits:3}]}).need.state,"met");
  assert.equal(showGpa(termGpa(result.example).gpa),"3.500");
  const below = calculate({...base,courses:[{id:"X",grade:"B+",credits:3}]});
  assert.equal(below.need.state,"short");
  assert.equal(showGpa(below.need.difference),"0.200");
});
test("import merges by normalized code, previews removals, and never truncates at 12", () => {
  const manual = [{id:"FREN101",credits:3,grade:"A"},{id:"cmsc 132",credits:4,grade:"B"}];
  const source = [{id:"CMSC132",credits:3,grade:""},{id:"ENGL101",credits:3,grade:""}];
  assert.deepEqual(importCourses(manual,source,false).courses,[...manual,source[1]]);
  const replace = importCourses(manual,source,true);
  assert.deepEqual(replace.removed,[manual[0]]);
  assert.deepEqual(replace.courses,[manual[1],source[1]]);
  assert.equal(importCourses(Array(12).fill(manual[0]),source,false).overflow,true);
});
test("optional transcript quality points avoid extrapolating from a truncated GPA", () => {
  const exact = calculate({...base,current:"2.253",credits:"13",points:"29.3"});
  assert.equal(showGpa(exact.total.gpa),"2.581");
  assert.equal(calculate({...base,current:"3.2",credits:"13",points:"29.3"}).total,null);
});
