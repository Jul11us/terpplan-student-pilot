import { forecastGpa, isBlankRow, combinedGpa, courseKey, decimal, withoutReplaced, GRADE_POINTS, GRADES, missingFromForecast, neededAverage, type SavedGpa, type Scored } from "./gpa";

export type ImpactMode=NonNullable<SavedGpa["impact"]>;
const steps=GRADES.filter(g=>g!=="A+" && g!=="XF");
function projectedGrade(current:Scored,mode:ImpactMode):Scored {
  if(mode!=="up" && mode!=="down") return mode;
  const index=steps.indexOf(current==="A+"?"A":current==="XF"?"F":current);
  return steps[index+(mode==="up"?-1:1)]??current;
}
// One independent change at a time. Use the original denominator and full
// precision throughout, even when the displayed GPA has been truncated.
export function sensitivity(form:SavedGpa, mode:ImpactMode) {
  const {total,term,remaining}=forecastGpa(form);
  if(total?.gpa==null || term?.gpa==null) return [];
  const overall=total.gpa, semester=term.gpa;
  const target=remaining || missingFromForecast(form).length ? null : decimal(form.target,4);
  const rows=form.courses.flatMap((c,index)=>{
    if (!Object.hasOwn(GRADE_POINTS,c.grade)) return [];
    const grade=projectedGrade(c.grade as Scored,mode);
    // Credits have at most three decimals and points one. Resolve equal gains exactly.
    const gain=Math.round(c.credits*(GRADE_POINTS[grade]-GRADE_POINTS[c.grade as Scored])*10000)/10000;
    const current=GRADE_POINTS[c.grade as Scored];
    const required=target===null?null:current+(target-overall)*total.credits/c.credits;
    const minimum=required===null ? null : [...steps].reverse().find(g=>GRADE_POINTS[g]+1e-9>=required)??"impossible";
    return [{index,grade,course:c,minimum,change:gain/total.credits,overall:overall+gain/total.credits,term:semester+gain/term.credits}];
  });
  const byLoss=mode==="down" || rows.every(r=>r.change<=0);
  return rows.sort((a,b)=>(byLoss ? a.change-b.change : b.change-a.change) || a.index-b.index);
}

export type GraduationPlan=NonNullable<SavedGpa["graduation"]>;
export const initialPlan:GraduationPlan={goal:"",remaining:"",after:false,expected:"B+"};


export function switchGraduationStart(plan:GraduationPlan,after:boolean):GraduationPlan {
  if(after===plan.after) return plan;
  return {...plan,after,remaining:plan.otherRemaining??"",otherRemaining:plan.remaining};
}

export function graduationBlock(form:SavedGpa){
  const stats=forecastGpa(form);
  if(!form.courses.some(c=>!isBlankRow(c))) return "empty";
  if(missingFromForecast(form).length) return "omitted";
  if(stats.duplicates.length) return "duplicates";
  if(stats.missing.length) return "credits";
  if(stats.badRepeat) return "repeat";
  if(stats.remaining) return "pending";
  return null;
}

// Offer a conversion without changing either input behind the student's back.
export function convertedRemaining(form:SavedGpa,plan:GraduationPlan) {
  const other=decimal(plan.otherRemaining??"",999);
  if(other===null || graduationBlock(form)) return null;
  // A transcript-only plan has no current-term replacements. Adding/subtracting
  // gross term credits would silently change the final GPA denominator.
  if(form.courses.some(c=>c.repeat?.early && Object.hasOwn(GRADE_POINTS,c.grade))) return null;
  const credits=forecastGpa(form).term!.credits;
  const aligned=Number((other+(plan.after?-credits:credits)).toFixed(3));
  return aligned>=0 && aligned<=999 ? aligned : null;
}

// Courses to repeat later. A row counts once its earlier grade and credits are in. `issue` stops the forecast.
export function plannedRepeats(form:SavedGpa,plan:GraduationPlan) {
  const all=plan.repeats??[];
  const invalid=all.some(r=>r.creditText.trim() && !((decimal(r.creditText,20)??0)>0));
  const rows=all.filter(r=>r.grade && (decimal(r.creditText,20)??0)>0).map(r=>({...r,credits:decimal(r.creditText,20)!}));
  // A course can be repeated once, and removing the same earlier grade twice would be wrong.
  const thisTerm=plan.after ? form.courses.filter(c=>c.repeat) : [];
  const codes=[...rows,...thisTerm].map(r=>courseKey(r.id)).filter(Boolean);
  const credits=rows.reduce((sum,r)=>sum+r.credits,0);
  // After this term the "earlier" attempt may be on the calculator itself.
  // Never subtract a D if the starting projection actually contains an A.
  const mismatch = plan.after && rows.some(r=>{
    const code=courseKey(r.id);
    if(!code) return false;
    const matches=form.courses.filter(c=>courseKey(c.id)===code);
    return matches.length>0 && !matches.some(c=>c.grade===r.grade && c.credits===r.credits);
  });
  return {rows,credits, unfinished:all.length-rows.length,
    allCredits:credits+thisTerm.reduce((sum,c)=>sum+c.credits,0),
    issue:invalid ? "credits" as const : new Set(codes).size<codes.length ? "twice" as const :
      mismatch ? "mismatch" as const : null};
}

export function graduationForecast(form:SavedGpa,plan:GraduationPlan) {
  const goal=decimal(plan.goal,4);
  const other=decimal(plan.remaining,999);
  const stats=forecastGpa(plan.after ? form : {...form,courses:[]});
  const start=stats.total;
  const incomplete=plan.after && graduationBlock(form);
  const repeats=plannedRepeats(form,plan);
  if (!start || incomplete || repeats.issue || other===null || goal===null) return null;
  // The new attempts are extra credits to take; early ones also take the earlier grade out.
  const remaining=other+repeats.credits;
  const truncatedCredits=form.points ? 0 : decimal(form.credits,999)??0;
  const kept=withoutReplaced(start,repeats.rows.map(r=>({id:r.id,credits:r.credits,grade:"" as const,repeat:{grade:r.grade,early:r.early}})),truncatedCredits);
  if (!kept || (!kept.credits && !remaining)) return null;
  const forecast=(average:number)=>combinedGpa(kept,{gpa:average,credits:remaining}).gpa!;
  const expected=forecast(GRADE_POINTS[plan.expected]);
  const best=forecast(4);
  const need=neededAverage(goal,kept,[{id:"future",credits:remaining,grade:""}]);
  // If future straight As fall short, calculate how much this term's
  // projection would have to improve, holding earlier grades fixed.
  const feasible=best+1e-9>=goal;
  const shortfall=(goal-best)*(kept.credits+remaining);
  // A course of this term that will be repeated early does not carry its share to the end.
  const replacedNow=repeats.rows.some(r=>r.early && courseKey(r.id) && form.courses.some(c=>courseKey(c.id)===courseKey(r.id)));
  const requiredTerm=!feasible && plan.after && !replacedNow && stats.term?.credits && stats.term.gpa!==null
    ? stats.term.gpa+shortfall/stats.term.credits : null;
  const scenarios=(["B","B+","A-","A"] as const).map(grade=>({grade,gpa:forecast(GRADE_POINTS[grade])}));
  const withoutRepeats=repeats.rows.length ? combinedGpa(start,{gpa:GRADE_POINTS[plan.expected],credits:other}).gpa : null;
  return {start,goal,remaining,total:kept.credits+remaining,dropped:start.credits-kept.credits,withoutRepeats,expected,best,need,feasible,meets:expected+1e-9>=goal,requiredTerm,scenarios};
}
