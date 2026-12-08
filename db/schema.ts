import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const watches = sqliteTable(
  "watches",
  {
    userId: text("user_id").notNull(),
    courseId: text("course_id").notNull(),
    courseTitle: text("course_title").notNull(),
    term: text("term").notNull(),
    sectionId: text("section_id").notNull(),
    meetings: text("meetings").notNull().default("[]"),
    instructors: text("instructors").notNull().default("[]"),
    seats: integer("seats"),
    openSeats: integer("open_seats"),
    waitlist: integer("waitlist"),
    status: text("status").notNull().default("unknown"),
    lastCheckedAt: text("last_checked_at"),
    lastSuccessAt: text("last_success_at"),
    lastNotifiedOpen: integer("last_notified_open"),
    // Set when open seats go from 0 to more than 0; cleared once the email is sent or the seats are gone.
    alertPendingAt: text("alert_pending_at"),
    alertSentAt: text("alert_sent_at"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [primaryKey({ columns: [table.userId, table.term, table.sectionId] })],
);

export const emailLoginCodes = sqliteTable("email_login_codes", {
  emailHash: text("email_hash").primaryKey(),
  codeHash: text("code_hash").notNull(),
  expiresAt: integer("expires_at").notNull(),
  attemptCount: integer("attempt_count").notNull().default(0),
  sentAt: integer("sent_at").notNull(),
});

export const emailLoginRateLimits = sqliteTable("email_login_rate_limits", {
  rateKey: text("rate_key").primaryKey(),
  windowStartedAt: integer("window_started_at").notNull(),
  requestCount: integer("request_count").notNull().default(0),
});

// Students who opted in to seat emails. The raw address is stored only here, and only after opting in.
export const alertSubscriptions = sqliteTable("alert_subscriptions", {
  userId: text("user_id").primaryKey(),
  email: text("email").notNull(),
  unsubscribeTokenHash: text("unsubscribe_token_hash").notNull(),
  dailyDate: text("daily_date"),
  dailyCount: integer("daily_count").notNull().default(0),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Historical seat snapshots for trend analysis
export const seatHistory = sqliteTable(
  "seat_history",
  {
    courseId: text("course_id").notNull(),
    sectionId: text("section_id").notNull(),
    term: text("term").notNull(),
    seats: integer("seats"),
    openSeats: integer("open_seats").notNull(),
    waitlist: integer("waitlist").notNull().default(0),
    checkedAt: text("checked_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [primaryKey({ columns: [table.term, table.sectionId, table.checkedAt] })],
);

// Track which courses are added to plans (for popularity ranking)
export const planActivity = sqliteTable(
  "plan_activity",
  {
    courseId: text("course_id").notNull(),
    term: text("term").notNull(),
    // Anonymous fingerprint to count unique users without storing identity
    userHash: text("user_hash").notNull(),
    addedAt: text("added_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    removedAt: text("removed_at"),
  },
  (table) => [primaryKey({ columns: [table.term, table.courseId, table.userHash] })],
);

// Historical offerings: which terms a course was offered
export const courseOfferings = sqliteTable(
  "course_offerings",
  {
    courseId: text("course_id").notNull(),
    term: text("term").notNull(),
    sectionCount: integer("section_count").notNull(),
    totalSeats: integer("total_seats").notNull(),
    // Seats still open and sections with none open when last read. For a finished term Testudo keeps the
    // final numbers, so this is how full the course ended up; null for rows stored before these were kept.
    openSeats: integer("open_seats"),
    fullSections: integer("full_sections"),
    firstSeenAt: text("first_seen_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    lastSeenAt: text("last_seen_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [primaryKey({ columns: [table.courseId, table.term] })],
);

// A course's seats over time in the term being registered for, one row per reading (at most every two
// hours per course), so a later year can say how fast a course filled after registration opened.
export const courseSeatHistory = sqliteTable(
  "course_seat_history",
  {
    term: text("term").notNull(),
    courseId: text("course_id").notNull(),
    checkedAt: text("checked_at").notNull(),
    sectionCount: integer("section_count").notNull(),
    totalSeats: integer("total_seats").notNull(),
    openSeats: integer("open_seats").notNull(),
    fullSections: integer("full_sections").notNull(),
  },
  (table) => [primaryKey({ columns: [table.term, table.courseId, table.checkedAt] }), index("course_seat_history_term_checked").on(table.term, table.checkedAt)],
);

// One row per course per term while registration runs (see lib/seat-race.ts): seats taken at TerpPlan's
// first reading, when more were first taken (its registration started) and when it first became full.
export const courseFill = sqliteTable(
  "course_fill",
  {
    term: text("term").notNull(),
    courseId: text("course_id").notNull(),
    baseTaken: integer("base_taken").notNull(),
    totalSeats: integer("total_seats").notNull(),
    startedAt: text("started_at"),
    filledAt: text("filled_at"),
    lastAt: text("last_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.term, table.courseId] })],
);

// Visits that arrived with a ?ref= tag (a QR code or a shared link), counted per tag per day (Eastern
// time). Only the count is kept: no address, browser or anything that identifies a visitor.
export const referralVisits = sqliteTable(
  "referral_visits",
  {
    day: text("day").notNull(),
    ref: text("ref").notNull(),
    visits: integer("visits").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.day, table.ref] })],
);

// Everyone who opens the site, counted once per browser per day (Eastern time); new_visitors are browsers
// that had never opened TerpPlan before. Only the two counts are kept, nothing about any visitor.
export const siteVisits = sqliteTable("site_visits", {
  day: text("day").primaryKey(),
  visitors: integer("visitors").notNull().default(0),
  newVisitors: integer("new_visitors").notNull().default(0),
});

// A signed-in student's planner data, so the same plan opens on every device they sign in on: the saved
// plans and preferences, the courses they have taken and their registration times, as one JSON document.
// updated_at is when the student last changed it (the newer copy wins).
export const planSync = sqliteTable("plan_sync", {
  userId: text("user_id").primaryKey(),
  state: text("state").notNull(),
  updatedAt: text("updated_at").notNull(),
});

// How many people used each part of TerpPlan per day (Eastern time): each browser counts once per feature
// per day ("opened the planner", "added a course", "turned on a seat alert"...). Only the counts are kept.
export const featureUsage = sqliteTable(
  "feature_usage",
  {
    day: text("day").notNull(),
    feature: text("feature").notNull(),
    people: integer("people").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.day, table.feature] })],
);

// Each background run (/api/watches/run): when it started, how long it took and what it did, so /admin can
// show whether the scheduler really calls it every two minutes. Kept for 7 days.
export const backgroundRuns = sqliteTable("background_runs", {
  startedAt: text("started_at").primaryKey(),
  durationMs: integer("duration_ms").notNull(),
  ok: integer("ok").notNull(),
  checkedCourses: integer("checked_courses").notNull().default(0),
  trackedCourses: integer("tracked_courses").notNull().default(0),
  emailsSent: integer("emails_sent").notNull().default(0),
  failedCourses: integer("failed_courses").notNull().default(0),
  emailsFailed: integer("emails_failed").notNull().default(0),
  deferred: integer("deferred").notNull().default(0),
  emailsDeferred: integer("emails_deferred").notNull().default(0),
});

// A singleton execution allowance and lease for all background callers.
export const backgroundBudget = sqliteTable("background_budget", {
  id: integer("id").primaryKey(),
  enabled: integer("enabled").notNull().default(1),
  day: text("day").notNull().default(""),
  runs: integer("runs").notNull().default(0),
  lastStartedAt: integer("last_started_at"),
  leaseUntil: integer("lease_until").notNull().default(0),
  leaseToken: text("lease_token"),
});

export const mailBudget = sqliteTable("mail_budget", {
  id: integer("id").primaryKey(),
  enabled: integer("enabled").notNull().default(1),
  day: text("day").notNull().default(""),
  month: text("month").notNull().default(""),
  dayRequests: integer("day_requests").notNull().default(0),
  monthRequests: integer("month_requests").notNull().default(0),
  accepted: integer("accepted").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  lastFailureAt: integer("last_failure_at"),
});

export const mailOutbox = sqliteTable("mail_outbox", {
  id: text("id").primaryKey(),
  payload: text("payload").notNull(),
  createdAt: integer("created_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  lastAttemptAt: integer("last_attempt_at"),
  accepted: integer("accepted").notNull().default(0),
}, (table) => [index("mail_outbox_created").on(table.createdAt)]);

// How often things went wrong, per hour (UTC, "YYYY-MM-DDTHH") and kind: a request to TerpPlan's own API that
// failed in a visitor's browser, a page error, or a background seat read or email that failed. Only the
// counts are kept, never what was being done. Kept for 30 days.
export const errorCounts = sqliteTable(
  "error_counts",
  {
    hour: text("hour").notNull(),
    kind: text("kind").notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.hour, table.kind] })],
);

// Messages sent with the in-page feedback form: what kind, the text, a way to reply if the student gave one,
// the page it was sent from and the course or sections it was about (no plan or other browser data).
export const feedback = sqliteTable("feedback", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  createdAt: text("created_at").notNull(),
  kind: text("kind").notNull(),
  message: text("message").notNull(),
  contact: text("contact"),
  page: text("page").notNull(),
  context: text("context"),
  language: text("language").notNull(),
});

// One day's 25Live bookings for a general-purpose classroom, for the empty-room finder: the times only (as
// [start, end] minutes after midnight, JSON), never what the booking is. Read every couple of hours by the
// background run (lib/room-bookings.ts); old days are deleted.
export const roomBookingDays = sqliteTable(
  "room_booking_days",
  {
    spaceId: integer("space_id").notNull(),
    day: text("day").notNull(),
    slots: text("slots").notNull(),
    syncedAt: text("synced_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.spaceId, table.day] })],
);

// Answers that are slow to work out and the same for every visitor, as JSON text until they expire
// (lib/kept-answers.ts): an instructor's compare card and grading comparison, who teaches a course, the term
// list. Nothing about a visitor. Expired rows are deleted when a new one is written.
export const keptAnswers = sqliteTable(
  "kept_answers",
  {
    key: text("key").primaryKey(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [index("kept_answers_expires_idx").on(table.expiresAt)],
);
