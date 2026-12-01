import { DomainError } from "@budget/core";

export class TooManyAttemptsError extends DomainError {
  constructor() {
    super("Too many wrong passwords. Try again in 15 minutes.");
  }
}

/** Slows down password guessing. Counts per server instance. */
export class AttemptLimit {
  private static readonly MAX_CLIENTS = 10_000;
  private readonly tries = new Map<string, { count: number; until: number }>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number,
  ) {}

  take(client: string): void {
    const entry = this.tries.get(client);
    if (!entry || entry.until <= this.now()) {
      if (this.tries.size >= AttemptLimit.MAX_CLIENTS) this.tries.clear();
      this.tries.set(client, { count: 1, until: this.now() + this.windowMs });
    } else if (entry.count >= this.max) {
      throw new TooManyAttemptsError();
    } else {
      entry.count++;
    }
  }

  clear(client: string): void {
    this.tries.delete(client);
  }
}
