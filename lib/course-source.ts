// Course pages for the student to look at. Same data as getCourse, with a copy of every page kept in the
// database, so that a course does not drop out of a schedule while Testudo is slow or down, and so that server
// instances (each has only its own memory) do not all ask Testudo for the same course at once.
//
// Seat alerts and seat history must not use this: they need what Testudo says now, and call getCourse.
import { and, eq, lt } from "drizzle-orm";
import { getCourse, isTestudoTerm, recentTestudoCourse } from "@/lib/umd";

export type CourseDetail = NonNullable<Awaited<ReturnType<typeof getCourse>>>;
// `late`: Testudo did not answer, and this is an earlier reading (seatCheckedAt says from when).
export type CourseReading = CourseDetail & { late?: true };
export type CopyStore = {
  read(term: string, courseId: string): Promise<{ detail: string; checkedAt: string } | null>;
  write(term: string, courseId: string, detail: string, checkedAt: string): Promise<void>;
  deleteBefore(checkedAt: string): Promise<void>;
};

// Another instance's reading this recent is as good as asking again (the same time getCourse keeps its own).
const SHARED_MS = 30_000;
// Meeting times and rooms rarely change within a few hours. Seats do, so the page says when they were read.
const KEPT_MS = 6 * 60 * 60_000;
// With a copy at hand there is no reason to wait out Testudo's full time limit. Its second try starts at 2.5 s.
const WAIT_MS = 4_000;
// After a failure, use the copy for a while before asking Testudo for the course again.
const PAUSE_MS = 15_000;
// The database is there to help: a slow one is not waited for.
const STORE_MS = 1_000;
const CLEAN_UP_CHANCE = 0.02;

const databaseStore: CopyStore = {
  async read(term, courseId) {
    const { db, courseCopies } = await tables();
    const [row] = await db.select({ detail: courseCopies.detail, checkedAt: courseCopies.checkedAt }).from(courseCopies)
      .where(and(eq(courseCopies.term, term), eq(courseCopies.courseId, courseId))).limit(1);
    return row ?? null;
  },
  async write(term, courseId, detail, checkedAt) {
    const { db, courseCopies } = await tables();
    await db.insert(courseCopies).values({ term, courseId, detail, checkedAt })
      .onConflictDoUpdate({ target: [courseCopies.term, courseCopies.courseId], set: { detail, checkedAt }, setWhere: lt(courseCopies.checkedAt, checkedAt) });
  },
  async deleteBefore(checkedAt) {
    const { db, courseCopies } = await tables();
    await db.delete(courseCopies).where(lt(courseCopies.checkedAt, checkedAt));
  },
};

// Loaded when used: outside Cloudflare (tests, scripts) there is no database, and courses load without copies.
async function tables() {
  const [{ getDb }, { courseCopies }] = await Promise.all([import("@/db"), import("@/db/schema")]);
  return { db: getDb(), courseCopies };
}

const LATE = Symbol("late");
async function within<T>(work: Promise<T>, ms: number): Promise<T | typeof LATE> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<typeof LATE>((resolve) => { timer = setTimeout(resolve, ms, LATE); })]);
  } finally {
    clearTimeout(timer);
    work.catch(() => undefined);
  }
}

async function readCopy(store: CopyStore, term: string, courseId: string) {
  try {
    const row = await within(store.read(term, courseId), STORE_MS);
    if (!row || row === LATE) return null;
    const age = Date.now() - Date.parse(row.checkedAt);
    const detail = JSON.parse(row.detail) as CourseDetail;
    return age <= KEPT_MS && detail?.course && Array.isArray(detail.sections) ? { age, detail: { ...detail, seatCheckedAt: row.checkedAt } } : null;
  } catch {
    return null;
  }
}

async function keepCopy(store: CopyStore, term: string, courseId: string, detail: CourseDetail) {
  if (!detail.seatCheckedAt) return;
  try {
    await within(store.write(term, courseId, JSON.stringify(detail), detail.seatCheckedAt), STORE_MS);
    if (Math.random() < CLEAN_UP_CHANCE) await within(store.deleteBefore(new Date(Date.now() - KEPT_MS).toISOString()), STORE_MS);
  } catch {
    // The student has the course either way.
  }
}

const pausedUntil = new Map<string, number>();

export async function readCourse(courseId: string, term: string, store: CopyStore = databaseStore, waitMs = WAIT_MS): Promise<CourseReading | null> {
  if (!isTestudoTerm(term)) return getCourse(courseId, term);
  const recent = recentTestudoCourse(courseId, term);
  if (recent) return recent;

  const key = term + "|" + courseId;
  const copy = await readCopy(store, term, courseId);
  if (copy && copy.age <= SHARED_MS) return copy.detail;
  if (copy && (pausedUntil.get(key) ?? 0) > Date.now()) return { ...copy.detail, late: true };

  let detail: CourseDetail | null | typeof LATE;
  try {
    const work = getCourse(courseId, term);
    detail = copy ? await within(work, waitMs) : await work;
  } catch (error) {
    if (!copy) throw error;
    detail = LATE;
  }
  if (detail === LATE) {
    if (pausedUntil.size >= 500) pausedUntil.clear();
    pausedUntil.set(key, Date.now() + PAUSE_MS);
    return { ...copy!.detail, late: true };
  }
  pausedUntil.delete(key);
  if (detail) await keepCopy(store, term, courseId, detail);
  return detail;
}
