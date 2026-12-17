import type { ReactNode } from "react";
import { actions, type Section, useApp } from "../../state/store";

const ICONS: Record<Section, ReactNode> = {
  library: (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <rect x="3.5" y="4" width="5" height="16" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <rect x="10" y="4" width="5" height="16" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M17 5.3l3.6 1-3.9 14.2-3.5-1" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  ),
  explore: (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  ),
  practice: (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M9 3.5h6l3.5 17h-13z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M12 16.5l4.5-9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="12" cy="16.5" r="1.4" fill="currentColor" />
    </svg>
  ),
  progress: (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M4 20h16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <rect x="5.5" y="12" width="3" height="6" rx="1" fill="currentColor" />
      <rect x="10.5" y="8" width="3" height="10" rx="1" fill="currentColor" />
      <rect x="15.5" y="4" width="3" height="14" rx="1" fill="currentColor" opacity="0.6" />
    </svg>
  ),
};

export const SECTIONS: { id: Section; label: string }[] = [
  { id: "library", label: "Library" },
  { id: "explore", label: "Explore" },
  { id: "practice", label: "Practice" },
  { id: "progress", label: "My Progress" },
];

/** The four primary sections. Top bar on wide screens, bottom bar on phones. */
export function SectionNav({ variant }: { variant: "top" | "bottom" }) {
  const section = useApp((s) => s.route.section);
  return (
    <nav className={`section-nav is-${variant}`} aria-label="Sections">
      {SECTIONS.map((s) => (
        <a
          key={s.id}
          href={`#/${s.id}`}
          className="section-link"
          aria-current={section === s.id ? "page" : undefined}
          onClick={(e) => {
            e.preventDefault();
            actions.navigate({ section: s.id, sub: "" });
            window.scrollTo({ top: 0 });
          }}
        >
          {ICONS[s.id]}
          <span>{s.label}</span>
        </a>
      ))}
    </nav>
  );
}

export interface SubPage {
  id: string;
  label: string;
}

/** Pages inside a section, as a scrollable row of chips. */
export function SubNav({ section, pages, label }: { section: Section; pages: SubPage[]; label: string }) {
  const sub = useApp((s) => s.route.sub);
  return (
    <nav className="subnav" aria-label={label}>
      {pages.map((p) => (
        <a
          key={p.id}
          href={`#/${section}/${p.id}`}
          className="subnav-link"
          aria-current={sub === p.id ? "page" : undefined}
          onClick={(e) => {
            e.preventDefault();
            if (actions.navigate({ section, sub: p.id })) window.scrollTo({ top: 0 });
          }}
        >
          {p.label}
        </a>
      ))}
    </nav>
  );
}
