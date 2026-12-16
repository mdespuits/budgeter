import type { ReactNode } from "react";

/** The page's title, with its controls beside it. The nav already says which page this is. */
export function PageHeader({
  title,
  children,
}: {
  /** Ignored. Kept until the bank-sync branch merges, which still passes it. */
  eyebrow?: string;
  title: string;
  /** Controls shown beside the title. */
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h1>{title}</h1>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
