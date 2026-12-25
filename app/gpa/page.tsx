"use client";

import { useEffect, useState } from "react";
import { SiteHeader } from "@/app/components/site-header";
import { ToolHeading } from "@/app/components/tool-heading";
import { useDocumentLanguage } from "@/lib/document-language";
import { combinedGpa, GRADES, MAX_GPA_COURSES, neededAverage, readGpa, showGpa, termGpa, writeGpa, type Grade, type GpaCourse, type SavedGpa } from "@/lib/gpa";
import { pickWeekTerm, readMyWeeks, weekCredits } from "@/lib/my-week";
import { readLanguage, readSavedState, writeSavedState } from "@/lib/saved-state";
import { formatTermName } from "@/lib/seat-trends";
import { countUse } from "@/lib/usage";

type Language = "en" | "zh";

const copy = {
  en: {
    label: "Grades", title: "GPA calculator", action: "Open planner",
    lead: "Guess your grades to see where the semester leaves your GPA, or set a target and see what you still need. Your GPA and grades stay in this browser; course codes are sent to look up credits and past averages.",
    before: "Your GPA so far", current: "Cumulative GPA", credits: "Credits it covers", creditsHint: "Both are on your unofficial transcript in Testudo. Leave out transfer, AP and pass/fail credits. New student? Leave these empty.",
    courses: "Courses this semester", course: "Course", creditsShort: "Credits", grade: "Expected grade", undecided: "Not sure yet", add: "Add a course", remove: "Remove {id}", unnamed: "course {n}",
    fill: "Fill from {term}", fillPlan: "your plan", past: "past average {g}",
    results: "Result", term: "This semester", total: "Cumulative after it", counted: "{n} credits with a grade", none: "Pick a grade to see it.",
    target: "Target cumulative GPA", needNone: "Leave the courses you want solved as “Not sure yet”.", needReached: "You reach it whatever the remaining grades are.",
    needImpossible: "Out of reach this semester: straight As in the rest end at {best}.", needed: "The remaining {n} credits need to average {avg}: {grade} or better in each.",
    badGpa: "Enter a GPA from 0 to 4.", badCredits: "Add the credits too, or this GPA cannot be counted.",
    rules: "UMD's values: A+ and A 4.0, A- 3.7, B+ 3.3, B 3.0, B- 2.7, C+ 2.3, C 2.0, C- 1.7, D+ 1.3, D 1.0, D- 0.7, F 0. P, S, W and transfer credits do not count. Repeating a course can replace the old grade; that is not worked out here.", catalog: "Catalog rules",
  },
  zh: {
    label: "成绩", title: "GPA 计算器", action: "打开排课",
    lead: "填上预期成绩，看看这学期后 GPA 会到多少；也可以定一个目标，倒推还需要什么成绩。GPA 和成绩只存在这个浏览器里；课号会用来查学分和往年平均。",
    before: "目前的 GPA", current: "累计 GPA", credits: "对应学分", creditsHint: "这两项都在 Testudo 的非官方成绩单上。转学分、AP 和 P/F 课的学分不要算进去。新生可以留空。",
    courses: "这学期的课", course: "课程", creditsShort: "学分", grade: "预期成绩", undecided: "还不确定", add: "加一门课", remove: "移除 {id}", unnamed: "第 {n} 门课",
    fill: "从{term}填入", fillPlan: "排课方案", past: "往年平均 {g}",
    results: "结果", term: "这学期", total: "这学期后的累计", counted: "{n} 学分已填成绩", none: "选好成绩后显示。",
    target: "目标累计 GPA", needNone: "把想倒推的课留成“还不确定”。", needReached: "剩下的课无论拿什么成绩都能达到。",
    needImpossible: "这学期达不到：剩下的课全拿 A，累计也只到 {best}。", needed: "剩下的 {n} 学分平均要到 {avg}，相当于每门至少 {grade}。",
    badGpa: "请填 0 到 4 之间的 GPA。", badCredits: "还要填上学分，这个 GPA 才能算进去。",
    rules: "UMD 的算法：A+ 和 A 是 4.0，A- 3.7，B+ 3.3，B 3.0，B- 2.7，C+ 2.3，C 2.0，C- 1.7，D+ 1.3，D 1.0，D- 0.7，F 0。P、S、W 和转学分不计入。重修可能替换旧成绩，这里没有计算。", catalog: "官方规则",
  },
} as const;

const CATALOG = "https://academiccatalog.umd.edu/undergraduate/registration-academic-requirements-regulations/academic-records-regulations/";
const EMPTY: SavedGpa = { current: "", credits: "", target: "", courses: [] };
const field = "mt-1 w-full rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm text-[#1f1f1f]";

export default function GpaPage() {
  const [language, setLanguage] = useState<Language>("en");
  useDocumentLanguage(language);
  const [form, setForm] = useState<SavedGpa>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  // Where the courses can be filled from: the saved week, else the term's plan.
  const [source, setSource] = useState<{ name: string | null; term: string; courses: GpaCourse[] } | null>(null);
  const [averages, setAverages] = useState<Record<string, number | null>>({});
  const t = copy[language];

  useEffect(() => {
    // Read after the first render, so the server and client HTML match.
    const state = readSavedState();
    const weeks = readMyWeeks();
    const weekTerm = pickWeekTerm(weeks);
    const week = weekTerm ? weeks[weekTerm] : undefined;
    const fromWeek = week ? weekCredits(week).courses.map((course) => ({ id: course.courseId, credits: course.credits ?? 0, grade: "" as const })) : [];
    const fromPlan = (state.term ? state.plans[state.term] ?? [] : []).map((course) => ({ id: course.courseId, credits: 0, grade: "" as const }));
    const saved = readGpa();
    /* eslint-disable react-hooks/set-state-in-effect */
    setLanguage(readLanguage(state));
    if (fromWeek.length) setSource({ name: "week", term: weekTerm!, courses: fromWeek });
    else if (fromPlan.length) setSource({ name: null, term: state.term!, courses: fromPlan });
    if (saved) setForm(saved);
    setLoaded(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  useEffect(() => { if (loaded) writeGpa(form); }, [form, loaded]);

  // What past students averaged in each course, once its code is complete.
  const codes = [...new Set(form.courses.map((course) => course.id).filter((id) => /^[A-Z]{4}\d{3}[A-Z]{0,2}$/.test(id)))].sort().join(",");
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

  const change = (patch: Partial<SavedGpa>) => setForm((current) => ({ ...current, ...patch }));
  const changeCourse = (index: number, patch: Partial<GpaCourse>) => {
    if (patch.grade) countUse("gpa");
    setForm((current) => ({ ...current, courses: current.courses.map((course, at) => at === index ? { ...course, ...patch } : course) }));
  };
  const fill = async () => {
    if (!source) return;
    const kept = new Map(form.courses.map((course) => [course.id, course]));
    const courses = source.courses.slice(0, MAX_GPA_COURSES).map((course) => ({ ...course, credits: course.credits || kept.get(course.id)?.credits || 0, grade: kept.get(course.id)?.grade ?? "" as const }));
    change({ courses });
    // A plan keeps no credits, so they are read from the course itself.
    for (const course of courses.filter((item) => !item.credits)) {
      void fetch(`/api/course?id=${encodeURIComponent(course.id)}&term=${encodeURIComponent(source.term)}`)
        .then((response) => response.ok ? response.json() as Promise<{ course?: { credits?: unknown } }> : null)
        .then((body) => {
          const credits = Number(body?.course?.credits);
          if (credits > 0 && credits <= 20) setForm((current) => ({ ...current, courses: current.courses.map((item) => item.id === course.id && !item.credits ? { ...item, credits } : item) }));
        }).catch(() => undefined);
    }
  };

  const number = (value: string) => value.trim() === "" || !Number.isFinite(Number(value)) ? null : Number(value);
  const current = number(form.current), currentCredits = number(form.credits), target = number(form.target);
  const badCurrent = current !== null && current > 4, badTarget = target !== null && target > 4;
  const before = current !== null && !badCurrent && currentCredits ? { gpa: current, credits: currentCredits } : { gpa: null, credits: 0 };
  const term = termGpa(form.courses);
  const total = combinedGpa(before, term);
  const need = target !== null && !badTarget ? neededAverage(target, before, form.courses) : null;
  const needText = !need ? "" : need.state === "none" ? t.needNone : need.state === "reached" ? t.needReached
    : need.state === "impossible" ? t.needImpossible.replace("{best}", showGpa(need.best))
    : t.needed.replace("{n}", String(need.credits)).replace("{avg}", (Math.ceil(need.average * 100 - 1e-6) / 100).toFixed(2)).replace("{grade}", need.grade);
  const decimal = (value: string) => value.replace(",", ".").replace(/[^\d.]/g, "").slice(0, 6);

  return <main lang={language} className="tool-page gpa">
    <SiteHeader language={language} onLanguage={() => { const next = language === "en" ? "zh" : "en"; setLanguage(next); writeSavedState({ language: next }); }} current="gpa" />
    <div className="mx-auto max-w-[76rem] px-5 pb-16 pt-8 sm:px-8">
      <ToolHeading icon="chart" label={t.label} title={t.title} action={["/plan", t.action]}>{t.lead}</ToolHeading>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <section className="tool-panel">
            <h2>{t.courses}</h2>
            {source && <button type="button" onClick={() => void fill()} className="mt-3 rounded-lg border border-[#8c8c8c] px-3 py-2 text-xs font-semibold text-[#404040] hover:bg-[#eeeeee]">{t.fill.replace("{term}", source.name ? formatTermName(source.term, language) : t.fillPlan)}</button>}
            {form.courses.length > 0 && <ul className="mt-3 space-y-2">{form.courses.map((course, index) => {
              const name = course.id || t.unnamed.replace("{n}", String(index + 1));
              const past = averages[course.id];
              return <li key={index} className="grid grid-cols-[minmax(0,1fr)_4.5rem_2.25rem] items-end gap-2 rounded-lg border border-[#e2e2e2] p-3 sm:grid-cols-[minmax(0,1fr)_5rem_10rem_2.25rem]">
                <label className="text-xs font-medium text-[#595959]">{t.course}{typeof past === "number" && <span className="font-normal"> · {t.past.replace("{g}", past.toFixed(2))}</span>}<input value={course.id} maxLength={40} placeholder="CMSC132" autoComplete="off" onChange={(event) => changeCourse(index, { id: event.target.value.toUpperCase() })} className={field} /></label>
                <label className="text-xs font-medium text-[#595959]">{t.creditsShort}<input type="number" min={0} max={20} step={1} inputMode="numeric" value={course.credits || ""} onChange={(event) => changeCourse(index, { credits: Math.min(20, Math.max(0, Number(event.target.value) || 0)) })} className={field} /></label>
                <label className="order-last col-span-3 text-xs font-medium text-[#595959] sm:order-none sm:col-span-1">{t.grade}<select value={course.grade} onChange={(event) => changeCourse(index, { grade: event.target.value as Grade | "" })} className={field}><option value="">{t.undecided}</option>{GRADES.map((grade) => <option key={grade}>{grade}</option>)}</select></label>
                <button type="button" aria-label={t.remove.replace("{id}", name)} onClick={() => change({ courses: form.courses.filter((_, at) => at !== index) })} className="h-9 rounded-lg text-[#595959] hover:bg-[#eeeeee]">✕</button>
              </li>;
            })}</ul>}
            {form.courses.length < MAX_GPA_COURSES && <button type="button" onClick={() => change({ courses: [...form.courses, { id: "", credits: 3, grade: "" }] })} className="mt-3 block text-sm font-semibold text-[#c4122a] hover:underline">+ {t.add}</button>}
          </section>
          <section className="tool-panel">
            <h2>{t.before}</h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="text-xs font-medium text-[#595959]">{t.current}<input inputMode="decimal" value={form.current} placeholder="3.250" aria-invalid={badCurrent} onChange={(event) => change({ current: decimal(event.target.value) })} className={field} /></label>
              <label className="text-xs font-medium text-[#595959]">{t.credits}<input inputMode="decimal" value={form.credits} placeholder="30" onChange={(event) => change({ credits: decimal(event.target.value) })} className={field} /></label>
            </div>
            {badCurrent ? <p role="alert" className="mt-2 text-xs text-[#a50f22]">{t.badGpa}</p> : current !== null && !currentCredits ? <p role="status" className="mt-2 text-xs text-[#665000]">{t.badCredits}</p> : null}
            <p className="mt-2 text-xs leading-5 text-[#595959]">{t.creditsHint}</p>
          </section>
        </div>
        <section className="tool-panel" aria-live="polite">
          <h2>{t.results}</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            {([[t.term, term.gpa], [t.total, term.gpa === null ? null : total.gpa]] as const).map(([label, value]) => <div key={label} className="rounded-lg bg-[#f5f5f5] p-3"><dt className="text-xs text-[#595959]">{label}</dt><dd className="mt-1 text-3xl font-semibold tabular-nums">{value === null ? "—" : showGpa(value)}</dd></div>)}
          </dl>
          <p className="mt-2 text-xs text-[#595959]">{term.credits ? t.counted.replace("{n}", String(term.credits)) : t.none}</p>
          <label className="mt-5 block text-sm font-semibold">{t.target}<input inputMode="decimal" value={form.target} placeholder="3.5" aria-invalid={badTarget} onChange={(event) => change({ target: decimal(event.target.value) })} className={field + " font-normal"} /></label>
          {badTarget ? <p role="alert" className="mt-2 text-xs text-[#a50f22]">{t.badGpa}</p> : needText && <p className={`mt-2 rounded-lg px-3 py-2 text-sm leading-6 ${need?.state === "impossible" ? "bg-[#fff8d9] text-[#665000]" : "bg-[#f5f5f5] text-[#404040]"}`}>{needText}</p>}
        </section>
      </div>
      <p className="mt-5 max-w-4xl text-xs leading-5 text-[#595959]">{t.rules} <a href={CATALOG} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#c4122a] hover:underline">{t.catalog} ↗</a></p>
    </div>
  </main>;
}
