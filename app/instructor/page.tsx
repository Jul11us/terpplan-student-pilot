"use client";

import { useEffect, useState } from "react";
import { useInstructorNames } from "@/app/components/use-instructor-names";
import { useDocumentLanguage } from "@/lib/document-language";
import Link from "next/link";
import { isAsyncOnline, meetingDays as dayNames, meetingMinutes as minutes } from "@/lib/meeting-time";
import { displayClock } from "@/lib/schedule-clock";
import type { InstructorCourse } from "@/lib/instructor";
import type { GpaSummary } from "@/lib/planetterp";
import { compareHref } from "@/lib/professor-compare";
import { roomLabel } from "@/lib/room";
import { readLanguage, writeSavedState } from "@/lib/saved-state";
import { formatSeatReadTime } from "@/lib/seat-time";
import { formatTermName } from "@/lib/seat-trends";
import { creditsLabel } from "@/lib/plan-credits";
import { ToolHeading } from "@/app/components/tool-heading";
import { SiteHeader } from "@/app/components/site-header";
import { REGISTRATION_TERM } from "@/lib/terms";

type Language = "en" | "zh";
type Payload = {
  status?: "ok" | "unmatched"; name?: string; term?: string; averageRating?: number | null; reviewCount?: number | null; sourceUrl?: string | null;
  overallGpa?: GpaSummary | null; pastCourses?: number; courses?: InstructorCourse[]; checkedAt?: string; error?: string;
};

const zhDays: Record<string, string> = { Mon: "周一", Tue: "周二", Wed: "周三", Thu: "周四", Fri: "周五", Sat: "周六", Sun: "周日" };

const copy = {
  en: {
    plan: "Plan courses", loading: "Loading this instructor's sections…", failed: "This instructor's sections could not be loaded. Try again shortly.",
    findTitle: "Find an instructor", findIntro: "Type part of a name to see what they teach this term, with seats, their PlanetTerp rating and the GPA they give. You can also click an instructor's name in a course's sections.",
    findPlaceholder: "e.g. Kauffman", searching: "Searching…", findNone: "No instructor on PlanetTerp matches that name.", findMore: "More instructors match; type more of the name.", unmatched: "PlanetTerp does not list an instructor by this name, so TerpPlan cannot find their courses.", search: "Search PlanetTerp",
    compare: "Compare with another instructor →", compareHint: "Torn between two instructors?", compareOpen: "Compare them side by side →",
    rating: "PlanetTerp average {r} / 5", reviews: "{n} reviews", gpa: "Avg GPA {g} across all their courses ({n} students)", allReviews: "All reviews on PlanetTerp",
    teaching: "Teaching in {term}", none: "No {term} sections found in the courses PlanetTerp lists for this instructor.",
    open: "Open in planner →", openOf: "{n} / {total} open", full: "Full", waitlist: "{n} waitlisted", seatsUnknown: "Seats unknown", timeTba: "Time TBA", online: "Online · no set time",
    readAt: "Seat data read", note: "Courses come from this instructor's PlanetTerp history, plus the course you came from. A course they teach for the first time elsewhere may be missing; check Testudo to be sure.",
  },
  zh: {
    plan: "规划课程", loading: "正在读取这位老师的班次…", failed: "暂时无法读取这位老师的班次，请稍后再试。",
    findTitle: "找老师", findIntro: "输入老师名字的一部分，查看这学期开的课、余位、PlanetTerp 评分和平均给分。也可以在课程的班次列表里直接点老师的名字。",
    findPlaceholder: "例如 Kauffman", searching: "正在搜索…", findNone: "PlanetTerp 上没有找到这个名字的老师。", findMore: "还有更多老师符合，请输入更完整的名字。", unmatched: "PlanetTerp 上没有这个名字的老师，所以 TerpPlan 找不到这位老师教的课。", search: "在 PlanetTerp 搜索",
    compare: "和别的老师对比 →", compareHint: "在两位老师之间纠结？", compareOpen: "放在一起对比 →",
    rating: "PlanetTerp 平均分 {r} / 5", reviews: "{n} 条评价", gpa: "所有课程平均 GPA {g}（{n} 名学生）", allReviews: "在 PlanetTerp 查看全部评价",
    teaching: "{term}开的课", none: "在 PlanetTerp 记录的这位老师的课程里，没有找到{term}的班次。",
    open: "在排课页打开 →", openOf: "空位 {n} / {total}", full: "已满", waitlist: "候补 {n} 人", seatsUnknown: "余位未知", timeTba: "时间待定", online: "线上 · 无固定时间",
    readAt: "余位数据读取于", note: "课程列表来自这位老师在 PlanetTerp 上的记录，再加上你刚才看的那门课。第一次开的课可能不在里面，请以 Testudo 为准。",
  },
} as const;

// No instructor chosen: look one up by name in PlanetTerp's list, as the planner's "@" search does.
function InstructorFinder({ language, term }: { language: Language; term: string }) {
  const t = copy[language];
  const [text, setText] = useState("");
  const { found: shown, searching } = useInstructorNames(text);
  return <section className="rounded-2xl border border-[#e2e2e2] bg-[#fafafa] p-5">

    <input value={text} onChange={(event) => setText(event.target.value)} placeholder={t.findPlaceholder} aria-label={t.findTitle} autoComplete="off" className="mt-4 w-full rounded-xl border border-[#d4d4d4] bg-white px-4 py-3 text-sm text-[#1f1f1f] outline-none focus:border-[#c4122a] focus:ring-2 focus:ring-[#c4122a]/30" />
    {searching && <p className="mt-3 text-xs text-[#595959]">{t.searching}</p>}
    {/* A full page load, so the instructor page reads its new name from the address. */}
    {shown && (shown.names.length
      ? <ul className="mt-3 divide-y divide-[#eeeeee] rounded-xl border border-[#e2e2e2] bg-white">{shown.names.map((name) => <li key={name}><a href={`/instructor?${new URLSearchParams({ name, term })}`} className="flex min-h-11 items-center justify-between px-4 text-sm font-medium text-[#404040] hover:text-[#c4122a]">{name}<span aria-hidden="true">→</span></a></li>)}</ul>
      : <p className="mt-3 text-xs text-[#595959]">{t.findNone}</p>)}
    {shown?.more && <p className="mt-2 text-xs text-[#595959]">{t.findMore}</p>}
    <p className="mt-4 text-xs text-[#595959]">{t.compareHint} <a href="/instructor/compare" className="font-semibold text-[#c4122a] hover:underline">{t.compareOpen}</a></p>
  </section>;
}

export default function InstructorPage() {
  const [language, setLanguage] = useState<Language>("en");
  useDocumentLanguage(language);
  const [query, setQuery] = useState<{ name: string; term: string; course: string } | null>(null);
  const [data, setData] = useState<Payload | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const start = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      setLanguage(readLanguage());
      setQuery({ name: (params.get("name") ?? "").trim(), term: /^\d{6}$/.test(params.get("term") ?? "") ? params.get("term")! : REGISTRATION_TERM, course: params.get("course") ?? "" });
    }, 0);
    return () => window.clearTimeout(start);
  }, []);
  useEffect(() => {
    if (!query?.name) return;
    let cancelled = false;
    const params = new URLSearchParams({ name: query.name, term: query.term, ...(query.course ? { course: query.course } : {}) });
    fetch(`/api/instructor?${params}`)
      .then(async (response) => { const payload = await response.json() as Payload; if (!response.ok) throw new Error(payload.error); if (!cancelled) setData(payload); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [query]);
  const t = copy[language];
  const switchLanguage = () => { const next = language === "en" ? "zh" : "en"; setLanguage(next); writeSavedState({ language: next }); };
  const meetingText = (meeting: { days?: string | null; start_time?: string | null; end_time?: string | null; building?: string | null; room?: string | null }) => {
    if (isAsyncOnline(meeting)) return t.online;
    const start = minutes(meeting.start_time), end = minutes(meeting.end_time), days = dayNames(meeting.days);
    if (start === null || end === null || !days.length) return t.timeTba;
    return `${days.map((day) => language === "zh" ? zhDays[day] ?? day : day).join(" ")} · ${displayClock(start)}–${displayClock(end)} · ${roomLabel(meeting.building, meeting.room, language)}`;
  };
  const term = query ? formatTermName(query.term, language) : "";

  return <main lang={language} className="tool-page instructor">
    <SiteHeader language={language} onLanguage={switchLanguage} />
    <div className="mx-auto max-w-[76rem] px-5 pb-12 pt-6 sm:px-8 tool-narrow">
      {query && !query.name && <ToolHeading icon="people" label="PlanetTerp" title={t.findTitle} action={["/instructor/compare", language === "zh" ? "对比老师" : "Compare instructors"]}>{t.findIntro}</ToolHeading>}
      {query && !query.name && <InstructorFinder language={language} term={query.term} />}
      {query?.name && <ToolHeading icon="people" label="PlanetTerp" title={data?.status === "ok" && data.name ? data.name : query.name} action={["/instructor/compare", language === "zh" ? "对比老师" : "Compare instructors"]} />}
      {query?.name && !data && !failed && <p className="mt-4 text-sm text-[#595959]">{t.loading}</p>}
      {failed && <p role="alert" className="mt-4 text-sm text-[#a50f22]">{t.failed}</p>}
      {data?.status === "unmatched" && <p className="mt-4 text-sm leading-6 text-[#595959]">{t.unmatched} <a href={`https://planetterp.com/search?query=${encodeURIComponent(query?.name ?? "")}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#c4122a] hover:underline">{t.search} ↗</a></p>}
      {data?.status === "ok" && <>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          {typeof data.averageRating === "number" && <span className="rounded-full bg-[#eeeeee] px-2.5 py-1 text-[#665000]">{t.rating.replace("{r}", data.averageRating.toFixed(2))}{data.reviewCount ? ` · ${t.reviews.replace("{n}", String(data.reviewCount))}` : ""}</span>}
          {data.overallGpa && <span className="rounded-full bg-[#eeeeee] px-2.5 py-1 text-[#315c43]">{t.gpa.replace("{g}", data.overallGpa.gpa.toFixed(2)).replace("{n}", String(data.overallGpa.students))}</span>}
          {data.sourceUrl && <a href={data.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#c4122a] hover:underline">{t.allReviews} ↗</a>}
          <a href={compareHref([data.name ?? query?.name ?? ""], query?.course ?? "")} className="font-semibold text-[#c4122a] hover:underline">{t.compare}</a>
        </div>
        <h2 className="mt-6 text-xs font-semibold tracking-wide text-[#595959]">{t.teaching.replace("{term}", term)}</h2>
        {!data.courses?.length && <p className="mt-2 rounded-xl bg-[#eeeeee] p-4 text-sm text-[#595959]">{t.none.replace("{term}", term)}</p>}
        <div className="mt-2 space-y-3">{data.courses?.map((course) => <article key={course.courseId} className="rounded-xl border border-[#e2e2e2] bg-white p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-semibold"><a href={`/course/${course.courseId}`} className="underline decoration-[#d4d4d4] underline-offset-2 hover:text-[#c4122a]">{course.courseId}</a>{course.title ? <span className="font-normal text-[#595959]"> · {course.title}</span> : null}{course.credits ? <span className="ml-2 whitespace-nowrap rounded-full bg-[#eeeeee] px-2 py-0.5 align-middle text-xs font-medium text-[#595959]">{creditsLabel(course.credits, language)}</span> : null}</h3><Link href={`/plan?course=${course.courseId}`} className="text-xs font-semibold text-[#c4122a] hover:underline">{t.open}</Link></div>
          <ul className="mt-2 divide-y divide-[#eeeeee]">{course.sections.map((section) => {
            const open = section.openSeats;
            const badge = open === null ? t.seatsUnknown : open > 0 ? (section.seats !== null ? t.openOf.replace("{n}", String(open)).replace("{total}", String(section.seats)) : String(open)) : t.full;
            return <li key={section.sectionId} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2 text-xs">
              <div className="min-w-0"><p className="font-semibold text-[#1f1f1f]">{section.sectionId}</p>{(section.meetings ?? []).map((meeting, index) => <p key={index} className="text-[#595959]">{meetingText(meeting)}</p>)}</div>
              <div className="text-right"><span className={`inline-block rounded-full px-2.5 py-1 font-semibold ${open === null ? "bg-[#eeeeee] text-[#595959]" : open > 0 ? "bg-[#eaf4ec] text-[#367047]" : "bg-[#fdeef0] text-[#c4122a]"}`}>{badge}</span>{section.waitlist ? <p className="mt-1 text-xs text-[#595959]">{t.waitlist.replace("{n}", String(section.waitlist))}</p> : null}</div>
            </li>;
          })}</ul>
        </article>)}</div>
        {data.checkedAt && <p className="mt-4 text-xs text-[#595959]">{t.readAt}: {formatSeatReadTime(data.checkedAt, language)}</p>}
        <p className="mt-2 text-xs leading-5 text-[#595959]">{t.note}</p>
      </>}
    </div>
  </main>;
}
