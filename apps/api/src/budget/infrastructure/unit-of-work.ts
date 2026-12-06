import { setTimeout } from "node:timers/promises";
import { LockWaitTimeoutException } from "@mikro-orm/core";
import type { EntityManager } from "@mikro-orm/libsql";

/**
 * Runs `work` in one transaction on a fresh fork, so no entity state is shared
 * between requests or attempts. When another server instance holds the lock,
 * nothing was written, so it starts over.
 */
export async function inTransaction<T>(
  em: EntityManager,
  work: (em: EntityManager) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await em.fork().transactional((forked) => work(forked));
    } catch (error) {
      if (!(error instanceof LockWaitTimeoutException) || attempt === 8) throw error;
      await setTimeout(Math.random() * 50 * attempt);
    }
  }
}
