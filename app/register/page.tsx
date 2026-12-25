"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useDocumentLanguage } from "@/lib/document-language";
import { readLanguage, writeSavedState } from "@/lib/saved-state";
import { readRegistrationDay, registrationCourseKey, registrationDayIsSaved, replaceRegistrationSection, savedReminder, setRegistrationDone, subscribeRegistrationDay, writeRegistrationDay, type RegistrationDay } from "@/lib/registration-day";
import { RegistrationCountdown } from "@/app/components/registration-countdown";
import { formatTermName } from "@/lib/seat-trends";
import { countUse } from "@/lib/usage";
import { isDemo, leaveDemo } from "@/lib/demo";
import { readSavedState } from "@/lib/saved-state";
import { normalizeBusyBlocks, type BusyBlock } from "@/lib/personal-schedule";
import { isAsyncOnline } from "@/lib/meeting-time";
import type { SeatSummary } from "@/lib/seat-summary";
import { formatSeatReadTime } from "@/lib/seat-time";
import { LIVE_SEATS_MS, liveRegistration, type Alternative } from "@/lib/registration-seats";
import { ToolHeading } from "@/app/components/tool-heading";
import { SiteHeader } from "@/app/components/site-header";

type Language = "en" | "zh";

const copy = {
  en: {
    sample: "Sample courses", sampleNote: "These come from the sample schedule, not your own plan.", leaveSample: "Leave sample", home: "Back to planner", eyebrow: "Registration day", title: (term: string) => `Register for ${term}`,
    none: "Nothing saved yet. Build a schedule in TerpPlan, then open \"Registration-day view\" from the registration checklist under the timetable.", goPlan: "Go to the planner",
    noTime: "Add your registration date and time on the TerpPlan home page to see a countdown here.",
    testudo: "Open Testudo", copyAll: "Copy all", copied: "Copied", copyFailed: "Copy failed. Select the text and copy it manually.",
    registered: "Registered", full: "Full", backups: "If it is full, try:", noBackups: "No backup section in your other options.",
    progress: (done: number, total: number) => `${done} of ${total} registered`,
    missing: "Not placed in this schedule, so not listed:",
    saved: (when: string) => `Saved from TerpPlan ${when}. Schedule changes update this list; changing a section clears its registered mark.`,
    confirm: "Seats can go between two readings; confirm each section in Testudo. TerpPlan cannot register you.",
    seats: (n: number) => `${n} open`, gone: "Not listed now", seatsRead: (when: string) => `Seats read ${when}. Updates every minute while this page is open.`, seatsFailed: "Live seats could not be read. What you see is from when you saved.", refresh: "Refresh seats", refreshing: "Reading…",
    openNow: "Open now and fits your list:", noneOpen: "No open section fits the rest of your list right now.", use: "Use this one", useNote: "Only this list changes, not your planner.", unchecked: (ids: string) => `Not checked against ${ids}: no meeting time is known.`, backupTag: "your backup", online: "Online, no set time",
    saveFailed: "Browser storage is unavailable. Changes stay in this tab for now; keep it open and retry saving before reloading or closing it.", retrySave: "Retry saving",
  },
  zh: {
    sample: "这是示例课程", sampleNote: "它们来自示例课表，不是你自己的选课清单。", leaveSample: "退出示例", home: "返回排课", eyebrow: "选课当天", title: (term: string) => `${term} 选课`,
    none: "还没有保存选课清单。先在 TerpPlan 排好课，再在课表下方的选课清单里点“打开‘选课当天’页面”。", goPlan: "去排课",
    noTime: "在 TerpPlan 首页顶部填上你的注册日期和时间，这里就会显示倒计时。",
    testudo: "打开 Testudo", copyAll: "全部复制", copied: "已复制", copyFailed: "复制失败，请手动选中文字复制。",
    registered: "已注册", full: "已满", backups: "满了的话可以试：", noBackups: "其他方案里没有这门课的备选班次。",
    progress: (done: number, total: number) => `已注册 ${done} / ${total} 门`,
    missing: "这些课没能排进这个方案，所以不在清单里：",
    saved: (when: string) => `清单保存于 ${when}。课表改动会同步到这里；更换班次后需重新勾选已注册。`,
    confirm: "两次读取之间余位可能变化，请在 Testudo 中确认每个班次。TerpPlan 不能替你注册。",
    seats: (n: number) => `${n} 个空位`, gone: "目前查不到", seatsRead: (when: string) => `余位读取于 ${when}，页面打开时每分钟更新。`, seatsFailed: "暂时读不到实时余位，下面是你保存清单时的情况。", refresh: "刷新余位", refreshing: "正在读取…",
    openNow: "现在有空位、也放得进清单的班次：", noneOpen: "暂时没有放得进清单的空位班次。", use: "换成这个", useNote: "只改这份清单，不改排课页。", unchecked: (ids: string) => `没能和 ${ids} 核对冲突：不知道上课时间。`, backupTag: "你的备选", online: "线上，无固定时间",
    saveFailed: "浏览器暂时无法保存。改动暂留在这个标签页中；请保持页面打开，并在刷新或关闭前重试保存。", retrySave: "重试保存",
  },
} as const;

export default function RegisterPage() {
  const [language, setLanguage] = useState<Language>("en");
  useDocumentLanguage(language);
  const [day, setDay] = useState<RegistrationDay | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [demo, setDemo] = useState(false);
  const [reminder, setReminder] = useState({ date: "", time: "" });
  const [copied, setCopied] = useState("");
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [buffer, setBuffer] = useState(0);
  const [busy, setBusy] = useState<BusyBlock[]>([]);
  // The last answer about seats, for the term and courses it was asked for.
  const [live, setLive] = useState<{ key: string; seats: Record<string, SeatSummary>; failed: boolean } | null>(null);
  const [reading, setReading] = useState(false);
  const [refreshes, setRefreshes] = useState(0);
  const t = copy[language];
  const seatsKey = day ? `${day.term}|${day.courses.map((course) => course.courseId).sort().join(",")}` : "";

  // Seats now, then every minute while the page is on screen: on registration day it sits next to Testudo for a while.
  useEffect(() => {
    if (!seatsKey) return;
    const [term, ids] = seatsKey.split("|");
    if (!ids) return;
    let active = true, inFlight = false;
    const read = async () => {
      if (inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      setReading(true);
      const seats = await fetch(`/api/seats?term=${encodeURIComponent(term)}&ids=${encodeURIComponent(ids)}`)
        .then(async (response) => response.ok ? ((await response.json()) as { seats?: Record<string, SeatSummary> }).seats ?? null : null).catch(() => null);
      inFlight = false;
      if (!active) return;
      // A failed reading keeps the last seats with their time, and says so.
      setLive((last) => seats ? { key: seatsKey, seats, failed: false } : { key: seatsKey, seats: last?.key === seatsKey ? last.seats : {}, failed: true });
      setReading(false);
      if (seats) countUse("liveSeats");
    };
    void read();
    const timer = window.setInterval(() => void read(), LIVE_SEATS_MS);
    const onVisible = () => void read();
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [seatsKey, refreshes]);

  useEffect(() => { countUse("register"); }, []);
  useEffect(() => {
    // Read after the first render, so the server and client HTML match.
    const load = () => {
      const saved = readRegistrationDay();
      setDay(saved);
      const persisted = registrationDayIsSaved();
      setSaveFailed(!persisted);
      if (persisted) setReminder(saved ? savedReminder(saved.termName) : { date: "", time: "" });
    };
    /* eslint-disable react-hooks/set-state-in-effect */
    setLanguage(readLanguage());
    load();
    setDemo(isDemo());
    const preferences = readSavedState().preferences;
    setBusy(normalizeBusyBlocks(preferences?.busyBlocks ?? []));
    setBuffer(preferences?.bufferMinutes ?? 0);
    setLoaded(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    return subscribeRegistrationDay(load);
  }, []);

  const write = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key); setFailed(false);
      window.setTimeout(() => setCopied((current) => current === key ? "" : current), 1500);
    } catch { setFailed(true); }
  };
  const changeDone = (courseId: string, section: string, registered: boolean) => {
    if (!day) return;
    const next = setRegistrationDone(day.term, courseId, section, registered);
    setDay(next);
    const persisted = registrationDayIsSaved();
    setSaveFailed(!persisted);
    if (persisted) setReminder(next ? savedReminder(next.termName) : { date: "", time: "" });
  };
  const swapSection = (courseId: string, from: string, to: string) => {
    if (!day) return;
    setDay(replaceRegistrationSection(day.term, courseId, from, to));
    setSaveFailed(!registrationDayIsSaved());
  };
  const seats = live?.key === seatsKey ? live.seats : {};
  const liveCourses = day ? liveRegistration(day, seats, busy, buffer) : [];
  // The oldest of the readings, so the time shown is never fresher than one of the counts.
  const readAt = formatSeatReadTime(Object.values(seats).flatMap((item) => item.readAt ?? []).sort()[0], language);
  const timesOf = (item: Alternative) => item.meetings.map((meeting) => isAsyncOnline(meeting) ? t.online : `${meeting.days} ${meeting.start_time}–${meeting.end_time}`).join(" · ");
  const retrySave = () => {
    const latest = readRegistrationDay();
    if (latest) writeRegistrationDay(latest);
    setDay(latest);
    setSaveFailed(!registrationDayIsSaved());
  };
  const chip = (key: string, text: string, large = false) => <button type="button" onClick={() => void write(key, text)} title={t.copied} className={`rounded-lg border border-[#d4d4d4] bg-[#fafafa] font-mono font-semibold text-[#1f1f1f] hover:bg-white ${large ? "px-3 py-2 text-base" : "px-2 py-1 text-xs"}`}>{copied === key ? `✓ ${t.copied}` : text}</button>;
  const when = day ? new Date(day.savedAt).toLocaleString(language === "zh" ? "zh-CN" : "en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";

  return <main lang={language} className="tool-page register">
    <SiteHeader language={language} onLanguage={() => { const next = language === "en" ? "zh" : "en"; setLanguage(next); writeSavedState({ language: next }); }} />
    <div className="mx-auto max-w-[76rem] px-5 pb-16 pt-8 sm:px-8 tool-narrow">
      <ToolHeading icon="audit" label="Testudo" title={day ? t.title(/^\d{6}$/.test(day.term) ? formatTermName(day.term, language) : day.termName) : t.eyebrow} action={["/plan", language === "zh" ? "打开排课" : "Open planner"]} />
      {demo && <div role="note" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ecd67a] bg-[#fff8d9] px-4 py-3 text-sm text-[#574400]"><p><strong>{t.sample}</strong> · {t.sampleNote}</p><button type="button" onClick={leaveDemo} className="rounded-lg border border-[#d4a300] bg-white px-3 py-1.5 text-xs font-semibold">{t.leaveSample}</button></div>}
      {saveFailed && <p role="alert" className="mt-3 rounded-xl border border-[#ecd67a] bg-[#fff8d9] px-4 py-3 text-xs leading-5 text-[#665000]">{t.saveFailed} <button type="button" onClick={retrySave} className="font-semibold underline underline-offset-2">{t.retrySave}</button></p>}
      {loaded && !day && <div className="mt-4 rounded-xl border border-[#e2e2e2] bg-[#fafafa] px-4 py-4"><p className="text-sm leading-6 text-[#595959]">{t.none}</p><Link href="/plan" className="mt-3 inline-flex min-h-9 items-center rounded-lg bg-[#e21833] px-4 text-sm font-semibold text-white hover:bg-[#b5122b]">{t.goPlan} →</Link></div>}
      {day && <>
        <div className="mt-4 rounded-2xl border border-[#e2e2e2] bg-white p-4">
          {reminder.date && reminder.time ? <RegistrationCountdown date={reminder.date} time={reminder.time} language={language} large /> : <p className="text-xs text-[#595959]">{t.noTime}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a href="https://app.testudo.umd.edu/" target="_blank" rel="noreferrer" className="rounded-lg bg-[#e21833] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#b5122b]">{t.testudo} ↗</a>
            <button type="button" onClick={() => void write("all", day.courses.map((course) => `${course.courseId} ${course.section}`).join("\n"))} className="rounded-lg border border-[#8c8c8c] bg-white px-4 py-2.5 text-sm font-semibold text-[#404040] hover:bg-[#eeeeee]">{copied === "all" ? `✓ ${t.copied}` : t.copyAll}</button>
            <span className="text-xs text-[#595959]" aria-live="polite">{t.progress(day.done.length, day.courses.length)}</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#595959]">
            <button type="button" disabled={reading} onClick={() => setRefreshes((count) => count + 1)} className="font-semibold text-[#c4122a] hover:underline disabled:opacity-60">{reading ? t.refreshing : t.refresh}</button>
            <span role="status">{live?.failed ? t.seatsFailed : readAt ? t.seatsRead(readAt) : ""}</span>
          </div>
        </div>
        {failed && <p role="alert" className="mt-3 text-xs text-[#a50f22]">{t.copyFailed}</p>}
        <ol className="mt-4 space-y-3">{day.courses.map((course, index) => {
          const now = liveCourses[index];
          // Before the first reading (or without one) the list shows what was true when it was saved.
          const isFull = now.state === "unknown" ? course.full : now.state === "full";
          const replace = now.state === "full" || now.state === "gone";
          const done = day.done.includes(registrationCourseKey(day.term, course.courseId, course.section));
          return <li key={course.courseId} className={`rounded-2xl border p-4 ${done ? "border-[#d4d4d4] bg-[#eeeeee]" : "border-[#e2e2e2] bg-white"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className={`text-sm text-[#595959] ${done ? "line-through" : ""}`}>{course.title}{isFull || now.state === "gone" ? <span className="ml-2 inline-block rounded-full bg-[#fdeef0] px-1.5 py-0.5 text-xs font-semibold text-[#c4122a]">{isFull ? t.full : t.gone}</span> : now.state === "open" && <span className={`ml-2 inline-block rounded-full px-1.5 py-0.5 text-xs font-semibold ${now.open! <= 3 ? "bg-[#fff8d9] text-[#665000]" : "bg-[#eaf4ec] text-[#367047]"}`}>{t.seats(now.open!)}</span>}</p>
                <div className="mt-2 flex flex-wrap gap-2">{chip(`${course.courseId}:course`, course.courseId, true)}{chip(`${course.courseId}:section`, course.section, true)}</div>
              </div>
              <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm font-medium text-[#404040]"><input type="checkbox" checked={done} onChange={(event) => changeDone(course.courseId, course.section, event.target.checked)} className="h-4 w-4 accent-[#404040]" />{t.registered}</label>
            </div>
            {!done && replace && <div className="mt-3 rounded-lg border border-[#ecd67a] bg-[#fff8d9] p-3 text-xs text-[#574400]">
              {now.alternatives.length ? <><p className="font-semibold">{t.openNow}</p><ul className="mt-2 space-y-2">{now.alternatives.map((item) => <li key={item.section} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {chip(`${course.courseId}:${item.section}`, item.section)}<span className="font-semibold">{t.seats(item.open)}</span>{item.saved && <span>· {t.backupTag}</span>}<span className="min-w-0 flex-1 basis-40">{timesOf(item)}</span>
                <button type="button" onClick={() => swapSection(course.courseId, course.section, item.section)} className="rounded-md border border-[#8c8c8c] bg-white px-2 py-1 font-semibold text-[#404040] hover:bg-[#eeeeee]">{t.use}</button>
              </li>)}</ul><p className="mt-2">{t.useNote}{now.unchecked.length > 0 && ` ${t.unchecked(now.unchecked.join(", "))}`}</p></> : <p>{t.noneOpen}</p>}
            </div>}
            {!done && !(replace && now.alternatives.length) && <div className="mt-3 border-t border-[#eeeeee] pt-2 text-xs text-[#595959]">{course.backups.length ? <><span>{t.backups}</span> <span className="mt-1 flex flex-wrap gap-1.5">{course.backups.map((backup) => <span key={backup.section} className="inline-flex items-center gap-1">{chip(`${course.courseId}:${backup.section}`, backup.section)}{backup.full && <span className="text-xs font-semibold text-[#c4122a]">{t.full}</span>}</span>)}</span></> : t.noBackups}</div>}
          </li>;
        })}</ol>
        {day.missing.length > 0 && <p className="mt-3 rounded-lg border border-[#f0bcc4] bg-[#fdeef0] px-3 py-2 text-xs text-[#a50f22]">{t.missing} {day.missing.join(", ")}</p>}
        <p className="mt-4 text-xs leading-5 text-[#595959]">{t.confirm} {!saveFailed && t.saved(when)}</p>
      </>}
    </div>
  </main>;
}
