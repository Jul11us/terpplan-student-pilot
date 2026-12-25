import { calculate, combinedGpa, decimal, GRADE_POINTS, neededAverage, type SavedGpa, type Scored } from "./gpa";

// One independent change at a time. Use the original denominator and full
// precision throughout, even when the displayed GPA has been truncated.
export function sensitivity(form:SavedGpa, grade:Scored) {
  const {total,term}=calculate(form);
  if(total?.gpa==null || term?.gpa==null) return [];
  const overall=total.gpa, semester=term.gpa;
  return form.courses.flatMap((c,index)=>{
    if (!Object.hasOwn(GRADE_POINTS,c.grade)) return [];
    const gain=c.credits*(GRADE_POINTS[grade]-GRADE_POINTS[c.grade as Scored]);
    return [{index,course:c,change:gain/total.credits,overall:overall+gain/total.credits,term:semester+gain/term.credits}];
  }).sort((a,b)=>b.change-a.change || a.index-b.index);
}

export type GraduationPlan=NonNullable<SavedGpa["graduation"]>;
export const initialPlan:GraduationPlan={goal:"",remaining:"",after:false,expected:"B+"};

export function graduationForecast(form:SavedGpa,plan:GraduationPlan) {
  const goal=decimal(plan.goal,4);
  const remaining=decimal(plan.remaining,999);
  const stats=calculate(plan.after ? form : {...form,courses:[]});
  const start=stats.total;
  const incomplete=plan.after && (!!stats.remaining || !stats.term?.credits || !!form.missingCourses?.length);
  if (!start || incomplete || remaining===null || goal===null || (!start.credits && !remaining)) return null;
  const forecast=(average:number)=>combinedGpa(start,{gpa:average,credits:remaining}).gpa!;
  const expected=forecast(GRADE_POINTS[plan.expected]);
  const best=forecast(4);
  const need=neededAverage(goal,start,[{id:"future",credits:remaining,grade:""}]);
  return {start,goal,remaining,expected,best,need,feasible:best+1e-9>=goal,meets:expected+1e-9>=goal};
}
