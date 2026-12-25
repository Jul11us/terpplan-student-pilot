import {test} from "node:test";
import assert from "node:assert/strict";
import {sourceDraft,calculate,parseSavedGpa,changeCourseId,showGpa,GRADE_POINTS,GRADES} from "../lib/gpa.ts";
import {sensitivity,convertedRemaining,graduationForecast,switchGraduationStart,graduationBlock,plannedRepeats} from "../lib/gpa-insights.ts";
import {comparisonPair,optionKey} from "../lib/option-sort.ts";
import {differenceSummary} from "../lib/schedule-decisions.ts";
import {readMyWeeks,writeMyWeek,writeMyWeeks,undoWeekSave} from "../lib/my-week.ts";

const course=(id,credits,grade)=>({id,credits,grade});
const form={current:"3.250",credits:"30",target:"3.30",courses:[course("MATH141",4,"A-"),course("CMSC132",4,"B"),course("COMM107",3,"P"),course("ENGL101",3,"B+")]};
const plan={goal:"3.500",after:false,remaining:"60",expected:"B+"};
const saved={...plan,after:true,remaining:"49",otherRemaining:"60"};

test("A repeated course code pauses term, sensitivity and post-term estimates until acknowledged",()=>{
  const duplicate=course("cmsc 132",4,"B+");
  const bad={...form,courses:[...form.courses,duplicate]};
  assert.deepEqual(calculate(bad).duplicates,[4]);
  assert.equal(calculate(bad).total,null);
  assert.deepEqual(sensitivity(bad,"up"),[]);
  assert.equal(graduationForecast(bad,saved),null);
  assert.equal(graduationForecast(bad,plan).start.credits,30);
  const copy=parseSavedGpa({...bad,version:2,courses:[...form.courses,{...duplicate,separate:true}]});
  assert.equal(calculate(copy).total.credits,45);
  assert.ok(!changeCourseId(copy.courses[4],"MATH141").separate);
  assert.equal(calculate({...form,courses:[course("",4,"A"),course("",3,"B")]}).term.credits,7);
});

test("a fully excluded semester retains the previous GPA without adding credits",()=>{
  const onlyP={...form,courses:form.courses.map(c=>({...c,grade:"P"}))};
  assert.equal(graduationBlock(onlyP),null);
  assert.deepEqual(graduationForecast(onlyP,saved).start,{credits:30,gpa:3.25});
  assert.deepEqual(sensitivity(onlyP,"down"),[]);
  assert.equal(graduationBlock({...onlyP,courses:[]}),"empty");
  assert.equal(graduationBlock({...onlyP,courses:[course("A",4,"")]}),"pending");
  assert.equal(graduationBlock({...onlyP,courses:[course("A",0,"B")]}),"credits");
  assert.equal(graduationBlock({...onlyP,missingCourses:["CMSC132"]}),null);
  assert.equal(graduationBlock({...onlyP,missingCourses:["MATH140"]}),"omitted");
});
test("changing graduation start retains each value and offers 60 minus 11, excluding pass/fail",()=>{
  const next=switchGraduationStart(plan,true);
  assert.equal(next.remaining,"");
  assert.equal(convertedRemaining(form,next),49);
  const back=switchGraduationStart({...next,remaining:"49"},false);
  assert.equal(back.remaining,"60");
  assert.equal(convertedRemaining(form,back),60);
  const copy=parseSavedGpa({...form,graduation:back,impact:"down",version:2});
  assert.equal(copy.impact,"down");
  const imported=sourceDraft(copy,{},"202701:B",form.courses);
  assert.deepEqual(imported.graduation,back);
  assert.ok(imported.courses.every(c=>!c.grade));
  assert.deepEqual(switchGraduationStart(copy.graduation,true),saved);
  const forecast=graduationForecast(copy,saved);
  assert.equal(forecast.start.credits,41);
  assert.equal(showGpa(forecast.expected),"3.287");
  assert.equal(showGpa(forecast.best),"3.668");
  assert.equal(Math.ceil(forecast.need.average*1000),3690);
  assert.equal(convertedRemaining(form,{...next,otherRemaining:"3"}),null);
  assert.equal(convertedRemaining(form,{...plan,otherRemaining:"999"}),null);
});
test("steps move one distinct GPA value, with correct boundaries, ordering and slope",()=>{
  const down=sensitivity(form,"down"),up=sensitivity(form,"up");
  assert.deepEqual(down.map(r=>r.grade),["B+","B-","B"]);
  assert.deepEqual(up.map(r=>r.course.id),["MATH141","CMSC132","ENGL101"]);
  assert.ok(up.every(r=>r.change===1.2/41));
  assert.equal(sensitivity(form,"B-")[0].course.id,"MATH141");
  const limits={...form,courses:[course("1",3,"A+"),course("2",3,"XF")]};
  assert.deepEqual(sensitivity(limits,"down").map(r=>r.grade),["A-","XF"]);
  assert.deepEqual(sensitivity(limits,"up").map(r=>r.grade),["D-","A+"]);
  assert.equal(sensitivity(form,"A")[0].change,4/41);
});
test("sensitivity matches independent quality point totals for all pairs of grades and fractional credits",()=>{
  for(const g of GRADES) for(const target of GRADES){
    const sample={...form,points:"97.515",courses:[course("LAB",1.5,g),course("B",4,"B"),course("P",4,"P"),course("TBD",2,"")]};
    const item=sensitivity(sample,target).find(r=>r.index===0);
    assert.ok(Math.abs(item.overall-(97.515+12+1.5*GRADE_POINTS[target])/35.5)<1e-12);
    assert.ok(Math.abs(item.term-(12+1.5*GRADE_POINTS[target])/5.5)<1e-12);
  }
});
test("mobile comparison keeps the selected pair across rankings and discards stale IDs",()=>{
  const [a,b,c]=[1,2,3].map(n=>({selectedSections:[{section_id:"COMM107-0"+n,course_id:"COMM107"}],unknownSectionIds:[],professorRating:3+n/10}));
  const pair=comparisonPair([a,b,c],c,optionKey(b),optionKey(c));
  assert.equal(pair.reference,b);
  assert.equal(pair.second,c);
  assert.equal(comparisonPair([c,b,a],a,optionKey(b),optionKey(c)).second,c);
  assert.equal(comparisonPair([a,b,c],c,optionKey(b),"gone").second,c);
  assert.equal(comparisonPair([c,b],b,optionKey(a),optionKey(b)).second,c);
  assert.ok(differenceSummary(a,c,true).includes("教师评分 +0.20"));
});
test("undoing a weekly save never resurrects a different term removed in another tab",t=>{
  const store=new Map();
  globalThis.window=Object.assign(new EventTarget(),{localStorage:{getItem:key=>store.get(key)??null,setItem:(key,v)=>store.set(key,v)}});
  t.after(()=>{delete globalThis.window;});
  const week=term=>({term,termName:"Test",savedAt:"2026-12-24",classes:[],unscheduled:[]});
  const before={"202608":week("202608"),"202701":week("202701")};
  const update={...week("202701"),savedAt:"2026-12-25"};
  writeMyWeeks(before);
  writeMyWeek(update);
  writeMyWeeks({"202701":update});
  assert.ok(undoWeekSave(update,before));
  assert.deepEqual(Object.keys(readMyWeeks()),["202701"]);
});

test("a course to repeat in a later term adds its credits, and an early one drops the earlier grade",()=>{
  const sheet={current:"2.500",credits:"60",target:"",courses:[]};
  const repeat={id:"MATH140",grade:"D",creditText:"4",early:true};
  const later={goal:"3.000",after:false,remaining:"60",expected:"A-",repeats:[repeat]};
  const f=graduationForecast(sheet,later);
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} ${b}`);
  assert.equal(f.total,120);
  assert.equal(f.dropped,4);
  near(f.expected,(150-4+64*3.7)/120);
  near(f.need.average,(360-146)/64);
  near(f.withoutRepeats,(150+60*3.7)/120);
  // Repeated after the first 24 credits, both grades stay.
  const both=graduationForecast(sheet,{...later,repeats:[{...repeat,early:false}]});
  assert.equal(both.total,124);
  near(both.expected,(150+64*3.7)/124);
  // Unfinished rows change nothing; wrong credits, a second repeat or grades the transcript cannot hold stop it.
  const plain=graduationForecast(sheet,{...later,repeats:undefined});
  assert.deepEqual(graduationForecast(sheet,{...later,repeats:[{...repeat,grade:""},{...repeat,creditText:""}]}),plain);
  assert.equal(plain.withoutRepeats,null);
  assert.equal(plannedRepeats(sheet,{...later,repeats:[{...repeat,creditText:"-4"}]}).issue,"credits");
  assert.equal(plannedRepeats(sheet,{...later,repeats:[repeat,{...repeat,id:"math 140"}]}).issue,"twice");
  assert.equal(graduationForecast(sheet,{...later,repeats:[repeat,{...repeat,id:"math 140"}]}),null);
  assert.equal(graduationForecast({...sheet,current:"4.000",credits:"4"},{...later,repeats:[repeat]}),null);
  // Every earlier credit may be replaced.
  near(graduationForecast({...sheet,current:"1.000",credits:"4"},{...later,remaining:"0"}).expected,3.7);
});

test("later repeats after this term: this term's course can be the earlier attempt, but not already a repeat",()=>{
  const now={current:"2.500",credits:"60",target:"",courses:[course("MATH140",4,"D"),course("ENGL101",3,"B")]};
  const later={goal:"4.000",after:true,remaining:"53",expected:"A",repeats:[{id:"MATH140",grade:"D",creditText:"4",early:true}]};
  const f=graduationForecast(now,later);
  assert.equal(f.start.credits,67);
  assert.equal(f.total,120);
  assert.ok(Math.abs(f.expected-(150+9+57*4)/120)<1e-9);
  assert.equal(f.requiredTerm,null);
  const again={...now,courses:[{...course("MATH140",4,"B"),repeat:{grade:"D",early:true}}]};
  assert.equal(plannedRepeats(again,later).issue,"twice");
  assert.equal(plannedRepeats(again,later).allCredits,8);
  // From the transcript, this term is still ahead, so listing its repeat here is right.
  assert.equal(plannedRepeats(again,{...later,after:false}).issue,null);
});

test("later repeats are saved, stay when the starting point changes, and bad saved rows are dropped",()=>{
  const repeats=[{id:"MATH140",grade:"D",creditText:"4",early:true}];
  const copy=parseSavedGpa({...form,version:2,graduation:{...plan,repeats:[...repeats,{id:"X",grade:"P",creditText:"3"},null]}});
  assert.deepEqual(copy.graduation.repeats,repeats);
  assert.deepEqual(switchGraduationStart(copy.graduation,true).repeats,repeats);
  assert.equal("repeats" in parseSavedGpa({...form,version:2,graduation:plan}).graduation,false);
});
