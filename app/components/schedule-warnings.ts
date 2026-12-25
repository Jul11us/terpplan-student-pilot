import { gpaTimeoutText } from "@/app/components/schedule-tools";
import type { Language } from "@/app/components/schedule-copy";
import { formatSeatReadTime } from "@/lib/seat-time";

// Mirrors PlanWarning in lib/planner.ts.
export type PlanWarning = { code: string; courseId?: string; sectionId?: string; count?: number; checkedAt?: string };

export function warningText(warning: PlanWarning, language: Language) {
  if (warning.code === "gpaLookupTimedOut") return gpaTimeoutText(language);
  const course = warning.courseId ?? "";
  const count = warning.count ?? 0;
  if (language === "zh") {
    switch (warning.code) {
      case "courseNotFound": return course + " 在本学期找不到。";
      case "noSectionsListed": return course + " 本学期没有开设班次。";
      case "sectionsSkipped": return course + "：有 " + count + " 个班次因课程数据缺少可用的班号而未纳入排课。";
      case "noValidSections": return course + " 本学期没有可用班号的班次。";
      case "courseLoadFailed": return course + " 加载失败，已从方案中略去。";
      case "earlierReading": return course + "：Testudo 暂时没有响应，这里用的是 " + (formatSeatReadTime(warning.checkedAt, "zh") || "之前") + " 读到的数据，余位可能已经变了。";
      case "ratingsLimited": return "有 " + count + " 位老师这次没查到评分，按教师评分的排序仅供参考。";
      case "noEligibleSections": return course + " 没有符合当前排课偏好的班次。";
      case "noSelectedInstructors": return course + " 本学期没有你选中的老师开的班次。";
      case "pinnedSectionUnavailable": return (warning.sectionId ?? course) + " 已不在本学期班次列表中，请重新指定。";
      case "pinnedSectionPreferenceConflict": return "你指定的 " + (warning.sectionId ?? course) + " 和你的日期或时间偏好冲突。请调整偏好或指定其他班次。";
      case "allSectionsExcluded": return course + " 的所有班次均被排除，请重新纳入至少一个班次。";
      case "someCoursesOmitted": return "部分课程无法排入，方案只包含有可选班次的课程。";
      case "noConflictFree": return "这些课程找不到没有时间冲突的组合。";
      case "searchLimit": return "搜索达到了安全上限。结果是已找到的最佳方案，但不保证是完整排名。";
      case "allOptionsFull": return "每个方案都至少包含一个已满的班次。可以关注这些班次的余位，或换其他课程。";
      case "tbaTimes": return "部分班次的上课时间待定或不完整，方案中可能仍有未能核实的时间冲突。";
    }
  }
  switch (warning.code) {
    case "courseNotFound": return course + " was not found for this term.";
    case "noSectionsListed": return course + " has no sections listed for this term.";
    case "sectionsSkipped": return course + ": " + count + (count === 1 ? " section was" : " sections were") + " left out because the course data did not include a usable section number.";
    case "noValidSections": return course + " has no sections with valid section IDs for this term.";
    case "courseLoadFailed": return course + " could not be loaded. It was left out of the options.";
    case "earlierReading": return course + ": Testudo is not responding right now, so this uses data read " + (formatSeatReadTime(warning.checkedAt, "en") || "earlier") + ". Seats may have changed since.";
    case "ratingsLimited": return count + (count === 1 ? " instructor's rating" : " instructors' ratings") + " couldn't be loaded this time, so rating-based ordering is approximate.";
    case "noEligibleSections": return course + " has no sections that satisfy the selected schedule preferences.";
    case "noSelectedInstructors": return course + " has no sections taught by the instructors you kept.";
    case "pinnedSectionUnavailable": return (warning.sectionId ?? course) + " is no longer listed for this term. Choose another required section.";
    case "pinnedSectionPreferenceConflict": return "Your required section " + (warning.sectionId ?? course) + " conflicts with your day or time preferences. Adjust your preferences or choose another section.";
    case "allSectionsExcluded": return "All sections of " + course + " are excluded. Allow at least one section.";
    case "someCoursesOmitted": return "Some requested courses could not be included; the options cover only courses with eligible sections.";
    case "noConflictFree": return "No conflict-free combination was found for these courses.";
    case "searchLimit": return "The search reached its safety limit. Results are the best options found, not a proven complete ranking.";
    case "allOptionsFull": return "Every option includes at least one full section. Watch those sections or try different courses.";
    case "tbaTimes": return "Some selected sections have TBA or incomplete meeting times; the schedule may still contain an unverified conflict.";
    default: return language === "zh" ? "排课时出现了一个问题。" : "Something needs attention in this schedule.";
  }
}
