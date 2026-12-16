import type { ReactNode } from "react";

export interface Figure {
  label: string;
  value: ReactNode;
}

/**
 * One figure leads and the rest sit in a quiet line under it, the way Rocket Money
 * leads with what's left to spend. Every figure keeps its words, so none relies on color.
 */
export function Headline({
  lead,
  rest,
  children,
}: {
  lead: Figure;
  rest: Figure[];
  /** Shown between the lead figure and the others, such as a bar. */
  children?: ReactNode;
}) {
  return (
    <section aria-label={lead.label} className="grid gap-3">
      <div className="grid gap-1">
        <span className="text-sm text-muted-foreground">{lead.label}</span>
        <span className="font-display text-4xl leading-none font-semibold tracking-tight sm:text-5xl">
          {lead.value}
        </span>
      </div>
      {children}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:flex sm:flex-wrap">
        {rest.map((figure) => (
          <div key={figure.label} className="grid gap-0.5">
            <dt className="text-muted-foreground">{figure.label}</dt>
            <dd className="font-medium">{figure.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
