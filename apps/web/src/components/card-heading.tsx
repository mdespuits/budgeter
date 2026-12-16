import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Kept until the bank-sync branch merges, which still passes `tone`. It no longer changes anything. */
export type Tone = "blue" | "orange" | "green" | "yellow" | "red" | "teal";

/** A plain section title. The icon is small and muted: color is kept for money. */
export function CardHeading({
  icon: Icon,
  title,
  children,
}: {
  icon?: LucideIcon;
  /** Ignored. */
  tone?: Tone;
  title: string;
  /** Shown at the right end. */
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-8 items-center gap-2">
      {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
      <h2 className="mr-auto text-base font-semibold">{title}</h2>
      {children}
    </div>
  );
}
