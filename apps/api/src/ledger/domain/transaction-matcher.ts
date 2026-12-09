/** What matching looks at: the same account, the same amount, a near date. */
export interface Matchable {
  /** Identifies the account. Things in different accounts never match. */
  account: string;
  /** 2026-12-31. */
  date: string;
  /** Cents, money out positive. */
  amount: number;
}

/**
 * Pairs each incoming transaction with at most one candidate, and each
 * candidate with at most one incoming one. The same bank transaction can carry
 * a different date in Rocket Money and in SimpleFIN, so dates may differ by a
 * few days. Three identical coffees on each side pair off; a fourth is new.
 */
export class TransactionMatcher<T extends Matchable> {
  static readonly DAYS = 3;
  private readonly open: T[];

  constructor(candidates: readonly T[]) {
    this.open = [...candidates];
  }

  /** The closest unclaimed candidate, which is then claimed. Null when none is near. */
  claim(incoming: Matchable): T | null {
    let best: { candidate: T; days: number; index: number } | null = null;
    this.open.forEach((candidate, index) => {
      if (candidate.account !== incoming.account || candidate.amount !== incoming.amount) return;
      const days = Math.abs(
        TransactionMatcher.day(candidate.date) - TransactionMatcher.day(incoming.date),
      );
      if (days > TransactionMatcher.DAYS) return;
      if (!best || days < best.days) best = { candidate, days, index };
    });
    if (!best) return null;
    const { candidate, index } = best;
    this.open.splice(index, 1);
    return candidate;
  }

  /** Pairs incoming transactions oldest first, so the result never depends on order. */
  static sorted<M extends Matchable>(items: readonly M[]): M[] {
    return [...items].sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);
  }

  static shift(date: string, days: number): string {
    return new Date((TransactionMatcher.day(date) + days) * 86_400_000).toISOString().slice(0, 10);
  }

  private static day(date: string): number {
    return Date.parse(`${date}T00:00:00Z`) / 86_400_000;
  }
}
