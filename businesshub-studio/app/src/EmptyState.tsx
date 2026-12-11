import type { ReactNode } from "react";

// WS1 slice 10 (P1-3): one shared anatomy for every empty state.
// Slots in DOM order: optional icon badge → required title → optional
// guidance <p> → optional action → optional extra. No whitespace text nodes
// are emitted between slots, and the icon is a pure stroke SVG (no text
// nodes, no glyphs), so element.textContent is exactly the concatenation of
// the slot texts (byte-identical to the pre-P1-3 markup).
// Kept out of App.tsx on purpose: features.tsx / cloudFeatures.tsx import it
// without creating a circular import. Icon paths mirror App.tsx's <Icon>.

const ICON_PATHS = {
  package: (
    <>
      <path d="m21 8-9 5-9-5 9-5 9 5Z" />
      <path d="M3 8v8l9 5 9-5V8" />
      <path d="M12 13v8" />
      <path d="m7.5 10.5 9-5" />
    </>
  ),
  layers: (
    <>
      <path d="m12 2 9 5-9 5-9-5 9-5Z" />
      <path d="m3 12 9 5 9-5" />
      <path d="m3 17 9 5 9-5" />
    </>
  ),
  repeat: (
    <>
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11V9a3 3 0 0 1 3-3h15" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v2a3 3 0 0 1-3 3H3" />
    </>
  ),
} as const;

export type EmptyStateIcon = keyof typeof ICON_PATHS;

export type EmptyStateProps = {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  extra?: ReactNode;
  /** 40×40 badge with a 20×20 stroke icon; required on main cards/tables (VS-COPY-04). */
  icon?: EmptyStateIcon;
  /** Caller classes such as health-empty, run-empty, kanban-empty. */
  className?: string;
  /** Rails, columns and cards: drops the 250px min-height and 30px padding. */
  compact?: boolean;
  testId?: string;
};

export function EmptyState({
  title,
  description,
  action,
  extra,
  icon,
  className,
  compact = false,
  testId,
}: EmptyStateProps) {
  const classes = ["empty-state", compact ? "empty-state-compact" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div role="status" data-empty-state="" className={classes} data-testid={testId}>
      {icon !== undefined && (
        <span className="empty-state-icon" aria-hidden="true">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {ICON_PATHS[icon]}
          </svg>
        </span>
      )}
      <strong className="empty-state-title">{title}</strong>
      {description !== undefined && <p className="empty-state-description">{description}</p>}
      {action}
      {extra}
    </div>
  );
}
