import { parseGenEdGroups } from "@/lib/gened-categories";
import { CURRENT_TERM, REGISTRATION_TERM } from "@/lib/terms";

const UMDIO = "https://api.umd.io/v1";
// `npm run dev` fills in a relay on this computer (scripts/testudo-relay.mjs); the deployed Site has none.
const TESTUDO = process.env.TESTUDO_RELAY || "https://app.testudo.umd.edu/soc";
// The term being registered for (lib/terms.ts) is the default everywhere a request names none.
const DEFAULT_TERM = REGISTRATION_TERM;
// The term in progress is read from Testudo too: umd.io keeps sections' rooms from before they were moved
// (Fall 2026 UMEI005 0201 and 0301 had their rooms swapped there), and My week needs the real rooms.
const TESTUDO_TERMS = [REGISTRATION_TERM, CURRENT_TERM];

// Terms read from Testudo pages; other (older) terms come from umd.io.
export function isTestudoTerm(term: string) {
  return TESTUDO_TERMS.includes(term);
}

export type UmdMeeting = {
  days?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  classtype?: string | null;
  building?: string | null;
  room?: string | null;
};

export type UmdSection = {
  section_id?: string;
  course?: string;
  semester?: string | number;
  number?: string;
  seats?: string | number | null;
  open_seats?: string | number | null;
  waitlist?: string | number | null;
  // Testudo hold file: students waiting for a seat in a restricted or controlled section.
  holdfile?: string | number | null;
  instructors?: string[];
  meetings?: UmdMeeting[];
};

export type CatalogItem = {
  course_id: string;
  name: string;
  department?: string;
  // "3", or a range such as "1–3"; only in the bundled term catalogs (scripts/add-catalog-details.mjs).
  credits?: string;
  // Prerequisite rule as a logic tree (see lib/prereq-check.ts); same catalog, same script.
  pr?: unknown;
  // Gen Ed codes as Testudo groups them: one entry per requirement, with its alternatives ([["DSHS", "DVUP"]]
  // is "DSHS or DVUP"); same catalog, same script.
  ge?: string[][];
};

export function parseCount(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value);
  return null;
}

export async function umdJson<T>(path: string): Promise<T> {
  const response = await fetch(`${UMDIO}${path}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Course data service returned ${response.status}.`);
  return (await response.json()) as T;
}

export async function availableTerms(): Promise<string[]> {
  const payload = await umdJson<unknown>("/courses/semesters");
  if (!Array.isArray(payload)) throw new Error("Course data service returned an invalid term list.");
  return [...new Set([...payload.map(String).filter((term) => /^\d{6}$/.test(term)), ...TESTUDO_TERMS])].sort().reverse();
}

export function htmlText(value: string) {
  return value
    .replace(/<br\s*\/?\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/\s+/g, " ")
    .trim();
}

export function classTexts(source: string, className: string, tag: "span" | "div" = "span") {
  const escaped = className.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const classAttribute = `\\bclass=["'](?:[^"']*\\s)?${escaped}(?:\\s[^"']*)?["']`;
  const matcher = new RegExp(`<${tag}\\b(?=[^>]*${classAttribute})[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi");
  return Array.from(source.matchAll(matcher), (match) => htmlText(match[1] ?? "")).filter(Boolean);
}

export function firstClassText(source: string, className: string, tag: "span" | "div" = "span") {
  return classTexts(source, className, tag)[0] ?? "";
}

function holdfileCount(source: string) {
  const match = /Holdfile:\s*<\/span>\s*<span class=["']waitlist-count["']>\s*(\d+)\s*</i.exec(source);
  return match ? Number(match[1]) : null;
}

function numberClassText(source: string, className: string) {
  const value = firstClassText(source, className);
  return value && /^\d+$/.test(value) ? Number(value) : null;
}

// Testudo usually answers in a fraction of a second but now and then leaves one request hanging while others go
// through, which used to drop that course from a schedule. A request with no answer after this long gets one
// second try beside it, and the first good answer wins; a transient failure is tried again at once.
// null: one try only, for background reading that comes back to what failed on its own.
export const TESTUDO_SECOND_TRY_MS = 2_500;
const TESTUDO_TIMEOUT_MS = 10_000;

export async function testudoHtml(path: string, secondTryMs: number | null = TESTUDO_SECOND_TRY_MS) {
  const stop = new AbortController();
  const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(TESTUDO_TIMEOUT_MS)]);
  let retryable = true;
  const read = async () => {
    const response = await fetch(`${TESTUDO}${path}`, { headers: { accept: "text/html" }, signal });
    if (response.status >= 400 && response.status < 500 && ![408, 429].includes(response.status)) retryable = false;
    if (!response.ok) throw new Error(`Testudo returned ${response.status}.`);
    return response.text();
  };
  if (secondTryMs === null) return read();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = read();
  // Starts when the first try fails or has kept us waiting; a first try that succeeds in time ends the race before.
  const second = new Promise<void>((resolve) => { timer = setTimeout(resolve, secondTryMs); first.catch(() => resolve()); }).then(() => retryable ? read() : first);
  try {
    return await Promise.any([first, second]);
  } catch (error) {
    throw error instanceof AggregateError ? error.errors[0] : error;
  } finally {
    clearTimeout(timer);
    // The slower request is no longer needed.
    stop.abort();
  }
}

// Prerequisites, restrictions and similar notes, normalized from either data source.
export type CourseRequirementKind = "prerequisite" | "corequisite" | "restriction" | "creditOnlyFor" | "recommended" | "crossListed" | "formerly" | "additionalInfo" | "other";
export type CourseRequirement = { kind: CourseRequirementKind; label: string; text: string };

const REQUIREMENT_LABELS: Array<[RegExp, CourseRequirementKind]> = [
  [/^prerequisite/i, "prerequisite"],
  [/^corequisite/i, "corequisite"],
  [/^restriction/i, "restriction"],
  [/^credit only granted for/i, "creditOnlyFor"],
  [/^recommended/i, "recommended"],
  [/^(cross-listed|also offered as)/i, "crossListed"],
  [/^formerly/i, "formerly"],
  [/^additional information/i, "additionalInfo"],
];

function requirementKind(label: string): CourseRequirementKind {
  return REQUIREMENT_LABELS.find(([pattern]) => pattern.test(label))?.[1] ?? "other";
}

// Testudo writes each requirement as "<strong>Prerequisite:</strong> text" inside the course text block;
// the description is the approved text without a label, and extra notes sit in "course-text".
function parseTestudoRequirements(html: string) {
  const start = html.search(/class=["']approved-course-texts-container["']/i);
  const end = html.search(/class=["']toggle-sections-link-container["']/i);
  const region = start >= 0 ? html.slice(start, end > start ? end : undefined) : "";
  const requirements: CourseRequirement[] = Array.from(region.matchAll(/<strong>([\s\S]*?)<\/strong>([\s\S]*?)<\/div>/gi), (match) => {
    const label = htmlText(match[1] ?? "").replace(/:\s*$/, "");
    return { kind: requirementKind(label), label, text: htmlText(match[2] ?? "") };
  }).filter((item) => item.label && item.text);
  // A requirement block carries its label in <strong>; the description is the block without one. (Telling them
  // apart by a leading "Words:" dropped real descriptions such as "Introduction to the programming environment: …".)
  const description = Array.from(region.matchAll(/<div\b(?=[^>]*\bclass=["'](?:[^"']*\s)?approved-course-text(?:\s[^"']*)?["'])[^>]*>([\s\S]*?)<\/div>/gi), (match) => match[1] ?? "")
    .filter((inner) => !/<strong\b/i.test(inner))
    .map(htmlText)
    .filter((text) => text && !REQUIREMENT_LABELS.some(([pattern]) => pattern.test(text)))
    .join(" ");
  for (const note of classTexts(region, "course-text", "div")) requirements.push({ kind: "other", label: "Note", text: note });
  return { requirements, description: description || null };
}

// Every course's description on one of Testudo's department pages (/soc/<term>/<DEPT> lists the department's
// courses, each with the same text block a course's own page has), by course id. Courses without one are left
// out. scripts/build-course-descriptions.mjs turns these into the files a course's page reads.
export function testudoDepartmentDescriptions(html: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const block of html.split(/<div id="(?=[A-Z]{4}\d{3}[A-Z0-9]*" class="course")/).slice(1)) {
    const courseId = block.slice(0, block.indexOf('"'));
    const { description } = parseTestudoRequirements(block);
    if (description) found[courseId] = description;
  }
  return found;
}

// The courses Testudo ties to one course: other listings of the same class ("Cross-listed with: ENGL234",
// "Also offered as") and courses it gives credit for only once together ("Credit only granted for: ENGL234,
// AAAS234 or AASP298L"). `block` is the course's markup; the course itself is left out of both lists.
export function testudoRelatedCourses(block: string, courseId: string) {
  const { requirements } = parseTestudoRequirements(block);
  const ids = (kind: CourseRequirementKind) => [...new Set(requirements.filter((item) => item.kind === kind)
    .flatMap((item) => item.text.toUpperCase().match(/\b[A-Z]{4}\d{3}[A-Z]?\b/g) ?? []))].filter((id) => id !== courseId);
  return { crossListed: ids("crossListed"), creditOnlyFor: ids("creditOnlyFor") };
}

// umd.io keeps the same information under course.relationships.
const UMDIO_RELATIONSHIPS: Array<[string, CourseRequirementKind, string]> = [
  ["prereqs", "prerequisite", "Prerequisite"],
  ["coreqs", "corequisite", "Corequisite"],
  ["restrictions", "restriction", "Restriction"],
  ["credit_granted_for", "creditOnlyFor", "Credit only granted for"],
  ["also_offered_as", "crossListed", "Also offered as"],
  ["formerly", "formerly", "Formerly"],
  ["additional_info", "additionalInfo", "Additional information"],
];

function umdioRequirements(course: Record<string, unknown>): CourseRequirement[] {
  const relationships = course.relationships && typeof course.relationships === "object" ? course.relationships as Record<string, unknown> : {};
  return UMDIO_RELATIONSHIPS.flatMap(([key, kind, label]) => {
    const value = relationships[key];
    const text = typeof value === "string" ? htmlText(value) : "";
    return text ? [{ kind, label, text }] : [];
  });
}

// Section blocks share one markup on course pages and on the multi-course sections page.
export function parseTestudoSections(html: string, courseId: string): UmdSection[] {
  const sectionStarts = Array.from(html.matchAll(/<div\s+class=["']section(?:\s+[^"']*)?["'][^>]*>/gi));
  return sectionStarts.flatMap((start, index): UmdSection[] => {
    const sectionHtml = html.slice(start.index ?? 0, sectionStarts[index + 1]?.index ?? html.length);
    const number = /<input\b[^>]*\bname=["']sectionId["'][^>]*\bvalue=["']([^"']+)["']/i.exec(sectionHtml)?.[1]
      ?? firstClassText(sectionHtml, "section-id");
    if (!number) return [];

    const meetingStarts = Array.from(sectionHtml.matchAll(/<div\s+class=["']section-day-time-group[^"']*["'][^>]*>/gi));
    const meetings: UmdMeeting[] = meetingStarts.map((meeting, meetingIndex) => {
      const meetingHtml = sectionHtml.slice(meeting.index ?? 0, meetingStarts[meetingIndex + 1]?.index ?? sectionHtml.length);
      return {
        days: firstClassText(meetingHtml, "section-days") || null,
        start_time: firstClassText(meetingHtml, "class-start-time") || null,
        end_time: firstClassText(meetingHtml, "class-end-time") || null,
        classtype: firstClassText(meetingHtml, "class-type") || null,
        building: firstClassText(meetingHtml, "class-building") || null,
        room: firstClassText(meetingHtml, "class-room") || null,
      };
    });

    return [{
      section_id: `${courseId}-${number}`,
      number,
      // An unassigned instructor reads "Instructor: TBA" on Testudo; keep just "TBA", as everywhere else.
      instructors: classTexts(sectionHtml, "section-instructor").map((name) => name.replace(/^instructor:\s*/i, "")).filter(Boolean),
      seats: numberClassText(sectionHtml, "total-seats-count"),
      open_seats: numberClassText(sectionHtml, "open-seats-count"),
      waitlist: numberClassText(sectionHtml, "waitlist-count"),
      // The hold file count is a second "waitlist-count" right after a "Holdfile:" label.
      holdfile: holdfileCount(sectionHtml),
      meetings,
    }];
  });
}

// A course's "GenEd: ..." line on a Testudo page, as groups ([] when it has none). The line is the whole
// gen-ed-codes-group element, found by matching its <div> tags (Testudo pads it with a lot of whitespace).
export function genEdGroupsIn(block: string) {
  const start = block.search(/<div[^>]*gen-ed-codes-group/);
  if (start < 0) return [];
  const tags = /<\/?div\b[^>]*>/gi;
  tags.lastIndex = start;
  let depth = 0, end = block.length;
  for (let tag = tags.exec(block); tag; tag = tags.exec(block)) {
    depth += tag[0][1] === "/" ? -1 : 1;
    if (depth === 0) { end = tag.index; break; }
  }
  return parseGenEdGroups(htmlText(block.slice(start, end).replace(/^[^>]*>/, "")));
}

function parseTestudoCourse(html: string, courseId: string) {
  // A Testudo course-code URL can return several prefix matches, such as
  // BMGT220 and BMGT220L. Parse only the exact course's block.
  const starts = Array.from(html.matchAll(/<div\b[^>]*\bid=["']([A-Z]{4}\d{3}[A-Z0-9]*)["'][^>]*\bclass=["']course["'][^>]*>/gi));
  const index = starts.findIndex((start) => start[1].toUpperCase() === courseId.toUpperCase());
  if (index < 0) return null;
  const courseHtml = html.slice(starts[index].index, starts[index + 1]?.index ?? html.length);

  const name = firstClassText(courseHtml, "course-title");
  if (!name) throw new Error("Testudo returned a course without a title.");
  const department = firstClassText(courseHtml, "course-prefix-name") || courseId.slice(0, 4);
  const creditsText = firstClassText(courseHtml, "course-min-credits");
  const credits = creditsText && Number.isFinite(Number(creditsText)) ? Number(creditsText) : null;
  // Variable-credit courses (e.g. 1-3) also list a maximum; fixed-credit courses leave it out.
  const maxCreditsText = firstClassText(courseHtml, "course-max-credits");
  const maxCredits = maxCreditsText && Number.isFinite(Number(maxCreditsText)) && Number(maxCreditsText) > (credits ?? 0) ? Number(maxCreditsText) : null;
  const sections = parseTestudoSections(courseHtml, courseId);

  return {
    course: { course_id: courseId, name, department, credits, max_credits: maxCredits, genEdGroups: genEdGroupsIn(courseHtml), ...parseTestudoRequirements(courseHtml) },
    sections,
  };
}

async function fetchTestudoCourse(courseId: string, term: string, secondTryMs?: number | null) {
  const html = await testudoHtml(`/${encodeURIComponent(term)}/${encodeURIComponent(courseId.slice(0, 4))}/${encodeURIComponent(courseId)}`, secondTryMs);
  const detail = parseTestudoCourse(html, courseId);
  if (detail || /No courses matched/i.test(html) || /\bclass=["']course["']/i.test(html)) return detail;
  throw new Error("Testudo returned an unexpected page.");
}

// A course's sections in any Testudo term (past ones too), for offering history.
export async function getTestudoTermSections(courseId: string, term: string): Promise<UmdSection[]> {
  return (await fetchTestudoCourse(courseId, term, null))?.sections ?? [];
}

type TestudoCourseDetail = NonNullable<ReturnType<typeof parseTestudoCourse>>;
const testudoCourseCache = new Map<string, { expiresAt: number; detail: TestudoCourseDetail & { seatCheckedAt: string } }>();

// The course as this server instance read it in the last 30 seconds, if it did.
export function recentTestudoCourse(courseId: string, term: string) {
  const cached = testudoCourseCache.get(`${term}|${courseId}`);
  return cached && cached.expiresAt > Date.now() ? cached.detail : null;
}

async function getTestudoCourse(courseId: string, term: string) {
  const key = `${term}|${courseId}`;
  const cached = recentTestudoCourse(courseId, term);
  if (cached) return cached;

  const detail = await fetchTestudoCourse(courseId, term);
  if (detail) {
    if (testudoCourseCache.size >= 100) {
      const oldest = testudoCourseCache.keys().next().value;
      if (oldest) testudoCourseCache.delete(oldest);
    }
    const snapshot = { ...detail, seatCheckedAt: new Date().toISOString() };
    testudoCourseCache.set(key, { expiresAt: Date.now() + 30_000, detail: snapshot });
    return snapshot;
  }
  return detail;
}

export async function getCourseSectionsSnapshot(courseId: string, term: string) {
  if (isTestudoTerm(term)) {
    const detail = await getTestudoCourse(courseId, term);
    return { sections: detail?.sections ?? [], seatCheckedAt: detail?.seatCheckedAt ?? null };
  }
  const sections = await umdJson<UmdSection[]>(`/courses/${encodeURIComponent(courseId)}/sections?semester=${encodeURIComponent(term)}`);
  return { sections, seatCheckedAt: new Date().toISOString() };
}

export async function getCourseSections(courseId: string, term: string) {
  return (await getCourseSectionsSnapshot(courseId, term)).sections;
}

export async function getCourse(courseId: string, term: string) {
  if (isTestudoTerm(term)) return getTestudoCourse(courseId, term);
  const [coursePayload, sectionSnapshot] = await Promise.all([
    umdJson<unknown>(`/courses/${encodeURIComponent(courseId)}?semester=${encodeURIComponent(term)}`),
    getCourseSectionsSnapshot(courseId, term),
  ]);
  const course = Array.isArray(coursePayload) ? coursePayload[0] : coursePayload;
  if (!course || typeof course !== "object") return null;
  const record = course as Record<string, unknown>;
  return {
    course: {
      ...record,
      requirements: umdioRequirements(record),
      description: typeof record.description === "string" && record.description.trim() ? htmlText(record.description) : null,
    } as Record<string, unknown> & { requirements: CourseRequirement[]; description: string | null },
    sections: Array.isArray(sectionSnapshot.sections) ? sectionSnapshot.sections : [],
    seatCheckedAt: sectionSnapshot.seatCheckedAt,
  };
}

export function sectionId(section: UmdSection, courseId: string): string | null {
  const id = String(section.section_id || (section.number ? `${courseId}-${section.number}` : "")).trim();
  // Section numbers are usually four digits (0101) but online/special sections use letters (FC01, ESG1).
  return /^[A-Z]{4}\d{3}[A-Z0-9]*-[A-Z0-9]{4}$/.test(id.toUpperCase()) ? id.toUpperCase() : null;
}

export function courseIdIsValid(value: string): boolean {
  return value.length <= 12 && /^[A-Z]{4}\d{3}[A-Z0-9]*$/.test(value);
}

export { DEFAULT_TERM };

// Sections of several courses on the Testudo term, 25 courses per request, by course id. A course with no
// sections block is offered without sections this term (an empty list).
export async function getTestudoSectionsBatch(term: string, courseIds: string[]) {
  const result = new Map<string, UmdSection[]>();
  for (let start = 0; start < courseIds.length; start += 25) {
    const ids = courseIds.slice(start, start + 25);
    const html = await testudoHtml(`/${encodeURIComponent(term)}/sections?courseIds=${ids.join(",")}`);
    const starts = [...html.matchAll(/<div\b(?=[^>]*\sid=["']([A-Z]{4}\d{3}[A-Z0-9]*)["'])(?=[^>]*\sclass=["']course-sections["'])[^>]*>/gi)];
    const parts = new Map(starts.map((start, index) => [
      start[1].toUpperCase(), html.slice(start.index + start[0].length, starts[index + 1]?.index),
    ] as const));
    // Testudo sends an empty div when none of the requested courses have sections.
    if (!ids.some((id) => parts.has(id)) && !/^\s*<div>\s*<\/div>\s*$/i.test(html)) {
      throw new Error("Testudo returned an unexpected sections page.");
    }
    for (const id of ids) {
      const part = parts.get(id);
      const sections = part === undefined ? [] : parseTestudoSections(part, id);
      if (part !== undefined && !sections.length) throw new Error("Testudo returned an unreadable section list.");
      result.set(id, sections);
    }
  }
  return result;
}
