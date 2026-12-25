// Dates students miss, per term, from the Registrar's Standard Registration Dates & Deadlines
// (https://registrar.umd.edu/calendars/standard-registration-dates-deadlines) and, for winter, the Winter
// Session deadlines (https://exst.umd.edu/current-incoming-and-former-umd-students/winter-session/academic-and-financial-deadlines).
// Checked 2026-12-24. Undergraduate dates; courses in non-standard sessions (12-week, WB2, ...) have their own.
// A term that is not here shows nothing rather than a guess.

export type TermDateKind = "waitlist" | "cancel" | "firstDay" | "drop100" | "addDrop" | "drop80" | "dropW" | "break" | "noClass" | "lastDay" | "readingDay" | "exams";
// `date` is the day itself, or the first of a range that ends on `end`.
export type TermDate = { kind: TermDateKind; date: string; end?: string };

export const TERM_DATES: Record<string, TermDate[]> = {
  "202612": [
    { kind: "cancel", date: "2027-01-03" },
    { kind: "firstDay", date: "2027-01-04" },
    { kind: "addDrop", date: "2027-01-04" },
    { kind: "waitlist", date: "2027-01-04", end: "2027-01-05" },
    { kind: "dropW", date: "2027-01-12" },
    { kind: "noClass", date: "2027-01-18" },
    { kind: "lastDay", date: "2027-01-22" },
  ],
  "202701": [
    { kind: "cancel", date: "2027-01-26" },
    { kind: "firstDay", date: "2027-01-27" },
    { kind: "waitlist", date: "2027-01-27", end: "2027-02-10" },
    { kind: "drop100", date: "2027-02-02" },
    { kind: "addDrop", date: "2027-02-09" },
    { kind: "drop80", date: "2027-02-09" },
    { kind: "break", date: "2027-03-14", end: "2027-03-21" },
    { kind: "dropW", date: "2027-04-13" },
    { kind: "lastDay", date: "2027-05-11" },
    { kind: "readingDay", date: "2027-05-12" },
    { kind: "exams", date: "2027-05-13", end: "2027-05-20" },
  ],
};
export const TERM_DATES_SOURCE: Record<string, string> = {
  "202612": "https://exst.umd.edu/current-incoming-and-former-umd-students/winter-session/academic-and-financial-deadlines",
  "202701": "https://registrar.umd.edu/calendars/standard-registration-dates-deadlines?field_academic_terms_target_id=447",
};

// Missing one of these costs money, credits or a W, so they get a calendar alert and stand out in the list.
export const DEADLINES: ReadonlySet<TermDateKind> = new Set(["cancel", "drop100", "addDrop", "drop80", "dropW"]);

// Today's date at UMD, whatever the device's time zone: a deadline is over when it is over in College Park.
export const campusDay = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export type UpcomingDate = TermDate & { daysLeft: number };
// The term's dates that are not over yet, soonest first. 0 days left: today, or a range that is under way.
export function upcomingDates(term: string, now: Date): UpcomingDate[] {
  const today = campusDay(now);
  const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  return (TERM_DATES[term] ?? []).filter((item) => (item.end ?? item.date) >= today).map((item) => ({ ...item, daysLeft: Math.max(0, days(today, item.date)) }));
}

// The term to show when no week is saved: the first one with dates still ahead.
export const nextDatedTerm = (now: Date) => Object.keys(TERM_DATES).sort().find((term) => upcomingDates(term, now).length) ?? null;
