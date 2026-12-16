import Link from "next/link";

type IconType = React.ComponentType<{ size?: number; "aria-hidden"?: boolean | "true" }>;

export function QuickLinks({ links }: { links: { href: string; label: string; icon?: IconType }[] }) {
  return <ul className="quick-links">
    {links.map(({ href, label, icon: Icon }) => <li key={href}>
      <Link href={href} className="quick-link">{Icon && <Icon size={20} aria-hidden="true" />}{label}</Link>
    </li>)}
  </ul>;
}
