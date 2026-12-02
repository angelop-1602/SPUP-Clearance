export const STAFF_DESTINATIONS = {
  admin: "/admin",
  duplicates: "/admin/duplicates",
  coordinator: "/coordinators",
} as const;

export type StaffDestination = keyof typeof STAFF_DESTINATIONS;
export const STAFF_DESTINATION_COOKIE = "clearance-sign-in-area";

export function resolveStaffDestination(value: string | null): StaffDestination {
  return value === "coordinator" || value === "duplicates" ? value : "admin";
}
