import {
  leastWornHandColor,
  newUserId,
  type AdminUser,
  type CurrentUser,
  type GlobalRole,
  type HandColorName,
  type PaletteName,
  type UserId,
  type UserListQuery,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { DATABASE, type Database, type Executor } from '../../database/database.module';
import { users, type UserRow } from '../../database/schema';

export type CreateUserInput = {
  email: string;
  passwordHash: string | null;
  oidcSubject?: string | null;
  displayName: string;
  firstName?: string | null;
  lastName?: string | null;
  globalRole: GlobalRole;
};

export type UpdateUserInput = {
  displayName?: string;
  firstName?: string | null;
  lastName?: string | null;
  globalRole?: GlobalRole;
  isActive?: boolean;
  passwordHash?: string;
  avatarVersion?: string | null;
  handColor?: HandColorName;
  palette?: PaletteName | null;
  deletionDueAt?: Date | null;
  oidcSubject?: string | null;
  welcomedAt?: Date;
  practicedAt?: Date;
};

@Injectable()
export class UserRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  // Emails are stored lowercased; callers must pass a normalised value.
  async findByEmail(email: string): Promise<UserRow | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.email, email), isNull(users.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  // The identity is the provider's issuer and subject, joined by a space.
  async findByOidcSubject(identity: string): Promise<UserRow | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.oidcSubject, identity), isNull(users.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  async findById(id: UserId): Promise<UserRow | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  async create(input: CreateUserInput, executor: Executor = this.db): Promise<UserRow> {
    const [row] = await executor
      .insert(users)
      .values({
        id: newUserId(),
        email: input.email,
        passwordHash: input.passwordHash,
        oidcSubject: input.oidcSubject ?? null,
        displayName: input.displayName,
        firstName: input.firstName ?? null,
        lastName: input.lastName ?? null,
        // Counted without a lock: two accounts made at once may share a colour.
        handColor: leastWornHandColor(await this.countHandColors(executor)),
        globalRole: input.globalRole,
      })
      .returning();

    if (!row) throw new Error('Insert into users returned no row');
    return row;
  }

  private async countHandColors(executor: Executor): Promise<ReadonlyMap<string, number>> {
    const rows = await executor
      .select({ color: users.handColor, count: sql<number>`count(*)::int` })
      .from(users)
      .where(isNull(users.deletedAt))
      .groupBy(users.handColor);
    return new Map(rows.map((row) => [row.color, row.count]));
  }

  async countAll(): Promise<number> {
    const [row] = await this.db.select({ count: sql<number>`count(*)::int` }).from(users);
    return row?.count ?? 0;
  }

  async list(query: UserListQuery): Promise<{ rows: UserRow[]; total: number }> {
    const filter = query.search
      ? and(isNull(users.deletedAt), matchesSearch(query.search))
      : isNull(users.deletedAt);

    const [rows, [counted]] = await Promise.all([
      this.db
        .select()
        .from(users)
        .where(filter)
        .orderBy(users.createdAt)
        .limit(query.limit)
        .offset(query.offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(filter),
    ]);

    return { rows, total: counted?.count ?? 0 };
  }

  async update(id: UserId, patch: UpdateUserInput): Promise<UserRow | null> {
    const [row] = await this.db
      .update(users)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .returning();
    return row ?? null;
  }

  async countActiveSuperAdmins(): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(
        and(eq(users.globalRole, 'super_admin'), eq(users.isActive, true), isNull(users.deletedAt)),
      );
    return row?.count ?? 0;
  }
}

const matchesSearch = (search: string) => {
  const pattern = `%${search.toLowerCase()}%`;
  return or(ilike(users.email, pattern), ilike(users.displayName, pattern));
};

export const avatarAddress = (userId: string, version: string | null): string | null =>
  version === null ? null : `/api/assets/avatars/${userId}?v=${version}`;

export const toCurrentUser = (row: UserRow): CurrentUser => ({
  id: row.id as UserId,
  email: row.email,
  displayName: row.displayName,
  firstName: row.firstName,
  lastName: row.lastName,
  avatarUrl: avatarAddress(row.id, row.avatarVersion),
  handColor: row.handColor,
  palette: row.palette,
  globalRole: row.globalRole,
  hasPassword: row.passwordHash !== null,
  welcomed: row.welcomedAt !== null,
  practiced: row.practicedAt !== null,
  createdAt: row.createdAt.toISOString(),
});

// The password hash never leaves the repository; the admin list only learns whether one exists.
export const toAdminUser = (row: UserRow): AdminUser => ({
  id: row.id as UserId,
  email: row.email,
  displayName: row.displayName,
  globalRole: row.globalRole,
  isActive: row.isActive,
  hasPassword: row.passwordHash !== null,
  avatarUrl: avatarAddress(row.id, row.avatarVersion),
  deletionDueAt: row.deletionDueAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});
