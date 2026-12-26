"use client";

import { BellSimpleIcon as Bell } from "@phosphor-icons/react/dist/ssr/BellSimple";
import { CaretDownIcon as ChevronDown } from "@phosphor-icons/react/dist/ssr/CaretDown";
import { DotsThreeOutlineIcon as More } from "@phosphor-icons/react/dist/ssr/DotsThreeOutline";
import { ListIcon as Menu } from "@phosphor-icons/react/dist/ssr/List";
import { MagnifyingGlassIcon as Search } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { SidebarSimpleIcon as Sidebar } from "@phosphor-icons/react/dist/ssr/SidebarSimple";
import { XIcon as X } from "@phosphor-icons/react/dist/ssr/X";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { cn } from "@/lib/classes";
import { roleTitles, type StaffRole } from "@/modules/auth/roles";
import { SignOut } from "@/modules/auth/sign-out";
import { Brand } from "./brand";
import {
  accountLinks,
  allDestinations,
  internPersonal,
  internPrimary,
  navigation,
  type Destination,
  type NavGroup,
} from "./nav-config";
import { ThemeToggle } from "./theme";
import { Button } from "./ui/button";

const sidebarPreference = "gradmy-sidebar-collapsed";
let sidebarFallback = "";

/** "" means no stored choice yet, so the role default applies. */
function readSidebar() {
  try {
    return window.localStorage.getItem(sidebarPreference) ?? "";
  } catch {
    return sidebarFallback;
  }
}

function subscribeSidebar(update: () => void) {
  window.addEventListener(sidebarPreference, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(sidebarPreference, update);
    window.removeEventListener("storage", update);
  };
}

function setSidebar(collapsed: boolean) {
  sidebarFallback = String(collapsed);
  try {
    window.localStorage.setItem(sidebarPreference, String(collapsed));
  } catch {
    // The in-memory preference also works when storage is disabled.
  }
  window.dispatchEvent(new Event(sidebarPreference));
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    (
      (parts[0]?.[0] ?? "") +
      (parts.length > 1 ? parts[parts.length - 1][0] : "")
    ).toUpperCase() || "?"
  );
}

function activeHref(links: Destination[], pathname: string) {
  return links
    .filter(
      (link) => pathname === link.href || pathname.startsWith(`${link.href}/`),
    )
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

export function WorkspaceShell({
  name,
  email,
  roles,
  intern = false,
  children,
}: {
  name: string;
  email: string;
  roles: StaffRole[];
  intern?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const stored = useSyncExternalStore(subscribeSidebar, readSidebar, () => "");
  // Interns get the brand kit's icon rail by default; staff start with labels because they have more destinations.
  const collapsed = stored ? stored === "true" : intern;
  const drawer = useRef<HTMLDialogElement>(null);
  const groups = navigation(roles, intern);
  const searchLinks = allDestinations(groups, intern);
  const active = activeHref(searchLinks, pathname);
  const currentRole = roles.find(
    (role) => pathname === `/${role}` || pathname.startsWith(`/${role}/`),
  );
  const context = intern
    ? "Intern workspace"
    : currentRole
      ? `${roleTitles[currentRole]} workspace`
      : "Workspace";
  const home = intern ? "/intern" : "/workspace";
  const closeDrawer = () => drawer.current?.close();
  const sheet = useRef<HTMLDialogElement>(null);
  const closeSheet = () => sheet.current?.close();
  // The intern "More" sheet lists every page that is not in the bottom bar: the sidebar's
  // "More" section, then the personal pages and account security.
  const moreLinks = intern
    ? [
        ...groups.flatMap((group) =>
          group.sections.flatMap((section) =>
            section.id === "intern-more" ? section.links : [],
          ),
        ),
        ...internPersonal,
        accountLinks[1],
      ]
    : [];

  return (
    <div className="workspace-shell" data-collapsed={collapsed}>
      <aside
        id="workspace-sidebar"
        className="workspace-sidebar"
        aria-label="Sidebar"
      >
        <div
          className={cn("workspace-brand", collapsed && "justify-center px-0")}
        >
          <Brand compact={collapsed} href={home} />
        </div>
        <div className="workspace-sidebar-scroll">
          <WorkspaceNav groups={groups} active={active} compact={collapsed} />
        </div>
        <div
          className={cn(
            "workspace-sidebar-foot",
            collapsed && "justify-center",
          )}
        >
          <Button
            variant="ghost"
            className="w-11 px-0"
            aria-controls="workspace-sidebar"
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setSidebar(!collapsed)}
          >
            <Sidebar size={20} aria-hidden="true" />
          </Button>
        </div>
      </aside>
      <dialog
        ref={drawer}
        aria-label="Workspace navigation"
        className="workspace-drawer"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDrawer();
        }}
      >
        <div className="workspace-drawer-body">
          <div className="flex h-17 shrink-0 items-center justify-between border-b border-border px-4">
            <Brand href={home} />
            <Button
              variant="ghost"
              className="w-11 px-0"
              aria-label="Close navigation"
              onClick={closeDrawer}
            >
              <X size={20} aria-hidden="true" />
            </Button>
          </div>
          <div
            className="workspace-sidebar-scroll"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("a")) closeDrawer();
            }}
          >
            <WorkspaceNav groups={groups} active={active} compact={false} />
          </div>
        </div>
      </dialog>
      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="workspace-header">
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            <Button
              variant="ghost"
              className={cn("w-11 shrink-0 px-0 md:hidden", intern && "hidden")}
              aria-label="Open workspace navigation"
              aria-haspopup="dialog"
              onClick={() => drawer.current?.showModal()}
            >
              <Menu size={22} aria-hidden="true" />
              <span className="sr-only">Open workspace navigation</span>
            </Button>
            <span className="md:hidden">
              <Brand href={home} />
            </span>
            <span className="hidden truncate text-sm font-semibold text-muted-foreground md:inline">
              {context}
            </span>
          </div>
          <WorkspaceSearch key={pathname} links={searchLinks} />
          <div className="flex shrink-0 items-center gap-1">
            <Button asChild variant="ghost" className="w-11 px-0">
              <Link
                href={intern ? "/intern/notifications" : "/notifications"}
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell size={20} aria-hidden="true" />
              </Link>
            </Button>
            <ProfileMenu
              key={pathname}
              name={name}
              email={email}
              context={context}
              intern={intern}
            />
          </div>
        </header>
        <main id="main-content" className="workspace-content">
          {children}
        </main>
        {intern && (
          <nav aria-label="Quick navigation" className="workspace-bottom-nav">
            {internPrimary.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={active === href ? "page" : undefined}
              >
                <Icon
                  size={22}
                  weight={active === href ? "duotone" : "regular"}
                  aria-hidden="true"
                />
                <span>{label === "Assignments" ? "Tasks" : label}</span>
              </Link>
            ))}
            <button
              type="button"
              aria-haspopup="dialog"
              aria-current={
                moreLinks.some((link) => link.href === active)
                  ? "page"
                  : undefined
              }
              onClick={() => sheet.current?.showModal()}
            >
              <More size={22} aria-hidden="true" />
              <span>More</span>
            </button>
          </nav>
        )}
        {intern && (
          <dialog
            ref={sheet}
            aria-labelledby="more-sheet-title"
            className="more-sheet"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeSheet();
            }}
          >
            <div className="more-sheet-body">
              <span className="more-sheet-handle" aria-hidden="true" />
              <div className="flex items-center justify-between gap-3">
                <h2 id="more-sheet-title" className="text-base font-semibold">
                  More
                </h2>
                <Button
                  variant="ghost"
                  className="w-11 px-0"
                  aria-label="Close"
                  onClick={closeSheet}
                >
                  <X size={20} aria-hidden="true" />
                </Button>
              </div>
              <ul
                className="more-sheet-grid"
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest("a")) closeSheet();
                }}
              >
                {moreLinks.map(({ href, label, icon: Icon }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      className="more-sheet-link"
                      aria-current={active === href ? "page" : undefined}
                    >
                      <Icon
                        size={22}
                        weight={active === href ? "duotone" : "regular"}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </dialog>
        )}
      </div>
    </div>
  );
}

type Tip = { label: string; top: number; left: number } | null;

function WorkspaceNav({
  groups,
  active,
  compact,
}: {
  groups: NavGroup[];
  active?: string;
  compact: boolean;
}) {
  const multi = groups.length > 1;
  const [tip, setTip] = useState<Tip>(null);
  // The rail scrolls, so labels render as a fixed-position tooltip outside the scroll box (hover and keyboard focus).
  const show = compact
    ? (label: string, element: HTMLElement) => {
        const rect = element.getBoundingClientRect();
        setTip({
          label,
          top: rect.top + rect.height / 2,
          left: rect.right + 10,
        });
      }
    : undefined;
  return (
    <nav
      aria-label="Workspace navigation"
      className="grid content-start gap-4"
      onMouseLeave={() => setTip(null)}
      onBlur={() => setTip(null)}
    >
      {groups.map((group) => (
        <div key={group.id} className="grid gap-1">
          {multi && (
            <p className={cn("workspace-nav-group", compact && "sr-only")}>
              {group.title}
            </p>
          )}
          {group.sections.map((section, index) => {
            const containsActive = section.links.some(
              (link) => link.href === active,
            );
            return (
              <NavSectionBlock
                key={`${section.id}-${containsActive}`}
                section={section}
                active={active}
                compact={compact}
                initiallyOpen={containsActive || !section.title}
                divider={compact && index > 0}
                onTip={show}
              />
            );
          })}
        </div>
      ))}
      {compact && tip && (
        <span
          role="presentation"
          className="workspace-rail-tooltip"
          style={{ top: tip.top, left: tip.left }}
        >
          {tip.label}
        </span>
      )}
    </nav>
  );
}

function NavSectionBlock({
  section,
  active,
  compact,
  divider,
  initiallyOpen,
  onTip,
}: {
  section: NavGroup["sections"][number];
  active?: string;
  compact: boolean;
  divider: boolean;
  initiallyOpen: boolean;
  onTip?: (label: string, element: HTMLElement) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const expanded = compact || !section.title || open;
  return (
    <div className={cn("grid gap-0.5", divider && "workspace-nav-divider")}>
      {section.title && !compact && (
        <button
          type="button"
          className="workspace-nav-section"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <span>{section.title}</span>
          <ChevronDown
            size={14}
            aria-hidden="true"
            className={cn("transition-transform", !expanded && "-rotate-90")}
          />
        </button>
      )}
      <ul id={id} hidden={!expanded} className="grid gap-0.5">
        {section.links.map(({ href, label, ariaLabel, icon: Icon }) => {
          const current = active === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-label={ariaLabel ?? (compact ? label : undefined)}
                aria-current={current ? "page" : undefined}
                onMouseEnter={
                  onTip && ((event) => onTip(label, event.currentTarget))
                }
                onFocus={
                  onTip && ((event) => onTip(label, event.currentTarget))
                }
                className={cn(
                  "workspace-nav-link",
                  compact && "workspace-nav-link-compact",
                )}
              >
                <Icon
                  size={20}
                  weight={current ? "duotone" : "regular"}
                  aria-hidden="true"
                  className="shrink-0"
                />
                {!compact && <span className="truncate">{label}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function WorkspaceSearch({ links }: { links: Destination[] }) {
  const router = useRouter();
  const id = useId();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = links
    .filter(({ label, href }) =>
      terms.every((term) => `${label} ${href}`.toLowerCase().includes(term)),
    )
    .slice(0, 7);
  const open = focused && Boolean(query.trim());
  return (
    <form
      role="search"
      className="workspace-search"
      onSubmit={(event) => {
        event.preventDefault();
        if (matches[0] && query.trim()) {
          setFocused(false);
          setQuery("");
          router.push(matches[0].href);
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setFocused(false);
          event.currentTarget.querySelector("input")?.focus();
        }
        if (
          event.key === "ArrowDown" &&
          event.target instanceof HTMLInputElement &&
          open
        ) {
          event.preventDefault();
          event.currentTarget.querySelector("a")?.focus();
        }
      }}
    >
      <Search
        size={18}
        aria-hidden="true"
        className="shrink-0 text-muted-foreground"
      />
      <input
        type="search"
        aria-label="Search workspace pages"
        aria-controls={open ? id : undefined}
        placeholder="Search workspace"
        value={query}
        onFocus={() => setFocused(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setFocused(true);
        }}
      />
      {open && (
        <div className="workspace-popover inset-x-0" id={id}>
          {matches.length ? (
            matches.map(({ href, label, icon: Icon }) => (
              <Link
                className="workspace-menu-link"
                key={href}
                href={href}
                onClick={() => {
                  setFocused(false);
                  setQuery("");
                }}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </Link>
            ))
          ) : (
            <p role="status" className="p-3 text-sm text-muted-foreground">
              No pages found.
            </p>
          )}
        </div>
      )}
    </form>
  );
}

function ProfileMenu({
  name,
  email,
  context,
  intern,
}: {
  name: string;
  email: string;
  context: string;
  intern: boolean;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => menu.current?.removeAttribute("open");
  const links = intern
    ? [
        ...internPersonal.filter(
          (link) => link.href !== "/intern/notifications",
        ),
        accountLinks[1],
      ]
    : accountLinks;
  return (
    <details
      ref={menu}
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          close();
          menu.current?.querySelector("summary")?.focus();
        }
      }}
    >
      <summary className="workspace-profile">
        <span className="workspace-avatar" aria-hidden="true">
          {initials(name)}
        </span>
        <span className="hidden min-w-0 text-left lg:block">
          <span className="block max-w-36 truncate text-sm font-semibold">
            {name}
          </span>
          <span className="block text-xs text-muted-foreground">{context}</span>
        </span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className="hidden text-muted-foreground sm:block"
        />
        <span className="sr-only">Profile menu</span>
      </summary>
      <div className="workspace-popover right-0 w-64">
        <div className="mb-1 border-b border-border px-3 py-2">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{email}</p>
        </div>
        {links.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={close}
            className="workspace-menu-link"
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </Link>
        ))}
        <div className="mt-1 flex items-center justify-between border-t border-border pt-1">
          <SignOut />
          <ThemeToggle />
        </div>
      </div>
    </details>
  );
}
