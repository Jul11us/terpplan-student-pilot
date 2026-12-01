import { catalogCourses } from "@/lib/course-catalog";
import { countSharers, getPopularCourses } from "@/lib/history-db";
import { getCourse } from "@/lib/umd";

// Until a few people share, the list would show one person's plan: it waits for five, and a course is
// listed once it is in two plans.
const MIN_SHARERS = 5;
const MIN_PLANS = 2;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const term = url.searchParams.get("term") ?? "";
  const rawLimit = url.searchParams.get("limit") ?? "20";
  if (!/^\d+$/.test(rawLimit) || Number(rawLimit) < 1 || Number(rawLimit) > 50) return Response.json({ error: "Limit must be between 1 and 50." }, { status: 400 });
  const limit = Number(rawLimit);

  if (!/^\d{6}$/.test(term)) {
    return Response.json({ error: "Choose a valid term." }, { status: 400 });
  }

  try {
    const [popular, sharers] = await Promise.all([getPopularCourses(term, limit), countSharers(term)]);
    if (sharers < MIN_SHARERS) return Response.json({ term, courses: [], sharers });

    // Enrich with course titles, and credits from the bundled catalogs
    const catalog = catalogCourses().byId;
    const enriched = await Promise.all(
      popular.filter((item) => item.activeCount >= MIN_PLANS).map(async (item) => {
        try {
          const courseData = await getCourse(item.courseId, term);
          const courseName = courseData?.course && typeof courseData.course === 'object' && 'name' in courseData.course
            ? String(courseData.course.name)
            : item.courseId;
          return { ...item, courseTitle: courseName, credits: catalog.get(item.courseId)?.credits ?? null };
        } catch {
          return { ...item, courseTitle: catalog.get(item.courseId)?.name ?? item.courseId, credits: catalog.get(item.courseId)?.credits ?? null };
        }
      }),
    );

    return Response.json({ term, courses: enriched, sharers });
  } catch (error) {
    console.error("Popular courses error:", error);
    return Response.json({ error: "Popular courses could not be loaded. Try again shortly." }, { status: 503 });
  }
}
