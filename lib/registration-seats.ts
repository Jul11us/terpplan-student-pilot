// Live seats for the registration-day list: what each chosen section has open right now and, for one that
// has filled, the sections of the same course that are open and fit the rest of the list.

import { hasUnknownTime, type MeetingTime } from "@/lib/meeting-time";
import type { BusyBlock } from "@/lib/personal-schedule";
import type { RegistrationDay } from "@/lib/registration-day";
import { sectionFit } from "@/lib/seat-swap";
import type { SeatSummary } from "@/lib/seat-summary";

// While the page is open and visible; the server keeps a reading for a minute, so asking more often gives nothing new.
export const LIVE_SEATS_MS = 60_000;
const MAX_ALTERNATIVES = 4;

export type SeatState = "open" | "full" | "gone" | "unknown";
// saved: it was a backup in the student's other options.
export type Alternative = { section: string; open: number; saved: boolean; meetings: MeetingTime[] };
// unchecked: other courses on the list whose times are not known, so the alternatives may still clash with them.
export type LiveCourse = { courseId: string; state: SeatState; open: number | null; alternatives: Alternative[]; unchecked: string[] };

const DAY_CODES: Record<string, string> = { Mon: "M", Tue: "Tu", Wed: "W", Thu: "Th", Fri: "F", Sat: "Sa", Sun: "Su" };
export const busyMeetings = (blocks: BusyBlock[]): MeetingTime[] => blocks.map((block) => ({ personal: true, days: block.days.map((day) => DAY_CODES[day] ?? "").join(""), start_time: block.start, end_time: block.end }));

export function liveRegistration(day: Pick<RegistrationDay, "courses">, seats: Record<string, SeatSummary | undefined>, busy: BusyBlock[] = [], bufferMinutes = 0): LiveCourse[] {
  const slotOf = (courseId: string, section: string) => seats[courseId]?.slots?.find((slot) => slot.id === `${courseId}-${section}`);
  return day.courses.map((course) => {
    const slots = seats[course.courseId]?.slots;
    const chosen = slotOf(course.courseId, course.section);
    // No answer for the course is not the same as Testudo no longer listing the section, and seat readings leave
    // Freshman Connection (FC) sections out.
    const state: SeatState = !slots?.length || (!chosen && course.section.startsWith("FC")) ? "unknown" : !chosen ? "gone" : chosen.open === null ? "unknown" : chosen.open > 0 ? "open" : "full";
    let alternatives: Alternative[] = [], unchecked: string[] = [];
    if (state === "full" || state === "gone") {
      const others = day.courses.filter((other) => other !== course).map((other) => ({ courseId: other.courseId, meetings: slotOf(other.courseId, other.section)?.meetings }));
      // Online work without a set time is known: hasUnknownTime does not count it.
      unchecked = others.filter((other) => !other.meetings || hasUnknownTime(other.meetings)).map((other) => other.courseId);
      const rest = [...busyMeetings(busy), ...others.flatMap((other) => other.meetings ?? [])];
      const saved = new Set(course.backups.map((backup) => backup.section));
      alternatives = (slots ?? []).flatMap((slot) => {
        const section = slot.id?.slice(course.courseId.length + 1);
        return section && section !== course.section && (slot.open ?? 0) > 0 && sectionFit(slot.meetings, rest, bufferMinutes) === "fits"
          ? [{ section, open: slot.open!, saved: saved.has(section), meetings: slot.meetings }] : [];
      }).sort((a, b) => Number(b.saved) - Number(a.saved) || b.open - a.open || a.section.localeCompare(b.section)).slice(0, MAX_ALTERNATIVES);
    }
    return { courseId: course.courseId, state, open: chosen?.open ?? null, alternatives, unchecked };
  });
}
