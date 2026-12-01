// How instructor names are compared. Kept apart from lib/planetterp so pages can use it without bundling
// the rating index that file loads.

export function normalizeProfessorName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

export function isInstructorTba(value: string) {
  const normalized = value.trim().replace(/^instructor:\s*/i, "").replace(/\s+/g, " ").toUpperCase().replace(/\.$/, "");
  return ["TBA", "T.B.A", "TO BE ANNOUNCED", "TO BE ARRANGED"].includes(normalized);
}
