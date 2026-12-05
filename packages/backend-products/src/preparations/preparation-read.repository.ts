import { Inject, Injectable } from "@nestjs/common";
import { DATABASE_CLIENT, type PrismaClient } from "@indiebar/database";
import {
  componentSummary,
  readComponentProducts,
  requireComponentProduct,
} from "../read-component-products.js";
import type {
  PreparationCard,
  PreparationListItem,
  PreparationListSort,
} from "./preparation-read.dto.js";

@Injectable()
export class PreparationReadRepository {
  constructor(@Inject(DATABASE_CLIENT) private readonly database: PrismaClient) {}

  async list(
    venueId: string,
    matchingIds?: string[],
    categoryCode?: string,
    workflowStatus?: "ACTIVE" | "IN_DEVELOPMENT",
    sort: PreparationListSort = "name",
    offset = 0,
    limit = 20,
  ): Promise<{ items: PreparationListItem[]; totalRecords: number }> {
    const where = {
      venueId,
      type: "PREPARATION" as const,
      status: "ACTIVE" as const,
      ...(matchingIds ? { id: { in: matchingIds } } : {}),
      ...(categoryCode ? { preparation: { categoryCode } } : {}),
      ...(workflowStatus ? { workflowStatus } : {}),
    };
    const [preparations, totalRecords] = await Promise.all([
      this.database.product.findMany({
        where,
        orderBy: sort === "updated" ? [{ updatedAt: "desc" }, { name: "asc" }] : { name: "asc" },
        skip: offset,
        take: limit,
        select: {
          id: true,
          name: true,
          workflowStatus: true,
          updatedAt: true,
          preparation: { select: { category: { select: { name: true } } } },
          parentComponents: {
            orderBy: { position: "asc" },
            take: 3,
            select: { componentProductId: true },
          },
        },
      }),
      this.database.product.count({ where }),
    ]);

    const products = await readComponentProducts(
      this.database,
      venueId,
      preparations.flatMap((preparation) =>
        preparation.parentComponents.map((component) => component.componentProductId),
      ),
    );
    const items = preparations.flatMap((preparation) => {
      const categoryName = preparation.preparation?.category.name;
      if (!categoryName) return [];
      return [
        {
          id: preparation.id,
          name: preparation.name,
          workflowStatus: preparation.workflowStatus!,
          categoryName,
          componentSummary: componentSummary(
            products,
            preparation.parentComponents.map((component) => component.componentProductId),
          ),
          updatedAt: preparation.updatedAt,
        },
      ];
    });
    return { items, totalRecords };
  }

  async getById(venueId: string, preparationId: string): Promise<PreparationCard | null> {
    const preparation = await this.database.product.findFirst({
      where: { id: preparationId, venueId, type: "PREPARATION", status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        workflowStatus: true,
        technology: true,
        comment: true,
        outputAmount: true,
        outputUnit: { select: { id: true, label: true } },
        preparation: { select: { categoryCode: true, category: { select: { name: true } } } },
        parentComponents: {
          orderBy: { position: "asc" },
          select: {
            id: true,
            componentProductId: true,
            amount: true,
            unit: { select: { id: true, label: true } },
          },
        },
      },
    });
    if (!preparation?.technology || !preparation.preparation?.category.name) return null;
    const products = await readComponentProducts(
      this.database,
      venueId,
      preparation.parentComponents.map((component) => component.componentProductId),
    );

    return {
      id: preparation.id,
      name: preparation.name,
      type: "PREPARATION",
      status: "ACTIVE",
      workflowStatus: preparation.workflowStatus!,
      categoryCode: preparation.preparation.categoryCode,
      categoryName: preparation.preparation.category.name,
      components: preparation.parentComponents.map((component) => {
        const product = requireComponentProduct(products, component.componentProductId);
        return {
          id: component.id,
          productId: product.id,
          productType: product.type,
          name: product.name,
          amount: Number(component.amount),
          unitId: component.unit.id,
          unit: component.unit.label,
        };
      }),
      technology: preparation.technology,
      output:
        preparation.outputAmount && preparation.outputUnit
          ? {
              amount: Number(preparation.outputAmount),
              unitId: preparation.outputUnit.id,
              unit: preparation.outputUnit.label,
            }
          : null,
      comment: preparation.comment,
    };
  }
}
