import type { ReactNode } from "react";

/**
 * WS1 P1-4 (VS-MOTION-03): keeps a button's width fixed across an idle/busy
 * label swap. Both labels share one grid cell; the inactive one is a sizer
 * with `visibility: hidden` + `aria-hidden`, so the accessible name and the
 * contrast checks only ever see the active label. No new text is introduced:
 * callers pass labels that already exist in the app.
 */
export function BusyLabel({
  busy,
  idle,
  active,
}: {
  busy: boolean;
  idle: ReactNode;
  active: ReactNode;
}) {
  return (
    <span className="busy-label">
      <span aria-hidden={busy ? "true" : undefined}>{idle}</span>
      <span aria-hidden={busy ? undefined : "true"}>{active}</span>
    </span>
  );
}

/**
 * WS1 P1-4 (VS-MOTION-04, VS-A11Y-04): pure-CSS loading placeholder. Zero
 * text, hidden from assistive tech; the surrounding region carries
 * `aria-busy="true"`. Fills stay >= 3:1 against --surface (see styles.css).
 */
export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <span className="skeleton-stack" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="skeleton-bar" data-skeleton="" aria-hidden="true" />
      ))}
    </span>
  );
}

/** Busy region wrapper: an opaque --surface panel announcing aria-busy. */
export function SkeletonRegion({
  lines = 3,
  className = "",
}: {
  lines?: number;
  className?: string;
}) {
  return (
    <div className={`async-pending ${className}`.trim()} aria-busy="true">
      <Skeleton lines={lines} />
    </div>
  );
}
