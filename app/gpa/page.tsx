"use client";

import { useEffect, useState, useRef } from "react";
import { SiteHeader } from "@/app/components/site-header";
import { ToolHeading } from "@/app/components/tool-heading";
import { useDocumentLanguage } from "@/lib/document-language";
import { calculate, courseKey, creditInput, EXCLUDED, GRADES, importCourses, MAX_GPA_COURSES, readGpa, showGpa, writeGpa, type Grade, type GpaCourse, type SavedGpa } from "@/lib/gpa";
import { isDemo } from "@/lib/demo";
import { pickWeekTerm, readMyWeeks, weekCredits } from "@/lib/my-week";
import { readLanguage, readSavedState, writeSavedState } from "@/lib/saved-state";
import { formatTermName } from "@/lib/seat-trends";
import { countUse } from "@/lib/usage";

type Language = "en" | "zh";

const copy = {
  en: {
    label: "Grades", title: "GPA calculator", action: "Open planner",
    lead: "Estimate your semester GPA or work backwards from a target. Grades stay in this browser. Only course codes and terms are used to look up credits and past averages.",
    before: "Your GPA so far", current: "Cumulative GPA", credits: "Credits it covers", creditsHint: "Both are on your unofficial transcript in Testudo. Leave out transfer, AP and pass/fail credits. New student? Leave these empty.",
    courses: "Courses this semester", course: "Course", creditsShort: "Credits", grade: "Expected grade", undecided: "Not sure yet", add: "Add a course", remove: "Remove {id}", unnamed: "course {n}",
    past: "past average {g}",
    results: "Result", term: "This semester", total: "Cumulative after it", counted: "{n} credits with a grade", none: "Pick a grade to see it.",
    target: "Target cumulative GPA", needReached: "You reach it whatever the remaining grades are.",
    needImpossible: "Out of reach this semester: straight As in the rest end at {best}.",
    badGpa: "Enter a GPA from 0 to 4.",
    rules: "UMD's values: A+ and A 4.0, A- 3.7, B+ 3.3, B 3.0, B- 2.7, C+ 2.3, C 2.0, C- 1.7, D+ 1.3, D 1.0, D- 0.7, F and XF 0. I, NGR, P, S, W and transfer credits do not count. Repeating a course can replace the old grade; that is not worked out here.", catalog: "Catalog rules",
  },
  zh: {
    label: "成绩", title: "GPA 计算器", action: "打开排课",
    lead: "填入预期成绩，或从目标 GPA 倒推所需成绩。成绩只保存在这个浏览器里，查学分和往年平均时只使用课号和学期。",
    before: "目前的 GPA", current: "累计 GPA", credits: "对应学分", creditsHint: "这两项都在 Testudo 的非官方成绩单上。转学分、AP 和 P/F 课的学分不要算进去。新生可以留空。",
    courses: "这学期的课", course: "课程", creditsShort: "学分", grade: "预期成绩", undecided: "还不确定", add: "加一门课", remove: "移除 {id}", unnamed: "第 {n} 门课",
    past: "往年平均 {g}",
    results: "结果", term: "这学期", total: "这学期后的累计", counted: "{n} 学分已填成绩", none: "选好成绩后显示。",
    target: "目标累计 GPA", needReached: "剩下的课无论拿什么成绩都能达到。",
    needImpossible: "这学期达不到：剩下的课全拿 A，累计也只到 {best}。",
    badGpa: "请填 0 到 4 之间的 GPA。",
    rules: "UMD 的算法：A+ 和 A 是 4.0，A- 3.7，B+ 3.3，B 3.0，B- 2.7，C+ 2.3，C 2.0，C- 1.7，D+ 1.3，D 1.0，D- 0.7，F 和 XF 0。I、NGR、P、S、W 和转学分不计入。重修可能替换旧成绩，这里没有计算。", catalog: "官方规则",
  },
} as const;

const CATALOG = "https://academiccatalog.umd.edu/undergraduate/registration-academic-requirements-regulations/academic-records-regulations/";
const EMPTY: SavedGpa = { current: "", credits: "", target: "", courses: [] };
const field = "mt-1 block min-w-0 w-full rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-base sm:text-sm text-[#1f1f1f]";

const btn = "rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-xs font-semibold text-[#404040] hover:bg-[#f5f5f5] disabled:opacity-50";
const note = "text-xs leading-5 text-[#595959]";
const error = "mt-1 text-xs leading-5 text-[#a50f22]";
type Source = { kind: "week" | "A" | "B"; term: string; courses: GpaCourse[] };
const display = (gpa?: number | null) => gpa == null ? "—" : showGpa(gpa);
const count = (value: number) => Number(value.toFixed(3));
const ceiling = (n: number) => (Math.ceil(n * 1000 - 1e-6) / 1000).toFixed(3);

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
  const [demo, setDemo] = useState(false);
  const [pending, setPending] = useState<string[]>([]);
  const lookup = useRef<AbortController | null>(null);
  const [averages, setAverages] = useState<Record<string, number | null>>({});
  const t = copy[language];
  const zh = language === "zh";
  const tr = (cn: string, en: string) => zh ? cn : en;

  useEffect(() => {
    const state = readSavedState();
    const weeks = readMyWeeks();
    const terms = new Set([pickWeekTerm(weeks), state.term, ...Object.keys(weeks), ...Object.keys(state.plans), ...Object.keys(state.otherPlans ?? {})]);
    const choices: Source[] = [];
    for (const term of terms) {
      if (!term) continue;
      const week = weeks[term];
      if (week) choices.push({ kind: "week", term, courses: weekCredits(week).courses.map((c) => ({ id: c.courseId, credits: c.credits ?? 0, grade: "" })) });
      for (const active of [true, false]) {
        const plan = (active ? state.plans : state.otherPlans)?.[term];
        if (plan?.length) choices.push({ kind: !!state.showingB?.[term] === active ? "B" : "A", term, courses: plan.map((c) => ({ id: c.courseId, credits: 0, grade: "" })) });
      }
    }
    const saved = readGpa();
    /* eslint-disable react-hooks/set-state-in-effect */
    setLanguage(readLanguage(state));
    setSources(choices.filter((choice) => choice.courses.length));
    setDemo(isDemo());
    if (saved?.form) setForm(saved.form);
    setSnapshots(saved?.snapshots ?? []);
    setLoaded(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => lookup.current?.abort();
  }, []);
  useEffect(() => {
    if (!loaded || isDemo() !== demo) return;
    const ok = writeGpa(form, snapshots);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPersisted(ok);
  }, [form, snapshots, loaded, demo]);

  // What past students averaged in each course, once its code is complete.
  const codes = [...new Set(form.courses.map((course) => courseKey(course.id)).filter((id) => /^[A-Z]{4}\d{3}[A-Z]{0,2}$/.test(id)))].sort().join(",");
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
  const merged = importCourses(form.courses, source?.courses ?? [], false);
  const replaced = importCourses(form.courses, source?.courses ?? [], true);
  const result = calculate(form);
  const { term, total, need, missing, badCurrent, badCredits, badPoints, badTarget } = result;
  const name = (c: GpaCourse) => c.id || t.unnamed.replace("{n}", String(form.courses.indexOf(c) + 1));
  const change = (patch: Partial<SavedGpa>) => {
    setUndo(null);
    setPreview(false);
    setForm((current) => ({ ...current, ...patch }));
  };
  const changeCourse = (index: number, patch: Partial<GpaCourse>) => {
    if (patch.grade) countUse("gpa");
    const changed = form.courses[index];
    if ("id" in patch && pending.includes(courseKey(changed.id))) patch = { ...patch, creditText: "" };
    if ("id" in patch || "credits" in patch) setPending((list) => list.filter((key) => key !== courseKey(changed.id)));
    change({ courses: form.courses.map((course, at) => at === index ? { ...course, ...patch } : course) });
  };
  const restore = (next: SavedGpa, remember = true) => {
    lookup.current?.abort();
    setPending([]);
    setUndo(remember ? form : null);
    setPreview(false);
    setForm(next);
  };
  const fill = (plan: typeof merged) => {
    if (!source || plan.overflow) return;
    restore({ ...form, courses: plan.courses });
    const controller = new AbortController();
    lookup.current = controller;
    const keys = new Set(source.courses.map((course) => courseKey(course.id)));
    const needed = plan.courses.filter((c) => keys.has(courseKey(c.id)) && !c.credits && c.creditText === undefined);
    setPending(needed.map((c) => courseKey(c.id)));
    for (const course of needed) {
      const key = courseKey(course.id);
      void fetch("/api/course?id=" + encodeURIComponent(key) + "&term=" + encodeURIComponent(source.term),
        { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) })
        .then((r) => r.ok ? r.json() as Promise<{ course?: { credits?: number; max_credits?: number } }> : null)
        .then((body) => {
          const credits = Number(body?.course?.credits);
          if (controller.signal.aborted || !(credits > 0 && credits <= 20) || Number(body?.course?.max_credits) > credits) return;
          setForm((current) => ({ ...current, courses: current.courses.map((c) =>
            c.id === course.id && !c.credits && c.creditText === undefined ? { ...c, credits } : c) }));
        }).catch(() => undefined)
        .finally(() => { if (!controller.signal.aborted) setPending((list) => list.filter((id) => id !== key)); });
    }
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

  return <main lang={language} className="tool-page gpa">
    <SiteHeader language={language} onLanguage={() => { const next = language === "en" ? "zh" : "en"; setLanguage(next); writeSavedState({ language: next }); }} current="gpa" />
    <div className="mx-auto max-w-[76rem] px-5 pb-16 pt-8 sm:px-8">
      <ToolHeading icon="chart" label={t.label} title={t.title} action={["/plan", t.action]}>{t.lead}</ToolHeading>
      {demo && <p className="mb-4 rounded-lg bg-[#fff8d9] p-3 text-sm text-[#665000]">{tr("示例模式 · 退出示例后，这里的成绩和保存的方案会清除。", "Demo mode · Leaving the demo clears these grades and scenarios.")}</p>}
      {!persisted && <p role="alert" className={error}>{tr("浏览器无法保存本次输入，刷新会丢失。", "Storage unavailable. Reloading will lose changes.")}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <section className="tool-panel">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2>{t.courses} <span className={note}>{form.courses.length} / {MAX_GPA_COURSES}</span></h2>
              <a href="#gpa-results" className="text-xs font-semibold text-[#c4122a] lg:hidden">{tr("查看结果", "View results")} ↓</a>
            </div>
            {source && <div className="mt-3 rounded-xl bg-[#f6f6f6] p-3">
              <label className={note}>{tr("从已保存的课表导入", "Import from a saved schedule")}
                <select className={field} value={selected} onChange={(e) => { setSelected(Number(e.target.value)); setPreview(false); }}>
                  {sources.map((s, i) => <option key={i} value={i}>{formatTermName(s.term, language)} · {s.kind === "week" ? tr("我的一周", "My week") : tr("方案 ", "Plan ") + s.kind} ({s.courses.length})</option>)}
                </select>
              </label>
              <p className={note + " mt-2 break-words"}>{source.courses.map((c) => c.id).join(" · ")}</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <button className={btn} disabled={merged.overflow} onClick={() => fill(merged)}>{tr("合并课程", "Merge courses")} (+{merged.courses.length - form.courses.length})</button>
                {replaced.removed.length > 0 && <button className={note + " underline"} onClick={() => setPreview(!preview)} aria-expanded={preview}>{tr("预览替换", "Preview replacement")}</button>}
              </div>
              <p className={note + " mt-2"}>{tr("合并会保留手填课程、学分和成绩。", "Merging keeps your courses, credits and grades.")}</p>
              {merged.overflow && <p role="alert" className={error}>{tooMany}</p>}
              {preview && <div className="mt-2 rounded-lg bg-white p-3">
                <p className={error + " break-words"}>{tr("将移除以下课程及成绩", "Courses and grades to remove")} · {replaced.removed.map((c) => name(c) + (c.grade ? " (" + c.grade + ")" : "")).join(", ")}</p>
                <div className="mt-2 flex flex-wrap gap-2"><button className={btn} disabled={replaced.overflow} onClick={() => fill(replaced)}>{tr("确认替换", "Confirm replacement")}</button>
                  <button className={btn} onClick={() => setPreview(false)}>{tr("取消", "Cancel")}</button></div>
              </div>}
            </div>}
            {undo && <p role="status" className={note + " mt-3"}>{tr("课程已更新。", "Courses updated.")} <button onClick={() => restore(undo, false)} className="font-semibold text-[#c4122a] underline">{tr("撤销", "Undo")}</button></p>}
            {form.courses.length > 0 && <ul className="mt-3 divide-y divide-[#e2e2e2]">{form.courses.map((course, index) => {
              const key = courseKey(course.id);
              const past = averages[key];
              const duplicate = key && form.courses.slice(0, index).some((c) => courseKey(c.id) === key);
              const loading = pending.includes(key);
              const invalid = missing.includes(index);
              return <li key={index} className="grid grid-cols-[minmax(0,1fr)_4.5rem_2rem] items-end gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_5rem_9.5rem_2rem]">
                <label className={note + " min-w-0"}>{t.course} {index + 1}
                  <input value={course.id} maxLength={40} placeholder="CMSC132" autoComplete="off" onChange={(event) => changeCourse(index, { id: event.target.value.toUpperCase() })} className={field} /></label>
                <label className={note}>{t.creditsShort}
                  <input inputMode="decimal" value={course.creditText ?? (course.credits || "")} aria-invalid={invalid && !loading} aria-label={t.creditsShort + " · " + name(course)} placeholder={loading ? "…" : "—"} onChange={(event) => changeCourse(index, creditInput(event.target.value))} className={field + (invalid && !loading ? " border-[#b22234]" : "")} /></label>
                <label className={note + " col-span-3 row-start-2 sm:col-span-1 sm:row-auto"}>{t.grade}
                  <select aria-label={t.grade + " · " + name(course)} value={course.grade} onChange={(event) => changeCourse(index, { grade: event.target.value as Grade | "" })} className={field}>
                    <option value="">{t.undecided}</option>
                    {GRADES.map((grade) => <option key={grade}>{grade}</option>)}
                    <optgroup label={tr("不计入 GPA", "Excluded from GPA")}>{EXCLUDED.map((g) => <option key={g} value={g}>{g === "EX" ? tr("不计 GPA", "Exclude") : g + tr(" · 不计入", " · Excluded")}</option>)}</optgroup>
                  </select></label>
                <button aria-label={t.remove.replace("{id}", name(course))} onClick={() => restore({ ...form, courses: form.courses.filter((_, at) => at !== index) })} className="h-10 rounded-lg text-[#595959] hover:bg-[#eeeeee]">✕</button>
                {typeof past === "number" && <p className={note + " col-span-full"}>{t.past.replace("{g}", past.toFixed(2))}</p>}
                {duplicate && <p className={error + " col-span-full"}>{tr("课号重复，两行会分别计算。", "Duplicate code. Both rows count separately.")}</p>}
                {invalid && <p className={(loading ? note : error) + " col-span-full"}>{loading ? tr("正在查询学分…", "Looking up credits…") :
                  course.creditText && Number(course.creditText) === 0 ? tr("零学分课程请选“不计 GPA”。", "For zero credits choose Exclude.") :
                  tr("请填写大于 0 且不超过 20 的学分，最多三位小数。", "Enter credits above 0 and up to 20, with up to three decimal places.")}</p>}
              </li>;
            })}</ul>}
            {form.courses.length < MAX_GPA_COURSES ? <button onClick={() => change({ courses: [...form.courses, { id: "", credits: 3, grade: "" }] })} className="mt-3 block rounded-lg border border-dashed border-[#ccc] px-4 py-3 text-sm font-semibold text-[#c4122a] hover:bg-[#fafafa]">+ {t.add}</button> : <p className={note}>{tooMany}</p>}
          </section>
          <section className="tool-panel">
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
          </section>
        </div>
        <div className="grid min-w-0 gap-4 lg:sticky lg:top-4">
          <section id="gpa-results" className="tool-panel scroll-mt-24">
            <h2>{t.results}</h2>
            <div aria-live="polite">
              <dl className="mt-3 grid grid-cols-2 gap-2">
                {([[t.term, term?.gpa], [t.total, total?.gpa]] as const).map(([label, value],i) =>
                  <div key={label} className={"rounded-xl p-3 " + (i ? "bg-[#242424] text-white" : "bg-[#f5f5f5]")}>
                    <dt className="text-xs">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums sm:text-3xl">{display(value)}</dd>
                  </div>)}
              </dl>
              {missing.length > 0 ? <p className={error + " break-words"}>{tr("计算已暂停，请补全学分", "Calculation paused. Check credits for")} · {missing.map((i) => name(form.courses[i])).join(", ")}</p> :
                <p className={note + " mt-2"}>{term?.credits ? t.counted.replace("{n}", String(count(term.credits))) : t.none}
                  {result.remaining > 0 && <> · {count(result.remaining)} {tr("学分待定，暂未计入", "pending credits excluded so far")}</>}
                  {result.excluded > 0 && <> · {result.excluded} {tr("门不计入", "excluded courses")}</>}</p>}
              {(badCurrent || badCredits || badPoints) && <p className={error}>{tr("请修正历史成绩后再查看累计 GPA 和目标。", "Correct your GPA history for cumulative results and targets.")}</p>}
            </div>
            <label className="mt-5 block text-sm font-semibold">{t.target}<input inputMode="decimal" value={form.target} placeholder="3.5" aria-invalid={badTarget} onChange={(e) => change({ target: e.target.value })} className={field + " font-normal"} /></label>
            <div aria-live="polite">
              {badTarget ? <p role="alert" className={error}>{t.badGpa} {tr("最多三位小数。", "Up to three decimals.")}</p> :
                needText && <div className={"mt-2 rounded-xl px-3 py-3 text-sm leading-6 " + (need?.state === "impossible" || need?.state === "short" ? "bg-[#fff8d9] text-[#665000]" : "bg-[#edf5ef] text-[#235335]")}>
                  <p>{needText}</p>
                  {result.example.length > 0 && <div className="mt-2 border-t border-black/10 pt-2"><p className="text-xs font-semibold">{tr("一种可行组合", "One possible combination")}</p>
                    {result.example.map((c,i) => <div key={i} className="flex justify-between gap-2"><span className="min-w-0 break-words">{c.id} · {c.credits} {t.creditsShort}</span><b>{c.grade}</b></div>)}</div>}
                </div>}
            </div>
          </section>
          <section className="tool-panel">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2>{tr("成绩方案对比", "Compare scenarios")}</h2>
              <button className={btn} disabled={snapshots.length >= 3 || !total || term?.gpa == null || badTarget} onClick={() => setSnapshots([...snapshots,form])}>{tr("保存当前方案", "Save scenario")} ({snapshots.length}/3)</button>
            </div>
            <p className={note + " mt-2"}>{tr("填入成绩后可保存三组预测。选择其中一组可恢复当时的全部输入。", "Enter grades to save up to three forecasts. Restore one to reload all its inputs.")}</p>
            {snapshots.map((snapshot,i) => {
              const stats = calculate(snapshot);
              return <div key={i} className="mt-3 border-t border-[#e2e2e2] pt-3">
                <p className="text-sm font-semibold tabular-nums">{tr("方案", "Scenario")} {i+1} · {tr("学期", "Term")} {display(stats.term?.gpa)} · {tr("累计", "Overall")} {display(stats.total?.gpa)}</p>
                <p className={note + " my-2 break-words"}>{snapshot.courses.map((c,j) => (c.id || "#" + (j+1)) + " " + (c.grade || "?")).join(" · ")}</p>
                <button className={btn} onClick={() => { restore(snapshot); document.getElementById("gpa-results")?.scrollIntoView(); }}>{tr("恢复", "Restore")}</button>
                <button className="ml-3 text-xs text-[#595959] underline" onClick={() => setSnapshots(snapshots.filter((_, j) => j !== i))}>{tr("删除", "Delete")}</button>
              </div>;
            })}
          </section>
        </div>
      </div>
      <p className="mt-5 max-w-4xl text-xs leading-5 text-[#595959]">{t.rules} <a href={CATALOG} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#c4122a] hover:underline">{t.catalog} ↗</a></p>
    </div>
  </main>;
}
