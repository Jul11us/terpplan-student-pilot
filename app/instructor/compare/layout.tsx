import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Compare UMD instructors · TerpPlan",
  description: "Put two to four UMD instructors side by side: PlanetTerp ratings, the average GPA and grades they give, withdrawal rates, and what students keep saying.",
  alternates: { canonical: "/instructor/compare" },
};

export default function CompareInstructorsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
