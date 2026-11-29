import { and, asc, eq, isNull } from 'drizzle-orm';
import { CATEGORY_FLOW_TYPES, DEFAULT_CATEGORIES } from '@finpath/core';
import type { PersistenceDatabase } from './accounts.js';
import { categories } from './schema.js';

import type { Category, CategoryEdit, CategoryRepository, NewCategory } from './repository.js';

export function createCategoryRepository(db: PersistenceDatabase): CategoryRepository {
  const scopedId = (workspaceId: string, id: string) =>
    and(eq(categories.workspaceId, workspaceId), eq(categories.id, id));
  async function ensureDefaults(workspaceId: string): Promise<void> {
    const defaults = CATEGORY_FLOW_TYPES.flatMap((flowType) =>
      DEFAULT_CATEGORIES[flowType].map(([slug, name, parentSlug]) => ({
        workspaceId,
        flowType,
        id: `default:${flowType}:${slug}`,
        parentId: parentSlug ? `default:${flowType}:${parentSlug}` : null,
        slug,
        name,
      })),
    );
    await db.insert(categories).values(defaults).onConflictDoNothing();
  }
  return {
    async list(workspaceId: string, initializeDefaults = true): Promise<Category[]> {
      if (initializeDefaults) await ensureDefaults(workspaceId);
      return db
        .select()
        .from(categories)
        .where(eq(categories.workspaceId, workspaceId))
        .orderBy(asc(categories.flowType), asc(categories.slug));
    },
    async create(
      workspaceId: string,
      id: string,
      input: NewCategory,
    ): Promise<Category | undefined> {
      await ensureDefaults(workspaceId);
      const [category] = await db
        .insert(categories)
        .values({ ...input, id, workspaceId })
        .returning();
      return category;
    },
    async edit(
      workspaceId: string,
      id: string,
      input: CategoryEdit,
    ): Promise<Category | undefined> {
      const [category] = await db
        .update(categories)
        .set(input)
        .where(and(scopedId(workspaceId, id), isNull(categories.archivedAt)))
        .returning();
      return category;
    },
    async archive(
      workspaceId: string,
      id: string,
      archivedAt: string,
    ): Promise<Category | undefined> {
      const [category] = await db
        .update(categories)
        .set({ archivedAt })
        .where(and(scopedId(workspaceId, id), isNull(categories.archivedAt)))
        .returning();
      return category;
    },
  };
}
