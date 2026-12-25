"use client";

import { useEffect, useRef, useState } from "react";
import { REGISTRATION_TERM } from "@/lib/terms";
import { Impact, Graduation, ForecastComparison } from "./insights";
import { RepeatFields } from "./repeat";
import { encodeGpa, GPA_KEY, isBlankRow, withoutBlanks, duplicateRows, missingFromForecast, catalogCredit, mixedDraft, resetTrials, changeCourseId, draftId, fillTarget, projectGrades, reconcileCredits, sourceDraft, type CreditInfo } from "@/lib/gpa";
import "./calculator.css";
import { SiteHeader } from "@/app/components/site-header";
import { ToolHeading } from "@/app/components/tool-heading";
import { useDocumentLanguage } from "@/lib/document-language";
import { forecastGpa, repeatInputIssue, courseKey, creditInput, EXCLUDED, GRADES, importCourses, MAX_GPA_COURSES, readGpa, showGpa, saveGpaIfCurrent, recoverGpa, type Grade, type GpaCourse, type SavedGpa } from "@/lib/gpa";
import { isDemo, leaveDemo, storageKey } from "@/lib/demo";
import { pickWeekTerm, readMyWeeks, readWeekDrafts, weekCredits } from "@/lib/my-week";
import { readLanguage, readSavedState, writeSavedState } from "@/lib/saved-state";
import { formatTermName } from "@/lib/seat-trends";
import { countUse } from "@/lib/usage";

type Language = "en" | "zh";

const copy = {
  en: {
    label: "Grades", title: "GPA calculator", action: "Open planner",
    lead: "Check grade changes and graduation goals. Grades stay here. Lookups use only course codes and terms.",
    before: "Your GPA so far", current: "Cumulative GPA", credits: "Credits it covers", creditsHint: "Both are on your unofficial transcript in Testudo. Leave out transfer, AP and pass/fail credits. New student? Leave these empty.",
    courses: "Courses this semester", course: "Course", creditsShort: "Credits", grade: "Expected grade", undecided: "Not sure yet", add: "Add a course", remove: "Remove {id}", unnamed: "course {n}",
    past: "past average {g}",
    results: "Result", term: "This semester", total: "Cumulative after it", counted: "{n} credits with a grade", none: "Pick a grade to see it.",
    target: "Target cumulative GPA", needReached: "You reach it whatever the remaining grades are.",
    needImpossible: "Out of reach this semester: straight As in the rest end at {best}.",
    badGpa: "Enter a GPA from 0 to 4.",
    rules: "UMD's values: A+ and A 4.0, A- 3.7, B+ 3.3, B 3.0, B- 2.7, C+ 2.3, C 2.0, C- 1.7, D+ 1.3, D 1.0, D- 0.7, F and XF 0. I, NGR, P, S, W and transfer credits do not count. For a repeated course, tick \"I am repeating this course\" under it.", catalog: "Catalog rules",
  },
  zh: {
    label: "成绩", title: "GPA 计算器", action: "打开排课",
    lead: "试算单科影响和毕业目标。成绩仅保存在本浏览器，查学分和往年平均只用课号和学期。",
    before: "目前的 GPA", current: "累计 GPA", credits: "对应学分", creditsHint: "这两项都在 Testudo 的非官方成绩单上。转学分、AP 和 P/F 课的学分不要算进去。新生可以留空。",
    courses: "这学期的课", course: "课程", creditsShort: "学分", grade: "预期成绩", undecided: "还不确定", add: "加一门课", remove: "移除 {id}", unnamed: "第 {n} 门课",
    past: "往年平均 {g}",
    results: "结果", term: "这学期", total: "这学期后的累计", counted: "{n} 学分已填成绩", none: "选好成绩后显示。",
    target: "目标累计 GPA", needReached: "剩下的课无论拿什么成绩都能达到。",
    needImpossible: "这学期达不到：剩下的课全拿 A，累计也只到 {best}。",
    badGpa: "请填 0 到 4 之间的 GPA。",
    rules: "UMD 的算法：A+ 和 A 是 4.0，A- 3.7，B+ 3.3，B 3.0，B- 2.7，C+ 2.3，C 2.0，C- 1.7，D+ 1.3，D 1.0，D- 0.7，F 和 XF 0。I、NGR、P、S、W 和转学分不计入。重修的课请在课程下勾选“这门是重修”。", catalog: "官方规则",
  },
} as const;

const CATALOG = "https://academiccatalog.umd.edu/undergraduate/registration-academic-requirements-regulations/academic-records-regulations/";
const EMPTY: SavedGpa = { current: "", credits: "", target: "", courses: [] };
const field = "mt-1 block min-w-0 w-full rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-base sm:text-sm text-[#1f1f1f]";

const btn = "rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm font-semibold text-[#404040] hover:bg-[#f5f5f5] disabled:opacity-50 min-h-11";
const note = "text-sm leading-5 text-[#595959]";
const error = "mt-1 text-xs leading-5 text-[#a50f22]";
type Source = { kind: "week" | "draft" | "A" | "B"; term: string; missingCourses?:string[]; courses: GpaCourse[] };
const display = (gpa?: number | null) => gpa == null ? "—" : showGpa(gpa);
const count = (value: number) => Number(value.toFixed(3));
const ceiling = (n: number) => (Math.ceil(n * 1000 - 1e-6) / 1000).toFixed(3);
const sourceId = (s:Source) => s.term + ":" + s.kind;
const isCode = (key:string) => /^[A-Z]{4}\d{3}[A-Z0-9]{0,2}$/.test(key);
const jumpTo = (id:string) => requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:"start"}));
const views=["semester","impact","graduation"];
const viewIndex=()=>Math.max(0,views.indexOf(new URL(window.location.href).searchParams.get("view")??""));
function hasForecast(f:SavedGpa) {
  return !!(f.courses.some(c=>!isBlankRow(c)) || f.current || f.credits || f.points || f.target || f.graduation);
}
function protectDraft(drafts:Record<string,SavedGpa>,current:SavedGpa,next:SavedGpa){
  const previous=draftId(current)===draftId(next) ? current : drafts[draftId(next)];
  const copy={...drafts};
  if (hasForecast(current) && draftId(next)!==draftId(current)) copy[draftId(current)]=current;
  const changedHistory=previous && (previous.current!==next.current || previous.credits!==next.credits ||
    previous.points!==next.points || previous.target!==next.target || JSON.stringify(previous.graduation)!==JSON.stringify(next.graduation));
  if(previous && previous!==next && hasForecast(previous) && (changedHistory || previous.courses.some((c,i)=>{
    const n=next.courses[i];
    return !isBlankRow(c) && (!n || courseKey(c.id)!==courseKey(n.id) || c.grade!==n.grade || c.credits!==n.credits ||
      c.repeat?.early!==n.repeat?.early || c.repeat?.grade!==n.repeat?.grade || c.repeat?.creditText!==n.repeat?.creditText);
  }))){
    const backup=mixedDraft(previous);
    copy[draftId(backup)]=backup;
  }
  delete copy[draftId(next)];
  return copy;
}
export default function GpaPage() {
  const [language, setLanguage] = useState<Language>("en");
  useDocumentLanguage(language);
  const [form, setForm] = useState<SavedGpa>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [sources, setSources] = useState<Source[]>([]);
  const [selected, setSelected] = useState(0);
  const [preview, setPreview] = useState(false);
  const [undo, setUndo] = useState<SavedGpa | null>(null);
  const [snapshots, setSnapshots] = useState<SavedGpa[]>([]);
  const [persisted, setPersisted] = useState(true);
  const revision=useRef<string|null|undefined>(undefined);
  const encoded=useRef("");
  const [conflict,setConflict]=useState(false);
  const [recoverFailed,setRecoverFailed]=useState(false);
  const [demo, setDemo] = useState(false);
  const creditCache = useRef<Record<string,CreditInfo | null>>({});
  const [catalog, setCatalog] = useState<Record<string, CreditInfo | null>>({});
  const [drafts, setDrafts] = useState<Record<string,SavedGpa>>({});
  const [deleted, setDeleted] = useState<{item:SavedGpa; index:number} | null>(null);
  const [scenarioName, setScenarioName] = useState("");
  const [mode,setMode]=useState(0);
  const [compact,setCompact]=useState(true);
  const [confirmDelete,setConfirmDelete]=useState("");
  const [retry,setRetry] = useState(0);
  const [missingSource,setMissingSource] = useState(false);
  const [showEditor,setShowEditor] = useState(false);
  const [baseline,setBaseline] = useState(3);
  const [averages, setAverages] = useState<Record<string, number | null>>({});
  const t = copy[language];
  const zh = language === "zh";
  const tr = (cn: string, en: string) => zh ? cn : en;

  useEffect(() => {
    const state = readSavedState();
    const weeks = readMyWeeks();
    const weekDrafts=readWeekDrafts();
    const terms = new Set([pickWeekTerm(weeks), state.term, ...Object.keys(weeks), ...Object.keys(weekDrafts), ...Object.keys(state.plans), ...Object.keys(state.otherPlans ?? {})]);
    const choices: Source[] = [];
    for (const term of terms) {
      if (!term) continue;
      for(const kind of ["week","draft"] as const) {
        const week=(kind==="week"?weeks:weekDrafts)[term];
        if(week) choices.push({kind,term,missingCourses:week.missing,courses:weekCredits(week).courses.map(c=>({
          id:c.courseId,credits:c.credits??0,creditSource:c.credits?"week":undefined,grade:""
        }))});
      }
      for (const active of [true, false]) {
        const plan = (active ? state.plans : state.otherPlans)?.[term];
        if (plan?.length) choices.push({ kind: !!state.showingB?.[term] === active ? "B" : "A", term, courses: plan.map((c) => ({ id: c.courseId, credits: 0, grade: "" })) });
      }
    }
    const saved = readGpa();
    revision.current=saved?.revision;
    encoded.current=saved?.form ? encodeGpa({...saved,form:saved.form}) : "";
    /* eslint-disable react-hooks/set-state-in-effect */
    setLanguage(readLanguage(state));
    const available = choices.filter((s)=>s.courses.length);
    setSources(available);
    const url = new URL(window.location.href);
    const request = url.searchParams.get("source");
    setMode(viewIndex());
    const active = saved?.form ?? {...EMPTY, lookupTerm: state.term || REGISTRATION_TERM};
    const idx = available.findIndex(s=>sourceId(s)===(request || active.source));
    const chosen = available[idx];
    let kept = {...saved?.drafts};
    let initial = active;
    if (request && chosen && chosen.courses.length <= MAX_GPA_COURSES) {
      if (hasForecast(active)) kept[draftId(active)] = active;
      initial = sourceDraft(active,kept,request,chosen.courses,chosen.missingCourses);
      kept=protectDraft(kept,active,initial);
      if(saved?.form && encoded.current===encodeGpa({form:initial,snapshots:saved.snapshots,drafts:kept})) initial=active;
      if (initial !== active && hasForecast(active)) setUndo(active);
    } else if (request) setMissingSource(true);

    setSelected(Math.max(0,idx));
    setForm(initial);
    setDrafts(kept);
    setDemo(isDemo());
    setSnapshots((saved?.snapshots ?? []).map((s,i)=>s.name ? s : {...s,name:(readLanguage(state)==="zh"?"预测 ":"Scenario ")+(i+1)}));
    setLoaded(true);
    const onBack=()=>setMode(viewIndex());
    const key=storageKey(GPA_KEY);
    const checkRevision=()=>{
      try {
        if(revision.current!==undefined && window.localStorage.getItem(key)!==revision.current) setConflict(true);
      } catch { setPersisted(false); }
    };
    const onStorage=(e:StorageEvent)=>{if(e.key===key || !e.key) checkRevision();};
    window.addEventListener("storage",onStorage);
    window.addEventListener("pageshow",checkRevision);
    window.addEventListener("popstate",onBack);
    return ()=>{
      window.removeEventListener("popstate",onBack);
      window.removeEventListener("storage",onStorage);
      window.removeEventListener("pageshow",checkRevision);
    };
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  useEffect(() => {
    if (!loaded || isDemo() !== demo) return;
    const url = new URL(window.location.href);
    if (url.searchParams.has("source")) {
      url.searchParams.delete("source");
      window.history.replaceState(window.history.state,"",url.pathname + url.search + url.hash);
    }
    if(conflict) return;
    const data={form,snapshots,drafts};
    const next=encodeGpa(data);
    if(next===encoded.current && revision.current!==undefined) return;
    const outcome=saveGpaIfCurrent(data,revision.current);
    if(outcome.status==="saved"){
      revision.current=outcome.revision;
      encoded.current=next;
      setPersisted(true);
    } else if(outcome.status==="conflict") setConflict(true);
    else setPersisted(false);
  }, [form,snapshots,drafts,loaded,demo,conflict]);
  useEffect(()=>{
    const results = document.getElementById("gpa-results");
    if (!results) return;
    const observer = new IntersectionObserver(([entry])=>setShowEditor(entry.isIntersecting || entry.boundingClientRect.top<0));
    observer.observe(results);
    return ()=>observer.disconnect();
  },[]);

  // What past students averaged in each course, once its code is complete.
  const codes = [...new Set(form.courses.map(c => courseKey(c.id)).filter(isCode))].sort().join(",");
  const lookupTerm = form.lookupTerm || REGISTRATION_TERM;
  useEffect(()=>{
    const ids = codes.split(",").filter(id=>id && !(lookupTerm+"|"+id in creditCache.current));
    if (!ids.length) return;
    const controller = new AbortController();
    const timer = window.setTimeout(()=>{
      for (const id of ids) {
        const key = lookupTerm+"|"+id;
        void fetch("/api/course?id="+id+"&term="+lookupTerm,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])})
          .then(async r=>r.ok ? catalogCredit((await r.json() as {course?:Parameters<typeof catalogCredit>[0]}).course) : null)
          .catch(()=>null)
          .then(info=>{
            if(controller.signal.aborted) return;
            creditCache.current[key]=info;
            setCatalog(old=>({...old,[key]:info}));
            // Keep verified credits on reload even if the next lookup is offline.
            if (info) setForm(old=> old.lookupTerm && old.lookupTerm!==lookupTerm ? old : ({
              ...old, courses:old.courses.map(c=>courseKey(c.id)===id ? reconcileCredits(c,info) : c)
            }));
          });
      }
    },350);
    return ()=>{ controller.abort(); window.clearTimeout(timer); };
  },[codes,lookupTerm,retry]);
  useEffect(() => {
    const missing = codes.split(",").filter((id) => id && !(id in averages));
    if (!missing.length) return;
    const timer = window.setTimeout(() => {
      void fetch("/api/audit/grades", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ courseIds: missing }) })
        .then((response) => response.ok ? response.json() as Promise<{ averages?: Record<string, number | null> }> : null).catch(() => null)
        // A failed lookup is left out rather than asked again on every keystroke.
        .then((body) => setAverages((known) => ({ ...known, ...Object.fromEntries(missing.map((id) => [id, body?.averages?.[id] ?? null])) })));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [codes, averages]);

  const source = sources[selected];
  const sourceName = (key?:string) => {
    if (!key || key==="manual") return tr("手动录入","Manual");
    if (key==="mixed") return tr("混合课程","Mixed courses");
    const [term,slot] = key.split(":");
    return formatTermName(term,language)+" · "+(slot==="week" ? tr("我的一周","My week") : slot==="draft"?tr("本机课表草稿","Local week draft"): tr("计划 ","Plan ")+slot);
  };
  const active = { ...form, courses: form.courses.map(c=>reconcileCredits(c,catalog[lookupTerm+"|"+courseKey(c.id)])) };
  const merged = importCourses(active.courses, source?.courses ?? [], false);
  const replaced = importCourses(active.courses, source?.courses ?? [], true);
  const result = forecastGpa(active);
  const { term, total, need, missing, badCurrent, badCredits, badPoints, badRepeat, badTarget } = result;
  const repeated=duplicateRows(active.courses);
  const blankIndex=active.courses.findIndex(isBlankRow);
  const noGradedTerm=!!result.excluded && result.excluded===active.courses.filter(c=>!isBlankRow(c)).length;
  const name = (c: GpaCourse) => c.id || t.unnamed.replace("{n}", String(active.courses.indexOf(c) + 1));
  const change = (patch: Partial<SavedGpa>) => {
    const next={...active,...patch};
    const updated=next.source==="mixed" && active.source!=="mixed" ? mixedDraft(next) : next;
    if (draftId(updated)!==draftId(active)) setDrafts(old=>({...old,[draftId(active)]:withoutBlanks(active)}));
    if ("target" in patch && patch.target!==active.target) updated.courses=resetTrials(updated.courses);
    setUndo(null);
    setPreview(false);
    setForm(updated);
  };
  const changeCourse = (index: number, patch: Partial<GpaCourse>) => {
    if (patch.grade) countUse("gpa");
    const changed = active.courses[index];
    const update = patch.id !== undefined ? changeCourseId(changed,patch.id) : {...changed,...patch,...(patch.grade!==undefined?{trial:undefined,priorGrade:undefined}:{})};
    change({ courses: active.courses.map((course, at) => at === index ? update : course),
      ...((isBlankRow(changed) && !isBlankRow(update) || patch.id!==undefined && courseKey(patch.id)!==courseKey(changed.id)) && form.source?.includes(":") ? {source:"mixed"} : {}) });
  };
  const restore = (value: SavedGpa, remember = true, protect = false) => {
    const next=value.source==="mixed" && !value.draftKey && active.source!=="mixed" ? mixedDraft(value) : value;
    setUndo(remember ? active : null);
    setPreview(false);
    setMissingSource(false);
    setConfirmDelete("");
    if(protect) setDrafts(protectDraft(drafts,active,next));
    else if (draftId(next)!==draftId(active)) setDrafts(old=>{
      const copy={...old};
      if(hasForecast(active)) copy[draftId(active)]=withoutBlanks(active);
      delete copy[draftId(next)];
      return copy;
    });
    const index = sources.findIndex(s=>sourceId(s)===next.source);
    if(index>=0) setSelected(index);
    setForm(next);
  };
  const fill = (plan: typeof merged) => {
    if (!source || plan.overflow) return;
    const single = plan === replaced || !form.courses.length || (form.source===sourceId(source) && !replaced.removed.length);
    const next={...active,lookupTerm:source.term,courses:plan.courses};
    restore(single ? {...next,source:sourceId(source),draftKey:undefined,draftName:undefined,missingCourses:source.missingCourses} :
      mixedDraft({...next,missingCourses:[...new Set([...(active.missingCourses??[]),...(source.missingCourses??[])])]}),true,true);
  };
  const applyTarget = () => {
    if (need?.state !== "needed") return;
    restore({...active, courses:fillTarget(active.courses,need.grade,result.example)});
  };
  const undoButton = undo && <button type="button" className="gpa-undo" onClick={()=>restore(undo,false)}>{tr("撤销课程变更","Undo course changes")}</button>;
  const projected = [0,1,2].map(i=>projectGrades(active,GRADES[baseline+i-1]));
  const coverage = (value:ReturnType<typeof forecastGpa>) => value.duplicates.length ? tr("核对重复课","Check duplicates") : value.missing.length ? tr("学分待确认","Check credits") :
    value.badRepeat ? tr("核对重修","Check repeat") :
    !value.term?.credits && !value.remaining && value.excluded ? tr("本学期无计分课","No GPA courses") :
    tr("已填 ","Graded ") + count(value.term?.credits ?? 0)+"/"+count((value.term?.credits??0)+value.remaining)+tr(" 学分"," credits");
  const status = (value:ReturnType<typeof forecastGpa>) => {
    const n=value.need;
    if (!n) return "";
    if (n.state==="short") return tr("差 ","Short ")+ceiling(n.difference);
    if (n.state==="met" || n.state==="reached") return tr("达标","Met");
    if (n.state==="impossible") return tr("最高 ","Max ")+display(n.best);
    if (n.state==="needed") return tr("需 ","Need ")+ceiling(n.average);
    return "";
  };
  const addSnapshot = () => {
    const defaultName = [1,2,3].map(n=>tr("预测 ","Scenario ")+n).find(label=>!snapshots.some(s=>s.name===label));
    setSnapshots([...snapshots,{...withoutBlanks(active),name:scenarioName.trim() || defaultName}]);
    setScenarioName("");
    setDeleted(null);
  };
  const tooMany = tr("最多 12 门课。请先移除部分课程或选择其他来源。", "Limit of 12 courses. Remove courses or choose another source.");
  const needText = !need ? "" : need.state === "none" ? tr("请添加计入 GPA 的课程。", "Add a GPA-bearing course.")
    : need.state === "met" ? tr("已达到目标。", "Target met.")
    : need.state === "short" ? tr("距目标还差 ", "Below target by ") + ceiling(need.difference)
    : need.state === "reached" ? t.needReached
    : need.state === "impossible" ? t.needImpossible.replace("{best}", showGpa(need.best))
    : need.state === "needed" ? tr(
      "剩余 " + count(need.credits) + " 学分的加权平均至少要达到 " + ceiling(need.average) + "。如果每门拿相同等级，需要 " + need.grade + " 或以上。",
      "Average at least " + ceiling(need.average) + " across the remaining " + count(need.credits) + " credits. For identical grades, aim for " + need.grade + " or higher.") : "";
  const historyPanel=(
          <section id="gpa-history" className="tool-panel scroll-mt-24">
            <h2>{t.before}</h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className={note}>{t.current}<input inputMode="decimal" value={form.current} placeholder="3.250" aria-invalid={badCurrent} onChange={(e) => change({ current: e.target.value })} className={field} /></label>
              <label className={note}>{t.credits}<input inputMode="decimal" value={form.credits} placeholder="30" aria-invalid={badCredits} onChange={(e) => change({ credits: e.target.value })} className={field} /></label>
            </div>
            {(badCurrent || badCredits) && <p role="alert" className={error}>{tr("累计 GPA（0–4）和对应学分（大于 0，最多 999）请一起填写或都留空，最多三位小数。", "Enter both GPA (0–4) and credits (above 0, up to 999), or leave both blank. Use up to three decimal places.")}</p>}
            <p className={note + " mt-2"}>{t.creditsHint}</p>
            <label className={note + " mt-3 block"}>{tr("累计质量分（Quality Points，可选）", "Cumulative quality points (optional)")}<input inputMode="decimal" value={form.points ?? ""} placeholder="97.5" aria-invalid={badPoints} onChange={(e) => change({points:e.target.value})} className={field} /></label>
            {badPoints ? <p className={error} role="alert">{tr("质量分除以学分，截取三位小数后应与累计 GPA 一致。", "Points divided by credits must match your GPA truncated to three decimals.")}</p> :
              <p className={note + " mt-1"}>{tr("留空时用已截断的 GPA 估算，接近目标时建议填入成绩单上的原始质量分。", "Without points, results use your truncated GPA. For close calls, enter the points on your transcript.")}</p>}
          </section>);
  const availableDrafts=Object.entries(drafts).filter(([key])=>key!==draftId(active));
  const draftLabel=(d:SavedGpa)=>{
    if(d.source!=="mixed") return sourceName(d.source);
    const shortName=d.draftName || [sourceName(d.source),d.courses.find(c=>c.id)?.id].filter(Boolean).join(" · ");
    return shortName+" · "+formatTermName(d.lookupTerm||lookupTerm,language);
  };
  const trials=active.courses.filter(c=>c.trial).length;
  const incomplete=missingFromForecast(active);
  const partial=!!(result.remaining || incomplete.length);
  const reviewIndex=result.repeatInput??result.repeatRows[0];
  const reviewRepeat=badRepeat && reviewIndex!==undefined;
  const reviewHistory=result.repeatInput===undefined && (!form.current || !form.credits || badCurrent || badCredits || badPoints);
  const reviewId=result.duplicates.length ? "gpa-row-"+result.duplicates[0] : missing.length ? "gpa-row-"+missing[0] :
    reviewRepeat ? (reviewHistory ? "gpa-history" : "gpa-row-"+reviewIndex) : null;
  const repeatNotice=reviewRepeat && <div role="alert" className="gpa-caution">
    <strong>{name(active.courses[reviewIndex])}</strong> · {result.repeatInput!==undefined ?
      (repeatInputIssue(active.courses[reviewIndex])==="grade" ? tr("请补上次成绩，累计和目标暂缓计算。","Enter the earlier grade for cumulative and target estimates.")
      : tr("请核对上次学分，留空按本次学分算。","Check earlier credits. Leave blank if unchanged."))
      : reviewHistory ? tr("请填入包含上次成绩的累计 GPA 和对应学分。","Enter transcript GPA and credits including the earlier grade.")
      : tr("上次成绩或学分与成绩单不符，请核对重修课和历史 GPA。","The earlier attempt doesn’t fit your transcript. Check repeat grades, credits and history.")}
    <button className="gpa-undo" onClick={()=>showView(0,reviewHistory?"gpa-history":"gpa-row-"+reviewIndex)}>{tr("去核对","Review")}</button>
  </div>;
  const duplicateNotice=!!result.duplicates.length && <div role="alert" className="gpa-caution">
    {tr("课号重复，已暂停本学期计算","Term calculation paused for duplicates")} · {[...new Set(result.duplicates.map(i=>courseKey(active.courses[i].id)))].join(", ")}
    <button className="gpa-undo" onClick={()=>showView(0,"gpa-row-"+result.duplicates[0])}>{tr("去核对","Review")}</button>
  </div>;
  const partialNotice=!!incomplete.length && <p role="alert" className="gpa-caution">{tr("部分课表，仅按已列课程估算。未计入 ","Partial schedule. Estimates omit ")}{incomplete.join(", ")}</p>;
  const trialNotice=!!trials && <div className="gpa-caution">{tr("自动试填 ","Trial grades · ")}{trials}{tr(" 门，更改学期目标后自动还原。改历史成绩会保留试填，请重新核对结果。"," reset when you change the semester target. Editing history keeps trial grades. Review the new result.")} <button className="gpa-undo" onClick={()=>restore({...active,courses:resetTrials(active.courses)})}>{tr("还原待定","Reset trials")}</button></div>;
  function showView(i:number,focus="gpa-views") {
    if(i!==mode){
      const url=new URL(window.location.href);
      if(i) url.searchParams.set("view",views[i]); else url.searchParams.delete("view");
      url.hash="";
      window.history.pushState(window.history.state,"",url.pathname+url.search);
      setMode(i);
    }
    jumpTo(focus);
  }
  const back=()=>showView(0,"gpa-editor");
  const addCourse=()=>{
    const index=blankIndex>=0 ? blankIndex : active.courses.length;
    if(blankIndex<0) change({courses:[...active.courses,{id:"",credits:0,grade:""}]});
    requestAnimationFrame(()=>document.querySelector<HTMLInputElement>("#gpa-row-"+index+" input")?.focus());
  };
  const tryGrade=(index:number,grade:Grade)=>{
    const trial=mixedDraft(withoutBlanks({...active,name:undefined,courses:active.courses.map((c,i)=>i===index?{...c,grade,trial:undefined,priorGrade:undefined}:c)}));
    trial.draftName=(name(active.courses[index])+" → "+grade).slice(0,40);
    restore(trial);
    showView(0,"gpa-results");
  };
  return <main lang={language} className="tool-page gpa">
    <SiteHeader language={language} onLanguage={() => { const next = language === "en" ? "zh" : "en"; setLanguage(next); writeSavedState({ language: next }); }} current="gpa" />
    <div className="mx-auto max-w-[76rem] px-5 pb-28 pt-8 sm:px-8">
      <ToolHeading icon="chart" label={t.label} title={t.title} action={["/plan", t.action]}>{t.lead}</ToolHeading>
      {demo && <p className="mb-4 rounded-lg bg-[#fff8d9] p-3 text-sm text-[#665000]">{tr("示例模式 · 退出示例后，这里的成绩和保存的方案会清除。", "Demo mode · Leaving the demo clears these grades and scenarios.")} <button className="gpa-undo" onClick={leaveDemo}>{tr("退出示例","Leave sample")}</button></p>}
      {!persisted && <p role="alert" className={error}>{tr("浏览器无法保存本次输入，刷新会丢失。", "Storage unavailable. Reloading will lose changes.")}</p>}
      {conflict && <aside role="alert" className="gpa-conflict">
        <strong>{tr("其他标签页已更新成绩，已暂停本页保存。","Grades changed in another tab. Saving here is paused.")}</strong>
        <p>{tr("另存后可在学期试算的“切换草稿”中找回本页。直接载入会放弃本页未保存的输入。","Find the copy under Calculator → Switch drafts. Loading only the latest discards unsaved edits here.")}</p>
        <div>
          <button className="gpa-primary" onClick={()=>{
            if(isDemo()===demo && recoverGpa({form,snapshots,drafts},revision.current,tr("另存","Recovered"))) window.location.reload();
            else setRecoverFailed(true);
          }}>{tr("另存本页并载入","Keep both")}</button>
          <button className={btn} onClick={()=>window.location.reload()}>{tr("仅载入最新","Load latest only")}</button>
        </div>
        {recoverFailed && <p>{tr("无法另存，请先保留本页并检查存储空间或示例状态。","Could not save. Keep this tab open and check storage or demo status.")}</p>}
      </aside>}
      <div id="gpa-views" aria-hidden="true" />
      <nav className="gpa-toggle gpa-switch" aria-label={t.title}>
        {[tr("学期试算","Calculator"),tr("成绩影响","Sensitivity"),tr("毕业规划","Graduation")].map((label,i)=><button key={i} aria-pressed={mode===i} onClick={()=>showView(i)}>{label}</button>)}
      </nav>
      {mode!==0 && (mode===1 || active.graduation?.after) && <>{partialNotice}{duplicateNotice}{repeatNotice}</>}
      {mode!==0 && (mode===1 || active.graduation?.after) && <p className="gpa-source">{draftLabel(active)} · {coverage(result)} {trials>0 && tr(" · 含自动试填"," · Includes trials")}</p>}
      {mode===1 && <Impact tryGrade={tryGrade} form={active} update={impact=>change({impact})} tr={tr} back={back}/>}
      {mode===2 && <Graduation form={active} tr={tr} back={back} update={graduation=>change({graduation})} history={historyPanel}/>}
      <div hidden={mode!==0}>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <section className="tool-panel scroll-mt-4" id="gpa-editor">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2>{t.courses} <span className={note+" whitespace-nowrap"}>{form.courses.length} / {MAX_GPA_COURSES}</span></h2>
              <a href="#gpa-results" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#c4122a] lg:hidden">{tr("查看结果", "View results")} ↓</a>
            </div>
            {missingSource && <p className={error}>{tr("暂时读不到指定课表，已保留上一次输入。","Schedule unavailable. Your previous entries were kept.")}</p>}
            {source && <details className="gpa-import" key={draftId(active)} open={!active.courses.length || undefined}><summary>{tr("导入课表","Import schedule")} · {sourceName(sourceId(source))}</summary>
              <label className={note}>{tr("从已保存的课表导入", "Import from a saved schedule")}
                <select className={field} value={selected} onChange={(e) => { setSelected(Number(e.target.value)); setPreview(false); }}>
                  {sources.map((s, i) => <option key={i} value={i}>{sourceName(sourceId(s))} ({s.courses.length})</option>)}
                </select>
              </label>
              <p className={note + " mt-2 break-words"}>{source.courses.map((c) => c.id).join(" · ")}</p>
              {!!source.missingCourses?.length && <p className={error}>{tr("未排入 ","Missing ")}{source.missingCourses.join(", ")}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="gpa-primary" disabled={source.courses.length>MAX_GPA_COURSES} onClick={()=>restore(sourceDraft(active,drafts,sourceId(source),source.courses,source.missingCourses),true,true)}>
                  {tr("单独试算","Use alone")} · {source.courses.length} {tr("门","courses")}</button>
                <button className={btn} disabled={merged.overflow || (active.source===sourceId(source) && merged.courses.length===active.courses.length && !replaced.removed.length)} onClick={() => fill(merged)}>{tr("合并后共 ","Merge to ")}{merged.courses.length} {tr("门","courses")}</button>
              </div>
              <p className={note + " mt-2"}>{tr("单独试算保留原草稿。合并会保留已有课程和成绩。","Use alone keeps your draft. Merge keeps existing courses and grades.")}</p>
              {replaced.removed.length > 0 && <button className={note + " min-h-11 underline"} onClick={() => setPreview(!preview)} aria-expanded={preview}>{tr("预览替换", "Preview replacement")}</button>}
              {merged.overflow && <p role="alert" className={error}>{tooMany}</p>}
              {preview && <div className="mt-2 rounded-lg bg-white p-3">
                <p className={error + " break-words"}>{tr("将移除以下课程及成绩", "Courses and grades to remove")} · {replaced.removed.map((c) => name(c) + (c.grade ? " (" + c.grade + ")" : "")).join(", ")}</p>
                <div className="mt-2 flex flex-wrap gap-2"><button className={btn} disabled={replaced.overflow} onClick={() => fill(replaced)}>{tr("确认替换", "Confirm replacement")}</button>
                  <button className={btn} onClick={() => setPreview(false)}>{tr("取消", "Cancel")}</button></div>
              </div>}
            </details>}
            {availableDrafts.length>0 && <details className="gpa-drafts" key={"switch-"+draftId(active)}>
              <summary>{tr("切换草稿","Switch drafts")} · {availableDrafts.length}</summary>
              {availableDrafts.map(([key,d])=><div className="draft-row" key={key}>
                <button className={btn} onClick={()=>restore(d)}>{draftLabel(d)} · {d.courses.length} {tr("门","courses")}</button>
                <button className="gpa-undo" onClick={()=>{
                  if(confirmDelete!==key) {setConfirmDelete(key);return;}
                  setDrafts(old=>{const copy={...old};delete copy[key];return copy;}); setConfirmDelete("");
                }}>{confirmDelete===key?tr("确认删除","Confirm deletion"):tr("删除草稿","Delete draft")}</button>
                {confirmDelete===key && <button className="gpa-undo" onClick={()=>setConfirmDelete("")}>{tr("取消","Cancel")}</button>}
              </div>)}
            </details>}
            {undoButton}
            <p className="mt-3 text-sm font-semibold break-words">{tr("正在试算","Working on")} · {draftLabel(active)}</p>
            {active.source==="mixed" && <label className={note}>{tr("草稿名","Draft name")}<input className={field} value={active.draftName??""} maxLength={40} onChange={e=>change({draftName:e.target.value})}/></label>}
            {trialNotice}
            {!!active.courses.length && <button className="gpa-undo sm:hidden" onClick={()=>setCompact(!compact)}>{compact?tr("展开课程详情","Expand course details"):tr("紧凑录入","Compact entry")}</button>}
            <p className={note}>{tr("根据课号查学分，可手动修改。查询学期为 ","Look up credits by code, or enter them manually. Term · ")}{formatTermName(lookupTerm,language)}</p>
            {form.courses.length > 0 && <ul className={"mt-3 divide-y divide-[#e2e2e2] "+(compact?"gpa-compact":"")}>{active.courses.map((course, index) => {
              const key = courseKey(course.id);
              const past = averages[key];
              const duplicate=repeated.includes(index);
              const info = catalog[lookupTerm+"|"+key];
              const loading = isCode(key) && info === undefined && course.creditText === undefined;
              const mismatch = info && course.credits>0 && (course.credits<info.credits || course.credits>info.max);
              const range = info && info.max !== info.credits;
              const invalid = missing.includes(index);
              return <li id={"gpa-row-"+index} key={index} className="scroll-mt-24 grid grid-cols-[minmax(0,1fr)_4.5rem_2.5rem] items-end gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_5rem_9.5rem_2.5rem]">
                <label className={note + " min-w-0"}>{t.course} {index + 1}
                  <input value={course.id} maxLength={40} placeholder="CMSC132" autoComplete="off" onChange={(event) => changeCourse(index, { id: event.target.value.toUpperCase() })} className={field} /></label>
                <label className={note}>{t.creditsShort}
                  <input inputMode="decimal" value={course.creditText ?? (course.credits || "")} aria-invalid={invalid && !loading && !!(course.id || course.grade || course.creditText)} aria-label={t.creditsShort + " · " + name(course)} placeholder={loading ? "…" : "—"} onChange={(event) => changeCourse(index, {...creditInput(event.target.value),creditSource:"manual"})} className={field + (invalid && !loading ? " border-[#b22234]" : "")} /></label>
                <label className={note + " col-span-3 row-start-2 sm:col-span-1 sm:row-auto"}><span>{compact?tr("成绩","Grade"):t.grade}</span>
                  <select aria-label={t.grade + " · " + name(course)} value={course.grade} onChange={(event) => changeCourse(index, { grade: event.target.value as Grade | "" })} className={field}>
                    <option value="">{compact?tr("待定","TBD"):t.undecided}</option>
                    {GRADES.map((grade) => <option key={grade}>{grade}</option>)}
                    <optgroup label={tr("不计入 GPA", "Excluded from GPA")}>{EXCLUDED.map((g) => <option key={g} value={g}>{compact ? g : g === "EX" ? tr("不计 GPA", "Exclude") : g + tr(" · 不计入", " · Excluded")}</option>)}</optgroup>
                  </select></label>
                <button aria-label={t.remove.replace("{id}", name(course))} onClick={() => restore({ ...active, source:!isBlankRow(course) && form.source?.includes(":") ? "mixed" : form.source, courses: active.courses.filter((_, at) => at !== index) })} className="h-11 rounded-lg text-[#595959] hover:bg-[#eeeeee]">✕</button>
                {isBlankRow(course) && <p className={note+" col-span-full"}>{tr("空白行暂不计入。填课号查学分，或直接填学分。","Empty row ignored. Enter a code or credits.")}</p>}
                {compact && EXCLUDED.some(g=>g===course.grade) && <p className={note+" col-span-full"}>{course.grade} · {tr("不计入 GPA","Excluded from GPA")}</p>}
                {course.priorGrade && <p className={note+" col-span-full"}>{tr("换课已清空成绩。","Grade cleared after course change.")} <button className="gpa-undo" onClick={()=>changeCourse(index,{grade:course.priorGrade})}>{tr("沿用 ","Keep ")}{course.priorGrade}</button></p>}
                {course.trial && <button className="gpa-undo col-span-full justify-self-start" onClick={()=>changeCourse(index,{grade:course.grade})}>{tr("试填 · 确认为 ","Trial · Confirm ")}{course.grade}</button>}
                {(typeof past==="number" || info) && <p className={note+" gpa-catalog col-span-full flex flex-wrap gap-x-3"}>
                  {info && <span>{tr("课程学分 ","Catalog ")}{info.credits}{range ? "–"+info.max : ""}</span>}
                  {typeof past==="number" && <span>{t.past.replace("{g}",past.toFixed(2))}</span>}
                </p>}
                {mismatch && <div className="col-span-full rounded-lg bg-[#fff6df] px-3 py-1 text-sm text-[#774611]">
                  {tr("当前学分与课程数据不同，请核对。","Credits differ from the catalog. Please check.")}
                  {!range && <button className="ml-2 min-h-11 font-semibold underline" onClick={()=>changeCourse(index,{creditText:undefined,credits:info.credits,creditSource:"catalog"})}>{tr("采用 ","Use ")}{info.credits}</button>}
                </div>}
                {info===null && <p className={note+" col-span-full"}>{tr("没查到学分，请手动核对。","Credits unavailable. Check manually.")} <button className="min-h-11 underline" onClick={()=>{const id=lookupTerm+"|"+key; delete creditCache.current[id];setCatalog(old=>{const copy={...old};delete copy[id];return copy;});setRetry(n=>n+1);}}>{tr("重试","Retry")}</button></p>}
                {duplicate && <div className="gpa-caution col-span-full">
                  <p>{tr("课号重复。若是同一门课，请删除多余行。","Duplicate code. Remove the extra row if it is the same class.")}</p>
                  <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={!!course.separate} onChange={e=>changeCourse(index,{separate:e.target.checked})}/>
                    {tr("确认是单独计分的另一门课","Count this separately graded course")}</label>
                </div>}
                {!isBlankRow(course) && <RepeatFields course={course} name={name(course)} tr={tr} change={repeat=>changeCourse(index,{repeat})}/>}
                {invalid && <p className={(loading || (!course.id && !course.creditText && !course.grade) ? note : error) + " col-span-full"}>{loading ? tr("正在查询学分…", "Looking up credits…") :
                  range ? tr("这门课学分可变，请填实际选修学分。","Variable credits. Enter the amount you registered for.") :
                  !course.id && !course.creditText && !course.grade ? tr("输入课号查学分，或直接填学分。","Enter a course code or credits.") :
                  course.creditText && Number(course.creditText) === 0 ? tr("零学分课程请选“不计 GPA”。", "For zero credits choose Exclude.") :
                  tr("请填写大于 0 且不超过 20 的学分，最多三位小数。", "Enter credits above 0 and up to 20, with up to three decimal places.")}</p>}
              </li>;
            })}</ul>}
            {blankIndex>=0 || form.courses.length < MAX_GPA_COURSES ? <button onClick={addCourse} className="mt-3 block rounded-lg border border-dashed border-[#ccc] px-4 py-3 text-sm font-semibold text-[#c4122a] hover:bg-[#fafafa]">{blankIndex>=0?tr("继续填写空白行","Continue empty row"):"+ "+t.add}</button> : <p className={note}>{tooMany}</p>}
          </section>
          {mode!==2 && historyPanel}
        </div>
        <div className="grid min-w-0 gap-4 lg:sticky lg:top-4">
          <section id="gpa-results" className="tool-panel scroll-mt-24">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2>{t.results}</h2><a href="#gpa-editor" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#b11026]">↑ {tr("编辑课程","Edit courses")}</a></div>
            <p className="text-sm font-semibold text-[#444]">{draftLabel(active)} · {coverage(result)}</p>
            {partialNotice}
            {duplicateNotice}
            {trialNotice}
            <div aria-live="polite">
              <dl className="mt-3 grid grid-cols-2 gap-2">
                {([[partial ? tr("已填课程 GPA","Graded GPA") : t.term, term?.gpa], [partial ? tr("暂计累计","Current estimate") : t.total, total?.gpa]] as const).map(([label, value],i) =>
                  <div key={label} className={"rounded-xl p-3 " + (i ? "bg-[#242424] text-white" : "bg-[#f5f5f5]")}>
                    <dt className="text-xs">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums sm:text-3xl">{display(value)}</dd>
                  </div>)}
              </dl>
              {missing.length > 0 ? <p className={error + " break-words"}>{tr("计算已暂停，请补全学分", "Calculation paused. Check credits for")} · {missing.map((i) => name(form.courses[i])).join(", ")}</p> :
                <p className={note + " mt-2"}>{term?.credits ? t.counted.replace("{n}", String(count(term.credits))) : result.duplicates.length ? "" : noGradedTerm ? tr("本学期无计分课程。","No GPA-bearing courses this term.") : t.none}
                  {result.remaining > 0 && <> · {count(result.remaining)} {tr("学分待定，暂未计入", "pending credits excluded so far")}</>}
                  {result.excluded > 0 && <> · {result.excluded} {tr("门不计入", "excluded courses")}</>}</p>}
              {(badCurrent || badCredits || badPoints) && <p className={error}>{tr("请修正历史成绩后再查看累计 GPA 和目标。", "Correct your GPA history for cumulative results and targets.")}</p>}
              {repeatNotice}
              {total && term && result.replacedCredits>0 && <p className="gpa-replaced">
                <b>{tr("重修后计分学分","GPA credits after repeats")} · {count(total.credits)}</b>
                <span>{tr("原有 ","Prior ")}{form.credits} − {tr("上次 ","earlier ")}{count(result.replacedCredits)} + {tr("本学期已填 ","graded ")}{count(term.credits)}</span>
              </p>}
            </div>
            <label className="mt-5 block text-sm font-semibold">{t.target}<input inputMode="decimal" value={form.target} placeholder="3.5" aria-invalid={badTarget} onChange={(e) => change({ target: e.target.value })} className={field + " font-normal"} /></label>
            <div aria-live="polite">
              {badTarget ? <p role="alert" className={error}>{t.badGpa} {tr("最多三位小数。", "Up to three decimals.")}</p> :
                incomplete.length && form.target ? <p className="gpa-caution">{tr("补齐未排入的课程后，再判断是否达标。","Add the omitted courses to check this target.")}</p> : needText && <div className={"mt-2 rounded-xl px-3 py-3 text-sm leading-6 " + (need?.state === "impossible" || need?.state === "short" ? "bg-[#fff8d9] text-[#665000]" : "bg-[#edf5ef] text-[#235335]")}>
                  <p>{needText}</p>
                  {result.example.length > 0 && <div className="mt-2 border-t border-black/10 pt-2"><p className="text-xs font-semibold">{tr("一种可行组合", "One possible combination")}</p>
                    {result.example.map((c,i) => <div key={i} className="flex justify-between gap-2"><span className="min-w-0 break-words">{c.id} · {c.credits} {t.creditsShort}</span><b>{c.grade}</b></div>)}</div>}
                  {need?.state==="needed" && <button className="mt-2 min-h-11 rounded-lg bg-[#225138] px-3 font-semibold text-white" onClick={applyTarget}>{tr("试填待定课程","Fill undecided grades")}</button>}
                </div>}
            </div>
            {undoButton}
            {!!result.remaining && total && <div className="gpa-forecasts">
              <label className="flex flex-wrap items-center justify-between gap-2 font-semibold">{tr("待定课统一预估","Estimate pending grades")}
                <select className="min-h-11 rounded-lg border border-neutral-300 px-3" value={baseline} onChange={e=>setBaseline(Number(e.target.value))}>
                  {GRADES.slice(2,-2).map((g,i)=><option key={g} value={i+2}>{g}</option>)}
                </select>
              </label>
              <p className={note}>{tr("中间一档是你选的成绩，上下各差一级。只试填待定课，点击后可撤销。","One grade above or below your selection. Tap to fill only undecided grades. You can undo.")}</p>
              <div className="grid grid-cols-3 gap-1.5">{projected.map((f,i)=><button key={i} onClick={()=>restore(f)}>
                <span>{[tr("乐观","High"),tr("正常","Base"),tr("保守","Low")][i]}</span>
                <b>{GRADES[baseline+i-1]}</b><strong>{display(forecastGpa(f).total?.gpa)}</strong>
              </button>)}</div>
            </div>}
            <div className="gpa-next">
              <button onClick={()=>showView(1)}>{tr("看单科影响","Grade impact")} →</button>
              <button onClick={()=>showView(2)}>{tr("规划毕业 GPA","Graduation GPA")} →</button>
            </div>
          </section>
          <section className="tool-panel">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2>{tr("成绩方案对比", "Compare scenarios")}</h2>
              <button className={btn} disabled={conflict || snapshots.length >= 3 || !total || term?.gpa == null || badTarget} onClick={() => addSnapshot()}>{tr("保存当前方案", "Save scenario")} ({snapshots.length}/3)</button>
            </div>
            {snapshots.length < 3 && <label className={note+" mt-3 block"}>{tr("预测名称（可选）","Forecast name (optional)")}<input className={field} maxLength={40} value={scenarioName} onChange={e=>setScenarioName(e.target.value)} placeholder={tr("例如，保住 3.5","e.g. Keep a 3.5")} /></label>}
            <p className={note+" mt-2"}>{tr("最多保存三组。恢复时会载入这组预测的历史 GPA、课程和目标。","Save up to three. Restore loads the history, courses and target for that forecast.")}</p>
            <ForecastComparison items={snapshots} tr={tr}/>
            {deleted && <div className="mt-2 rounded-lg bg-[#fff6df] px-3 text-sm" role="status">{tr("预测已删除","Forecast deleted")} <button className="min-h-11 px-2 font-semibold underline" onClick={()=>{const next=[...snapshots];next.splice(deleted.index,0,deleted.item);setSnapshots(next);setDeleted(null);}}>{tr("撤销删除","Undo deletion")}</button></div>}
            {snapshots.map((snapshot,i) => {
              const stats = forecastGpa(snapshot);
              return <div key={i} className="mt-3 border-t border-[#e2e2e2] pt-3">
                <p className="break-words font-semibold">{snapshot.name || tr("预测 ","Scenario ")+(i+1)}</p>
                <p className={note}>{!!missingFromForecast(snapshot).length && tr("部分课表 · ","Partial · ")}{sourceName(snapshot.source)} · {coverage(stats)}</p>
                <p className="mt-1 text-sm font-semibold tabular-nums">{stats.remaining>0 && tr("暂计 · ","Partial · ")}{tr("学期", "Term")} {display(stats.term?.gpa)} · {tr("累计", "Overall")} {display(stats.total?.gpa)}</p>
                {snapshot.target && <p className={note}>{tr("目标 ","Target ")}{snapshot.target} · {missingFromForecast(snapshot).length?tr("暂不判断","Partial"):status(stats)}</p>}
                <p className={note + " my-2 break-words"}>{snapshot.courses.map((c,j) => (c.id || "#" + (j+1)) + " " + (c.grade || "?") + (c.repeat ? tr("（重修，上次 "," (repeat, prior ")+(c.repeat.grade || "?")+tr("）",")") : "")).join(" · ")}</p>
                <button className={btn} onClick={() => { restore(snapshot,true,true); jumpTo("gpa-results"); }}>{tr("恢复", "Restore")}</button>
                <button className="ml-3 min-h-11 px-3 text-sm text-[#595959] underline" onClick={() => {setDeleted({index:i,item:snapshot});setSnapshots(snapshots.filter((_,j)=>j!==i));}}>{tr("删除", "Delete")}</button>
              </div>;
            })}
          </section>
        </div>
      </div>
      </div>
      <p className="mt-5 max-w-4xl text-xs leading-5 text-[#595959]">{t.rules} <a href={CATALOG} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#c4122a] hover:underline">{t.catalog} ↗</a></p>
    </div>
    {mode===0 && form.courses.length > 0 && <button className="gpa-dock" onClick={()=>jumpTo(reviewId ?? (showEditor ? "gpa-editor" : "gpa-results"))}>
      <span>{partial ? tr("已填","Graded") : tr("学期","Term")}<b>{display(term?.gpa)}</b></span>
      <span>{partial ? tr("暂计累计","Partial") : tr("累计","Overall")}<b>{display(total?.gpa)}</b></span>
      <span>{result.duplicates.length ? tr("核对重复课","Duplicates") : missing.length ? tr("补学分","Credits") : reviewRepeat ? tr("核对重修","Repeat") : incomplete.length ? tr("部分课表","Partial") : status(result) || coverage(result)}<strong>{reviewId ? tr("去核对","Review") : showEditor ? tr("↑ 编辑","↑ Edit") : tr("查看结果 ↓","Result ↓")}</strong></span>
    </button>}
  </main>;
}
