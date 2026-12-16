import { isAsyncOnline, meetingDays, meetingMinutes } from "./meeting-time";
import { WEEK_DAYS } from "./week-load";
import type { ScheduledSection, ScheduleOption } from "./planner";

const swatches = [
  ["#dceaff", "#4779b5"], ["#fce1d6", "#c26041"], ["#d8efe5", "#358368"],
  ["#ebe2fa", "#8056ae"], ["#fff0c8", "#b67b25"], ["#d4eff2", "#2a8392"],
  ["#fbe1eb", "#ae4d79"], ["#e9f1ce", "#739138"], ["#e1e4fa", "#535eba"], ["#f9e7cc", "#a96d2a"],
] as const;

// Use the same course order across all options, even when their sections are returned in a different order.
export function coursePalette(ids: string[]) {
  return new Map([...new Set(ids)].map((id, i) => [id, swatches[i % swatches.length]]));
}

export function duration(minutes: number, zh: boolean) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? h + (zh ? "小时" : "h") : "", m || !h ? m + (zh ? "分钟" : "m") : ""].filter(Boolean).join(zh ? "" : " ");
}

export function sectionChanges(options: ScheduleOption[], courseIds: string[]) {
  return courseIds.map(id => {
    const sections = options.map(option => option.selectedSections.find(section => section.course_id === id));
    return { id, sections, changed: new Set(sections.map(section => section?.section_id)).size > 1 };
  });
}

// Shared hour limits and weekend columns make the shape of each week comparable.
export function weekPreviews(sets: ScheduledSection[][]) {
  const columns = sets.map(sections => sections.flatMap(section => (section.meetings ?? []).flatMap(meeting => {
    const start = meetingMinutes(meeting.start_time), end = meetingMinutes(meeting.end_time);
    if (isAsyncOnline(meeting) || start === null || end === null || end <= start) return [];
    return meetingDays(meeting.days).map(day => ({ day, start, end, course: section.course_id }));
  })));
  const meetings = columns.flat();
  const days = WEEK_DAYS.filter((day, i) => i < 5 || meetings.some(meeting => meeting.day === day));
  const first = meetings.length ? Math.floor(Math.min(...meetings.map(m => m.start)) / 60) * 60 : 480;
  const last = meetings.length ? Math.ceil(Math.max(...meetings.map(m => m.end)) / 60) * 60 : 1020;
  return { columns, first, last, days };
}
