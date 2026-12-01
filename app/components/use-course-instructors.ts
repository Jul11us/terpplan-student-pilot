"use client";

import { useEffect, useState } from "react";
import type { CourseInstructors } from "@/lib/course-instructors";

// Who teaches a course this term and who taught it before (/api/course-instructors). Null while the answer
// for the course now asked about is not in; "failed" when it could not be asked at all.
export function useCourseInstructors(course: string): CourseInstructors | "failed" | null {
  const [answer, setAnswer] = useState<{ course: string; value: CourseInstructors | "failed" } | null>(null);
  useEffect(() => {
    if (!course) return;
    let cancelled = false;
    fetch(`/api/course-instructors?id=${encodeURIComponent(course)}`)
      .then(async (response) => { const payload = await response.json() as CourseInstructors; if (!response.ok) throw new Error("course"); return payload; })
      .catch(() => "failed" as const)
      .then((value) => { if (!cancelled) setAnswer({ course, value }); });
    return () => { cancelled = true; };
  }, [course]);
  return course && answer?.course === course ? answer.value : null;
}
