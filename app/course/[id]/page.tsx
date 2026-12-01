import type { Metadata } from "next";
import { coursePage } from "@/lib/course-page";
import { DEFAULT_TERM } from "@/lib/umd";
import { CourseView } from "./course-view";

type Params = { params: Promise<{ id: string }> };

// One page per course in the bundled catalogs, rendered from them on the server so it reads (and is found
// by a search engine) without waiting for any upstream. Who teaches it and its grades are filled in after.
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const course = coursePage(decodeURIComponent((await params).id));
  if (!course) return { title: "Course not found · TerpPlan", robots: { index: false, follow: true } };
  const title = `${course.id} ${course.title} · TerpPlan`;
  const description = `${course.id} ${course.title} at UMD: ${course.credits ? `${course.credits} credit${course.credits === "1" ? "" : "s"}, ` : ""}prerequisites, the courses it unlocks, who teaches it, the grades they give and how fast it fills.`;
  const url = `/course/${course.id}`;
  // openGraph and twitter replace the layout's whole entry, so the site image is named again.
  return {
    title, description, alternates: { canonical: url },
    openGraph: { type: "website", url, siteName: "TerpPlan", title, description, locale: "en_US", images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "TerpPlan" }] },
    twitter: { card: "summary_large_image", title, description, images: ["/og-image.png"] },
  };
}

export default async function CoursePage({ params }: Params) {
  const id = decodeURIComponent((await params).id);
  const course = coursePage(id);
  // Live seats and the seat watch are for the term being registered for, when it lists the course.
  return <CourseView course={course} asked={id.slice(0, 20)} seatTerm={course?.terms.includes(DEFAULT_TERM) ? DEFAULT_TERM : null} />;
}
