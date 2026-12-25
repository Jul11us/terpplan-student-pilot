import { isAsyncOnline } from "@/lib/meeting-time";
import { roomLabel } from "@/lib/room";
import type { CoursePayload, Meeting, Section } from "@/app/plan/types";

export function sectionId(section: Section, courseId: string) {
  return String(section.section_id || (section.number ? `${courseId}-${section.number}` : "")).toUpperCase();
}

export const termSeasons: Record<string, { en: string; zh: string }> = {
  "01": { en: "Spring", zh: "春季" }, "05": { en: "Summer", zh: "夏季" },
  "08": { en: "Fall", zh: "秋季" }, "12": { en: "Winter", zh: "冬季" },
};

export function termLabel(term: string, language: "en" | "zh") {
  const season = termSeasons[term.slice(4)];
  if (!/^\d{6}$/.test(term) || !season) return term;
  const year = Number(term.slice(0, 4)) + (term.slice(4) === "12" ? 1 : 0);
  return language === "en" ? `${season.en} ${year}` : `${year} ${season.zh}`;
}

export function dayNames(raw: string | null | undefined) {
  if (!raw) return [];
  const text = raw.toUpperCase().replace(/[^A-Z]/g, "");
  const tokens: [string, string][] = [["TH", "Thu"], ["TU", "Tue"], ["SA", "Sat"], ["SU", "Sun"], ["M", "Mon"], ["W", "Wed"], ["F", "Fri"], ["T", "Tue"]];
  const found: string[] = [];
  for (let i = 0; i < text.length;) {
    const token = tokens.find(([needle]) => text.startsWith(needle, i));
    if (token) { found.push(token[1]); i += token[0].length; } else i += 1;
  }
  return found;
}

export function minutes(raw: string | null | undefined): number | null {
  if (!raw || /tba/i.test(raw)) return null;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})\s*([ap]m)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (match[3]) { if (hour === 12) hour = 0; if (match[3].toLowerCase() === "pm") hour += 12; }
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

export const zhDays: Record<string, string> = { Mon: "周一", Tue: "周二", Wed: "周三", Thu: "周四", Fri: "周五", Sat: "周六", Sun: "周日" };

export function displayTime(meeting: Meeting, language: "en" | "zh") {
  const start = minutes(meeting.start_time), end = minutes(meeting.end_time), days = dayNames(meeting.days);
  if (isAsyncOnline(meeting)) return language === "en" ? "Online · no set time" : "线上 · 无固定时间";
  if (start === null || end === null || !days.length || end <= start) return language === "en" ? "Time TBA" : "时间待定";
  const clock = (value: number) => {
    const hour = Math.floor(value / 60), minute = value % 60;
    return `${hour % 12 || 12}:${String(minute).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
  };
  return `${days.map((day) => language === "zh" ? zhDays[day] ?? day : day).join(" ")} · ${clock(start)}–${clock(end)} · ${roomLabel(meeting.building, meeting.room, language)}`;
}

export function count(value: unknown) {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value);
  return null;
}

// "4", or a range such as "1–3" for variable-credit courses. umd.io may already send a range string.
export function creditsText(course: CoursePayload["course"]) {
  const raw = course?.credits;
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim().replace(/\s*-\s*/, "–") : "";
  if (!/^\d+(\.\d+)?(–\d+(\.\d+)?)?$/.test(text)) return null;
  const max = typeof course?.max_credits === "number" ? course.max_credits : null;
  return max && !text.includes("–") ? `${text}–${max}` : text;
}
