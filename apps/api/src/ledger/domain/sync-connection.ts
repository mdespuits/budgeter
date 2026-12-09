import type { SyncProblem, SyncStatus, SyncSummary, SyncTrigger } from "@budget/core";
import { Entity, PrimaryKey, Property } from "@mikro-orm/decorators/legacy";

/**
 * The one link to SimpleFIN. Holds the access key, which is as sensitive as
 * the bank data itself: it is never sent to the browser, exported or logged.
 */
@Entity({ tableName: "sync_connection" })
export class SyncConnection {
  /** SimpleFIN asks for about 24 requests a day; this stays well under. */
  static readonly DAILY_LIMIT = 16;
  static readonly WAIT_MS: Record<SyncTrigger, number> = {
    visit: 6 * 3_600_000,
    manual: 2 * 60_000,
  };

  @PrimaryKey({ type: "integer" })
  readonly id!: number;

  @Property({ type: "text", fieldName: "access_url" })
  private accessUrl: string;

  @Property({ type: "text", fieldName: "status" })
  private currentStatus: SyncStatus = "connected";

  @Property({ type: "text", fieldName: "last_started_at", nullable: true })
  private startedAt: string | null = null;

  @Property({ type: "text", fieldName: "last_finished_at", nullable: true })
  private finishedAt: string | null = null;

  @Property({ type: "text", fieldName: "problems" })
  private problemsJson = "[]";

  @Property({ type: "text", fieldName: "summary", nullable: true })
  private summaryJson: string | null = null;

  /** The day requests are being counted for, and how many so far. */
  @Property({ type: "text", fieldName: "quota_day" })
  private quotaDay = "";

  @Property({ type: "integer", fieldName: "quota_used" })
  private quotaUsed = 0;

  constructor(access: string) {
    this.accessUrl = access;
  }

  /** Only for the feed. */
  get access(): string {
    return this.accessUrl;
  }

  get status(): SyncStatus {
    return this.currentStatus;
  }

  get lastStartedAt(): string | null {
    return this.startedAt;
  }

  get lastFinishedAt(): string | null {
    return this.finishedAt;
  }

  get problems(): SyncProblem[] {
    return JSON.parse(this.problemsJson) as SyncProblem[];
  }

  get summary(): SyncSummary | null {
    return this.summaryJson ? (JSON.parse(this.summaryJson) as SyncSummary) : null;
  }

  /** A new key, for example after the old one was disabled. */
  reconnect(access: string): void {
    this.accessUrl = access;
    this.currentStatus = "connected";
    this.problemsJson = "[]";
  }

  /**
   * Claims the next request to SimpleFIN, or says why not. Stamped before the
   * request is made, so two server instances never both make it.
   */
  begin(waitMs: number, now: Date): string | null {
    if (this.currentStatus !== "connected") return "SimpleFIN needs attention first.";
    const last = this.startedAt ? Date.parse(this.startedAt) : 0;
    if (now.getTime() - last < waitMs) return "It synced moments ago. Try again in a few minutes.";
    const refusal = this.count(now);
    if (!refusal) this.startedAt = now.toISOString();
    return refusal;
  }

  /** Listing the accounts, right after connecting: counts for the day, but isn't a sync. */
  beginListing(now: Date): string | null {
    return this.count(now);
  }

  private count(now: Date): string | null {
    const day = now.toISOString().slice(0, 10);
    if (this.quotaDay !== day) {
      this.quotaDay = day;
      this.quotaUsed = 0;
    }
    if (this.quotaUsed >= SyncConnection.DAILY_LIMIT) {
      return "That's enough syncing for today. SimpleFIN limits requests; try again tomorrow.";
    }
    this.quotaUsed++;
    return null;
  }

  finish(now: Date, problems: SyncProblem[], summary: SyncSummary | null): void {
    this.finishedAt = now.toISOString();
    this.problemsJson = JSON.stringify(problems);
    if (summary) this.summaryJson = JSON.stringify(summary);
  }

  refuse(reason: "unpaid" | "revoked", problem: SyncProblem): void {
    this.currentStatus = reason;
    this.problemsJson = JSON.stringify([problem]);
  }
}
