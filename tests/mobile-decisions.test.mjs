import { test } from "node:test";
import assert from "node:assert/strict";
import { batchCodes } from "../lib/course-batch.ts";
import { calculate, courseKey, importCourses, catalogCredit, changeCourseId, creditInput, reconcileCredits, fillTarget, sourceDraft, parseSavedGpa, projectGrades, showGpa } from "../lib/gpa.ts";
import { oneCourseChanges,  differenceSummary, gapSummary, optionRisks, shortClock } from "../lib/schedule-decisions.ts";
import { generateOptions } from "../lib/planner.ts";
const row = (id, credits=0, grade="") => ({id,credits,grade});
const base = {current:"3.25",credits:"30",target:"3.27",courses:[row("CMSC132",4,"A"),row("STAT400",3,"A")]};
const math = row("MATH141",0,"C");
const four = catalogCredit({credits:"4",max_credits:null});
test("manual lookup changes the 3.27 verdict for a four-credit class",()=>{
  const blank=calculate({...base,courses:[...base.courses,math]});
  assert.equal(blank.need,null);
  const result=calculate({...base,courses:[...base.courses,reconcileCredits(math,four)]});
  assert.equal(showGpa(result.total.gpa),"3.256");
  assert.equal(result.need.state,"short");
  assert.equal(calculate({...base,courses:[...base.courses,{...math,credits:3}]}).need.state,"met");
});
test("credit confirmation survives late responses, a cleared field stays blank and a different code resets the lookup",()=>{
  for(const text of ["3","","0","bad"]) {
    const c={...math, ...creditInput(text),creditSource:"manual"};
    assert.deepEqual(reconcileCredits(c,four),c);
    assert.equal(changeCourseId(c,"STAT400").credits,0);
  }
  assert.equal(changeCourseId(reconcileCredits(math,four),"math 141").credits,4);
  assert.equal(courseKey("math 141"),"MATH141");
  assert.equal(reconcileCredits(math,catalogCredit({credits:1,max_credits:4})).credits,0);
  assert.equal(catalogCredit({credits:0}),null);
  assert.equal(catalogCredit({credits:21}),null);
  assert.equal(importCourses([{...math,credits:3,creditSource:"catalog"}],[row("MATH141",4)],false).courses[0].credits,4);
});
test("a new plan starts independently, restores its own grades, and a merge is explicit",()=>{
  const a={...base,source:"202701:A",courses:[row("MATH141",4,"A"),row("CMSC132",4,"B")]};
  const b=sourceDraft(a,{},"202701:B",base.courses);
  assert.deepEqual(b.courses.map(c=>c.grade),["",""]);
  assert.equal(b.courses.length,2);
  assert.equal(importCourses(a.courses,base.courses,false).courses.length,3);
  assert.deepEqual(sourceDraft(b,{"202701:A":a},"202701:A",a.courses).courses,a.courses);
  const changed=sourceDraft(b,{"202701:A":a},"202701:A",[row("MATH141",4)]);
  assert.equal(changed.courses.length,1);
  assert.equal(changed.courses[0].grade,"A");
  assert.equal(parseSavedGpa({...a,name:"My A",version:2}).source,"202701:A");
  assert.equal(parseSavedGpa({...a,name:"My A",version:2}).name,"My A");
});
test("target fill maps back to the right rows even with duplicate anonymous names and excluded grades",()=>{
  const form={...base,target:"3.40",courses:[base.courses[0],row("",3),row("",3),row("LAB",1,"P"),row("MATH141",4)]};
  const outcome=calculate(form);
  assert.equal(outcome.need.state,"needed");
  const filled=fillTarget(form.courses,outcome.need.grade,outcome.example);
  assert.equal(filled[3].grade,"P");
  assert.equal(filled[0].grade,"A");
  assert.equal(calculate({...form,courses:filled}).need.state,"met");
  assert.equal(filled[4].grade,"A");
  for(const g of ["B","B+","A-"]) assert.deepEqual(projectGrades(form,g).courses.map(c=>c.grade),["A",g,g,"P",g]);
  assert.equal(form.courses[1].grade,"");
});
test("batch preview identifies cases, separators, duplicates and unrecognized codes",()=>{
  assert.equal(batchCodes("cmsc 132"),null);
  assert.equal(batchCodes("@name"),null);
  assert.equal(batchCodes("Applied Probability"),null);
  assert.deepEqual(batchCodes("cmsc 132，MATH141; ENGL101\nCMSC132 COMM107 / BAD"),{codes:["CMSC132","MATH141","ENGL101","COMM107"],duplicates:1,invalid:["BAD"],tooMany:false});
  assert.equal(batchCodes(Array.from({length:11},(_,i)=>"MATH"+(100+i)).join(" ")).tooMany,true);
});
const schedule=(id,start_time,end_time)=>({course_id:id,title:id,credits:3,sections:[{section_id:id+"-0101",open_seats:1,meetings:[{days:"Tu",start_time,end_time}]}]});
test("comparison subtracts personal commitments just like the planner",()=>{
  const busy=[{id:"work",days:["Tue"],start:"13:00",end:"16:00"}];
  const option=generateOptions([schedule("MATH141","11:00","12:15"),schedule("COMM107","17:00","18:15")],{},{busyBlocks:busy}).options[0];
  assert.deepEqual(gapSummary(option,busy),{weekly:105,longest:60});
  assert.equal(option.gapMinutes,105);
  assert.deepEqual(gapSummary(option,[]),{weekly:285,longest:285});
  assert.deepEqual(gapSummary(option,[...busy,...busy]),{weekly:105,longest:60});
  assert.equal(shortClock("6:15pm",true),"18:15");
});
test("a change in class mode and a shorter walk are both summarized",()=>{
  const option=generateOptions([schedule("ENGL101","09:30","10:45")],{},{}).options[0];
  const second=structuredClone(option);
  second.selectedSections[0].section_id="ENGL101-9001";
  second.selectedSections[0].meetings[0].building="ONLINE";
  option.walkMinutes=9;
  assert.match(differenceSummary(option,second,true).join(" "),/ENGL101.*周二改为线上.*−9分钟/);
});
test("the saved option carries its own estimated exam and prerequisite notices",()=>{
  const option=generateOptions([schedule("CMSC132","09:00","09:50"),schedule("ENGL101","18:30","19:45")],{},{}).options[0];
  const risks=optionRisks(option,"202701",{CMSC132:["CMSC131"]},true);
  assert.equal(risks.checks,1);
  assert.equal(risks.exams,1);
  assert.match(risks.notices.join(" "),/预计期末冲突/);
});
test("an option names the one course that sets it apart from an earlier option",()=>{
  const week=sections=>({selectedSections:Object.entries(sections).map(([course_id,section_id])=>({course_id,section_id}))});
  const base={MATH240:"MATH240-0311",ENGL101:"ENGL101-1101"};
  assert.deepEqual(oneCourseChanges([
    week(base),
    week({...base,ENGL101:"ENGL101-1102"}),
    week({MATH240:"MATH240-0211",ENGL101:"ENGL101-1102"}), // two away from the first, one from the second
    week({MATH240:"MATH240-0111",ENGL101:"ENGL101-9018"}),
    week({MATH240:"MATH240-0311"}), // a course left out is not a swap
    week({MATH240:"MATH240-0311",STAT400:"STAT400-0423"}),
  ]),[null,{from:0,courseId:"ENGL101"},{from:1,courseId:"MATH240"},null,null,null]);
  assert.deepEqual(oneCourseChanges([]),[]);
});
