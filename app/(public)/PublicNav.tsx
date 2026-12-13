"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/about", label: "About" },
  { href: "/calendar", label: "Calendar" },
  { href: "/news", label: "News" },
  { href: "/join", label: "Join" },
];

export function PublicNav() {
  const path = usePathname();
  const on = (href: string) => path === href || path.startsWith(`${href}/`);
  return (
    <nav className="pub__nav" aria-label="Club">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className="pub__link" aria-current={on(l.href) ? "page" : undefined}>{l.label}</Link>
      ))}
      <Link href="/donate" className="rq-btn rq-btn--sm pub__donate" aria-current={on("/donate") ? "page" : undefined}>Donate</Link>
    </nav>
  );
}
