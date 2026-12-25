"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useDocumentLanguage } from "@/lib/document-language";
import type { HardCourse } from "@/lib/hard-courses";
import { creditsLabel } from "@/lib/plan-credits";
import { formatTermName } from "@/lib/seat-trends";
import { readLanguage, writeSavedState } from "@/lib/saved-state";
import { countUse } from "@/lib/usage";
import { ToolHeading } from "@/app/components/tool-heading";
import { SiteHeader } from "@/app/components/site-header";

type Language = "en" | "zh";
type Level = "undergrad" | "100" | "300" | "grad" | "all";

const PAGE = 30;

const copy = {
  en: {
    home: "Back to planner", eyebrow: "From Testudo seat counts", title: "The hardest UMD courses to get",
    intro: "Courses that were still full after registration in recent semesters. If one of these is on your list, plan a backup section and turn on a seat alert before registration opens.",
    how: "How this is counted", howBody: "For each semester we read the seats left in every section once registration had settled (the current semester after add/drop). A course counts as full when at most 2% of its seats were left. Courses under 30 seats are left out. Full at the end does not mean impossible: seats open up when students drop, which is what seat alerts catch.",
    search: "Filter by course code or name", department: "Department", allDepartments: "All departments",
    level: "Level", levels: { undergrad: "Undergraduate (100–400)", "100": "100–200 level", "300": "300–400 level", grad: "Graduate (600+)", all: "All levels" } as Record<Level, string>,
    fullBadge: (full: number, total: number) => full === total ? `Full all ${total} semesters` : `Full ${full} of ${total} semesters`,
    full: "full", left: (open: number, seats: number) => `${open} of ${seats} left`, seatsAbout: (n: number) => `about ${n} seats a semester`,
    open: "Open in TerpPlan", more: "Show more", none: "No course matches these filters.",
    count: (shown: number, total: number) => `Showing ${shown} of ${total} courses`, updated: (date: string) => `Seat data read ${date}.`,
    cta: "Plan around them", ctaBody: "Add a course in TerpPlan to compare sections, keep a backup in your schedule and get an email when a seat opens.", ctaButton: "Start planning",
  },
  zh: {
    home: "返回排课", eyebrow: "数据来自 Testudo 座位数", title: "UMD 最难抢的课",
    intro: "最近几个学期注册结束后仍然满员的课程。如果你要选的课在这里，最好提前准备备选班次，并在注册开放前打开余位提醒。",
    how: "怎么算的", howBody: "每个学期在注册稳定后读取每个班次剩余的座位（本学期按加退课结束后的数据）。剩余座位不超过 2% 就算“满”。少于 30 个座位的小课不计入。学期末满员不代表完全没机会：有人退课时会空出位置，余位提醒就是帮你抓住这些位置。",
    search: "按课号或课名筛选", department: "院系", allDepartments: "全部院系",
    level: "课程级别", levels: { undergrad: "本科课程（100–400）", "100": "100–200 级", "300": "300–400 级", grad: "研究生课程（600+）", all: "全部级别" } as Record<Level, string>,
    fullBadge: (full: number, total: number) => full === total ? `${total} 个学期都满` : `${total} 个学期里 ${full} 个满`,
    full: "满", left: (open: number, seats: number) => `剩 ${open} / ${seats}`, seatsAbout: (n: number) => `每学期约 ${n} 个座位`,
    open: "在 TerpPlan 打开", more: "显示更多", none: "没有符合筛选条件的课程。",
    count: (shown: number, total: number) => `显示 ${shown} / ${total} 门课`, updated: (date: string) => `座位数据读取于 ${date}。`,
    cta: "提前做好准备", ctaBody: "在 TerpPlan 里加入课程，可以比较各个班次、在课表里留好备选，并在有空位时收到邮件提醒。", ctaButton: "开始排课",
  },
} as const;

function levelMatches(level: Level, courseLevel: number) {
  if (level === "all") return true;
  if (level === "undergrad") return courseLevel < 500;
  if (level === "100") return courseLevel < 300;
  if (level === "300") return courseLevel >= 300 && courseLevel < 500;
  return courseLevel >= 600;
}

export function HardCoursesList({ courses, terms, builtAt }: { courses: Array<HardCourse & { credits: string | null }>; terms: string[]; builtAt: string }) {
  const [language, setLanguage] = useState<Language>("en");
  useDocumentLanguage(language);
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [level, setLevel] = useState<Level>("undergrad");
  const [shown, setShown] = useState(PAGE);
  const t = copy[language];

  useEffect(() => { countUse("hard"); }, []);
  useEffect(() => {
    // Restoring the saved language after the first render keeps the server and client HTML the same.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLanguage(readLanguage());
  }, []);

  const departments = useMemo(() => [...new Set(courses.map((course) => course.department))].sort(), [courses]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase().replace(/\s+/g, "");
    return courses.filter((course) => levelMatches(level, course.level)
      && (!department || course.department === department)
      && (!needle || course.id.toLowerCase().includes(needle) || course.title.toLowerCase().replace(/\s+/g, "").includes(needle)));
  }, [courses, query, department, level]);
  // Ranks follow the filtered list, so "#1" is the hardest course among the ones shown.
  const visible = filtered.slice(0, shown);
  const control = "rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm outline-none focus:border-[#c4122a] focus:ring-2 focus:ring-[#c4122a]/30";

  return <main lang={language} className="tool-page hard-courses-list">
    <SiteHeader language={language} onLanguage={() => { const next = language === "en" ? "zh" : "en"; setLanguage(next); writeSavedState({ language: next }); }} current="hard" />
    <div className="mx-auto max-w-[76rem] px-5 pb-16 pt-10 sm:px-8">
      <ToolHeading icon="chart" label={t.eyebrow} title={t.title} action={["/plan", language === "zh" ? "打开排课" : "Open planner"]}>{t.intro}</ToolHeading>
      <details className="mt-4 max-w-2xl rounded-xl border border-[#e2e2e2] bg-[#fafafa] px-4 py-3 text-sm">
        <summary className="cursor-pointer py-0.5 font-semibold text-[#404040]">{t.how}</summary>
        <p className="mt-2 text-xs leading-5 text-[#595959]">{t.howBody} {t.updated(builtAt)}</p>
      </details>

      <div className="tool-panel filter-tools">
        <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setShown(PAGE); }} aria-label={t.search} placeholder={t.search} className={control} />
        <select value={department} onChange={(event) => { setDepartment(event.target.value); setShown(PAGE); }} aria-label={t.department} className={control}>
          <option value="">{t.allDepartments}</option>
          {departments.map((code) => <option key={code} value={code}>{code}</option>)}
        </select>
        <select value={level} onChange={(event) => { setLevel(event.target.value as Level); setShown(PAGE); }} aria-label={t.level} className={control}>
          {(Object.keys(t.levels) as Level[]).map((key) => <option key={key} value={key}>{t.levels[key]}</option>)}
        </select>
      </div>
      <p className="mt-3 text-xs text-[#595959]" aria-live="polite">{t.count(visible.length, filtered.length)}
        {(query || department || level !== "undergrad") && <button type="button" className="ml-3 p-1 font-semibold text-[#c4122a]" onClick={() => {
          setQuery(""); setDepartment(""); setLevel("undergrad"); setShown(PAGE);
        }}>{language === "zh" ? "重置筛选" : "Reset filters"}</button>}
      </p>

      {visible.length ? <ol className="mt-3 space-y-2">{visible.map((course, index) => <li key={course.id} className="rounded-xl border border-[#e2e2e2] bg-white p-4">
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
          <span className="w-8 shrink-0 pt-0.5 font-serif text-xl text-[#c4122a]">{index + 1}</span>
          <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0">
            <p className="font-semibold"><a href={`/course/${course.id}`} className="underline decoration-[#d4d4d4] underline-offset-2 hover:text-[#c4122a]">{course.id}</a> <span className="font-normal text-[#595959]">{course.title}</span>{course.credits ? <span className="ml-2 whitespace-nowrap rounded-full bg-[#eeeeee] px-2 py-0.5 align-middle text-xs font-medium text-[#595959]">{creditsLabel(course.credits, language)}</span> : null}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#595959]">
              <span className={`whitespace-nowrap rounded-full px-2 py-0.5 font-semibold ${course.fullTerms === course.readings.length ? "bg-[#fdeef0] text-[#a50f22]" : "bg-[#fff8d9] text-[#665000]"}`}>{t.fullBadge(course.fullTerms, course.readings.length)}</span>
              <span>{t.seatsAbout(course.averageSeats)}</span>
            </p>
            <ul className="mt-2 flex flex-wrap gap-1.5 text-xs">{terms.map((term) => {
              const reading = course.readings.find((item) => item.term === term);
              if (!reading) return null;
              return <li key={term} className={`whitespace-nowrap rounded-md border px-2 py-1 ${reading.full ? "border-[#f0bcc4] bg-[#fdeef0] text-[#a50f22]" : "border-[#e2e2e2] bg-[#f5f5f5] text-[#595959]"}`}>
                <span className="font-medium">{formatTermName(term, language)}</span> · {reading.full ? t.full : t.left(reading.open, reading.seats)}
              </li>;
            })}</ul>
          </div>
          <Link href={`/plan?course=${course.id}`} className="ml-12 shrink-0 rounded-lg border border-[#8c8c8c] px-3 py-1.5 text-xs font-semibold text-[#404040] hover:bg-[#eeeeee] sm:ml-0">{t.open}</Link>
        </div>
      </li>)}</ol> : <p className="mt-4 rounded-xl border border-[#e2e2e2] bg-[#fafafa] px-4 py-3 text-sm text-[#595959]">{t.none}</p>}
      {filtered.length > visible.length && <button type="button" onClick={() => setShown((value) => value + PAGE)} className="mt-4 rounded-lg border border-[#d4d4d4] bg-white px-4 py-2 text-sm font-semibold text-[#404040] hover:bg-[#eeeeee]">{t.more}</button>}

      <section className="mt-10 rounded-2xl border border-[#d4d4d4] bg-[#eeeeee] p-5 sm:p-6">
        <h2 className="font-serif text-2xl text-[#404040]">{t.cta}</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#315c43]">{t.ctaBody}</p>
        <Link href="/plan" className="mt-4 inline-block rounded-lg bg-[#e21833] px-4 py-2 text-sm font-semibold text-white hover:bg-[#b5122b]">{t.ctaButton}</Link>
      </section>
    </div>
  </main>;
}
