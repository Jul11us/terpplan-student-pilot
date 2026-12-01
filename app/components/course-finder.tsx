"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCourseMatches } from "@/app/components/use-course-matches";
import { creditsLabel } from "@/lib/plan-credits";

type Language = "en" | "zh";

const copy = {
  en: { label: "Look up a course", placeholder: "Course code or name, e.g. CMSC131 or organic chemistry", go: "Open", searching: "Searching…", none: "No course matches that. Try the course code, such as CMSC131." },
  zh: { label: "查一门课", placeholder: "课号或课名，例如 CMSC131 或 organic chemistry", go: "打开", searching: "正在搜索…", none: "没有找到这门课。试试课号，例如 CMSC131。" },
} as const;

// A box that leads to a course's page: a course code goes straight there, anything else lists matches.
export function CourseFinder({ language, label }: { language: Language; label?: string }) {
  const t = copy[language];
  const router = useRouter();
  const [text, setText] = useState("");
  const matches = useCourseMatches(text);
  const code = text.replace(/\s+/g, "").toUpperCase();
  const direct = /^[A-Z]{4}\d{3}[A-Z0-9]*$/.test(code) ? code : "";
  return <form onSubmit={(event) => { event.preventDefault(); const target = direct || matches.found?.[0]?.course_id; if (target) router.push(`/course/${target}`); }}>
    <label htmlFor="course-finder" className="block text-xs font-semibold text-[#48534f]">{label ?? t.label}</label>
    <div className="mt-1.5 flex gap-2">
      <input id="course-finder" value={text} onChange={(event) => setText(event.target.value)} placeholder={t.placeholder} autoComplete="off" spellCheck={false} maxLength={60} className="w-full min-w-0 rounded-xl border border-[#dedbd3] bg-white px-4 py-2.5 text-sm text-[#202728] outline-none focus:border-[#a34a39] focus:ring-2 focus:ring-[#a34a39]/30" />
      {direct && <button type="submit" className="shrink-0 rounded-xl bg-[#273c38] px-4 text-xs font-semibold text-white hover:bg-[#1d2d2a]">{t.go}</button>}
    </div>
    <div aria-live="polite">
      {matches.searching && <p className="mt-2 text-xs text-[#646c68]">{t.searching}</p>}
      {matches.found && (matches.found.length
        ? <ul className="mt-2 divide-y divide-[#ece9e2] rounded-xl border border-[#e7e4dc] bg-white">{matches.found.map((item) => <li key={item.course_id}>
          <a href={`/course/${item.course_id}`} className="flex min-h-11 flex-wrap items-baseline gap-x-2 px-4 py-2 text-sm text-[#273c38] hover:text-[#a34a39]"><span className="font-semibold">{item.course_id}</span><span className="min-w-0 flex-1 text-[#48534f]">{item.name}</span>{item.credits ? <span className="text-xs text-[#646c68]">{creditsLabel(item.credits, language)}</span> : null}</a>
        </li>)}</ul>
        : <p className="mt-2 text-xs text-[#646c68]">{t.none}</p>)}
    </div>
  </form>;
}
