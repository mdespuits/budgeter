import type { CashView } from "@budget/core";

export type LineChoice = NonNullable<CashView["expenses"]>[number];

/**
 * The budget lines cash can count in, for picking with a thumb: the lines used
 * most this month first, then every line by category. Never adds up money.
 */
export class LineChoices {
  static readonly RECENT = 6;

  private constructor(
    readonly recent: LineChoice[],
    readonly byCategory: [string, LineChoice[]][],
  ) {}

  static of(view: CashView): LineChoices {
    const lines = view.expenses ?? [];
    const uses = new Map<number, number>();
    for (const entry of view.entries) {
      if (entry.expense) uses.set(entry.expense.id, (uses.get(entry.expense.id) ?? 0) + 1);
    }
    const recent = lines
      .filter((line) => uses.has(line.id))
      .sort((a, b) => uses.get(b.id)! - uses.get(a.id)!)
      .slice(0, LineChoices.RECENT);
    const groups = new Map<string, LineChoice[]>();
    for (const line of lines)
      groups.set(line.category, [...(groups.get(line.category) ?? []), line]);
    return new LineChoices(recent, [...groups]);
  }

  /** Lines whose name or category contains `text`, ignoring case and accents. */
  matching(text: string): [string, LineChoice[]][] {
    const wanted = LineChoices.fold(text);
    if (!wanted) return this.byCategory;
    return this.byCategory
      .map(([category, lines]): [string, LineChoice[]] => [
        category,
        LineChoices.fold(category).includes(wanted)
          ? lines
          : lines.filter((line) => LineChoices.fold(line.name).includes(wanted)),
      ])
      .filter(([, lines]) => lines.length > 0);
  }

  get count(): number {
    return this.byCategory.reduce((total, [, lines]) => total + lines.length, 0);
  }

  private static fold(text: string): string {
    return text.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
  }
}
