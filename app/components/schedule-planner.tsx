"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReferenceSchedule } from "@/app/components/gened-finder";
import RegistrationChecklist from "@/app/components/registration-checklist";
import { reportDetails } from "@/lib/report-link";
import { openFeedback } from "@/lib/feedback";
import { roomLabel } from "@/lib/room";
import { TERM_CALENDARS } from "@/lib/term-calendar";
import { parseSavedState, readSavedState, STORAGE_KEY, writeOptionChoice, writeSavedState, type SavedPlanCourse } from "@/lib/saved-state";
import { storageKey } from "@/lib/demo";
import { formatSeatReadTime } from "@/lib/seat-time";
import { isAsyncOnline, meetingDays as dayNames, meetingMinutes as minutes } from "@/lib/meeting-time";
import { CAMPUS_AREA_KEYS } from "@/lib/campus-walk";
import ProfessorDetailCard from "@/app/components/professor-card";
import { optionHighlights } from "@/lib/option-highlights";
import { OPTION_SORTS, optionKey, sortOptions, type OptionSort } from "@/lib/option-sort";
import { loadLater } from "@/app/components/load-later";
import { ToolIcon } from "@/app/components/tool-heading";
import { duration, sectionChanges } from "@/lib/schedule-overview";
import { oneCourseChanges, optionRisks, shortClock, shortDuration } from "@/lib/schedule-decisions";
import { formatScore } from "@/lib/score-display";
import { PRESET_KEYS, presetActive, togglePreset, type PresetFields, type PresetKey } from "@/lib/schedule-presets";
import { planKey } from "@/lib/plan-key";
import { optionSectionIds, savedOptionSections } from "@/lib/option-choice";
import { commitCurrentOption, optionCommitKey, optionSelection, requestPreferences, storedOptionContext, type OptionPreview } from "@/lib/option-confirmation";
import { sharePath } from "@/lib/shared-schedule";
import ScheduleDestinations, { type WeekUndo } from "@/app/components/schedule-destinations";
import { MAX_BUSY_BLOCKS, type BusyBlock } from "@/lib/personal-schedule";
import type { SectionPreferences } from "@/lib/section-preferences";
import type { CourseTeacher, PlanDiagnosis, PlanRepair, ScheduleOption, SimilarReason, WaitlistOutcome } from "@/lib/planner";
import { normalizeProfessorName } from "@/lib/professor-name";
import { PersonalSchedule, repairText, ScheduleRecovery, SectionSwap, SimilarOptions } from "@/app/components/schedule-tools";
import { SeasonNote, useOfferingSeasons } from "@/app/components/season-note";
import { FillRiskNote, useFillRisks } from "@/app/components/fill-risk-note";
import { printHint, PrintSchedule } from "@/app/components/print-sheet";
import { WorkloadCard } from "@/app/components/workload-card";
import { ShareImage } from "@/app/components/share-image";
import { FinalExamsCard } from "@/app/components/final-exams-card";
import { examCoursesFromSections } from "@/lib/final-exams";
import { CreditMeter, WeekLoadChart } from "@/app/components/plan-insights";
import type { CreditMeter as CreditMeterData } from "@/lib/plan-credits";
import { countUse } from "@/lib/usage";
import { copy, DAYS, fill, meetingType, seatCount, seatText } from "@/app/components/schedule-copy";
import { warningText, type PlanWarning } from "@/app/components/schedule-warnings";
import { displayClock, rangeTime } from "@/lib/schedule-clock";
import { WeeklyCalendar } from "@/app/components/weekly-calendar";
import { CalendarExport } from "@/app/components/calendar-export";
import { ScoreBreakdown } from "@/app/components/score-breakdown";
import "./schedule-results.css";

const OptionComparison = loadLater(() => import("@/app/components/option-comparison").then((file) => file.OptionComparison));
const PlanComparison = loadLater(() => import("@/app/components/plan-comparison").then((file) => file.default));

export type { ScheduledSection } from "@/lib/planner";

type Language = "en" | "zh";
type PlanCourse = SavedPlanCourse;
type Props = {
  courses: PlanCourse[];
  term: string;
  // English term name such as "Spring 2027", used for the calendar name and file name.
  termName: string;
  language: Language;
  onRemove: (courseId: string) => void;
  // Running credit total for the plan, before any option is generated.
  creditsLabel?: string;
  creditWarning?: string;
  creditMeter?: CreditMeterData | null;
  // Unmet prerequisites per course, already worded (empty when met or not checked).
  prereqNeeds?: Record<string, string[]>;
  // Where the student enters the courses they've taken, shown above the course list.
  takenEditor?: React.ReactNode;
  // The Plan A / Plan B switch, owned by the page.
  planSwitch?: React.ReactNode;
  otherPlanCourses?: SavedPlanCourse[];
  // Where the picked option is kept: this term and plan ("202701:A").
  choiceKey?: string;
  onBack: () => void;
  onUpdateCourse: (courseId: string, patch: Partial<PlanCourse>) => void;
  onWaitlistCourseChange: (courseId: string) => void;
  // Puts a course back at its place in the plan (undoing "remove this course" from a fix).
  onRestoreCourse?: (course: PlanCourse, index: number) => void;
  // Reports the option being viewed so the Gen Ed finder can check conflicts against it.
  onChosenChange?: (schedule: ReferenceSchedule | null) => void;
  // Reports the preferences that rule sections out, so the Gen Ed finder can follow them too.
  onPreferencesChange?: (preferences: SectionPreferences) => void;
};

// Day names as Testudo writes them, so meeting-time parsing reads personal commitments like classes.
const BUSY_DAY_CODES: Record<string, string> = { Mon: "M", Tue: "Tu", Wed: "W", Thu: "Th", Fri: "F", Sat: "Sa", Sun: "Su" };

export default function SchedulePlanner({ courses, term, termName, language, creditsLabel, creditWarning, creditMeter, prereqNeeds = {}, takenEditor, planSwitch, otherPlanCourses = [], choiceKey = `${term}:A`, onRemove, onBack, onChosenChange, onPreferencesChange, onUpdateCourse, onWaitlistCourseChange, onRestoreCourse }: Props) {
  const t = copy[language];
  // Who teaches each course in the term on screen, from the last runs (see "only this instructor" below).
  const [teachers, setTeachers] = useState<{ term: string; byCourse: Record<string, CourseTeacher[]> }>({ term: "", byCourse: {} });
  const [generated, setGenerated] = useState<{ requestKey: string; choiceKey: string; savedKey: string; prefsKey: string; options: ScheduleOption[]; warnings: PlanWarning[]; diagnostics?: PlanDiagnosis[]; repairs?: PlanRepair[]; waitlist?: WaitlistOutcome; similar?: SimilarReason }>({ requestKey: "", choiceKey: "", savedKey: "", prefsKey: "", options: [], warnings: [] });
  // The option picked for each term and plan, kept in saved state so a reload or new options bring it back.
  const [savedChoices, setSavedChoices] = useState(() => readSavedState().chosen ?? {});
  const [previewPick, setPreviewPick] = useState<OptionPreview | null>(null);
  const [confirmationError, setConfirmationError] = useState<{ context: string; message: string } | null>(null);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== storageKey(STORAGE_KEY)) return;
      setSavedChoices(readSavedState().chosen ?? {});
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const [comparePlan, setComparePlan] = useState<string | null>(null);
  const [baseline, setBaseline] = useState<Record<string,string>>({});
  const [compareWith,setCompareWith]=useState<Record<string,string>>({});
  const [changesOnly,setChangesOnly]=useState(true);
  const [weekUndo,setWeekUndo]=useState<WeekUndo|null>(null);
  const setTarget=(key:string)=>setCompareWith(old=>({...old,[choiceKey]:key}));
  const comparing = comparePlan === choiceKey;
  const setComparing = (on: boolean) => setComparePlan(on ? choiceKey : null);
  const [optionSort, setOptionSort] = useState<OptionSort>("best");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [shareCopied, setShareCopied] = useState(false);
  // This panel only mounts after the page has loaded in the browser, so it can read saved preferences directly.
  const [savedPreferences] = useState(() => readSavedState().preferences);
  const [excludedDays, setExcludedDays] = useState<string[]>(savedPreferences?.excludedDays ?? []);
  const [earliestStart, setEarliestStart] = useState(savedPreferences?.earliestStart ?? "");
  const [earlyBefore, setEarlyBefore] = useState(savedPreferences?.earlyBefore ?? "");
  const courseSeasons = useOfferingSeasons(courses.map((course) => course.courseId));
  const courseRisks = useFillRisks(courses.map((course) => course.courseId), term);
  const [windowStart, setWindowStart] = useState(savedPreferences?.windowStart ?? "");
  const [windowEnd, setWindowEnd] = useState(savedPreferences?.windowEnd ?? "");
  const [strictTime, setStrictTime] = useState(savedPreferences?.strictTime ?? false);
  const [openSeatsOnly, setOpenSeatsOnly] = useState(savedPreferences?.openSeatsOnly ?? false);
  const [preferGpa, setPreferGpa] = useState(savedPreferences?.preferGpa ?? false);
  const [preferFewerDays, setPreferFewerDays] = useState(savedPreferences?.preferFewerDays ?? false);
  const [preferNearbyClasses, setPreferNearbyClasses] = useState(savedPreferences?.preferNearbyClasses ?? false);
  const [campusAreas, setCampusAreas] = useState<string[]>(savedPreferences?.campusAreas ?? []);
  const [includeFreshmanConnection, setIncludeFreshmanConnection] = useState(savedPreferences?.includeFreshmanConnection ?? false);
  const [busyBlocks, setBusyBlocks] = useState<BusyBlock[]>(savedPreferences?.busyBlocks ?? []);
  const [bufferMinutes, setBufferMinutes] = useState(savedPreferences?.bufferMinutes ?? 0);
  // Phones show the preferences folded; this counts what is set, so a folded form still says something.
  // Folded by default; each browser remembers whether the student keeps it open.
  const [prefsOpen, setPrefsOpen] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (window.localStorage.getItem("terpplan:prefs-open") === "1") setPrefsOpen(true);
    } catch { /* storage blocked: stays folded */ }
  }, []);
  const togglePrefs = (open: boolean) => {
    setPrefsOpen(open);
    try { window.localStorage.setItem("terpplan:prefs-open", open ? "1" : "0"); } catch { /* not remembered */ }
  };
  const prefsSet = [earliestStart, earlyBefore, windowStart || windowEnd, excludedDays.length, openSeatsOnly, preferGpa, preferFewerDays, preferNearbyClasses, campusAreas.length, includeFreshmanConnection, busyBlocks.length, bufferMinutes].filter(Boolean).length;
  // The preferences form (not the personal schedule or buffer), so "Clear preferences" can reset and undo it.
  const formPrefs = { excludedDays, earliestStart, earlyBefore, windowStart, windowEnd, strictTime, openSeatsOnly, preferGpa, preferFewerDays, preferNearbyClasses, campusAreas, includeFreshmanConnection };
  const formPrefsSet = Object.values(formPrefs).some((value) => Array.isArray(value) ? value.length > 0 : Boolean(value));
  const [clearedPrefs, setClearedPrefs] = useState<typeof formPrefs | null>(null);
  const setFormPrefs = (value: typeof formPrefs) => {
    setExcludedDays(value.excludedDays); setEarliestStart(value.earliestStart); setEarlyBefore(value.earlyBefore); setWindowStart(value.windowStart); setWindowEnd(value.windowEnd); setStrictTime(value.strictTime);
    setOpenSeatsOnly(value.openSeatsOnly); setPreferGpa(value.preferGpa); setPreferFewerDays(value.preferFewerDays); setPreferNearbyClasses(value.preferNearbyClasses); setCampusAreas(value.campusAreas); setIncludeFreshmanConnection(value.includeFreshmanConnection);
  };
  const clearPrefs = () => {
    setClearedPrefs(formPrefs);
    setFormPrefs({ excludedDays: [], earliestStart: "", earlyBefore: "", windowStart: "", windowEnd: "", strictTime: false, openSeatsOnly: false, preferGpa: false, preferFewerDays: false, preferNearbyClasses: false, campusAreas: [], includeFreshmanConnection: false });
  };

  useEffect(() => {
    writeSavedState({ preferences: { excludedDays, earliestStart, earlyBefore, windowStart, windowEnd, strictTime, openSeatsOnly, preferGpa, preferFewerDays, preferNearbyClasses, campusAreas, includeFreshmanConnection, busyBlocks, bufferMinutes } });
  }, [excludedDays, earliestStart, earlyBefore, windowStart, windowEnd, strictTime, openSeatsOnly, preferGpa, preferFewerDays, preferNearbyClasses, campusAreas, includeFreshmanConnection, busyBlocks, bufferMinutes]);
  useEffect(() => {
    onPreferencesChange?.({ excludedDays, earliestStart, windowStart, windowEnd, strictTime, busyBlocks, campusAreas, bufferMinutes });
  }, [onPreferencesChange, excludedDays, earliestStart, windowStart, windowEnd, strictTime, busyBlocks, campusAreas, bufferMinutes]);
  // Results belong to the course list and term they were generated for; hide them once either changes.
  const requestKey = useMemo(() => planKey(courses, term), [courses, term]);
  // Preferences only mark results as out of date: the options stay visible with a notice to regenerate.
  const preferences = requestPreferences({ earliestStart, earlyBefore, excludedDays, windowStart, windowEnd, strictTime, openSeatsOnly, preferGpa, preferFewerDays, preferNearbyClasses, campusAreas, includeFreshmanConnection, busyBlocks, bufferMinutes });
  const prefsKey = JSON.stringify(preferences);
  const savedSectionIds = savedOptionSections(savedChoices[choiceKey], courses.map((course) => course.courseId));
  const savedKey = savedSectionIds.join("|");
  const waitlistCourseId = courses.find((course) => course.allowWaitlist)?.courseId;
  // "Only this instructor": the names kept for a course are the ones pressed; none pressed means anyone.
  const sameTeacher = (a: string, b: string) => normalizeProfessorName(a) === normalizeProfessorName(b);
  const toggleTeacher = (course: PlanCourse, name: string) => {
    const kept = course.instructors ?? [];
    const next = kept.some((item) => sameTeacher(item, name)) ? kept.filter((item) => !sameTeacher(item, name)) : [...kept, name];
    onUpdateCourse(course.courseId, { instructors: next.length ? next : undefined });
  };
  const scheduleRequest = { courseIds: courses.map((course) => course.courseId), term, preferences, waitlistCourseId,
    savedSectionIds,
    instructorFilters: Object.fromEntries(courses.filter((course) => course.instructors?.length).map((course) => [course.courseId, course.instructors])),
    sectionFilters: Object.fromEntries(courses.filter((course) => course.pinnedSectionId || course.excludedSectionIds?.length).map((course) => [course.courseId, { pinnedSectionId: course.pinnedSectionId, excludedSectionIds: course.excludedSectionIds }])) };
  const options = useMemo(() => generated.requestKey === requestKey && generated.choiceKey === choiceKey ? generated.options : [], [generated, requestKey, choiceKey]);
  const commitContext = { choiceKey, requestKey, prefsKey, savedIds: savedChoices[choiceKey] ?? [] };
  const commitContextKey = optionCommitKey(commitContext);
  const confirmationDomain = JSON.stringify([choiceKey, requestKey, prefsKey]);
  // Left to the React Compiler to memoize: `chosen` is one of `options` either way, so its identity is stable.
  const selection = optionSelection(options, savedChoices[choiceKey], courses.map((course) => course.courseId), commitContextKey, previewPick);
  const savedMatch = selection.match;
  // Reasons are worked out on the planner's own order (where the first option is the balanced one), then
  // looked up by option, so changing the sort never moves a reason onto a different schedule.
  const highlightFor = useMemo(() => new Map(optionHighlights(options).map((list, index) => [optionKey(options[index]), list])), [options]);
  const sortedOptions = useMemo(() => sortOptions(options, optionSort), [options, optionSort]);
  // The score details belong to the displayed option in this result set.
  const [scoreHelpFor, setScoreHelpFor] = useState<{ requestKey: string; key: string } | null>(null);
  const scoreHelp = scoreHelpFor?.requestKey === requestKey ? scoreHelpFor.key : null;
  const warnings = generated.requestKey === requestKey && generated.choiceKey === choiceKey ? generated.warnings : [];
  // Only for the options on screen, and only while they are for the course now chosen.
  const waitlistOutcome = generated.requestKey === requestKey && generated.choiceKey === choiceKey && generated.waitlist?.courseId === waitlistCourseId ? generated.waitlist?.status : undefined;

  const presetFields: PresetFields = { excludedDays, earliestStart, windowStart, windowEnd, strictTime, preferFewerDays, preferNearbyClasses };
  // A preset writes the same fields the form below writes, so the form always shows what is in effect.
  const applyPreset = (key: PresetKey) => {
    const patch = togglePreset(key, presetFields);
    if (patch.excludedDays !== undefined) setExcludedDays(patch.excludedDays);
    if (patch.earliestStart !== undefined) setEarliestStart(patch.earliestStart);
    if (patch.windowStart !== undefined) setWindowStart(patch.windowStart);
    if (patch.windowEnd !== undefined) setWindowEnd(patch.windowEnd);
    if (patch.strictTime !== undefined) setStrictTime(patch.strictTime);
    if (patch.preferFewerDays !== undefined) setPreferFewerDays(patch.preferFewerDays);
    if (patch.preferNearbyClasses !== undefined) setPreferNearbyClasses(patch.preferNearbyClasses);
  };

  const windowValid = !((windowStart || windowEnd || strictTime) && (!windowStart || !windowEnd || windowStart >= windowEnd));
  // Each run gets a number; a slower, older response is ignored so it cannot replace newer options.
  const generationSeq = useRef(0);
  const generate = async () => {
    if (!courses.length) return;
    if (!windowValid) {
      setError(t.invalidWindow);
      return;
    }
    const seq = ++generationSeq.current;
    setLoading(true);
    setError("");
    setGenerated((current) => ({ ...current, warnings: [] }));
    try {
      const response = await fetch("/api/schedules/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(scheduleRequest),
      });
      const payload = await response.json() as { error?: string; options?: ScheduleOption[]; warnings?: PlanWarning[]; diagnostics?: PlanDiagnosis[]; repairs?: PlanRepair[]; waitlist?: WaitlistOutcome; similar?: SimilarReason; teachers?: Record<string, CourseTeacher[]> };
      if (seq !== generationSeq.current) return;
      if (!response.ok) throw new Error(payload.error || t.loadError);
      // Kept across runs (a course that failed to load this time keeps its list), dropped when the term changes.
      if (payload.teachers) setTeachers((current) => ({ term, byCourse: { ...(current.term === term ? current.byCourse : {}), ...payload.teachers } }));
      setGenerated({ requestKey, choiceKey, savedKey, prefsKey, options: payload.options ?? [], warnings: payload.warnings ?? [], diagnostics: payload.diagnostics ?? [], repairs: payload.repairs ?? [], waitlist: payload.waitlist, similar: payload.similar });
      // How the run ended, for /admin: a full schedule, only options missing a course, or nothing that fits.
      if (payload.options?.length) {
        countUse("schedule");
        countUse(payload.options.some((option) => courses.every((course) => option.selectedSections.some((section) => section.course_id === course.courseId))) ? "complete" : "partial");
      } else countUse("noSolution");
      setShareUrl("");
      setShareCopied(false);
    } catch {
      if (seq !== generationSeq.current) return;
      countUse("loadFailed");
      setError(t.loadError);
      setGenerated({ requestKey, choiceKey, savedKey, prefsKey, options: [], warnings: [] });
    } finally {
      if (seq === generationSeq.current) setLoading(false);
    }
  };

  // Regenerate on its own shortly after the plan or preferences change (this panel stays mounted while hidden,
  // so edits made in course search update the options too). A failed run is recorded, so it does not retry in a loop.
  // Clicking an existing card needs no extra request. A different pick arriving from another tab does,
  // if this result set has not independently checked it yet. A/B requests stay separate even for identical courses.
  const upToDate = generated.requestKey === requestKey && generated.choiceKey === choiceKey && generated.prefsKey === prefsKey
    && (generated.savedKey === savedKey || !savedKey || Boolean(savedMatch.option));
  const generateRef = useRef(generate);
  useEffect(() => { generateRef.current = generate; });
  useEffect(() => {
    if (!courses.length || upToDate || !windowValid) return;
    const timer = window.setTimeout(() => void generateRef.current(), 600);
    return () => window.clearTimeout(timer);
  }, [courses.length, upToDate, windowValid, requestKey, choiceKey, prefsKey, savedKey]);

  // An unavailable saved pick leaves its replacement as a preview. Browsing those cards does not change
  // saved choices or the registration list until the student confirms a current candidate.
  const chosen = selection.option;
  const zh = language === "zh";
  const optionTitle = (option: ScheduleOption) => t.option + " " + (options.indexOf(option) + 1);
  const reference = options.find(o=>optionKey(o)===baseline[choiceKey]) ?? chosen;
  const compareTo = reference ? options.indexOf(reference)+1 : 0;
  const replacementRequired = selection.replacementRequired;
  const ready = upToDate && !loading && windowValid && !error;
  const canUseChosen = Boolean(chosen && ready && !replacementRequired);
  const pickedKey = savedMatch.option ? optionKey(savedMatch.option) : "";
  const commitOption = (option: ScheduleOption, checkedOptions = options) => {
    let latest: ReturnType<typeof parseSavedState> | null = null;
    if (replacementRequired) {
      try {
        latest = parseSavedState(JSON.parse(window.localStorage.getItem(storageKey(STORAGE_KEY)) ?? "null"));
      } catch {
        setConfirmationError({ context: confirmationDomain, message: t.confirmationUnavailable });
        return false;
      }
    }
    const committed = commitCurrentOption(option, checkedOptions, commitContext, latest ? storedOptionContext(latest, term) : null, Boolean(ready), (candidate) => {
      const next = writeOptionChoice(choiceKey, optionSectionIds(candidate), savedChoices);
      setSavedChoices(next); setPreviewPick(null); setConfirmationError(null);
      setShareUrl(""); setShareCopied(false); countUse("pick");
    }, replacementRequired);
    if (!committed && latest) {
      setSavedChoices(latest.chosen ?? {});
      setConfirmationError({ context: confirmationDomain, message: t.confirmationChanged });
    }
    return committed;
  };
  const pickOption = (option: ScheduleOption) => {
    if (!ready) return;
    if(reference && option!==chosen){
      // Keep the inspected pair together when the comparison panel reopens.
      const pinnedBase=optionKey(reference)===baseline[choiceKey];
      // When the pinned baseline itself is picked, keep the other column.
      if (!pinnedBase || reference!==option) setTarget(optionKey(pinnedBase ? option : reference));
    }
    if (replacementRequired) {
      setPreviewPick({ context: commitContextKey, sectionIds: optionSectionIds(option) });
      setConfirmationError(null); setShareUrl(""); setShareCopied(false);
    } else commitOption(option);
  };
  const prefsChanged = options.length > 0 && generated.prefsKey !== prefsKey;
  // Courses in the plan that an option could not place; an option missing any is incomplete.
  const missingFrom = (option: ScheduleOption) => courses.map((course) => course.courseId).filter((courseId) => !option.selectedSections.some((section) => section.course_id === courseId));
  const chosenMissing = chosen ? missingFrom(chosen) : [];
  const riskFor = (option: ScheduleOption) => optionRisks(option, term, prereqNeeds, zh);
  const risks = chosen ? riskFor(chosen) : null;
  const riskList = risks && (risks.notices.length > 0 || chosenMissing.length > 0) ? <div className="risk-strip">
    {!!chosenMissing.length && <strong>{zh?"未排入 ":"Not scheduled "}{chosenMissing.join(", ")}</strong>}
    {risks.notices.map(n => <span key={n}>{n}</span>)}
    {risks.exams > 0 && <a href="#plan-exams">{zh ? "核对考试时间" : "Review exams"} ↓</a>}
  </div> : null;
  const gpaLink = "/gpa?source=" + encodeURIComponent(choiceKey);
  const hasDiagnosis = generated.choiceKey === choiceKey && generated.requestKey === requestKey && !!generated.diagnostics?.length;
  const visibleWarnings = hasDiagnosis ? warnings.filter(w => !["noEligibleSections","someCoursesOmitted","noConflictFree"].includes(w.code)) : warnings;
  const primaryValue = (o: ScheduleOption) => {
    if (optionSort === "best") return formatScore(o.score);
    if (optionSort === "highestRating") return o.professorRating?.toFixed(2) ?? "—";
    if (missingFrom(o).length || o.unknownSectionIds.length) return "—";
    if (optionSort === "fewestDays") return String(o.campusDays.length);
    if (optionSort === "latestStart") return shortClock(o.earliestStart,zh);
    return shortDuration(optionSort === "fewestGaps" ? o.gapMinutes : o.walkMinutes,zh);
  };
  const primaryLabel = { best:t.score, highestRating:zh?"评分":"Rating", fewestDays:zh?"有课天数":"Days", latestStart:zh?"最早上课":"Start", fewestGaps:zh?"每周空档":"Gaps/wk", leastWalking:zh?"每周步行":"Walk/wk" }[optionSort];
  const sameValue = options.length>1 && new Set(options.map(primaryValue)).size === 1 && primaryValue(options[0]) !== "—";
  const jump = (id:string) => requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:"start"}));
  // The last fix applied from "What is blocking this schedule?", with what it changed, so it can be undone.
  const [undo, setUndo] = useState<{ plan: string; removedBlock?: boolean; label: string; restore: () => void } | null>(null);
  const pinned = Object.fromEntries(courses.map((course) => [course.courseId, course.pinnedSectionId]));
  const applyRepair = (repair: PlanRepair) => {
    generationSeq.current++;
    setShareUrl(""); setShareCopied(false);
    const before = { excludedDays, earliestStart, strictTime, bufferMinutes, busyBlocks, openSeatsOnly, campusAreas };
    const index = courses.findIndex((course) => course.courseId === repair.courseId);
    const course = courses[index];
    setUndo({ plan: choiceKey, removedBlock:repair.kind==="removeBlock", label: repairText(repair, busyBlocks, language, pinned), restore: () => {
      generationSeq.current++;
      // Undo only this fix. Do not roll back unrelated edits made since it was applied.
      switch (repair.kind) {
        case "allowDay": setExcludedDays(now=>repair.day && !now.includes(repair.day) ? [...now,repair.day] : now); break;
        case "clearEarliest": setEarliestStart(now=>now||before.earliestStart); break;
        case "relaxWindow": setStrictTime(before.strictTime); break;
        case "clearBuffer": setBufferMinutes(now=>now||before.bufferMinutes); break;
        case "removeBlock": {
          const pos=before.busyBlocks.findIndex(b=>b.id===repair.blockId);
          const block=before.busyBlocks[pos];
          if (block) setBusyBlocks(now=>now.length>=MAX_BUSY_BLOCKS || now.some(b=>b.id===block.id)
            ? now : [...now.slice(0,pos),block,...now.slice(pos)]);
          break;
        }
        case "allowFull": setOpenSeatsOnly(before.openSeatsOnly); break;
        case "clearCampusAreas": setCampusAreas(now=>now.length?now:before.campusAreas); break;
        case "removeCourse": if (course) onRestoreCourse?.(course,index); break;
        case "unpin": if (course) onUpdateCourse(course.courseId,{pinnedSectionId:course.pinnedSectionId}); break;
        case "resetFilters": if (course) onUpdateCourse(course.courseId, { pinnedSectionId: course.pinnedSectionId, excludedSectionIds: course.excludedSectionIds, instructors: course.instructors }); break;
      }
    } });
    switch (repair.kind) {
      case "allowDay": setExcludedDays((current) => current.filter((day) => day !== repair.day)); break;
      case "clearEarliest": setEarliestStart(""); break;
      case "relaxWindow": setStrictTime(false); break;
      case "clearBuffer": setBufferMinutes(0); break;
      case "removeBlock": setBusyBlocks((current) => current.filter((block) => block.id !== repair.blockId)); break;
      case "allowFull": setOpenSeatsOnly(false); break;
      case "clearCampusAreas": setCampusAreas([]); break;
      // "Switch to section 0201": pin the section the preview showed, so the result is what was promised.
      case "unpin": onUpdateCourse(repair.courseId!, { pinnedSectionId: repair.preview?.find((item) => item.courseId === repair.courseId)?.sectionId }); break;
      case "resetFilters": onUpdateCourse(repair.courseId!, { pinnedSectionId: undefined, excludedSectionIds: [], instructors: undefined }); break;
      case "removeCourse": onRemove(repair.courseId!); break;
    }
    jump("schedule-results");
  };
  const applySwap = (option: ScheduleOption, courseId: string) => {
    const replacement = option.selectedSections.find((section) => section.course_id === courseId);
    if (!replacement || !chosen || !canUseChosen || missingFrom(option).length) return;
    const originalIds = chosen.selectedSections.filter((section) => section.course_id !== courseId).map((section) => section.section_id).sort();
    const nextIds = option.selectedSections.filter((section) => section.course_id !== courseId).map((section) => section.section_id).sort();
    if (JSON.stringify(originalIds) !== JSON.stringify(nextIds)) return;
    if (!commitOption(option, [option])) return;
    generationSeq.current++;
    onUpdateCourse(courseId, { pinnedSectionId: replacement.section_id });
    const nextCourses = courses.map((course) => course.courseId === courseId ? { ...course, pinnedSectionId: replacement.section_id } : course);
    setGenerated({ requestKey: planKey(nextCourses, term), choiceKey, savedKey: optionSectionIds(option).join("|"), prefsKey, options: [option], warnings: [], diagnostics: [], repairs: [] });
    setShareUrl(""); setShareCopied(false);
  };
  useEffect(() => {
    if (!onChosenChange) return;
    if (!chosen || !canUseChosen) { onChosenChange(null); return; }
    // Personal commitments are taken time too; only their days and times are passed on, never their names.
    const busyMeetings = busyBlocks.map((block) => ({ personal: true, days: block.days.map((day) => BUSY_DAY_CODES[day] ?? "").join(""), start_time: block.start, end_time: block.end }));
    onChosenChange({ term, bufferMinutes, planKey: requestKey, sectionIds: chosen.selectedSections.map((section) => section.section_id), meetings: [...chosen.selectedSections.flatMap((section) => section.meetings ?? []), ...busyMeetings] });
  }, [chosen, canUseChosen, term, requestKey, onChosenChange, busyBlocks, bufferMinutes]);
  const shareSchedule = async () => {
    if (!chosen || !canUseChosen) return;
    const url = window.location.origin + sharePath(term, chosen.selectedSections.map((section) => section.section_id), language, chosenMissing);
    setShareUrl(url); countUse("share");
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
    } catch {
      setShareCopied(false);
    }
  };
  // The oldest reading among the chosen sections, so the line never claims fresher seats than one of them has.
  const seatRead = formatSeatReadTime(chosen?.selectedSections.map((section) => section.seatCheckedAt).filter((value): value is string => Boolean(value)).sort()[0], language);
  return <section className={"schedule-panel tool-panel" + (courses.length ? " has-plan-dock" : "")}>
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-semibold  text-[#c4122a]">{zh ? "选课计划 " : "Plan "}{choiceKey.endsWith(":B") ? "B" : "A"}</p><h2 className="mt-2 font-serif text-3xl">{t.courses}</h2></div>
      <button onClick={onBack} className="rounded-lg border border-[#d4d4d4] px-3 py-2 text-sm font-medium hover:bg-white">{t.back}</button>
    </div>
    {courses.length > 0 && <nav className="tool-jumps" aria-label={language === "zh" ? "排课快捷入口" : "Schedule shortcuts"}>
      <a href="#schedule-options">{t.preferences}</a>
      <a href="#schedule-results">{language === "zh" ? "查看排课结果" : "View schedules"}</a>
    </nav>}
    {planSwitch && <div className="mt-4">{planSwitch}</div>}
    {otherPlanCourses.length > 0 && <PlanComparison term={term} language={language} activeSlot={choiceKey.endsWith(":B") ? "B" : "A"} currentCourses={courses} otherCourses={otherPlanCourses} preferences={preferences} choices={savedChoices} />}
    {!courses.length ? <p id="schedule-results" data-ready="true" className="mt-6 scroll-mt-6 rounded-xl bg-[#eeeeee] p-5 text-sm text-[#595959]">{t.addCourse}</p> : <>
      {creditMeter && <CreditMeter meter={creditMeter} language={language} />}
      {creditsLabel && <p className={`${creditMeter ? "mt-2" : "mt-6"} text-xs font-medium text-[#595959]`}>{creditsLabel}</p>}
      {creditWarning && <p role="status" className="mt-2 rounded-lg bg-[#fff8d9] px-3 py-2 text-xs leading-5 text-[#665000]">⚠ {creditWarning}</p>}
      {takenEditor && <div className="mt-2">{takenEditor}</div>}
      <div className={`${creditsLabel ? "mt-2" : "mt-6"} grid items-start gap-2 md:grid-cols-2`}>{courses.map((course) => <article key={course.courseId} className="flex items-start justify-between gap-4 rounded-xl border border-[#e2e2e2] bg-white px-4 py-3"><div className="min-w-0"><p className="font-semibold">{course.courseId}</p><p className="mt-0.5 text-xs text-[#595959]">{course.courseTitle}</p><SeasonNote season={courseSeasons[course.courseId]} term={term} language={language} /><FillRiskNote risk={courseRisks[course.courseId]} language={language} />{prereqNeeds[course.courseId]?.length ? <p className="mt-1 text-xs font-medium text-[#665000]">⚠ {t.prereqNeeds.replace("{needs}", prereqNeeds[course.courseId].join("; "))}</p> : null}{(() => {
        const kept = course.instructors ?? [];
        const listed = teachers.term === term ? teachers.byCourse[course.courseId] : undefined;
        // Before the first run has answered, with a section pinned (which already decides the instructor), or
        // with one instructor and no choice made, there is nothing to pick: the kept names are just listed.
        if (!listed || course.pinnedSectionId || (listed.length < 2 && !kept.length)) return kept.length ? <p className="mt-1 text-xs text-[#595959]">{t.onlyInstructors}: {kept.join(", ")}</p> : null;
        // A kept instructor with no section this term still shows, so it can be taken off.
        const people = [...listed, ...kept.filter((name) => !listed.some((person) => sameTeacher(person.name, name))).map((name) => ({ name, sections: 0, full: 0, rating: null }))];
        const chosen = people.filter((person) => kept.some((name) => sameTeacher(name, person.name)));
        const allFull = chosen.length > 0 && chosen.some((person) => person.sections > 0) && chosen.every((person) => person.full >= person.sections);
        const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-left text-xs ${on ? "border-[#1f1f1f] bg-[#1f1f1f] text-white" : "border-[#d4d4d4] bg-white text-[#404040] hover:border-[#8c8c8c]"}`;
        // Folded: popular courses list over forty instructors, which would push the schedules far down the page.
        return <div className="mt-2">
          <details className="teacher-pick">
          <summary id={`teachers-${course.courseId}`}>{t.teacherPick}{language === "zh" ? "：" : ": "}<strong>{chosen.length ? chosen.map((person) => person.name).join(language === "zh" ? "、" : ", ") : t.teacherAny}</strong><span className="teacher-count">{t.teacherChoose(listed.length)}</span></summary>
          <div role="group" aria-labelledby={`teachers-${course.courseId}`} className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={!kept.length} onClick={() => onUpdateCourse(course.courseId, { instructors: undefined })} className={chip(!kept.length)}>{t.teacherAny}</button>
            {people.map((person) => {
              const on = chosen.includes(person);
              const facts = [person.rating !== null ? `★ ${person.rating.toFixed(2)}` : null, person.sections ? t.teacherSections(person.sections) : t.teacherGone, person.sections && person.full >= person.sections ? t.teacherAllFull : person.full ? t.teacherSomeFull.replace("{n}", String(person.full)) : null].filter(Boolean).join(" · ");
              return <button key={person.name} type="button" aria-pressed={on} onClick={() => toggleTeacher(course, person.name)} className={chip(on)}><span className="font-semibold">{person.name}</span><span className={`ml-1.5 ${on ? "text-[#e2e2e2]" : "text-[#595959]"}`}>{facts}</span></button>;
            })}
          </div>
          </details>
          {allFull && <p role="status" className="mt-1.5 text-xs leading-5 text-[#665000]">{t.teacherFullNote.replace("{names}", chosen.map((person) => person.name).join(language === "zh" ? "、" : ", "))}</p>}
        </div>;
      })()}{course.pinnedSectionId && <p className="mt-1 text-xs font-medium text-[#315c43]">{t.pinned}: {course.pinnedSectionId}</p>}{course.excludedSectionIds?.length ? <p className="mt-1 text-xs text-[#c4122a]">{t.excludedSections}: {course.excludedSectionIds.join(", ")}</p> : null}{(course.pinnedSectionId || course.excludedSectionIds?.length) && <button onClick={onBack} className="mt-1 text-xs font-medium text-[#595959] underline underline-offset-2">{t.changeSections}</button>}</div><button onClick={() => onRemove(course.courseId)} className="shrink-0 whitespace-nowrap rounded-lg border border-[#d4d4d4] px-3 py-2 text-xs font-medium text-[#595959] hover:bg-[#f5f5f5]">{t.remove}</button></article>)}</div>
      <details open={waitlistCourseId ? true : undefined} className="mt-3 rounded-xl border border-[#e2e2e2] bg-white px-4 py-3">
        <summary className="text-sm font-semibold">{t.waitlistCourse}</summary>
        <select id="waitlist-course" aria-label={t.waitlistCourse} value={waitlistCourseId ?? ""} onChange={(event) => onWaitlistCourseChange(event.target.value)} aria-describedby={waitlistCourseId ? "waitlist-course-rule" : undefined} className="mt-2 w-full max-w-sm rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm">
          <option value="">{t.waitlistDefault}</option>
          {courses.map((course) => <option key={course.courseId} value={course.courseId}>{course.courseId} · {course.courseTitle}</option>)}
        </select>
        {waitlistCourseId && <p id="waitlist-course-rule" className="mt-2 text-xs leading-5 text-[#595959]">{t.waitlistRule.replace("{course}", waitlistCourseId)}</p>}
        {/* What the choice did to the options below, said here because often the options look the same. */}
        <p role="status" className={`text-xs leading-5 ${waitlistOutcome ? "mt-1.5" : ""} ${waitlistOutcome === "shown" ? "font-medium text-[#665000]" : "text-[#595959]"}`}>{waitlistCourseId && waitlistOutcome ? t.waitlistOutcome[waitlistOutcome].replace("{course}", waitlistCourseId) : ""}</p>
      </details>
      <div id="schedule-options" className="mt-3 rounded-xl border border-[#e2e2e2] bg-white p-4 sm:p-5">
        {/* The full form is long enough to push the schedules far down, so it folds; the quick settings stay out. */}
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => togglePrefs(!prefsOpen)} aria-expanded={prefsOpen} aria-controls="schedule-preferences-form" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-left"><span className="whitespace-nowrap font-semibold">{t.preferences}</span>{prefsSet ? <span className="whitespace-nowrap text-xs text-[#595959]">· {t.prefsSet.replace("{n}", String(prefsSet))}</span> : null}<span className="whitespace-nowrap rounded-md border border-[#d4d4d4] px-2 py-0.5 text-xs font-medium text-[#595959]">{prefsOpen ? t.prefsHide : t.prefsShow} <span aria-hidden="true">{prefsOpen ? "▲" : "▼"}</span></span></button>
          {formPrefsSet && <button type="button" onClick={clearPrefs} title={t.resetHint} className="shrink-0 rounded-lg border border-[#d4d4d4] px-3 py-1.5 text-xs font-semibold text-[#595959] hover:bg-[#f5f5f5]">{t.resetPrefs}</button>}
        </div>
        {clearedPrefs && !formPrefsSet && <p role="status" className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-[#eeeeee] px-3 py-2 text-xs text-[#315c43]">{t.resetDone}<button type="button" onClick={() => { setFormPrefs(clearedPrefs); setClearedPrefs(null); }} className="font-semibold underline underline-offset-2">{t.undo}</button></p>}
        <div className="mt-4">
          <p className="mb-2 text-xs font-medium text-[#595959]">{t.presetsTitle}</p>
          <div className="flex flex-wrap gap-2">{PRESET_KEYS.map((key) => { const on = presetActive(key, presetFields); return <button key={key} type="button" aria-pressed={on} onClick={() => applyPreset(key)} title={t.presetHint[key]} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-[#8c8c8c] bg-[#eeeeee] text-[#404040]" : "border-[#d4d4d4] bg-white text-[#595959] hover:bg-[#f5f5f5]"}`}>{on ? "✓ " : ""}{t.preset[key]}</button>; })}</div>
          {prefsOpen && <p className="mt-2 text-xs leading-5 text-[#595959]">{t.presetsNote}</p>}
        </div>
        <div id="schedule-preferences-form" hidden={!prefsOpen}>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1.5 text-xs font-medium text-[#595959]">{t.earliest}<input type="time" value={earliestStart} onChange={(event) => setEarliestStart(event.target.value)} className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm text-[#1f1f1f]" /></label>
          <label className="grid gap-1.5 text-xs font-medium text-[#595959]">{t.window} · {t.start}<input type="time" value={windowStart} onChange={(event) => setWindowStart(event.target.value)} className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm text-[#1f1f1f]" /></label>
          <label className="grid gap-1.5 text-xs font-medium text-[#595959]">{t.window} · {t.end}<input type="time" value={windowEnd} onChange={(event) => setWindowEnd(event.target.value)} className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-2 text-sm text-[#1f1f1f]" /></label>
          <label className="flex items-end gap-2 pb-2 text-xs text-[#595959]"><input type="checkbox" checked={strictTime} disabled={!windowStart || !windowEnd} onChange={(event) => setStrictTime(event.target.checked)} />{t.strict}</label>
        </div>
        {/* A time no class meets at (a slip of the time picker, like 02:06) quietly filters everything, so it is pointed out. */}
        {([[t.earliest, earliestStart, setEarliestStart], [`${t.window} · ${t.start}`, windowStart, setWindowStart], [`${t.window} · ${t.end}`, windowEnd, setWindowEnd]] as const)
          .filter(([, value]) => value && (value < "06:00" || value > "23:00"))
          .map(([field, value, clear]) => <p key={field} role="status" className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-[#fff8d9] px-3 py-2 text-xs text-[#665000]">⚠ {fill(t.oddTime, { field, time: displayClock(minutes(value) ?? 0, language) })}<button type="button" onClick={() => clear("")} className="font-semibold underline underline-offset-2">{t.clearTime}</button></p>)}
        <div className="mt-4">
          <label className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#595959]">{t.earlyLabel}
            <select value={earlyBefore} onChange={(event) => setEarlyBefore(event.target.value)} className="rounded-lg border border-[#d4d4d4] bg-white px-3 py-1.5 text-sm text-[#1f1f1f]">
              <option value="off">{t.earlyOff}</option>
              <option value="08:00">8:00am</option>
              <option value="08:30">8:30am</option>
              <option value="">9:00am {t.earlyDefault}</option>
              <option value="09:30">9:30am</option>
              <option value="10:00">10:00am</option>
              <option value="11:00">11:00am</option>
            </select>
          </label>
          <p className="mt-1 text-xs leading-5 text-[#595959]">{t.earlyHint}</p>
        </div>
        <div className="mt-4"><p className="mb-2 text-xs font-medium text-[#595959]">{t.excluded}</p><div className="flex flex-wrap gap-2">{DAYS.map((day, index) => <label key={day} className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#e2e2e2] bg-[#fafafa] px-3 py-2 text-xs"><input type="checkbox" checked={excludedDays.includes(day)} onChange={(event) => setExcludedDays((current) => event.target.checked ? [...current, day] : current.filter((item) => item !== day))} />{t.weekdays[index]}</label>)}</div></div>
        {!waitlistCourseId && <label className="mt-4 inline-flex items-center gap-2 text-xs text-[#595959]"><input type="checkbox" checked={openSeatsOnly} onChange={(event) => setOpenSeatsOnly(event.target.checked)} />{t.openOnly}</label>}
        <label className="mt-2 flex items-start gap-2 text-xs text-[#595959]"><input type="checkbox" className="mt-0.5" checked={preferGpa} onChange={(event) => setPreferGpa(event.target.checked)} />{t.preferGpa}</label>
        <label className="mt-2 flex items-start gap-2 text-xs text-[#595959]"><input type="checkbox" className="mt-0.5" checked={preferFewerDays} onChange={(event) => setPreferFewerDays(event.target.checked)} />{t.preferFewerDays}</label>
        <label className="mt-2 flex items-start gap-2 text-xs text-[#595959]"><input type="checkbox" className="mt-0.5" checked={preferNearbyClasses} onChange={(event) => setPreferNearbyClasses(event.target.checked)} />{t.preferNearby}</label>
        <fieldset className="mt-4">
          <legend className="mb-2 text-xs font-medium text-[#595959]">{t.areasTitle}</legend>
          <div className="flex flex-wrap gap-2">{CAMPUS_AREA_KEYS.map((area) => <label key={area} className="inline-flex cursor-pointer items-start gap-2 rounded-lg border border-[#e2e2e2] bg-[#fafafa] px-3 py-2 text-xs">
            <input type="checkbox" className="mt-0.5" checked={campusAreas.includes(area)} onChange={(event) => setCampusAreas((current) => event.target.checked ? [...current, area] : current.filter((item) => item !== area))} />
            <span>{t.area[area]}<span className="block text-xs text-[#595959]">{t.areaExample[area]}</span></span>
          </label>)}</div>
          <p className="mt-2 text-xs leading-5 text-[#595959]">{t.areasNote}</p>
        </fieldset>
        <label className="mt-2 flex items-center gap-2 text-xs text-[#595959]"><input type="checkbox" checked={includeFreshmanConnection} onChange={(event) => setIncludeFreshmanConnection(event.target.checked)} />{t.includeFc}</label>
        <p className="mt-3 text-xs leading-5 text-[#595959]">{t.windowHint}</p>
        {courses.some((course) => course.pinnedSectionId) && <p className="mt-1 text-xs leading-5 text-[#595959]">{t.pinnedNote}</p>}
        <PersonalSchedule blocks={busyBlocks} buffer={bufferMinutes} onBlocks={setBusyBlocks} onBuffer={setBufferMinutes} language={language} />
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-3"><p className="text-xs text-[#595959]">{t.autoNote}</p><button onClick={event => {
        const trigger = event.currentTarget;
        void generate().then(() => requestAnimationFrame(() => {
          const results = document.getElementById("schedule-results");
          // Avoid moving someone who has already left the generator while a request was pending.
          if (trigger && trigger.getBoundingClientRect().bottom > 0 && trigger.getBoundingClientRect().top < window.innerHeight) {
            results?.scrollIntoView({ block: "start" });
          }
        }));
      }} disabled={loading} className="rounded-lg bg-[#e21833] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#b5122b] disabled:opacity-60">{loading ? t.generating : t.generate}</button></div>
    </>}
    {undo?.plan===choiceKey && <div role="status" className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[#d4d4d4] bg-[#eeeeee] px-4 py-3 text-sm text-[#404040]">
      <span className="min-w-0 flex-1">{language === "zh" ? `已应用 · ${undo.label}` : `Applied: ${undo.label}`}</span>
      <button type="button" disabled={undo.removedBlock && busyBlocks.length>=MAX_BUSY_BLOCKS} onClick={() => { undo.restore(); setUndo(null); }} className="min-h-11 disabled:opacity-50 rounded-lg border border-[#8c8c8c] bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#f5f5f5]">{undo.removedBlock && busyBlocks.length>=MAX_BUSY_BLOCKS ? (zh?"日程已满":"Schedule full") : (zh?"撤销":"Undo")}</button>
      <button type="button" onClick={() => setUndo(null)} aria-label={language === "zh" ? "关闭" : "Dismiss"} className="min-h-11 min-w-11 rounded-lg px-2 py-1 text-xs text-[#595959] hover:bg-white">✕</button>
    </div>}
    <div id={courses.length ? "schedule-results" : undefined} className={undo ? "scroll-mt-28" : "scroll-mt-6"} data-ready={(upToDate || !windowValid) && !loading ? "true" : "false"} data-loading={loading ? "true" : "false"} aria-busy={loading}>
    {loading && <p role="status" className="mt-5 text-sm text-[#595959]">{t.generating}</p>}
    {error && <p role="alert" className="mt-4 rounded-xl border border-[#f0bcc4] bg-[#fdeef0] px-4 py-3 text-sm text-[#a50f22]">{error}</p>}
    {!windowValid && !error && <p role="alert" className="mt-4 rounded-xl border border-[#f0bcc4] bg-[#fdeef0] px-4 py-3 text-sm text-[#a50f22]">{t.invalidWindow}</p>}
    {visibleWarnings.length > 0 && <ul className="mt-5 space-y-2 rounded-xl border border-[#ecd67a] bg-[#fff8d9] p-4 text-sm text-[#665000]">{visibleWarnings.map((warning, index) => <li key={index}>{warningText(warning, language)}</li>)}</ul>}
    {commitContext.savedIds.length > 0 && !canUseChosen && <div id="review-pick" role="status" className="mt-4 rounded-xl border border-[#ecd67a] bg-[#fff8d9] px-4 py-3 text-sm text-[#665000]">
      <p>{ready ? t.pickedGone.replace("{ids}", [...commitContext.savedIds].sort().join(", ")) : error || !windowValid ? t.uncheckedPick : t.checkingPick}</p>
      {replacementRequired && chosen && ready && <>
        <p className="mt-2 text-sm font-semibold">{optionTitle(chosen)} · {chosen.selectedSections.length}/{courses.length} {zh?"门已排":"placed"}
          {chosenMissing.length>0 && <span className="block text-[#a50f22]">{zh?"未排入 ":"Missing "}{chosenMissing.join(", ")}</span>}
        </p>
        <p className="mt-2 text-xs leading-5">{t.confirmHint}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={()=>jump("chosen-week")} className="min-h-11 rounded-lg border bg-white px-3 text-sm">{zh?"查看预览":"Inspect"}</button>
          <button type="button" onClick={()=>{if(commitOption(chosen)) jump("chosen-week");else jump("review-pick");}} className="min-h-11 rounded-lg bg-[#bd1228] px-3 text-sm font-semibold text-white">
            {chosenMissing.length?(zh?"选用部分课表 ":"Use partial #"):(zh?"选用课表 ":"Use #")}{options.indexOf(chosen)+1}
          </button>
        </div>
      </>}
    </div>}
    {confirmationError?.context === confirmationDomain && <p role="alert" className="mt-3 rounded-xl border border-[#f0bcc4] bg-[#fdeef0] px-4 py-3 text-xs leading-5 text-[#a50f22]">{confirmationError.message}{confirmationError.message === t.confirmationChanged && <> <button type="button" onClick={() => window.location.reload()} className="font-semibold underline underline-offset-2">{t.reloadPlan}</button></>}</p>}
    {generated.requestKey === requestKey && generated.choiceKey === choiceKey && <ScheduleRecovery key={requestKey + generated.prefsKey} diagnostics={generated.diagnostics ?? []} repairs={generated.repairs ?? []} blocks={busyBlocks} pinned={pinned} language={language} disabled={loading || !upToDate} onRepair={applyRepair} onBack={onBack} />}
    {courses.length > 0 && options.length === 0 && !hasDiagnosis && !loading && !error && warnings.length > 0 && <p className="mt-4 text-sm text-[#595959]">{t.noOptions}</p>}
    {options.length > 0 && <div className="mt-8">
      <div id="plan-picker" className="results-header" tabIndex={-1}>
        <h3>{t.options}</h3>
        {options.length > 1 && <>
          <div className="results-mode" role="group" aria-label={zh ? "课表视图" : "Schedule view"}>
            <button type="button" aria-pressed={!comparing} onClick={() => setComparing(false)}>
              <ToolIcon name="calendar" />{zh ? "周课表" : "Timetable"}
            </button>
            <button type="button" aria-pressed={comparing} onClick={() => setComparing(true)}>
              <ToolIcon name="chart" />{zh ? "对比课表" : "Compare"}
            </button>
          </div>
          <label>{t.sortLabel}<select value={optionSort} onChange={event => setOptionSort(event.target.value as OptionSort)}>
            {OPTION_SORTS.map(value => <option key={value} value={value}>{t.optionSort[value]}</option>)}
          </select></label>
        </>}
      </div>
      <details className="ranking-note">
        <summary>{zh ? "排序与评分说明" : "How ranking works"}</summary>
        <p>{t.ranking} {optionSort !== "best" && t.sortedNote}</p>
      </details>
      {prefsChanged && windowValid && <p role="status" className="mt-3 rounded-xl border border-[#e2e2e2] bg-[#f5f5f5] px-4 py-3 text-sm text-[#315c43]">{t.updating}</p>}
      {prefsChanged && !windowValid && <p role="status" className="mt-3 rounded-xl border border-[#ecd67a] bg-[#fff8d9] px-4 py-3 text-sm text-[#665000]">{t.staleOptions}</p>}
      {sameValue && <p className="schedule-tie">{zh ? "各课表的"+primaryLabel+"相同" : "Same "+primaryLabel.toLowerCase()+" across options"} · {primaryValue(options[0])}</p>}
      {comparing && options.length > 1 && chosen ?
        <OptionComparison target={compareWith[choiceKey]??""} setTarget={setTarget} changesOnly={changesOnly} setChangesOnly={setChangesOnly}
          busy={busyBlocks} term={term} prereqs={prereqNeeds} sort={optionSort} relativeTo={baseline[choiceKey] ?? ""} setRelativeTo={key => setBaseline(old => ({...old, [choiceKey]: key}))} options={sortedOptions} original={options} chosen={chosen} courseIds={scheduleRequest.courseIds}
          language={language} preview={replacementRequired} ready={ready} onPick={option => {
            if (option !== chosen) pickOption(option);
            setComparing(false);
            document.querySelector<HTMLElement>(".results-header")?.focus({ preventScroll: true });
            jump("chosen-week");
          }} /> :
        <div className="result-picker" role="group" aria-label={t.options}>
          {sortedOptions.map(option => {
            const key = optionKey(option);
            const active = option === chosen;
            const reasons = highlightFor.get(key) ?? [];
            const change = reference && reference !== option ? oneCourseChanges([reference,option])[1] : null;
            const diffCount = reference && reference!==option ? sectionChanges([reference,option],scheduleRequest.courseIds).filter(r=>r.changed).length : 0;
            const changedSection = change && option.selectedSections.find(section => section.course_id === change.courseId)?.section_id.split("-").at(-1);
            const flags = riskFor(option);
            const missing = missingFrom(option);
            const incomplete = missing.length > 0 || option.unknownSectionIds.length > 0;
            return <button key={key} type="button" disabled={!ready} aria-pressed={active}
              aria-label={optionTitle(option)} aria-describedby={`option-data-${options.indexOf(option)} option-score-${options.indexOf(option)} option-change-${options.indexOf(option)} option-summary-${options.indexOf(option)}`} onClick={() => pickOption(option)}>
              {!!option.fullSectionIds.length && <span className="waitlist-label">{zh?"已满 · 需候补":"Full · Waitlist"}</span>}
              <span className="result-name">
                <strong>{optionTitle(option)}</strong>
                {active && <svg aria-hidden="true" viewBox="0 0 16 16" width="18" height="18" fill="none"><circle cx="8" cy="8" r="8" fill="#1f1f1f" /><path d="M4 8l2.6 2.6L12 5" stroke="white" strokeWidth="1.7"/></svg>}
                <span className="result-score" id={`option-score-${options.indexOf(option)}`}>{primaryLabel} <b>{primaryValue(option)}</b></span>
              </span>
              <span id={`option-data-${options.indexOf(option)}`} className="mobile-option-data">
                {optionSort === "latestStart"
                  ? <span>{zh ? "步行" : "Walk"} <b>{incomplete ? "—" : shortDuration(option.walkMinutes,zh)}</b></span>
                  : <span>{zh ? "最早" : "Start"} <b>{incomplete ? "—" : shortClock(option.earliestStart,zh)}</b></span>}
                <span>{zh ? "最晚" : "End"} <b>{incomplete ? "—" : shortClock(option.latestEnd,zh)}</b></span>
                {optionSort === "fewestGaps"
                  ? <span>{zh ? "步行" : "Walk"} <b>{incomplete ? "—" : shortDuration(option.walkMinutes,zh)}</b></span>
                  : <span>{zh ? "空档" : "Gaps"} <b>{incomplete ? "—" : shortDuration(option.gapMinutes,zh)}</b></span>}
                {optionSort === "fewestDays"
                  ? <span>{zh ? "步行" : "Walk"} <b>{incomplete ? "—" : shortDuration(option.walkMinutes,zh)}</b></span>
                  : <span>{zh ? "有课" : "Days"} <b>{incomplete ? "—" : option.campusDays.length + (zh ? " 天" : "")}</b></span>}
              </span>
              <span className="result-metrics">
                <span>{zh ? "最早–最晚" : "Earliest–latest"}<b>{incomplete || !option.earliestStart || !option.latestEnd ? "—" : `${rangeTime(option.earliestStart, language)}–${rangeTime(option.latestEnd, language)}`}</b></span>
                <span>{zh ? "每周空档" : "Gaps/wk"}<b>{incomplete ? "—" : duration(option.gapMinutes, zh)}</b></span>
                <span>{zh ? "每周步行" : "Walk/wk"}<b>{incomplete ? "—" : duration(option.walkMinutes, zh)}</b></span>
              </span>
              <span className="result-change" id={`option-change-${options.indexOf(option)}`}>
                {reference===option ? (zh ? "对比基准" : "Baseline") : reference && diffCount>0 ? <>
                  <span className="change-short">{zh?"比":"vs "}{compareTo} · {change ? <><b>{change.courseId}</b><span className="changed-section"> #{changedSection}</span></> : <b>{diffCount+(zh?" 门不同":" changes")}</b>}</span>
                  <span className="change-full">{change
                    ? <>{zh ? `与${optionTitle(reference)} 相比，只换了 ` : `Same as ${optionTitle(reference)} except `}<b>{change.courseId}</b>{zh ? `（班次 ${changedSection}）` : ` (section ${changedSection})`}</>
                    : <>{zh ? `与${optionTitle(reference)} 相比，有 ` : `Compared with ${optionTitle(reference)}: `}<b>{zh ? `${diffCount} 门不同` : `${diffCount} courses differ`}</b></>}</span>
                </> : null}
              </span>
              <span className="result-tags" id={`option-summary-${options.indexOf(option)}`}>
                {flags.exams > 0 && <span className="seat-warning">{zh ? "期末风险" : "Exam risk"} {flags.exams}</span>}
                {flags.checks > 0 && <span className="seat-warning">{zh ? "先修" : "Prereqs"} {flags.checks}</span>}
                {!incomplete && reasons.map(reason => <span key={reason}>{t.highlight[reason]}</span>)}
                {missing.length > 0 && <span className="seat-warning">{t.incompleteTag} {missing.join(", ")}</span>}
                {option.unknownSectionIds.length > 0 && <span className="seat-warning">{zh ? "时间待定" : "Time TBA"}</span>}
                {option.fullSectionIds.length > 0 && <span className="seat-warning">{option.fullSectionIds.join(", ")}</span>}
              </span>
            </button>;
          })}
        </div>}
      {generated.similar && <SimilarOptions selected={chosen.selectedSections} single={options.length === 1} reason={generated.similar} blocks={busyBlocks} pinned={pinned} language={language} disabled={!ready} onRepair={applyRepair} />}
      {chosen && <div id="chosen-week" className="mt-6">
        {waitlistCourseId && chosen.fullSectionIds?.length > 0 && <p className="mb-4 rounded-lg bg-[#fff8d9] px-3 py-2 text-sm text-[#665000]">
          {t.waitlistCandidate} {chosen.fullSectionIds.join(", ")} · <a className="font-semibold underline underline-offset-2" href="https://app.testudo.umd.edu/main/dropAdd" target="_blank" rel="noreferrer">{t.checkTestudo}</a>
        </p>}
        {replacementRequired && <p className="mb-3 rounded-lg bg-[#fff8d9] px-3 py-2 text-sm font-semibold text-[#665000]">{t.previewTitle} · {optionTitle(chosen)} <button type="button" className="min-h-11 font-semibold underline" onClick={()=>jump("review-pick")}>{zh?"核对并选用":"Review selection"} ↑</button></p>}
        {chosenMissing.length > 0 && <div role="alert" className="mb-4 rounded-xl border border-[#f0bcc4] bg-[#fdeef0] px-4 py-3 text-sm text-[#a50f22]"><p className="font-semibold">{t.incompleteTitle}</p><p className="mt-1 text-xs leading-5">{t.incompleteBody} <strong>{chosenMissing.join(", ")}</strong></p></div>}
        <div className="week-title">
          <h4>{optionTitle(chosen)} · {t.calendar}</h4>
          {optionKey(chosen) === pickedKey && <span className="picked-label">{t.pickedTag}</span>}
          {replacementRequired && <span className="seat-warning">{t.previewTag}</span>}
          <button type="button" aria-expanded={scoreHelp === optionKey(chosen)}
            onClick={() => setScoreHelpFor(scoreHelp === optionKey(chosen) ? null : { requestKey, key: optionKey(chosen) })}>
            {t.scoreHow}
          </button>
          {canUseChosen && <a href="#schedule-save">{zh ? "保存课表 " : "Save #"}{options.indexOf(chosen)+1}</a>}
        </div>
        {scoreHelp === optionKey(chosen) && <ScoreBreakdown option={chosen} language={language} />}
        <div className="week-summary">
          {chosen.totalCredits > 0 && <span>{chosen.totalCredits} {chosen.totalCredits === 1 ? t.credit : t.credits}</span>}
          <span>{t.rating} {chosen.professorRating === null ? "—" : chosen.professorRating.toFixed(2) + " / 5"}</span>
          {chosen.averageGpa != null && <span>{t.avgGpa} {chosen.averageGpa.toFixed(2)}</span>}
          {chosen.timeFitPercent != null && !chosen.unknownSectionIds.length && !chosenMissing.length && <span>{t.fit} {Number(chosen.timeFitPercent.toFixed(2))}%</span>}
          {chosen.unknownSectionIds.length === 0 && !chosenMissing.length && <>
            <span>{t.days} {chosen.campusDays.length}</span>
            {chosen.earliestStart && chosen.latestEnd && <span>{rangeTime(chosen.earliestStart, language)} – {rangeTime(chosen.latestEnd, language)}</span>}
          </>}
          {chosen.tightWalkCount > 0 && <span className="seat-warning">{t.tightWalks} {chosen.tightWalkCount} {t.times}</span>}
        </div>
        {riskList}
        <p className="calendar-hint">{zh ? "点击课程可换班。个人日程不会出现在分享链接或日历导出中。" : "Select a class to see alternatives. Shared links and calendar exports exclude personal commitments."}</p>
        <WeeklyCalendar courseOrder={scheduleRequest.courseIds} sections={chosen.selectedSections} language={language} busyBlocks={busyBlocks} onSelectSection={(section) => { const control = document.getElementById(`section-swap-${section.section_id}`); control?.scrollIntoView({ block: "center", behavior: "smooth" }); control?.click(); }} />
        <button type="button" onClick={() => openFeedback({ kind: "problem", context: reportDetails({ term: termName, sectionIds: chosen.selectedSections.map((section) => section.section_id) }) })} className="mt-2 inline-block text-xs font-medium text-[#c4122a] hover:underline">{t.reportSchedule}</button>
        {/* Saving and sharing come after the timetable, once the student has looked the schedule over: one row of
            buttons, with what each does folded away under it. Notes that follow a click (the share link, My week
            saved) take their own line after the buttons. */}
        {canUseChosen && (() => {
          const button = "rounded-lg border border-[#8c8c8c] px-3 py-2 text-xs font-semibold text-[#404040] hover:bg-[#eeeeee]";
          const colon = language === "zh" ? "：" : ": ";
          return <div id="schedule-save" className="mb-3 mt-5 rounded-xl border border-[#e2e2e2] bg-white p-3 sm:p-4">
            <h4 className="font-semibold">{t.saveTitle}</h4>
            <ScheduleDestinations undo={weekUndo?.week.term===term ? weekUndo:null} setUndo={setWeekUndo} plannedCredits={creditsLabel} key={choiceKey+optionKey(chosen)+chosenMissing.join()} option={chosen} others={options.filter(o=>o!==chosen)}
              slot={choiceKey.endsWith(":B")?"B":"A"} title={optionTitle(chosen)} risks={risks?.notices ?? []} zh={zh} missing={chosenMissing} term={term} termName={termName}
              filters={Object.fromEntries(courses.map(c=>[c.courseId,{pinnedSectionId:c.pinnedSectionId,excludedSectionIds:c.excludedSectionIds}]))} />
            {chosenMissing.length===0 && <a className="plan-gpa-link" href={gpaLink}>{zh ? "用这份课表算 GPA" : "Estimate GPA for this schedule"} <span>↗</span></a>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <CalendarExport compact key={chosen.selectedSections.map((section) => section.section_id).join("|")} sections={chosen.selectedSections} term={term} termName={termName} language={language} incomplete={chosenMissing.length > 0} />
              <PrintSchedule compact option={chosen} busyBlocks={busyBlocks} request={{ ...scheduleRequest, selectedSectionIds: chosen.selectedSections.map((item) => item.section_id) }} termName={termName} language={language} canLoadBackups={!loading && upToDate && chosenMissing.length === 0} />
              <button type="button" onClick={() => void shareSchedule()} className={button}>{shareCopied ? "✓ " + t.shareCopied : t.shareSchedule}</button>
              <ShareImage sections={chosen.selectedSections} busyBlocks={busyBlocks} term={term} language={language} path={sharePath(term, chosen.selectedSections.map((section) => section.section_id), language, chosenMissing)} buttonClass={button} />
              {shareUrl && <div className="order-last basis-full"><label htmlFor="share-schedule-url" className="text-xs font-medium text-[#595959]">{shareCopied ? t.shareReady : t.shareCopyFailed}</label><input id="share-schedule-url" readOnly value={shareUrl} onFocus={(event) => event.target.select()} className="mt-1 w-full rounded-lg border border-[#d4d4d4] bg-[#fafafa] px-3 py-2 text-xs text-[#404040]" /><p className="mt-1 text-xs leading-5 text-[#595959]">{t.shareCompare}</p></div>}
            </div>
            <details className="mt-3 text-xs leading-5 text-[#595959]">
              <summary className="min-h-6 cursor-pointer font-medium text-[#595959]">{t.saveHelp}</summary>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                <li><span className="font-semibold text-[#595959]">{t.exportCalendar}</span>{colon}{TERM_CALENDARS[term] ? `${t.exportHelp} ${t.exportNote}` : t.exportUnavailable}</li>
                <li><span className="font-semibold text-[#595959]">{language === "zh" ? "打印 / 存为 PDF" : "Print / save as PDF"}</span>{colon}{printHint(language)}</li>
                <li><span className="font-semibold text-[#595959]">{t.shareSchedule}</span>{colon}{t.shareHint}</li>
                <li><span className="font-semibold text-[#595959]">{language === "zh" ? "生成分享图片" : "Share as image"}</span>{colon}{language === "zh" ? "把这周的课表画成一张图（普通 4:5 或 Instagram Story 竖版），带 TerpPlan 标识和分享链接的二维码。个人日程默认不显示。" : "Draws this week as a picture (a 4:5 post or an Instagram Story) with the TerpPlan mark and a QR code of the share link. Personal commitments are left out unless you turn them on."}</li>
                <li><span className="font-semibold text-[#595959]">{t.useWeek}</span>{colon}{t.weekHint}</li>
                <li><span className="font-semibold text-[#595959]">{t.registerView.replace(" ↗", "")}</span>{colon}{t.registerHint}</li>
              </ul>
            </details>
          </div>;
        })()}
        {chosen.campusAreas?.length > 0 && <p className="calendar-areas">{t.areasLabel} · {chosen.campusAreas.map(area => t.area[area]).join(zh ? "、" : ", ")}</p>}
        <div className="mt-4 grid items-start gap-x-3 md:grid-cols-2">
        <WorkloadCard courses={chosen.selectedSections.map((section) => ({ courseId: section.course_id, credits: section.credits }))} language={language} />
        <div id="plan-exams"><FinalExamsCard term={term} courses={examCoursesFromSections(chosen.selectedSections)} language={language} /></div>
        </div>
        <details className="mb-3 rounded-xl border border-[#e2e2e2] bg-white px-4 py-3">
          <summary className="text-sm font-semibold">{zh ? "每天上多少课" : "Class hours by day"}</summary>
          <div className="mt-3"><WeekLoadChart sections={chosen.selectedSections} busyBlocks={busyBlocks} language={language} /></div>
        </details>
        <div className="mt-4 space-y-2">{chosen.selectedSections.map((section) => <article key={section.section_id} className="rounded-xl border border-[#e2e2e2] bg-white p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{section.course_id} · {section.course_title}</p><p className="mt-1 text-sm text-[#595959]">{section.section_id}</p>{/* One line per meeting (lecture, lab, discussion), so the times do not run together. */}<ul className="mt-1 space-y-0.5 text-sm text-[#595959]">{((section.meetings ?? []).length ? (section.meetings ?? []).map((meeting) => {
          const start = minutes(meeting.start_time), end = minutes(meeting.end_time);
          const kind = meetingType(meeting.classtype);
          const type = kind ? t[kind] : null;
          const days = dayNames(meeting.days).map((day) => t.weekdays[DAYS.indexOf(day as (typeof DAYS)[number])] ?? day);
          if (isAsyncOnline(meeting)) return (type ? type + " · " : "") + t.onlineNoTime;
          return start === null || end === null || !days.length ? (language === "zh" ? "时间待定" : "Time TBA") : (type ? type + " · " : "") + days.join(" ") + " " + displayClock(start, language) + "–" + displayClock(end, language) + " · " + roomLabel(meeting.building, meeting.room, language);
        }) : [language === "zh" ? "时间待定" : "Time TBA"]).map((line, index) => <li key={index}>{line}</li>)}</ul>
        {/* Each instructor in the chosen schedule opens the same details card as in course search. An
            instructor PlanetTerp has no page for keeps a plain name, since a card would have nothing in it. */}
        {section.instructorRatings.length === 0 && section.instructors?.length ? <p className="mt-2 text-xs text-[#595959]">{t.instructorTba}</p> : null}
        {section.instructorRatings.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#595959]">{section.instructorRatings.map((item) => {
          const label = item.name + (item.averageRating === null ? "" : " · " + item.averageRating.toFixed(2) + " / 5");
          return item.status === "unmatched" || item.status === "tba"
            ? <span key={item.name}>{label}</span>
            : <ProfessorDetailCard key={item.name} name={item.name} courseId={section.course_id} language={language}><span>{label}</span></ProfessorDetailCard>;
        })}</div>}
        </div><div className="text-right"><span className={`inline-block rounded-full px-2.5 py-1 text-xs ${seatCount(section.open_seats) === 0 ? "bg-[#fdeef0] font-semibold text-[#c4122a]" : "bg-[#eeeeee] text-[#595959]"}`}>{seatText(section.open_seats, t)}</span>{seatCount(section.open_seats) === 0 && <p className="mt-1 text-xs text-[#c4122a]">{[seatCount(section.waitlist) ? t.waitlisted.replace("{n}", String(seatCount(section.waitlist))) : seatCount(section.waitlist) === 0 ? t.noWaitlist : "", seatCount(section.holdfile) ? t.holdfiled.replace("{n}", String(seatCount(section.holdfile))) : ""].filter(Boolean).join(" · ")}</p>}</div></div>
        <SectionSwap key={`${requestKey}:${prefsKey}:${chosen.selectedSections.map((item) => item.section_id).join("|")}`} section={section} language={language} request={{ ...scheduleRequest, selectedSectionIds: chosen.selectedSections.map((item) => item.section_id) }} disabled={!canUseChosen || chosenMissing.length > 0} forceOpen={false} onApply={(option) => applySwap(option, section.course_id)} />
        </article>)}</div>
        <p className="mt-3 text-xs leading-5 text-[#595959]">{seatRead && `${t.seatReadAt}: ${seatRead}. `}{t.seatReadHint}</p>
        {canUseChosen && <RegistrationChecklist option={chosen} others={options.filter((option) => option !== chosen)} missingCourseIds={chosenMissing} language={language} termName={termName} term={term} />}
      </div>}
    </div>}
    </div>
    {!!courses.length && <nav className="plan-dock" aria-label={zh ? "排课快捷操作" : "Schedule shortcuts"}>
      <button type="button" onClick={()=>jump("schedule-options")}>{zh?"偏好":"Preferences"}</button>
      <button type="button" onClick={()=>{if (options.length>1) setComparing(!comparing); jump(options.length>1?"plan-picker":"schedule-results");}}>
        {options.length>1 ? (comparing ? (zh?"看课表":"Timetable") : (zh?"对比课表":"Compare")) : (zh?"看结果":"Results")}
      </button>
      {canUseChosen && chosen ? <button type="button" onClick={()=>jump("schedule-save")}>{zh?"保存课表 ":"Save #"}{options.indexOf(chosen)+1}</button> :
        replacementRequired && ready && chosen ? <button type="button" onClick={()=>jump("review-pick")}>{zh?"核对课表 ":"Review #"}{options.indexOf(chosen)+1}</button> :
        <button type="button" onClick={onBack}>{zh?"找课程":"Courses"}</button>}
    </nav>}
  </section>;
}
