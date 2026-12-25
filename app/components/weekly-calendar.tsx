"use client";

import { useState } from "react";
import { roomLabel } from "@/lib/room";
import { isAsyncOnline, meetingDays as dayNames, meetingMinutes as minutes } from "@/lib/meeting-time";
import { buildingFor, mapsUrl, tightWalks } from "@/lib/campus-walk";
import { coursePalette } from "@/lib/schedule-overview";
import type { BusyBlock } from "@/lib/personal-schedule";
import type { ScheduledSection } from "@/lib/planner";
import { copy, DAYS, fill, meetingType, type Language } from "@/app/components/schedule-copy";
import { displayClock, hourLabel } from "@/lib/schedule-clock";
import "./schedule-results.css";

// A meeting's room label; the building opens in Google Maps when TerpPlan knows where it is.
export function RoomLink({ building, room, language, className = "" }: { building?: string | null; room?: string | null; language: Language; className?: string }) {
  const label = roomLabel(building, room, language);
  const place = /online|tba|tbd/i.test(label) ? null : buildingFor(building);
  if (!place) return <span className={className}>{label}</span>;
  return <a href={mapsUrl(place)} target="_blank" rel="noopener noreferrer" title={`${place.name} · ${copy[language].openMap}`} className={`pointer-events-auto relative z-10 underline decoration-dotted underline-offset-2 hover:text-[#c4122a] ${className}`}>{label}</a>;
}

export function WeeklyCalendar({ sections: courseSections, language, busyBlocks = [], onSelectSection, courseOrder }: { courseOrder?: string[]; sections: ScheduledSection[]; language: Language; busyBlocks?: BusyBlock[]; onSelectSection?: (section: ScheduledSection) => void }) {
  const t = copy[language];
  const personalIds = new Set(busyBlocks.map((block) => `personal-${block.id}`));
  const sections: ScheduledSection[] = [...courseSections, ...busyBlocks.map((block) => ({ course_id: `personal-${block.id}`, section_id: `personal-${block.id}`, course_title: block.label || (language === "zh" ? "固定日程" : "Commitment"), credits: null, instructorRatings: [], meetings: [{ days: block.days.join(" "), start_time: block.start, end_time: block.end }] }))];
  const knownStarts = sections.flatMap((section) => (section.meetings ?? []).flatMap((meeting) => minutes(meeting.start_time) === null ? [] : [minutes(meeting.start_time)!]));
  const knownEnds = sections.flatMap((section) => (section.meetings ?? []).flatMap((meeting) => minutes(meeting.end_time) === null ? [] : [minutes(meeting.end_time)!]));
  // The grid covers the hours that have classes (at least five), not a fixed 8am–10pm, so a schedule of
  // late-morning classes is not a short strip above a tall empty column.
  const firstMinute = knownStarts.length ? Math.floor(Math.min(...knownStarts) / 60) * 60 : 8 * 60;
  const lastMinute = Math.min(24 * 60, Math.max(firstMinute + 5 * 60, knownEnds.length ? Math.ceil(Math.max(...knownEnds) / 60) * 60 : 17 * 60));
  // Saturday and Sunday columns only when something meets then.
  const weekend = new Set(sections.flatMap((section) => (section.meetings ?? []).flatMap((meeting) => isAsyncOnline(meeting) ? [] : dayNames(meeting.days))));
  const gridDays = DAYS.filter((day) => (day !== "Sat" && day !== "Sun") || weekend.has(day));
  // 75px an hour, so a 50-minute class has room for its two lines even with enlarged text.
  const pixelsPerMinute = 1.25;
  const height = (lastMinute - firstMinute) * pixelsPerMinute;
  const unknown = new Set<string>();
  const online = new Set<string>();
  const walks = tightWalks(courseSections);
  for (const section of sections) if (!section.meetings?.length) unknown.add(section.section_id);
  const tones = coursePalette(courseOrder ?? courseSections.map(section => section.course_id));
  const colors = new Map(sections.map(section => [section.course_id, tones.get(section.course_id)?.[0] ?? "#eeeeee"]));
  const accent = (course: string) => tones.get(course)?.[1] ?? "#8c8c8c";
  const [mobileDay, setMobileDay] = useState("");
  const columnClass = "relative border-l border-[#e2e2e2] bg-[linear-gradient(to_bottom,transparent_74px,#e7e4dc_75px)] bg-[length:100%_75px]";
  // Phones show the week as a list by day; the 900px grid would need sideways scrolling there.
  const byDay = DAYS.map((day, dayIndex) => ({
    day,
    label: t.weekdays[dayIndex],
    items: sections.flatMap((section) => (section.meetings ?? []).flatMap((meeting, index) => {
      const start = minutes(meeting.start_time), end = minutes(meeting.end_time);
      if (isAsyncOnline(meeting) || start === null || end === null || end <= start || !dayNames(meeting.days).includes(day)) return [];
      const kind = meetingType(meeting.classtype);
      return [{ key: `${section.section_id}-${index}`, section, start, end, type: kind ? t[kind] : null, meeting }];
    })).sort((a, b) => a.start - b.start),
  })).filter((entry) => entry.items.length);
  const dayFilter = byDay.some(entry => entry.day === mobileDay) ? mobileDay : "";
  return <div className="weekly-calendar overflow-x-auto rounded-xl border border-[#e2e2e2] bg-white">
    {byDay.length > 1 && <div className="day-selector hidden" role="group" aria-label={language === "zh" ? "按天查看" : "Filter by day"}>
      <button type="button" aria-pressed={!dayFilter} onClick={() => setMobileDay("")}>{language === "zh" ? "全部" : "All"}</button>
      {byDay.map(entry => <button key={entry.day} type="button" aria-pressed={entry.day === dayFilter} onClick={() => setMobileDay(entry.day)}>{entry.label}</button>)}
    </div>}
    <div className="divide-y divide-[#eeeeee] sm:hidden">{byDay.filter(entry => !dayFilter || entry.day === dayFilter).map((entry) => <div key={entry.day} className="px-4 py-3">
      <p className="text-xs font-semibold tracking-wide text-[#595959]">{entry.label}</p>
      <div className="mt-2 space-y-2">{entry.items.map((item) => <div key={item.key} className="relative flex w-full gap-3 rounded-lg border border-[#eeeeee] p-2.5 text-left">
        {/* The whole card opens the section swap; the building is a separate link on top of it. */}
        <button type="button" disabled={!onSelectSection || personalIds.has(item.section.section_id)} onClick={() => onSelectSection?.(item.section)} aria-label={`${item.section.section_id} · ${displayClock(item.start, language)}–${displayClock(item.end, language)}`} className="absolute inset-0 rounded-lg enabled:hover:bg-[#f5f5f5]" />
        <span aria-hidden="true" className="pointer-events-none relative w-1 shrink-0 rounded-full" style={{ backgroundColor: accent(item.section.course_id) }} />
        <span className="pointer-events-none relative min-w-0 text-sm leading-5">
          <strong className="block text-[#1f1f1f]">{displayClock(item.start, language)}–{displayClock(item.end, language)}</strong>
          <span className="block text-[#595959]">{personalIds.has(item.section.section_id) ? item.section.course_title : item.section.section_id}{!personalIds.has(item.section.section_id) && item.type ? ` · ${item.type}` : ""}</span>
          {!personalIds.has(item.section.section_id) && <RoomLink building={item.meeting.building} room={item.meeting.room} language={language} className="block w-fit text-[#595959]" />}
        </span>
      </div>)}</div>
    </div>)}</div>
    <div className="hidden sm:grid" style={{ gridTemplateColumns: `58px repeat(${gridDays.length}, minmax(0, 1fr))`, minWidth: 58 + gridDays.length * 120 }}>
      <div className="sticky top-0 z-10 bg-white p-3 text-center text-xs text-[#595959]">ET</div>
      {gridDays.map((day) => <div key={day} className="sticky top-0 z-10 border-l border-[#e2e2e2] bg-white p-3 text-center text-xs font-semibold text-[#595959]">{t.weekdays[DAYS.indexOf(day)]}</div>)}
      <div className="relative" style={{ height }}>
        {/* Labels sit centred on their hour line, except the first and last, which would be half hidden under the day header or past the bottom edge. */}
        {Array.from({ length: (lastMinute - firstMinute) / 60 + 1 }, (_, index) => <span key={index} className={`absolute right-2 text-xs text-[#595959] ${index === 0 ? "translate-y-0.5" : index === (lastMinute - firstMinute) / 60 ? "-translate-y-full" : "-translate-y-1/2"}`} style={{ top: index * 60 * pixelsPerMinute }}>{hourLabel(firstMinute + index * 60, language)}</span>)}
      </div>
      {gridDays.map((day) => <div key={day} className={columnClass} style={{ height }}>
        {sections.flatMap((section) => (section.meetings ?? []).flatMap((meeting, index) => {
          const start = minutes(meeting.start_time);
          const end = minutes(meeting.end_time);
          const meetingDays = dayNames(meeting.days);
          if (isAsyncOnline(meeting)) { online.add(section.section_id); return []; }
          if (start === null || end === null || end <= start || !meetingDays.length) {
            unknown.add(section.section_id);
            return [];
          }
          if (!meetingDays.includes(day)) return [];
          const clippedStart = Math.max(start, firstMinute);
          const clippedEnd = Math.min(end, lastMinute);
          if (clippedEnd <= clippedStart) return [];
          const kind = meetingType(meeting.classtype);
          const shortType = kind ? t[`${kind}Short`] : null;
          const sectionNumber = section.section_id.slice(section.course_id.length + 1) || section.section_id;
          const room = roomLabel(meeting.building, meeting.room, language);
          const personal = personalIds.has(section.section_id);
          const title = (personal ? section.course_title : section.section_id) + " · " + displayClock(start, language) + "–" + displayClock(end, language) + (personal ? "" : " · " + room);
          return [<div key={section.section_id + "-" + day + "-" + index} className="class-block absolute inset-x-1 flex flex-col justify-center-safe overflow-hidden rounded-md border border-white/80 text-center text-xs leading-tight text-[#1f1f1f] shadow-sm" style={{ top: (clippedStart - firstMinute) * pixelsPerMinute, height: Math.max(30, (clippedEnd - clippedStart) * pixelsPerMinute), backgroundColor: colors.get(section.course_id), borderLeftColor: accent(section.course_id) }}>
            {/* The block opens the section swap; the building is a separate link on top of it. */}
            <button type="button" disabled={!onSelectSection || personal} onClick={() => onSelectSection?.(section)} title={title} aria-label={title} className="absolute inset-0 rounded-md enabled:hover:ring-2 enabled:hover:ring-inset enabled:hover:ring-[#8c8c8c]" />
            <div className="pointer-events-none relative px-1.5 py-1"><strong className="block truncate">{personal ? section.course_title : `${section.course_id} · ${sectionNumber}`}</strong>{/* Every block reads the same three lines: course, time, room · type. Enlarged text that does not fit
                loses the last line first (the room is also in the tooltip and the list below). */}<span className="block truncate">{displayClock(start, language)}–{displayClock(end, language)}</span>{!personal && <span className="block truncate"><RoomLink building={meeting.building} room={meeting.room} language={language} />{shortType ? " · " + shortType : ""}</span>}</div>
          </div>];
        }))}
      </div>)}
    </div>
    <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-[#e2e2e2] px-4 py-3 text-xs text-[#595959]">
      {[...colors].filter(([courseId]) => !personalIds.has(courseId)).map(([courseId]) => <span key={courseId} className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: accent(courseId) }} />{courseId}</span>)}
      {busyBlocks.length > 0 && <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-[#e2e2e2]" />{language === "zh" ? "个人日程" : "Personal commitments"}</span>}
    </div>
    {unknown.size > 0 ? <p className="border-t border-[#e2e2e2] bg-[#fff8d9] px-4 py-3 text-xs text-[#665000]">{t.warning} {t.unknown}: {[...unknown].join(", ")}</p> : <p className="border-t border-[#e2e2e2] px-4 py-3 text-xs text-[#595959]">{t.noUnknown}</p>}
    {online.size > 0 && <p className="border-t border-[#e2e2e2] px-4 py-3 text-xs text-[#595959]">{t.onlineAsync} {[...online].join(", ")}</p>}
    {walks.length > 0 && <div className="border-t border-[#e2e2e2] bg-[#fff8d9] px-4 py-3 text-xs text-[#665000]">
      <p className="font-semibold">{t.walkTitle}</p>
      <ul className="mt-1 list-disc space-y-1 pl-4">{walks.map((walk) => <li key={walk.day + walk.from.sectionId + walk.to.sectionId}>{fill(t.walkLine, { day: t.weekdays[DAYS.indexOf(walk.day as (typeof DAYS)[number])] ?? walk.day, from: walk.from.sectionId, fromBuilding: walk.from.building, end: displayClock(walk.from.end, language), to: walk.to.sectionId, toBuilding: walk.to.building, start: displayClock(walk.to.start, language), gap: walk.gapMinutes, walk: walk.walkMinutes })}</li>)}</ul>
      <p className="mt-2 text-xs text-[#665000]">{t.walkNote}</p>
    </div>}
  </div>;
}
