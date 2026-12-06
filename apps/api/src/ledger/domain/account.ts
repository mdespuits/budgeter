import { Entity, PrimaryKey, Property, Unique } from "@mikro-orm/decorators/legacy";

/** A bank or card account, as the statement names it. */
@Entity({ tableName: "account" })
@Unique({ properties: ["institution", "number"] })
export class Account {
  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  @Property({ type: "text" })
  readonly institution: string;

  /** Last digits, or the account's name when the bank gives none. Identifies it. */
  @Property({ type: "text" })
  readonly number: string;

  @Property({ type: "text", fieldName: "name" })
  private currentName: string;

  @Property({ type: "text", fieldName: "type" })
  private currentType: string;

  constructor(institution: string, number: string, name: string, type: string) {
    this.institution = institution;
    this.number = number;
    this.currentName = name;
    this.currentType = type;
  }

  get name(): string {
    return this.currentName;
  }

  get type(): string {
    return this.currentType;
  }

  /** The bank renamed it, or the person did. */
  describe(name: string, type: string): void {
    this.currentName = name;
    this.currentType = type;
  }

  static identity(institution: string, number: string): string {
    return `${institution}\u0000${number}`;
  }
}
