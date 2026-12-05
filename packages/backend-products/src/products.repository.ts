import { Inject, Injectable } from "@nestjs/common";
import {
  DATABASE_CLIENT,
  Prisma,
  type PrismaClient,
  type QuantityKind,
  type ReferenceValueType,
} from "@indiebar/database";

type ProductDatabase = PrismaClient | Prisma.TransactionClient;

@Injectable()
export class ProductsRepository {
  constructor(@Inject(DATABASE_CLIENT) private readonly database: PrismaClient) {}

  get databaseClient(): PrismaClient {
    return this.database;
  }

  async getReferences(venueId: string) {
    const [ingredientCategories, preparationCategories, units, referenceValues] = await Promise.all(
      [
        this.database.ingredientCategory.findMany({
          where: { isActive: true },
          orderBy: [{ parentCode: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
          select: {
            id: true,
            code: true,
            name: true,
            parentCode: true,
            sortOrder: true,
            isActive: true,
          },
        }),
        this.database.preparationCategory.findMany({
          where: { isActive: true, OR: [{ venueId: null }, { venueId }] },
          orderBy: [{ venueId: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
          select: {
            id: true,
            code: true,
            name: true,
            venueId: true,
            sortOrder: true,
            isActive: true,
          },
        }),
        this.database.unit.findMany({
          where: { OR: [{ venueId: null }, { venueId }] },
          orderBy: [{ venueId: "asc" }, { label: "asc" }],
          select: { id: true, code: true, label: true, kind: true, venueId: true },
        }),
        this.database.referenceValue.findMany({
          where: { isActive: true, OR: [{ venueId: null }, { venueId }] },
          orderBy: [{ type: "asc" }, { sortOrder: "asc" }, { label: "asc" }],
          select: {
            id: true,
            type: true,
            code: true,
            label: true,
            venueId: true,
            sortOrder: true,
            isActive: true,
          },
        }),
      ],
    );

    return { ingredientCategories, preparationCategories, units, referenceValues };
  }

  async listLocalIngredients(
    venueId: string,
    query?: string,
    category?: string,
    offset = 0,
    limit = 20,
  ) {
    const where: Prisma.ProductWhereInput = {
      venueId,
      type: "INGREDIENT",
      status: "ACTIVE",
      ...(query ? { name: { contains: query, mode: "insensitive" } } : {}),
      ...(category ? { ingredient: { category: { name: category } } } : {}),
    };
    const [items, totalRecords] = await Promise.all([
      this.database.product.findMany({
        where,
        orderBy: [{ nameNormalized: "asc" }, { id: "asc" }],
        skip: offset,
        take: limit,
        select: {
          id: true,
          type: true,
          name: true,
          status: true,
          updatedAt: true,
          ingredient: {
            select: {
              categoryCode: true,
              category: { select: { name: true, isActive: true } },
            },
          },
        },
      }),
      this.database.product.count({ where }),
    ]);
    return { items, totalRecords };
  }

  findIngredientCategory(database: ProductDatabase, code: string) {
    return database.ingredientCategory.findFirst({ where: { code, isActive: true } });
  }

  findAnyIngredientCategory(database: ProductDatabase, code: string) {
    return database.ingredientCategory.findUnique({ where: { code } });
  }

  lockIngredientCategoryTree(transaction: Prisma.TransactionClient) {
    return transaction.$queryRaw<Array<{ locked: boolean }>>`
      SELECT pg_advisory_xact_lock(hashtextextended('ingredient-category-tree', 0)) IS NULL AS locked
    `;
  }

  findPreparationCategory(database: ProductDatabase, venueId: string, code: string) {
    return database.preparationCategory.findFirst({
      where: { code, isActive: true, OR: [{ venueId: null }, { venueId }] },
    });
  }

  findPreparationCategoryByName(database: ProductDatabase, venueId: string, name: string) {
    return database.preparationCategory.findFirst({
      where: {
        name: { equals: name, mode: "insensitive" },
        OR: [{ venueId: null }, { venueId }],
      },
      select: { code: true },
    });
  }

  createLocalPreparationCategory(
    database: ProductDatabase,
    input: { venueId: string; userId: string | null; code: string; name: string },
  ) {
    return database.preparationCategory.create({
      data: {
        venueId: input.venueId,
        createdByUserId: input.userId,
        code: input.code,
        name: input.name,
      },
      select: { id: true, code: true, name: true, venueId: true, sortOrder: true, isActive: true },
    });
  }

  findAllowedProducts(database: ProductDatabase, venueId: string, ids: string[]) {
    return database.product.findMany({
      where: {
        id: { in: ids },
        OR: [{ venueId }, { venueId: null, type: "INGREDIENT" }],
        status: "ACTIVE",
      },
      select: { id: true, type: true, venueId: true, name: true },
    });
  }

  findActiveCocktail(database: ProductDatabase, venueId: string, cocktailId: string) {
    return database.product.findFirst({
      where: { id: cocktailId, venueId, type: "COCKTAIL", status: "ACTIVE" },
      select: {
        id: true,
        venueId: true,
        workflowStatus: true,
        name: true,
        technology: true,
        comment: true,
        outputAmount: true,
        outputUnitId: true,
        cocktail: { select: { glassId: true, iceId: true, preparationMethodId: true } },
        parentComponents: {
          orderBy: { position: "asc" },
          select: {
            componentProductId: true,
            unitId: true,
            amount: true,
            componentProduct: { select: { name: true } },
            unit: { select: { label: true } },
          },
        },
        cocktailCategories: { select: { referenceValueId: true } },
        cocktailGarnishes: { select: { garnishId: true, garnish: { select: { name: true } } } },
        cocktailQuickGarnishes: {
          select: { referenceValueId: true, referenceValue: { select: { label: true } } },
        },
      },
    });
  }

  findAllowedUnits(database: ProductDatabase, venueId: string, ids: string[]) {
    return database.unit.findMany({
      where: { id: { in: ids }, OR: [{ venueId }, { venueId: null }] },
      select: { id: true, venueId: true, label: true },
    });
  }

  findUnitByCode(database: ProductDatabase, venueId: string, code: string) {
    return database.unit.findFirst({
      where: { code, OR: [{ venueId: null }, { venueId }] },
      select: { id: true, venueId: true },
    });
  }

  findReferenceValueByCode(
    database: ProductDatabase,
    venueId: string,
    type: ReferenceValueType,
    code: string,
  ) {
    return database.referenceValue.findFirst({
      where: { type, code, OR: [{ venueId: null }, { venueId }] },
      select: { id: true },
    });
  }

  findAvailableReferenceValueById(
    database: ProductDatabase,
    venueId: string,
    type: ReferenceValueType,
    id: string,
  ) {
    return database.referenceValue.findFirst({
      where: { id, type, isActive: true, OR: [{ venueId: null }, { venueId }] },
      select: { id: true, venueId: true },
    });
  }

  findLocalQuickGarnishes(database: ProductDatabase, venueId: string, ids: string[]) {
    return database.referenceValue.findMany({
      where: { id: { in: ids }, venueId, type: "GARNISH", isActive: true },
      select: { id: true, label: true },
    });
  }

  findPreparationEdges(database: ProductDatabase, venueId: string) {
    return database.productComponent.findMany({
      where: { parentProduct: { venueId, type: "PREPARATION" } },
      select: { parentProductId: true, componentProductId: true },
    });
  }

  lockPreparationGraph(transaction: Prisma.TransactionClient, venueId: string) {
    return transaction.$queryRaw<Array<{ locked: boolean }>>`
      SELECT pg_advisory_xact_lock(hashtextextended(${venueId}, 0)) IS NULL AS locked
    `;
  }

  createLocalIngredient(
    database: ProductDatabase,
    input: {
      id: string;
      venueId: string;
      userId: string | null;
      name: string;
      nameNormalized: string;
      searchNameNormalized: string;
      categoryCode: string;
      brand?: string;
      brandNormalized?: string;
      searchBrandNormalized?: string;
      searchAttributesNormalized: string;
      strength?: number;
      country?: string;
      externalIdentifier?: string;
    },
  ) {
    return database.product.create({
      data: {
        id: input.id,
        type: "INGREDIENT",
        venueId: input.venueId,
        name: input.name,
        nameNormalized: input.nameNormalized,
        searchNameNormalized: input.searchNameNormalized,
        createdByUserId: input.userId,
        updatedByUserId: input.userId,
        ingredient: {
          create: {
            categoryCode: input.categoryCode,
            brand: input.brand,
            brandNormalized: input.brandNormalized,
            searchBrandNormalized: input.searchBrandNormalized,
            searchAttributesNormalized: input.searchAttributesNormalized,
            strength: input.strength,
            country: input.country,
            externalIdentifier: input.externalIdentifier,
          },
        },
      },
      select: { id: true, type: true, name: true, venueId: true },
    });
  }

  createComposite(
    database: ProductDatabase,
    input: {
      id: string;
      venueId: string;
      userId: string | null;
      type: "PREPARATION" | "GARNISH" | "COCKTAIL";
      name: string;
      nameNormalized: string;
      searchNameNormalized: string;
      searchTechnologyNormalized: string;
      technology: string;
      comment?: string;
      output?: { amount: number; unitId: string };
      categoryCode?: string;
      workflowStatus?: "ACTIVE" | "IN_DEVELOPMENT";
      cocktailDetails?: {
        glassId?: string;
        iceId?: string;
        preparationMethodId?: string;
      };
      components: Array<{
        productId: string;
        productVenueId: string | null;
        unitId: string;
        amount: number;
        position: number;
      }>;
      garnishSelections?: Array<{ id: string; kind: "PRODUCT" | "QUICK" }>;
      categoryIds?: Array<{ id: string }>;
    },
  ) {
    return database.product.create({
      data: {
        id: input.id,
        type: input.type,
        venueId: input.venueId,
        workflowStatus: input.workflowStatus ?? "IN_DEVELOPMENT",
        name: input.name,
        nameNormalized: input.nameNormalized,
        searchNameNormalized: input.searchNameNormalized,
        searchTechnologyNormalized: input.searchTechnologyNormalized,
        technology: input.technology,
        comment: input.comment,
        outputAmount: input.output?.amount,
        outputUnitId: input.output?.unitId,
        createdByUserId: input.userId,
        updatedByUserId: input.userId,
        preparation:
          input.type === "PREPARATION"
            ? { create: { categoryCode: input.categoryCode! } }
            : undefined,
        cocktail: input.type === "COCKTAIL" ? { create: input.cocktailDetails } : undefined,
        parentComponents: {
          create: input.components.map((component) => ({
            componentProductId: component.productId,
            componentVenueId: component.productVenueId,
            unitId: component.unitId,
            amount: component.amount,
            position: component.position,
          })),
        },
        cocktailGarnishes:
          input.type === "COCKTAIL" &&
          input.garnishSelections?.some(({ kind }) => kind === "PRODUCT")
            ? {
                create: input.garnishSelections.flatMap(({ id: garnishId, kind }, position) =>
                  kind === "PRODUCT"
                    ? [
                        {
                          garnishId,
                          garnishVenueId: input.venueId,
                          position,
                        },
                      ]
                    : [],
                ),
              }
            : undefined,
        cocktailQuickGarnishes:
          input.type === "COCKTAIL" && input.garnishSelections?.some(({ kind }) => kind === "QUICK")
            ? {
                create: input.garnishSelections.flatMap(
                  ({ id: referenceValueId, kind }, position) =>
                    kind === "QUICK"
                      ? [
                          {
                            referenceValueId,
                            referenceValueVenueId: input.venueId,
                            position,
                          },
                        ]
                      : [],
                ),
              }
            : undefined,
        cocktailCategories:
          input.type === "COCKTAIL" && input.categoryIds?.length
            ? {
                create: input.categoryIds.map((category) => ({
                  referenceValueId: category.id,
                })),
              }
            : undefined,
      },
      select: { id: true, type: true, name: true, venueId: true },
    });
  }

  replaceCocktail(
    transaction: Prisma.TransactionClient,
    input: {
      id: string;
      venueId: string;
      userId: string | null;
      name: string;
      nameNormalized: string;
      searchNameNormalized: string;
      searchTechnologyNormalized: string;
      technology: string;
      comment?: string;
      output?: { amount: number; unitId: string };
      workflowStatus: "ACTIVE" | "IN_DEVELOPMENT";
      cocktailDetails: {
        glassId: string;
        iceId: string;
        preparationMethodId: string;
      };
      components: Array<{
        productId: string;
        productVenueId: string | null;
        unitId: string;
        amount: number;
        position: number;
      }>;
      garnishSelections: Array<{ id: string; kind: "PRODUCT" | "QUICK" }>;
      categoryIds: Array<{ id: string }>;
    },
  ) {
    return transaction.product.update({
      where: { id: input.id },
      data: {
        name: input.name,
        nameNormalized: input.nameNormalized,
        searchNameNormalized: input.searchNameNormalized,
        searchTechnologyNormalized: input.searchTechnologyNormalized,
        technology: input.technology,
        comment: input.comment,
        outputAmount: input.output?.amount,
        outputUnitId: input.output?.unitId,
        updatedByUserId: input.userId,
        workflowStatus: input.workflowStatus,
        cocktail: { update: input.cocktailDetails },
        parentComponents: {
          deleteMany: { parentProductId: input.id, parentVenueId: input.venueId },
          create: input.components.map((component) => ({
            componentProductId: component.productId,
            componentVenueId: component.productVenueId,
            unitId: component.unitId,
            amount: component.amount,
            position: component.position,
          })),
        },
        cocktailGarnishes: {
          deleteMany: { cocktailId: input.id, cocktailVenueId: input.venueId },
          create: input.garnishSelections.flatMap(({ id: garnishId, kind }, position) =>
            kind === "PRODUCT"
              ? [
                  {
                    garnishId,
                    garnishVenueId: input.venueId,
                    position,
                  },
                ]
              : [],
          ),
        },
        cocktailQuickGarnishes: {
          deleteMany: { cocktailId: input.id, cocktailVenueId: input.venueId },
          create: input.garnishSelections.flatMap(({ id: referenceValueId, kind }, position) =>
            kind === "QUICK"
              ? [
                  {
                    referenceValueId,
                    referenceValueVenueId: input.venueId,
                    position,
                  },
                ]
              : [],
          ),
        },
        cocktailCategories: {
          deleteMany: { cocktailId: input.id, cocktailVenueId: input.venueId },
          create: input.categoryIds.map((category) => ({
            referenceValueId: category.id,
          })),
        },
      },
      select: { id: true, type: true, name: true, venueId: true },
    });
  }

  createLocalUnit(
    database: ProductDatabase,
    input: {
      venueId: string;
      userId: string | null;
      code: string;
      label: string;
      kind?: QuantityKind;
    },
  ) {
    return database.unit.create({
      data: {
        venueId: input.venueId,
        createdByUserId: input.userId,
        code: input.code,
        label: input.label,
        kind: input.kind,
      },
      select: { id: true, code: true, label: true, kind: true, venueId: true },
    });
  }

  createLocalReferenceValue(
    database: ProductDatabase,
    input: {
      venueId: string;
      userId: string | null;
      type: ReferenceValueType;
      code: string;
      label: string;
    },
  ) {
    return database.referenceValue.create({
      data: {
        venueId: input.venueId,
        createdByUserId: input.userId,
        type: input.type,
        code: input.code,
        label: input.label,
      },
      select: {
        id: true,
        type: true,
        code: true,
        label: true,
        venueId: true,
        sortOrder: true,
        isActive: true,
      },
    });
  }

  findLocalIngredient(database: ProductDatabase, venueId: string, productId: string) {
    return database.product.findFirst({
      where: { id: productId, venueId, type: "INGREDIENT", status: "ACTIVE" },
      select: {
        id: true,
        type: true,
        name: true,
        venueId: true,
        ingredient: {
          select: {
            categoryCode: true,
            brand: true,
            strength: true,
            country: true,
            externalIdentifier: true,
            category: true,
          },
        },
      },
    });
  }

  findActiveLocalIngredientByName(
    database: ProductDatabase,
    venueId: string,
    nameNormalized: string,
    excludeProductId: string,
  ) {
    return database.product.findFirst({
      where: {
        venueId,
        type: "INGREDIENT",
        status: "ACTIVE",
        nameNormalized,
        id: { not: excludeProductId },
      },
      select: { id: true },
    });
  }

  findIngredientByName(database: ProductDatabase, venueId: string, nameNormalized: string) {
    return database.product.findFirst({
      where: {
        type: "INGREDIENT",
        nameNormalized,
        OR: [{ venueId }, { venueId: null }],
      },
      select: { id: true },
    });
  }

  renameLocalIngredient(
    transaction: Prisma.TransactionClient,
    input: {
      id: string;
      venueId: string;
      userId: string | null;
      name: string;
      nameNormalized: string;
      searchNameNormalized: string;
      categoryCode: string;
      searchAttributesNormalized: string;
    },
  ) {
    return transaction.product.update({
      where: { id: input.id, venueId: input.venueId, type: "INGREDIENT", status: "ACTIVE" },
      data: {
        name: input.name,
        nameNormalized: input.nameNormalized,
        searchNameNormalized: input.searchNameNormalized,
        updatedByUserId: input.userId,
        ingredient: {
          update: {
            categoryCode: input.categoryCode,
            searchAttributesNormalized: input.searchAttributesNormalized,
          },
        },
      },
      select: { id: true, type: true, name: true, venueId: true },
    });
  }

  updateLocalIngredient(
    transaction: Prisma.TransactionClient,
    input: {
      id: string;
      venueId: string;
      userId: string | null;
      name: string;
      nameNormalized: string;
      searchNameNormalized: string;
      categoryCode: string;
      brand?: string;
      brandNormalized?: string;
      searchBrandNormalized?: string;
      searchAttributesNormalized: string;
      strength?: number;
      country?: string;
      externalIdentifier?: string;
    },
  ) {
    return transaction.product.update({
      where: { id: input.id },
      data: {
        name: input.name,
        nameNormalized: input.nameNormalized,
        searchNameNormalized: input.searchNameNormalized,
        updatedByUserId: input.userId,
        ingredient: {
          update: {
            categoryCode: input.categoryCode,
            brand: input.brand,
            brandNormalized: input.brandNormalized,
            searchBrandNormalized: input.searchBrandNormalized,
            searchAttributesNormalized: input.searchAttributesNormalized,
            strength: input.strength,
            country: input.country,
            externalIdentifier: input.externalIdentifier,
          },
        },
      },
      select: { id: true, type: true, name: true, venueId: true },
    });
  }
}
