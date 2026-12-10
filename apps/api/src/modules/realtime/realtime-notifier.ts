import type { BoardId, UserId, WorkspaceId } from '@moodynote/shared-types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { SERVICE_AUDIENCE } from '../auth/token.service';

// Short, so that a leaked token is worth little.
const SERVICE_TOKEN_TTL_SECONDS = 60;

const REALTIME_CALL_TIMEOUT_MS = 2_000;

// Limits set by the realtime service.
const MAX_IDS_PER_CALL = 10_000;
const MAX_NOTIFIED_USERS_PER_CALL = 1_000;

@Injectable()
export class RealtimeNotifier {
  private readonly logger = new Logger(RealtimeNotifier.name);
  private readonly jwt = new JwtService({});

  constructor(@Inject(ENV) private readonly env: Env) {}

  async accessChanged(userIds: readonly UserId[]): Promise<void> {
    for (let start = 0; start < userIds.length; start += MAX_IDS_PER_CALL) {
      const batch = userIds.slice(start, start + MAX_IDS_PER_CALL);
      await this.post(
        'access-changed',
        { userIds: batch },
        `an access change for ${String(batch.length)} users`,
      );
    }
  }

  async boardsChanged(workspaceId: WorkspaceId, boardIds: readonly BoardId[]): Promise<void> {
    for (let start = 0; start < boardIds.length; start += MAX_IDS_PER_CALL) {
      const batch = boardIds.slice(start, start + MAX_IDS_PER_CALL);
      await this.post(
        'boards-changed',
        { workspaceId, boardIds: batch },
        `a change to ${String(batch.length)} boards`,
      );
    }
  }

  async commentsChanged(boardId: BoardId): Promise<void> {
    await this.post('comments-changed', { boardId }, 'a change to the comments of a board');
  }

  async notificationsChanged(userIds: readonly UserId[]): Promise<void> {
    for (let start = 0; start < userIds.length; start += MAX_NOTIFIED_USERS_PER_CALL) {
      const batch = userIds.slice(start, start + MAX_NOTIFIED_USERS_PER_CALL);
      await this.post(
        'notifications-changed',
        { userIds: batch },
        `the notifications of ${String(batch.length)} users`,
      );
    }
  }

  private async post(route: string, body: unknown, description: string): Promise<void> {
    const url = `${this.env.REALTIME_INTERNAL_URL.replace(/\/+$/, '')}/internal/${route}`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.signServiceToken()}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REALTIME_CALL_TIMEOUT_MS),
      });
      if (!response.ok) {
        this.logger.warn(
          `The realtime service answered ${String(response.status)} to ${description}`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Could not tell the realtime service about ${description}: ${String(error)}`,
      );
    }
  }

  private signServiceToken(): string {
    return this.jwt.sign(
      { sub: 'api' },
      {
        secret: this.env.JWT_SECRET,
        audience: SERVICE_AUDIENCE,
        expiresIn: SERVICE_TOKEN_TTL_SECONDS,
      },
    );
  }
}
