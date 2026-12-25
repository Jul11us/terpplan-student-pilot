"use client";

import { useState } from "react";
import { buildDaysIcs } from "@/lib/ics";
import { formatTermName } from "@/lib/seat-trends";
import { DEADLINES, TERM_DATES_SOURCE, upcomingDates, type TermDate, type TermDateKind } from "@/lib/term-dates";
import { countUse } from "@/lib/usage";

type Language = "en" | "zh";
type Text = Record<TermDateKind, [label: string, detail: string]>;

const copy = {
  en: {
    title: "Important dates", today: "today", underWay: "now", tomorrow: "tomorrow", inDays: "in {n} days", all: "All {n} dates", exportAll: "Add to calendar (.ics)", source: "Official dates",
    note: "For undergraduates in standard sessions; courses in shorter sessions have their own deadlines. Checked against UMD's page on Dec 24, 2026.",
    kinds: {
      cancel: ["Last day to cancel registration", "Drop every course and get a full refund."],
      firstDay: ["First day of classes", ""],
      waitlist: ["Waitlist check-in", "Check in every business day to keep your spot."],
      drop100: ["Last day to drop a course with a 100% refund", "Applies when you stay registered for other courses."],
      addDrop: ["Schedule adjustment ends", "Last day to add a course, drop one without a W, or change the grading method."],
      drop80: ["Last day to drop a course with an 80% refund", "For individual drops while staying registered. Check the refund schedule for your status."],
      dropW: ["Last day to drop a course with a W", "After this day the course stays on your record with a grade."],
      break: ["Spring break", "No classes."], noClass: ["No classes", "University holiday."],
      lastDay: ["Last day of classes", ""], readingDay: ["Reading day", ""], exams: ["Final exams", ""],
    } satisfies Text,
  },
  zh: {
    title: "重要日期", today: "今天", underWay: "进行中", tomorrow: "明天", inDays: "还有 {n} 天", all: "全部 {n} 个日期", exportAll: "加到日历（.ics）", source: "官方日期",
    note: "适用于标准学期的本科生；短学期课程有自己的截止日期。2026 年 12 月 24 日对照 UMD 官方页面核对。",
    kinds: {
      cancel: ["取消注册截止", "退掉所有课并全额退款的最后一天。"],
      firstDay: ["开学第一天", ""],
      waitlist: ["候补签到期", "每个工作日签到，保留候补资格。"],
      drop100: ["退课 100% 退款截止", "适用于退掉部分课、仍保留注册的情况。"],
      addDrop: ["加退课截止", "加课、不留 W 退课、改评分方式的最后一天。"],
      drop80: ["退课 80% 退款截止", "适用于单科退课并保留注册，具体金额请核对个人适用的退款表。"],
      dropW: ["W 退课截止", "过了这天就不能单独退课，成绩会留在记录上。"],
      break: ["春假", "停课。"], noClass: ["停课", "学校假日。"],
      lastDay: ["最后一天上课", ""], readingDay: ["复习日", ""], exams: ["期末考试", ""],
    } satisfies Text,
  },
} as const;

// The next dates of a term, deadlines marked, with the rest folded and all of them as a calendar file.
export function ImportantDates({ term, now, language }: { term: string; now: Date; language: Language }) {
  const t = copy[language];
  const [open, setOpen] = useState(false);
  const dates = upcomingDates(term, now);
  if (!dates.length) return null;
  const day = (value: string) => new Date(`${value}T12:00:00Z`).toLocaleDateString(language === "zh" ? "zh-CN" : "en-US", { timeZone: "UTC", month: "short", day: "numeric", weekday: "short" });
  const range = (item: TermDate) => day(item.date) + (item.end ? ` – ${day(item.end)}` : "");
  const download = () => {
    const events = dates.map((item) => ({ uid: `terpplan-${term}-${item.kind}-${item.date}@terpplan.com`, date: item.date, end: item.end, summary: `UMD: ${t.kinds[item.kind][0]}`, description: `${t.kinds[item.kind][1]} ${TERM_DATES_SOURCE[term]}`.trim(), url: TERM_DATES_SOURCE[term], alert: DEADLINES.has(item.kind) }));
    const url = URL.createObjectURL(new Blob([buildDaysIcs(events, `UMD · ${formatTermName(term, language)} · ${t.title}`)], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `umd-important-dates-${term}.ics`;
    link.click(); countUse("dates");
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <section aria-label={t.title} className="mt-5 rounded-xl border border-[#e2e2e2] bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold">{t.title} <span className="font-normal text-[#595959]">· {formatTermName(term, language)}</span></h2>
      <button type="button" onClick={download} className="rounded-lg border border-[#8c8c8c] px-3 py-1.5 text-xs font-semibold text-[#404040] hover:bg-[#eeeeee]">{t.exportAll}</button>
    </div>
    <ul className="mt-2 divide-y divide-[#eeeeee]">{(open ? dates : dates.slice(0, 3)).map((item) => {
      const deadline = DEADLINES.has(item.kind);
      const soon = deadline && item.daysLeft <= 3;
      const left = item.daysLeft === 0 ? (item.end ? t.underWay : t.today) : item.daysLeft === 1 ? t.tomorrow : t.inDays.replace("{n}", String(item.daysLeft));
      return <li key={item.kind + item.date} className="flex items-start justify-between gap-3 py-2 text-sm">
        <div className="min-w-0">
          <p className={deadline ? "font-semibold text-[#1f1f1f]" : "text-[#404040]"}>{t.kinds[item.kind][0]}</p>
          {t.kinds[item.kind][1] && <p className="mt-0.5 text-xs leading-5 text-[#595959]">{t.kinds[item.kind][1]}</p>}
        </div>
        <div className="w-2/5 max-w-48 shrink-0 text-right"><p className="text-xs font-semibold tabular-nums text-[#404040]">{range(item)}</p><p className={`mt-0.5 text-xs ${soon ? "font-semibold text-[#c4122a]" : "text-[#595959]"}`}>{left}</p></div>
      </li>;
    })}</ul>
    {!open && dates.length > 3 && <button type="button" onClick={() => setOpen(true)} className="mt-1 text-xs font-semibold text-[#c4122a] hover:underline">{t.all.replace("{n}", String(dates.length))}</button>}
    <p className="mt-2 text-xs leading-5 text-[#595959]">{t.note} <a href={TERM_DATES_SOURCE[term]} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#c4122a] hover:underline">{t.source} ↗</a></p>
  </section>;
}
