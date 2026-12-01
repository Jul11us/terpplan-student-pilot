import type { Metadata } from "next";
import { CourseView } from "./[id]/course-view";

export const metadata: Metadata = {
  title: "UMD course lookup · TerpPlan",
  description: "Look up any UMD course: credits, prerequisites, the courses it unlocks, who teaches it, the grades they give and how fast it fills.",
  alternates: { canonical: "/course" },
};

// No course chosen: just the lookup box.
export default function CourseIndexPage() {
  return <CourseView course={null} asked="" />;
}
