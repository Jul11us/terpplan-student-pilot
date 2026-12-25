"use client";

import { useEffect, useMemo, useState } from "react";
import { useDocumentLanguage } from "@/lib/document-language";
import Link from "next/link";
import { CalendarExport } from "@/app/components/calendar-export";
import { WeeklyCalendar } from "@/app/components/weekly-calendar";
import { isAsyncOnline, meetingDays as dayNames, meetingMinutes as minutes } from "@/lib/meeting-time";
import type { ScheduledSection } from "@/lib/planner";
import { displayClock } from "@/lib/schedule-clock";
import { roomLabel } from "@/lib/room";
import { formatSeatReadTime } from "@/lib/seat-time";
import { parseSharedSchedule, type SharedSchedule } from "@/lib/shared-schedule";
import { readMyWeek, weekFromSections, type MyWeek } from "@/lib/my-week";
import { CompareWeek } from "@/app/components/compare-week";
import { SiteHeader } from "@/app/components/site-header";

type CoursePayload = {
  course?: { name?: string; title?: string; credits?: unknown };
  sections?: Array<Partial<ScheduledSection> & { number?: string }>;
  seatCheckedAt?: string;
};

const copy = {
  en: {
    pilot: "UNIVERSITY OF MARYLAND · STUDENT PILOT", title: "Shared schedule", home: "Plan your own schedule",
    loading: "Loading current course details…", invalid: "This schedule link is incomplete or invalid.", failed: "Course details could not be loaded. Please try again shortly.",
    missing: "These sections are no longer listed for this term:", partial: "This timetable is incomplete until those sections are checked in Testudo.",
    unread: "These sections could not be read just now:", unreadNote: "The rest of the schedule is below, without them.", retry: "Try again",
    notPlaced: "The person who shared this could not fit these courses, so they are not in this schedule:",
    calendar: "Weekly timetable", sections: "Sections in this schedule", seats: "seats open", full: "Full", unknown: "Seats unknown", readAt: "Seat data read",
    note: "This link stores the term and section numbers. Times, rooms and seats are read again when the link opens. Confirm details in Testudo before registering.",
    lecture: "Lecture", discussion: "Discussion", lab: "Lab", timeTba: "Time TBA", onlineNoTime: "Online · no set time", instructor: "Instructor",
  },
  zh: {
    pilot: "马里兰大学 · 学生试用", title: "分享的课表", home: "规划自己的课表",
    loading: "正在读取最新课程资料…", invalid: "这个课表链接不完整或无效。", failed: "暂时无法读取课程资料，请稍后重试。",
    missing: "本学期已找不到这些班次：", partial: "请到 Testudo 核对这些班次；下方课表目前不完整。",
    unread: "暂时读不到这些班次：", unreadNote: "下面是其余的课，不包含它们。", retry: "重试",
    notPlaced: "分享者有这些课没能排进来，所以不在这个课表里：",
    calendar: "每周课表", sections: "课表中的班次", seats: "个空位", full: "已满", unknown: "余位未知", readAt: "余位数据读取于",
    note: "链接只保存学期和班次号。打开时会重新读取时间、教室和余位；注册前请到 Testudo 核实。",
    lecture: "讲课", discussion: "讨论课", lab: "实验课", timeTba: "时间待定", onlineNoTime: "线上 · 无固定时间", instructor: "教师",
  },
} as const;

function termName(term: string, language: "en" | "zh") {
  const season = { "01": ["Spring", "春季"], "05": ["Summer", "夏季"], "08": ["Fall", "秋季"], "12": ["Winter", "冬季"] }[term.slice(4)];
  const year = Number(term.slice(0, 4)) + (term.endsWith("12") ? 1 : 0);
  return language === "zh" ? `${year} ${season?.[1] ?? ""}` : `${season?.[0] ?? ""} ${year}`;
}

function meetingText(meeting: NonNullable<ScheduledSection["meetings"]>[number], language: "en" | "zh") {
  const kind = meeting.classtype?.toLowerCase();
  const t = copy[language];
  const label = kind === "discussion" ? t.discussion : kind === "lab" ? t.lab : t.lecture;
  const days = dayNames(meeting.days);
  const start = minutes(meeting.start_time);
  const end = minutes(meeting.end_time);
  const translatedDays = language === "zh" ? days.map((day) => ({ Mon: "周一", Tue: "周二", Wed: "周三", Thu: "周四", Fri: "周五", Sat: "周六", Sun: "周日" })[day as "Mon"]) : days;
  if (isAsyncOnline(meeting)) return `${label} · ${t.onlineNoTime}`;
  const time = days.length && start !== null && end !== null && end > start
    ? `${translatedDays.join(" ")} · ${displayClock(start)}–${displayClock(end)}` : t.timeTba;
  return `${label} · ${time} · ${roomLabel(meeting.building, meeting.room, language)}`;
}

function seatLabel(value: string | number | null | undefined, language: "en" | "zh") {
  const t = copy[language];
  const count = typeof value === "number" && Number.isInteger(value) && value >= 0 ? value
    : typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : null;
  return count === null ? t.unknown : count === 0 ? t.full : `${count} ${t.seats}`;
}

export default function SharedSchedulePage() {
  const [shared, setShared] = useState<SharedSchedule | null>(null);
  const [language, setLanguage] = useState<"en" | "zh">("en");
  useDocumentLanguage(language);
  const [sections, setSections] = useState<ScheduledSection[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  // Sections whose course could not be read this time (the request failed); the rest are still shown.
  const [unread, setUnread] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "invalid" | "failed">("loading");
  // The viewer's own My week for the shared term, read from this browser only.
  const [mine, setMine] = useState<MyWeek | null>(null);
  const theirs = useMemo(() => shared ? weekFromSections(sections, shared.term, shared.term).classes : [], [sections, shared]);

  useEffect(() => {
    const controller = new AbortController();
    const start = window.setTimeout(() => {
    const parsed = parseSharedSchedule(new URLSearchParams(window.location.search));
    if (!parsed) { setStatus("invalid"); return; }
    setShared(parsed);
    setLanguage(parsed.language);
    setMine(readMyWeek(parsed.term));
    const courseIds = parsed.sectionIds.map((id) => id.split("-")[0]);
    // One course that cannot be read leaves the others on the page: each request fails on its own.
    const read = new Map<string, Promise<CoursePayload | null>>();
    for (const courseId of courseIds) if (!read.has(courseId)) read.set(courseId, fetch(`/api/course?id=${encodeURIComponent(courseId)}&term=${parsed.term}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() as Promise<CoursePayload> : null).catch(() => null));
    void Promise.all(courseIds.map((courseId) => read.get(courseId)!)).then((details) => {
      if (controller.signal.aborted) return;
      const found: ScheduledSection[] = [];
      const unavailable: string[] = [];
      const unreadable: string[] = [];
      parsed.sectionIds.forEach((requestedId, index) => {
        const courseId = courseIds[index];
        const detail = details[index];
        if (!detail) { unreadable.push(requestedId); return; }
        const section = detail.sections?.find((item) => String(item.section_id || (item.number ? `${courseId}-${item.number}` : "")).toUpperCase() === requestedId);
        if (!section) { unavailable.push(requestedId); return; }
        const credits = Number(detail.course?.credits);
        found.push({
          course_id: courseId,
          course_title: detail.course?.name || detail.course?.title || courseId,
          section_id: requestedId,
          credits: Number.isFinite(credits) && credits > 0 ? credits : null,
          meetings: section.meetings ?? [],
          instructors: section.instructors ?? [],
          instructorRatings: [],
          open_seats: section.open_seats,
          waitlist: section.waitlist,
          seatCheckedAt: detail.seatCheckedAt,
        });
      });
      setSections(found);
      setMissing(unavailable);
      setUnread(unreadable);
      // Nothing at all could be read: that is a failed page, not an empty schedule.
      setStatus(unreadable.length === parsed.sectionIds.length ? "failed" : "ready");
    });
    }, 0);
    return () => { window.clearTimeout(start); controller.abort(); };
  }, [attempt]);
  const retry = () => { setStatus("loading"); setAttempt((value) => value + 1); };

  const t = copy[language];
  return <main lang={language} className="tool-page shared-schedule">
    <SiteHeader language={language} onLanguage={() => setLanguage(language === "en" ? "zh" : "en")} />
    <div className="mx-auto max-w-[76rem] px-5 py-10 sm:px-8">
      <p className="text-xs font-semibold  text-[#c4122a]">{t.pilot}</p>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4"><div><h1 className="font-serif text-4xl">{t.title}</h1>{shared && <p className="mt-2 text-sm text-[#595959]">{termName(shared.term, language)} · {shared.sectionIds.join(" · ")}</p>}</div><Link href="/plan" className="rounded-lg border border-[#d4d4d4] bg-white px-4 py-2.5 text-sm font-medium hover:bg-[#f5f5f5]">{t.home} →</Link></div>
      <p className="mt-5 max-w-3xl text-sm leading-6 text-[#595959]">{t.note}</p>
      {status === "loading" && <p role="status" className="mt-8 rounded-xl bg-white p-5 text-sm">{t.loading}</p>}
      {status === "invalid" && <p role="alert" className="mt-8 rounded-xl border border-[#f0bcc4] bg-[#fdeef0] p-5 text-sm text-[#a50f22]">{t.invalid}</p>}
      {status === "failed" && <div role="alert" className="mt-8 rounded-xl border border-[#f0bcc4] bg-[#fdeef0] p-5 text-sm text-[#a50f22]"><p>{t.failed}</p><button type="button" onClick={retry} className="mt-3 rounded-lg border border-[#f0bcc4] bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#fdeef0]">{t.retry}</button></div>}
      {status === "ready" && shared && <>
        {shared.missingCourseIds.length > 0 && <div role="alert" className="mt-7 rounded-xl border border-[#f0bcc4] bg-[#fdeef0] p-4 text-sm text-[#a50f22]"><strong>{t.notPlaced} {shared.missingCourseIds.join(", ")}</strong></div>}
        {missing.length > 0 && <div role="alert" className="mt-7 rounded-xl border border-[#ecd67a] bg-[#fff8d9] p-4 text-sm text-[#665000]"><strong>{t.missing} {missing.join(", ")}</strong><p className="mt-1">{t.partial}</p></div>}
        {unread.length > 0 && <div role="alert" className="mt-7 rounded-xl border border-[#ecd67a] bg-[#fff8d9] p-4 text-sm text-[#665000]"><strong>{t.unread} {unread.join(", ")}</strong><p className="mt-1">{t.unreadNote}</p><button type="button" onClick={retry} className="mt-2 rounded-lg border border-[#d4a300] bg-white px-3 py-1.5 text-xs font-semibold text-[#574400] hover:bg-[#fafafa]">{t.retry}</button></div>}
        {sections.length > 0 && <section className="mt-8 rounded-2xl border border-[#e2e2e2] bg-[#fafafa] p-5 sm:p-8"><h2 className="mb-4 font-serif text-2xl">{t.calendar}</h2><CalendarExport sections={sections} term={shared.term} termName={termName(shared.term, "en")} language={language} incomplete={missing.length > 0 || unread.length > 0 || shared.missingCourseIds.length > 0} /><WeeklyCalendar sections={sections} language={language} /></section>}
        {sections.length > 0 && <CompareWeek mine={mine} theirs={theirs} termName={termName(shared.term, language)} language={language} />}
        {sections.length > 0 && <section className="mt-6 rounded-2xl border border-[#e2e2e2] bg-[#fafafa] p-5 sm:p-8"><h2 className="font-serif text-2xl">{t.sections}</h2><div className="mt-5 grid gap-3 md:grid-cols-2">{sections.map((section) => <article key={section.section_id} className="rounded-xl border border-[#e2e2e2] bg-white p-4"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold">{section.course_id} · {section.course_title}</h3><p className="mt-1 text-sm text-[#595959]">{section.section_id}</p></div><span className="h-fit rounded-full bg-[#eeeeee] px-2.5 py-1 text-xs font-medium text-[#315c43]">{seatLabel(section.open_seats, language)}</span></div>{section.instructors?.length ? <p className="mt-3 text-xs text-[#595959]">{t.instructor}: {section.instructors.join(", ")}</p> : null}<div className="mt-3 space-y-1 text-xs leading-5 text-[#595959]">{section.meetings?.length ? section.meetings.map((meeting, index) => <p key={index}>{meetingText(meeting, language)}</p>) : <p>{t.timeTba}</p>}</div>{formatSeatReadTime(section.seatCheckedAt, language) && <p className="mt-3 text-xs text-[#595959]">{t.readAt}: {formatSeatReadTime(section.seatCheckedAt, language)}</p>}</article>)}</div></section>}
      </>}
    </div>
  </main>;
}
