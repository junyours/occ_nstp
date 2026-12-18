export interface AttendanceClass {
  id: number | string;
  name: string;
  component_type: string;
  section?: string | null;
  status?: string;
}

const COMPONENTS = ["cwts", "rotc", "lts"];

/** A class controls its attendance audience; a profile component does not. */
export function attendanceClassComponent(
  assignedClass: AttendanceClass,
  selectedComponent = "",
): string {
  const component = assignedClass.component_type === "all"
    ? selectedComponent
    : assignedClass.component_type;
  return COMPONENTS.includes(component) ? component : "";
}

export function attendanceClassSection(assignedClass: AttendanceClass): string {
  const section = assignedClass.section?.trim();
  if (section) return section;
  return assignedClass.name
    .replace(/^Section\s+/i, "")
    .replace(/\s*-\s*\d{4}\s*-\s*\d{4}\s*$/, "")
    .trim();
}
