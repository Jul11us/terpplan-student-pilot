"use client";

import { useState } from "react";
import { buildIcs, type IcsMeeting } from "@/lib/ics";
import { roomLabel } from "@/lib/room";
import { TERM_CALENDARS } from "@/lib/term-calendar";
import { isAsyncOnline, meetingDays as dayNames, meetingMinutes as minutes } from "@/lib/meeting-time";
import type { ScheduledSection } from "@/lib/planner";
import { countUse } from "@/lib/usage";
import { copy, meetingType, type Language } from "@/app/components/schedule-copy";

// `compact`: the button alone, for the planner's row of save and share buttons (its help is shown there).
export function CalendarExport({ sections, term, termName, language, incomplete, children, compact = false }: { sections: ScheduledSection[]; term: string; termName: string; language: Language; incomplete: boolean; children?: React.ReactNode; compact?: boolean }) {
  const t = copy[language];
  const calendar = TERM_CALENDARS[term];
  const [skipped, setSkipped] = useState<string[]>([]);

  const download = () => {
    if (!calendar) return;
    const meetings: IcsMeeting[] = [];
    const tba: string[] = [];
    for (const section of sections) {
      (section.meetings ?? []).forEach((meeting, index) => {
        const start = minutes(meeting.start_time), end = minutes(meeting.end_time), days = dayNames(meeting.days);
        // Asynchronous online work has no slot to put on a calendar and is not missing information.
        if (isAsyncOnline(meeting)) return;
        if (start === null || end === null || end <= start || !days.length) { tba.push(section.section_id); return; }
        const kind = meetingType(meeting.classtype);
        meetings.push({
          uid: `${term}-${section.section_id}-${index}@terpplan.com`,
          summary: `${section.course_id} ${kind ? t[kind] : ""}`.trim(),
          location: roomLabel(meeting.building, meeting.room, language),
          description: [`${section.section_id} · ${section.course_title}`, (section.instructors ?? []).join(", "), t.exportNote].filter(Boolean).join("\n"),
          days,
          start,
          end,
        });
      });
      if (!section.meetings?.length) tba.push(section.section_id);
    }
    setSkipped([...new Set(tba)]);
    const ics = buildIcs(meetings, calendar, `TerpPlan · ${termName}${incomplete ? (language === "zh" ? "（不完整）" : " (incomplete)") : ""}`);
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `terpplan-${termName.toLowerCase().replace(/\s+/g, "-")}.ics`;
    link.click(); countUse("calendar");
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const button = <button onClick={download} disabled={!calendar} className="rounded-lg bg-[#e21833] px-3 py-2 text-xs font-semibold text-white hover:bg-[#b5122b] disabled:opacity-50">{t.exportCalendar}</button>;
  // In a row of buttons, the notes go to their own line after the buttons.
  if (compact) return <>
    {button}
    {!calendar && <p className="order-last basis-full text-xs leading-5 text-[#595959]">{t.exportUnavailable}</p>}
    {skipped.length > 0 && <p className="order-last basis-full text-xs text-[#665000]">{t.exportSkipped} {skipped.join(", ")}</p>}
  </>;
  return <div className="mb-3 rounded-xl border border-[#e2e2e2] bg-white p-3 sm:p-4">
    <div className="flex flex-wrap items-center gap-3">
      {button}
      <p className="w-full text-xs leading-5 text-[#595959] sm:w-auto sm:min-w-0 sm:flex-1">{calendar ? t.exportHelp : t.exportUnavailable}</p>
    </div>
    {calendar && <p className="mt-2 text-xs leading-5 text-[#595959]">{t.exportNote}</p>}
    {skipped.length > 0 && <p className="mt-2 text-xs text-[#665000]">{t.exportSkipped} {skipped.join(", ")}</p>}
    {children && <div className="mt-3 border-t border-[#eeeeee] pt-3">{children}</div>}
  </div>;
}
