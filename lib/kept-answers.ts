// Answers that take seconds to work out and are the same for every visitor (an instructor's grading next to
// their colleagues, who teaches a course, the term list), kept in D1 until they expire.
//
// The routes were written for Cloudflare's edge cache (caches.default). On the host the site is published
// on, that cache accepts every put and never returns it: /api/gened reported "miss" on three requests in a
// row, and the same instructor's grading comparison took 2-4 seconds four times running (December 2026).
// D1 is the one store every instance of the Worker shares, so the answers go there instead.
//
// Only the JSON text is kept, under a key the route builds from its validated inputs. Without a database
// (tests, a local preview without one) nothing is kept and every answer is worked out again.

// A cap on rows, since some keys come from what visitors type. Past it, the rows that expire soonest go first.
export const MAX_KEPT = 4000;
// Larger answers are simply not kept (D1 rows have a size limit, and a huge one is not worth a round trip).
export const MAX_KEPT_CHARS = 400_000;
const MAX_KEY_CHARS = 300;

type Statement = { bind(...values: unknown[]): Statement; first<T>(): Promise<T | null> };
type Database = { prepare(query: string): Statement; batch(statements: Statement[]): Promise<unknown> };

// The binding is asked for when it is needed: this file is reached from routes that tests load outside the
// Worker, where "cloudflare:workers" does not exist.
async function database(): Promise<Database | null> {
  try {
    const { env } = await import("cloudflare:workers");
    return ((env as { DB?: unknown }).DB as Database | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function readKept(key: string, now = Date.now()): Promise<string | null> {
  if (key.length > MAX_KEY_CHARS) return null;
  try {
    const db = await database();
    if (!db) return null;
    const row = await db.prepare("SELECT value FROM kept_answers WHERE key = ? AND expires_at > ?").bind(key, now).first<{ value: string }>();
    return row?.value ?? null;
  } catch {
    // The table is missing or D1 is busy: the answer is worked out as if nothing were kept.
    return null;
  }
}

export async function writeKept(key: string, value: string, seconds: number, now = Date.now()): Promise<boolean> {
  if (key.length > MAX_KEY_CHARS || value.length > MAX_KEPT_CHARS || !(seconds > 0)) return false;
  try {
    const db = await database();
    if (!db) return false;
    await db.batch([
      db.prepare("DELETE FROM kept_answers WHERE expires_at <= ?").bind(now),
      db.prepare("INSERT INTO kept_answers (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at").bind(key, value, now + Math.round(seconds * 1000)),
      db.prepare("DELETE FROM kept_answers WHERE key IN (SELECT key FROM kept_answers ORDER BY expires_at DESC, key LIMIT -1 OFFSET ?)").bind(MAX_KEPT),
    ]);
    return true;
  } catch {
    return false;
  }
}

// The kept answer for a key, or a new one from `compute`, which says whether its answer is worth keeping
// (complete, and not about something a visitor made up). `stored` tells the route the text came from the
// store, so it can label the response.
export async function keptJson(key: string, seconds: number, compute: () => Promise<{ body: unknown; keep: boolean }>): Promise<{ text: string; stored: boolean }> {
  const kept = await readKept(key);
  if (kept !== null) return { text: kept, stored: true };
  const { body, keep } = await compute();
  const text = JSON.stringify(body);
  // Awaited: a Worker may be stopped once its response is sent, and the write is one short round trip.
  if (keep) await writeKept(key, text, seconds);
  return { text, stored: false };
}
