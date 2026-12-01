// Courses a student marked to come back to (the star on a course's page). Kept with the rest of what this
// browser remembers (lib/saved-state), so they follow a signed-in student between devices like the plan does.

export const MAX_FAVORITES = 30;

export type FavoriteCourse = { courseId: string; title: string };

const COURSE_ID = /^[A-Z]{4}\d{3}[A-Z0-9]*$/;

// Checks a stored list: valid course codes, no repeats, at most MAX_FAVORITES, newest first as saved.
export function parseFavorites(value: unknown): FavoriteCourse[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const list: FavoriteCourse[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const courseId = typeof record.courseId === "string" ? record.courseId : "";
    if (courseId.length > 12 || !COURSE_ID.test(courseId) || seen.has(courseId)) continue;
    seen.add(courseId);
    list.push({ courseId, title: typeof record.title === "string" ? record.title.slice(0, 160) : "" });
    if (list.length >= MAX_FAVORITES) break;
  }
  return list;
}

export function isFavorite(list: FavoriteCourse[], courseId: string) {
  return list.some((item) => item.courseId === courseId);
}

// Stars a course, or removes the star it has. The newest comes first; past the limit the oldest is dropped.
export function toggleFavorite(list: FavoriteCourse[], course: FavoriteCourse): FavoriteCourse[] {
  if (isFavorite(list, course.courseId)) return list.filter((item) => item.courseId !== course.courseId);
  return parseFavorites([course, ...list]);
}
