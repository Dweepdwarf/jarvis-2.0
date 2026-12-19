import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from './index.ts';
import { memories, users, type MemoryRow, type UserRow } from './schema.ts';
import {
  buildKeywordsString,
  formatRelativeDate,
  type MemoryWriteInput,
} from '../services/memoryHelpers.ts';
import type { MemoryCategory, MemoryItem } from '../types/jarvis.ts';

// In-memory fallback store used when SQL_HOST/SQL_DB_NAME are not configured.
// Data is ephemeral and cleared when the container sleeps or restarts.
let mockNextUserId = 1;
const mockUsersByUid = new Map<string, UserRow>();
const mockUsersById = new Map<number, UserRow>();
const mockMemoriesById = new Map<string, MemoryRow>();

export function serializeMemoryRow(row: MemoryRow): MemoryItem & { updatedAtMs: number; keywords: string } {
  return {
    id: row.id,
    category: row.category as MemoryCategory,
    title: row.title,
    content: row.content,
    sourceLabel: row.sourceLabel,
    updatedAt: formatRelativeDate(row.updatedAt),
    updatedAtIso: row.updatedAt.toISOString(),
    updatedAtMs: row.updatedAt.getTime(),
    keywords: row.keywords,
    isSensitive: row.isSensitive,
    projectGoal: row.projectGoal ?? undefined,
    projectDecisions: row.projectDecisions ?? undefined,
    projectProgress: row.projectProgress ?? undefined,
    projectNextSteps: row.projectNextSteps ?? undefined,
    confidence: row.confidence,
  };
}

export async function getOrCreateUser(uid: string, email: string): Promise<UserRow> {
  if (!isDatabaseConfigured) {
    const now = new Date();
    const existing = mockUsersByUid.get(uid);
    if (existing) {
      const updated: UserRow = { ...existing, email: email || existing.email, updatedAt: now };
      mockUsersByUid.set(uid, updated);
      mockUsersById.set(updated.id, updated);
      return updated;
    }
    const created: UserRow = {
      id: mockNextUserId++,
      uid,
      email: email || '',
      autoMemoryExtraction: true,
      emotionalMemoryEnabled: true,
      retentionDaysShortTerm: 30,
      createdAt: now,
      updatedAt: now,
    };
    mockUsersByUid.set(uid, created);
    mockUsersById.set(created.id, created);
    return created;
  }

  try {
    const result = await db
      .insert(users)
      .values({ uid, email: email || '' })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: email || '', updatedAt: new Date() },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to access your account storage right now.', { cause: error });
  }
}

export async function updateUserMemorySettings(
  userId: number,
  autoMemoryExtraction: boolean,
): Promise<UserRow> {
  if (!isDatabaseConfigured) {
    const existing = mockUsersById.get(userId);
    if (!existing) {
      throw new Error('User record not found.');
    }
    const updated: UserRow = {
      ...existing,
      autoMemoryExtraction,
      updatedAt: new Date(),
    };
    mockUsersById.set(userId, updated);
    mockUsersByUid.set(updated.uid, updated);
    return updated;
  }

  try {
    const [updated] = await db
      .update(users)
      .set({ autoMemoryExtraction, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();
    if (!updated) {
      throw new Error('User record not found.');
    }
    return updated;
  } catch (error) {
    console.error('Failed to update user memory settings:', error);
    throw new Error('Unable to save memory preference right now.', { cause: error });
  }
}

export async function listMemoriesForUser(
  userId: number,
  options?: { category?: MemoryCategory; query?: string },
) {
  let rows: MemoryRow[];

  if (!isDatabaseConfigured) {
    rows = Array.from(mockMemoriesById.values())
      .filter((row) => row.userId === userId && (!options?.category || row.category === options.category))
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  } else {
    try {
      const conditions = [eq(memories.userId, userId)];
      if (options?.category) {
        conditions.push(eq(memories.category, options.category));
      }

      rows = await db
        .select()
        .from(memories)
        .where(and(...conditions))
        .orderBy(desc(memories.updatedAt));
    } catch (error) {
      console.error('Failed to list memories:', error);
      throw new Error('Unable to load memories from the database.', { cause: error });
    }
  }

  const q = (options?.query ?? '').trim().toLowerCase();
  const filtered = q
    ? rows.filter((row) => {
        const hay = [
          row.title,
          row.content,
          row.sourceLabel,
          row.keywords,
          row.projectGoal ?? '',
          row.projectDecisions ?? '',
          row.projectProgress ?? '',
          row.projectNextSteps ?? '',
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
    : rows;

  return filtered.map(serializeMemoryRow);
}

export async function createMemoryForUser(userId: number, input: MemoryWriteInput) {
  const now = new Date();
  const id = `mem-${crypto.randomUUID()}`;
  const keywords = buildKeywordsString([
    input.title,
    input.content,
    input.projectGoal,
    input.projectDecisions,
    input.projectProgress,
    input.projectNextSteps,
  ]);

  if (!isDatabaseConfigured) {
    const row: MemoryRow = {
      id,
      userId,
      category: input.category,
      title: input.title,
      content: input.content,
      sourceLabel: input.sourceLabel,
      isSensitive: input.isSensitive,
      keywords,
      projectGoal: input.projectGoal ?? null,
      projectDecisions: input.projectDecisions ?? null,
      projectProgress: input.projectProgress ?? null,
      projectNextSteps: input.projectNextSteps ?? null,
      confidence: input.confidence ?? 1.0,
      createdAt: now,
      updatedAt: now,
    };
    mockMemoriesById.set(id, row);
    return serializeMemoryRow(row);
  }

  try {
    const [row] = await db
      .insert(memories)
      .values({
        id,
        userId,
        category: input.category,
        title: input.title,
        content: input.content,
        sourceLabel: input.sourceLabel,
        isSensitive: input.isSensitive,
        keywords,
        projectGoal: input.projectGoal ?? null,
        projectDecisions: input.projectDecisions ?? null,
        projectProgress: input.projectProgress ?? null,
        projectNextSteps: input.projectNextSteps ?? null,
        confidence: input.confidence ?? 1.0,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return serializeMemoryRow(row);
  } catch (error) {
    console.error('Failed to create memory:', error);
    throw new Error('Unable to save memory to the database.', { cause: error });
  }
}

export async function updateMemoryForUser(
  userId: number,
  memoryId: string,
  input: MemoryWriteInput,
) {
  const keywords = buildKeywordsString([
    input.title,
    input.content,
    input.projectGoal,
    input.projectDecisions,
    input.projectProgress,
    input.projectNextSteps,
  ]);

  if (!isDatabaseConfigured) {
    const existing = mockMemoriesById.get(memoryId);
    if (!existing || existing.userId !== userId) {
      return null;
    }
    const updated: MemoryRow = {
      ...existing,
      category: input.category,
      title: input.title,
      content: input.content,
      sourceLabel: input.sourceLabel,
      isSensitive: input.isSensitive,
      keywords,
      projectGoal: input.projectGoal ?? null,
      projectDecisions: input.projectDecisions ?? null,
      projectProgress: input.projectProgress ?? null,
      projectNextSteps: input.projectNextSteps ?? null,
      confidence: input.confidence ?? 1.0,
      updatedAt: new Date(),
    };
    mockMemoriesById.set(memoryId, updated);
    return serializeMemoryRow(updated);
  }

  try {
    const [row] = await db
      .update(memories)
      .set({
        category: input.category,
        title: input.title,
        content: input.content,
        sourceLabel: input.sourceLabel,
        isSensitive: input.isSensitive,
        keywords,
        projectGoal: input.projectGoal ?? null,
        projectDecisions: input.projectDecisions ?? null,
        projectProgress: input.projectProgress ?? null,
        projectNextSteps: input.projectNextSteps ?? null,
        confidence: input.confidence ?? 1.0,
        updatedAt: new Date(),
      })
      .where(and(eq(memories.id, memoryId), eq(memories.userId, userId)))
      .returning();

    return row ? serializeMemoryRow(row) : null;
  } catch (error) {
    console.error('Failed to update memory:', error);
    throw new Error('Unable to update memory in the database.', { cause: error });
  }
}

export async function deleteMemoryForUser(userId: number, memoryId: string): Promise<boolean> {
  if (!isDatabaseConfigured) {
    const existing = mockMemoriesById.get(memoryId);
    if (!existing || existing.userId !== userId) {
      return false;
    }
    return mockMemoriesById.delete(memoryId);
  }

  try {
    const deleted = await db
      .delete(memories)
      .where(and(eq(memories.id, memoryId), eq(memories.userId, userId)))
      .returning({ id: memories.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete memory:', error);
    throw new Error('Unable to delete memory from the database.', { cause: error });
  }
}

export async function clearMemoriesForUser(userId: number): Promise<number> {
  if (!isDatabaseConfigured) {
    let count = 0;
    for (const [id, row] of mockMemoriesById.entries()) {
      if (row.userId === userId) {
        mockMemoriesById.delete(id);
        count++;
      }
    }
    return count;
  }

  try {
    const deleted = await db
      .delete(memories)
      .where(eq(memories.userId, userId))
      .returning({ id: memories.id });
    return deleted.length;
  } catch (error) {
    console.error('Failed to clear memories:', error);
    throw new Error('Unable to clear memories from the database.', { cause: error });
  }
}
