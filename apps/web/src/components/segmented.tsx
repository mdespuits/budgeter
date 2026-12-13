import { ToggleGroup } from "radix-ui";

/** A pill-shaped choice between a few values, one always selected. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  size = "sm",
  labels,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
  /** `lg` fills its row, for thumbs. */
  size?: "sm" | "lg";
  /** Shown instead of the values themselves. */
  labels?: Partial<Record<T, string>>;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      aria-label={label}
      value={value}
      onValueChange={(next) => next && onChange(next as T)}
      className={`rounded-full bg-muted p-0.5 ${size === "lg" ? "grid auto-cols-fr grid-flow-col" : "inline-flex"}`}
    >
      {options.map((option) => (
        <ToggleGroup.Item
          key={option}
          value={option}
          className={`${size === "lg" ? "h-10 text-sm" : "h-7 text-xs"} rounded-full px-3 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-sm`}
        >
          {labels?.[option] ?? option}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
