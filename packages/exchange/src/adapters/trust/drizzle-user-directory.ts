import { auth_users } from '@engagement-exchange/db';
import type { Executor } from '@engagement-exchange/ledger';
import { eq, sql } from 'drizzle-orm';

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
  byId: async (id: string): Promise<DirectoryUser | undefined> => {
    const [row] = await db
      .select({ id: auth_users.id, email: auth_users.email, name: auth_users.name })
      .from(auth_users)
      .where(eq(auth_users.id, id));
    return row;
  },
});
