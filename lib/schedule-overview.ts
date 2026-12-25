import { isAsyncOnline, meetingDays, meetingMinutes } from "./meeting-time";
import { WEEK_DAYS } from "./week-load";
import type { ScheduledSection, ScheduleOption } from "./planner";

const swatches = [
  ["#d3e4ff", "#1d5fc4"], ["#ffdcb8", "#c25700"], ["#cfeedd", "#14804a"],
  ["#e2d9ff", "#6a45c9"], ["#ffeb99", "#9a7400"], ["#c9eef5", "#087f96"],
  ["#ffd6e6", "#c2256b"], ["#e2f0b4", "#5f7d00"], ["#d9dcff", "#3f48c4"], ["#e4e4e4", "#5c5c5c"],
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
