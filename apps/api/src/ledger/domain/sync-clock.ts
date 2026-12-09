/** What day it is where the person lives. Bank dates are read in the same zone. */
export class SyncClock {
  private readonly format: Intl.DateTimeFormat;

  constructor(
    readonly timeZone: string,
    private readonly clock: () => Date = () => new Date(),
  ) {
    // Throws for a zone that doesn't exist, so a typo stops the app starting.
    this.format = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  }

  now(): Date {
    return this.clock();
  }

  today(): string {
    return this.day(this.now());
  }

  /** 2026-12-31, in this zone. */
  day(moment: Date): string {
    return this.format.format(moment);
  }
}
