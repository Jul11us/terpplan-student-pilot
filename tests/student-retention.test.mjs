import {test} from "node:test";
import assert from "node:assert/strict";
import {calculate,readGpa,saveGpaIfCurrent,recoverGpa,writeGpa,sourceDraft,fillTarget,projectGrades,importCourses,showGpa,parseSavedGpa,GRADES,GRADE_POINTS} from "../lib/gpa.ts";
import {sensitivity,graduationForecast,graduationBlock} from "../lib/gpa-insights.ts";
import {sectionDelta} from "../lib/schedule-decisions.ts";

const course=(id,credits,grade)=>({id,credits,grade});
const blank=course("",0,"");
const form={current:"3.4",credits:"75",target:"3.4",source:"202701:week",courses:[
  course("CMSC132",4,"B-"),course("COMM107",3,"A"),course("ENGL101",3,"B+"),course("MATH141",4,"A-")
]};
const plan={goal:"3.60",remaining:"31",after:true,expected:"B+"};
function store(t){
  const map=new Map();
  globalThis.window={localStorage:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}};
  t.after(()=>{delete globalThis.window});
  return map;
}

test("a stale GPA tab cannot overwrite new grades or scenarios, and its own edits can be recovered",t=>{
  store(t);
  assert.ok(writeGpa(form,[]));
  const first=readGpa(), second=readGpa();
  const updated={...form,courses:[course("CMSC132",4,"A")]};
  const snapshots=[1,2,3].map(i=>({...updated,name:"Final "+i}));
  assert.equal(saveGpaIfCurrent({form:updated,snapshots,drafts:{}},first.revision).status,"saved");
  const other={...second,form:{...form,graduation:plan},snapshots:[{...form,name:"Earlier"}]};
  assert.equal(saveGpaIfCurrent(other,second.revision).status,"conflict");
  assert.equal(readGpa().form.courses[0].grade,"A");
  assert.ok(recoverGpa(other,second.revision,"Recovered"));
  const saved=readGpa();
  assert.equal(saved.form.courses[0].grade,"A");
  assert.deepEqual(saved.snapshots.map(s=>s.name),["Final 1","Final 2","Final 3"]);
  assert.deepEqual(Object.values(saved.drafts).find(d=>d.graduation)?.graduation,plan);
  assert.ok(Object.values(saved.drafts).some(d=>d.name==="Earlier"));
});
test("a deleted or unreadable GPA copy is not silently repopulated",t=>{
  const map=store(t);
  writeGpa(form,[]);
  const old=readGpa();
  map.clear();
  assert.equal(saveGpaIfCurrent(old,old.revision).status,"conflict");
  assert.equal(recoverGpa(old,old.revision,"Draft"),false);
  map.set("terpplan:gpa","broken");
  assert.equal(readGpa(),null);
  assert.equal(writeGpa(form,[]),false);
  assert.equal(map.get("terpplan:gpa"),"broken");
});
test("an unstarted row does not change the term, impact, graduation forecast or saved data",t=>{
  store(t);
  const sample={...form,courses:[...form.courses,blank]};
  assert.deepEqual(calculate(sample),calculate(form));
  assert.deepEqual(sensitivity(sample,"up"),sensitivity(form,"up"));
  assert.deepEqual(graduationForecast(sample,plan),graduationForecast(form,plan));
  assert.equal(graduationBlock({...sample,courses:[blank]}),"empty");
  assert.ok(writeGpa(sample,[sample]));
  assert.equal(readGpa().form.courses.length,4);
  assert.equal(readGpa().snapshots[0].courses.length,4);
  assert.equal(importCourses(sample.courses,form.courses,false).courses.length,4);
  for(const changed of [{grade:"F"},{id:"TEST100"},{creditText:"0"},{creditText:"bad"}]){
    assert.deepEqual(calculate({...form,courses:[{...blank,...changed}]}).missing,[0]);
  }
});
test("automatic projections skip empty placeholders and still include anonymous GPA credits",()=>{
  const sample={...form,courses:[blank,course("",4,""),course("LAB",1,"P")]};
  assert.deepEqual(fillTarget(sample.courses,"B",[]).map(c=>c.grade),["","B","P"]);
  assert.deepEqual(projectGrades(sample,"A").courses.map(c=>c.grade),["","A","P"]);
  assert.equal(calculate(sample).remaining,4);
});
test("partial week drafts do not inherit the official week's grades or report a final target",()=>{
  const draft=sourceDraft(form,{},"202701:draft",form.courses.slice(0,2),["MATH141","ENGL101"]);
  const restored=parseSavedGpa({...draft,version:2});
  assert.equal(restored.source,"202701:draft");
  assert.deepEqual(restored.courses.map(c=>c.grade),["",""]);
  const trial=projectGrades(restored,"A");
  assert.equal(graduationBlock(trial),"omitted");
  assert.equal(calculate(trial).need,null);
  assert.equal(calculate({...trial,courses:[...trial.courses,...form.courses.slice(2)]}).need.state,"met");
  assert.ok(sensitivity(trial,"up").every(row=>row.minimum===null));
});
test("minimum single-course grades agree with exhaustive assignments, including unreachable targets",()=>{
  for(const target of ["0","2.33","3.4","3.411","3.412","3.5","4"]){
    const sample={...form,target};
    for(const row of sensitivity(sample,"A")){
      const min=GRADES.filter(g=>g!=="XF" && g!=="A+").reverse().find(g=>{
        const points=sample.courses.reduce((s,c,i)=>s+c.credits*GRADE_POINTS[i===row.index?g:c.grade],255);
        return points>=Number(target)*89-1e-9;
      });
      assert.equal(row.minimum,min??"impossible");
    }
  }
  assert.deepEqual(sensitivity(form,"up").map(r=>r.minimum),["B","A-","A","impossible"]);
  assert.ok(sensitivity({...form,courses:[course("A",3,"A"),course("B",3,"")]},"up").every(r=>r.minimum===null));
});
test("a graduation shortfall is translated to this term's required GPA without double counting",()=>{
  const f=graduationForecast(form,plan);
  assert.equal(showGpa(f.best),"3.554");
  assert.equal(Math.ceil(f.requiredTerm*1000),3786);
  assert.deepEqual(f.scenarios.map(r=>showGpa(r.gpa)),["3.295","3.373","3.476","3.554"]);
  assert.equal(graduationForecast(form,{...plan,goal:"3.5"}).requiredTerm,null);
  assert.equal(graduationForecast(form,{...plan,after:false}).requiredTerm,null);
  assert.ok(graduationForecast(form,{...plan,goal:"4"}).requiredTerm>4);
});
test("a one-class comparison distinguishes identical times from a real shift and unknown seats",()=>{
  const option=(n,days,open_seats)=>({selectedSections:[{course_id:"COMM107",section_id:"COMM107-"+n,instructors:["Teacher "+n],meetings:[{days,start_time:"17:00",end_time:"18:15"}],open_seats}]});
  const base=option("9919","TuTh",2);
  const second=option("9922","ThTu",17);
  const info=sectionDelta(base,second,true).join(" ");
  assert.match(info,/9919 → 9922/);
  assert.match(info,/上课时间不变/);
  assert.match(info,/余位 2 → 17/);
  assert.match(sectionDelta(base,option("9901","TuTh",0),true).join(" "),/时间不变/);
  const third=sectionDelta(base,option("0201","MW",null),true).join(" ");
  assert.match(third,/周一、三/);
  assert.doesNotMatch(third,/余位/);
  assert.deepEqual(sectionDelta(base,base,true),[]);
});
