import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "UMD GPA calculator · TerpPlan",
  description: "Work out your semester and cumulative GPA with UMD's grade values, and see what grades you still need to reach a target.",
  alternates: { canonical: "/gpa" },
};

export default function GpaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
