import { Entity, PrimaryKey, Property, Unique } from "@mikro-orm/decorators/legacy";

export type RuleKind = "payee" | "category";
export type RuleLine = "expense" | "income" | "excluded" | "cash";

/**
 * Learned when a person links a transaction: this payee (or category) went to
 * the line with this key. Keys survive copying, so it works in later months.
 */
@Entity({ tableName: "link_rule" })
@Unique({ properties: ["kind", "value"] })
export class LinkRule {
  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  @Property({ type: "text" })
  readonly kind: RuleKind;

  /** Lower case, so "AMAZON" and "Amazon" are one rule. */
  @Property({ type: "text" })
  readonly value: string;

  @Property({ type: "text", fieldName: "line" })
  private currentLine: RuleLine;

  /** Empty for `excluded` and `cash`. */
  @Property({ type: "text", fieldName: "key" })
  private currentKey: string;

  constructor(kind: RuleKind, value: string, line: RuleLine, key: string) {
    this.kind = kind;
    this.value = LinkRule.normalize(value);
    this.currentLine = line;
    this.currentKey = key;
  }

  static normalize(value: string): string {
    return value.trim().toLowerCase();
  }

  get line(): RuleLine {
    return this.currentLine;
  }

  get key(): string {
    return this.currentKey;
  }

  /** The newest choice wins. */
  pointTo(line: RuleLine, key: string): void {
    this.currentLine = line;
    this.currentKey = key;
  }
}
