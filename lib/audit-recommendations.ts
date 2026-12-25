import { parseCount, type UmdSection } from "@/lib/umd";

export type AuditCandidate = {
  courseId: string;
  title: string;
  credits: string | null;
  sections: number;
  openSections: number;
  openSeats: number;
  knownSeatSections: number;
  averageGpa: number | null;
};

function creditText(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return String(value);
  if (typeof value === "string" && /^\d+(?:\.\d+)?(?:[–-]\d+(?:\.\d+)?)?$/.test(value.trim())) return value.trim();
  return null;
}

export function summarizeAuditCandidate(courseId: string, title: string, credits: unknown, sections: UmdSection[]): AuditCandidate {
  const usable = sections.filter((section) => !/-FC[A-Z0-9]*$/i.test(section.section_id ?? ""));
  const open = usable.map((section) => parseCount(section.open_seats));
  return {
    courseId,
    title,
    credits: creditText(credits),
    sections: usable.length,
    openSections: open.filter((count) => count !== null && count > 0).length,
    openSeats: open.reduce<number>((total, count) => total + (count ?? 0), 0),
    knownSeatSections: open.filter((count) => count !== null).length,
    averageGpa: null,
  };
}

export function compareAuditCandidates(left: AuditCandidate, right: AuditCandidate) {
  return Number(right.openSections > 0) - Number(left.openSections > 0)
    || right.openSeats - left.openSeats
    || left.courseId.localeCompare(right.courseId);
}

// Courses that can still be joined come first: over a whole Gen Ed category, full ones would fill the list.
const full = (candidate: AuditCandidate) => candidate.sections === 0 || (candidate.knownSeatSections > 0 && candidate.openSections === 0);

export function compareAuditCandidatesByGpa(left: AuditCandidate, right: AuditCandidate) {
  return Number(full(left)) - Number(full(right))
    || (right.averageGpa ?? -1) - (left.averageGpa ?? -1)
    || compareAuditCandidates(left, right);
}
