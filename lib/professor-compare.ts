// Two to four instructors side by side, for the compare page. Everything here is arithmetic on the cards the
// hover card already shows (lib/planetterp), plus two numbers made to be compared: a rating that allows for
// how few reviews it may rest on, and how an instructor grades next to others teaching the same courses.
// A lead is only marked when it is real: the leader has enough data behind it, the gap is larger than
// rounding noise, and the numbers answer the same question for everyone in the row.

import type { ProfessorCard } from "@/lib/planetterp";
import { isInstructorTba, normalizeProfessorName } from "@/lib/professor-name";

export const MIN_COMPARE = 2;
export const MAX_COMPARE = 4;
// Below these a number is shown but flagged, and never marked as the highest: three reviews or one small
// section say little about an instructor.
export const MIN_REVIEWS = 5;
export const MIN_STUDENTS = 30;

// How an instructor grades next to the other instructors of the same courses (lib/professor-baseline).
export type Leniency = {
  // Their average GPA minus the others' in the same courses, each course weighted by their own students:
  // +0.20 means their students averaged a fifth of a grade point above other instructors' students.
  delta: number;
  // Their graded students in the courses compared, how many courses that is, and the share of all their
  // graded students those courses hold (percent). A course only they have taught has nobody to compare with.
  students: number;
  courses: number;
  coverage: number;
};

// A card as /api/professor-compare returns it. The extras are missing on a card that failed to load, and
// `leniency` is also missing (not null) while the page is still asking for it.
export type CompareCard = ProfessorCard & { adjustedRating?: number | null; ratingPrior?: number | null; leniency?: Leniency | null };

// How many reviews at the campus-wide average every instructor is treated as starting with. With ten, an
// average from two reviews moves a sixth of the way from the campus average toward what those two said,
// and one from two hundred is left almost where it is.
export const PRIOR_REVIEWS = 10;

// A rating that can be compared between instructors with very different numbers of reviews: the average of
// their reviews and PRIOR_REVIEWS imaginary ones at `prior`, the average across all instructors. Without it
// a 5.0 from two reviews outranks a 4.5 from two hundred. Null when there are no reviews to adjust.
export function adjustedRating(average: number | null, reviews: number | null, prior: number): number | null {
  if (average === null || !reviews || reviews < 1) return null;
  return Math.round(((average * reviews + prior * PRIOR_REVIEWS) / (reviews + PRIOR_REVIEWS)) * 100) / 100;
}

export type CompareMetric = "rating" | "adjusted" | "reviews" | "gpa" | "leniency" | "aShare" | "withdrawRate";
export type CompareCell = { value: number | null; lead: boolean; thin: boolean };
export type CompareRow = {
  metric: CompareMetric;
  cells: CompareCell[];
  // The two best values are within the margin, so nobody is marked.
  close: boolean;
};
// "mixed": some instructors have grades in the chosen course and others only across all their courses.
// Those are different facts, so the grade rows are shown without a lead.
export type GradeScope = "course" | "all" | "mixed" | null;
export type ProfessorComparison = { rows: CompareRow[]; gradeScope: GradeScope };

// The names to compare from the address (?p=…&p=…): tidied, without repeats, blanks or "TBA", at most four
// unless a caller wants to know how many there would have been.
export function compareNames(values: string[], limit = MAX_COMPARE): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const raw of values) {
    const name = raw.trim().replace(/\s+/g, " ");
    const key = normalizeProfessorName(name);
    if (!name || name.length > 120 || isInstructorTba(name) || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
    if (names.length >= limit) break;
  }
  return names;
}

// The course typed into the compare page, as a course id ("cmsc 131" -> "CMSC131"), or "" when it is not one.
// The same shape lib/umd's courseIdIsValid accepts, repeated here so the page does not bundle that module.
export function compareCourse(text: string): string {
  const id = text.replace(/\s+/g, "").toUpperCase();
  return id.length <= 12 && /^[A-Z]{4}\d{3}[A-Z0-9]*$/.test(id) ? id : "";
}

// Share of enrolled students who withdrew, in percent. Withdrawals are not grades, so the base is graded
// plus withdrawn, unlike the letter percentages.
export function withdrawRate(grades: { students: number; withdrew: number } | null | undefined): number | null {
  if (!grades) return null;
  const enrolled = grades.students + grades.withdrew;
  return enrolled > 0 ? Math.round((grades.withdrew / enrolled) * 1000) / 10 : null;
}

type MetricRule = {
  metric: CompareMetric;
  // null: listed for context only, never a contest (a review count is not a quality).
  better: "high" | "low" | null;
  margin: number;
  // Depends on which grades the card holds (one course or all), so it is not ranked when those differ.
  grades: boolean;
  read: (card: CompareCard) => { value: number | null; thin: boolean };
};

const thinGrades = (card: ProfessorCard) => (card.grades?.students ?? card.gpa?.students ?? 0) < MIN_STUDENTS;

const RULES: MetricRule[] = [
  // The plain average is what PlanetTerp shows, so it is listed; the adjusted one is what gets ranked, and
  // needs no "little data" flag because having little data is exactly what it allows for.
  { metric: "rating", better: null, margin: 0, grades: false, read: (card) => ({ value: card.averageRating, thin: (card.reviewCount ?? 0) < MIN_REVIEWS }) },
  { metric: "adjusted", better: "high", margin: 0.1, grades: false, read: (card) => ({ value: card.adjustedRating ?? null, thin: false }) },
  { metric: "reviews", better: null, margin: 0, grades: false, read: (card) => ({ value: card.reviewCount, thin: false }) },
  { metric: "gpa", better: "high", margin: 0.05, grades: true, read: (card) => ({ value: card.gpa?.gpa ?? null, thin: thinGrades(card) }) },
  // Always across the instructor's own courses, each against its own course's other instructors, so it can
  // be ranked even when the chosen course's grades cannot.
  { metric: "leniency", better: "high", margin: 0.05, grades: false, read: (card) => ({ value: card.leniency?.delta ?? null, thin: (card.leniency?.students ?? 0) < MIN_STUDENTS }) },
  { metric: "aShare", better: "high", margin: 2, grades: true, read: (card) => ({ value: card.grades?.bands.find((band) => band.band === "A")?.percent ?? null, thin: thinGrades(card) }) },
  { metric: "withdrawRate", better: "low", margin: 1, grades: true, read: (card) => ({ value: withdrawRate(card.grades), thin: thinGrades(card) }) },
];

function scopeOf(cards: Array<CompareCard | null>): GradeScope {
  const scopes = new Set(cards.flatMap((card) => card?.grades ? [card.grades.scope] : card?.gpa ? [card.gpa.scope] : []));
  return scopes.size === 0 ? null : scopes.size > 1 ? "mixed" : [...scopes][0];
}

// One row per metric, one cell per instructor in the order given. A card that is still loading (null), was
// not matched or failed gives empty cells, so the columns always line up with the names.
export function compareProfessors(cards: Array<CompareCard | null>): ProfessorComparison {
  const gradeScope = scopeOf(cards);
  const rows = RULES.map((rule): CompareRow => {
    const cells: CompareCell[] = cards.map((card) => {
      const read = card?.matched ? rule.read(card) : { value: null, thin: false };
      return { value: read.value, lead: false, thin: read.value !== null && read.thin };
    });
    const ranked = cells.filter((cell): cell is CompareCell & { value: number } => cell.value !== null)
      .sort((a, b) => rule.better === "low" ? a.value - b.value : b.value - a.value);
    if (!rule.better || ranked.length < 2 || (rule.grades && gradeScope === "mixed")) return { metric: rule.metric, cells, close: false };
    const gap = Math.abs(ranked[0].value - ranked[1].value);
    // Rounded before comparing: 3.30 against 3.25 is a 0.05 gap, not 0.0499….
    const close = Math.round(gap * 1000) / 1000 < rule.margin;
    // The top value has to stand on enough data; a 5.0 from two reviews does not hand the lead to second place.
    if (!close && !ranked[0].thin) ranked[0].lead = true;
    return { metric: rule.metric, cells, close };
  });
  return { rows, gradeScope };
}

// True while a matched instructor's grading comparison has not arrived: the leniency row is not ranked
// until every number that will be in it is, so a lead does not appear and then move.
export function leniencyPending(cards: Array<CompareCard | null>): boolean {
  return cards.some((card) => card?.matched === true && card.leniency === undefined);
}

// The address of a comparison, so it can be linked to from a course's sections and shared.
export function compareHref(names: string[], courseId = ""): string {
  const params = new URLSearchParams();
  for (const name of compareNames(names)) params.append("p", name);
  if (courseId) params.set("course", courseId);
  const query = params.toString();
  return query ? `/instructor/compare?${query}` : "/instructor/compare";
}
