export const staffRoles = ["admin", "mentor", "management"] as const;
export type StaffRole = (typeof staffRoles)[number];
export type Workspace = "intern" | StaffRole;

export const roleTitles: Record<Workspace, string> = {
  admin: "Admin",
  mentor: "Mentor",
  management: "Management",
  intern: "Intern",
};

export const permissions = [
  "staff:manage",
  "settings:manage",
  "audit:read",
] as const;
export type Permission = (typeof permissions)[number];

export function hasPermission(
  roles: readonly StaffRole[],
  permission: Permission,
) {
  return roles.includes("admin") && permissions.includes(permission);
}

export function canAccessWorkspace(
  roles: readonly StaffRole[],
  workspace: Workspace,
) {
  return workspace !== "intern" && roles.includes(workspace);
}

export function workspacePath(roles: readonly StaffRole[]) {
  const role = staffRoles.find((candidate) => roles.includes(candidate));
  return role ? `/${role}` : "/application/status";
}
