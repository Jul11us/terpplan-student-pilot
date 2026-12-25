import {test} from "node:test";
import assert from "node:assert/strict";
import {changeCourseId,forecastGpa,showGpa} from "../lib/gpa.ts";
import {convertedRemaining,graduationBlock,graduationForecast,plannedRepeats,sensitivity} from "../lib/gpa-insights.ts";
import {courseDeltas,previewChanges} from "../lib/schedule-decisions.ts";

const repeat={early:true,grade:"D"};
const math={id:"MATH141",credits:4,grade:"A",repeat};
const sheet={current:"3",credits:"20",target:"3.4",courses:[math]};
const plan={goal:"3.5",remaining:"12",otherRemaining:"16",after:true,expected:"A"};
test("incomplete repeats keep term GPA but cannot make a target decision or feed another projection",()=>{
  for (const prior of [{...repeat,grade:""},{...repeat,creditText:"0"},{...repeat,creditText:"-1"},{...repeat,creditText:"22"},{...repeat,creditText:"0",early:false}]) {
    const f={...sheet,courses:[{...math,repeat:prior}]};
    const r=forecastGpa(f);
    assert.equal(r.term.gpa,4);
    assert.equal(r.badRepeat,true);
    assert.equal(r.total,null);
    assert.equal(r.need,null);
    assert.equal(r.repeatInput,0);
    assert.deepEqual(sensitivity(f,"B"),[]);
    assert.equal(graduationBlock(f),"repeat");
    assert.equal(graduationForecast(f,plan),null);
  }
});
test("a replacement updates the GPA denominator, threshold, impact and graduation consistently",()=>{
  const r=forecastGpa(sheet);
  assert.equal(r.replacedCredits,4);
  assert.equal(r.total.credits,20);
  assert.equal(showGpa(r.total.gpa),"3.600");
  assert.equal(r.need.state,"met");
  assert.equal(showGpa(sensitivity(sheet,"B")[0].overall),"3.400");
  assert.equal(graduationForecast(sheet,plan).total,32);
  assert.equal(convertedRemaining(sheet,plan),null);
  const both=forecastGpa({...sheet,courses:[{...math,repeat:{...repeat,early:false}}]});
  assert.equal(showGpa(both.total.gpa),"3.166");
  assert.equal(both.need.state,"short");
});
test("excluded grades leave the earlier attempt and exact quality points cannot be rounded to fit",()=>{
  for(const grade of ["W","I","P","S","NGR","EX"]) {
    const r=forecastGpa({...sheet,courses:[{...math,grade}]});
    assert.equal(r.replacedCredits,0);
    assert.equal(r.total.gpa,3);
  }
  const impossible={...sheet,current:"0.999",credits:"4",points:"3.996"};
  assert.equal(forecastGpa(impossible).badRepeat,true);
  assert.equal(forecastGpa({...sheet,current:"1.001",credits:"4"}).badRepeat,true);
});
test("naming a manual course preserves a repeat through typing and replacing the real course clears it",()=>{
  let c={...math,id:"",creditText:"4"};
  for(const letter of math.id) c=changeCourseId(c,c.id+letter);
  assert.deepEqual(c.repeat,repeat);
  assert.equal(c.credits,4);
  assert.equal(changeCourseId(c,"MATH140").repeat,undefined);
});
test("a subsequent repeat must match a known earlier attempt and uses this term’s actual credits",()=>{
  const now={...sheet,courses:[{...math,repeat:undefined}]};
  const later={...plan,repeats:[{...repeat,id:"math 141",creditText:"4"}]};
  assert.equal(plannedRepeats(now,later).issue,"mismatch");
  assert.equal(graduationForecast(now,later),null);
  assert.equal(plannedRepeats(sheet,later).issue,"twice");
  assert.equal(plannedRepeats(sheet,{...plan,repeats:[{...repeat,creditText:"",id:""}]}).unfinished,1);
  assert.equal(plannedRepeats({...sheet,courses:[{...math,repeat:{...repeat,creditText:"3"}}]},plan).allCredits,4);
});
test("commitment preview flags only actual overlap and compares to the current pick",()=>{
  const times=[["TuTh","12:00","13:00"],["TuTh","12:15","13:15"],["M","14:00","15:00"],["Th","16:00","17:00"],["TBA","",""]];
  const preview=times.map(([days,start,end],i)=>({courseId:"C"+i,sectionId:"C"+i+"-2",meetings:[{days,start,end}]}));
  const rows=previewChanges({kind:"removeBlock",blockId:"job",preview},[{course_id:"C1",section_id:"C1-1"}],[{id:"job",days:["Tue","Thu"],start:"13:00",end:"16:00"}]);
  assert.deepEqual(rows.map(r=>r.overlaps),[false,true,false,false,false]);
  assert.equal(rows[1].changed,true);
});
test("multiple section swaps retain each change of day and seat count in both languages",()=>{
  const option=(n,days)=>({selectedSections:["MATH141","COMM107"].map(id=>({course_id:id,section_id:id+"-0"+n,open_seats:n,meetings:[{days,start_time:"12:30",end_time:"13:45"}]}))});
  for(const zh of [true,false]){
    const changes=courseDeltas(option(1,"M"),option(2,"TuTh"),zh);
    assert.equal(changes.length,2);
    assert.match(changes[1].join(" "),/COMM107 01 → 02/);
    assert.match(changes[0].join(" "),zh?/周二、四/:/Tue\/Thu/);
    assert.match(changes[0].join(" "),/1 → 2/);
  }
});
