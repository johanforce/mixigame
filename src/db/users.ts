import { db, isDatabaseConfigured } from './index.ts';
import { users } from './schema.ts';

const memoryUsers = new Map<string, { id: number; uid: string; email: string; createdAt: Date }>();
let nextMemoryUserId = 1;

export async function getOrCreateUser(uid: string, email: string) {
  if (!isDatabaseConfigured) {
    const existing = memoryUsers.get(uid);
    if (existing) {
      existing.email = email;
      return existing;
    }
    const created = { id: nextMemoryUserId++, uid, email, createdAt: new Date() };
    memoryUsers.set(uid, created);
    return created;
  }

  try {
    const result = await db
      .insert(users)
      .values({ uid, email })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
