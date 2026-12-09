import { MikroOrmModule } from "@mikro-orm/nestjs";
import { MikroORM } from "@mikro-orm/libsql";
import { type DynamicModule, Module, type OnModuleInit } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ServeStaticModule } from "@nestjs/serve-static";
import { AccessGuard } from "./access/access-guard.js";
import { AccessPolicy } from "./access/access-policy.js";
import { SessionController } from "./access/session-controller.js";
import { BudgetService } from "./budget/application/budget-service.js";
import { DashboardService } from "./budget/application/dashboard-service.js";
import { MonthPresenter } from "./budget/application/month-presenter.js";
import { TransferService } from "./budget/application/transfer-service.js";
import { MonthRepository } from "./budget/domain/month-repository.js";
import { DomainErrorFilter } from "./budget/http/domain-error-filter.js";
import { HealthController } from "./budget/http/health-controller.js";
import { LinesController } from "./budget/http/lines-controller.js";
import { MonthsController } from "./budget/http/months-controller.js";
import { SummaryController } from "./budget/http/summary-controller.js";
import { TransferController } from "./budget/http/transfer-controller.js";
import { MikroOrmMonthRepository } from "./budget/infrastructure/mikro-orm-month-repository.js";
import { OrmConfig } from "./budget/infrastructure/orm.config.js";
import { CashPresenter } from "./ledger/application/cash-presenter.js";
import { CashService } from "./ledger/application/cash-service.js";
import { CashController } from "./ledger/http/cash-controller.js";
import { LedgerPresenter } from "./ledger/application/ledger-presenter.js";
import { LedgerService } from "./ledger/application/ledger-service.js";
import { LedgerRepository } from "./ledger/domain/ledger-repository.js";
import { LedgerController } from "./ledger/http/ledger-controller.js";
import { SyncService } from "./ledger/application/sync-service.js";
import { BankFeed } from "./ledger/domain/bank-feed.js";
import { SyncClock } from "./ledger/domain/sync-clock.js";
import { SyncController } from "./ledger/http/sync-controller.js";
import { SimplefinBridge } from "./ledger/infrastructure/simplefin-bridge.js";
import { MikroOrmLedgerRepository } from "./ledger/infrastructure/mikro-orm-ledger-repository.js";
import type { DatabaseSettings } from "./settings.js";

@Module({
  controllers: [
    MonthsController,
    LinesController,
    SummaryController,
    TransferController,
    SessionController,
    LedgerController,
    CashController,
    SyncController,
    HealthController,
  ],
  providers: [
    BudgetService,
    DashboardService,
    TransferService,
    LedgerService,
    LedgerPresenter,
    CashService,
    CashPresenter,
    SyncService,
    { provide: LedgerRepository, useClass: MikroOrmLedgerRepository },
    MonthPresenter,
    { provide: MonthRepository, useClass: MikroOrmMonthRepository },
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_FILTER, useClass: DomainErrorFilter },
  ],
})
export class AppModule implements OnModuleInit {
  constructor(private readonly orm: MikroORM) {}

  static create(options: {
    database: DatabaseSettings;
    access: AccessPolicy;
    webDist?: string;
    timeZone?: string;
    /** Tests replace SimpleFIN and the clock. */
    feed?: BankFeed;
    clock?: SyncClock;
  }): DynamicModule {
    const clock = options.clock ?? new SyncClock(options.timeZone ?? "America/Mexico_City");
    return {
      module: AppModule,
      providers: [
        { provide: AccessPolicy, useValue: options.access },
        { provide: SyncClock, useValue: clock },
        { provide: BankFeed, useValue: options.feed ?? new SimplefinBridge(clock) },
      ],
      imports: [
        MikroOrmModule.forRoot(OrmConfig.create(options.database)),
        ...(options.webDist
          ? [ServeStaticModule.forRoot({ rootPath: options.webDist, exclude: ["/api/{*path}"] })]
          : []),
      ],
    };
  }

  /** Settings the server and the tests must share. */
  static configure(app: NestExpressApplication): void {
    app.setGlobalPrefix("api");
    app.disable("x-powered-by");
    app.use((request: Request, response: Response, next: NextFunction) => {
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("X-Frame-Options", "DENY");
      response.setHeader("Referrer-Policy", "no-referrer");
      // A CDN in front of the app must never keep a copy of the budget.
      if (request.path.toLowerCase().startsWith("/api"))
        response.setHeader("Cache-Control", "private, no-store");
      next();
    });
    // Years of months in one import are far over the default of 100 KB.
    app.useBodyParser("json", { limit: "20mb" });
  }

  async onModuleInit(): Promise<void> {
    // Turso manages its own journal and rejects this pragma.
    if (!/^(libsql|https?|wss?):/.test(this.orm.config.get("dbName") ?? "")) {
      await this.orm.em.getConnection().execute("pragma journal_mode = wal");
    }
    await this.orm.migrator.up();
  }
}
