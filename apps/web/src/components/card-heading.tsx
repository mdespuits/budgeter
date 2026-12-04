import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export type Tone = "blue" | "orange" | "green" | "yellow" | "red" | "teal";

/** Solid tiles with a white icon; yellow is too light for white, so it gets dark ink. */
export const TONES: Record<Tone, string> = {
  blue: "bg-tone-blue text-white",
  orange: "bg-tone-orange text-white",
  green: "bg-tone-green text-white",
  yellow: "bg-tone-yellow text-tone-ink",
  red: "bg-tone-red text-white",
  teal: "bg-tone-teal text-white",
};

export function CardHeading({
  icon: Icon,
  title,
  tone = "blue",
  children,
}: {
  icon: LucideIcon;
  tone?: Tone;
  title: string;
  /** Shown at the right end. */
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-9 items-center gap-3">
      <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>
        <Icon className="size-4" aria-hidden />
      </span>
      <h2 className="mr-auto font-display text-base font-semibold">{title}</h2>
      {children}
    </div>
  );
}
