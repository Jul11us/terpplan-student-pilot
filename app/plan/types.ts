// Shapes used by the planning page.
import type { CourseRequirement } from "@/app/components/course-requirements";
import type { ProfessorSummary } from "@/lib/planetterp";
import type { SavedPlanCourse } from "@/lib/saved-state";

export type Course = { course_id: string; name: string; department?: string; credits?: string; ge?: string[][] };
export type Meeting = { days?: string | null; start_time?: string | null; end_time?: string | null; building?: string | null; room?: string | null };
export type Section = {
  section_id?: string;
  number?: string;
  seats?: string | number | null;
  open_seats?: string | number | null;
  waitlist?: string | number | null;
  holdfile?: string | number | null;
  instructors?: string[];
  meetings?: Meeting[];
};
export type Watch = {
  courseId: string;
  courseTitle: string;
  term: string;
  sectionId: string;
  meetings: Meeting[];
  instructors: string[];
  seats: number | null;
  openSeats: number | null;
  waitlist: number | null;
  status: string;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
};
// instructors: the instructors whose sections may be scheduled; undefined means all of them.
export type PlanCourse = SavedPlanCourse;
// Shapes of the JSON bodies returned by this app's /api routes.
export type ApiError = { error?: string; code?: string };
export type WatchesPayload = ApiError & { authenticated?: boolean; watches?: Watch[] };
export type TermsPayload = { terms?: string[]; defaultTerm?: string };
export type SearchPayload = ApiError & { results?: Course[] };
export type CoursePayload = ApiError & { sections?: Section[]; seatCheckedAt?: string; late?: boolean; course?: { credits?: unknown; max_credits?: unknown; requirements?: CourseRequirement[]; description?: string | null; genEdGroups?: string[][] } };
export type RatingsPayload = { ratings?: Record<string, ProfessorSummary> };
export type CheckPayload = ApiError & { watches?: Watch[]; alerts?: { courseId: string; sectionId: string }[] };
