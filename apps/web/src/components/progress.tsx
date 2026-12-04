import { Check, CircleAlert, Minus, TriangleAlert } from "lucide-react";
import type { SpendProgress, SpendStatus } from "@/lib/spend-progress";

const RADIUS = 18;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Share of the plan spent. The number in the middle carries it, not the color. */
export function ProgressRing({ progress }: { progress: SpendProgress }) {
  const { percent, share, status } = progress;
  const text = percent === null ? "–" : percent > 999 ? ">999%" : `${percent}%`;
  return (
    <span className="relative grid size-12 shrink-0 place-items-center">
      <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="22" cy="22" r={RADIUS} fill="none" stroke="var(--muted)" strokeWidth="4" />
        {share > 0 && (
          <circle
            cx="22"
            cy="22"
            r={RADIUS}
            fill="none"
            stroke={status === "over" ? "var(--destructive)" : "var(--brand)"}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - share)}
          />
        )}
      </svg>
      <span className="relative text-[10px] font-semibold tabular-nums">{text}</span>
    </span>
  );
}

const STATUS = {
  "on-track": { label: "On track", icon: Check, className: "bg-good/12 text-good" },
  "nearly-spent": {
    label: "Almost spent",
    icon: CircleAlert,
    className: "bg-warning/15 text-warning",
  },
  over: {
    label: "Over budget",
    icon: TriangleAlert,
    className: "bg-destructive/10 text-destructive",
  },
  unplanned: { label: "No plan", icon: Minus, className: "bg-muted text-muted-foreground" },
} satisfies Record<SpendStatus, unknown>;

/** Always an icon and words, so the status never rests on color alone. */
export function StatusPill({ status }: { status: SpendStatus }) {
  const { label, icon: Icon, className } = STATUS[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${className}`}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}
