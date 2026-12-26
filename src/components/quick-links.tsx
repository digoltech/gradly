import Link from "next/link";

type IconType = React.ComponentType<{
  size?: number;
  weight?: "regular" | "duotone";
  "aria-hidden"?: boolean | "true";
}>;

export function QuickLinks({
  links,
}: {
  links: { href: string; label: string; icon?: IconType }[];
}) {
  return (
    <ul className="quick-links">
      {links.map(({ href, label, icon: Icon }) => (
        <li key={href}>
          <Link href={href} className="quick-link">
            {Icon && (
              <span className="quick-link-icon" aria-hidden="true">
                <Icon size={18} weight="duotone" aria-hidden="true" />
              </span>
            )}
            <span className="truncate">{label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
