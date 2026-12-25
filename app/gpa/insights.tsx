import {useState} from "react";
import {calculate, decimal, GRADES, showGpa, type SavedGpa, type Scored} from "@/lib/gpa";
import {graduationForecast, initialPlan, sensitivity, type GraduationPlan} from "@/lib/gpa-insights";

type Translate = (cn:string,en:string)=>string;
type Props = {form:SavedGpa; tr:Translate; back:()=>void};
const display=(g?:number|null)=>g==null?"—":showGpa(g);
const credit=(n:number)=>Number(n.toFixed(3));
const diff=(n:number)=>Math.abs(n)<.0005 && n!==0 ? (n>0?"+<0.001":"−<0.001") : (n>0?"+":"")+n.toFixed(3);

function GradePicker({label,grade,choose}:{label:string;grade:Scored;choose:(g:Scored)=>void}) {
  return <label className="impact-picker">{label}
    <select value={grade} onChange={e=>choose(e.target.value as Scored)}>
      {GRADES.map(g=><option key={g}>{g}</option>)}
    </select>
  </label>;
}

export function Impact({form,tr,back}:Props) {
  const [grade,setGrade]=useState<Scored>("A");
  const stats=calculate(form);
  const rows=sensitivity(form,grade);
  const peak=Math.max(...rows.map(r=>Math.abs(r.change)),.000001);
  return <section className="tool-panel gpa-insight">
    <h2>{tr("成绩敏感度分析","Grade sensitivity")}</h2>
    <p>{tr("每次只改一门，其他成绩保持不变。按累计 GPA 增幅排列，不会修改原成绩。","Change one course at a time, holding other grades fixed. Ranked by cumulative GPA gain. Your entries stay unchanged.")}</p>
    <div className="impact-summary">
      <div>{tr("当前学期","Term")}<b>{display(stats.term?.gpa)}</b></div>
      <div>{tr("当前累计","Overall")}<b>{display(stats.total?.gpa)}</b></div>
      <GradePicker label={tr("假设改为","Try grade")} grade={grade} choose={setGrade}/>
    </div>
    <p>{tr("未计入待定学分和免计课程。变化量按原始数值四舍五入。","Pending and excluded courses are omitted. Changes are rounded from full precision.")}</p>
    <div aria-live="polite">
      {rows.map(({index,course,change,term,overall})=><div className="impact-course" key={index}>
        <div><b>{course.id || "#"+(index+1)} · {course.credits} {tr("学分","cr")}</b><strong data-sign={Math.sign(change)}>{diff(change)}</strong></div>
        <div><span>{course.grade} → {grade}</span><span>{tr("学期","Term")} {display(term)} · {tr("累计","Overall")} {display(overall)}</span></div>
        <div className="impact-bar" aria-hidden><i data-sign={Math.sign(change)} style={{width:Math.abs(change)/peak*100+"%"}}/></div>
      </div>)}
      {!rows.length && <p>{tr("请先确认学分和历史 GPA，并为至少一门计分课选择成绩。","Check credits and history, then enter at least one letter grade.")}</p>}
    </div>
    <button className="gpa-undo" onClick={back}>← {tr("编辑课程与成绩","Edit courses and grades")}</button>
  </section>;
}

export function Graduation({form,tr,back,update,history}:Props & {update:(p:GraduationPlan)=>void;history:React.ReactNode}) {
  const plan=form.graduation??initialPlan;
  const change=(p:Partial<GraduationPlan>)=>update({...plan,...p});
  const result=graduationForecast(form,plan);
  const stats=calculate(form);
  const incomplete=!!stats.remaining || !stats.term?.credits || !!form.missingCourses?.length;
  const invalid=!!plan.goal && decimal(plan.goal,4)===null || !!plan.remaining && decimal(plan.remaining,999)===null;
  return <div className="graduation-grid">
    <section className="tool-panel gpa-insight">
      <h2>{tr("毕业 GPA 规划","Graduation GPA planner")}</h2>
      <div className="gpa-toggle">
        {[false,true].map(after=><button aria-pressed={after===plan.after} key={String(after)} onClick={()=>{if (after!==plan.after) change({after,remaining:""});}}>
          {after?tr("从本学期结束算","After this term"):tr("从成绩单算","From transcript")}
        </button>)}
      </div>
      <p>{plan.after?tr("先计入计算器里的本学期成绩。剩余学分只填之后的学期。","Includes this term’s forecast. Enter credits for later terms only."):tr("从本学期前的成绩单开始，剩余学分包含本学期。","Start before this term. Include this term in the remaining credits.")} {tr("只填计入 GPA 的学分，别重复计算。","Count GPA-bearing credits once.")}</p>
      {plan.after && incomplete && <p role="alert">{tr("需要完整的本学期课程、学分和预期成绩。","Complete this term’s courses, credits and grades first.")} <button className="gpa-undo" onClick={back}>{tr("编辑课程","Edit courses")}</button></p>}
      <div className="grid grid-cols-2 gap-3">
        <label>{tr("毕业目标 GPA","Graduation goal")}<input inputMode="decimal" placeholder="3.500" value={plan.goal} aria-invalid={!!plan.goal && decimal(plan.goal,4)===null} onChange={e=>change({goal:e.target.value})}/></label>
        <label>{tr("剩余计分学分","Credits left")}<input inputMode="decimal" placeholder="60" value={plan.remaining} aria-invalid={!!plan.remaining && decimal(plan.remaining,999)===null} onChange={e=>change({remaining:e.target.value})}/></label>
      </div>
      {invalid && <p role="alert">{tr("目标应为 0–4，学分为 0–999，最多三位小数。","Goal 0–4 and credits 0–999, up to three decimals.")}</p>}
      <div aria-live="polite" className="graduation-report">
        {result ? <>
          <span>{tr("起点","Starting GPA")} {display(result.start.gpa)} · {credit(result.start.credits)} {tr("学分","credits")}</span>
          <b>{!result.remaining ? (result.meets?tr("已达标","Goal met"):tr("未达标","Below goal")) :
            !result.feasible ? tr("全 A 也未达标","Beyond straight As") : result.need.state==="needed" ?
            tr("至少平均 ","Minimum average ")+(Math.ceil(result.need.average*1000-1e-6)/1000).toFixed(3) : tr("目标已稳住","Goal secured")}</b>
          {result.need.state==="needed" && <span>{tr("若每门同一等级，至少需要 ","For identical grades, aim for at least ")}{result.need.grade}</span>}
          <span>{result.remaining ? tr("全 A 可达 ","Best possible "):tr("最终 GPA ","Final GPA ")}{display(result.best)}</span>
          {!!result.remaining && <><GradePicker label={tr("剩下的课都拿","All future grades")} grade={plan.expected} choose={expected=>change({expected})}/>
            <strong>{tr("预计毕业 ","Projected GPA ")}{display(result.expected)} · {result.meets?tr("达标","On target"):tr("未达标","Below goal")}</strong></>}
        </> : <span>{stats.badCurrent || stats.badCredits || stats.badPoints ? tr("请先修正历史成绩。","Correct your history first.") : tr("填写目标和剩余学分，并核对下方历史成绩。至少需要一个计分学分记录。","Enter a goal and remaining credits, then check your history. GPA-bearing credits are required.")}</span>}
      </div>
      <p>{tr("仅估算 GPA，不判断毕业资格或重修替换。","Estimates GPA only. Degree eligibility and repeat replacement are outside this estimate.")}</p>
    </section>
    {history}
  </div>;
}

export function ForecastComparison({items,tr}:{items:SavedGpa[];tr:Translate}) {
  const [selected,setSelected]=useState<SavedGpa|null>(null);
  if(items.length<2) return null;
  const base=selected && items.includes(selected)?selected:items[0];
  const total=calculate(base).total?.gpa;
  return <div className="forecast-matrix">
    <p>{tr("点名称选基准，比较累计 GPA 变化。","Tap a name to compare cumulative GPA against it.")}</p>
    <div><span>{tr("预测","Scenario")}</span><span>{tr("学期","Term")}</span><span>{tr("累计","Overall")}</span><span>{tr("变化","Delta")}</span></div>
    {items.map((item,i)=>{
      const s=calculate(item);
      return <button key={i} aria-pressed={base===item} onClick={()=>setSelected(item)}>
        <span>{item.name}{!!(s.remaining || item.missingCourses?.length) && tr(" (暂计)"," (partial)")}</span>
        <span>{display(s.term?.gpa)}</span><span>{display(s.total?.gpa)}</span>
        <span>{item===base ? tr("基准","Base") : total==null || s.total?.gpa==null ? "—" : diff(s.total.gpa-total)}</span>
      </button>;
    })}
  </div>;
}
