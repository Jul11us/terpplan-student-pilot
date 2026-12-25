import {useState} from "react";
import {forecastGpa, GRADE_POINTS, isBlankRow, missingFromForecast, decimal, GRADES, showGpa, type SavedGpa, type Scored} from "@/lib/gpa";
import {convertedRemaining, graduationBlock, switchGraduationStart, type ImpactMode, graduationForecast, initialPlan, plannedRepeats, sensitivity, type GraduationPlan} from "@/lib/gpa-insights";
import {PlannedRepeats, WorseNote} from "./repeat";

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

export function Impact({form,tr,back,update,tryGrade}:Props & {update:(grade:ImpactMode)=>void;tryGrade:(index:number,grade:Scored)=>void}) {
  const grade=form.impact??"A";
  const stats=forecastGpa(form);
  const rows=sensitivity(form,grade);
  const peak=Math.max(...rows.map(r=>Math.abs(r.change)),.000001);
  const partial=!!stats.remaining || !!missingFromForecast(form).length;
  const target=partial ? null : decimal(form.target,4);
  const largest=[...rows].sort((a,b)=>Math.abs(b.change)-Math.abs(a.change))[0];
  const courseName=(index:number)=>form.courses[index].id || "#"+(index+1);
  const leaders=rows.filter(r=>Math.abs(r.change)===Math.abs(largest.change));
  const lossFirst=grade==="down" || rows.every(r=>r.change<=0);
  return <section className="tool-panel gpa-insight">
    <h2>{tr("成绩敏感度分析","Grade sensitivity")}</h2>
    <p>{tr("每次只改一门，其他成绩不变。","Change one grade at a time. ")}{rows.length>0 && (lossFirst?tr("按累计 GPA 降幅排列。","Largest cumulative drop first."):tr("按累计 GPA 增幅排列。","Largest cumulative gain first."))}{tr("试算不会改写原成绩。"," Your entries stay unchanged.")}</p>
    <div className="gpa-toggle impact-modes">
      <button aria-pressed={grade==="up"} onClick={()=>update("up")}>{tr("各升一档","One step up")}</button>
      <button aria-pressed={grade==="down"} onClick={()=>update("down")}>{tr("各降一档","One step down")}</button>
    </div>
    <div className="impact-summary">
      <div>{partial?tr("已填课程","Graded"):tr("当前学期","Term")}<b>{display(stats.term?.gpa)}</b></div>
      <div>{partial?tr("暂计累计","Partial"):tr("当前累计","Overall")}<b>{display(stats.total?.gpa)}</b></div>
      <label className="impact-picker">{tr("假设改为","Try grade")}
        <select value={grade} onChange={e=>update(e.target.value as ImpactMode)}>
          <option value="up">{tr("升一档","Step up")}</option>
          <option value="down">{tr("降一档","Step down")}</option>
          {GRADES.map(g=><option key={g}>{g}</option>)}
        </select>
      </label>
    </div>
    {partial && !!stats.remaining && <div className="gpa-caution">{tr("暂计结果，未计入待定课程","Partial results omit pending grades")} · {credit(stats.remaining)} {tr("学分","credits")}</div>}
    {rows.some(({course,grade:next})=>course.repeat?.early && course.repeat.grade && GRADE_POINTS[next]<GRADE_POINTS[course.repeat.grade]) && <WorseNote tr={tr}/>}
    {rows.length>0 && <div className="impact-takeaway" role="status">
      {largest.change!==0 ? <><b>{leaders.length>1?tr("影响并列最大","Tied for largest effect"):tr("影响最大","Largest effect")} · {leaders.map(r=>courseName(r.index)).join(", ")}</b>
        {leaders.length===1 && <span>{largest.course.grade} → {largest.grade} · {tr("累计","Overall")} {display(stats.total?.gpa)} → {display(largest.overall)}</span>}</>
        : tr("当前假设不会改变 GPA。","This assumption leaves your GPA unchanged.")}
      {target!==null && <span>{tr("累计目标 ","Overall target ")}{showGpa(target)} · {tr("单科门槛假定其他成绩不变","Minimums hold other grades fixed")}</span>}
    </div>}
    <div aria-live="polite">
      {rows.map(({index,course,minimum,grade:next,change,term,overall})=><div className="impact-course" key={index}>
        <div><b>{course.id || "#"+(index+1)} · {course.credits} {tr("学分","cr")}{course.repeat && (course.repeat.early ? tr(" · 替换 "," · Replaces ")+course.repeat.grade : tr(" · 两次计分"," · Both count"))}</b><strong data-sign={Math.sign(change)}>{diff(change)}</strong></div>
        <div><span>{course.grade} → {next}</span><span>{tr("学期","Term")} {display(term)} · {tr("累计","Overall")} {display(overall)}</span></div>
        {target!==null && <small>{overall+1e-9>=target?tr("达标","On target"):tr("低于目标","Below target")} · {minimum==="impossible" ? tr("单改此课不够","This course alone cannot close the gap") :
          minimum==="F" ? tr("此课为 F 也达标","Target holds even with F") : tr("此课至少 ","Need at least ")+minimum}</small>}
        <div className="impact-bar" aria-hidden><i data-sign={Math.sign(change)} style={{width:Math.abs(change)/peak*100+"%"}}/></div>
        {change!==0 && <button className="impact-copy" onClick={()=>tryGrade(index,next)} aria-label={courseName(index)+tr(" 另存试算 "," try in a copy ")+next}>
          {tr("另存试算 ","Try in a copy ")}{course.grade} → {next}
        </button>}
      </div>)}
      {!stats.badRepeat && !rows.length && !stats.duplicates.length && <p>{stats.excluded && stats.excluded===form.courses.filter(c=>!isBlankRow(c)).length ? tr("这学期的课程均不计 GPA，不会改变累计成绩。","All courses are excluded. Your cumulative GPA stays the same.") : stats.missing.length ? tr("请补全学分","Missing credits")+" · "+stats.missing.map(courseName).join(", ") : tr("请核对历史 GPA 和学分，并为至少一门计分课选择成绩。","Check credits and history, then enter at least one letter grade.")}</p>}
    </div>
    <p>{tr("不含免计课。变化量按原始数值四舍五入。升降档按不同绩点计算，A+ 与 A 同档，F 与 XF 同档。","Excludes non-GPA courses. Changes use full precision before rounding. Steps use distinct point values, so A+ and A tie, as do F and XF.")}</p>
    <button className="gpa-undo" onClick={back}>← {tr("编辑课程与成绩","Edit courses and grades")}</button>
  </section>;
}

export function Graduation({form,tr,back,update,history}:Props & {update:(p:GraduationPlan)=>void;history:React.ReactNode}) {
  const plan=form.graduation??initialPlan;
  const change=(p:Partial<GraduationPlan>)=>update({...plan,...p});
  const repeats=plannedRepeats(form,plan);
  const result=repeats.unfinished ? null : graduationForecast(form,plan);
  const stats=forecastGpa(form);
  const block=plan.after ? graduationBlock(form) : null;
  const aligned=convertedRemaining(form,plan);
  const reason=block && {
    empty:tr("请先添加本学期课程，或直接从成绩单开始。","Add this term’s courses or start from your transcript."),
    omitted:tr("本学期还缺课程，请先补齐。","Add the missing courses for this term."),
    duplicates:tr("请先核对重复课号。","Review duplicate courses first."),
    credits:tr("请补全课程学分。","Complete the missing credits."),
    repeat:tr("请先核对本学期重修课。","Check this term’s repeats first."),
    pending:tr("还有待定成绩，请先填写或试算。","Fill or estimate pending grades first.")
  }[block];
  const invalid=!!plan.goal && decimal(plan.goal,4)===null || !!plan.remaining && decimal(plan.remaining,999)===null;
  return <div className="graduation-grid">
    <section className="tool-panel gpa-insight">
      <h2>{tr("毕业 GPA 规划","Graduation GPA planner")}</h2>
      <div className="gpa-toggle">
        {[false,true].map(after=><button aria-pressed={after===plan.after} key={String(after)} onClick={()=>{if(after!==plan.after) update(switchGraduationStart(plan,after));}}>
          {after?tr("从本学期结束算","After this term"):tr("从成绩单算","From transcript")}
        </button>)}
      </div>
      <p>{plan.after?tr("起点含本学期预期成绩。剩余学分只填之后的学期。","Starting GPA includes this term’s grades. Count only later terms."):tr("起点是本学期前的成绩单。剩余学分含本学期，统一按下方预估成绩算。","Start before this term. Include this term in credits left, using the same estimated grade for all future credits.")} {repeats.rows.length || plan.repeats?.length ? tr("下方单列的重修学分会自动加上，请勿重复填写。","Leave out repeats listed below. Their credits are added automatically.") : tr("只填计入 GPA 的学分。","Count GPA-bearing credits only.")}</p>
      {!plan.after && stats.repeatRows.length>0 && <p className="gpa-caution">{tr("此起点不套用学期试算中的重修设置。要计入本学期的替换，请选“从本学期结束算”。","This starting point ignores repeats marked in the calculator. Choose After this term to include those replacements.")}</p>}

      {plan.after && !block && <p>{tr("本学期计入 ","This term adds ")}{credit(stats.term?.credits??0)} {tr("学分","credits")}{stats.replacedCredits>0 && tr("，替换旧成绩 ",", replacing ")+credit(stats.replacedCredits)+tr(" 学分"," earlier credits")}{stats.excluded>0 && tr("，已排除 "+stats.excluded+" 门。"," · "+stats.excluded+" excluded.")}</p>}
      <div className="grid grid-cols-2 gap-3">
        <label>{tr("毕业目标 GPA","Graduation goal")}<input inputMode="decimal" placeholder="3.500" value={plan.goal} aria-invalid={!!plan.goal && decimal(plan.goal,4)===null} onChange={e=>change({goal:e.target.value})}/></label>
        <label>{plan.repeats?.length ? tr("其余计分学分","Other credits left") : tr("剩余计分学分","Credits left")}<input inputMode="decimal" placeholder="60" value={plan.remaining} aria-invalid={!!plan.remaining && decimal(plan.remaining,999)===null} onChange={e=>change({remaining:e.target.value})}/></label>
      </div>
      {aligned!==null && decimal(plan.remaining,999)!==aligned && decimal(plan.remaining,999)!==null && <p>{tr("两个起点对应的毕业总学分不同。若是同一份毕业计划，可按下方换算。","The two starting points give different total credits. Use the conversion to match them.")}</p>}
      {aligned!==null && decimal(plan.remaining,999)!==aligned && <button className="gpa-convert" onClick={()=>change({remaining:String(aligned)})}>
        {tr("按另一起点换算","Match other starting point")} · {plan.otherRemaining} {plan.after?"−":"+"} {credit(stats.term?.credits??0)} = <b>{aligned} {tr("学分","cr")}</b>
      </button>}
      {invalid && <p role="alert">{tr("目标应为 0–4，学分为 0–999，最多三位小数。","Goal 0–4 and credits 0–999, up to three decimals.")}</p>}
      <PlannedRepeats rows={plan.repeats??[]} credits={repeats.allCredits} issue={repeats.issue} expected={plan.expected} tr={tr} change={rows=>change({repeats:rows})}/>
      {!reason && <div aria-live="polite" className="graduation-report">
        {result ? <>
          <span>{tr("起点","Starting GPA")} {display(result.start.gpa)} · {credit(result.start.credits)} {tr("学分","credits")}</span>
          {repeats.credits>0 && <span>{tr("重修另加 ","Repeats add ")}{credit(repeats.credits)} {tr("学分","credits")}{result.dropped>1e-9 && tr("，不再算旧成绩 ",", earlier grades drop ")+credit(result.dropped)+tr(" 学分"," credits")}</span>}
          {repeats.credits>0 && <span>{tr("还需计分 ","Still to take ")}{plan.remaining} + {credit(repeats.credits)} = {credit(result.remaining)} {tr("学分","credits")}</span>}
          <span>{tr("毕业共计 ","Total at graduation ")}{credit(result.total)} {tr("计分学分","GPA credits")}</span>
          <b>{!result.remaining ? (result.meets?tr("已达标","Goal met"):tr("未达标","Below goal")) :
            !result.feasible ? tr("按当前预估，余下全 A 仍不足","Future As alone fall short") : result.need.state==="needed" ?
            tr("至少平均 ","Minimum average ")+(Math.ceil(result.need.average*1000-1e-6)/1000).toFixed(3) : tr("目标已稳住","Goal secured")}</b>
          {result.need.state==="needed" && <span>{tr("若每门同一等级，至少需要 ","For identical grades, aim for at least ")}{result.need.grade}</span>}
          <span>{result.remaining ? tr("全 A 可达 ","Best possible "):tr("最终 GPA ","Final GPA ")}{display(result.best)}</span>
          {result.requiredTerm!==null && <span>{result.requiredTerm>4+1e-9
            ? tr("本学期和之后的课全拿 A 也达不到目标。","Even straight As this term and later fall short.")
            : (result.remaining?tr("若之后全 A，本学期至少需 ","With future As, this term needs "):tr("本学期至少需 ","This term needs "))+(Math.ceil(result.requiredTerm*1000-1e-6)/1000).toFixed(3)}</span>}
          {!!result.remaining && <><GradePicker label={tr("剩下的课都拿","All future grades")} grade={plan.expected} choose={expected=>change({expected})}/>
            <strong>{tr("预计毕业 ","Projected GPA ")}{display(result.expected)} · {result.meets?tr("达标","On target"):tr("未达标","Below goal")}</strong>
            {result.withoutRepeats!==null && <span>{tr("不重修的话 ","Without the repeats ")}{display(result.withoutRepeats)} · {tr("重修影响 ","Change ")}{diff(result.expected-result.withoutRepeats)}</span>}
            {!result.meets && <span>{tr("距目标还差 ","Short by ")}{(Math.ceil((result.goal-result.expected)*1000-1e-6)/1000).toFixed(3)}</span>}</>}
        </> : <span>{(stats.badCurrent || stats.badCredits || stats.badPoints ? tr("请先修正历史成绩。","Correct your history first.") :
          invalid ? tr("输入无效，已暂停预测。","Correct your inputs to resume.") :
          repeats.issue ? tr("请先修正上面的重修课。","Correct the repeats above first.") :
          repeats.unfinished ? tr("请补全重修学分和上次成绩，或移除未填完的课程。","Finish credits and earlier grades or remove unfinished repeats.") :
          !plan.goal || !plan.remaining ? tr("填写目标和剩余学分。新生可留空下方成绩单。","Enter goal and remaining credits. New students can leave history blank.") :
          repeats.rows.some(r=>r.early) ? tr("上次的成绩和学分与起点的 GPA 对不上，请核对。","The earlier grades and credits do not fit your starting GPA. Check them.") :
          tr("没有计入 GPA 的学分，无法计算。","At least one GPA-bearing course is needed."))}</span>}
      </div>}
      {result && result.remaining>0 && <div className="graduation-paths">
        <p>{tr("余下课程同一等级时的毕业 GPA","Graduation GPA for uniform future grades")}</p>
        <div>{result.scenarios.map(({grade,gpa})=><button key={grade} aria-pressed={grade===plan.expected} onClick={()=>change({expected:grade})}>
          <b>{grade}</b><span>{display(gpa)}</span>
          <small>{gpa+1e-9>=result.goal?tr("达标","Met"):tr("未达","Short")}</small>
        </button>)}</div>
      </div>}
      {reason && block!=="duplicates" && block!=="repeat" && <p role="alert">{reason} <button className="gpa-undo" onClick={back}>{tr("编辑课程","Edit courses")}</button></p>}
      {plan.after && !reason && <button className="gpa-undo" onClick={back}>{tr("修改本学期预期成绩","Edit this term’s grades")}</button>}
      <p>{tr("仅估算 GPA，不判断毕业资格。", "GPA estimate only. This does not determine degree eligibility.")}</p>
    </section>
    {history}
  </div>;
}

export function ForecastComparison({items,tr}:{items:SavedGpa[];tr:Translate}) {
  const [selected,setSelected]=useState<SavedGpa|null>(null);
  if(items.length<2) return null;
  const base=selected && items.includes(selected)?selected:items[0];
  const total=forecastGpa(base).total?.gpa;
  return <div className="forecast-matrix">
    <p>{tr("点名称选基准。变化量用未截断值计算，可能与显示值相减略有不同。","Tap a name to set the baseline. Deltas use full precision before rounding.")}</p>
    <div><span>{tr("预测","Scenario")}</span><span>{tr("学期","Term")}</span><span>{tr("累计","Overall")}</span><span>{tr("变化","Delta")}</span></div>
    {items.map((item,i)=>{
      const s=forecastGpa(item);
      return <button key={i} aria-pressed={base===item} onClick={()=>setSelected(item)}>
        <span>{item.name}{!!(s.remaining || missingFromForecast(item).length) && tr(" (暂计)"," (partial)")}</span>
        <span>{display(s.term?.gpa)}</span><span>{display(s.total?.gpa)}</span>
        <span>{item===base ? tr("基准","Base") : total==null || s.total?.gpa==null ? "—" : diff(s.total.gpa-total)}</span>
      </button>;
    })}
  </div>;
}
