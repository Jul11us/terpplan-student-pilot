import { clock24, meetingMinutes as minutes } from "@/lib/meeting-time";
type Language = "en" | "zh";

export function displayClock(value: number, language: Language = "en") {
  if (language === "zh") return clock24(value);
  const hour = Math.floor(value / 60);
  return (hour % 12 || 12) + ":" + String(value % 60).padStart(2, "0") + (hour < 12 ? "am" : "pm");
}

// Hour lines on the timetable: "9am", "12pm". Short enough not to be cut off when text is enlarged.
export function rangeTime(raw: string, language: Language) {
  const value = minutes(raw);
  return value === null ? raw : displayClock(value, language);
}

export function hourLabel(value: number, language: Language) {
  if (language === "zh") return clock24(value);
  const hour = Math.floor(value / 60);
  return (hour % 12 || 12) + (hour < 12 || hour === 24 ? "am" : "pm");
}
