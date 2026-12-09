import { ConflictError } from "../../budget/domain/errors.js";
import type { Rel } from "@mikro-orm/core";
import { Entity, ManyToOne, PrimaryKey, Property, Unique } from "@mikro-orm/decorators/legacy";
import { Account } from "./account.js";

/**
 * An account as SimpleFIN knows it. Nothing is stored for it until a person
 * says which account here it is, so the same bank account never ends up twice.
 */
@Entity({ tableName: "synced_account" })
@Unique({ properties: ["connId", "externalId"] })
export class SyncedAccount {
  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  @Property({ type: "text", fieldName: "conn_id" })
  readonly connId: string;

  @Property({ type: "text", fieldName: "external_id" })
  readonly externalId: string;

  @Property({ type: "text", fieldName: "name" })
  private currentName: string;

  @Property({ type: "text", fieldName: "institution" })
  private currentInstitution: string;

  @Property({ type: "text", fieldName: "currency" })
  private currentCurrency: string;

  @ManyToOne({
    entity: () => Account,
    fieldName: "account_id",
    nullable: true,
    deleteRule: "set null",
  })
  private accountLink: Rel<Account> | null = null;

  @Property({ type: "boolean" })
  private ignored = false;

  /** The first day transactions are taken from. */
  @Property({ type: "text", fieldName: "start_from", nullable: true })
  private startFrom: string | null = null;

  /** Every transaction up to this day was fetched without an error. */
  @Property({ type: "text", fieldName: "synced_through", nullable: true })
  private through: string | null = null;

  constructor(
    connId: string,
    externalId: string,
    name: string,
    institution: string,
    currency: string,
  ) {
    this.connId = connId;
    this.externalId = externalId;
    this.currentName = name;
    this.currentInstitution = institution;
    this.currentCurrency = currency;
  }

  get name(): string {
    return this.currentName;
  }

  get institution(): string {
    return this.currentInstitution;
  }

  get currency(): string {
    return this.currentCurrency;
  }

  get account(): Account | null {
    return this.accountLink;
  }

  get isIgnored(): boolean {
    return this.ignored;
  }

  get from(): string | null {
    return this.startFrom;
  }

  get syncedThrough(): string | null {
    return this.through;
  }

  /** Dollar accounts only: transactions here are in dollars. */
  get usable(): boolean {
    return this.currentCurrency === "USD";
  }

  /** Synced on each run. */
  get active(): boolean {
    return this.accountLink !== null && !this.ignored && this.usable;
  }

  /** The first day this run needs: a few days before the last one, to catch late postings. */
  windowStart(overlap: (day: string) => string): string | null {
    if (!this.active) return null;
    return this.through ? overlap(this.through) : this.startFrom;
  }

  describe(name: string, institution: string, currency: string): void {
    this.currentName = name;
    this.currentInstitution = institution;
    this.currentCurrency = currency;
  }

  /**
   * Says which account here this is. `locked` is true once transactions were
   * stored for it: they belong to that account, so it can't change.
   */
  matchTo(account: Account, from: string, locked: boolean): void {
    if (!this.usable) {
      throw new ConflictError(
        `${this.currentName} is in ${this.currentCurrency}. Only dollar accounts can be synced.`,
      );
    }
    if (locked && this.accountLink && this.accountLink !== account) {
      throw new ConflictError(
        `${this.currentName} already has synced transactions in ${this.accountLink.name}. Turn it off instead.`,
      );
    }
    this.accountLink = account;
    this.ignored = false;
    if (!locked || !this.startFrom) this.startFrom = from;
  }

  ignore(): void {
    this.ignored = true;
  }

  advanceTo(day: string): void {
    if (!this.through || day > this.through) this.through = day;
  }
}
