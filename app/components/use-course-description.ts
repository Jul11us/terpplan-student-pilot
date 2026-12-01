"use client";

import { useEffect, useState } from "react";

// A course's catalog description, from its department's static file (public/course-descriptions/<DEPT>.json,
// written by scripts/build-course-descriptions.mjs). Null while it loads, when the catalog has none for the
// course (special topics, research and thesis courses mostly) and when the file cannot be read.
export function useCourseDescription(courseId: string): string | null {
  const [found, setFound] = useState<{ courseId: string; text: string | null } | null>(null);
  useEffect(() => {
    if (!/^[A-Z]{4}\d{3}[A-Z0-9]*$/.test(courseId)) return;
    let active = true;
    fetch(`/course-descriptions/${courseId.slice(0, 4)}.json`)
      .then((response) => response.ok ? response.json() as Promise<Record<string, unknown>> : null)
      .then((all) => { const text = all?.[courseId]; if (active) setFound({ courseId, text: typeof text === "string" && text.trim() ? text : null }); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [courseId]);
  return found?.courseId === courseId ? found.text : null;
}
