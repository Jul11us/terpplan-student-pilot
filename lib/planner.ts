import { areaFor, buildingFor, sectionAreas, summarizeWalks, type CampusArea, CAMPUS_AREA_KEYS } from "@/lib/campus-walk";
import { freeStretches } from "@/lib/week-load";
import { isAsyncOnline, meetingDays as dayNames, meetingMinutes as minutes } from "@/lib/meeting-time";
import { isInstructorTba, normalizeProfessorName, type ProfessorSummary } from "@/lib/planetterp";
import { normalizeBusyBlocks, validBuffer, type BusyBlock } from "@/lib/personal-schedule";
import { shownScore } from "@/lib/score-display";
import { findSavedOption, savedOptionSections } from "@/lib/option-choice";

export type PlanMeeting = {
  days?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  classtype?: string | null;
  building?: string | null;
  room?: string | null;
};

export type PlanSection = {
  section_id?: string;
  number?: string;
  seats?: string | number | null;
  open_seats?: string | number | null;
  waitlist?: string | number | null;
  holdfile?: string | number | null;
  instructors?: string[];
  meetings?: PlanMeeting[];
};

export type PlanCourse = {
  course_id: string;
  title: string;
  credits: number | null;
  sections: PlanSection[];
  seatCheckedAt?: string;
  pinnedSectionId?: string;
  instructors?: string[];
  excludedSectionIds?: string[];
  // Average GPA each instructor gave (PlanetTerp), by normalized name; only looked up when preferGpa is on.
  instructorGpa?: Record<string, number>;
};

export type PlanPreferences = {
  earliestStart?: string | null;
  // Classes starting before this time ("HH:MM") lose points; "off" turns that off. Default 9:00.
  earlyBefore?: string | null;
  excludedDays?: string[];
  windowStart?: string | null;
  windowEnd?: string | null;
  strictTime?: boolean;
  openSeatsOnly?: boolean;
  waitlistCourseId?: string;
  includeFreshmanConnection?: boolean;
  busyBlocks?: BusyBlock[];
  bufferMinutes?: number;
  // Rank sections whose instructors gave higher grades first.
  preferGpa?: boolean;
  // Rank schedules that fit into fewer days on campus first.
  preferFewerDays?: boolean;
  // Only use sections that meet in these parts of campus (see CAMPUS_AREAS). Empty means anywhere.
  campusAreas?: string[];
  // Rank schedules with less walking between buildings first.
  preferNearbyClasses?: boolean;
};

export type ScheduledSection = PlanSection & {
  course_id: string;
  course_title: string;
  section_id: string;
  credits: number | null;
  instructorRatings: ProfessorSummary[];
  seatCheckedAt?: string;
  // Average GPA of this section's instructors in this course, when it was looked up and known.
  instructorGpa?: number | null;
};

export type ScorePart = {
  key: "base" | "rating" | "gpa" | "longWalks" | "early" | "unknown" | "window" | "full" | "walks" | "days" | "walkTime";
  points: number;
  // How many of the thing were counted (minutes for gaps, meetings for early classes, ...), when it helps explain.
  count?: number;
  // The time it is measured against, when the student chose it ("9am" for early classes).
  at?: string;
};

export type ScheduleOption = {
  selectedSections: ScheduledSection[];
  totalCredits: number;
  score: number;
  // What the score is made of, so the page can explain it. points add up to score.
  scoreParts: ScorePart[];
  professorRating: number | null;
  // Mean of the sections' instructor GPAs, when the GPA preference is on and any is known.
  averageGpa: number | null;
  gapMinutes: number;
  // Times a week the estimated walk to the next class is longer than the gap before it.
  tightWalkCount: number;
  // Estimated minutes a week spent walking between classes, and the parts of campus they meet in.
  walkMinutes: number;
  campusAreas: CampusArea[];
  earliestStart: string | null;
  latestEnd: string | null;
  campusDays: string[];
  timeFitPercent: number | null;
  unknownSectionIds: string[];
  fullSectionIds: string[];
};

// Warnings are sent as codes so the page can show them in the viewer's language.
export type PlanWarning =
  | { code: "courseNotFound" | "noSectionsListed" | "noValidSections" | "courseLoadFailed" | "noEligibleSections" | "noSelectedInstructors" | "allSectionsExcluded"; courseId: string }
  | { code: "pinnedSectionUnavailable"; courseId: string; sectionId: string }
  | { code: "pinnedSectionPreferenceConflict"; courseId: string; sectionId: string }
  | { code: "sectionsSkipped"; courseId: string; count: number }
  | { code: "ratingsLimited"; count: number }
  | { code: "earlierReading"; courseId: string; checkedAt: string }
  | { code: "someCoursesOmitted" | "noConflictFree" | "searchLimit" | "allOptionsFull" | "tbaTimes" | "gpaLookupTimedOut" };

// What naming a waitlist course did to the options: "shown" when an option uses one of its full sections,
// "noFull" when none of its sections is full (so the options are the ones it would get anyway), "noFit" when
// its full sections cannot be combined with the other courses and preferences.
export type WaitlistOutcome = { courseId: string; status: "shown" | "noFull" | "noFit" };

export type PlannerResult = {
  options: ScheduleOption[];
  warnings: PlanWarning[];
  truncated: boolean;
  diagnostics?: PlanDiagnosis[];
  repairs?: PlanRepair[];
  waitlist?: WaitlistOutcome;
  similar?: SimilarReason;
};

// Why some of the options are nearly the same week. `oneTime`: courses with a single meeting time left among
// the sections with a seat, and how many other times are full. `unused`: every option has a full section of the
// course instead; the ids are the courses that always clash with the time that has seats, if any. `loosen`: settings that rule out a clearly
// different week which is about as good; each was checked by finding such a week.
export type SimilarReason = { oneTime: Array<{ courseId: string; fullTimes: number; unused?: string[] }>; loosen: PlanRepair[] };

export type PlanDiagnosis = {
  code: "excludedDay" | "earliestStart" | "timeWindow" | "busyBlock" | "fullSections" | "waitlistSeatUnavailable" | "fcSections" | "sectionFilters" | "courseConflict" | "bufferConflict" | "combinationConflict" | "campusAreas";
  courseIds: string[];
  day?: string;
  blockId?: string;
  sectionIds?: string[];
  time?: string;
  sample?: { days: string[]; leftStart: string; leftEnd: string; rightStart: string; rightEnd: string };
};
export type PlanRepair = {
  kind: "allowDay" | "clearEarliest" | "relaxWindow" | "clearBuffer" | "removeBlock" | "allowFull" | "unpin" | "resetFilters" | "removeCourse" | "clearCampusAreas";
  day?: string;
  blockId?: string;
  courseId?: string;
  sectionIds: string[];
  // How big a change this is for the student (REPAIR_COST); repairs come smallest first.
  cost?: number;
  // One schedule that works after the change, to preview before applying it; full sections are marked.
  preview?: Array<{ courseId: string; sectionId: string; full: boolean; meetings: Array<{ days: string; start: string; end: string }> }>;
};

// Smallest change first: another section of a course they pinned, then loosening one course's filters or
// the gap between classes, then a time or day preference, then sections they cannot register for yet,
// then giving up a commitment, and last dropping a course.
export const REPAIR_COST: Record<PlanRepair["kind"], number> = {
  unpin: 1, resetFilters: 2, clearBuffer: 2, relaxWindow: 3, clearEarliest: 3, allowDay: 3, clearCampusAreas: 3, allowFull: 5, removeBlock: 6, removeCourse: 7,
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const MAX_NODES = 160_000;
const MAX_OPTIONS = 3;
// The best schedules kept while searching, for the final picks to choose from, at most PER_MIX of them with
// one set of instructors: enough for three sets, so the picks can differ in more than a discussion slot.
const CANDIDATE_POOL = 12;
const PER_MIX = 4;
// A full section cannot be registered for, so it should only win when nothing open fits.
const FULL_SECTION_PENALTY = 2.5;
// Back-to-back classes whose buildings are further apart than the gap allows (estimated walk, see campus-walk).
// Each day it happens costs a base amount plus more for every minute short, so a 2-minute shortfall
// weighs less than a 10-minute one, and three days a week weighs three times one day. Being late is
// treated as worse than waiting: 4 minutes short costs about as much as 100 extra minutes of gaps.
const TIGHT_WALK_PENALTY = 0.4;
const TIGHT_WALK_PER_MINUTE = 0.1;
// With the GPA preference on, each 0.1 of average GPA above (or below) 3.0 adds (or takes) 0.2 points, so
// a full grade point is worth about as much as a 2-point difference in instructor rating.
const GPA_BASELINE = 3;
const GPA_WEIGHT = 2;
// Per day on campus, applied only when the student asked for fewer days. Worth about 150 minutes of
// between-class gaps, so a compact week wins even when it means waiting around; without that weight the
// gap penalty alone decides and the preference looks like it did nothing.
const DAY_PENALTY = 1.2;
// Per estimated minute a week spent walking between buildings, applied only when the student asked to keep
// classes close together. A minute of walking weighs about three times a minute of sitting in a gap, since
// walking across campus between every pair of classes is the part of a spread-out week that is felt.
const WALK_MINUTE_PENALTY = 0.025;
// Free time between classes is not penalised (a break is often wanted). What costs points is a walk longer
// than 10 minutes between back-to-back classes: each minute past 10, on each day it happens.
const LONG_WALK_ALLOWANCE = 10;
const LONG_WALK_PER_MINUTE = 0.1;
export function sectionId(section: PlanSection, courseId: string) {
  return String(section.section_id || (section.number ? courseId + "-" + section.number : "")).trim().toUpperCase();
}

export { dayNames, minutes };

function openSeatCount(section: PlanSection) {
  const value = section.open_seats;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value);
  return null;
}

// FC sections are reserved for students in the Freshman Connection program.
export function isFreshmanConnection(section: PlanSection) {
  const id = String(section.section_id || section.number || "").toUpperCase();
  return /(^|-)FC[A-Z0-9]*$/.test(id);
}

function instructorKey(section: ScheduledSection) {
  return section.course_id + ":" + (section.instructors ?? []).map(normalizeProfessorName).sort().join("+");
}

function isFull(section: PlanSection) {
  return openSeatCount(section) === 0;
}

// Who teaches a course this term, for "only this instructor" on the planner: every named instructor with how
// many of the course's sections they teach, how many of those are full, and their rating when PlanetTerp has
// one. Counted over all the course's sections, whatever is pinned, excluded or already kept, so the list stays
// the same while the student chooses from it. Best rated first; the Schedule of Classes spelling is kept.
export type CourseTeacher = { name: string; sections: number; full: number; rating: number | null };

export function courseTeachers(course: PlanCourse, ratings: Record<string, ProfessorSummary>): CourseTeacher[] {
  const found = new Map<string, CourseTeacher>();
  for (const section of course.sections) {
    for (const name of new Set((section.instructors ?? []).map((item) => item.trim()).filter((item) => item && !isInstructorTba(item)))) {
      const key = normalizeProfessorName(name);
      const rating = ratings[key];
      const teacher = found.get(key) ?? { name, sections: 0, full: 0, rating: rating?.matched && typeof rating.averageRating === "number" ? rating.averageRating : null };
      teacher.sections += 1;
      if (isFull(section)) teacher.full += 1;
      found.set(key, teacher);
    }
  }
  return [...found.values()].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || a.name.localeCompare(b.name));
}

// Sections that share a lecture (0101-0104) differ only in discussion; treat them as one choice for variety.
function lectureKey(section: ScheduledSection) {
  const lectures = (section.meetings ?? [])
    .filter((meeting) => !/discussion|lab/i.test(meeting.classtype ?? ""))
    .map((meeting) => [meeting.days, meeting.start_time, meeting.end_time].join(" "))
    .sort();
  return section.course_id + ":" + [...(section.instructors ?? [])].sort().join("+") + "@" + lectures.join(",");
}

function hasKnownTime(meeting: PlanMeeting) {
  const start = minutes(meeting.start_time);
  const end = minutes(meeting.end_time);
  return start !== null && end !== null && end > start && dayNames(meeting.days).length > 0;
}

function hasUnknownTime(section: PlanSection) {
  // Asynchronous online work has no time on purpose; it is not an unconfirmed meeting.
  return !section.meetings?.length || section.meetings.some((meeting) => !hasKnownTime(meeting) && !isAsyncOnline(meeting));
}

function overlaps(a: PlanMeeting, b: PlanMeeting, buffer = 0) {
  if (!hasKnownTime(a) || !hasKnownTime(b)) return false;
  const aStart = minutes(a.start_time) as number;
  const aEnd = minutes(a.end_time) as number;
  const bStart = minutes(b.start_time) as number;
  const bEnd = minutes(b.end_time) as number;
  return dayNames(a.days).some((day) => dayNames(b.days).includes(day)) && aStart < bEnd + buffer && bStart < aEnd + buffer;
}

function conflicts(left: PlanSection, right: PlanSection, buffer = 0) {
  return (left.meetings ?? []).some((a) => (right.meetings ?? []).some((b) => overlaps(a, b, buffer)));
}

function sectionRatings(section: PlanSection, ratings: Record<string, ProfessorSummary>) {
  return (section.instructors ?? []).filter((name) => name && !isInstructorTba(name)).map((name) => {
    const rating = ratings[normalizeProfessorName(name)];
    // Keep the Schedule of Classes spelling; PlanetTerp sometimes differs in capitalization.
    return rating ? { ...rating, name } : {
      name, matched: false, status: "limited" as const, averageRating: null, reviewCount: null, sourceUrl: null,
    };
  });
}

export const DEFAULT_EARLY_BEFORE = 9 * 60;

// When early classes start counting against a schedule: the student's choice, or 9am; null when turned off.
export function earlyBeforeMinutes(value: string | null | undefined) {
  if (value === "off") return null;
  const parsed = minutes(value);
  return parsed === null ? DEFAULT_EARLY_BEFORE : parsed;
}

function parsePrefs(preferences: PlanPreferences) {
  const earliest = minutes(preferences.earliestStart);
  const start = minutes(preferences.windowStart);
  const end = minutes(preferences.windowEnd);
  const interval = start !== null && end !== null && end > start ? [start, end] as const : null;
  return {
    earliest,
    earlyBefore: earlyBeforeMinutes(preferences.earlyBefore),
    excludedDays: new Set((preferences.excludedDays ?? []).flatMap((day) => dayNames(day))),
    interval,
    strictTime: Boolean(preferences.strictTime && interval),
    openSeatsOnly: Boolean(preferences.openSeatsOnly),
    waitlistCourseId: preferences.waitlistCourseId,
    includeFreshmanConnection: Boolean(preferences.includeFreshmanConnection),
    busyBlocks: normalizeBusyBlocks(preferences.busyBlocks ?? []),
    bufferMinutes: validBuffer(preferences.bufferMinutes) ? preferences.bufferMinutes : 0,
    preferGpa: Boolean(preferences.preferGpa),
    preferFewerDays: Boolean(preferences.preferFewerDays),
    // Unknown names are dropped rather than treated as "nowhere", so a stale saved preference cannot
    // quietly rule out every section.
    campusAreas: new Set((preferences.campusAreas ?? []).filter((area): area is CampusArea => (CAMPUS_AREA_KEYS as string[]).includes(area))),
    preferNearbyClasses: Boolean(preferences.preferNearbyClasses),
  };
}

function sectionGpa(section: PlanSection, course: PlanCourse) {
  const values = (section.instructors ?? []).map((name) => course.instructorGpa?.[normalizeProfessorName(name)]).filter((value): value is number => typeof value === "number");
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

const gpaPoints = (gpa: number | null | undefined, preferGpa: boolean) => preferGpa && typeof gpa === "number" ? GPA_WEIGHT * (gpa - GPA_BASELINE) : 0;

function conflictsWithTimePreferences(section: PlanSection, preference: ReturnType<typeof parsePrefs>) {
  const meetings = section.meetings ?? [];
  for (const meeting of meetings) {
    if (isAsyncOnline(meeting)) continue;
    if (preference.busyBlocks.some((block) => overlaps(meeting, { days: block.days.join(" "), start_time: block.start, end_time: block.end }))) return true;
    const days = dayNames(meeting.days);
    if (days.some((day) => preference.excludedDays.has(day))) return true;
    const start = minutes(meeting.start_time);
    const end = minutes(meeting.end_time);
    if (preference.earliest !== null && start !== null && start < preference.earliest) return true;
    if (preference.strictTime) {
      if (!hasKnownTime(meeting) || !preference.interval) return true;
      if (start! < preference.interval[0] || end! > preference.interval[1]) return true;
    }
  }
  return preference.strictTime && meetings.length === 0;
}

function selectedByCourse(section: PlanSection, course: PlanCourse, ignorePin = false) {
  const id = sectionId(section, course.course_id);
  if (course.pinnedSectionId && !ignorePin) return id === course.pinnedSectionId;
  if (course.excludedSectionIds?.includes(id)) return false;
  return !course.instructors?.length || (section.instructors ?? []).some((name) => course.instructors!.some((kept) => normalizeProfessorName(kept) === normalizeProfessorName(name)));
}

function eligibleSections(course: PlanCourse, preference: ReturnType<typeof parsePrefs>, ignorePin = false) {
  return course.sections.filter((section) => selectedByCourse(section, course, ignorePin)
    && allowedByPreferences(section, course.course_id, preference, !ignorePin && sectionId(section, course.course_id) === course.pinnedSectionId));
}

// A section is outside the chosen parts of campus when any of its meetings is somewhere else. Online and
// TBA meetings are nowhere on campus, so they never rule a section out; a building the data has no position
// for is left in too, since excluding it would be a guess.
function outsideCampusAreas(section: PlanSection, areas: Set<CampusArea>) {
  if (!areas.size) return false;
  return (section.meetings ?? []).some((meeting) => {
    if (isAsyncOnline(meeting) || !buildingFor(meeting.building)) return false;
    const area = areaFor(meeting.building);
    return area !== null && !areas.has(area);
  });
}

function allowedBySeats(section: PlanSection, courseId: string, preference: ReturnType<typeof parsePrefs>, pinned: boolean) {
  if (!preference.waitlistCourseId) return !preference.openSeatsOnly || pinned || (openSeatCount(section) ?? 0) > 0;
  const open = openSeatCount(section);
  return open !== null && (open > 0 || courseId === preference.waitlistCourseId);
}

function allowedByPreferences(section: PlanSection, courseId: string, preference: ReturnType<typeof parsePrefs>, pinned: boolean) {
  if (!allowedBySeats(section, courseId, preference, pinned)) return false;
  if (conflictsWithTimePreferences(section, preference)) return false;
  const meetings = section.meetings ?? [];
  if (meetings.some((meeting, index) => meetings.slice(index + 1).some((other) => overlaps(meeting, other, preference.bufferMinutes)))) return false;
  if (!pinned && !preference.includeFreshmanConnection && isFreshmanConnection(section)) return false;
  if (!pinned && outsideCampusAreas(section, preference.campusAreas)) return false;
  return true;
}

function summarize(sections: ScheduledSection[], preferences: ReturnType<typeof parsePrefs>): ScheduleOption {
  const courseRatings = sections.flatMap((section) => {
    const values = section.instructorRatings.map((rating) => rating.averageRating).filter((rating): rating is number => rating !== null);
    return values.length ? [values.reduce((sum, rating) => sum + rating, 0) / values.length] : [];
  });
  const professorRating = courseRatings.length ? courseRatings.reduce((sum, value) => sum + value, 0) / courseRatings.length : null;
  const gpas = sections.map((section) => section.instructorGpa).filter((value): value is number => typeof value === "number");
  const averageGpa = preferences.preferGpa && gpas.length ? gpas.reduce((sum, value) => sum + value, 0) / gpas.length : null;
  const unknownSectionIds = sections.filter(hasUnknownTime).map((section) => section.section_id);
  const fullSectionIds = sections.filter(isFull).map((section) => section.section_id);
  let unknownCount = sections.reduce((sum, section) => {
    const meetingCount = section.meetings?.length ? section.meetings.filter((meeting) => !hasKnownTime(meeting) && !isAsyncOnline(meeting)).length : 1;
    const missingRatings = section.instructorRatings.filter((rating) => !rating.matched || rating.averageRating === null).length;
    return sum + meetingCount + missingRatings;
  }, 0);
  const byDay = new Map<string, Array<[number, number]>>();
  let earliestStart: number | null = null;
  let latestEnd: number | null = null;
  let earlyCount = 0;
  let knownMinutes = 0;
  let insideMinutes = 0;
  for (const section of sections) {
    for (const meeting of section.meetings ?? []) {
      if (!hasKnownTime(meeting)) continue;
      const start = minutes(meeting.start_time) as number;
      const end = minutes(meeting.end_time) as number;
      earliestStart = earliestStart === null ? start : Math.min(earliestStart, start);
      latestEnd = latestEnd === null ? end : Math.max(latestEnd, end);
      const days = dayNames(meeting.days);
      if (preferences.earlyBefore !== null && start < preferences.earlyBefore) earlyCount += days.length;
      const duration = end - start;
      knownMinutes += duration * days.length;
      const inside = preferences.interval
        ? Math.max(0, Math.min(end, preferences.interval[1]) - Math.max(start, preferences.interval[0]))
        : duration;
      insideMinutes += inside * days.length;
      for (const day of days) {
        const list = byDay.get(day) ?? [];
        list.push([start, end]);
        byDay.set(day, list);
      }
    }
  }
  let gapMinutes = 0;
  for (const [day, meetings] of byDay) {
    meetings.sort((a, b) => a[0] - b[0]);
    for (let index = 1; index < meetings.length; index += 1) {
      const gap = meetings[index][0] - meetings[index - 1][1];
      if (gap > 0) gapMinutes += freeStretches(day, meetings[index - 1][1], meetings[index][0], preferences.busyBlocks).reduce((sum, [from, to]) => sum + to - from, 0);
    }
  }
  const outsideMinutes = Math.max(0, knownMinutes - insideMinutes);
  if (preferences.interval) unknownCount += unknownSectionIds.length;
  const { tight: walks, minutes: walkMinutes, excess: extraWalkMinutes } = summarizeWalks(sections, LONG_WALK_ALLOWANCE);
  const walkPenalty = walks.reduce((sum, walk) => sum + TIGHT_WALK_PENALTY + TIGHT_WALK_PER_MINUTE * (walk.walkMinutes - walk.gapMinutes), 0);
  const campusDays = DAYS.filter((day) => sections.some((section) => (section.meetings ?? []).some((meeting) => dayNames(meeting.days).includes(day))));
  const campusAreas = sectionAreas(sections);
  const scoreParts: ScorePart[] = [
    { key: "base", points: 0.4 },
    { key: "rating", points: professorRating ?? 0 },
    ...(preferences.preferGpa ? [{ key: "gpa" as const, points: gpaPoints(averageGpa, true) }] : []),
    ...(preferences.preferFewerDays ? [{ key: "days" as const, points: -DAY_PENALTY * campusDays.length, count: campusDays.length }] : []),
    ...(preferences.preferNearbyClasses ? [{ key: "walkTime" as const, points: -WALK_MINUTE_PENALTY * walkMinutes, count: walkMinutes }] : []),
    { key: "longWalks", points: -LONG_WALK_PER_MINUTE * extraWalkMinutes, count: extraWalkMinutes },
    ...(preferences.earlyBefore !== null ? [{ key: "early" as const, points: -0.7 * earlyCount, count: earlyCount, at: formatHour(preferences.earlyBefore) }] : []),
    { key: "unknown", points: -0.35 * unknownCount, count: unknownCount },
    { key: "window", points: preferences.interval ? -0.05 * (outsideMinutes + 90 * unknownSectionIds.length) : 0, count: Math.round(outsideMinutes) },
    { key: "full", points: -FULL_SECTION_PENALTY * fullSectionIds.length, count: fullSectionIds.length },
    { key: "walks", points: -walkPenalty, count: walks.length },
  ];
  const score = scoreParts.reduce((sum, part) => sum + part.points, 0);
  const totalCredits = sections.reduce((sum, section) => sum + (section.credits ?? 0), 0);
  return {
    selectedSections: sections,
    totalCredits,
    score,
    scoreParts,
    professorRating,
    averageGpa,
    gapMinutes,
    tightWalkCount: walks.length,
    walkMinutes,
    campusAreas,
    earliestStart: earliestStart === null ? null : formatClock(earliestStart),
    latestEnd: latestEnd === null ? null : formatClock(latestEnd),
    campusDays,
    timeFitPercent: preferences.interval && knownMinutes > 0 ? (insideMinutes / knownMinutes) * 100 : null,
    unknownSectionIds,
    fullSectionIds,
  };
}

// "9am", "8:30am" for the early-class line of the score.
function formatHour(value: number) {
  const hour = Math.floor(value / 60), minute = value % 60;
  return `${hour % 12 || 12}${minute ? ":" + String(minute).padStart(2, "0") : ""}${hour < 12 ? "am" : "pm"}`;
}

function formatClock(value: number) {
  const hour = Math.floor(value / 60);
  const minute = value % 60;
  const suffix = hour < 12 ? "am" : "pm";
  return (hour % 12 || 12) + ":" + String(minute).padStart(2, "0") + suffix;
}

// A section as the search sees it, with what it needs worked out once: the meetings with a known day and
// time ([days as bits, start, end]) for the conflict test, and the parts of the score that belong to the
// section alone (see summarize). `own` is early classes, unknown times and ratings, time outside the
// window and a full section, which add up across sections; rating and GPA are averaged over the schedule.
type Choice = {
  section: ScheduledSection;
  index: number;
  mix: string;
  slots: Array<[number, number, number]>;
  own: number;
  rating: number | null;
  gpa: number | null;
  days: number;
  full: boolean;
};

type Found = { option: ScheduleOption; full: number; shown: number; walk: number; gap: number; key: string; mix: string };

// What decides between schedules that show the same score: walking and waiting together, a minute of walking
// weighing as much as three of sitting in a gap (see WALK_MINUTE_PENALTY), so saving two minutes on foot does
// not win over hours of waiting.
const idleCost = (walk: number, gap: number) => 3 * walk + gap;

// Fewer full sections first, then the score as shown, then walking and waiting, so the order is not arbitrary.
function rankFound(a: Found, b: Found) {
  return a.full - b.full || b.shown - a.shown || idleCost(a.walk, a.gap) - idleCost(b.walk, b.gap) || a.walk - b.walk || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

const dayBits = (raw: string | null | undefined) => dayNames(raw).reduce((bits, day) => bits | (1 << DAYS.indexOf(day as (typeof DAYS)[number])), 0);

function bitCount(bits: number) {
  let count = 0;
  for (let rest = bits; rest; rest &= rest - 1) count += 1;
  return count;
}

function ownPoints(section: ScheduledSection, preferences: ReturnType<typeof parsePrefs>) {
  const meetings = section.meetings ?? [];
  let early = 0, outside = 0;
  for (const meeting of meetings) {
    if (!hasKnownTime(meeting)) continue;
    const start = minutes(meeting.start_time) as number, end = minutes(meeting.end_time) as number;
    const occurrences = dayNames(meeting.days).length;
    if (preferences.earlyBefore !== null && start < preferences.earlyBefore) early += occurrences;
    if (preferences.interval) outside += occurrences * (end - start - Math.max(0, Math.min(end, preferences.interval[1]) - Math.max(start, preferences.interval[0])));
  }
  const unknownTime = hasUnknownTime(section);
  const unknown = (meetings.length ? meetings.filter((meeting) => !hasKnownTime(meeting) && !isAsyncOnline(meeting)).length : 1)
    + section.instructorRatings.filter((rating) => !rating.matched || rating.averageRating === null).length
    + (preferences.interval && unknownTime ? 1 : 0);
  return (preferences.earlyBefore !== null ? -0.7 * early : 0) - 0.35 * unknown
    - (preferences.interval ? 0.05 * (outside + 90 * Number(unknownTime)) : 0) - (isFull(section) ? FULL_SECTION_PENALTY : 0);
}

// Sections of a course that differ only in room or section number (same instructors, same days, times and
// buildings, all open or all full) score and conflict alike, so the search tries one of them: the one with
// the most open seats.
function distinctSections(sections: ScheduledSection[]) {
  const kept = new Map<string, ScheduledSection>();
  for (const section of sections) {
    const key = JSON.stringify([
      (section.instructors ?? []).map(normalizeProfessorName).sort(),
      isFull(section),
      (section.meetings ?? []).map((meeting) => [meeting.days ?? "", meeting.start_time ?? "", meeting.end_time ?? "", (meeting.building ?? "").trim().toUpperCase(), meeting.classtype ?? "", isAsyncOnline(meeting)].join("|")).sort(),
    ]);
    const other = kept.get(key);
    if (!other || (openSeatCount(section) ?? -1) > (openSeatCount(other) ?? -1)) kept.set(key, section);
  }
  return [...kept.values()];
}

// The highest average of the values chosen so far and one value from each group still to choose. A group
// whose every section has a value must add one (its highest at best); a group with a section without a
// value may add nothing, so its highest is added only while it raises the average. Null: no value at all.
type AverageRest = { sum: number; count: number; optional: number[] };

function bestAverage(sum: number, count: number, rest: AverageRest) {
  let total = sum + rest.sum, counted = count + rest.count;
  for (const value of rest.optional) {
    if (counted && value <= total / counted) break;
    total += value;
    counted += 1;
  }
  return counted ? total / counted : null;
}

// With nothing rated (or no GPA) chosen yet and no course still to choose that must add one, the schedule
// may end up with none at all, which counts as 0.
const mayHaveNone = (count: number, rest: AverageRest) => count === 0 && rest.count === 0;

function searchOptions(
  courses: PlanCourse[],
  ratings: Record<string, ProfessorSummary>,
  preferences: PlanPreferences,
  maxNodes = MAX_NODES,
  // Points an option loses in this search only, to look for something the score does not weigh (never negative,
  // so the bound below still holds).
  aside: (option: ScheduleOption) => number = () => 0,
): PlannerResult & { pool: ScheduleOption[] } {
  const warnings: PlanWarning[] = [];
  const parsed = parsePrefs(preferences);
  const sectionGroups = courses.map((course) => {
    const pinnedSection = course.pinnedSectionId
      ? (course.sections ?? []).find((section) => sectionId(section, course.course_id) === course.pinnedSectionId)
      : undefined;
    const pinnedConflict = Boolean(pinnedSection && conflictsWithTimePreferences(pinnedSection, parsed));
    if (pinnedConflict) warnings.push({ code: "pinnedSectionPreferenceConflict", courseId: course.course_id, sectionId: course.pinnedSectionId! });
    const sections = (course.sections ?? [])
      .filter((section) => selectedByCourse(section, course) && allowedByPreferences(section, course.course_id, parsed, sectionId(section, course.course_id) === course.pinnedSectionId))
      .map((section) => ({
        ...section,
        course_id: course.course_id,
        course_title: course.title,
        section_id: sectionId(section, course.course_id),
        credits: course.credits,
        instructorRatings: sectionRatings(section, ratings),
        seatCheckedAt: course.seatCheckedAt,
        instructorGpa: sectionGpa(section, course),
      } as ScheduledSection));
    if (!sections.length && !pinnedConflict) warnings.push({ code: "noEligibleSections", courseId: course.course_id });
    return { courseId: course.course_id, sections: distinctSections(sections) };
  }).filter((group) => group.sections.length > 0).sort((a, b) => a.sections.length - b.sections.length);
  if (sectionGroups.length !== courses.length) {
    warnings.push({ code: "someCoursesOmitted" });
  }
  if (!sectionGroups.length) return { options: [], warnings, truncated: false, pool: [] };

  // Each course's sections best first (by what each section scores on its own), so good schedules are
  // found early and the bound below can set the rest aside.
  let size = 0;
  const groups = sectionGroups.map((group) => {
    const localScore = (section: ScheduledSection) => {
      const rated = section.instructorRatings.map((item) => item.averageRating).filter((item): item is number => item !== null);
      const rating = rated.length ? rated.reduce((sum, item) => sum + item, 0) / rated.length : 0;
      const early = parsed.earlyBefore === null ? 0 : (section.meetings ?? []).reduce((sum, meeting) => sum + (hasKnownTime(meeting) && minutes(meeting.start_time)! < parsed.earlyBefore! ? dayNames(meeting.days).length : 0), 0);
      const unknown = Number(hasUnknownTime(section)) + section.instructorRatings.filter((item) => !item.matched || item.averageRating === null).length;
      return rating + gpaPoints(section.instructorGpa, parsed.preferGpa) - 0.7 * early - 0.35 * unknown - (isFull(section) ? FULL_SECTION_PENALTY : 0);
    };
    const sorted = [...group.sections].sort((a, b) => localScore(b) - localScore(a) || a.section_id.localeCompare(b.section_id));
    return sorted.map((section): Choice => {
      const rated = section.instructorRatings.map((item) => item.averageRating).filter((item): item is number => item !== null);
      return {
        section,
        index: size++,
        mix: instructorKey(section),
        slots: (section.meetings ?? []).filter(hasKnownTime).map((meeting) => [dayBits(meeting.days), minutes(meeting.start_time) as number, minutes(meeting.end_time) as number]),
        own: ownPoints(section, parsed),
        rating: rated.length ? rated.reduce((sum, item) => sum + item, 0) / rated.length : null,
        gpa: parsed.preferGpa && typeof section.instructorGpa === "number" ? section.instructorGpa : null,
        days: (section.meetings ?? []).reduce((bits, meeting) => bits | dayBits(meeting.days), 0),
        full: isFull(section),
      };
    });
  });

  // Which sections of each course fit with each section (no overlap, with the chosen buffer), as bits in
  // the course's order, worked out once.
  const choices = groups.flat();
  const words = groups.map((group) => Math.ceil(group.length / 32));
  const fits = choices.map((choice) => groups.map((group, index) => {
    const mask = new Uint32Array(words[index]);
    group.forEach((other, position) => {
      const overlap = choice.slots.some(([days, start, end]) => other.slots.some(([otherDays, otherStart, otherEnd]) => (days & otherDays) !== 0 && start < otherEnd + parsed.bufferMinutes && otherStart < end + parsed.bufferMinutes));
      if (!overlap) mask[position >> 5] |= 1 << (position & 31);
    });
    return mask;
  }));
  // The sections of each course that still fit everything chosen, one set per depth of the search.
  const domains = Array.from({ length: groups.length + 1 }, () => words.map((count) => new Uint32Array(count)));
  groups.forEach((group, index) => group.forEach((_, position) => { domains[0][index][position >> 5] |= 1 << (position & 31); }));
  const has = (mask: Uint32Array, position: number) => ((mask[position >> 5] >>> (position & 31)) & 1) === 1;

  // What the courses from `from` on can still add, from their sections that fit what is chosen: the most
  // each adds to the parts that add up, whether it can only take a full section, its rating and GPA at
  // best, and the fewest days on campus the week can end with.
  const restBound = (from: number, level: Uint32Array[], days: number) => {
    let own = 0, full = 0, forced = 0;
    const rating: AverageRest = { sum: 0, count: 0, optional: [] }, gpa: AverageRest = { sum: 0, count: 0, optional: [] };
    const dayChoices: number[][] = [];
    for (let index = from; index < groups.length; index += 1) {
      let best = -Infinity, open = false, shared = 0b1111111, ratingBest = -Infinity, ratingMissing = false, gpaBest = -Infinity, gpaMissing = false;
      const dayList: number[] = [];
      groups[index].forEach((choice, position) => {
        if (!has(level[index], position)) return;
        best = Math.max(best, choice.own);
        open ||= !choice.full;
        shared &= choice.days;
        dayList.push(choice.days);
        if (choice.rating === null) ratingMissing = true; else ratingBest = Math.max(ratingBest, choice.rating);
        if (choice.gpa === null) gpaMissing = true; else gpaBest = Math.max(gpaBest, choice.gpa);
      });
      own += best;
      full += open ? 0 : 1;
      forced |= shared;
      dayChoices.push(dayList);
      if (ratingBest > -Infinity) { if (ratingMissing) rating.optional.push(ratingBest); else { rating.sum += ratingBest; rating.count += 1; } }
      if (gpaBest > -Infinity) { if (gpaMissing) gpa.optional.push(gpaBest); else { gpa.sum += gpaBest; gpa.count += 1; } }
    }
    rating.optional.sort((a, b) => b - a);
    gpa.optional.sort((a, b) => b - a);
    // Each course still to choose adds the days of one of its sections, so the week has at least as many
    // days as the course that adds the fewest at best.
    const base = days | forced;
    let fewestDays = bitCount(base);
    for (const list of dayChoices) fewestDays = Math.max(fewestDays, Math.min(...list.map((bits) => bitCount(base | bits))));
    return { own, full, rating, gpa, fewestDays };
  };

  // The pool keeps the best schedules found, at most PER_MIX for one set of instructors, so one set at
  // different times cannot crowd out the rest. When there are fewer sets than that allows, the pool is as
  // big as they can fill.
  let possibleMixes = 1;
  for (const group of groups) possibleMixes = Math.min(CANDIDATE_POOL, possibleMixes * new Set(group.map((choice) => choice.mix)).size);
  const capacity = Math.min(CANDIDATE_POOL, PER_MIX * possibleMixes);
  const pool: Found[] = [];
  const seen = new Set<string>();
  const keep = (found: Found) => {
    const same = pool.filter((item) => item.mix === found.mix);
    if (same.length >= PER_MIX) {
      const weakest = same[same.length - 1];
      if (rankFound(found, weakest) >= 0) return;
      pool.splice(pool.indexOf(weakest), 1);
    }
    let at = pool.length;
    while (at > 0 && rankFound(found, pool[at - 1]) < 0) at -= 1;
    pool.splice(at, 0, found);
    if (pool.length > capacity) pool.pop();
  };

  const chosen: Choice[] = [];
  let nodes = 0;
  let truncated = false;
  // Whether no schedule built on the choices so far could take a place in the pool, once it is full: the
  // bound is the score with each course still to choose at its best on every part separately. Walking
  // only grows as classes are added, so the walking so far already counts against it.
  const cannotPlace = (points: number, full: number, walked: number) => {
    if (pool.length < capacity) return false;
    const worst = pool[pool.length - 1];
    if (full !== worst.full) return full > worst.full;
    const bound = shownScore(points + 1e-9);
    return bound < worst.shown || (bound === worst.shown && idleCost(walked, 0) > idleCost(worst.walk, worst.gap));
  };
  const walk = (depth: number, own: number, ratingSum: number, ratingCount: number, gpaSum: number, gpaCount: number, days: number, full: number, walkCost: number, walked: number) => {
    const here = domains[depth], next = domains[depth + 1], last = depth + 1 === groups.length;
    for (const [position, choice] of groups[depth].entries()) {
      if (!has(here[depth], position)) continue;
      if (nodes >= maxNodes) {
        truncated = true;
        return;
      }
      nodes += 1;
      // The courses still to choose, narrowed to the sections that also fit this one; none left is a dead end.
      let deadEnd = false;
      for (let index = depth + 1; index < groups.length && !deadEnd; index += 1) {
        const mask = fits[choice.index][index], from = here[index], to = next[index];
        let any = 0;
        for (let word = 0; word < to.length; word += 1) any |= to[word] = from[word] & mask[word];
        deadEnd = any === 0;
      }
      if (deadEnd) continue;
      const nextOwn = own + choice.own;
      const nextRatingSum = ratingSum + (choice.rating ?? 0), nextRatingCount = ratingCount + (choice.rating === null ? 0 : 1);
      const nextGpaSum = gpaSum + (choice.gpa ?? 0), nextGpaCount = gpaCount + (choice.gpa === null ? 0 : 1);
      const nextDays = days | choice.days;
      let points = 0, fewestFull = full + Number(choice.full);
      if (pool.length >= capacity) {
        const rest = restBound(depth + 1, next, nextDays);
        const rating = bestAverage(nextRatingSum, nextRatingCount, rest.rating);
        const gpa = parsed.preferGpa ? bestAverage(nextGpaSum, nextGpaCount, rest.gpa) : null;
        const gpaPart = gpa === null ? 0 : GPA_WEIGHT * (gpa - GPA_BASELINE);
        points = 0.4 + nextOwn + rest.own
          + (rating === null ? 0 : mayHaveNone(nextRatingCount, rest.rating) ? Math.max(0, rating) : rating)
          + (gpa === null ? 0 : mayHaveNone(nextGpaCount, rest.gpa) ? Math.max(0, gpaPart) : gpaPart)
          + (parsed.preferFewerDays ? -DAY_PENALTY * rest.fewestDays : 0);
        fewestFull += rest.full;
        if (cannotPlace(points - walkCost, fewestFull, walked)) continue;
      }
      chosen.push(choice);
      const sections = chosen.map((item) => item.section);
      if (last) {
        const key = sections.map((section) => section.section_id).sort().join("|");
        if (!seen.has(key)) {
          seen.add(key);
          const option = summarize(sections, parsed);
          keep({ option, full: option.fullSectionIds.length, shown: shownScore(option.score - aside(option)), walk: option.walkMinutes, gap: option.gapMinutes, key, mix: chosen.map((item) => item.mix).sort().join("|") });
        }
      } else {
        const { minutes: walkingMinutes, tight } = summarizeWalks(sections);
        const cost = tight.reduce((sum, item) => sum + TIGHT_WALK_PENALTY + TIGHT_WALK_PER_MINUTE * (item.walkMinutes - item.gapMinutes), 0)
          + (parsed.preferNearbyClasses ? WALK_MINUTE_PENALTY * walkingMinutes : 0);
        // The walking this section adds may already rule it out.
        if (!cannotPlace(points - cost, fewestFull, walkingMinutes)) walk(depth + 1, nextOwn, nextRatingSum, nextRatingCount, nextGpaSum, nextGpaCount, nextDays, full + Number(choice.full), cost, walkingMinutes);
      }
      chosen.pop();
      if (truncated) return;
    }
  };
  walk(0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  // Fill the list in passes: first different instructors, then different lecture times, then anything left.
  // Options with open seats go through every pass before any option containing a full section is considered.
  const picked: Found[] = [];
  const passes = [false, true].flatMap((allowFull) => [instructorKey, lectureKey, null].map((keyOf) => ({ allowFull, keyOf })));
  for (const { allowFull, keyOf } of passes) {
    const used = new Set(keyOf ? picked.map((item) => item.option.selectedSections.map(keyOf).sort().join("|")) : []);
    for (const item of pool) {
      if (picked.length === MAX_OPTIONS) break;
      if (picked.includes(item)) continue;
      if (!allowFull && item.full) continue;
      if (keyOf) {
        const mix = item.option.selectedSections.map(keyOf).sort().join("|");
        if (used.has(mix)) continue;
        used.add(mix);
      }
      picked.push(item);
    }
  }
  const options = picked.sort(rankFound).map((item) => item.option);
  if (!options.length) warnings.push({ code: "noConflictFree" });
  if (truncated) warnings.push({ code: "searchLimit" });
  if (options.length && options.every((option) => option.fullSectionIds.length)) {
    warnings.push({ code: "allOptionsFull" });
  }
  if (options.some((option) => option.unknownSectionIds.length)) {
    warnings.push({ code: "tbaTimes" });
  }
  return { options, warnings, truncated, pool: pool.map((item) => item.option) };
}

function scheduled(section: PlanSection, course: PlanCourse, ratings: Record<string, ProfessorSummary>): ScheduledSection {
  return { ...section, course_id: course.course_id, course_title: course.title, section_id: sectionId(section, course.course_id),
    credits: course.credits, instructorRatings: sectionRatings(section, ratings), seatCheckedAt: course.seatCheckedAt, instructorGpa: sectionGpa(section, course) };
}

function diagnose(courses: PlanCourse[], preferences: PlanPreferences): PlanDiagnosis[] {
  const parsed = parsePrefs(preferences);
  const diagnoses: PlanDiagnosis[] = [];
  const groups = courses.map((course) => ({ course, sections: eligibleSections(course, parsed) }));
  for (const { course, sections } of groups) {
    if (sections.length) continue;
    const selected = course.sections.filter((section) => selectedByCourse(section, course));
    if (!selected.length) diagnoses.push({ code: "sectionFilters", courseIds: [course.course_id] });
    const meets = selected.flatMap((section) => section.meetings ?? []).filter((meeting) => !isAsyncOnline(meeting));
    for (const day of parsed.excludedDays) if (meets.some((meeting) => dayNames(meeting.days).includes(day))) diagnoses.push({ code: "excludedDay", courseIds: [course.course_id], day });
    if (parsed.earliest !== null && meets.some((meeting) => minutes(meeting.start_time) !== null && minutes(meeting.start_time)! < parsed.earliest!)) diagnoses.push({ code: "earliestStart", courseIds: [course.course_id], time: preferences.earliestStart ?? undefined });
    if (parsed.strictTime && selected.some((section) => conflictsWithTimePreferences(section, { ...parsed, excludedDays: new Set(), earliest: null, busyBlocks: [] }))) diagnoses.push({ code: "timeWindow", courseIds: [course.course_id] });
    for (const block of parsed.busyBlocks) if (meets.some((meeting) => overlaps(meeting, { days: block.days.join(" "), start_time: block.start, end_time: block.end }))) diagnoses.push({ code: "busyBlock", courseIds: [course.course_id], blockId: block.id });
    if (parsed.waitlistCourseId && selected.some((section) => !allowedBySeats(section, course.course_id, parsed, false))) {
      diagnoses.push({ code: "waitlistSeatUnavailable", courseIds: [course.course_id] });
    } else if (parsed.openSeatsOnly && selected.some(section => (openSeatCount(section) ?? 0) === 0)) diagnoses.push({ code: "fullSections", courseIds: [course.course_id] });
    if (!parsed.includeFreshmanConnection && selected.some(isFreshmanConnection)) diagnoses.push({ code: "fcSections", courseIds: [course.course_id] });
    if (parsed.campusAreas.size && selected.some((section) => outsideCampusAreas(section, parsed.campusAreas))) diagnoses.push({ code: "campusAreas", courseIds: [course.course_id] });
    if (parsed.bufferMinutes && selected.some((section) => (section.meetings ?? []).some((meeting, index) => (section.meetings ?? []).slice(index + 1).some((other) => overlaps(meeting, other, parsed.bufferMinutes))))) diagnoses.push({ code: "bufferConflict", courseIds: [course.course_id] });
  }
  // A pair is reported as blocking only when every eligible combination conflicts.
  let comparisons = 0;
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
    const a = groups[i], b = groups[j];
    if (!a.sections.length || !b.sections.length) continue;
    let allConflict = true, allDirect = true;
    outer: for (const left of a.sections) for (const right of b.sections) {
      if (++comparisons > 40_000 || !conflicts(left, right, parsed.bufferMinutes)) { allConflict = false; break outer; }
      if (!conflicts(left, right)) allDirect = false;
    }
    if (!allConflict) continue;
    const left = a.sections[0], right = b.sections[0];
    const meeting = (left.meetings ?? []).flatMap((x) => (right.meetings ?? []).filter((y) => overlaps(x, y, parsed.bufferMinutes)).map((y) => ({ days: dayNames(x.days).filter((day) => dayNames(y.days).includes(day)), leftStart: x.start_time!, leftEnd: x.end_time!, rightStart: y.start_time!, rightEnd: y.end_time! })))[0];
    diagnoses.push({ code: allDirect ? "courseConflict" : "bufferConflict", courseIds: [a.course.course_id, b.course.course_id], sectionIds: [sectionId(left, a.course.course_id), sectionId(right, b.course.course_id)], sample: meeting });
  }
  if (!diagnoses.length) diagnoses.push({ code: "combinationConflict", courseIds: courses.map((course) => course.course_id) });
  return diagnoses;
}

// Stop at the first complete schedule. A shared budget bounds all proposed repairs together.
function completeWitness(courses: PlanCourse[], preferences: PlanPreferences, budget: { remaining: number }) {
  if (!courses.length) return null;
  const parsed = parsePrefs(preferences);
  // Open sections are tried first, so the example schedule is one the student could register for.
  const groups = courses.map((course) => ({ course, sections: [...eligibleSections(course, parsed)].sort((a, b) => Number(isFull(a)) - Number(isFull(b))) })).sort((a, b) => a.sections.length - b.sections.length);
  if (groups.some((group) => !group.sections.length)) return null;
  const picked: Array<{ course: PlanCourse; section: PlanSection }> = [];
  const visit = (index: number): Array<{ course: PlanCourse; section: PlanSection }> | null => {
    if (index === groups.length) return [...picked];
    for (const section of groups[index].sections) {
      if (--budget.remaining < 0) return null;
      if (picked.some((item) => conflicts(item.section, section, parsed.bufferMinutes))) continue;
      picked.push({ course: groups[index].course, section });
      const result = visit(index + 1);
      picked.pop();
      if (result) return result;
    }
    return null;
  };
  return visit(0);
}

export function applyRepair(courses: PlanCourse[], preferences: PlanPreferences, repair: Pick<PlanRepair, "kind" | "day" | "blockId" | "courseId">) {
  const nextPreferences = { ...preferences };
  let nextCourses = courses;
  switch (repair.kind) {
    case "allowDay": nextPreferences.excludedDays = (preferences.excludedDays ?? []).filter((day) => day !== repair.day); break;
    case "clearEarliest": nextPreferences.earliestStart = null; break;
    case "relaxWindow": nextPreferences.strictTime = false; break;
    case "clearBuffer": nextPreferences.bufferMinutes = 0; break;
    case "removeBlock": nextPreferences.busyBlocks = (preferences.busyBlocks ?? []).filter((block) => block.id !== repair.blockId); break;
    case "allowFull": nextPreferences.openSeatsOnly = false; break;
    case "clearCampusAreas": nextPreferences.campusAreas = []; break;
    case "unpin": nextCourses = courses.map((course) => course.course_id === repair.courseId ? { ...course, pinnedSectionId: undefined } : course); break;
    case "resetFilters": nextCourses = courses.map((course) => course.course_id === repair.courseId ? { ...course, pinnedSectionId: undefined, excludedSectionIds: [], instructors: undefined } : course); break;
    case "removeCourse":
      nextCourses = courses.filter((course) => course.course_id !== repair.courseId);
      if (repair.courseId === preferences.waitlistCourseId) delete nextPreferences.waitlistCourseId;
      break;
  }
  return { courses: nextCourses, preferences: nextPreferences };
}

// The recommendation pool is deliberately small, so a valid pick may fall out of it after ratings or
// seats change. Check that pick separately under the same constraints, without turning it into a pin
// (pins intentionally override some filters). Added courses are free to choose a compatible section.
function restoreSavedOption(courses: PlanCourse[], ratings: Record<string, ProfessorSummary>, preferences: PlanPreferences, savedIds: string[], recommendations: ScheduleOption[]) {
  const wanted = savedOptionSections(savedIds, courses.map((course) => course.course_id));
  if (!wanted.length || findSavedOption(recommendations, wanted, courses.map((course) => course.course_id)).option) return null;
  const parsed = parsePrefs(preferences);
  const narrowed: PlanCourse[] = [];
  for (const course of courses) {
    const ids = wanted.filter((id) => id.startsWith(course.course_id + "-"));
    if (!ids.length) { narrowed.push(course); continue; }
    if (ids.length !== 1) return null;
    const sections = eligibleSections(course, parsed).filter((section) => sectionId(section, course.course_id) === ids[0]);
    if (sections.length !== 1) return null;
    narrowed.push({ ...course, sections });
  }
  // A complete saved combination has only one possible result here, even if the normal search hit its
  // candidate or node limit. If courses were added, the same bounded search finds compatible additions.
  const restored = searchOptions(narrowed, ratings, preferences).options;
  return findSavedOption(restored, wanted, courses.map((course) => course.course_id)).option;
}

// Schedules with a seat in every section always rank first, so while the waitlist course still has open
// sections its full ones never reach the three options, and naming the course would change nothing on the
// page. The best schedule that uses one of its full sections is therefore shown as one more option (the
// "waitlist backup"), unless the options already use one or it would leave out a course the others keep.
function waitlistBackup(courses: PlanCourse[], ratings: Record<string, ProfessorSummary>, preferences: PlanPreferences, shown: ScheduleOption[]): { option: ScheduleOption | null; outcome?: WaitlistOutcome } {
  const course = courses.find((item) => item.course_id === preferences.waitlistCourseId);
  if (!course) return { option: null };
  const courseId = course.course_id;
  const usesFull = (option: ScheduleOption) => option.fullSectionIds.some((id) => id.startsWith(courseId + "-"));
  if (shown.some(usesFull)) return { option: null, outcome: { courseId, status: "shown" } };
  const full = course.sections.filter(isFull);
  if (!full.length) return { option: null, outcome: { courseId, status: "noFull" } };
  const best = searchOptions(courses.map((item) => item === course ? { ...course, sections: full } : item), ratings, preferences).options[0];
  const complete = Math.max(0, ...shown.map((option) => option.selectedSections.length));
  const option = best && usesFull(best) && best.selectedSections.length >= complete ? best : null;
  return { option, outcome: { courseId, status: option ? "shown" : "noFit" } };
}

// How much a week gains over another in the things a student sees at once: fewer days on campus, a later
// first class, an earlier finish, less waiting between classes. Only differences worth noticing count.
function weekGain(option: ScheduleOption, other: ScheduleOption) {
  if (option.unknownSectionIds.length > other.unknownSectionIds.length) return 0;
  const clock = (value: string | null) => minutes(value);
  const over = (amount: number, least: number, points: number, most: number) => amount >= least ? Math.min(most, (amount / least) * points) : 0;
  const start = clock(option.earliestStart), otherStart = clock(other.earliestStart), end = clock(option.latestEnd), otherEnd = clock(other.latestEnd);
  return over(other.campusDays.length - option.campusDays.length, 1, 1, 2)
    + (start !== null && otherStart !== null ? over(start - otherStart, 60, 0.5, 1) : 0)
    + (end !== null && otherEnd !== null ? over(otherEnd - end, 60, 0.4, 0.8) : 0)
    + over(other.gapMinutes - option.gapMinutes, 120, 0.4, 0.8);
}

const classTimes = (option: ScheduleOption) => option.selectedSections.flatMap((section) => (section.meetings ?? []).flatMap((meeting) => {
  const start = minutes(meeting.start_time), end = minutes(meeting.end_time);
  return start === null || end === null || end <= start ? [] : dayNames(meeting.days).map((day) => ({ day, start, end }));
}));

// The share of a week's class time that falls at other hours than in another week: 0 for the same timetable
// (even with other instructors or courses at those hours), 1 for one with no hour in common.
export function movedShare(option: ScheduleOption, other: ScheduleOption) {
  const times = classTimes(option), otherTimes = classTimes(other);
  const total = (list: typeof times) => list.reduce((sum, item) => sum + item.end - item.start, 0);
  const most = Math.max(total(times), total(otherTimes));
  if (!most) return 0;
  let same = 0;
  for (const a of times) for (const b of otherTimes) if (a.day === b.day) same += Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
  return Math.max(0, 1 - same / most);
}

// The best schedule stays first. Schedules close to it in score are often the same week with another
// discussion section, so the other places go first to weeks that improve on every option already listed in
// some visible way or move a good part of the classes to other hours, for at most MAX_SCORE_DROP points and
// never with more full sections. Places left over keep the search's own picks. The extra searches only change what is looked for: every option is scored
// with the student's own preferences.
const MAX_SCORE_DROP = 1;
const EXTRA_SEARCH_NODES = 12_000;
// While looking for a week with little waiting: 100 minutes a week weigh as much as 0.4 of instructor rating.
const GAP_AIM_PER_MINUTE = 0.004;
// Points a week is worth as a choice for having all its classes at other hours, counted up to half of them.
const MOVED_POINTS = 2;
const MOVED_MOST = 0.5;
// With less than this moved, a week that gains nothing visible is the same week again.
const MOVED_LEAST = 0.25;
function variedOptions(courses: PlanCourse[], ratings: Record<string, ProfessorSummary>, preferences: PlanPreferences): PlannerResult {
  const { pool, ...result } = searchOptions(courses, ratings, preferences);
  const best = result.options[0];
  if (!best || result.options.length < 2) return result;
  const parsed = parsePrefs(preferences);
  // Look an hour past the best week on either side: classes that start later, and days that end earlier.
  const time = (value: number) => String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
  const start = minutes(best.earliestStart), end = minutes(best.latestEnd);
  const aims: Array<PlanPreferences | "gaps" | "moved"> = [
    "gaps",
    "moved",
    ...(parsed.preferFewerDays ? [] : [{ ...preferences, preferFewerDays: true }]),
    ...(start === null ? [] : [{ ...preferences, earlyBefore: time(Math.min(start + 60, 23 * 60)) }]),
    ...(parsed.interval || end === null || end <= 120 ? [] : [{ ...preferences, windowStart: "00:00", windowEnd: time(end - 60) }]),
  ];
  const idsOf = (option: ScheduleOption) => option.selectedSections.map((section) => section.section_id).sort().join("|");
  const found = new Map([...result.options, ...pool].map((option) => [idsOf(option), option]));
  // Everything a search kept is a candidate, not only its own three picks.
  const movedPoints = (share: number) => MOVED_POINTS * Math.min(MOVED_MOST, share);
  const searched = (aim: (typeof aims)[number]) => aim === "gaps"
    ? searchOptions(courses, ratings, preferences, EXTRA_SEARCH_NODES, (option) => GAP_AIM_PER_MINUTE * option.gapMinutes).pool
    : aim === "moved"
    ? searchOptions(courses, ratings, preferences, EXTRA_SEARCH_NODES, (option) => movedPoints(1) - movedPoints(movedShare(option, best)) + GAP_AIM_PER_MINUTE * option.gapMinutes).pool
    : searchOptions(courses, ratings, aim, EXTRA_SEARCH_NODES).pool;
  for (const aim of aims) for (const option of searched(aim)) {
    if (!found.has(idsOf(option))) found.set(idsOf(option), summarize(option.selectedSections, parsed));
  }
  // Starting at 8 to be done by 3 is one of the differences worth offering. The points early classes cost by
  // default (counted for each day) would rule it out, so they count here only when the student set that time.
  const ownEarly = minutes(preferences.earlyBefore) !== null;
  const closeness = (option: ScheduleOption) => option.score - (ownEarly ? 0 : option.scoreParts.find((part) => part.key === "early")?.points ?? 0);
  const candidates = [...found.values()].filter((option) => option !== best && option.selectedSections.length === best.selectedSections.length
    && option.fullSectionIds.length <= best.fullSectionIds.length && closeness(option) >= closeness(best) - MAX_SCORE_DROP);
  const picked = [best];
  const value = (option: ScheduleOption) => {
    const gain = Math.min(...picked.map((other) => weekGain(option, other)));
    const moved = Math.min(...picked.map((other) => movedShare(option, other)));
    // Being different makes up for what a week loses against the best one, but never for more than that.
    const change = Math.max(0, movedPoints(moved) - weekGain(best, option));
    return { option, points: option.score + gain + change, worth: gain > 0 || (moved >= MOVED_LEAST && change > 0 && option.score >= best.score - MAX_SCORE_DROP) };
  };
  type Valued = { option: ScheduleOption; points: number };
  const byValue = (a: Valued, b: Valued) => Math.round(100 * (b.points - a.points)) || a.option.gapMinutes - b.option.gapMinutes
    || a.option.walkMinutes - b.option.walkMinutes || (idsOf(a.option) < idsOf(b.option) ? -1 : 1);
  while (picked.length < MAX_OPTIONS) {
    const next = candidates.filter((option) => !picked.includes(option)).map(value).filter((item) => item.worth).sort(byValue)[0];
    if (!next) break;
    picked.push(next.option);
  }
  // Nothing better in any way is left. A clearly different week that is somewhat worse still says more than the
  // same timetable with another section number; without one, the search's own picks fill the places.
  while (picked.length < MAX_OPTIONS) {
    const next = candidates.filter((option) => !picked.includes(option) && option.score >= best.score - MAX_SCORE_DROP).flatMap((option) => {
      const moved = Math.min(...picked.map((other) => movedShare(option, other)));
      const change = movedPoints(moved) - weekGain(best, option) / 2;
      return moved >= MOVED_LEAST && change > 0 ? [{ option, points: option.score + change }] : [];
    }).sort(byValue)[0];
    if (!next) break;
    picked.push(next.option);
  }
  for (const option of result.options) if (picked.length < MAX_OPTIONS && !picked.includes(option)) picked.push(option);
  const [first, ...others] = picked;
  others.sort((a, b) => a.fullSectionIds.length - b.fullSectionIds.length || shownScore(b.score) - shownScore(a.score) || idleCost(a.walkMinutes, a.gapMinutes) - idleCost(b.walkMinutes, b.gapMinutes));
  const options = [first, ...others];
  // The search warned about its own picks; say it only if one of these still has an unknown time.
  const warnings = result.warnings.filter((warning) => warning.code !== "tbaTimes" || options.some((option) => option.unknownSectionIds.length));
  return { ...result, options, warnings };
}

// The settings that a repair can loosen, smallest change first. Dropping a course is not one of them.
function settingRepairs(courses: PlanCourse[], preferences: PlanPreferences) {
  const list: Array<Pick<PlanRepair, "kind" | "day" | "blockId" | "courseId">> = [];
  for (const day of preferences.excludedDays ?? []) list.push({ kind: "allowDay", day });
  if (preferences.earliestStart) list.push({ kind: "clearEarliest" });
  if (preferences.strictTime) list.push({ kind: "relaxWindow" });
  if (preferences.bufferMinutes) list.push({ kind: "clearBuffer" });
  for (const block of preferences.busyBlocks ?? []) list.push({ kind: "removeBlock", blockId: block.id });
  if (preferences.openSeatsOnly && !preferences.waitlistCourseId) list.push({ kind: "allowFull" });
  if (preferences.campusAreas?.length) list.push({ kind: "clearCampusAreas" });
  for (const course of courses) {
    if (course.pinnedSectionId) list.push({ kind: "unpin", courseId: course.course_id });
    if (course.instructors?.length || course.excludedSectionIds?.length) list.push({ kind: "resetFilters", courseId: course.course_id });
  }
  return list.sort((a, b) => REPAIR_COST[a.kind] - REPAIR_COST[b.kind]);
}

function repairPreview(sections: Array<{ courseId: string; section: PlanSection }>): PlanRepair["preview"] {
  return sections.map(({ courseId, section }) => ({
    courseId, sectionId: sectionId(section, courseId), full: isFull(section),
    meetings: (section.meetings ?? []).map((meeting) => ({ days: meeting.days ?? "", start: meeting.start_time ?? "", end: meeting.end_time ?? "" })),
  })).sort((a, b) => a.courseId.localeCompare(b.courseId));
}

const MAX_LOOSEN_TRIALS = 4;
const MAX_LOOSEN_SHOWN = 2;
function similarReason(courses: PlanCourse[], ratings: Record<string, ProfessorSummary>, preferences: PlanPreferences, options: ScheduleOption[]): SimilarReason | undefined {
  const best = options[0];
  if (!best || courses.length < 2 || best.selectedSections.length < courses.length) return undefined;
  const repeats = options.some((option, index) => index > 0 && options.slice(0, index).some((other) => movedShare(option, other) < MOVED_LEAST && !weekGain(option, other)));
  if (options.length >= MAX_OPTIONS && !repeats) return undefined;

  const parsed = parsePrefs(preferences);
  const timesOf = (section: PlanSection) => (section.meetings ?? []).filter(hasKnownTime).flatMap((meeting) => dayNames(meeting.days).map((day) => `${day} ${minutes(meeting.start_time)}-${minutes(meeting.end_time)}`)).sort().join("|");
  const oneTime = courses.flatMap((course) => {
    const eligible = eligibleSections(course, parsed);
    const open = new Set(eligible.filter((section) => !isFull(section)).map(timesOf));
    if (open.size !== 1 || open.has("")) return [];
    const fullTimes = new Set(eligible.map(timesOf).filter((time) => time && !open.has(time))).size;
    if (options.some((option) => option.selectedSections.some((section) => section.course_id === course.course_id && open.has(timesOf(section))))) return [{ courseId: course.course_id, fullTimes }];
    const seated = eligible.find((section) => !isFull(section))!;
    const unused = courses.filter((other) => other !== course && eligibleSections(other, parsed).every((section) => conflicts(seated, section, parsed.bufferMinutes))).map((other) => other.course_id);
    return [{ courseId: course.course_id, fullTimes, unused }];
  });

  const loosen: PlanRepair[] = [];
  // Full sections are never what makes an option better, so allowing them is not tried.
  for (const repair of settingRepairs(courses, preferences).filter((item) => item.kind !== "allowFull").slice(0, MAX_LOOSEN_TRIALS)) {
    const changed = applyRepair(courses, preferences, repair);
    const away = (option: ScheduleOption) => Math.min(...options.map((other) => movedShare(option, other)));
    const search = searchOptions(changed.courses, ratings, changed.preferences, EXTRA_SEARCH_NODES, (option) => MOVED_POINTS * (MOVED_MOST - Math.min(MOVED_MOST, movedShare(option, best))) + GAP_AIM_PER_MINUTE * option.gapMinutes);
    const found = [...search.options, ...search.pool].filter((option) => option.selectedSections.length === courses.length && option.unknownSectionIds.length <= best.unknownSectionIds.length
      && option.fullSectionIds.length <= best.fullSectionIds.length && option.score >= best.score - MAX_SCORE_DROP && away(option) >= MOVED_LEAST
      && MOVED_POINTS * Math.min(MOVED_MOST, away(option)) > weekGain(best, option) / 2).sort((a, b) => b.score - a.score)[0];
    if (!found) continue;
    loosen.push({ ...repair, cost: REPAIR_COST[repair.kind], sectionIds: found.selectedSections.map((section) => section.section_id),
      preview: repairPreview(found.selectedSections.map((section) => ({ courseId: section.course_id, section }))) });
    if (loosen.length === MAX_LOOSEN_SHOWN) break;
  }
  return { oneTime, loosen };
}

export function generateOptions(courses: PlanCourse[], ratings: Record<string, ProfessorSummary>, preferences: PlanPreferences, savedSectionIds: string[] = []): PlannerResult {
  const result = variedOptions(courses, ratings, preferences);
  // About the planner's own options, before a waitlist or saved schedule joins them.
  const similar = similarReason(courses, ratings, preferences, result.options);
  if (similar) result.similar = similar;
  const backup = waitlistBackup(courses, ratings, preferences, result.options);
  if (backup.option) result.options.push(backup.option);
  if (backup.outcome) result.waitlist = backup.outcome;
  const restored = restoreSavedOption(courses, ratings, preferences, savedSectionIds, result.options);
  if (restored) result.options.push(restored);
  if (result.options.some((option) => option.selectedSections.length === courses.length)) return { ...result, diagnostics: [], repairs: [] };
  const diagnostics = diagnose(courses, preferences);
  const candidates: Array<Omit<PlanRepair, "sectionIds">> = settingRepairs(courses, preferences);
  for (const course of courses) candidates.push({ kind: "removeCourse", courseId: course.course_id });
  // Smallest changes are tried first, so they are the ones found before the budget or the six-repair cap.
  candidates.sort((a, b) => REPAIR_COST[a.kind] - REPAIR_COST[b.kind]);
  const budget = { remaining: 80_000 };
  const repairs: PlanRepair[] = [];
  for (const candidate of candidates) {
    const changed = applyRepair(courses, preferences, candidate);
    // A difficult first trial must not starve every other possible repair.
    const trialBudget = { remaining: Math.min(8_000, budget.remaining) };
    const before = trialBudget.remaining;
    const witness = completeWitness(changed.courses, changed.preferences, trialBudget);
    budget.remaining -= before - Math.max(0, trialBudget.remaining);
    if (witness) repairs.push({
      ...candidate,
      sectionIds: witness.map(({ course, section }) => sectionId(section, course.course_id)),
      cost: REPAIR_COST[candidate.kind],
      preview: repairPreview(witness.map(({ course, section }) => ({ courseId: course.course_id, section }))),
    });
    if (repairs.length >= 6 || budget.remaining <= 0) break;
  }
  // Same size of change: the one whose example needs fewer full sections first.
  const fullCount = (repair: PlanRepair) => repair.preview?.filter((item) => item.full).length ?? 0;
  repairs.sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0) || fullCount(a) - fullCount(b));
  return { ...result, diagnostics, repairs };
}

export function replacementOptions(courses: PlanCourse[], ratings: Record<string, ProfessorSummary>, preferences: PlanPreferences, currentIds: string[], courseId: string) {
  const parsed = parsePrefs(preferences);
  const target = courses.find((course) => course.course_id === courseId);
  if (!target || currentIds.length !== courses.length || new Set(currentIds).size !== currentIds.length) throw new Error("invalidSchedule");
  const current = courses.map((course) => {
    const matching = course.sections.filter((section) => currentIds.includes(sectionId(section, course.course_id)));
    if (matching.length !== 1) throw new Error("sectionUnavailable");
    return scheduled(matching[0], course, ratings);
  });
  const others = current.filter((section) => section.course_id !== courseId);
  for (const section of others) {
    const course = courses.find((course) => course.course_id === section.course_id)!;
    if (!selectedByCourse(section, course) || !allowedByPreferences(section, course.course_id, parsed, section.section_id === course.pinnedSectionId)
      || others.some((other) => other !== section && conflicts(section, other, parsed.bufferMinutes))) throw new Error("scheduleChanged");
  }
  const currentTarget = current.find((section) => section.course_id === courseId)!;
  const alternatives = eligibleSections(target, parsed, true)
    .filter((section) => sectionId(section, courseId) !== currentTarget.section_id && !others.some((other) => conflicts(section, other, parsed.bufferMinutes)))
    .map((section) => summarize(current.map((item) => item.course_id === courseId ? scheduled(section, target, ratings) : item), parsed))
    .sort((a, b) => a.fullSectionIds.length - b.fullSectionIds.length || b.score - a.score);
  return { current: summarize(current, parsed), options: alternatives.slice(0, 20), total: alternatives.length };
}
