"use client";

import { useEffect, useState } from "react";
import { useDocumentLanguage } from "@/lib/document-language";
import Link from "next/link";
import { buildingFor, mapsUrl } from "@/lib/campus-walk";
import { readWeekDrafts, weekDiff, applyWeekChanges, classesOn, compareWeek, dayOf, pickWeekTerm, readMyWeeks, weekCredits, weekFromSections, weekSections, WEEK_DAYS, writeMyWeek, type MyWeeks, type UnscheduledKind, type WeekChange, type WeekClass } from "@/lib/my-week";
import { roomLabel } from "@/lib/room";
import { clock24, type MeetingTime } from "@/lib/meeting-time";
import { readSavedState, readLanguage, writeSavedState } from "@/lib/saved-state";
import { formatTermName } from "@/lib/seat-trends";
import { dayGaps, type Gap } from "@/lib/study-gaps";
import { readSyncMeta } from "@/lib/sync-meta";
import { isDemo, leaveDemo } from "@/lib/demo";
import { TERM_CALENDARS, termEnded, termInSession } from "@/lib/term-calendar";
import { PlanSync } from "@/app/components/plan-sync";
import { FinalExamsCard } from "@/app/components/final-exams-card";
import { examCoursesFromWeek, examsOver } from "@/lib/final-exams";
import { ImportantDates } from "@/app/components/important-dates";
import { nextDatedTerm, upcomingDates } from "@/lib/term-dates";
import { REGISTRATION_TERM } from "@/lib/terms";
import { ToolHeading } from "@/app/components/tool-heading";
import { SiteHeader } from "@/app/components/site-header";

type Language = "en" | "zh";

const copy = {
  en: {
    title: "My week", plan: "Plan courses", today: "Today", week: "This week", noClasses: "No classes",
    now: "In class now", next: "Next class", inMinutes: "in {n} min", doneToday: "No more classes today.", freeToday: "No classes today.",
    map: "Map", saved: "{term} · saved {date}", terms: "Saved terms",
    load: (courses: number, credits: number) => `${courses} ${courses === 1 ? "course" : "courses"} · ${credits} ${credits === 1 ? "credit" : "credits"}`, loadCourses: (courses: number) => `${courses} ${courses === 1 ? "course" : "courses"}`,
    loadPartial: "not counting {ids}", credits: (n: number) => `${n} cr`, courses: "Courses this term",
    notStarted: "{term} starts on {date}. These are the classes you saved for it.", notStartedUndated: "{term} has not started yet. These are the classes you saved for it.", ended: "{term} has ended.",
    empty: "No week saved yet. Import your schedule from Testudo, or build one in TerpPlan and tap “Use as my week” under the timetable.", emptyImport: "Import from Testudo", emptyButton: "Build a schedule",
    unscheduled: "Outside the timetable:", asyncTime: "Online · no fixed time", tbaTime: "Time to be announced", unknownTime: "Online or time to be announced",
    note: "Times and rooms are as they were when you saved. If a section changes, check Testudo and save your week again.",
    installTitle: "Keep it on your home screen",
    install: "iPhone (Safari): Share → Add to Home Screen. Android (Chrome): ⋮ → Add to Home screen or Install app. After one visit it opens without internet too.",
    changesTitle: "Your sections changed since you saved", changedWas: "Was", changedNow: "Now", gone: "No longer listed this term. Your saved information is kept; check Testudo.", update: "Update my week", updated: "Your saved week has been updated.", testudo: "Open Testudo",
    days: { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" },
    gapTitle: "{n} min free · rooms nearby with nothing booked", gapSit: "sit {n} min", gapWalk: "walk {a} min there, {b} min to class", gapMore: "More empty rooms",
    gapDepartment: "department room, may be locked",
  },
  zh: {
    title: "我的一周", plan: "规划课程", today: "今天", week: "本周课表", noClasses: "没有课",
    now: "正在上课", next: "下一节课", inMinutes: "{n} 分钟后", doneToday: "今天的课都上完了。", freeToday: "今天没有课。",
    map: "地图", saved: "{term} · 保存于 {date}", terms: "已保存的学期",
    load: (courses: number, credits: number) => `${courses} 门课 · ${credits} 学分`, loadCourses: (courses: number) => `${courses} 门课`,
    loadPartial: "未计入 {ids}", credits: (n: number) => `${n} 学分`, courses: "这学期的课",
    notStarted: "{term}{date}开课，下面是你为这学期保存的课。", notStartedUndated: "{term}还没开始，下面是你为这学期保存的课。", ended: "{term}已经结束。",
    empty: "还没有保存课表。可以从 Testudo 导入你的课表，或者在 TerpPlan 排好课后点课表下面的“设为我的一周”。", emptyImport: "从 Testudo 导入", emptyButton: "去排课",
    unscheduled: "未排入时间格的课程：", asyncTime: "线上 · 无固定时间", tbaTime: "时间待公布", unknownTime: "线上课程或时间待定",
    note: "时间和教室是保存时的信息。如果班次有变化，请以 Testudo 为准，并重新保存。",
    installTitle: "放到手机主屏幕",
    install: "iPhone（Safari）：分享 → 添加到主屏幕。Android（Chrome）：⋮ → 添加到主屏幕或安装应用。打开过一次之后，没有网络也能打开。",
    changesTitle: "保存之后，这些班次有变化", changedWas: "原来", changedNow: "现在", gone: "本学期已经找不到这个班次，已保留原信息，请到 Testudo 确认。", update: "更新我的一周", updated: "已更新保存的课表。", testudo: "打开 Testudo",
    days: { Mon: "周一", Tue: "周二", Wed: "周三", Thu: "周四", Fri: "周五", Sat: "周六", Sun: "周日" },
    gapTitle: "空档 {n} 分钟 · 附近没有预约的教室", gapSit: "能坐 {n} 分钟", gapWalk: "走过去 {a} 分钟，再到下一节 {b} 分钟", gapMore: "更多空教室",
    gapDepartment: "系里的教室，可能上锁",
  },
} as const;

// After the account's copy replaced this device's, the page starts over from it (one function, so sync does not restart).
const reloadPage = () => window.location.reload();

const clock = (value:number,language:Language) => {
  if(language==="zh")return clock24(value);
  const hour = Math.floor(value / 60), minute = value % 60;
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
};

function ClassRow({ item, language, highlight = false }: { item: WeekClass; language: Language; highlight?: boolean }) {
  const t = copy[language];
  const building = buildingFor(item.building);
  return <li className={`flex items-start justify-between gap-3 rounded-xl border px-3 py-2.5 ${highlight ? "border-[#8c8c8c] bg-[#eeeeee]" : "border-[#e2e2e2] bg-white"}`}>
    <div className="min-w-0 text-sm">
      <p className="font-semibold text-[#1f1f1f]">{clock(item.start,language)}–{clock(item.end,language)}</p>
      <p className="mt-0.5 text-[#595959]">{item.courseId}{item.kind ? ` · ${item.kind}` : ""} <span className="text-[#595959]">· {item.courseTitle}</span></p>
      <p className="mt-0.5 text-xs text-[#595959]">{roomLabel(item.building, item.room, language)}{building ? ` · ${building.name}` : ""}</p>
    </div>
    {building && <a href={mapsUrl(building)} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-lg border border-[#d4d4d4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#404040] hover:bg-[#f5f5f5]">{t.map} ↗</a>}
  </li>;
}

type GapRoomResult = { building: string; room: string; size: number; general: boolean; walkIn: number; walkOut: number; sit: number };

// Rooms to sit in during one gap today, asked from the server when online (nothing is shown offline, or
// while the room data is for another term than the saved week).
function GapRooms({ gap, day, term, language }: { gap: Gap; day: number; term: string; language: Language }) {
  const t = copy[language];
  const [rooms, setRooms] = useState<GapRoomResult[]>([]);
  useEffect(() => {
    if (!navigator.onLine) return;
    let active = true;
    const params = new URLSearchParams({ term, day: String(day), start: String(gap.start), end: String(gap.end), from: gap.from.building ?? "", to: gap.to.building ?? "" });
    void fetch(`/api/rooms/gap?${params}`)
      .then((response) => response.ok ? response.json() as Promise<{ active: boolean; rooms: GapRoomResult[] }> : null)
      .then((body) => { if (active && body?.active) setRooms(body.rooms); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [gap.start, gap.end, gap.from.building, gap.to.building, day, term]);
  if (!rooms.length) return null;
  return <li className="rounded-xl border border-dashed border-[#d4d4d4] bg-[#f5f5f5] px-3 py-2.5">
    <p className="text-xs font-semibold text-[#315c43]">{t.gapTitle.replace("{n}", String(gap.end - gap.start))}</p>
    <ul className="mt-1.5 space-y-1">{rooms.map((room) => <li key={room.building + room.room} className="text-xs text-[#595959]">
      <span className="font-semibold text-[#1f1f1f]">{room.building} {room.room}</span> · {t.gapSit.replace("{n}", String(room.sit))} · <span className="text-[#595959]">{t.gapWalk.replace("{a}", String(room.walkIn)).replace("{b}", String(room.walkOut))}</span>
      {!room.general && <span className="text-[#7d5c00]"> · {t.gapDepartment}</span>}
    </li>)}</ul>
    <Link href="/rooms" className="mt-1.5 inline-block text-xs font-semibold text-[#c4122a] hover:underline">{t.gapMore} →</Link>
  </li>;
}

export default function MyWeekPage() {
  const [language, setLanguage] = useState<Language>("en");
  useDocumentLanguage(language);
  // Every saved term's week, and the one on screen (the term in session, else the next to start).
  const [weeks, setWeeks] = useState<MyWeeks | undefined>(undefined);
  const [selected, setSelected] = useState("");
  const [drafts,setDrafts] = useState<MyWeeks>({});
  const [preview,setPreview] = useState(false);
  const [demo,setDemo] = useState(false);
  const [picks,setPicks] = useState<Record<string,string[]>>({});
  const [now, setNow] = useState(() => new Date());
  const [changes, setChanges] = useState<WeekChange[]>([]);
  const [justUpdated, setJustUpdated] = useState(false);
  // Credits read while checking the sections, for a week saved without them (by term and course).
  const [lookedUp, setLookedUp] = useState<Record<string, number>>({});
  // A device that has synced with an account before keeps My week in step with it here too.
  const [syncing, setSyncing] = useState(false);
  const week = weeks === undefined ? undefined : (preview ? drafts : weeks)[selected] ?? null;
  const ids = week && week.planSlot ? picks[week.term+":"+week.planSlot] : undefined;
  const different = week && ids?.length ? weekDiff(week,ids) : [];
  useEffect(() => {
    const load = window.setTimeout(() => {
      setLanguage(readLanguage());
      const saved = readMyWeeks();
      setWeeks(saved);
      const savedDrafts=readWeekDrafts();
      const params=new URL(window.location.href).searchParams;
      const term=params.get("term") || pickWeekTerm(saved) || pickWeekTerm(savedDrafts) || "";
      const openDraft=!!savedDrafts[term] && (params.get("draft")==="1" || !saved[term]);
      setDrafts(savedDrafts);
      setPreview(openDraft);
      setDemo(isDemo());
      setPicks(readSavedState().chosen ?? {});
      setSelected(openDraft || saved[term] ? term : pickWeekTerm(saved) ?? "");
      setSyncing(Boolean(readSyncMeta().account) && !isDemo());
    }, 0);
    // "Next class" and "in N min" follow the clock.
    const tick = window.setInterval(() => setNow(new Date()), 30_000);
    return () => { window.clearTimeout(load); window.clearInterval(tick); };
  }, []);
  useEffect(() => {
    if (preview || !week || !navigator.onLine) return;
    let cancelled = false;
    const sections = weekSections(week);
    const courses = [...new Set(sections.map((item) => item.courseId))];
    void Promise.all(courses.map(async (courseId) => {
      try {
        const response = await fetch(`/api/course?id=${encodeURIComponent(courseId)}&term=${encodeURIComponent(week.term)}`);
        if (!response.ok) return [];
        const payload = await response.json() as { course?: { name?: string; credits?: unknown }; sections?: Array<{ section_id?: string; number?: string; meetings?: (MeetingTime & { classtype?: string | null })[] }> };
        if (!Array.isArray(payload.sections)) return [];
        const credits = Number(payload.course?.credits);
        if (!cancelled && Number.isFinite(credits) && credits > 0) setLookedUp((current) => current[`${week.term}:${courseId}`] === credits ? current : { ...current, [`${week.term}:${courseId}`]: credits });
        const listed = payload.sections;
        return sections.filter((item) => item.courseId === courseId).map(({ sectionId, courseTitle }) => {
          const match = listed.find((section) => (section.section_id ?? `${courseId}-${section.number}`) === sectionId);
          if (!match) return [sectionId, null] as const;
          const title = typeof payload.course?.name === "string" ? payload.course.name : courseTitle;
          const fresh = weekFromSections([{ course_id: courseId, course_title: title, section_id: sectionId, meetings: match.meetings }], week.term, week.termName);
          return [sectionId, { classes: fresh.classes, unscheduled: fresh.sections![0].unscheduled, courseTitle: title }] as const;
        });
      } catch {
        return []; // Offline or the lookup failed: this course is simply not checked.
      }
    })).then((entries) => { if (!cancelled) setChanges(compareWeek(week, Object.fromEntries(entries.flat()))); });
    return () => { cancelled = true; };
  }, [week,preview]);
  const updateWeek = () => {
    if (!week) return;
    const next = applyWeekChanges(week, changes);
    if (writeMyWeek(next)) { setWeeks((current) => ({ ...current, [next.term]: next })); setJustUpdated(true); }
  };
  const chooseTerm = (term:string,showDraft=!weeks?.[term])=>{
    setSelected(term);setPreview(showDraft);setChanges([]);setJustUpdated(false);
    const url=new URL(window.location.href);
    url.searchParams.set("term",term);
    if(showDraft) url.searchParams.set("draft","1"); else url.searchParams.delete("draft");
    window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
  };

  const t = copy[language];
  // The week on screen, or the term being registered for when there is none (or its dates are over), else the next with dates ahead. Waits for the
  // saved weeks, so the server and client HTML match.
  const datesTerm = weeks === undefined ? null : week && upcomingDates(week.term, now).length ? week.term : upcomingDates(REGISTRATION_TERM, now).length ? REGISTRATION_TERM : nextDatedTerm(now);
  const describeMeetings = (classes: WeekClass[], unscheduled: UnscheduledKind[]) => [
    ...classes.map((item) => `${item.days.map((day) => t.days[day as keyof typeof t.days].slice(0, 3)).join(" ")} ${clock(item.start,language)}–${clock(item.end,language)} · ${roomLabel(item.building, item.room, language)}`),
    ...unscheduled.map((kind) => kind === "async" ? t.asyncTime : kind === "tba" ? t.tbaTime : t.unknownTime),
  ].join("; ") || t.tbaTime;
  const switchLanguage = () => { const next = language === "en" ? "zh" : "en"; setLanguage(next); writeSavedState({ language: next }); };
  const termName = (term: string) => formatTermName(term, language);
  // The today box is for the term in session; another term's week says when it starts, or that it is over.
  const live = week ? termInSession(week.term, now) : false;
  const firstDay = week ? TERM_CALENDARS[week.term]?.firstDay : undefined;
  const startDate = firstDay ? new Date(`${firstDay}T12:00:00`).toLocaleDateString(language === "zh" ? "zh-CN" : "en-US", { month: "long", day: "numeric" }) : "";

  const today = dayOf(now);
  const minuteNow = now.getHours() * 60 + now.getMinutes();
  const todays = week ? classesOn(week, today) : [];
  const current = todays.find((item) => item.start <= minuteNow && minuteNow < item.end);
  const upcoming = todays.find((item) => item.start > minuteNow);
  const todayGaps = dayGaps(todays) as Array<Gap & { from: WeekClass; to: WeekClass }>;
  const shownDays = WEEK_DAYS.filter((day) => (day !== "Sat" && day !== "Sun") || (week && classesOn(week, day).length));
  const savedDate = week?.savedAt ? new Date(week.savedAt).toLocaleDateString(language === "zh" ? "zh-CN" : "en-US", { month: "short", day: "numeric" }) : "";
  const savedTerms = [...new Set([...Object.keys(weeks ?? {}),...Object.keys(drafts)])].sort();
  const load = week ? weekCredits(week, Object.fromEntries(Object.entries(lookedUp).filter(([key]) => key.startsWith(week.term + ":")).map(([key, credits]) => [key.slice(week.term.length + 1), credits]))) : null;

  return <main lang={language} className="tool-page week">
    <SiteHeader language={language} onLanguage={switchLanguage} current="week" />
    <div className="mx-auto max-w-[76rem] px-5 pb-12 pt-6 sm:px-8 tool-narrow">
      <PlanSync active={syncing} language={language} onApplied={reloadPage} />
      <ToolHeading icon="calendar" label={language === "zh" ? "课表" : "Schedule"} title={t.title} action={["/rooms", language === "zh" ? "找空教室" : "Find a room"]} />
      {demo && <div className="my-3 rounded-xl bg-[#fff6df] px-4 text-sm">{language==="zh"?"示例模式 · 本周课表仅供试用":"Demo mode · Sample week"} <button className="min-h-11 font-semibold underline" onClick={leaveDemo}>{language==="zh"?"退出示例":"Leave sample"}</button></div>}
      {savedTerms.length > 1 && <div role="group" aria-label={t.terms} className="mt-3 flex flex-wrap gap-2">{savedTerms.map((term) => <button key={term} type="button" aria-pressed={term === selected} onClick={() => chooseTerm(term)}
        className={`min-h-8 rounded-full border px-3 text-xs font-semibold ${term === selected ? "border-[#1f1f1f] bg-[#1f1f1f] text-white" : "border-[#d4d4d4] bg-white text-[#595959] hover:bg-[#f5f5f5]"}`}>{termName(term)}</button>)}</div>}
      {drafts[selected] && <div className="my-3 flex flex-wrap items-center gap-3 text-sm">
        <strong>{preview ? (language==="zh"?"本机草稿":"Local draft") : t.title}</strong>
        {(!preview || weeks?.[selected]) && <button className="min-h-11 rounded-lg border bg-white px-3" onClick={()=>chooseTerm(selected,!preview)}>{preview?t.title:(language==="zh"?"查看草稿":"View draft")}</button>}
      </div>}
      {!!week?.missing?.length && <p role="alert" className="my-2 rounded-xl bg-[#fff6df] p-3 text-sm text-amber-900">{language==="zh"?"部分课表 · 未排入 ":"Partial week · Missing "}{week.missing.join(", ")}</p>}
      {!!different.length && <p className="my-2 text-sm">{language==="zh"?"与计划 "+week?.planSlot+" 的班次差异":"Changes from Plan "+week?.planSlot} · {different.join(", ")} <a href="/plan" className="underline">{t.plan} →</a></p>}
      {week && <p className="mt-2 text-xs text-[#595959]">{t.saved.replace("{term}", termName(week.term)).replace("{date}", savedDate)}</p>}
      {/* What the week adds up to. A course whose credits are not known (saved before they were kept, and offline) is named, not counted as 0. */}
      {load && load.courses.length > 0 && <section aria-label={t.courses} className="mt-3">
        <p className="text-sm font-semibold text-[#1f1f1f]">{load.total > 0 ? t.load(load.courses.length, load.total) : t.loadCourses(load.courses.length)}{load.total > 0 && load.unknown.length > 0 && <span className="ml-1.5 text-xs font-normal text-[#595959]">({t.loadPartial.replace("{ids}", load.unknown.join(language === "zh" ? "、" : ", "))})</span>}</p>
        <ul className="mt-1.5 flex flex-wrap gap-1.5">{load.courses.map((course) => <li key={course.courseId}><a href={`/course/${course.courseId}`} className="inline-flex items-baseline gap-1.5 rounded-lg border border-[#e2e2e2] bg-white px-2 py-1 text-xs hover:border-[#c4122a]"><span className="font-semibold text-[#404040]">{course.courseId}</span>{course.credits !== null && <span className="text-[#595959]">{t.credits(course.credits)}</span>}</a></li>)}</ul>
      </section>}
      {week === null && <div className="mt-5 rounded-2xl border border-[#e2e2e2] bg-[#fafafa] p-5"><p className="text-sm leading-6 text-[#595959]">{t.empty}</p><div className="mt-3 flex flex-wrap gap-2"><Link href="/plan#import" className="rounded-lg bg-[#e21833] px-3 py-2 text-xs font-semibold text-white">{t.emptyImport}</Link><Link href="/plan" className="rounded-lg border border-[#8c8c8c] bg-white px-3 py-2 text-xs font-semibold text-[#404040]">{t.emptyButton}</Link></div></div>}
      {week && <a className="mt-3 flex min-h-11 items-center justify-between rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm font-semibold text-[#b11026]" href={"/gpa?source="+week.term+(preview?"%3Adraft":"%3Aweek")}>{preview?(language==="zh"?"仅用草稿里的课程算 GPA":"Estimate GPA from draft only"):language==="zh"?"用本周课表算 GPA":"Estimate GPA from my week"}<span>↗</span></a>}
      {week && !preview && changes.length > 0 && <section role="status" className="mt-5 rounded-2xl border border-[#ecd67a] bg-[#fff8d9] p-4 text-[#665000]">
        <h2 className="text-sm font-semibold">⚠ {t.changesTitle}</h2>
        <ul className="mt-2 space-y-2 text-xs leading-5">{changes.map((change) => <li key={change.sectionId}>
          <p className="font-semibold text-[#665000]">{change.sectionId}</p>
          <p><span className="font-medium">{t.changedWas}:</span> {describeMeetings(change.before, change.beforeUnscheduled)}</p>
          {change.after !== null ? <p><span className="font-medium">{t.changedNow}:</span> {describeMeetings(change.after, change.afterUnscheduled)}</p> : <p className="font-medium">{t.gone}</p>}
        </li>)}</ul>
        <div className="mt-3 flex flex-wrap gap-2">{changes.some((change) => change.after) && <button type="button" onClick={updateWeek} className="rounded-lg bg-[#e21833] px-3 py-2 text-xs font-semibold text-white">{t.update}</button>}<a href="https://app.testudo.umd.edu/" target="_blank" rel="noopener noreferrer" className="rounded-lg border border-[#ecd67a] bg-white px-3 py-2 text-xs font-semibold text-[#665000]">{t.testudo} ↗</a></div>
      </section>}
      {week && justUpdated && !changes.length && <p role="status" className="mt-5 rounded-xl bg-[#eeeeee] px-4 py-3 text-xs text-[#315c43]">✓ {t.updated}</p>}
      {week && !live && <p role="status" className="mt-5 rounded-xl border border-[#e2e2e2] bg-[#fafafa] px-4 py-3 text-xs leading-5 text-[#595959]">{(termEnded(week.term, now) ? t.ended : startDate ? t.notStarted : t.notStartedUndated).replace("{term}", termName(week.term)).replace("{date}", startDate)}</p>}
      {week && <>
        {live && <section aria-label={t.today} className="mt-5 rounded-2xl border border-[#e2e2e2] bg-[#fafafa] p-4">
          <h2 className="text-xs font-semibold tracking-wide text-[#595959]">{t.today} · {t.days[today]}</h2>
          {current ? <p className="mt-2 text-sm font-semibold text-[#315c43]">{t.now}</p>
            : upcoming ? <p className="mt-2 text-sm font-semibold text-[#315c43]">{t.next} · {t.inMinutes.replace("{n}", String(upcoming.start - minuteNow))}</p>
            : <p className="mt-2 text-sm text-[#595959]">{todays.length ? t.doneToday : t.freeToday}</p>}
          {todays.length > 0 && <ul className="mt-3 space-y-2">{todays.map((item) => {
            // A gap after this class that has not ended yet: rooms to sit in until the next one.
            const gap = todayGaps.find((candidate) => candidate.from === item && candidate.end > minuteNow);
            return [<ClassRow key={item.sectionId + item.start} item={item} language={language} highlight={item === (current ?? upcoming)} />,
              gap && week ? <GapRooms key={`gap-${gap.start}`} gap={gap} day={WEEK_DAYS.indexOf(today)} term={week.term} language={language} /> : null];
          })}</ul>}
        </section>}
        <section aria-label={t.week} className="mt-6">
          <h2 className="text-xs font-semibold tracking-wide text-[#595959]">{t.week}</h2>
          <div className="mt-2 space-y-4">{shownDays.map((day) => { const list = classesOn(week, day); return <div key={day}>
            <h3 className={`text-sm font-semibold ${live && day === today ? "text-[#c4122a]" : "text-[#1f1f1f]"}`}>{t.days[day]}</h3>
            {list.length ? <ul className="mt-1.5 space-y-2">{list.map((item) => <ClassRow key={item.sectionId + item.start} item={item} language={language} />)}</ul> : <p className="mt-1 text-xs text-[#595959]">{t.noClasses}</p>}
          </div>; })}</div>
        </section>
        {week.unscheduled.length > 0 && <div className="mt-4 text-xs text-[#595959]"><p>{t.unscheduled}</p><ul className="mt-1 space-y-1">{weekSections(week).filter((section) => section.unscheduled.length).map((section) => <li key={section.sectionId}>{section.sectionId}{section.courseTitle !== section.courseId ? ` · ${section.courseTitle}` : ""} · {describeMeetings([], section.unscheduled)}</li>)}</ul></div>}
        {!examsOver(week.term, now) && <div className="mt-5"><FinalExamsCard term={week.term} courses={examCoursesFromWeek(week)} language={language} /></div>}
        <p className="mt-5 text-xs leading-5 text-[#595959]">{t.note}</p>
      </>}
      {datesTerm && <ImportantDates key={datesTerm} term={datesTerm} now={now} language={language} />}
      <section className="mt-6 rounded-xl border border-[#e2e2e2] bg-white p-4"><h2 className="text-sm font-semibold">{t.installTitle}</h2><p className="mt-1 text-xs leading-5 text-[#595959]">{t.install}</p></section>
    </div>
  </main>;
}
