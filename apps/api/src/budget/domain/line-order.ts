export interface Positioned {
  readonly position: number;
  placeAt(position: number): void;
}

/** Keeps sibling lines in order, numbered 0, 1, 2… */
export class LineOrder<T extends Positioned> {
  constructor(private readonly lines: readonly T[]) {}

  sorted(): T[] {
    return [...this.lines].sort((a, b) => a.position - b.position);
  }

  /** The position for a line added at the end. */
  next(): number {
    return this.lines.length;
  }

  /** Moves `line` to `position`, clamped to the end of the list. */
  move(line: T, position: number): void {
    const rest = this.sorted().filter((other) => other !== line);
    rest.splice(Math.min(position, rest.length), 0, line);
    this.renumber(rest);
  }

  close(): void {
    this.renumber(this.sorted());
  }

  private renumber(lines: readonly T[]): void {
    lines.forEach((line, index) => line.placeAt(index));
  }
}
