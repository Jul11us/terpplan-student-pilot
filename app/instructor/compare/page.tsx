"use client";

// Two to four instructors side by side: rating, the grades they give, how many students withdraw, and what
// reviews keep saying. Each instructor is the planner's hover card plus two numbers made for comparing
// (/api/professor-compare); which number leads each row, and when it is not fair to say, is worked out in
// lib/professor-compare. It starts from a course: type one and the instructors teaching it this term, and
// those who taught it before, are offered to pick from; an instructor can also be added by name.
// The chosen names live in the address (?p=…&p=…&course=…), so a comparison can be linked to and shared.

import { useEffect, useRef, useState } from "react";
import { ToolHeading } from "@/app/components/tool-heading";
import { SiteHeader } from "@/app/components/site-header";
import { BAND_COLORS } from "@/app/components/professor-card";
import ReviewThemes from "@/app/components/review-themes";
import { useCourseInstructors } from "@/app/components/use-course-instructors";
import { useCourseMatches } from "@/app/components/use-course-matches";
import { useInstructorNames } from "@/app/components/use-instructor-names";
import { useDocumentLanguage } from "@/lib/document-language";
import { creditsLabel } from "@/lib/plan-credits";
import { MAX_COMPARE, MIN_REVIEWS, MIN_STUDENTS, PRIOR_REVIEWS, compareCourse, compareHref, compareNames, compareProfessors, leniencyPending, type CompareCard, type CompareMetric, type Leniency } from "@/lib/professor-compare";
import { normalizeProfessorName } from "@/lib/professor-name";
import { readLanguage, writeSavedState } from "@/lib/saved-state";
import { formatTermName } from "@/lib/seat-trends";

type Language = "en" | "zh";

const copy = {
  en: {
    title: "Compare instructors", intro: "Same course, different instructors? Type the course, pick two to four of the people who teach it, and see them side by side: their PlanetTerp rating, the grades they give, how many students withdraw, and what reviews keep saying.",
    chosen: "Comparing", remove: "Remove {name}", addLabel: "Or add an instructor by name", addPlaceholder: "Type a name, e.g. Kauffman", searching: "Searching…", none: "No instructor on PlanetTerp matches that name.", more: "More instructors match; type more of the name.",
    add: "Add", added: "Added", full: "Four instructors is the most that fit side by side. Remove one to add another.",
    courseLabel: "Start with a course", coursePlaceholder: "Course code or name, e.g. CMSC131 or organic chemistry", courseNone: "No course matches that. Try the course code, such as CMSC131.", courseClear: "Clear",
    empty: "Type a course and tap the instructors to compare, or add them by name. With a course chosen, grades are counted in that course only.",
    one: "Add one more instructor to compare.",
    standsOut: "What stands out", nothing: "Nothing separates them clearly: the numbers are close, or there is too little data to say.",
    lead: { adjusted: "Highest rated", gpa: "Highest average GPA", leniency: "Most generous for the same courses", aShare: "Most As", withdrawRate: "Fewest withdrawals" },
    table: "Side by side", metric: "Measure",
    rows: { rating: "PlanetTerp rating", adjusted: "Rating, adjusted for review count", reviews: "Reviews", gpa: "Average GPA given", leniency: "GPA vs. others teaching the same courses", aShare: "Share of As", withdrawRate: "Withdrew" },
    highest: "Highest", lowest: "Lowest", loosest: "Most generous", close: "Too close to call", thin: "Little data",
    leniencyBasis: "{c} courses · {n} students", leniencyPartial: "{p}% of their students",
    adjustedNote: `Adjusted rating: each instructor's average is combined with ${PRIOR_REVIEWS} imaginary reviews at the average across all instructors ({prior}). The fewer real reviews, the closer it stays to that average, so a 5.0 from two reviews does not outrank a 4.5 from two hundred. This is the row that decides who is rated highest.`,
    leniencyNote: "GPA vs. others: how far this instructor's students averaged above (+) or below (−) the students of other instructors of the same course, across the instructor's largest courses and weighted by their students in each. It does not depend on which courses someone teaches, so instructors of different courses can be compared.",
    teachingNow: "Teaching it in {term}", teachingLoading: "Looking up who teaches {course}…", teachingNone: "No instructor is listed for {term} yet.", sectionsUnread: "The {term} sections could not be read just now.", teachingFailed: "{course} could not be looked up. You can still add instructors by name.",
    taughtBefore: "Taught it before", taughtBeforeHint: "most recent first, with the last term they taught it",
    addAll: "Add all", addTop: "Add the top {n}", courseGpa: "GPA {g}", coursePage: "Prerequisites, what it unlocks and more",
    thinReviews: `Fewer than ${MIN_REVIEWS} reviews, so this average can swing a lot.`, thinGrades: `Fewer than ${MIN_STUDENTS} graded students, so these numbers can swing a lot.`,
    loading: "Loading…", working: "Working it out…", failed: "Could not be loaded.", retry: "Try again", unmatched: "Not on PlanetTerp under this name.",
    scopeCourse: "Grades: {course} only, all past terms.", scopeAll: "Grades: across all the courses each instructor has taught.",
    scopeNoCourse: "None of them has grades in {course} on PlanetTerp yet, so the grades shown are across all the courses each has taught.",
    scopeMixed: "Not everyone has grades in {course}, so some grade numbers are for {course} and others for all of an instructor's courses. Those are different questions, so no grade row names a highest.",
    inCourse: "in {course}", allCourses: "all courses",
    grades: "Grades given", students: "{n} students", semesters: "{n} semesters", noGrades: "No grade data on PlanetTerp yet.",
    said: "What students wrote", noComments: "No usable comments yet.",
    sections: "Their sections this term →", source: "Full profile on PlanetTerp",
    note: "Ratings and comments are student submissions on PlanetTerp; grades are UMD's historical grade data from PlanetTerp. A higher average GPA does not mean better teaching, and past grades are not a promise about this term.",
  },
  zh: {
    title: "教授对比", intro: "同一门课好几位老师，选谁？输入课程，从教这门课的老师里挑两到四位，放在一起审一审：PlanetTerp 评分、给分、退课率，还有评价里反复提到的事。",
    chosen: "正在对比", remove: "移除 {name}", addLabel: "或者按名字添加老师", addPlaceholder: "输入名字，例如 Kauffman", searching: "正在搜索…", none: "PlanetTerp 上没有找到这个名字的老师。", more: "还有更多老师符合，请输入更完整的名字。",
    add: "添加", added: "已添加", full: "最多并排对比四位老师。先移除一位，再添加别的。",
    courseLabel: "先输入课程", coursePlaceholder: "课号或课名，例如 CMSC131 或 organic chemistry", courseNone: "没有找到这门课。试试课号，例如 CMSC131。", courseClear: "清除",
    empty: "输入课程后点老师的名字加入对比，也可以按名字添加。选了课程，给分就只算这门课。",
    one: "再添加一位老师就可以对比了。",
    standsOut: "审下来的结果", nothing: "这几位分不出明显高下：数字很接近，或者数据太少，不好下结论。",
    lead: { adjusted: "评分最高", gpa: "平均给分最高", leniency: "比同课老师给分更松", aShare: "给 A 最多", withdrawRate: "退课最少" },
    table: "并排看", metric: "项目",
    rows: { rating: "PlanetTerp 评分", adjusted: "修正后评分", reviews: "评价数", gpa: "平均给分 GPA", leniency: "给分宽松度（比同课其他老师）", aShare: "A 的比例", withdrawRate: "退课比例" },
    highest: "最高", lowest: "最低", loosest: "最松", close: "差距很小", thin: "数据少",
    leniencyBasis: "{c} 门课 · {n} 名学生", leniencyPartial: "占其学生的 {p}%",
    adjustedNote: `修正后评分：把每位老师的平均分，和 ${PRIOR_REVIEWS} 条全校平均水平（{prior}）的评价合在一起算。真实评价越少，就越靠近全校平均，所以两条评价的 5.0 不会排在两百条评价的 4.5 前面。"评分最高"看的是这一行。`,
    leniencyNote: "给分宽松度：这位老师的学生平均 GPA，比同一门课其他老师的学生高（+）或低（−）多少。取这位老师学生最多的几门课，按每门课的学生人数加权。它不受教哪些课影响，所以教不同课的老师也能比。",
    teachingNow: "{term} 任课老师", teachingLoading: "正在查谁教 {course}…", teachingNone: "{term} 还没有列出任课老师。", sectionsUnread: "暂时读不到 {term} 的班次。", teachingFailed: "暂时查不到 {course}，仍然可以按名字添加老师。",
    taughtBefore: "以前教过这门课", taughtBeforeHint: "按最近一次教的学期排列",
    addAll: "全部加入", addTop: "加入评分最高的 {n} 位", courseGpa: "GPA {g}", coursePage: "先修、能解锁的课等课程信息",
    thinReviews: `评价不到 ${MIN_REVIEWS} 条，平均分波动会很大。`, thinGrades: `有成绩的学生不到 ${MIN_STUDENTS} 人，这些数字波动会很大。`,
    loading: "正在加载…", working: "正在计算…", failed: "暂时无法加载。", retry: "重试", unmatched: "PlanetTerp 上没有这个名字的老师。",
    scopeCourse: "给分数据：只算 {course}，过去所有学期。", scopeAll: "给分数据：每位老师教过的所有课程。",
    scopeNoCourse: "PlanetTerp 上还没有这几位老师 {course} 的成绩，所以显示的是每位老师所有课程的给分。",
    scopeMixed: "不是每位老师都有 {course} 的成绩，所以有的给分数据是 {course} 的，有的是这位老师所有课程的。这两种数字不能直接比，所以给分这几行不标最高。",
    inCourse: "{course}", allCourses: "所有课程",
    grades: "给分分布", students: "{n} 名学生", semesters: "{n} 个学期", noGrades: "PlanetTerp 暂无这位老师的成绩数据。",
    said: "学生怎么说", noComments: "暂无可展示的评论。",
    sections: "这学期的班次 →", source: "在 PlanetTerp 查看完整主页",
    note: "评分与评论来自 PlanetTerp 学生投稿，给分来自 PlanetTerp 上的 UMD 历史成绩。给分高不等于教得好，过去的给分也不代表本学期。",
  },
} as const;

const cardKey = (name: string, courseId: string) => `${normalizeProfessorName(name)}|${courseId}`;

// One instructor's card, without the grading comparison: that takes a request per course they teach and is
// asked for separately, so the rest of the column does not wait for it. A failure comes back as a card too,
// so its column can say so and offer a retry.
function fetchCard(name: string, courseId: string): Promise<CompareCard> {
  const params = new URLSearchParams({ name, part: "card" });
  if (courseId) params.set("course", courseId);
  return fetch(`/api/professor-compare?${params}`)
    .then(async (response) => { const payload = await response.json() as CompareCard; if (!response.ok) throw new Error("card"); return payload; })
    .catch(() => ({ name, matched: false, status: "failed", averageRating: null, reviewCount: null, sourceUrl: null, highlights: [], gpa: null, grades: null, courseId: courseId || null }));
}

// How the instructor grades next to others teaching the same courses; null when there is nothing to compare
// or it could not be worked out this time. `name` is PlanetTerp's spelling, from the card.
function fetchLeniency(name: string): Promise<Leniency | null> {
  return fetch(`/api/professor-compare?${new URLSearchParams({ name, part: "leniency" })}`)
    .then(async (response) => response.ok ? ((await response.json()) as { leniency?: Leniency | null }).leniency ?? null : null)
    .catch(() => null);
}

// The measure names stay in view while a phone scrolls the table sideways through four instructors.
const FIRST_COLUMN = "sticky left-0 z-10 bg-white px-3 py-3 text-xs font-medium sm:px-4";

const format: Record<CompareMetric, (value: number) => string> = {
  rating: (value) => `${value.toFixed(2)} / 5`,
  adjusted: (value) => `${value.toFixed(2)} / 5`,
  reviews: (value) => value.toLocaleString("en-US"),
  gpa: (value) => value.toFixed(2),
  // Signed, with a real minus sign: the row is a difference, not a GPA.
  leniency: (value) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(2)}`,
  aShare: (value) => `${value}%`,
  withdrawRate: (value) => `${value}%`,
};

export default function CompareInstructorsPage() {
  const [language, setLanguage] = useState<Language>("en");
  const [pin,setPin]=useState("");
  const [peer,setPeer]=useState("");
  useDocumentLanguage(language);
  // null until the address has been read, so nothing is fetched or written back before that.
  const [picked, setPicked] = useState<string[] | null>(null);
  const [courseText, setCourseText] = useState("");
  const [text, setText] = useState("");
  const [cards, setCards] = useState<Record<string, CompareCard>>({});
  const requested = useRef(new Set<string>());
  const search = useInstructorNames(text);
  const course = compareCourse(courseText);
  const t = copy[language];

  useEffect(() => {
    const start = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      setLanguage(readLanguage());
      setCourseText(compareCourse(params.get("course") ?? ""));
      setPicked(compareNames(params.getAll("p")));
    }, 0);
    return () => window.clearTimeout(start);
  }, []);

  // The card first, then its grading comparison into the same column.
  const load = (name: string, courseId: string) => {
    const key = cardKey(name, courseId);
    void fetchCard(name, courseId).then((card) => {
      setCards((current) => ({ ...current, [key]: card }));
      // (An answer that already holds the comparison needs no second request.)
      if (!card.matched || card.leniency !== undefined) return;
      void fetchLeniency(card.name).then((leniency) => setCards((current) => current[key] === card ? { ...current, [key]: { ...card, leniency } } : current));
    });
  };

  const retry = (name: string) => {
    const key = cardKey(name, course);
    setCards((current) => { const next = { ...current }; delete next[key]; return next; });
    load(name, course);
  };

  useEffect(() => {
    if (!picked) return;
    window.history.replaceState(null, "", compareHref(picked, course));
    for (const name of picked) {
      const key = cardKey(name, course);
      // Asked for once per instructor and course, however often the list changes around it.
      if (requested.current.has(key)) continue;
      requested.current.add(key);
      load(name, course);
    }
  }, [picked, course]);

  const switchLanguage = () => { const next = language === "en" ? "zh" : "en"; setLanguage(next); writeSavedState({ language: next }); };
  const names = picked ?? [];
  const has = (name: string) => names.some((item) => normalizeProfessorName(item) === normalizeProfessorName(name));
  const add = (name: string) => { setPicked(compareNames([...names, name])); setText(""); };
  const remove = (name: string) => setPicked(names.filter((item) => item !== name));

  const shown = names.map((name) => cards[cardKey(name, course)] ?? null);
  // While a grading comparison is still on its way, that row is shown without a lead.
  const base=names.includes(pin)?pin:names[0];
  const other=names.find(n=>n===peer && n!==base) ?? names.find(n=>n!==base);
  const visibleColumns=pin && names.includes(pin) && names.length>2 && other ? [names.indexOf(base),names.indexOf(other)] : names.map((_,i)=>i);
  const paired=visibleColumns.length<names.length;
  const visibleCards=visibleColumns.map(i=>shown[i]);
  const pending = leniencyPending(visibleCards);
  const ranked = compareProfessors(visibleCards);
  const comparison = pending ? { ...ranked, rows: ranked.rows.map((row) => row.metric === "leniency" ? { ...row, close: false, cells: row.cells.map((cell) => ({ ...cell, lead: false })) } : row) } : ranked;
  const display = (index: number) => shown[index]?.matched ? shown[index]!.name : names[index];
  const leads = comparison.rows.flatMap((row) => row.metric === "reviews" || row.metric === "rating" ? [] : row.cells.flatMap((cell, index) => cell.lead ? [{ metric: row.metric as Exclude<CompareMetric, "reviews" | "rating">, index }] : []));
  const prior = shown.find((card) => typeof card?.ratingPrior === "number")?.ratingPrior;
  const teaching = useCourseInstructors(course);
  const matches = useCourseMatches(courseText);
  const addAll = (people: string[]) => setPicked(compareNames([...names, ...people]));
  const allIn = visibleCards.every(Boolean) && !pending;
  const scopeNote = !course ? (comparison.gradeScope ? t.scopeAll : "") : comparison.gradeScope === "course" ? t.scopeCourse : comparison.gradeScope === "all" ? t.scopeNoCourse : comparison.gradeScope === "mixed" ? t.scopeMixed : "";
  const scopeLabel = (scope: "course" | "all") => scope === "course" ? t.inCourse.replace("{course}", course) : t.allCourses;
  const columns = visibleCards.length >= 4 ? "lg:grid-cols-4" : visibleCards.length === 3 ? "lg:grid-cols-3" : "";

  return <main lang={language} className="tool-page compare">
    <SiteHeader language={language} onLanguage={switchLanguage} current="compare" />
    <div className="mx-auto max-w-[76rem] px-5 pb-12 pt-6 sm:px-8">
      <ToolHeading icon="people" label="PlanetTerp" title={t.title} action={["/instructor", language === "zh" ? "查找老师" : "Find an instructor"]}>{t.intro}</ToolHeading>

      <section className="mt-5 rounded-2xl border border-[#e2e2e2] bg-[#fafafa] p-5">
        {names.length > 0 && <div className="mb-4">
          <h2 className="text-xs font-semibold tracking-wide text-[#595959]">{t.chosen}</h2>
          <ul className="mt-2 flex flex-wrap gap-2">{names.map((name, index) => <li key={name} className="inline-flex items-center gap-1 rounded-full border border-[#d4d4d4] bg-[#eeeeee] py-1 pl-3 pr-1 text-sm font-medium text-[#404040]">
            {display(index)}
            <button type="button" onClick={() => remove(name)} aria-label={t.remove.replace("{name}", display(index))} className="grid h-6 w-6 place-items-center rounded-full text-[#595959] hover:bg-white hover:text-[#a50f22]"><span aria-hidden="true">×</span></button>
          </li>)}</ul>
        </div>}

        {/* The course comes first: most students arrive knowing the course, not the instructors' names. */}
        <label htmlFor="compare-course" className="block text-xs font-semibold text-[#595959]">{t.courseLabel}</label>
        <div className="mt-1.5 flex gap-2">
          <input id="compare-course" value={courseText} onChange={(event) => setCourseText(event.target.value)} placeholder={t.coursePlaceholder} autoComplete="off" spellCheck={false} maxLength={60} className="w-full min-w-0 rounded-xl border border-[#d4d4d4] bg-white px-4 py-3 text-sm text-[#1f1f1f] outline-none focus:border-[#c4122a] focus:ring-2 focus:ring-[#c4122a]/30" />
          {courseText && <button type="button" onClick={() => setCourseText("")} className="shrink-0 rounded-xl border border-[#d4d4d4] px-3 text-xs font-medium text-[#595959] hover:bg-white">{t.courseClear}</button>}
        </div>
        <div aria-live="polite">
          {matches.searching && <p className="mt-2 text-xs text-[#595959]">{t.searching}</p>}
          {matches.found && (matches.found.length
            ? <ul className="mt-2 divide-y divide-[#eeeeee] rounded-xl border border-[#e2e2e2] bg-white">{matches.found.map((item) => <li key={item.course_id}>
              <button type="button" onClick={() => setCourseText(item.course_id)} className="flex min-h-11 w-full flex-wrap items-baseline gap-x-2 px-4 py-2 text-left text-sm text-[#404040] hover:text-[#c4122a]"><span className="font-semibold">{item.course_id}</span><span className="min-w-0 flex-1 text-[#595959]">{item.name}</span>{item.credits ? <span className="text-xs text-[#595959]">{creditsLabel(item.credits, language)}</span> : null}</button>
            </li>)}</ul>
            : <p className="mt-2 text-xs text-[#595959]">{t.courseNone}</p>)}
        </div>

        {course && <div className="mt-3" aria-live="polite">
          {!teaching ? <p className="text-xs text-[#595959]">{t.teachingLoading.replace("{course}", course)}</p>
            : teaching === "failed" ? <p className="text-xs leading-5 text-[#595959]">{t.teachingFailed.replace("{course}", course)}</p>
            : <>
              <p className="text-sm font-semibold text-[#1f1f1f]"><a href={`/course/${course}`} title={t.coursePage} className="underline decoration-[#d4d4d4] underline-offset-2 hover:text-[#c4122a]">{course}</a>{teaching.title ? <span className="font-normal text-[#595959]"> · {teaching.title}</span> : null}{teaching.credits ? <span className="ml-2 whitespace-nowrap rounded-full bg-[#eeeeee] px-2 py-0.5 align-middle text-xs font-medium text-[#595959]">{creditsLabel(teaching.credits, language)}</span> : null}</p>
              {(() => {
                const now = teaching.people.filter((person) => person.teaching), before = teaching.people.filter((person) => !person.teaching);
                const term = formatTermName(teaching.term, language);
                // The list is best rated first, so when not everyone fits, the ones added are the top of it.
                const waiting = now.filter((person) => !has(person.name)).length, room = MAX_COMPARE - names.length;
                const chips = (people: typeof now) => <ul className="mt-2 flex flex-wrap gap-2">{people.map((person) => {
                  const chosen = has(person.name);
                  const facts = [person.rating !== null ? `★ ${person.rating.toFixed(2)}` : null, person.gpa !== null ? t.courseGpa.replace("{g}", person.gpa.toFixed(2)) : null, !person.teaching && person.latest ? formatTermName(person.latest, language) : null].filter(Boolean).join(" · ");
                  return <li key={person.name}><button type="button" onClick={() => add(person.name)} disabled={chosen || names.length >= MAX_COMPARE} aria-pressed={chosen} className={`rounded-full border px-3 py-1.5 text-left text-xs ${chosen ? "border-[#d4d4d4] bg-[#eeeeee] font-medium text-[#404040]" : "border-[#d4d4d4] bg-white text-[#404040] hover:border-[#c4122a] disabled:cursor-not-allowed disabled:opacity-60"}`}>
                    <span className="font-medium">{chosen ? "✓ " : "+ "}{person.name}</span>{facts ? <span className="ml-1.5 text-[#595959]">{facts}</span> : null}
                  </button></li>;
                })}</ul>;
                return <>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold text-[#595959]">{t.teachingNow.replace("{term}", term)}</h2>
                    {room > 0 && waiting > 0 && <button type="button" onClick={() => addAll(now.map((person) => person.name))} className="rounded-lg border border-[#8c8c8c] px-2.5 py-1 text-xs font-semibold text-[#404040] hover:bg-[#eeeeee]">{waiting > room ? t.addTop.replace("{n}", String(room)) : t.addAll}</button>}
                  </div>
                  {now.length ? chips(now) : <p className="mt-1.5 text-xs leading-5 text-[#595959]">{(teaching.sectionsRead ? t.teachingNone : t.sectionsUnread).replace("{term}", term)}</p>}
                  {before.length > 0 && <>
                    <h2 className="mt-4 text-xs font-semibold text-[#595959]">{t.taughtBefore}<span className="ml-1.5 font-normal text-[#595959]">{t.taughtBeforeHint}</span></h2>
                    {chips(before)}
                  </>}
                </>;
              })()}
            </>}
        </div>}

        <div className="mt-4 border-t border-[#eeeeee] pt-4">
          <label htmlFor="compare-add" className="block text-xs font-semibold text-[#595959]">{t.addLabel}</label>
          {names.length >= MAX_COMPARE
            ? <p className="mt-1.5 text-xs leading-5 text-[#595959]">{t.full}</p>
            : <>
              <input id="compare-add" value={text} onChange={(event) => setText(event.target.value)} placeholder={t.addPlaceholder} autoComplete="off" className="mt-1.5 w-full rounded-xl border border-[#d4d4d4] bg-white px-4 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#c4122a] focus:ring-2 focus:ring-[#c4122a]/30 sm:max-w-md" />
              <div aria-live="polite">
                {search.searching && <p className="mt-2 text-xs text-[#595959]">{t.searching}</p>}
                {search.found && (search.found.names.length
                  ? <ul className="mt-2 divide-y divide-[#eeeeee] rounded-xl border border-[#e2e2e2] bg-white sm:max-w-md">{search.found.names.map((name) => <li key={name}>
                    <button type="button" onClick={() => add(name)} disabled={has(name)} className="flex min-h-11 w-full items-center justify-between gap-3 px-4 text-left text-sm font-medium text-[#404040] hover:text-[#c4122a] disabled:cursor-default disabled:text-[#595959]">{name}<span className="text-xs font-semibold">{has(name) ? t.added : `+ ${t.add}`}</span></button>
                  </li>)}</ul>
                  : <p className="mt-2 text-xs text-[#595959]">{t.none}</p>)}
                {search.found?.more && <p className="mt-2 text-xs text-[#595959]">{t.more}</p>}
              </div>
            </>}
        </div>
        {picked && names.length < 2 && <p className="mt-4 rounded-xl bg-[#eeeeee] p-3 text-sm leading-6 text-[#595959]">{names.length ? t.one : t.empty}</p>}
      </section>

      {names.length > 0 && <>
        {names.length > 1 && allIn && <section className="mt-6">
          <h2 className="text-xs font-semibold tracking-wide text-[#595959]">{t.standsOut}</h2>
          {leads.length
            ? <ul className="mt-2 flex flex-wrap gap-2">{leads.map((item) => <li key={item.metric} className="rounded-xl border border-[#d4d4d4] bg-white px-3 py-2 text-sm"><span className="text-xs text-[#595959]">{t.lead[item.metric]}</span><span className="block font-semibold text-[#404040]">{display(visibleColumns[item.index])}</span></li>)}</ul>
            : <p className="mt-2 text-sm leading-6 text-[#595959]">{t.nothing}</p>}
        </section>}

        <section className="mt-6">
          <h2 className="text-xs font-semibold tracking-wide text-[#595959]">{t.table}</h2>
          {names.length>1 && <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span>{paired ? (language==="zh"?"正在对比两位老师":"Comparing a pair") : names.length+(language==="zh"?" 位老师 · 可左右滑动":" instructors · Swipe to compare")}</span>
            {names.length>2 && <><button className="min-h-11 rounded-lg border px-3" onClick={()=>{setPin(pin && names.includes(pin) ? "" : names[0]);setPeer("");}}>{pin && names.includes(pin)?(language==="zh"?"查看全部":"Show all"):(language==="zh"?"固定一位对比":"Pin a pair")}</button>
            {pin && names.includes(pin) && <div className="grid w-full min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
              <label>{language==="zh"?"固定老师":"Pinned"}<select className="block h-11 w-full min-w-0 rounded-lg border bg-white px-2 text-base" value={base} onChange={e=>{setPeer(other===e.target.value?base:other??"");setPin(e.target.value);}}>{names.map((n,i)=><option key={n} value={n}>{display(i)}</option>)}</select></label>
              <label>{language==="zh"?"对比老师":"Compare"}<select className="block h-11 w-full min-w-0 rounded-lg border bg-white px-2 text-base" value={other} onChange={e=>setPeer(e.target.value)}>{names.map((n,i)=>n!==base&&<option key={n} value={n}>{display(i)}</option>)}</select></label>
              <p className="col-span-full text-xs">{language==="zh"?"下方表格、给分和评价只对比这两位，最高和最低也在两人之间计算。":"Ratings, grades, reviews and highlights compare this pair only."}</p>
            </div>}</>}
          </div>}
          <div key={pin+other} className="mt-2 overflow-x-auto rounded-2xl border border-[#e2e2e2] bg-white">
            <table className={"w-full border-collapse text-left text-sm "+(paired ? "table-fixed [&_th]:min-w-0 [&_td]:px-1 [&_th]:px-1 [&_th]:w-auto [&_td]:[overflow-wrap:anywhere] [&_th]:[overflow-wrap:anywhere]" : "")}>
              <thead><tr className="border-b border-[#eeeeee] align-top">
                <th scope="col" className={`${FIRST_COLUMN} w-[7.5rem] min-w-[7.5rem] text-[#595959] sm:w-44`}>{t.metric}</th>
                {visibleColumns.map(index => {
                  const name=names[index];
                  const card = shown[index];
                  return <th key={name} scope="col" className="min-w-[8rem] px-3 py-3 font-semibold text-[#1f1f1f] sm:px-4">
                    {display(index)}
                    {!card && <span className="mt-0.5 block text-xs font-normal text-[#595959]">{t.loading}</span>}
                    {card?.status === "failed" && <span className="mt-0.5 block text-xs font-normal text-[#a50f22]">{t.failed} <button type="button" onClick={() => retry(name)} className="font-semibold underline underline-offset-2">{t.retry}</button></span>}
                    {card && card.status !== "failed" && !card.matched && <span className="mt-0.5 block text-xs font-normal text-[#595959]">{t.unmatched}</span>}
                  </th>;
                })}
              </tr></thead>
              <tbody>{comparison.rows.map((row) => <tr key={row.metric} className="border-b border-[#eeeeee] align-top last:border-0">
                <th scope="row" className={`${FIRST_COLUMN} text-[#595959]`}>{t.rows[row.metric]}{row.close && <span className="mt-0.5 block font-normal text-[#595959]">{t.close}</span>}</th>
                {visibleColumns.map((index,position) => {
                  const cell=row.cells[position];
                  const card = shown[index];
                  const scope = course && row.metric === "gpa" ? card?.gpa?.scope : undefined;
                  const basis = row.metric === "leniency" && cell.value !== null ? card?.leniency : undefined;
                  return <td key={names[index]} className={`px-3 py-3 sm:px-4 ${cell.lead ? "bg-[#f5f5f5]" : ""}`}>
                    {cell.value === null ? (row.metric === "leniency" && card?.matched && card.leniency === undefined ? <span className="text-xs text-[#595959]">{t.working}</span> : <span className="text-[#595959]">—</span>) : <span className={`tabular-nums ${cell.lead ? "font-semibold text-[#24553a]" : "text-[#1f1f1f]"}`}>{format[row.metric](cell.value)}</span>}
                    {cell.lead && <span className="ml-2 inline-block rounded-full bg-[#dcebe0] px-2 py-0.5 text-xs font-semibold text-[#24553a]">{row.metric === "withdrawRate" ? t.lowest : row.metric === "leniency" ? t.loosest : t.highest}</span>}
                    {cell.thin && <span title={row.metric === "rating" ? t.thinReviews : t.thinGrades} className="ml-2 inline-block cursor-help rounded-full border border-[#ecd67a] bg-[#fff8d9] px-2 py-0.5 text-xs font-medium text-[#665000]">{t.thin}</span>}
                    {scope && <span className="mt-0.5 block text-xs text-[#595959]">{scopeLabel(scope)}</span>}
                    {basis && <span className="mt-0.5 block text-xs text-[#595959]">{t.leniencyBasis.replace("{c}", String(basis.courses)).replace("{n}", basis.students.toLocaleString("en-US"))}{basis.coverage < 90 ? ` · ${t.leniencyPartial.replace("{p}", String(basis.coverage))}` : ""}</span>}
                  </td>;
                })}
              </tr>)}</tbody>
            </table>
          </div>
          {scopeNote && <p className={`mt-2 text-xs leading-5 ${comparison.gradeScope === "mixed" ? "rounded-lg border border-[#ecd67a] bg-[#fff8d9] px-3 py-2 text-[#665000]" : "text-[#595959]"}`}>{scopeNote.replaceAll("{course}", course)}</p>}
          {typeof prior === "number" && <p className="mt-2 text-xs leading-5 text-[#595959]">{t.adjustedNote.replace("{prior}", prior.toFixed(2))}</p>}
          {visibleCards.some((card) => card?.leniency) && <p className="mt-1.5 text-xs leading-5 text-[#595959]">{t.leniencyNote}</p>}
        </section>

        <section className="mt-6">
          <h2 className="text-xs font-semibold tracking-wide text-[#595959]">{t.grades}</h2>
          <div className="mt-2 space-y-4 rounded-2xl border border-[#e2e2e2] bg-white p-4">
            {visibleColumns.map(index => {
              const name=names[index];
              const grades = shown[index]?.grades;
              return <div key={name}>
                <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm"><span className="font-semibold text-[#1f1f1f]">{display(index)}</span>
                  {grades && <span className="text-xs text-[#595959]">{[scopeLabel(grades.scope), t.students.replace("{n}", grades.students.toLocaleString("en-US")), grades.semesters ? t.semesters.replace("{n}", String(grades.semesters)) : null].filter(Boolean).join(" · ")}</span>}</p>
                {!shown[index] ? <p className="mt-1 text-xs text-[#595959]">{t.loading}</p> : !grades ? <p className="mt-1 text-xs text-[#595959]">{t.noGrades}</p> : <>
                  {/* The bar is decoration for the percentages listed under it, which are the accessible form. */}
                  <div aria-hidden="true" className="mt-1.5 flex h-3 overflow-hidden rounded-full bg-[#eeeeee]">{grades.bands.filter((band) => band.students > 0).map((band) => <span key={band.band} style={{ width: `${band.percent}%` }} className={BAND_COLORS[band.band]} />)}</div>
                  <dl className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[#595959]">{grades.bands.map((band) => <div key={band.band} className="inline-flex items-center gap-1"><span aria-hidden="true" className={`inline-block h-2 w-2 rounded-sm ${BAND_COLORS[band.band]}`} /><dt className="font-semibold">{band.band}</dt><dd className="tabular-nums">{band.percent}%</dd></div>)}</dl>
                </>}
              </div>;
            })}
          </div>
        </section>

        <section className="mt-6">
          <h2 className="text-xs font-semibold tracking-wide text-[#595959]">{t.said}</h2>
          <div className={`mt-2 grid gap-3 sm:grid-cols-2 ${columns}`}>
            {visibleColumns.map(index => {
              const name=names[index];
              const card = shown[index];
              return <article key={name} className="min-w-0 rounded-2xl border border-[#e2e2e2] bg-white p-4">
                <h3 className="text-sm font-semibold text-[#1f1f1f]">{display(index)}</h3>
                {!card ? <p className="mt-2 text-xs text-[#595959]">{t.loading}</p> : card.status === "failed" ? <p className="mt-2 text-xs text-[#a50f22]">{t.failed}</p> : !card.matched ? <p className="mt-2 text-xs text-[#595959]">{t.unmatched}</p> : <>
                  <div className="mt-2"><ReviewThemes themes={card.themes} total={card.reviewCount} language={language} compact /></div>
                  {card.highlights.length ? <ul className="mt-3 space-y-2.5">{card.highlights.map((item, at) => <li key={at} className="border-t border-[#eeeeee] pt-2.5 text-xs leading-5 text-[#404040]">
                    <span className="text-xs text-[#595959]">{[item.courseId, item.rating !== null ? `★ ${item.rating}/5` : null].filter(Boolean).join(" · ")}</span>
                    <span className="block">{item.excerpt}</span>
                  </li>)}</ul> : <p className="mt-2 text-xs text-[#595959]">{t.noComments}</p>}
                  <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
                    <a href={`/instructor?${new URLSearchParams({ name: card.name, ...(course ? { course } : {}) })}`} className="text-[#c4122a] hover:underline">{t.sections}</a>
                    {card.sourceUrl && <a href={card.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[#c4122a] hover:underline">{t.source} ↗</a>}
                  </p>
                </>}
              </article>;
            })}
          </div>
        </section>

        <p className="mt-4 text-xs leading-5 text-[#595959]">{t.note}</p>
      </>}
    </div>
  </main>;
}
