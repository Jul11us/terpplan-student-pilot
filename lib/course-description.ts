// A course's catalog description for the page as served, so it is in the HTML a search engine reads and not
// only filled in by the browser afterwards.
//
// The text of every course would add about 1.8 MB to the Worker (the bundled catalogs are 1.1 MB), so it is
// not imported. It lives in static files, one per department (public/course-descriptions/<DEPT>.json, written
// by scripts/build-course-descriptions.mjs), and the server reads its own file over HTTP: one small request
// per department, then kept in this instance's memory.
//
// Reading your own site from inside a Worker is not guaranteed to work on every host. So it is given a short
// time, anything but the expected JSON counts as a failure, and after a failure it is not tried again for a
// while. A page served without the text still gets it in the browser (app/components/use-course-description).

import { BoundedCache } from "@/lib/bounded-cache";

const TIMEOUT_MS = 1200;
const RETRY_AFTER_MS = 10 * 60_000;
const KEEP_MS = 6 * 60 * 60_000;

const departments = new BoundedCache<string, { expiresAt: number; texts: Record<string, string> }>(80);
let pausedUntil = 0;

// For tests.
export function forgetCourseDescriptions() {
  departments.clear();
  pausedUntil = 0;
}

// `origin`: where this request was served from ("https://terpplan.com"), which is where the files are.
export async function courseDescription(courseId: string, origin: string, now = Date.now()): Promise<string | null> {
  if (!/^[A-Z]{4}\d{3}[A-Z0-9]*$/.test(courseId) || !/^https?:\/\/[^/]+$/.test(origin)) return null;
  const department = courseId.slice(0, 4);
  const key = `${origin}|${department}`;
  const known = departments.get(key);
  if (known && known.expiresAt > now) return known.texts[courseId] ?? null;
  if (now < pausedUntil) return null;
  try {
    const response = await fetch(`${origin}/course-descriptions/${department}.json`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    // A department without a file has no descriptions; that is an answer, not a failure.
    if (response.status === 404) { departments.set(key, { expiresAt: now + KEEP_MS, texts: {} }); return null; }
    if (!response.ok || !(response.headers.get("content-type") ?? "").includes("json")) throw new Error("descriptions");
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("descriptions");
    const texts = Object.fromEntries(Object.entries(body as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].trim().length > 0));
    departments.set(key, { expiresAt: now + KEEP_MS, texts });
    return texts[courseId] ?? null;
  } catch {
    pausedUntil = now + RETRY_AFTER_MS;
    return null;
  }
}

// The start of a description for a page's meta description: whole sentences when they fit, else cut at a word.
export function descriptionSummary(text: string, limit = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const sentences = clean.slice(0, limit + 1).match(/^.*[.!?](?=\s)/)?.[0];
  if (sentences && sentences.length >= limit / 2) return sentences;
  return clean.slice(0, limit - 1).replace(/\s+\S*$/, "") + "…";
}
