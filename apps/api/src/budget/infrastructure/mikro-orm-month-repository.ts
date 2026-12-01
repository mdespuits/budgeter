import type { Period } from "@budget/core";
import { EntityManager } from "@mikro-orm/sqlite";
import { Injectable } from "@nestjs/common";
import { Month } from "../domain/month.js";
import { MonthRepository } from "../domain/month-repository.js";

/** Adapter: keeps months in SQLite through MikroORM. */
@Injectable()
export class MikroOrmMonthRepository extends MonthRepository {
  constructor(private readonly em: EntityManager) {
    super();
  }

  transaction<T>(work: (months: MonthRepository) => Promise<T>): Promise<T> {
    // A fresh fork, so no entity state is shared between requests.
    return this.em.fork().transactional((em) => work(new MikroOrmMonthRepository(em)));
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
