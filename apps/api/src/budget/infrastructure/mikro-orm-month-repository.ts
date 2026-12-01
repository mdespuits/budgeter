import { setTimeout } from "node:timers/promises";
import type { Period } from "@budget/core";
import { LockWaitTimeoutException } from "@mikro-orm/core";
import { EntityManager } from "@mikro-orm/libsql";
import { Injectable } from "@nestjs/common";
import { Month } from "../domain/month.js";
import { MonthRepository } from "../domain/month-repository.js";

/** Adapter: keeps months in SQLite through MikroORM. */
@Injectable()
export class MikroOrmMonthRepository extends MonthRepository {
  constructor(private readonly em: EntityManager) {
    super();
  }

  async transaction<T>(work: (months: MonthRepository) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        // A fresh fork, so no entity state is shared between requests or attempts.
        return await this.em.fork().transactional((em) => work(new MikroOrmMonthRepository(em)));
      } catch (error) {
        // Another server instance was saving. Nothing was written, so start over.
        if (!(error instanceof LockWaitTimeoutException) || attempt === 8) throw error;
        await setTimeout(Math.random() * 50 * attempt);
      }
    }
  }

  find(period: Period): Promise<Month | null> {
    return this.em.findOne(Month, { period }, { populate: ["*"] });
  }

  async periods(): Promise<Period[]> {
    const months = await this.em.findAll(Month, { orderBy: { period: "asc" } });
    return months.map((month) => month.period);
  }

  all(): Promise<Month[]> {
    return this.em.findAll(Month, { populate: ["*"], orderBy: { period: "asc" } });
  }

  range(from: Period, to: Period): Promise<Month[]> {
    return this.em.find(
      Month,
      { period: { $gte: from, $lte: to } },
      { populate: ["*"], orderBy: { period: "asc" } },
    );
  }

  add(month: Month): void {
    this.em.persist(month);
  }

  remove(month: Month): void {
    this.em.remove(month);
  }

  flush(): Promise<void> {
    return this.em.flush();
  }
}
