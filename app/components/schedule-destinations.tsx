"use client";

import {useRouter} from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { ScheduleOption } from "@/lib/planner";
import { readMyWeeks, weekFromSections, weekDiff, weekCredits, writeMyWeek, readWeekDrafts, writeWeekDraft, undoWeekSave, type MyWeek, type MyWeeks } from "@/lib/my-week";
import { readRegistrationDay, registrationCourses, registrationDayIsSaved, registrationDifference, saveRegistrationSchedule, subscribeRegistrationDay, type RegistrationDay } from "@/lib/registration-day";
import { formatTermName } from "@/lib/seat-trends";
import { countUse } from "@/lib/usage";

type Target = {kind:"week"|"registration"; version:string};
type Props = {
  plannedCredits?:string; zh:boolean; term:string; termName:string; slot:"A"|"B"; title:string; risks:string[];
  option:ScheduleOption; others:ScheduleOption[]; missing:string[];
  filters:RegistrationDay["filters"];
};
export default function ScheduleDestinations({plannedCredits,zh,term,termName,slot,title,risks,option,others,missing,filters}:Props) {
  const reveal=useCallback((node:HTMLDivElement|null)=>{node?.scrollIntoView({block:"center"});},[]);
  const router=useRouter();
  const tr = (cn:string,en:string)=>zh?cn:en;
  const [previous,setPrevious]=useState<MyWeek|null>(null);
  const [day,setDay]=useState<RegistrationDay|null>(null);
  const [confirm,setConfirm]=useState<Target|null>(null);
  const [error,setError]=useState(false);
  const [undo,setUndo]=useState<{week:MyWeek; before:MyWeeks}|null>(null);
  const [draft,setDraft]=useState<MyWeek|null>(null);
  useEffect(()=>{
    const refresh = ()=>{
      setPrevious(readMyWeeks()[term] ?? null);
      setDraft(readWeekDrafts()[term] ?? null);
      setDay(readRegistrationDay());
    };
    refresh();
    const unsubscribe=subscribeRegistrationDay(refresh);
    window.addEventListener("focus",refresh);
    window.addEventListener("storage",refresh);
    window.addEventListener("pageshow",refresh);
    return ()=>{
      unsubscribe();
      window.removeEventListener("focus",refresh);
      window.removeEventListener("storage",refresh);
      window.removeEventListener("pageshow",refresh);
    };
  },[term]);
  const ids = option.selectedSections.map(s=>s.section_id);
  const rows = registrationCourses(option.selectedSections,others.map(o=>o.selectedSections));
  const changed = previous ? weekDiff(previous,ids) : [];
  const differences = registrationDifference(day,{term,courses:rows});
  const cleared = differences.filter(item=>item.checked).length;
  const isSame = previous && !changed.length && (previous.missing??[]).join()===missing.join();
  const draftSaved = draft && !weekDiff(draft,ids).length && (draft.missing??[]).join()===missing.join();
  const week = ():MyWeek=>({...weekFromSections(option.selectedSections,term,termName),planSlot:slot,missing});
  const action = (kind:Target["kind"])=>{
    const before=readMyWeeks(), prior=before[term] ?? null, latest=readRegistrationDay();
    setError(false);
    setPrevious(prior); setDay(latest);
    const version=JSON.stringify([ids,missing,kind==="week"?prior:latest]);
    const review = missing.length || (kind==="week" ? prior && (weekDiff(prior,ids).length || prior.missing?.length) :
      registrationDifference(latest,{term,courses:rows}).length || latest?.missing.length);
    if(review && (confirm?.kind!==kind || confirm.version!==version)) {
      setConfirm({kind,version});
      return;
    }
    setConfirm(null);
    if(kind==="registration") {
      saveRegistrationSchedule({term,termName,planSlot:slot,filters,savedAt:new Date().toISOString(),courses:rows,missing});
      if (!registrationDayIsSaved()) { setError(true); return; }
      router.push("/register");
    } else {
      const next=week();
      if (!writeMyWeek(next)) {setError(true);return;}
      setUndo({week:next,before}); setPrevious(next); countUse("week");
    }
  };
  const saveDraft=()=>{
    const next=week();
    if (!writeWeekDraft(next)) {setError(true);return;}
    setDraft(next);setError(false);setConfirm(null);
  };
  const lang=zh?"zh":"en";
  return <div className="schedule-destinations">
    <p className="destination-heading">{tr("计划 ","Plan ")}{slot} · {title} · {ids.length}/{ids.length+missing.length} {tr("门已排","placed")} · {option.totalCredits} {tr("学分","credits")}</p>
    {!!missing.length && <p role="alert" className="risk-strip">{tr("部分课表，未排入 ","Partial schedule. Missing ")}{missing.join(", ")} · {plannedCredits} {tr("建议先另存草稿。","Save a separate draft first.")}</p>}
    {!!risks.length && <div className="risk-strip">{risks.map(n=><span key={n}>{n}</span>)}</div>}
    <div className="destination-row">
      {previous ? <a href={"/week?term="+term}>{tr("我的一周","My week")} · {weekCredits(previous).courses.length} {tr("门","courses")} ↗</a> : <span>{tr("我的一周尚未保存","No saved week")}</span>}
      {isSame && <strong>✓ {tr("班次相同","Same sections")}</strong>}
      {!!changed.length && <p>{tr("班次差异 ","Different sections ")}· {changed.join(", ")}</p>}
      <div>
        {!!missing.length && <button onClick={saveDraft}>{tr("另存草稿","Save draft")}</button>}
        <button onClick={()=>action("week")}>{isSame ? tr("更新本周信息","Refresh saved week") : previous ? tr("更新我的一周","Update my week") : tr("设为我的一周","Use as my week")}</button>
        {draftSaved && <a href={"/week?term="+term+"&draft=1"}>{tr("打开草稿","Open draft")} →</a>}
        {undo && <button onClick={()=>{
          const ok=undoWeekSave(undo.week,undo.before);
          setPrevious(readMyWeeks()[term]??null);setUndo(null);setError(!ok);
        }}>{tr("撤销保存","Undo save")}</button>}
      </div>
    </div>
    <div className="destination-row">
      {day ? <a href="/register">{tr("打开原清单","Open list")} · {formatTermName(day.term,lang)} · {day.done.length}/{day.courses.length} {tr("已注册","registered")} →</a> : <span>{tr("选课清单尚未创建","No registration list yet")}</span>}
      <div><button id="save-registration" onClick={()=>action("registration")}>{day ? tr("用此课表更新清单","Update list from schedule") : tr("生成选课清单","Create registration list")}</button></div>
    </div>
    {confirm && <div ref={reveal} role="alert" className="destination-confirm">
      <b>{confirm.kind==="week" ? tr("确认保存到我的一周？","Save to My week?") : tr("确认使用这份选课清单？","Use this registration list?")}</b>
      {confirm.kind==="week" && previous && <p>{weekCredits(previous).courses.length} {tr("门","courses")} · {weekCredits(previous).total} {tr("学分","credits")} → {ids.length} {tr("门","courses")} · {option.totalCredits} {tr("学分","credits")}</p>}
      {confirm.kind==="registration" && <>
        {differences.map(d=><p key={d.code}>{d.code} · {d.from||"—"} → {d.to||"—"} {d.checked && tr("取消勾选","mark removed")}</p>)}
        <p>{tr("将清除 ","Remove ")}{cleared}{tr(" 项已注册标记，未换班的课保留勾选。"," registered marks. Unchanged sections keep their marks.")}</p>
      </>}
      {!!missing.length && <p>{tr("不包含 ","Excludes ")}{missing.join(", ")}</p>}
      <div><button onClick={()=>setConfirm(null)}>{tr("取消","Cancel")}</button><button onClick={()=>action(confirm.kind)}>{tr("确认保存","Confirm save")}</button></div>
    </div>}
    {error && <p role="alert">{tr("记录已变化或浏览器未能保存，请核对后重试。","The record changed or storage is unavailable. Review and retry.")}</p>}
  </div>;
}
