import test from "node:test";
import assert from "node:assert/strict";
import { generateOptions, dayNames } from "../lib/planner.ts";
import { meetingDays } from "../lib/meeting-time.ts";
import { sectionFit, fittingSections } from "../lib/seat-swap.ts";
import { liveRegistration } from "../lib/registration-seats.ts";
import { scheduleFit } from "../lib/result-filters.ts";
import { sortOptions } from "../lib/option-sort.ts";
import { fitSections } from "../lib/gened-plan.ts";
const at = (days, start_time, end_time) => ({ days, start_time, end_time });
const course = (course_id, meetings, open_seats = 1) => ({ course_id, title: course_id, credits: 3, sections: [{ section_id: course_id+"-0101", open_seats, meetings }] });

test("multi-day meetings and their separate-day equivalents have the same score and fit", () => {
  const prefs = { windowStart: "10:00", windowEnd: "17:00", earlyBefore: "09:00" };
  const run = days => generateOptions([course("COMM107",days.map(day => at(day,"08:00","08:50"))),
    course("MATH141",[at("TuTh","11:00","12:15")])],{},prefs).options[0];
  const grouped = run(["MWF"]), split = run(["M","W","F"]);
  assert.equal(grouped.timeFitPercent, 50);
  assert.equal(grouped.scoreParts.find(p => p.key === "window").count, 150);
  assert.equal(grouped.scoreParts.find(p => p.key === "early").count, 3);
  assert.deepEqual(grouped.scoreParts,split.scoreParts);
  assert.equal(grouped.score,split.score);
});
test("matching day parsers and no phantom Tuesday on Saturday", () => {
  for (const raw of ["Sa","Sat","Saturday"]) {
    assert.deepEqual(meetingDays(raw), ["Sat"]); assert.deepEqual(dayNames(raw), ["Sat"]);
  }
  assert.deepEqual(meetingDays("SaTu"), ["Sat","Tue"]);
  assert.deepEqual(meetingDays("TuTh"), ["Tue","Thu"]);
  assert.deepEqual(meetingDays("Mon Wed Fri"), ["Mon","Wed","Fri"]);
});
test("15 minute buffers apply to classes including a section's own meetings, not personal blocks", () => {
  const a = at("MWF","09:00","09:50"), b = at("M","10:00","11:00");
  const slots = [{id:"CMSC131-0101",meetings:[b],open:3}];
  assert.equal(sectionFit([b],[a],15),"conflict");
  assert.equal(sectionFit([a,b],[],15),"conflict");
  assert.equal(sectionFit([b],[a],10),"fits");
  assert.equal(sectionFit([b],[{...a,personal:true}],15),"fits");
  assert.equal(sectionFit([b],[{...b,personal:true}],15),"conflict");
  assert.equal(fittingSections(slots,[a],15).length,0);
  assert.equal(scheduleFit(slots,[a],true,15).fit,0);
  assert.equal(fitSections([{sections:[[a]], bufferMinutes:15},{sections:[[b]], bufferMinutes:15}]), null);
  const day={courses:[{courseId:"MATH140",section:"0101",backups:[]},{courseId:"CMSC131",section:"0102",backups:[]}]};
  const seats={MATH140:{slots:[{id:"MATH140-0101",open:2,meetings:[a]}]},CMSC131:{slots:[...slots,{id:"CMSC131-0102",open:0,meetings:[b]}]}};
  assert.equal(liveRegistration(day,seats,[],15)[1].alternatives.length,0);
  assert.equal(liveRegistration(day,seats,[],10)[1].alternatives.length,1);
});
test("open-only excludes unknown seats and preserves explicit pinned exception", () => {
  const meetings=[at("Tu","12:00","13:00")];
  const c=course("MATH140",meetings,null);
  assert.equal(generateOptions([c],{},{openSeatsOnly:true}).options.length,0);
  assert.equal(generateOptions([{...c,pinnedSectionId:"MATH140-0101"}],{},{openSeatsOnly:true}).options.length,1);
  assert.equal(scheduleFit([{meetings,open:null}],[],true).fit,0);
});
test("unknown times sort last while known zero days and gaps sort first", () => {
  const unknown={campusDays:[],gapMinutes:0,unknownSectionIds:["TBA"],walkMinutes:0};
  const online={...unknown,unknownSectionIds:[]};
  const timed={...online,campusDays:["Mon"],gapMinutes:30,walkMinutes:10};
  for (const key of ["fewestDays","fewestGaps","leastWalking"]) {
    assert.deepEqual(sortOptions([unknown,timed,online],key),[online,timed,unknown]);
  }
});
