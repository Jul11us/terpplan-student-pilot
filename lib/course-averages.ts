// A course's historical average GPA from PlanetTerp. Server only: the bundled file is too large for a page.
import averages from "@/data/course-averages.json";

const known = new Map(Object.entries(averages.courses as Record<string, number | null>));

// null: PlanetTerp has no grades for the course; undefined: the file does not have the course.
export const bundledAverageGpa = (courseId: string) => known.get(courseId);

const gradeCache = new Map<string, { expiresAt: number; value: number | null }>();

// PlanetTerp's historical course average is context, never a promise about a future grade.
export async function historicalAverageGpa(courseId: string): Promise<number | null> {
  const bundled = bundledAverageGpa(courseId);
  if (bundled !== undefined) return bundled;
  const cached = gradeCache.get(courseId);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  try {
    const response = await fetch(`https://planetterp.com/api/v1/course?name=${encodeURIComponent(courseId)}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(7_000),
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    const record = Array.isArray(payload) ? payload[0] : payload;
    const raw = record && typeof record === "object" ? (record as Record<string, unknown>).average_gpa : null;
    const value = typeof raw === "number" && raw >= 0 && raw <= 4 ? raw : null;
    if (gradeCache.size >= 300) gradeCache.delete(gradeCache.keys().next().value!);
    gradeCache.set(courseId, { value, expiresAt: Date.now() + 60 * 60_000 });
    return value;
  } catch {
    return null;
  }
}
