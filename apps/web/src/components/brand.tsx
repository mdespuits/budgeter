/** Two overlapping coins, dollars and pesos, in the one accent color. */
export function Brand() {
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 32 32" className="size-7 shrink-0 text-primary" aria-hidden>
        <circle cx="12.5" cy="16" r="8" fill="none" stroke="currentColor" strokeWidth="3" />
        <circle cx="19.5" cy="16" r="8" fill="currentColor" />
      </svg>
      <span className="font-display text-lg leading-none font-semibold tracking-tight">Budget</span>
    </span>
  );
}
