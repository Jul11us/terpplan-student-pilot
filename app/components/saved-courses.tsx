"use client";

// The courses a student starred on their own pages, on the planner's first step: open one to see its
// sections, or put it straight into this term's plan. Nothing is shown while there are no stars.

import Link from "next/link";
import { useState } from "react";
import type { FavoriteCourse } from "@/lib/favorites";

type Language = "en" | "zh";

// A long list starts short, so it does not push the search box off a phone's first screen.
const SHOWN = 6;

const copy = {
  en: {
    title: "Your saved courses", manage: "Manage →", open: "See {id}'s sections", add: "Add", adding: "Adding…", inPlan: "✓ In plan",
    addHint: "Add {id} to this term's plan", showAll: "Show all {n}", note: "Starred on a course's page. Adding checks that the course is offered this term.",
  },
  zh: {
    title: "收藏的课", manage: "管理 →", open: "查看 {id} 的班次", add: "加入", adding: "正在加入…", inPlan: "✓ 已加入",
    addHint: "把 {id} 加入这个学期的方案", showAll: "显示全部 {n} 门", note: "在课程页点过“☆ 收藏”的课。加入时会确认这个学期有没有开。",
  },
} as const;

export function SavedCourses({ favorites, language, planCourseIds, adding, onOpen, onAdd }: {
  favorites: FavoriteCourse[];
  language: Language;
  planCourseIds: string[];
  // The course being added right now ("" when none); the other buttons wait for it.
  adding: string;
  onOpen: (courseId: string) => void;
  onAdd: (courseId: string) => void;
}) {
  const t = copy[language];
  const [all, setAll] = useState(false);
  if (!favorites.length) return null;
  const shown = all ? favorites : favorites.slice(0, SHOWN);
  return <section aria-label={t.title} className="mb-5 rounded-2xl border border-[#e2e2e2] bg-[#fafafa] px-4 py-3 sm:px-5">
    <div className="flex items-baseline justify-between gap-3">
      <p className="text-xs font-semibold text-[#595959]"><span aria-hidden="true" className="mr-1 text-[#d4a300]">★</span>{t.title} <span className="ml-1 rounded-md bg-[#eeeeee] px-1.5 py-0.5 text-xs text-[#595959]">{favorites.length}</span></p>
      <Link href="/course" className="shrink-0 text-xs font-medium text-[#c4122a] hover:underline">{t.manage}</Link>
    </div>
    <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{shown.map((course) => {
      const inPlan = planCourseIds.includes(course.courseId);
      return <li key={course.courseId} className="flex items-stretch overflow-hidden rounded-xl border border-[#e2e2e2] bg-white">
        <button type="button" onClick={() => onOpen(course.courseId)} title={t.open.replace("{id}", course.courseId)} className="min-w-0 flex-1 px-3 py-2 text-left hover:bg-[#fafafa]">
          <span className="block text-sm font-semibold text-[#1f1f1f]">{course.courseId}</span>
          {course.title ? <span className="block truncate text-xs text-[#595959]">{course.title}</span> : null}
        </button>
        {inPlan
          ? <span className="grid shrink-0 place-items-center border-l border-[#e2e2e2] bg-[#eeeeee] px-3 text-xs font-semibold text-[#315c43]">{t.inPlan}</span>
          : <button type="button" onClick={() => onAdd(course.courseId)} disabled={adding !== ""} title={t.addHint.replace("{id}", course.courseId)} aria-label={t.addHint.replace("{id}", course.courseId)}
            className="shrink-0 border-l border-[#e2e2e2] px-3 text-xs font-semibold text-[#404040] enabled:hover:bg-[#eeeeee] disabled:text-[#595959]">{adding === course.courseId ? t.adding : "+ " + t.add}</button>}
      </li>;
    })}</ul>
    {!all && favorites.length > SHOWN && <button type="button" onClick={() => setAll(true)} className="mt-2 text-xs font-semibold text-[#c4122a] hover:underline">{t.showAll.replace("{n}", String(favorites.length))}</button>}
    <p className="mt-2 text-xs leading-4 text-[#595959]">{t.note}</p>
  </section>;
}
