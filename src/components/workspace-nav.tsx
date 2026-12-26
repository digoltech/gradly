"use client";

import { BellSimpleIcon as Bell } from "@phosphor-icons/react/dist/ssr/BellSimple";
import { ListChecksIcon as ClipboardList } from "@phosphor-icons/react/dist/ssr/ListChecks";
import { SquaresFourIcon as LayoutDashboard } from "@phosphor-icons/react/dist/ssr/SquaresFour";
import { ListIcon as Menu } from "@phosphor-icons/react/dist/ssr/List";
import { GearSixIcon as Settings } from "@phosphor-icons/react/dist/ssr/GearSix";
import { ShieldCheckIcon as ShieldCheck } from "@phosphor-icons/react/dist/ssr/ShieldCheck";
import { UsersThreeIcon as Users } from "@phosphor-icons/react/dist/ssr/UsersThree";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/ssr/CalendarDots";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/ssr/BookOpenText";
import { ChatsCircleIcon } from "@phosphor-icons/react/dist/ssr/ChatsCircle";
import { IdentificationCardIcon } from "@phosphor-icons/react/dist/ssr/IdentificationCard";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/classes";
import { roleTitles, type StaffRole } from "@/modules/auth/roles";

export function WorkspaceNav({
  roles,
  mobile = false,
}: {
  roles: StaffRole[];
  mobile?: boolean;
}) {
  const pathname = usePathname();
  const links = [
    ...roles.map((role) => ({
      href: `/${role}`,
      label: `${roleTitles[role]} overview`,
      icon: LayoutDashboard,
    })),
    ...(roles.includes("admin")
      ? [
          { href: "/admin/courses", label: "Courses", icon: BookOpenTextIcon },
          { href: "/admin/batches", label: "Batches", icon: Users },
          {
            href: "/admin/inquiries",
            label: "Inquiries",
            icon: ChatsCircleIcon,
          },
          {
            href: "/admin/applications",
            label: "Applications",
            icon: ClipboardList,
          },
          { href: "/admin/interns", label: "Intern directory", icon: Users },
          {
            href: "/admin/registration",
            label: "Registration settings",
            icon: IdentificationCardIcon,
          },
          { href: "/admin/staff", label: "Staff & access", icon: Users },
          { href: "/admin/settings", label: "Settings", icon: Settings },
          { href: "/admin/audit", label: "Audit log", icon: ClipboardList },
        ]
      : []),
    ...roles
      .filter((role) => role === "admin" || role === "mentor")
      .flatMap((role) => [
        {
          href: `/${role}/attendance`,
          label: "Attendance",
          icon: CalendarDotsIcon,
        },
        {
          href: `/${role}/assignments`,
          label: "Assignments",
          icon: ClipboardList,
        },
        {
          href: `/${role}/reviews`,
          label: "Assignment reviews",
          icon: ClipboardList,
        },
      ]),
    ...(roles.includes("management")
      ? [
          {
            href: "/management/interns",
            label: "Intern directory",
            icon: Users,
          },
        ]
      : []),
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/account/security", label: "Account security", icon: ShieldCheck },
  ];
  const nav = (
    <nav aria-label="Workspace navigation" className="grid gap-1">
      {links.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          title={label}
          aria-current={pathname === href ? "page" : undefined}
          className={cn(
            "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring",
            mobile ? "" : "justify-center xl:justify-start",
            pathname === href
              ? "bg-primary text-primary-foreground"
              : "text-foreground hover:bg-muted",
          )}
        >
          <Icon aria-hidden="true" size={19} className="shrink-0" />
          <span className={mobile ? undefined : "sr-only xl:not-sr-only"}>
            {label}
          </span>
        </Link>
      ))}
    </nav>
  );

  if (!mobile) return nav;
  return (
    <details className="relative md:hidden" key={pathname}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-sm font-medium hover:bg-muted">
        <Menu aria-hidden="true" size={21} />{" "}
        <span className="sr-only">Open workspace navigation</span>
      </summary>
      <div className="absolute left-0 top-12 z-10 w-61 rounded-lg border border-border bg-card p-2 shadow-lg">
        {nav}
      </div>
    </details>
  );
}
