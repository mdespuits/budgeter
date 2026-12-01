import { MikroOrmModule } from "@mikro-orm/nestjs";
import { MikroORM } from "@mikro-orm/sqlite";
import { type DynamicModule, Module, type OnModuleInit } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ServeStaticModule } from "@nestjs/serve-static";
import { BudgetService } from "./budget/application/budget-service.js";
import { DashboardService } from "./budget/application/dashboard-service.js";
import { MonthPresenter } from "./budget/application/month-presenter.js";
import { TransferService } from "./budget/application/transfer-service.js";
import { MonthRepository } from "./budget/domain/month-repository.js";
import { DomainErrorFilter } from "./budget/http/domain-error-filter.js";
import { HealthController } from "./budget/http/health-controller.js";
import { HostGuard } from "./budget/http/host-guard.js";
import { LinesController } from "./budget/http/lines-controller.js";
import { MonthsController } from "./budget/http/months-controller.js";
import { SummaryController } from "./budget/http/summary-controller.js";
import { TransferController } from "./budget/http/transfer-controller.js";
import { MikroOrmMonthRepository } from "./budget/infrastructure/mikro-orm-month-repository.js";
import { OrmConfig } from "./budget/infrastructure/orm.config.js";

@Module({
  controllers: [
    MonthsController,
    LinesController,
    SummaryController,
    TransferController,
    HealthController,
  ],
  providers: [
    BudgetService,
    DashboardService,
    TransferService,
    MonthPresenter,
    { provide: MonthRepository, useClass: MikroOrmMonthRepository },
    { provide: APP_GUARD, useClass: HostGuard },
    { provide: APP_FILTER, useClass: DomainErrorFilter },
  ],
})
export class AppModule implements OnModuleInit {
  constructor(private readonly orm: MikroORM) {}

  static create(options: { dbPath: string; webDist?: string }): DynamicModule {
    return {
      module: AppModule,
      imports: [
        MikroOrmModule.forRoot(OrmConfig.create(options.dbPath)),
        ...(options.webDist
          ? [ServeStaticModule.forRoot({ rootPath: options.webDist, exclude: ["/api/{*path}"] })]
          : []),
      ],
    };
  }

  /** Settings the server and the tests must share. */
  static configure(app: NestExpressApplication): void {
    app.setGlobalPrefix("api");
    // Years of months in one import are far over the default of 100 KB.
    app.useBodyParser("json", { limit: "20mb" });
  }

  async onModuleInit(): Promise<void> {
    await this.orm.em.getConnection().execute("pragma journal_mode = wal");
    await this.orm.migrator.up();
  }
}
