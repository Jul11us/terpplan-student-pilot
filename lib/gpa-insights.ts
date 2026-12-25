import { calculate, combinedGpa, decimal, GRADE_POINTS, GRADES, missingFromForecast, neededAverage, type SavedGpa, type Scored } from "./gpa";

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
  const {total,term}=calculate(form);
  if(total?.gpa==null || term?.gpa==null) return [];
  const overall=total.gpa, semester=term.gpa;
  const rows=form.courses.flatMap((c,index)=>{
    if (!Object.hasOwn(GRADE_POINTS,c.grade)) return [];
    const grade=projectedGrade(c.grade as Scored,mode);
    // Credits have at most three decimals and points one. Resolve equal gains exactly.
    const gain=Math.round(c.credits*(GRADE_POINTS[grade]-GRADE_POINTS[c.grade as Scored])*10000)/10000;
    return [{index,grade,course:c,change:gain/total.credits,overall:overall+gain/total.credits,term:semester+gain/term.credits}];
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
  const stats=calculate(form);
  if(!form.courses.length) return "empty";
  if(missingFromForecast(form).length) return "omitted";
  if(stats.duplicates.length) return "duplicates";
  if(stats.missing.length) return "credits";
  if(stats.remaining) return "pending";
  return null;
}

// Offer a conversion without changing either input behind the student's back.
export function convertedRemaining(form:SavedGpa,plan:GraduationPlan) {
  const other=decimal(plan.otherRemaining??"",999);
  if(other===null || graduationBlock(form)) return null;
  const credits=calculate(form).term!.credits;
  const aligned=Number((other+(plan.after?-credits:credits)).toFixed(3));
  return aligned>=0 && aligned<=999 ? aligned : null;
}

export function graduationForecast(form:SavedGpa,plan:GraduationPlan) {
  const goal=decimal(plan.goal,4);
  const remaining=decimal(plan.remaining,999);
  const stats=calculate(plan.after ? form : {...form,courses:[]});
  const start=stats.total;
  const incomplete=plan.after && graduationBlock(form);
  if (!start || incomplete || remaining===null || goal===null || (!start.credits && !remaining)) return null;
  const forecast=(average:number)=>combinedGpa(start,{gpa:average,credits:remaining}).gpa!;
  const expected=forecast(GRADE_POINTS[plan.expected]);
  const best=forecast(4);
  const need=neededAverage(goal,start,[{id:"future",credits:remaining,grade:""}]);
  return {start,goal,remaining,expected,best,need,feasible:best+1e-9>=goal,meets:expected+1e-9>=goal};
}
