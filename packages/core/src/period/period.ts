import { InvalidValueError } from "../errors/domain-error.js";

/** One calendar month, written "2026-12". */
export class Period {
  static readonly PATTERN = /^(20\d{2})-(0[1-9]|1[0-2])$/;

  private constructor(
    readonly year: number,
    readonly month: number,
  ) {}

  static parse(text: string): Period {
    const match = Period.PATTERN.exec(text);
    if (!match) throw new InvalidValueError("A month looks like 2026-12.");
    return new Period(Number(match[1]), Number(match[2]));
  }

  /** The month `date` falls in, by local time. */
  static containing(date: Date): Period {
    return Period.parse(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  }

  next(): Period {
    return this.shift(1);
  }

  previous(): Period {
    return this.shift(-1);
  }

  shift(months: number): Period {
    const index = this.year * 12 + (this.month - 1) + months;
    const year = Math.floor(index / 12);
    return Period.parse(`${year}-${String(index - year * 12 + 1).padStart(2, "0")}`);
  }

  /** "December 2026". */
  label(style: "long" | "short" = "long"): string {
    return new Date(this.year, this.month - 1, 1).toLocaleDateString("en-US", {
      month: style,
      year: "numeric",
    });
  }

  equals(other: Period): boolean {
    return this.toString() === other.toString();
  }

  toString(): string {
    return `${this.year}-${String(this.month).padStart(2, "0")}`;
  }
}
