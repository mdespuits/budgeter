import type { Period } from "@budget/core";
import { EntityManager } from "@mikro-orm/libsql";
import { Injectable } from "@nestjs/common";
import { Month } from "../domain/month.js";
import { MonthRepository } from "../domain/month-repository.js";
import { inTransaction } from "./unit-of-work.js";

/** Adapter: keeps months in SQLite through MikroORM. */
@Injectable()
export class MikroOrmMonthRepository extends MonthRepository {
  constructor(private readonly em: EntityManager) {
    super();
  }

  transaction<T>(work: (months: MonthRepository) => Promise<T>): Promise<T> {
    return inTransaction(this.em, (em) => work(new MikroOrmMonthRepository(em)));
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
