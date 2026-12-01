import { reviewThemes, type ReviewTheme } from "@/lib/review-themes";
import { BoundedCache } from "@/lib/bounded-cache";
import professorRatingData from "@/data/professor-ratings.json";
import { isInstructorTba, normalizeProfessorName } from "@/lib/professor-name";

export type ProfessorStatus = "ok" | "empty" | "unmatched" | "failed" | "tba" | "limited";

export type ProfessorSummary = {
  name: string;
  matched: boolean;
  status: ProfessorStatus;
  averageRating: number | null;
  reviewCount: number | null;
  sourceUrl: string | null;
  // Average GPA this instructor gave, from PlanetTerp's grade data: in this course when there is any,
  // otherwise across all their courses. Only filled when a course is given.
  gpa?: GpaSummary | null;
};

export type GpaSummary = { gpa: number; students: number; scope: "course" | "all" };

export type ReviewHighlight = {
  courseId: string | null;
  rating: number | null;
  created: string | null;
  excerpt: string;
  otherCourse: boolean;
  sourceUrl: string;
};

export type ProfessorReviews = ProfessorSummary & {
  highlights: ReviewHighlight[];
  // Themes counted across every review of this instructor (see lib/review-themes).
  themes?: ReviewTheme[];
};

const API_BASE = "https://planetterp.com/api/v1";
const CACHE_TTL_MS = 10 * 60_000;
const REVIEW_LIMIT = 3;
const EXCERPT_LIMIT = 280;
const MAX_SUMMARY_LOOKUPS = 40;
const cache = new BoundedCache<string, { expiresAt: number; value: Record<string, unknown> | null }>(200);

export { isInstructorTba, normalizeProfessorName };

async function fetchProfessor(name: string, includeReviews: boolean) {
  const key = (includeReviews ? "reviews|" : "summary|") + normalizeProfessorName(name);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const params = new URLSearchParams({ name: name.trim() });
  if (includeReviews) params.set("reviews", "true");
  const response = await fetch(API_BASE + "/professor?" + params.toString(), {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(7_000),
    cache: "no-store",
  });
  if (response.status === 400 || response.status === 404) {
    cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value: null });
    return null;
  }
  if (!response.ok) throw new Error("PlanetTerp returned " + response.status + ".");
  const payload: unknown = await response.json();
  const records = Array.isArray(payload)
    ? payload.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    : payload && typeof payload === "object" ? [payload as Record<string, unknown>] : [];
  const professor = records.find((item) => normalizeProfessorName(String(item.name ?? "")) === normalizeProfessorName(name));
  if (!professor) {
    cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value: null });
    return null;
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value: professor });
  return professor;
}

function summary(name: string, professor: Record<string, unknown> | null): ProfessorSummary {
  const rating = Number(professor?.average_rating);
  const averageRating = professor?.average_rating !== null && professor?.average_rating !== undefined && Number.isFinite(rating)
    ? rating
    : null;
  const slug = String(professor?.slug ?? "").trim();
  return {
    name: String(professor?.name ?? name),
    matched: Boolean(professor),
    status: !professor ? "unmatched" : averageRating === null ? "empty" : "ok",
    averageRating,
    reviewCount: professor?.review_count !== null && professor?.review_count !== undefined && Number.isFinite(Number(professor.review_count))
      ? Number(professor.review_count)
      : null,
    sourceUrl: slug ? "https://planetterp.com/professor/" + encodeURIComponent(slug) : null,
  };
}

export async function getProfessorSummary(name: string): Promise<ProfessorSummary> {
  const normalized = name.trim();
  if (!normalized || isInstructorTba(normalized)) {
    return { name: normalized || "TBA", matched: false, status: "tba", averageRating: null, reviewCount: null, sourceUrl: null };
  }
  try {
    return summary(normalized, await fetchProfessor(normalized, false));
  } catch {
    return { name: normalized, matched: false, status: "failed", averageRating: null, reviewCount: null, sourceUrl: null };
  }
}

// Every instructor PlanetTerp lists, built by scripts/build-professor-ratings.mjs: name, rating, slug.
let ratingIndex: Map<string, readonly [string, number | null, string]> | null = null;
function indexedSummary(name: string): ProfessorSummary | null {
  ratingIndex ??= new Map((professorRatingData.professors as [string, number | null, string][])
    .map((entry) => [normalizeProfessorName(entry[0]), entry] as const));
  const entry = ratingIndex.get(normalizeProfessorName(name));
  if (!entry) return null;
  const [indexedName, averageRating, slug] = entry;
  return {
    name: indexedName, matched: true, status: averageRating === null ? "empty" : "ok", averageRating, reviewCount: null,
    sourceUrl: "https://planetterp.com/professor/" + encodeURIComponent(slug),
  };
}

// The average rating across every instructor PlanetTerp has a rating for: what an instructor with no
// reviews would be expected to get, and so what a thin average is pulled toward (lib/professor-compare).
let priorRating: number | null = null;
export function ratingPrior(): number {
  if (priorRating === null) {
    const rated = (professorRatingData.professors as [string, number | null, string][]).flatMap((entry) => typeof entry[1] === "number" ? [entry[1]] : []);
    priorRating = rated.length ? Math.round((rated.reduce((sum, value) => sum + value, 0) / rated.length) * 100) / 100 : 3.5;
  }
  return priorRating;
}

export async function getProfessorSummaries(names: string[]) {
  const unique = [...new Map(names.map((name) => [normalizeProfessorName(name), name.trim()])).values()]
    .filter((name) => name && !isInstructorTba(name));
  const results: Record<string, ProfessorSummary> = {};
  // Instructors in the bundled index cost nothing; only the rest (new this term) go to PlanetTerp, within the limit.
  const unindexed = unique.filter((name) => {
    const found = indexedSummary(name);
    if (found) results[normalizeProfessorName(name)] = found;
    return !found;
  });
  const toFetch = unindexed.slice(0, MAX_SUMMARY_LOOKUPS);
  let cursor = 0;
  const worker = async () => {
    while (cursor < toFetch.length) {
      const name = toFetch[cursor++];
      results[normalizeProfessorName(name)] = await getProfessorSummary(name);
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, toFetch.length) }, worker));
  for (const name of unindexed.slice(MAX_SUMMARY_LOOKUPS)) {
    results[normalizeProfessorName(name)] = {
      name, matched: false, status: "limited", averageRating: null, reviewCount: null, sourceUrl: null,
    };
  }
  return results;
}

function excerptText(value: unknown) {
  const paragraph = String(value ?? "").trim().split(/\n\s*\n/, 1)[0].replace(/\s+/g, " ").trim();
  if (paragraph.length <= EXCERPT_LIMIT) return paragraph;
  const clipped = paragraph.slice(0, EXCERPT_LIMIT).replace(/\s+\S*$/, "").replace(/[.,;:]+$/, "");
  return (clipped || paragraph.slice(0, EXCERPT_LIMIT)) + "…";
}

function createdTime(value: unknown) {
  const stamp = Date.parse(String(value ?? ""));
  return Number.isFinite(stamp) ? stamp : 0;
}

const SPECIFICITY = /\b(homework|assignment|exam|midterm|final|quiz|lecture|workload|project|feedback|office\s*hours?|grading|curve|slides|lab|discussion|teaching|instructor|test|essay|paper|reading|extra\s*credit)\b/gi;

function reviewHighlights(reviews: unknown[], courseId: string, sourceUrl: string): ReviewHighlight[] {
  const wantedCourse = courseId.replace(/\s+/g, "").toUpperCase();
  const seen = new Set<string>();
  const ranked = reviews.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    const text = String(item.review ?? "").trim();
    const excerpt = excerptText(text);
    const fingerprint = text.replace(/\s+/g, " ").trim().toLocaleLowerCase("en-US").slice(0, 80);
    if (excerpt.length < 24 || (excerpt.match(/[A-Za-z]/g) ?? []).length < 12 || seen.has(fingerprint)) return [];
    seen.add(fingerprint);
    const reviewCourse = String(item.course ?? "").replace(/\s+/g, "").toUpperCase();
    const sameCourse = Boolean(wantedCourse) && reviewCourse === wantedCourse;
    const ratingNumber = Number(item.rating);
    const rating = item.rating === null || item.rating === undefined || !Number.isFinite(ratingNumber) ? null : ratingNumber;
    const createdStamp = createdTime(item.created);
    const ageDays = createdStamp ? Math.max(0, (Date.now() - createdStamp) / 86_400_000) : Infinity;
    const recency = ageDays < 365 ? 10 : ageDays < 1095 ? 5 : createdStamp ? 1 : 0;
    const specificity = (text.match(SPECIFICITY) ?? []).length;
    return [{
      courseId: reviewCourse || null,
      rating,
      created: item.created ? String(item.created) : null,
      excerpt,
      otherCourse: Boolean(reviewCourse) && !sameCourse,
      sourceUrl,
      sameCourse,
      bucket: rating === null ? "unknown" : rating <= 2 ? "low" : rating < 4 ? "mid" : "high",
      score: (sameCourse ? 100 : 0) + 8 * Math.min(specificity, 4) + recency + (text.length >= 40 && text.length <= 800 ? 5 : 0),
      createdStamp,
    }];
  });
  ranked.sort((a, b) => Number(b.sameCourse) - Number(a.sameCourse) || b.score - a.score || b.createdStamp - a.createdStamp || a.excerpt.localeCompare(b.excerpt));
  const chosen: typeof ranked = [];
  const buckets = new Set<string>();
  for (const item of ranked) {
    if (chosen.length >= REVIEW_LIMIT) break;
    if (buckets.has(item.bucket) && item.bucket !== "unknown") continue;
    chosen.push(item);
    buckets.add(item.bucket);
  }
  for (const item of ranked) {
    if (chosen.length >= REVIEW_LIMIT) break;
    if (!chosen.includes(item)) chosen.push(item);
  }
  return chosen.map(({ courseId, rating, created, excerpt, otherCourse, sourceUrl }) => ({
    courseId, rating, created, excerpt, otherCourse, sourceUrl,
  }));
}

export async function getProfessorReviews(name: string, courseId: string): Promise<ProfessorReviews> {
  const normalized = name.trim();
  if (!normalized || isInstructorTba(normalized)) {
    return { name: normalized || "TBA", matched: false, status: "tba", averageRating: null, reviewCount: null, sourceUrl: null, highlights: [] };
  }
  try {
    const professor = await fetchProfessor(normalized, true);
    const base = summary(normalized, professor);
    if (!professor) return { ...base, highlights: [] };
    const sourceUrl = base.sourceUrl ?? "https://planetterp.com/professor";
    const reviews = Array.isArray(professor.reviews) ? professor.reviews : [];
    const highlights = reviewHighlights(reviews, courseId, sourceUrl);
    const themes = reviewThemes(reviews.map((review) => review && typeof review === "object" ? String((review as Record<string, unknown>).review ?? "") : ""));
    return {
      ...base,
      status: highlights.length ? "ok" : "empty",
      reviewCount: reviews.length,
      sourceUrl,
      highlights,
      themes,
    };
  } catch {
    return { name: normalized, matched: false, status: "failed", averageRating: null, reviewCount: null, sourceUrl: null, highlights: [] };
  }
}

// UMD grade points. W and "Other" are not graded and are left out, as on PlanetTerp.
const GRADE_POINTS: Record<string, number> = { "A+": 4, A: 4, "A-": 3.7, "B+": 3.3, B: 3, "B-": 2.7, "C+": 2.3, C: 2, "C-": 1.7, "D+": 1.3, D: 1, "D-": 0.7, F: 0 };

// Letter bands for the "how this instructor grades" bar. Pluses and minuses are folded into their letter,
// which is the shape of the question a student is asking ("how many As?"), and W is kept separate because a
// withdrawal is not a grade: it is counted and shown, but never mixed into the letters or the average.
export const GRADE_BANDS = ["A", "B", "C", "D", "F"] as const;
export type GradeBand = (typeof GRADE_BANDS)[number];

export type GradeDistribution = {
  // One entry per letter, always all five and in order, so the bar has a fixed shape even at zero.
  bands: Array<{ band: GradeBand; students: number; percent: number }>;
  // Students who were graded; the percentages are shares of this, not of graded plus withdrawn.
  students: number;
  withdrew: number;
  semesters: number;
};

export function gradeDistribution(rows: unknown[]): GradeDistribution | null {
  const counts = new Map<GradeBand, number>(GRADE_BANDS.map((band) => [band, 0]));
  let students = 0, withdrew = 0;
  const semesters = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    if (typeof record.semester === "string" && record.semester) semesters.add(record.semester);
    for (const grade of Object.keys(GRADE_POINTS)) {
      const n = Number(record[grade]);
      if (!Number.isFinite(n) || n <= 0) continue;
      const band = grade[0] as GradeBand;
      counts.set(band, (counts.get(band) ?? 0) + n);
      students += n;
    }
    const w = Number(record.W);
    if (Number.isFinite(w) && w > 0) withdrew += w;
  }
  if (!students) return null;
  return {
    bands: GRADE_BANDS.map((band) => ({ band, students: counts.get(band) ?? 0, percent: Math.round((counts.get(band)! / students) * 1000) / 10 })),
    students,
    withdrew,
    semesters: semesters.size,
  };
}

// Grade points earned and students graded in a set of grade rows, before any rounding, so sums over
// several sets (an instructor's courses, a course's instructors) stay exact.
export function gradeTotals(rows: unknown[]): { points: number; students: number } {
  let points = 0, students = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    for (const [grade, value] of Object.entries(GRADE_POINTS)) {
      const n = Number((row as Record<string, unknown>)[grade]);
      if (Number.isFinite(n) && n > 0) { points += value * n; students += n; }
    }
  }
  return { points, students };
}

export function averageGpa(rows: unknown[]): { gpa: number; students: number } | null {
  const { points, students } = gradeTotals(rows);
  return students ? { gpa: Math.round((points / students) * 100) / 100, students } : null;
}

const gradeCache = new BoundedCache<string, { expiresAt: number; value: unknown[] }>(200);

// `keep: false` for a whole course's rows (every instructor, every term: a hundred kilobytes for a large
// course), which the caller sums up and keeps in that smaller form instead.
async function fetchGrades(params: Record<string, string>, signal?: AbortSignal, keep = true) {
  signal?.throwIfAborted();
  const key = JSON.stringify(params);
  const cached = gradeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const response = await fetch(API_BASE + "/grades?" + new URLSearchParams(params).toString(), {
    headers: { accept: "application/json" },
    signal: signal ?? AbortSignal.timeout(7_000),
    cache: "no-store",
  });
  // An unknown professor or course is a 4xx with an error message, which means "no grades".
  if (response.status >= 400 && response.status < 500) {
    gradeCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value: [] });
    return [];
  }
  if (!response.ok) throw new Error("PlanetTerp returned " + response.status + ".");
  const payload: unknown = await response.json();
  const value = Array.isArray(payload) ? payload : [];
  if (keep) gradeCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
  return value;
}

// Every grade row PlanetTerp has for one instructor (all their courses), and for one course (all its
// instructors). Both throw when PlanetTerp cannot be reached, so "no grades" and "could not ask" stay apart.
export function getProfessorGradeRows(name: string) {
  return fetchGrades({ professor: name.trim() });
}

export function getCourseGradeRows(courseId: string) {
  return fetchGrades({ course: courseId }, AbortSignal.timeout(12_000), false);
}

export async function getProfessorGpa(name: string, courseId: string, signal?: AbortSignal): Promise<GpaSummary | null> {
  const professor = name.trim();
  if (!professor || isInstructorTba(professor)) return null;
  try {
    const inCourse = averageGpa(await fetchGrades({ course: courseId, professor }, signal));
    if (inCourse) return { ...inCourse, scope: "course" };
    const overall = averageGpa(await fetchGrades({ professor }, signal));
    return overall ? { ...overall, scope: "all" } : null;
  } catch {
    return null;
  }
}

// The instructor's summary plus every course PlanetTerp lists them for, without repeats.
// null when PlanetTerp has no such instructor.
export async function getProfessorProfile(name: string): Promise<(ProfessorSummary & { courses: string[] }) | null> {
  const normalized = name.trim();
  if (!normalized || isInstructorTba(normalized)) return null;
  const professor = await fetchProfessor(normalized, false);
  if (!professor) return null;
  const courses = Array.isArray(professor.courses) ? [...new Set(professor.courses.map((course) => String(course).replace(/\s+/g, "").toUpperCase()))] : [];
  return { ...summary(normalized, professor), courses };
}

// Average GPA across every course the instructor has taught (PlanetTerp grade data).
export async function getProfessorOverallGpa(name: string): Promise<GpaSummary | null> {
  try {
    const overall = averageGpa(await fetchGrades({ professor: name.trim() }));
    return overall ? { ...overall, scope: "all" } : null;
  } catch {
    return null;
  }
}

// Everything one hover card shows: the rating, a few comment excerpts, the average GPA and how the grades
// were spread. `scope` says which question the grade numbers answer — this course, or all their courses —
// because an instructor's average in CMSC131 and across everything they teach are different facts.
export type ProfessorCard = ProfessorReviews & {
  gpa: GpaSummary | null;
  grades: (GradeDistribution & { scope: "course" | "all" }) | null;
  courseId: string | null;
};

export async function getProfessorCard(name: string, courseId: string): Promise<ProfessorCard> {
  const normalized = name.trim();
  const course = courseId.trim().toUpperCase();
  const reviews = await getProfessorReviews(normalized, course);
  // PlanetTerp's own spelling is what its grade data is keyed by; an unmatched instructor has no grades.
  const subject = reviews.matched ? reviews.name : normalized;
  if (!reviews.matched || isInstructorTba(normalized)) return { ...reviews, gpa: null, grades: null, courseId: course || null };
  try {
    const inCourse = course ? await fetchGrades({ course, professor: subject }) : [];
    const rows = inCourse.length ? inCourse : await fetchGrades({ professor: subject });
    const scope = inCourse.length ? "course" as const : "all" as const;
    const average = averageGpa(rows);
    const spread = gradeDistribution(rows);
    return {
      ...reviews,
      gpa: average ? { ...average, scope } : null,
      grades: spread ? { ...spread, scope } : null,
      courseId: course || null,
    };
  } catch {
    // The rating and comments are already in hand; losing the grade data should not lose them too.
    return { ...reviews, gpa: null, grades: null, courseId: course || null };
  }
}
