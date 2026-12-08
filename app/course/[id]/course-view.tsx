"use client";

// A course's own page. Everything above "Who teaches it" comes from the bundled catalogs and is in the
// page as served (lib/course-page); the instructors and the course's grades are asked for once it is open,
// because they need PlanetTerp and this term's sections. The catalog description comes with the page when
// the server could read it in time (lib/course-description), and is read by the browser otherwise.

import { useEffect, useState } from "react";
import { CourseFinder } from "@/app/components/course-finder";
import { CourseSeatWatch } from "@/app/components/course-seat-watch";
import { GenEdTags } from "@/app/components/gened-tags";
import { SiteHeader } from "@/app/components/site-header";
import { useCourseDescription } from "@/app/components/use-course-description";
import { useCourseInstructors } from "@/app/components/use-course-instructors";
import type { CourseInstructor } from "@/lib/course-instructors";
import type { CoursePage, CourseRef, Unlock } from "@/lib/course-page";
import { useDocumentLanguage } from "@/lib/document-language";
import { MAX_FAVORITES, isFavorite, toggleFavorite, type FavoriteCourse } from "@/lib/favorites";
import { creditsLabel } from "@/lib/plan-credits";
import { describeRequirement, type PrereqLabels } from "@/lib/prereq-check";
import { MAX_COMPARE, compareHref } from "@/lib/professor-compare";
import { readLanguage, readSavedState, writeSavedState } from "@/lib/saved-state";
import { formatTermName } from "@/lib/seat-trends";

type Language = "en" | "zh";

// Long lists start short; a course such as MATH140 leads to dozens of others.
const SHOWN = 8;

const copy = {
  en: {
    lookup: "Look up a course", lookupIntro: "Credits, prerequisites, the courses it unlocks, who teaches it, the grades they give and how fast it fills.",
    notFound: "No course called {id} is listed for Fall 2026 or Spring 2027.",
    offered: "Listed for {terms}", plan: "See sections and seats in the planner →", compare: "Compare its instructors →",
    copyLink: "Copy link", copied: "✓ Link copied", copyFailed: "Could not copy. The link is in the address bar.",
    save: "☆ Save", saved: "★ Saved", saveHint: "Save this course to come back to it", unsaveHint: "Remove this course from your saved courses",
    savedTitle: "Saved courses", savedIntro: "Kept in this browser, and in your account when you are signed in. Up to {n}.", savedNone: "Nothing saved yet. Open a course and press ☆ Save to keep it here.", remove: "Remove {id}",
    about: "About this course", aboutSource: "From UMD's course catalog.",
    prereq: "Prerequisites", prereqNone: "The catalog lists no prerequisite course.", prereqNote: "Only courses are shown. Class standing, major restrictions and permission requirements are on Testudo.",
    unlocks: "What it unlocks", unlocksIntro: "Courses that list {id} as a prerequisite.", unlocksNone: "No course in the catalog lists {id} as a prerequisite.",
    needed: "You need {id} for these", option: "{id} is one way into these", optionHint: "another course can stand in for it",
    needs: "Needs", showAll: "Show all {n}",
    seats: "How fast it fills", seatsIntro: "Seats left once registration had settled, from Testudo.", left: "{open} of {seats} seats left", full: "Full", hardest: "See the hardest courses to get →",
    teaching: "Who teaches it", loading: "Loading instructors and grades…", failed: "Instructors and grades could not be loaded just now.",
    average: "Average GPA {g} across everyone who has taught it ({n} students).", noGrades: "No grade data on PlanetTerp yet.",
    now: "Teaching it in {term}", nowNone: "No instructor is listed for {term} yet.", nowUnread: "The {term} sections could not be read just now.", before: "Taught it before", courseGpa: "GPA {g} in this course", lastTaught: "last in {term}",
    another: "Look up another course",
    note: "Course details come from UMD's Schedule of Classes as bundled with TerpPlan; ratings and grades from PlanetTerp. Past grades are not a promise about this term. Always confirm in Testudo.",
  },
  zh: {
    lookup: "查课程", lookupIntro: "学分、先修要求、修完能解锁的课、谁教、给分情况，以及好不好抢。",
    notFound: "2026 秋季和 2027 春季的课程目录里没有 {id}。",
    offered: "{terms} 开课", plan: "在排课页看班次和余位 →", compare: "对比任课老师 →",
    copyLink: "复制链接", copied: "✓ 已复制链接", copyFailed: "没能复制，可以直接复制地址栏里的链接。",
    save: "☆ 收藏", saved: "★ 已收藏", saveHint: "收藏这门课，之后再回来看", unsaveHint: "取消收藏这门课",
    savedTitle: "收藏的课", savedIntro: "保存在这个浏览器里；登录后会跟着账号走。最多 {n} 门。", savedNone: "还没有收藏。打开一门课，点“☆ 收藏”就会存到这里。", remove: "移除 {id}",
    about: "这门课讲什么", aboutSource: "原文来自 UMD 课程目录（英文）。",
    prereq: "先修要求", prereqNone: "课程目录里没有列出先修课程。", prereqNote: "这里只列课程。年级、专业限制和需要许可这类条件请看 Testudo。",
    unlocks: "修完能解锁什么", unlocksIntro: "把 {id} 列为先修的课程。", unlocksNone: "课程目录里没有课程把 {id} 列为先修。",
    needed: "这些课必须先修 {id}", option: "{id} 是进这些课的途径之一", optionHint: "也可以用别的课代替",
    needs: "先修要求", showAll: "显示全部 {n} 门",
    seats: "好不好抢", seatsIntro: "注册稳定之后还剩多少座位，数据来自 Testudo。", left: "剩 {open} / {seats}", full: "满", hardest: "看最难抢的课 →",
    teaching: "谁教这门课", loading: "正在加载任课老师和给分…", failed: "暂时无法加载任课老师和给分。",
    average: "所有教过这门课的老师平均给分 GPA {g}（{n} 名学生）。", noGrades: "PlanetTerp 暂无这门课的成绩数据。",
    now: "{term} 任课老师", nowNone: "{term} 还没有列出任课老师。", nowUnread: "暂时读不到 {term} 的班次。", before: "以前教过这门课", courseGpa: "这门课 GPA {g}", lastTaught: "上次 {term}",
    another: "查另一门课",
    note: "课程信息来自 TerpPlan 内置的 UMD 开课目录，评分和给分来自 PlanetTerp。过去的给分不代表本学期，请以 Testudo 为准。",
  },
} as const;

const PREREQ_LABELS: Record<Language, PrereqLabels> = {
  en: { orHigher: " or higher", sameTerm: " (can be same term)", of: (k) => `${k} of` },
  zh: { orHigher: " 或更高", sameTerm: "（可同学期）", of: (k) => `任选 ${k} 门：` },
};

const HEADING = "text-xs font-semibold uppercase tracking-wide text-[#5d6561]";
const CHIP = "whitespace-nowrap rounded-full bg-[#f1efe9] px-2 py-0.5 text-[11px] font-medium text-[#5d6561]";

function CourseLink({ course, language }: { course: CourseRef; language: Language }) {
  return <a href={`/course/${course.id}`} className="inline-flex flex-wrap items-baseline gap-x-1.5 rounded-lg border border-[#dedbd3] bg-white px-2.5 py-1.5 text-xs hover:border-[#a34a39]">
    <span className="font-semibold text-[#273c38]">{course.id}</span>
    {course.title ? <span className="text-[#48534f]">{course.title}</span> : null}
    {course.credits ? <span className="text-[#646c68]">· {creditsLabel(course.credits, language)}</span> : null}
  </a>;
}

function UnlockList({ title, hint, items, language }: { title: string; hint?: string; items: Unlock[]; language: Language }) {
  const t = copy[language];
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  return <div className="mt-3">
    <h3 className="text-xs font-semibold text-[#48534f]">{title}{hint ? <span className="ml-1.5 font-normal text-[#646c68]">{hint}</span> : null}</h3>
    <ul className="mt-2 grid gap-2 sm:grid-cols-2">{(all ? items : items.slice(0, SHOWN)).map((item) => <li key={item.id}>
      <a href={`/course/${item.id}`} className="block h-full rounded-xl border border-[#e7e4dc] bg-white p-3 hover:border-[#a34a39]">
        <p className="text-sm"><span className="font-semibold text-[#24312d]">{item.id}</span>{item.title ? <span className="text-[#48534f]"> · {item.title}</span> : null}{item.credits ? <span className={`ml-2 align-middle ${CHIP}`}>{creditsLabel(item.credits, language)}</span> : null}</p>
        <p className="mt-1 text-[11px] leading-5 text-[#646c68]">{t.needs}: {describeRequirement(item.rule, PREREQ_LABELS[language])}</p>
      </a>
    </li>)}</ul>
    {!all && items.length > SHOWN && <button type="button" onClick={() => setAll(true)} className="mt-2 text-xs font-semibold text-[#a34a39] hover:underline">{t.showAll.replace("{n}", String(items.length))}</button>}
  </div>;
}

function People({ people, courseId, language }: { people: CourseInstructor[]; courseId: string; language: Language }) {
  const t = copy[language];
  return <ul className="mt-2 divide-y divide-[#ece9e2] rounded-xl border border-[#e7e4dc] bg-white">{people.map((person) => <li key={person.name} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm">
    <a href={`/instructor?${new URLSearchParams({ name: person.name, course: courseId })}`} className="font-medium text-[#273c38] underline decoration-[#cfcac0] underline-offset-2 hover:text-[#a34a39]">{person.name}</a>
    <span className="text-xs text-[#646c68]">{[person.rating !== null ? `★ ${person.rating.toFixed(2)}` : null, person.gpa !== null ? t.courseGpa.replace("{g}", person.gpa.toFixed(2)) : null, !person.teaching && person.latest ? t.lastTaught.replace("{term}", formatTermName(person.latest, language)) : null].filter(Boolean).join(" · ")}</span>
  </li>)}</ul>;
}

export function CourseView({ course, asked, seatTerm = null, description: served = null }: { course: CoursePage | null; asked: string; seatTerm?: string | null; description?: string | null }) {
  const [language, setLanguage] = useState<Language>("en");
  const [favorites, setFavorites] = useState<FavoriteCourse[]>([]);
  const [copied, setCopied] = useState<"" | "done" | "failed">("");
  useDocumentLanguage(language);
  useEffect(() => {
    const start = window.setTimeout(() => { const saved = readSavedState(); setLanguage(readLanguage(saved)); setFavorites(saved.favorites ?? []); }, 0);
    return () => window.clearTimeout(start);
  }, []);
  // Starts from what is stored now, not from what this page read when it opened: another tab may have starred since.
  const star = (item: FavoriteCourse) => { const next = toggleFavorite(readSavedState().favorites ?? [], item); setFavorites(next); writeSavedState({ favorites: next }); };
  const switchLanguage = () => { const next = language === "en" ? "zh" : "en"; setLanguage(next); writeSavedState({ language: next }); };
  // The course's own address, without whatever was added to this visit's (a tracking tag, say).
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + window.location.pathname);
      setCopied("done");
      window.setTimeout(() => setCopied((current) => current === "done" ? "" : current), 2000);
    } catch { setCopied("failed"); }
  };
  const teaching = useCourseInstructors(course?.id ?? "");
  // Asked for here only when the page came without it.
  const fetched = useCourseDescription(served ? "" : course?.id ?? "");
  const description = served ?? fetched;
  const t = copy[language];

  if (!course) return <main className="min-h-screen bg-[#f5f3ef] text-[#202728]">
    <SiteHeader language={language} onLanguage={switchLanguage} />
    <div className="mx-auto max-w-3xl px-4 pb-12 pt-6">
      <h1 className="font-serif text-3xl">{t.lookup}</h1>
      <p className="mt-2 text-sm leading-6 text-[#5d6561]">{t.lookupIntro}</p>
      {asked && <p role="alert" className="mt-4 rounded-xl border border-[#ead8b5] bg-[#fff8e8] px-4 py-3 text-sm text-[#745424]">{t.notFound.replace("{id}", asked.toUpperCase())}</p>}
      <section className="mt-5 rounded-2xl border border-[#e0ddd5] bg-[#fbfaf8] p-5"><CourseFinder language={language} /></section>
      <section className="mt-7">
        <h2 className={HEADING}>{t.savedTitle}</h2>
        {favorites.length
          ? <><p className="mt-1.5 text-xs text-[#646c68]">{t.savedIntro.replace("{n}", String(MAX_FAVORITES))}</p>
            <ul className="mt-2 divide-y divide-[#ece9e2] rounded-xl border border-[#e7e4dc] bg-white">{favorites.map((item) => <li key={item.courseId} className="flex items-center gap-2 pr-2">
              <a href={`/course/${item.courseId}`} className="flex min-h-11 min-w-0 flex-1 flex-wrap items-baseline gap-x-2 px-4 py-2 text-sm text-[#273c38] hover:text-[#a34a39]"><span className="font-semibold">{item.courseId}</span><span className="min-w-0 flex-1 text-[#48534f]">{item.title}</span></a>
              <button type="button" onClick={() => star(item)} aria-label={t.remove.replace("{id}", item.courseId)} title={t.remove.replace("{id}", item.courseId)} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm text-[#646c68] hover:bg-[#f1efe9] hover:text-[#8f4538]">✕</button>
            </li>)}</ul></>
          : <p className="mt-2 text-sm text-[#48534f]">{t.savedNone}</p>}
      </section>
    </div>
  </main>;

  const named = (text: string) => text.replaceAll("{id}", course.id);
  const needed = course.unlocks.filter((item) => item.how === "needed"), option = course.unlocks.filter((item) => item.how === "option");
  const now = teaching && teaching !== "failed" ? teaching.people.filter((person) => person.teaching) : [];
  const before = teaching && teaching !== "failed" ? teaching.people.filter((person) => !person.teaching) : [];
  const term = teaching && teaching !== "failed" ? formatTermName(teaching.term, language) : "";
  // The comparison opens on this term's instructors when there are any, otherwise on the most recent ones.
  const toCompare = (now.length ? now : before).slice(0, MAX_COMPARE).map((person) => person.name);
  const starred = isFavorite(favorites, course.id);

  return <main className="min-h-screen bg-[#f5f3ef] text-[#202728]">
    <SiteHeader language={language} onLanguage={switchLanguage} />
    <div className="mx-auto max-w-3xl px-4 pb-12 pt-6">
      <p className="text-xs font-semibold uppercase tracking-[.13em] text-[#9a5040]">{course.id}</p>
      <h1 className="mt-1 font-serif text-3xl">{course.title}</h1>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        {course.credits && <span className="rounded-full bg-[#edf3ef] px-2.5 py-1 font-semibold text-[#315c43]">{creditsLabel(course.credits, language)}</span>}
        <span className="rounded-full bg-[#f1efe9] px-2.5 py-1 text-[#5d6561]">{t.offered.replace("{terms}", course.terms.map((item) => formatTermName(item, language)).join(language === "zh" ? "、" : " and "))}</span>
        <GenEdTags groups={course.genEd} language={language} className="!justify-start" />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <a href={`/plan?course=${course.id}`} className="rounded-lg bg-[#273c38] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1d2d2a]">{t.plan}</a>
        <a href={compareHref(toCompare, course.id)} className="rounded-lg border border-[#536d64] px-4 py-2.5 text-xs font-semibold text-[#273c38] hover:bg-[#edf3ef]">{t.compare}</a>
        <button type="button" onClick={() => star({ courseId: course.id, title: course.title })} aria-pressed={starred} title={starred ? t.unsaveHint : t.saveHint}
          className={`rounded-lg border px-4 py-2.5 text-xs font-semibold ${starred ? "border-[#e2c98a] bg-[#fff8e8] text-[#745424]" : "border-[#dedbd3] bg-white text-[#48534f] hover:border-[#a34a39]"}`}>{starred ? t.saved : t.save}</button>
        <button type="button" onClick={() => void copyLink()} className={`rounded-lg border px-4 py-2.5 text-xs font-semibold ${copied === "done" ? "border-[#cddbd1] bg-[#edf3ef] text-[#315c43]" : "border-[#dedbd3] bg-white text-[#48534f] hover:border-[#a34a39]"}`}>{copied === "done" ? t.copied : t.copyLink}</button>
      </div>
      <p aria-live="polite" className="text-xs text-[#8f4538]">{copied === "failed" ? <span className="mt-2 block">{t.copyFailed}</span> : null}</p>

      {description && <section className="mt-7">
        <h2 className={HEADING}>{t.about}</h2>
        <p lang="en" className="mt-2 text-sm leading-6 text-[#3e4945]">{description}</p>
        <p className="mt-1.5 text-[11px] leading-5 text-[#646c68]">{t.aboutSource}</p>
      </section>}

      <section className="mt-7">
        <h2 className={HEADING}>{t.prereq}</h2>
        {course.prerequisite
          ? <div className="mt-2 rounded-2xl border border-[#e0ddd5] bg-white p-4">
            <p className="text-sm font-medium text-[#24312d]">{describeRequirement(course.prerequisite, PREREQ_LABELS[language])}</p>
            <ul className="mt-3 flex flex-wrap gap-2">{course.requires.map((item) => <li key={item.id}><CourseLink course={item} language={language} /></li>)}</ul>
          </div>
          : <p className="mt-2 text-sm text-[#48534f]">{t.prereqNone}</p>}
        <p className="mt-2 text-[11px] leading-5 text-[#646c68]">{t.prereqNote}</p>
      </section>

      <section className="mt-7">
        <h2 className={HEADING}>{t.unlocks}</h2>
        {course.unlocks.length
          ? <><p className="mt-1.5 text-xs text-[#646c68]">{named(t.unlocksIntro)}</p>
            <UnlockList title={named(t.needed)} items={needed} language={language} />
            <UnlockList title={named(t.option)} hint={t.optionHint} items={option} language={language} /></>
          : <p className="mt-2 text-sm text-[#48534f]">{named(t.unlocksNone)}</p>}
      </section>

      {(course.seats.length > 0 || seatTerm) && <section className="mt-7">
        <h2 className={HEADING}>{t.seats}</h2>
        {seatTerm && <CourseSeatWatch courseId={course.id} term={seatTerm} language={language} />}
        {course.seats.length > 0 && <><p className="mt-3 text-xs text-[#646c68]">{t.seatsIntro}</p>
        <ul className="mt-2 flex flex-wrap gap-2">{course.seats.map((reading) => <li key={reading.term} className={`rounded-xl border px-3 py-2 text-xs ${reading.full ? "border-[#e6cfc8] bg-[#f9efec] text-[#8f4538]" : "border-[#e7e4dc] bg-white text-[#48534f]"}`}>
          <span className="block font-semibold">{formatTermName(reading.term, language)}{reading.full ? ` · ${t.full}` : ""}</span>
          <span className="tabular-nums">{t.left.replace("{open}", String(reading.open)).replace("{seats}", String(reading.seats))}</span>
        </li>)}</ul>
        <a href="/hard-courses" className="mt-2 inline-block text-xs font-semibold text-[#a34a39] hover:underline">{t.hardest}</a></>}
      </section>}

      <section className="mt-7" aria-live="polite">
        <h2 className={HEADING}>{t.teaching}</h2>
        {!teaching ? <p className="mt-2 text-sm text-[#5d6561]">{t.loading}</p>
          : teaching === "failed" ? <p className="mt-2 text-sm text-[#5d6561]">{t.failed}</p>
          : <>
            <p className="mt-2 text-sm text-[#48534f]">{teaching.averageGpa !== null ? t.average.replace("{g}", teaching.averageGpa.toFixed(2)).replace("{n}", teaching.gradedStudents.toLocaleString("en-US")) : t.noGrades}</p>
            <h3 className="mt-4 text-xs font-semibold text-[#48534f]">{t.now.replace("{term}", term)}</h3>
            {now.length ? <People people={now} courseId={course.id} language={language} /> : <p className="mt-1.5 text-xs text-[#646c68]">{(teaching.sectionsRead ? t.nowNone : t.nowUnread).replace("{term}", term)}</p>}
            {before.length > 0 && <><h3 className="mt-4 text-xs font-semibold text-[#48534f]">{t.before}</h3><People people={before} courseId={course.id} language={language} /></>}
            {toCompare.length > 1 && <a href={compareHref(toCompare, course.id)} className="mt-3 inline-block text-xs font-semibold text-[#a34a39] hover:underline">{t.compare}</a>}
          </>}
      </section>

      <section className="mt-8 rounded-2xl border border-[#e0ddd5] bg-[#fbfaf8] p-5"><CourseFinder language={language} label={t.another} /></section>
      <p className="mt-4 text-[11px] leading-5 text-[#646c68]">{t.note}</p>
    </div>
  </main>;
}
