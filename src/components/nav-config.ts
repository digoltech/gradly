import { BellSimpleIcon } from "@phosphor-icons/react/dist/ssr/BellSimple";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/ssr/BookOpenText";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/ssr/CalendarDots";
import { CertificateIcon } from "@phosphor-icons/react/dist/ssr/Certificate";
import { ChartBarIcon } from "@phosphor-icons/react/dist/ssr/ChartBar";
import { ChartLineUpIcon } from "@phosphor-icons/react/dist/ssr/ChartLineUp";
import { ChatsCircleIcon } from "@phosphor-icons/react/dist/ssr/ChatsCircle";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { ExamIcon } from "@phosphor-icons/react/dist/ssr/Exam";
import { FileTextIcon } from "@phosphor-icons/react/dist/ssr/FileText";
import { FolderSimpleIcon } from "@phosphor-icons/react/dist/ssr/FolderSimple";
import { GearSixIcon } from "@phosphor-icons/react/dist/ssr/GearSix";
import { IdentificationBadgeIcon } from "@phosphor-icons/react/dist/ssr/IdentificationBadge";
import { IdentificationCardIcon } from "@phosphor-icons/react/dist/ssr/IdentificationCard";
import { KanbanIcon } from "@phosphor-icons/react/dist/ssr/Kanban";
import { ListChecksIcon } from "@phosphor-icons/react/dist/ssr/ListChecks";
import { MegaphoneIcon } from "@phosphor-icons/react/dist/ssr/Megaphone";
import { ShieldCheckIcon } from "@phosphor-icons/react/dist/ssr/ShieldCheck";
import { SquaresFourIcon } from "@phosphor-icons/react/dist/ssr/SquaresFour";
import { StudentIcon } from "@phosphor-icons/react/dist/ssr/Student";
import { UserCircleIcon } from "@phosphor-icons/react/dist/ssr/UserCircle";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/ssr/UsersThree";
import { roleTitles, type StaffRole } from "@/modules/auth/roles";

export type NavIcon = typeof SquaresFourIcon;
export type Destination = {
  href: string;
  label: string;
  icon: NavIcon;
  ariaLabel?: string;
};
/** A section is one collapsible block in the sidebar. A section without a title is always open. */
export type NavSection = { id: string; title?: string; links: Destination[] };
/** A group is one workspace (role). Multi-role staff see one group per role. */
export type NavGroup = { id: string; title: string; sections: NavSection[] };

/** Intern primary tabs, in the order of the brand kit's mobile bottom bar. */
export const internPrimary: Destination[] = [
  { href: "/intern", label: "Overview", icon: SquaresFourIcon },
  { href: "/intern/learning", label: "Learning", icon: BookOpenTextIcon },
  { href: "/intern/attendance", label: "Attendance", icon: CalendarDotsIcon },
  {
    href: "/intern/assignments",
    label: "Assignments",
    icon: ClipboardTextIcon,
  },
  { href: "/intern/projects", label: "Projects", icon: FolderSimpleIcon },
];
const internMore: Destination[] = [
  { href: "/intern/assessments", label: "Assessments", icon: ExamIcon },
  { href: "/intern/performance", label: "Performance", icon: ChartLineUpIcon },
  { href: "/intern/documents", label: "Documents", icon: FileTextIcon },
  { href: "/intern/completion", label: "Completion", icon: CertificateIcon },
];
/** Personal pages live in the profile menu instead of the sidebar. */
export const internPersonal: Destination[] = [
  { href: "/intern/profile", label: "My profile", icon: UserCircleIcon },
  { href: "/intern/onboarding", label: "Onboarding", icon: ListChecksIcon },
  {
    href: "/intern/enrollments",
    label: "Enrollments",
    icon: IdentificationBadgeIcon,
  },
  {
    href: "/intern/notifications",
    label: "Notifications",
    icon: BellSimpleIcon,
  },
];
export const accountLinks: Destination[] = [
  { href: "/notifications", label: "Notifications", icon: BellSimpleIcon },
  {
    href: "/account/security",
    label: "Account security",
    icon: ShieldCheckIcon,
  },
];

function staffSections(role: StaffRole): NavSection[] {
  const overview: NavSection = {
    id: `${role}-home`,
    links: [
      {
        href: `/${role}`,
        label: "Overview",
        icon: SquaresFourIcon,
        ariaLabel: `${roleTitles[role]} overview`,
      },
    ],
  };
  if (role === "management")
    return [
      overview,
      {
        id: "management-insights",
        title: "Insights",
        links: [
          {
            href: "/management/batches",
            label: "Batches",
            icon: UsersThreeIcon,
          },
          {
            href: "/management/interns",
            label: "Intern directory",
            icon: StudentIcon,
          },
          { href: "/management/projects", label: "Projects", icon: KanbanIcon },
          {
            href: "/management/performance",
            label: "Performance",
            icon: ChartLineUpIcon,
          },
          {
            href: "/management/inquiries",
            label: "Inquiries",
            icon: ChatsCircleIcon,
          },
          {
            href: "/management/mentors",
            label: "Mentor workload",
            icon: IdentificationCardIcon,
          },
          { href: "/management/reports", label: "Reports", icon: FileTextIcon },
        ],
      },
    ];
  const daily: NavSection = {
    id: `${role}-daily`,
    title: "Daily work",
    links: [
      {
        href: `/${role}/reviews`,
        label: "Assignment reviews",
        icon: ListChecksIcon,
      },
      {
        href: `/${role}/attendance`,
        label: "Attendance",
        icon: CalendarDotsIcon,
      },
      {
        href: `/${role}/assignments`,
        label: "Assignments",
        icon: ClipboardTextIcon,
      },
      { href: `/${role}/projects`, label: "Projects", icon: KanbanIcon },
      { href: `/${role}/assessments`, label: "Assessments", icon: ExamIcon },
    ],
  };
  const outcomes: NavSection = {
    id: `${role}-outcomes`,
    title: "Outcomes",
    links: [
      {
        href: `/${role}/performance`,
        label: "Performance",
        icon: ChartLineUpIcon,
      },
      {
        href: `/${role}/completion`,
        label: "Completion",
        icon: CertificateIcon,
      },
      {
        href: `/${role}/announcements`,
        label: "Announcements",
        icon: MegaphoneIcon,
      },
      { href: `/${role}/reports`, label: "Reports", icon: FileTextIcon },
    ],
  };
  if (role === "mentor") return [overview, daily, outcomes];
  return [
    overview,
    {
      id: "admin-admissions",
      title: "Admissions",
      links: [
        {
          href: "/admin/applications",
          label: "Applications",
          icon: ClipboardTextIcon,
        },
        { href: "/admin/inquiries", label: "Inquiries", icon: ChatsCircleIcon },
        {
          href: "/admin/registration",
          label: "Registration settings",
          icon: IdentificationCardIcon,
        },
      ],
    },
    {
      id: "admin-programs",
      title: "Programs",
      links: [
        { href: "/admin/courses", label: "Courses", icon: BookOpenTextIcon },
        { href: "/admin/batches", label: "Batches", icon: UsersThreeIcon },
        {
          href: "/admin/project-library",
          label: "Project library",
          icon: FolderSimpleIcon,
        },
      ],
    },
    daily,
    {
      id: "admin-people",
      title: "People",
      links: [
        {
          href: "/admin/interns",
          label: "Intern directory",
          icon: StudentIcon,
        },
        { href: "/admin/alumni", label: "Alumni", icon: StudentIcon },
        { href: "/admin/staff", label: "Staff & access", icon: UsersThreeIcon },
      ],
    },
    {
      ...outcomes,
      links: [
        ...outcomes.links,
        {
          href: "/admin/certificates",
          label: "Certificates",
          icon: CertificateIcon,
        },
        { href: "/admin/documents", label: "Documents", icon: FileTextIcon },
        { href: "/admin/analytics", label: "Analytics", icon: ChartBarIcon },
      ],
    },
    {
      id: "admin-system",
      title: "System",
      links: [
        { href: "/admin/settings", label: "Settings", icon: GearSixIcon },
        { href: "/admin/audit", label: "Audit log", icon: ShieldCheckIcon },
      ],
    },
  ];
}

export function navigation(roles: StaffRole[], intern: boolean): NavGroup[] {
  if (intern)
    return [
      {
        id: "intern",
        title: "Intern",
        sections: [
          { id: "intern-primary", links: internPrimary },
          { id: "intern-more", title: "More", links: internMore },
        ],
      },
    ];
  return roles.map((role) => ({
    id: role,
    title: roleTitles[role],
    sections: staffSections(role),
  }));
}

/** Every destination the user can reach, for search and active-state matching. */
export function allDestinations(
  groups: NavGroup[],
  intern: boolean,
): Destination[] {
  const multi = groups.length > 1;
  return groups
    .flatMap((group) =>
      group.sections.flatMap((section) =>
        section.links.map((link) => ({
          ...link,
          label: multi ? `${group.title} · ${link.label}` : link.label,
        })),
      ),
    )
    .concat(
      intern ? internPersonal : [],
      accountLinks.filter((link) => !intern || link.href !== "/notifications"),
    );
}
