// GPA arithmetic by UMD's rules (Undergraduate Catalog, "Computation of Grade Point Average", checked
// 2026-12-24): quality points over credits attempted, counting A+ through F and XF; P, S, I, NGR, W and
// transfer credit are left out. GPA and grades stay in this browser.

import { storageKey } from "@/lib/demo";

export const GRADE_POINTS = { "A+": 4, A: 4, "A-": 3.7, "B+": 3.3, B: 3, "B-": 2.7, "C+": 2.3, C: 2, "C-": 1.7, "D+": 1.3, D: 1, "D-": 0.7, F: 0, XF: 0 } as const;
export type Scored = keyof typeof GRADE_POINTS;
export const EXCLUDED = ["P", "S", "W", "I", "NGR", "EX"] as const;
export type Grade = Scored | typeof EXCLUDED[number];
const scored = (grade: string): grade is Scored => Object.hasOwn(GRADE_POINTS, grade);
export const GRADES = Object.keys(GRADE_POINTS) as Scored[];
export const validGrade = (value: unknown): value is Grade => typeof value === "string" && (scored(value) || EXCLUDED.some((item) => item === value));

// grade "" : not guessed yet, so it counts nowhere but in "what do I still need".
// The course was taken at UMD before. `early`: that was in the first semester, or before or in the term that
// reached 24 attempted credits (transfer included, AP not), so the earlier grade leaves the cumulative GPA once
// this one is in. Later repeats count both grades. creditText: only when the credits differed.
// Checked 2026-12-25: registrar.umd.edu/grades-records/grades/course-repeats. That page and the catalog keep the
// higher grade; the Senate policy (policies.umd.edu, Course Repeat Policy, VI) keeps the most recent one. They
// differ only when the repeat went worse, and then the lower result, by the policy, is what is shown.
export type Repeat = { grade: Scored | ""; early: boolean; creditText?: string };
export type GpaCourse = { repeat?: Repeat; id: string; trial?: boolean; separate?: boolean; priorGrade?: Grade; credits: number; creditSource?: "catalog" | "week" | "manual"; creditText?: string; grade: Grade | "" };
export type GpaRecord = { gpa: number | null; credits: number };

export function termGpa(courses: GpaCourse[]): GpaRecord {
  const graded = courses.filter((course) => scored(course.grade) && course.credits > 0);
  const credits = graded.reduce((sum, course) => sum + course.credits, 0);
  const points = graded.reduce((sum, course) => sum + course.credits * GRADE_POINTS[course.grade as Scored], 0);
  return { gpa: credits ? points / credits : null, credits };
}

export function combinedGpa(before: GpaRecord, after: GpaRecord): GpaRecord {
  const credits = (before.gpa === null ? 0 : before.credits) + (after.gpa === null ? 0 : after.credits);
  if (!credits) return { gpa: null, credits: 0 };
  return { gpa: ((before.gpa ?? 0) * (before.gpa === null ? 0 : before.credits) + (after.gpa ?? 0) * (after.gpa === null ? 0 : after.credits)) / credits, credits };
}

export type Needed =
  | { state: "none" } // no course is left without a grade
  | { state: "reached" } // the target holds even with an F in every open course
  | { state: "impossible"; best: number } // straight As end at `best`
  | { state: "needed"; average: number; grade: Scored; credits: number };

// What the courses without a guessed grade must average for the cumulative GPA to reach the target, and the
// lowest grade that does it when every one of them gets the same.
export function neededAverage(target: number, before: GpaRecord, courses: GpaCourse[]): Needed {
  const open = courses.filter((course) => course.grade === "" && course.credits > 0).reduce((sum, course) => sum + course.credits, 0);
  if (!open) return { state: "none" };
  const known = combinedGpa(before, termGpa(courses));
  const points = (known.gpa ?? 0) * known.credits;
  const average = (target * (known.credits + open) - points) / open;
  if (average <= 1e-9) return { state: "reached" };
  if (average > 4 + 1e-9) return { state: "impossible", best: (points + 4 * open) / (known.credits + open) };
  const grade = GRADES.filter((item) => item !== "XF").reverse().find((item) => GRADE_POINTS[item] >= average - 1e-9) ?? "A";
  return { state: "needed", average, grade, credits: open };
}

// Three decimals, cut rather than rounded, so 3.4999 never reads as having reached 3.5.
export const showGpa = (value: number) => (Math.floor(value * 1000 + 1e-6) / 1000).toFixed(3);

// Never turn an invalid paste such as -3.5 or 3.5/4 into a different valid number.
export const cleanDecimal = (value: string) => value.trim().replace(",", ".");
export function decimal(text: string, max: number) {
  const value = cleanDecimal(text);
  return /^(?:\d{1,4}(?:\.\d{0,3})?|\.\d{1,3})$/.test(value) && Number(value) <= max ? Number(value) : null;
}
export function creditInput(raw: string) {
  return { creditText: raw, credits: decimal(raw, 20) ?? 0 };
}
export const GPA_KEY = "terpplan:gpa";
export const MAX_GPA_COURSES = 12;
// UMD allows 18 repeated credits, so six courses are enough.
export const MAX_PLANNED_REPEATS = 6;
// A course to be repeated after the starting point of the graduation plan.
export type PlannedRepeat = { id: string; grade: Scored | ""; creditText: string; early: boolean };
export type SavedGpa = { name?: string; draftKey?: string; draftName?: string; missingCourses?: string[];
  impact?: Scored | "up" | "down";
  graduation?: { repeats?: PlannedRepeat[]; otherRemaining?: string; goal: string; remaining: string; after: boolean; expected: Scored }; source?: string; lookupTerm?: string; current: string; credits: string; target: string; points?: string; courses: GpaCourse[] };
export const courseKey = (value: string) => value.toUpperCase().replace(/\s/g, "");
// Empty rows are UI placeholders. A named course, an explicit credit input
// (including an invalid one) or a selected grade still needs validation.
export const isBlankRow=(c:GpaCourse)=>!courseKey(c.id) && !c.grade && c.credits===0 && c.creditText===undefined && !c.priorGrade && !c.repeat;
export function withoutBlanks(form:SavedGpa):SavedGpa {
  return {...form,courses:form.courses.filter(c=>!isBlankRow(c))};
}

// A repeated catalog code can be legitimate for separately graded topics.
// Pause the estimate until the student explicitly acknowledges each extra row.
export function duplicateRows(courses:GpaCourse[]) {
  const seen=new Set<string>();
  return courses.flatMap((c,index)=>{
    const code=courseKey(c.id);
    if (!/^[A-Z]{4}\d{3}[A-Z0-9]{0,2}$/.test(code)) return [];
    if(seen.has(code)) return [index];
    seen.add(code);
    return [];
  });
}

export function missingFromForecast(form:SavedGpa) {
  return (form.missingCourses??[]).filter(id=>!form.courses.some(c=>courseKey(c.id)===courseKey(id)));
}

export function importCourses(manual: GpaCourse[], source: GpaCourse[], replace: boolean) {
  const pending = new Map(source.map((course) => [courseKey(course.id), course]));
  const removed: GpaCourse[] = [];
  const merged = manual.flatMap((course) => {
    if(isBlankRow(course)) return [];
    const key = courseKey(course.id);
    const incoming = pending.get(key);
    if (incoming) {
      pending.delete(key);
      return incoming.credits > 0 && ((!course.credits && !course.creditText) || course.creditSource === "catalog")
        ? [{ ...course, credits: incoming.credits, creditText: undefined, creditSource: incoming.creditSource }] : [course];
    }
    if (!replace) return [course];
    removed.push(course);
    return [];
  });
  const courses = [...merged, ...pending.values()];
  return { courses, removed, overflow: courses.length > MAX_GPA_COURSES };
}

// Try two different grades on larger vs smaller credit loads. Prefer the
// smallest surplus, then the closest grades. This is an example, not an optimum.
function mixedExample(courses: GpaCourse[], need: Extract<Needed, { state: "needed" }>) {
  const open = courses.filter((c) => !c.grade && c.credits>0).sort((a,b) => b.credits - a.credits);
  const grades = GRADES.filter((g) => g !== "A+" && g !== "XF" && g !== "F");
  let best = Infinity;
  let example: GpaCourse[] = [];
  let credits = 0;
  for (let i = 1; i < open.length; i++) {
    credits += open[i - 1].credits;
    for (const first of grades) for (const second of grades) {
      const a = GRADE_POINTS[first], b = GRADE_POINTS[second];
      if (a === b || Math.min(a,b) >= need.average) continue;
      const extra = a * credits + b * (need.credits - credits) - need.average * need.credits;
      const rank = Math.round(extra * 1e9) + Math.abs(a-b) / 10;
      if (extra < -1e-9 || rank >= best) continue;
      best = rank;
      example = open.map((c, j) => ({ ...c, id: c.id || "#" + (courses.indexOf(c) + 1), grade: j < i ? first : second }));
    }
  }
  return example;
}

export type CreditInfo = { credits: number; max: number };
export function catalogCredit(course?: { credits?: unknown; max_credits?: unknown }): CreditInfo | null {
  const credits = Number(course?.credits), max = Number(course?.max_credits ?? credits);
  return credits > 0 && credits <= 20 && max >= credits && max <= 20 ? { credits, max } : null;
}

// Only auto-fill empty or previously automatic amounts. Unmarked values may
// be older user entries. Never overwrite them while migrating a saved plan.
export function reconcileCredits(c: GpaCourse, info: CreditInfo | null | undefined): GpaCourse {
  if (!info || c.creditText !== undefined || c.creditSource === "manual" || c.creditSource === "week" || (c.credits && c.creditSource !== "catalog")) return c;
  return { ...c, credits: info.max === info.credits ? info.credits : 0, creditSource: "catalog" };
}
export function changeCourseId(c: GpaCourse, id: string): GpaCourse {
  if (courseKey(c.id) === courseKey(id)) return { ...c, id };
  // An anonymous row can already have manual credits, a grade and a repeat.
  // Keep them through every keystroke until there is a real course to replace.
  if (!/^[A-Z]{4}\d{3}/.test(courseKey(c.id))) return { ...c, id, separate: undefined };
  return { ...c, id, credits: 0, creditText: undefined, creditSource: undefined,
    ...(c.grade ? { grade: "" as const, priorGrade: c.grade, trial: undefined } : {}),
    separate: undefined, repeat: undefined };
}

export function fillTarget(courses: GpaCourse[], common: Grade, example: GpaCourse[]) {
  const open = courses.map((c,i) => ({ c, i })).filter(({c}) => !c.grade && c.credits>0).sort((a,b) => b.c.credits - a.c.credits);
  const grades = new Map(open.map(({i}, j) => [i, example[j]?.grade || common]));
  return courses.map((c,i) => c.grade || !grades.has(i) ? c : { ...c, grade: grades.get(i) ?? common, trial:true, priorGrade:undefined });
}

export function resetTrials(courses:GpaCourse[]):GpaCourse[] {
  return courses.map(c=>c.trial ? {...c,grade:"",trial:undefined} : c);
}
export const draftId = (form: SavedGpa) => form.source==="mixed" && form.draftKey ? form.draftKey : form.source || "manual";
export function mixedDraft(form:SavedGpa):SavedGpa {
  return {...form,source:"mixed",draftName:undefined,draftKey:"mixed:"+crypto.randomUUID()};
}
export function sourceDraft(current: SavedGpa, drafts: Record<string, SavedGpa>, source: string, incoming: GpaCourse[], missingCourses?: string[]): SavedGpa {
  const term = source.split(":")[0];
  const previous = current.source === source ? current : drafts[source];
  // Reconcile a changed plan by code so retained courses keep their grades.
  // Never copy a grade from the other plan into a new independent forecast.
  if (previous) {
    return { ...previous, missingCourses, courses: importCourses(previous.courses, incoming, true).courses };
  }
  const { current: gpa, credits, target, points } = current;
  return { source, missingCourses, lookupTerm: term, current: gpa, credits, target, points,
    ...(current.graduation ? {graduation:{...current.graduation}} : {}),
    ...(current.impact ? {impact:current.impact} : {}), courses: incoming.map(c=>({...c,grade:""})) };
}

export function projectGrades(form: SavedGpa, grade: Grade): SavedGpa {
  return { ...form, courses: form.courses.map(c => c.grade || !(c.credits>0) ? c : { ...c, grade, trial:true, priorGrade:undefined }) };
}

export const repeatCredits = (c: GpaCourse) => c.repeat?.creditText ? decimal(c.repeat.creditText, 20) : c.credits || null;
// Whether the earlier attempt leaves the GPA: at once for a course with a grade, later for an open one.
export const replacesEarlier = (c: GpaCourse) => !!c.repeat?.early && !!c.repeat.grade && (!c.grade || scored(c.grade));

// The term GPA is independent of an earlier attempt. Only pause the cumulative
// projection when that attempt could affect the calculation.
export function repeatInputIssue(c: GpaCourse) {
  if (!c.repeat || (c.grade && !scored(c.grade))) return null;
  if (c.repeat.creditText && !repeatCredits(c)) return "credits";
  if (c.repeat.early && !c.repeat.grade) return "grade";
  return null;
}

// The transcript's GPA without the attempts these courses replace; null when it cannot contain them.
export function withoutReplaced(before: GpaRecord, courses: GpaCourse[], truncatedCredits = before.credits): GpaRecord | null {
  const rows = courses.filter(replacesEarlier);
  if (!rows.length) return before;
  let { credits } = before, points = (before.gpa ?? 0) * credits;
  for (const c of rows) {
    const old = repeatCredits(c);
    if (!old || before.gpa === null) return null;
    credits -= old;
    points -= old * GRADE_POINTS[c.repeat!.grade as Scored];
  }
  // Truncation can only understate points. Exact quality points have no margin.
  // Restrict the margin to transcript credits, never projected courses.
  const shortBy = 0.001 * truncatedCredits;
  if (credits < -1e-9 || points > 4 * credits + 1e-9 ||
      (points < -1e-9 && points + shortBy <= 1e-9)) return null;
  return credits < 1e-9 ? { gpa: null, credits: 0 } : { gpa: Math.min(4, Math.max(0, points / credits)), credits };
}

type Outcome = Needed | { state: "met" | "short"; difference: number };
export function calculate(form: SavedGpa) {
  const current = decimal(form.current, 4), credits = decimal(form.credits, 999);
  const target = decimal(form.target, 4);
  const points = decimal(form.points ?? "", 3996);
  const hasHistory = !!(form.current || form.credits || form.points);
  const badCurrent = hasHistory && current === null;
  const badCredits = hasHistory && !credits;
  const badPoints = !!form.points && (points === null || !credits || points > 4 * credits + 1e-9 || current === null || showGpa(points / credits) !== showGpa(current));
  const before = { gpa: points !== null && credits ? points / credits : current, credits: credits ?? 0 };
  const counted = (c: GpaCourse) => !c.grade || scored(c.grade);
  const missing = form.courses.flatMap((c, i) => counted(c) && !isBlankRow(c) && !(c.credits > 0 && c.credits <= 20) ? [i] : []);
  const excluded = form.courses.filter((c) => !counted(c)).length;
  const remaining = form.courses.filter((c) => !c.grade).reduce((sum,c) => sum + c.credits, 0);
  const duplicates=duplicateRows(form.courses).filter(i=>!form.courses[i].separate);
  const term = missing.length || duplicates.length ? null : termGpa(form.courses);
  const historyOk = !badCurrent && !badCredits && !badPoints;
  // Grades still open replace their earlier attempt too, but only once they are in.
  const truncatedCredits = points === null ? before.credits : 0;
  const kept = historyOk ? withoutReplaced(before, form.courses.filter((c) => c.grade), truncatedCredits) : null;
  const keptAtEnd = historyOk ? withoutReplaced(before, form.courses, truncatedCredits) : null;
  const repeatRows = form.courses.flatMap((c,i) => c.repeat && counted(c) ? [i] : []);
  const repeatInput = repeatRows.find(i => repeatInputIssue(form.courses[i]));
  const badRepeat = historyOk && (!kept || !keptAtEnd);
  const total = !term || !kept || !keptAtEnd ? null : combinedGpa(kept,term);
  const replacedCredits = kept ? before.credits - kept.credits : 0;
  let need: Outcome | null = null;
  if (total && keptAtEnd && target !== null && !missingFromForecast(form).length) {
    need = neededAverage(target, keptAtEnd, form.courses);
    if (need.state === "none" && total.gpa !== null) {
      const difference = target - total.gpa;
      need = { state: difference > 1e-9 ? "short" : "met", difference: Math.abs(difference) };
    }
  }
  return { badCurrent, badCredits, badPoints, badRepeat, repeatRows, repeatInput, replacedCredits, badTarget: !!form.target && target === null, missing, duplicates, remaining, excluded, term, total, need,
    example: need?.state === "needed" ? mixedExample(form.courses, need) : [] };
}

// Keep the raw, as-entered arithmetic available to callers of calculate.
// A student-facing estimate must not silently treat a partial repeat as two grades.
export function forecastGpa(form: SavedGpa) {
  const result = calculate(form);
  if (!result.repeatRows.length) return result;
  const historyMissing = !form.current || !form.credits;
  if (result.repeatInput === undefined && !historyMissing) return result;
  return { ...result, badRepeat: true, total: null, need: null, example: [] };
}

export function parseSavedGpa(raw: unknown): SavedGpa | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const text = (item: unknown) => typeof item === "string" && (value.version === 2 || /^\d{0,3}(\.\d{0,3})?$/.test(item)) ? item : "";
  const courses = (Array.isArray(value.courses) ? value.courses : []).flatMap((item): GpaCourse[] => {
    const course = item as Partial<GpaCourse> | null;
    if (!course || typeof course.id !== "string" || typeof course.credits !== "number" || !(course.credits >= 0 && course.credits <= 20)) return [];
    const amount = typeof course.creditText === "string" ? creditInput(course.creditText) : { credits: course.credits };
    return [{ id: course.id.slice(0, 40), ...amount,
      ...(course.separate===true ? {separate:true} : {}),
      ...(course.repeat && typeof course.repeat==="object" && (course.repeat.grade==="" || (typeof course.repeat.grade==="string" && scored(course.repeat.grade)))
        ? {repeat:{grade:course.repeat.grade, early:course.repeat.early===true, ...(typeof course.repeat.creditText==="string" ? {creditText:course.repeat.creditText.slice(0,8)} : {})}} : {}),
      ...(course.trial===true && validGrade(course.grade) ? {trial:true} : {}),
      ...(validGrade(course.priorGrade) && !course.grade ? {priorGrade:course.priorGrade} : {}), ...(["week","catalog","manual"].includes(course.creditSource ?? "") ? { creditSource: course.creditSource } : {}), grade: validGrade(course.grade) ? course.grade : "" }];
  }).slice(0, MAX_GPA_COURSES);
  const source = typeof value.source === "string" && /^(?:\d{6}:(?:A|B|week|draft)|mixed|manual)$/.test(value.source) ? value.source : "";
  const plan = value.graduation as Partial<NonNullable<SavedGpa["graduation"]>> | undefined;
  const repeats = (Array.isArray(plan?.repeats) ? plan.repeats : []).flatMap((item): PlannedRepeat[] => {
    const row = item as Partial<PlannedRepeat> | null;
    return row && typeof row.id === "string" && typeof row.creditText === "string" && typeof row.grade === "string" && (row.grade === "" || scored(row.grade))
      ? [{ id: row.id.slice(0, 40), grade: row.grade, creditText: row.creditText.slice(0, 8), early: row.early === true }] : [];
  }).slice(0, MAX_PLANNED_REPEATS);
  const graduation = plan && typeof plan.goal==="string" && typeof plan.remaining==="string" && typeof plan.expected==="string" && scored(plan.expected)
    ? { ...(typeof plan.otherRemaining==="string" ? {otherRemaining:plan.otherRemaining} : {}), goal:plan.goal, remaining:plan.remaining, after:plan.after===true, expected:plan.expected, ...(repeats.length ? {repeats} : {}) } : undefined;
  return { ...(source ? {source} : {}), ...(typeof value.name === "string" ? {name:value.name.slice(0,40)} : {}),
    ...(graduation ? {graduation} : {}),
    ...(typeof value.impact==="string" && (scored(value.impact) || value.impact==="up" || value.impact==="down") ? {impact:value.impact} : {}),
    ...(source==="mixed" && typeof value.draftKey==="string" && /^mixed:[a-f0-9-]{36}$/.test(value.draftKey) ? {draftKey:value.draftKey} : {}),
    ...(source==="mixed" && typeof value.draftName==="string" ? {draftName:value.draftName.slice(0,40)} : {}),
    ...(Array.isArray(value.missingCourses) ? {missingCourses:value.missingCourses.filter((id):id is string=>typeof id==="string").slice(0,12)} : {}),
    ...(typeof value.lookupTerm === "string" && /^\d{6}$/.test(value.lookupTerm) ? {lookupTerm:value.lookupTerm} : {}),
    current: text(value.current), credits: text(value.credits), target: text(value.target), ...(value.points ? { points: text(value.points) } : {}), courses };
}

export function readGpa() {
  try {
    const revision=window.localStorage.getItem(storageKey(GPA_KEY));
    const raw=JSON.parse(revision??"null");
    if(revision!==null && (!raw || typeof raw!=="object" || !Array.isArray(raw.courses))) return null;
    const snapshots: SavedGpa[] = Array.isArray(raw?.snapshots) ? raw.snapshots.slice(0,3).map(parseSavedGpa).filter(Boolean) : [];
    const drafts: Record<string,SavedGpa> = {};
    for (const value of Array.isArray(raw?.drafts) ? raw.drafts : []) {
      const form = parseSavedGpa(value);
      if (form) drafts[draftId(form)] = form;
    }
    return { form: parseSavedGpa(raw), snapshots, drafts, revision };
  } catch { return null; }
}
export type GpaCollection={form:SavedGpa;snapshots:SavedGpa[];drafts:Record<string,SavedGpa>};
export function encodeGpa({form,snapshots,drafts}:GpaCollection) {
  const stored=(f:SavedGpa)=>({...withoutBlanks(f),version:2});
  return JSON.stringify({...stored(form),drafts:Object.values(drafts).map(stored),snapshots:snapshots.map(stored)});
}

// Recheck at write time. Background tabs may not have received the storage
// event yet, especially after navigating back to a cached copy of the page.
export function saveGpaIfCurrent(data:GpaCollection,expected:string|null|undefined) {
  try {
    const key=storageKey(GPA_KEY);
    if(expected===undefined) return {status:"unavailable" as const};
    const next=encodeGpa(data);
    const latest=window.localStorage.getItem(key);
    if(latest===next) return {status:"saved" as const,revision:next};
    if(latest!==expected) return {status:"conflict" as const};
    window.localStorage.setItem(key,next);
    return {status:"saved" as const,revision:next};
  } catch { return {status:"unavailable" as const}; }
}

// Recover edits from a stale tab as separate drafts. Never displace the
// latest active forecast, the three saved comparisons or a newer draft.
export function recoverGpa(local:GpaCollection,base:string|null|undefined,label:string) {
  const latest=readGpa();
  if(!latest?.form || !latest.revision) return false;
  const drafts={...latest.drafts};
  const known=new Set([latest.form,...latest.snapshots,...Object.values(drafts)].map(f=>JSON.stringify(parseSavedGpa({...f,version:2}))));
  const prior=base ? JSON.parse(base) : {};
  const original=new Set([prior,...(Array.isArray(prior.snapshots)?prior.snapshots:[]),...(Array.isArray(prior.drafts)?prior.drafts:[])].map(item=>JSON.stringify(parseSavedGpa(item))));
  for(const item of [local.form,...local.snapshots,...Object.values(local.drafts)]){
    const normalized=JSON.stringify(parseSavedGpa({...withoutBlanks(item),version:2}));
    if(known.has(normalized) || (item!==local.form && original.has(normalized))) continue;
    const copy=mixedDraft(withoutBlanks(item));
    copy.draftName=(label+" "+(Object.keys(drafts).length+1)+" · "+(item.draftName || item.name || (item.graduation?.goal ? "GPA "+item.graduation.goal : item.courses.find(c=>c.id)?.id || "GPA"))).slice(0,40);
    drafts[draftId(copy)]=copy;
    known.add(normalized);
  }
  return saveGpaIfCurrent({form:latest.form,snapshots:latest.snapshots,drafts},latest.revision).status==="saved";
}

export function writeGpa(form: SavedGpa, snapshots: SavedGpa[], drafts: Record<string,SavedGpa> = {}) {
  return saveGpaIfCurrent({form,snapshots,drafts},readGpa()?.revision).status==="saved";
}
