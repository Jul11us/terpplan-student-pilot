"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SiteSearch } from "@/app/components/site-search";
import { openFeedback } from "@/lib/feedback";

type Language = "en" | "zh";
export type SitePage = "plan" | "roadmap" | "audit" | "minor" | "hard" | "compare" | "rooms" | "week" | "gpa";

const LINKS: Array<{ page: SitePage; href: string; label: Record<Language, string> }> = [
  { page: "plan", href: "/plan", label: { en: "Planner", zh: "排课" } },
  { page: "roadmap", href: "/roadmap", label: { en: "4-year plan", zh: "四年规划" } },
  { page: "audit", href: "/audit", label: { en: "Degree audit", zh: "学位审计" } },
  { page: "minor", href: "/minor", label: { en: "Minors", zh: "辅修 / 双专业" } },
  { page: "hard", href: "/hard-courses", label: { en: "Hardest courses", zh: "最难抢的课" } },
  { page: "compare", href: "/instructor/compare", label: { en: "Compare profs", zh: "教授对比" } },
  { page: "gpa", href: "/gpa", label: { en: "GPA calculator", zh: "GPA 计算器" } },
  { page: "rooms", href: "/rooms", label: { en: "Empty rooms", zh: "空教室" } },
  { page: "week", href: "/week", label: { en: "My week", zh: "我的一周" } },
];

const primary = ["plan", "roadmap", "audit", "week"];

export function SiteHeader({ language, onLanguage, current, wide = false, actions }: {
  language: Language;
  onLanguage: () => void;
  current?: SitePage;
  wide?: boolean;
  actions?: ReactNode;
}) {
  const zh = language === "zh";
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("focusin", dismiss);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const toolLink = (link: typeof LINKS[number], inMenu = false) =>
    <Link key={link.page} href={link.href} aria-current={current === link.page ? "page" : undefined}
      onClick={() => setOpen(false)} className={inMenu && primary.includes(link.page) ? "tp-mobile-only" : undefined}>
      {link.label[language]}
    </Link>;

  return <header className="tp-header">
    <div className={wide ? "tp-bar tp-wide" : "tp-bar"}>
      <Link href="/" className="tp-brand"><span aria-hidden="true">T</span>TerpPlan</Link>
      <nav aria-label={zh ? "TerpPlan 工具" : "TerpPlan tools"}>
        {LINKS.filter(link => primary.includes(link.page)).map(link => toolLink(link))}
        <div ref={menu} className="tp-menu">
          <button ref={trigger} type="button" aria-expanded={open} aria-controls={open ? "tp-tools" : undefined}
            onClick={() => setOpen(!open)} className="tp-trigger">
            <span>{zh ? "更多工具" : "More tools"}</span>
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m3 6 5 5 5-5" /></svg>
            <svg aria-hidden="true" width="21" height="21" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d={open ? "M4 4l12 12M16 4 4 16" : "M2 4h16M2 10h16M2 16h16"} /></svg>
            <span className="tp-mobile-only sr-only">{zh ? "导航菜单" : "Navigation menu"}</span>
          </button>
          {open && <div id="tp-tools">
            {LINKS.map(link => toolLink(link, true))}
            <Link href="/course" onClick={() => setOpen(false)}>{zh ? "收藏的课" : "Saved courses"}</Link>
            <Link href="/register" onClick={() => setOpen(false)}>{zh ? "选课清单" : "Registration checklist"}</Link>
            <button type="button" onClick={() => { setOpen(false); openFeedback({ kind: "idea" }); }}>{zh ? "反馈" : "Feedback"}</button>
          </div>}
        </div>
      </nav>
      <div className="tp-actions">
        <SiteSearch language={language} slash={current !== "plan"} />
        <button type="button" onClick={onLanguage} className="tp-language">
          <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" stroke="currentColor" fill="none" strokeWidth="1.4"><circle cx="10" cy="10" r="8" /><ellipse cx="10" cy="10" rx="3.5" ry="8" /><path d="M2 10h16" /></svg>
          {zh ? "English" : "中文"}
        </button>
      </div>
      {actions && <div className="tp-page-actions">{actions}</div>}
    </div>
  </header>;
}
