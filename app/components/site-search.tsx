"use client";

// The search in every page's header: type a course code, a course name or an instructor's name and go
// straight to that page. Before anything is typed it lists the courses the student starred.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useCourseMatches } from "@/app/components/use-course-matches";
import { useInstructorNames } from "@/app/components/use-instructor-names";
import type { FavoriteCourse } from "@/lib/favorites";
import { offerInstructors } from "@/lib/instructor-search";
import { creditsLabel } from "@/lib/plan-credits";
import { readSavedState } from "@/lib/saved-state";

type Language = "en" | "zh";
type Item = { key: string; href: string; group: "courses" | "instructors" | "saved"; title: string; detail: string; note: string };

const copy = {
  en: {
    button: "Search", open: "Search courses and instructors", placeholder: "Course code, course name or instructor", close: "Close",
    courses: "Courses", instructors: "Instructors", saved: "Saved courses", instructorNote: "Ratings and grades",
    hint: "Try CMSC131, organic chemistry, or an instructor's last name.", noSaved: "Star a course on its page and it is kept here.",
    searching: "Searching…", none: "Nothing matches “{q}”. Try the course code (CMSC131) or an instructor's last name.", more: "More instructors match. Keep typing the name.",
    keys: "↑ ↓ to choose · Enter to open · Esc to close", allSaved: "All saved courses →",
  },
  zh: {
    button: "搜索", open: "搜索课程和老师", placeholder: "课号、课名或老师名字", close: "关闭",
    courses: "课程", instructors: "老师", saved: "收藏的课", instructorNote: "评分和给分",
    hint: "试试 CMSC131、organic chemistry，或者老师的姓。", noSaved: "在课程页点 ☆ 收藏，就会出现在这里。",
    searching: "正在搜索…", none: "没有找到“{q}”。试试课号（CMSC131）或老师的姓。", more: "还有更多老师符合，继续输入名字。",
    keys: "↑ ↓ 选择 · Enter 打开 · Esc 关闭", allSaved: "全部收藏 →",
  },
} as const;

const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

// `slash`: whether "/" opens it. The planner keeps "/" for its own course search, which knows the term.
export function SiteSearch({ language, slash = true }: { language: Language; slash?: boolean }) {
  const t = copy[language];
  const [open, setOpen] = useState(false);
  // "/" anywhere outside a text box, or Ctrl/⌘+K, opens the search.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const shortcut = (slash && event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !typing(event.target)) || (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey);
      if (!shortcut) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slash]);
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={t.open} aria-haspopup="dialog" className="inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#dcd9d0] px-2.5 text-xs font-medium text-[#48534f] hover:bg-white">
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3.5 3.5" /></svg>
      <span className="hidden sm:inline">{t.button}</span>
      {slash && <kbd aria-hidden="true" className="hidden rounded border border-[#dcd9d0] bg-white px-1 font-sans text-[10px] text-[#646c68] lg:inline">/</kbd>}
    </button>
    {open && <SearchDialog language={language} onClose={() => setOpen(false)} />}
  </>;
}

function SearchDialog({ language, onClose }: { language: Language; onClose: () => void }) {
  const t = copy[language];
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [saved, setSaved] = useState<FavoriteCourse[]>([]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    const read = window.setTimeout(() => setSaved(readSavedState().favorites ?? []), 0);
    return () => window.clearTimeout(read);
  }, []);

  const query = text.trim();
  const matches = useCourseMatches(query, 6, true);
  // A department code ("math") is answered by its courses; instructors are only asked for when it can be a name.
  const wantNames = query.length >= 3 && offerInstructors(query, (matches.found ?? []).map((course) => course.course_id));
  const names = useInstructorNames(wantNames ? query.replace(/^@\s*/, "") : "");

  const items: Item[] = query.length < 2
    ? saved.slice(0, 8).map((course) => ({ key: "saved:" + course.courseId, href: `/course/${course.courseId}`, group: "saved", title: course.courseId, detail: course.title, note: "" }))
    : [
      ...(matches.found ?? []).map((course): Item => ({ key: "course:" + course.course_id, href: `/course/${course.course_id}`, group: "courses", title: course.course_id, detail: course.name, note: course.credits ? creditsLabel(course.credits, language) : "" })),
      ...(wantNames ? names.found?.names ?? [] : []).map((name): Item => ({ key: "instructor:" + name, href: `/instructor?name=${encodeURIComponent(name)}`, group: "instructors", title: name, detail: "", note: t.instructorNote })),
    ];
  const searching = query.length >= 2 && (matches.searching || (wantNames && names.searching));
  const chosen = Math.min(active, Math.max(0, items.length - 1));
  const go = (href: string) => { onClose(); router.push(href); };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!items.length) return;
      const next = (chosen + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
      setActive(next);
      document.getElementById("site-search-" + next)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (items[chosen]) go(items[chosen].href);
    }
  };

  const groups = (["saved", "courses", "instructors"] as const).map((group) => ({ group, list: items.map((item, index) => ({ item, index })).filter(({ item }) => item.group === group) })).filter(({ list }) => list.length);

  return <dialog ref={dialogRef} onClose={onClose} onClick={(event) => { if (event.target === dialogRef.current) onClose(); }} aria-label={t.open}
    className="m-0 mx-auto mt-[8vh] w-[min(36rem,calc(100vw-1.5rem))] max-w-none rounded-2xl border border-[#e0ddd5] bg-[#fbfaf8] p-0 text-[#202728] shadow-xl backdrop:bg-[#202728]/40">
    <div className="flex items-center gap-2 border-b border-[#e7e4dc] px-4 py-3">
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-[#646c68]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3.5 3.5" /></svg>
      <input autoFocus value={text} onChange={(event) => { setText(event.target.value); setActive(0); }} onKeyDown={onKeyDown} placeholder={t.placeholder} maxLength={60} autoComplete="off" spellCheck={false}
        role="combobox" aria-label={t.open} aria-expanded={items.length > 0} aria-controls="site-search-results" aria-activedescendant={items.length ? "site-search-" + chosen : undefined}
        className="min-w-0 flex-1 bg-transparent py-1 text-base outline-none placeholder:text-[#8a908c] sm:text-sm" />
      <button type="button" onClick={onClose} aria-label={t.close} className="shrink-0 rounded-lg border border-[#dcd9d0] px-2 py-0.5 text-xs text-[#5d6561] hover:bg-white">✕</button>
    </div>
    <div className="max-h-[60vh] overflow-y-auto px-2 py-2">
      <div id="site-search-results" role="listbox" aria-label={t.open}>
        {groups.map(({ group, list }) => <div key={group} role="group" aria-label={t[group]} className="mb-1">
          <p aria-hidden="true" className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-[#5d6561]">{t[group]}</p>
          {list.map(({ item, index }) => <Link key={item.key} id={"site-search-" + index} href={item.href} role="option" aria-selected={index === chosen} onClick={onClose} onMouseMove={() => { if (index !== chosen) setActive(index); }}
            className={`flex min-h-11 flex-wrap items-baseline gap-x-2 rounded-lg px-2 py-2 text-sm ${index === chosen ? "bg-[#edf3ef]" : ""}`}>
            <span className="font-semibold text-[#273c38]">{item.title}</span>
            {item.detail ? <span className="min-w-0 flex-1 text-[#48534f]">{item.detail}</span> : <span className="flex-1" />}
            {item.note ? <span className="text-xs text-[#646c68]">{item.note}</span> : null}
          </Link>)}
        </div>)}
      </div>
      <div aria-live="polite" className="px-2 text-xs leading-5 text-[#646c68]">
        {query.length < 2 && <p className="py-2">{t.hint}{saved.length ? "" : " " + t.noSaved}</p>}
        {query.length < 2 && saved.length > 8 && <Link href="/course" onClick={onClose} className="inline-block pb-2 font-semibold text-[#a34a39] hover:underline">{t.allSaved}</Link>}
        {searching && <p className="py-2">{t.searching}</p>}
        {query.length >= 2 && !searching && !items.length && <p className="py-2">{t.none.replace("{q}", query)}</p>}
        {wantNames && names.found?.more && <p className="py-2">{t.more}</p>}
      </div>
    </div>
    <p aria-hidden="true" className="hidden border-t border-[#e7e4dc] px-4 py-2 text-[11px] text-[#646c68] sm:block">{t.keys}</p>
  </dialog>;
}
