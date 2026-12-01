import data from "@/data/hard-courses.json";
import { catalogCourses } from "@/lib/course-catalog";
import { rankHardCourses, type HardCourseData } from "@/lib/hard-courses";
import { HardCoursesList } from "@/app/components/hard-courses-list";

// Ranked on the server so the page ships only the list, not the whole seat file. Credits come from the
// bundled catalogs there too; a course neither of them lists (no longer offered) has none to show.
const catalog = catalogCourses().byId;
const ranked = rankHardCourses(data as HardCourseData).slice(0, 500).map((course) => ({ ...course, credits: catalog.get(course.id)?.credits ?? null }));

export default function HardCoursesPage() {
  return <HardCoursesList courses={ranked} terms={(data as HardCourseData).terms} builtAt={(data as HardCourseData).builtAt} />;
}
