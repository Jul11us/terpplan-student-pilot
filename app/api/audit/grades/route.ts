import { bundledAverageGpa, historicalAverageGpa } from "@/lib/course-averages";
import { courseIdIsValid } from "@/lib/umd";

import { readJsonObject, sameOriginMutation } from "@/lib/request-security";

// Enough for the largest Gen Ed category. Only courses the bundled averages lack need a request to PlanetTerp.
const MAX_COURSES = 300;
const MAX_LOOKUPS = 30;

export async function POST(request: Request) {
  const denied = sameOriginMutation(request);
  if (denied) return denied;
  const parsed = await readJsonObject(request, 32768);
  if (parsed.error) return parsed.error;
  const body = parsed.value;
  const courseIds = Array.isArray(body.courseIds)
    ? [...new Set(body.courseIds.filter((value): value is string => typeof value === "string").map((value) => value.trim().toUpperCase()))]
    : [];
  if (!courseIds.length || courseIds.length > MAX_COURSES || courseIds.some((id) => !courseIdIsValid(id))) {
    return Response.json({ error: `Choose up to ${MAX_COURSES} valid course codes.` }, { status: 400 });
  }

  const averages: Record<string, number | null> = Object.fromEntries(courseIds.map((id) => [id, bundledAverageGpa(id) ?? null]));
  const unlisted = courseIds.filter((id) => bundledAverageGpa(id) === undefined).slice(0, MAX_LOOKUPS);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, unlisted.length) }, async () => {
    while (next < unlisted.length) {
      const id = unlisted[next++];
      averages[id] = await historicalAverageGpa(id);
    }
  }));
  return Response.json({ averages });
}
