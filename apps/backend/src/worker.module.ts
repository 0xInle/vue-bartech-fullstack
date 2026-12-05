import { Module } from "@nestjs/common";
import { OutboxWorkerModule } from "@indiebar/backend-identity";
import { AppModule } from "./app.module.js";
import { IngredientMatchingWorkerModule } from "./worker/ingredient-matching-worker.module.js";
import { ExportWorkerModule } from "@indiebar/backend-exports";
import { CompanyLifecycleWorkerModule } from "./worker/company-lifecycle-worker.module.js";
import { SupportWorkerModule } from "@indiebar/backend-support";
import { ProductAnalyticsWorkerModule } from "@indiebar/backend-analytics";

@Module({
  imports: [
    AppModule,
    OutboxWorkerModule,
    IngredientMatchingWorkerModule,
    ExportWorkerModule,
    CompanyLifecycleWorkerModule,
    SupportWorkerModule,
    ProductAnalyticsWorkerModule,
  ],
})
export class WorkerModule {}
