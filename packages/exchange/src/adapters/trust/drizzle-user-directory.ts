import { auth_users } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { asc, eq, ilike, or, sql } from 'drizzle-orm';

export interface DirectoryUser {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

export const drizzleUserDirectory = (db: Executor) => ({
  byEmail: async (email: string): Promise<DirectoryUser | undefined> => {
    const [row] = await db
      .select({ id: auth_users.id, email: auth_users.email, name: auth_users.name })
      .from(auth_users)
      .where(sql`lower(${auth_users.email}) = lower(${email})`);
    return row;
  },
  search: (term: string, limit: number): Promise<readonly DirectoryUser[]> => {
    const pattern = `%${term.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
    return db
      .select({ id: auth_users.id, email: auth_users.email, name: auth_users.name })
      .from(auth_users)
      .where(or(ilike(auth_users.email, pattern), ilike(auth_users.name, pattern)))
      .orderBy(asc(auth_users.name), asc(auth_users.email))
      .limit(limit);
  },
  byId: async (id: string): Promise<DirectoryUser | undefined> => {
    const [row] = await db
      .select({ id: auth_users.id, email: auth_users.email, name: auth_users.name })
      .from(auth_users)
      .where(eq(auth_users.id, id));
    return row;
  },
});
