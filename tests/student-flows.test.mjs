import {test} from "node:test";
import assert from "node:assert/strict";
import {calculate, changeCourseId, draftId, mixedDraft, resetTrials, sourceDraft, fillTarget, showGpa, projectGrades, writeGpa, readGpa} from "../lib/gpa.ts";
import {sensitivity, graduationForecast} from "../lib/gpa-insights.ts";
import {liveRegistration} from "../lib/registration-seats.ts";
import {registrationDifference, registrationCourseKey, saveRegistrationSchedule, readRegistrationDay, setRegistrationDone} from "../lib/registration-day.ts";
import {weekFromSections, readMyWeeks, readWeekDrafts, writeMyWeek, writeWeekDraft, weekDiff, undoWeekSave} from "../lib/my-week.ts";

const row=(id,credits,grade="")=>({id,credits,grade});
const form={current:"3.250",credits:"30",target:"3.300",courses:[row("CMSC132",4,"B"),row("MATH141",4),row("COMM107",3),row("ENGL101",3)]};
const term="202701";
function storage(t){
  const store=new Map();
  globalThis.window=Object.assign(new EventTarget(),{localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}});
  t.after(()=>{delete globalThis.window});
}

test("changing a course clears a prior exclusion or grade and keeps an explicit recovery option",()=>{
  for(const grade of ["A","P","W","EX","XF","F","NGR"]){
    const old=row("STAT400",3,grade);
    assert.deepEqual(changeCourseId(old,"stat 400"),{...old,id:"stat 400"});
    const next=changeCourseId(old,"MATH140");
    assert.equal(next.grade,"");
    assert.equal(next.priorGrade,grade);
    const result=calculate({...form,target:"3.4",courses:[row("Other",11,"A"),{...next,credits:4}]});
    assert.equal(result.need.state,"needed");
    assert.equal(result.need.average,2.875);
  }
});
test("target trials are reversible after reload and exclude grades entered by hand",t=>{
  storage(t);
  const stats=calculate(form);
  const courses=fillTarget(form.courses,stats.need.grade,stats.example);
  assert.equal(showGpa(calculate({...form,courses}).total.gpa),"3.302");
  assert.ok(writeGpa({...form,courses},[]));
  const original=resetTrials(readGpa().form.courses);
  assert.deepEqual(original.map(c=>c.grade),["B","","",""]);
  assert.equal(showGpa(calculate({...form,courses:original,target:"3.4"}).need.best),"3.397");
  assert.deepEqual(resetTrials(projectGrades(form,"A").courses).map(c=>c.grade),["B","","",""]);
});
test("two mixed drafts remain distinct with their term, missing classes, names and graduation inputs",t=>{
  storage(t);
  const one={...mixedDraft(sourceDraft(form,{},term+":week",[row("TEST110",4)],["PSYC100"])),draftName:"Spring",graduation:{goal:"3.4",remaining:"70",after:false,expected:"A-"}};
  const two=mixedDraft({...form,source:term+":A"});
  assert.notEqual(draftId(one),draftId(two));
  assert.ok(writeGpa(form,[],{[draftId(one)]:one,[draftId(two)]:two}));
  const {drafts}=readGpa();
  assert.equal(Object.keys(drafts).length,2);
  const d=drafts[draftId(one)];
  assert.deepEqual(d.graduation,one.graduation);
  assert.deepEqual(d.missingCourses,["PSYC100"]);
  assert.equal(d.draftName,"Spring");
  assert.equal(d.lookupTerm,term);
});
test("sensitivity changes one grade at a time, ignoring ungraded and excluded courses",()=>{
  const sample={...form,courses:[row("C",4,"B"),row("L",3,"A"),row("P",2,"P"),row("?",3)]};
  const [best,next,...rest]=sensitivity(sample,"A");
  assert.equal(showGpa(best.overall),"3.391");
  assert.equal(best.change,4/37);
  assert.equal(best.term,4);
  assert.equal(next.change,0);
  assert.equal(rest.length,0);
  assert.equal(sample.courses[0].grade,"B");
  assert.equal(sensitivity({...sample,current:"4.5"},"A").length,0);
  assert.equal(sensitivity({...form,courses:[row("F",3,"XF")]},"A+")[0].change,12/33);
});
test("graduation planning distinguishes start of term, complete forecasts and exact points",()=>{
  const goal={goal:"3.5",remaining:"30",after:false,expected:"A-"};
  const g=graduationForecast(form,goal);
  assert.equal(g.need.average,3.75);
  assert.equal(g.best,3.625);
  assert.equal(g.meets,false);
  assert.equal(graduationForecast(form,{...goal,after:true}),null);
  const all=projectGrades(form,"A");
  const after=graduationForecast(all,{...goal,remaining:"16",after:true});
  assert.equal(after.start.credits,44);
  assert.equal(after.need.average,(210-149.5)/16);
  assert.equal(graduationForecast({...all,missingCourses:["TEST100"]},{...goal,after:true}),null);
  assert.equal(graduationForecast({...form,points:"97.51"},goal).need.average,(210-97.51)/30);
  assert.equal(graduationForecast({...form,points:"90"},goal),null);
});
test("graduates with no credits left, impossible targets and new students",()=>{
  const plan={goal:"3.9",remaining:"0",after:false,expected:"A"};
  assert.equal(graduationForecast(form,plan).feasible,false);
  assert.equal(graduationForecast(form,{...plan,goal:"3.25"}).meets,true);
  assert.equal(graduationForecast(form,{...plan,remaining:"10"}).need.state,"impossible");
  const first={...form,current:"",credits:""};
  assert.equal(graduationForecast(first,plan),null);
  assert.equal(graduationForecast(first,{...plan,remaining:"90"}).need.average,3.9);
  for(const remaining of ["-3","3/4","3.9999",""]) assert.equal(graduationForecast(form,{...plan,remaining}),null);
});
const section=(courseId,section)=>({courseId,section,title:courseId,full:false,backups:[]});
const day={term,termName:"Spring",savedAt:"2026-12-14",courses:[section("PSYC100","0106"),section("ENGL101","9008")],missing:[]};
test("registration diff only removes marks for changed or dropped sections, not on read",t=>{
  storage(t);
  saveRegistrationSchedule(day);
  for(const c of day.courses)setRegistrationDone(term,c.courseId,c.section,true);
  const next={...day,courses:[section("PSYC100","0401"),day.courses[1]]};
  assert.deepEqual(registrationDifference(readRegistrationDay(),next),[{code:"PSYC100",from:"0106",to:"0401",checked:true}]);
  assert.equal(readRegistrationDay().done.length,2);
  assert.equal(registrationDifference(readRegistrationDay(),{...day,term:"202708"}).length,2);
  assert.deepEqual(saveRegistrationSchedule(next).done,[registrationCourseKey(term,"ENGL101","9008")]);
});
test("alternatives separate excluded days, blocked sections and strict time windows and omit conflicts",()=>{
  const slot=(id,days,start="10:00",end="10:50")=>({id:"PSYC100-"+id,open:id==="0106"?0:5,meetings:[{days,start_time:start,end_time:end}]});
  const seats={PSYC100:{slots:[slot("0106","M"),slot("0107","F"),slot("0108","Tu"),slot("0109","Th"),slot("0110","W"),slot("0111","M","17:00","18:15")]}};
  const busy=[{id:"work",days:["Tue"],start:"09:00",end:"11:00"}];
  const [c]=liveRegistration({...day,filters:{PSYC100:{excludedSectionIds:["PSYC100-0109"]}}},seats,busy,0,{excludedDays:["Fri"],strictTime:true,windowStart:"09:00",windowEnd:"16:00"});
  assert.deepEqual(c.alternatives.map(x=>x.section),["0110"]);
  assert.deepEqual(c.relaxed.map(x=>x.reason),["day","excluded","window"]);
});
test("partial week drafts are independent and undo never overwrites a newer week",t=>{
  storage(t);
  const full=weekFromSections(day.courses.map(c=>({course_id:c.courseId,section_id:c.courseId+"-"+c.section,course_title:c.title,credits:3})),term,"Spring");
  const partial={...weekFromSections([{course_id:"PSYC100",section_id:"PSYC100-0106",course_title:"P",credits:3}],term,"Spring"),missing:["ENGL101"],planSlot:"B"};
  writeMyWeek(full);
  const before=readMyWeeks();
  assert.equal(writeWeekDraft(partial),true);
  assert.deepEqual(readWeekDrafts()[term].missing,["ENGL101"]);
  assert.equal(readMyWeeks()[term].sections.length,2);
  assert.deepEqual(weekDiff(full,["PSYC100-0106"]),["ENGL101"]);
  writeMyWeek(partial);
  assert.equal(undoWeekSave(partial,before),true);
  assert.equal(readMyWeeks()[term].sections.length,2);
  writeMyWeek({...full,savedAt:"2027-01-04"});
  assert.equal(undoWeekSave(partial,before),false);
});
