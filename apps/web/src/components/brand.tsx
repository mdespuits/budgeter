/** Two overlapping coins: dollars and pesos. */
export function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="9" fill="var(--tone-blue)" />
        <circle cx="12.5" cy="16" r="6" fill="none" stroke="white" strokeWidth="2.5" />
        <circle cx="19.5" cy="16" r="6" fill="var(--tone-orange)" />
      </svg>
      <span className="font-display text-xl leading-none font-semibold tracking-tight">Budget</span>
    </span>
  );
}
