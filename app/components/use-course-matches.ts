"use client";

import { useEffect, useState } from "react";

export type CourseMatch = { course_id: string; name: string; credits?: string };

// Is the text already a course code ("cmsc 131")? Then there is nothing to look up.
const isCourseCode = (text: string) => /^[A-Za-z]{4}\d{3}[A-Za-z0-9]*$/.test(text.replace(/\s+/g, ""));

// Courses matching what is typed when it is not a course code yet ("organic chem", "cmsc13"), from every
// course with a page (/api/course-lookup), asked for once typing pauses. `found` is null until the answer
// for the text now in the box is in; `searching` is true in between. With `codes`, a full course code is
// looked up too, for a box that has to say whether such a course exists.
export function useCourseMatches(text: string, limit = 6, codes = false) {
  const query = text.trim();
  const wanted = query.length >= 2 && (codes || !isCourseCode(query));
  const [answer, setAnswer] = useState<{ query: string; courses: CourseMatch[] } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetch(`/api/course-lookup?q=${encodeURIComponent(query)}`)
        .then(async (response) => response.ok ? (await response.json()) as { results?: CourseMatch[] } : null)
        .catch(() => null)
        .then((data) => { if (!cancelled) setAnswer({ query, courses: (data?.results ?? []).slice(0, limit) }); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, wanted, limit]);
  const found = wanted && answer?.query === query ? answer.courses : null;
  return { found, searching: wanted && !found };
}
