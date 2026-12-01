import { type IncomeSnapshot, Money } from "@budget/core";
import type { Rel } from "@mikro-orm/core";
import { Entity, ManyToOne, PrimaryKey, Property } from "@mikro-orm/decorators/legacy";
import type { Positioned } from "./line-order.js";
import { Month } from "./month.js";

/** Money expected to come in during one month. Always in dollars. */
@Entity({ tableName: "income" })
export class Income implements Positioned {
  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  @ManyToOne({ entity: () => Month, deleteRule: "cascade" })
  readonly month: Rel<Month>;

  @Property({ type: "text", fieldName: "name" })
  private currentName: string;

  @Property({ type: "integer", fieldName: "expected" })
  private expectedMinor: number;

  @Property({ type: "integer", fieldName: "position" })
  private currentPosition: number;

  constructor(month: Rel<Month>, name: string, expected: Money, position: number) {
    this.month = month;
    this.currentName = name;
    this.expectedMinor = expected.minor;
    this.currentPosition = position;
  }

  get name(): string {
    return this.currentName;
  }

  get expected(): Money {
    return Money.of(this.expectedMinor, "USD");
  }

  get position(): number {
    return this.currentPosition;
  }

  rename(name: string): void {
    this.currentName = name;
  }

  expect(minor: number): void {
    this.expectedMinor = Money.of(minor, "USD").minor;
  }

  placeAt(position: number): void {
    this.currentPosition = position;
  }

  /** Memento: everything entered for this income. */
  snapshot(): IncomeSnapshot {
    return { name: this.name, expected: this.expected.minor };
  }

  /** Prototype: the same expected income, in another month. */
  copy(month: Month): Income {
    return new Income(month, this.name, this.expected, this.position);
  }
}
