import Link from "next/link";
import type { ReactNode } from "react";

const icons = {
  calendar: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2",
  search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15 15l6 6",
  bell: "M6 10a6 6 0 0 1 12 0c0 6 2 6 2 8H4c0-2 2-2 2-8ZM10 21h4M12 2v2",
  audit: "M6 3h12q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V5q0-2 2-2ZM8 8h8m-8 6 3 3 5-5",
  cap: "M2 9 12 4 22 9 12 14ZM6 11v5q6 5 12 0v-5m4-2v7",
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  layers: "M2 7 12 2 22 7 12 12ZM2 12l10 5 10-5M2 17l10 5 10-5",
  people: "M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 20a8 6 0 0 1 16 0M17 5q6 3 0 6m2 4q3 1 3 5",
  chart: "M4 20V12m8 8V4m8 16V8",
  file: "M5 2h9l5 5v15H5ZM14 2v6h5M12 11v7m-3-3 3 3 3-3",
};

export function ToolIcon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>;
}

export function ToolHeading({ icon, label, title, children, action }: {
  icon: keyof typeof icons;
  label: string;
  title: string;
  children?: ReactNode;
  action?: [string, string];
}) {
  return <div className="tool-heading">
    <div>
      <p className="tool-label"><ToolIcon name={icon} />{label}</p>
      <h1>{title}</h1>
      {children && <div className="tool-description">{children}</div>}
    </div>
    {action && <Link className="tool-shortcut" href={action[0]}>{action[1]}</Link>}
  </div>;
}
