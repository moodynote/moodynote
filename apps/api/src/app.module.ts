import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { AccessTokenGuard } from './common/guards/access-token.guard';
import { GlobalRoleGuard } from './common/guards/global-role.guard';
import { WorkspaceRoleGuard } from './common/guards/workspace-role.guard';
import { RateLimitGuard } from './common/rate-limit/rate-limit.guard';
import { UserRateLimitGuard } from './common/rate-limit/user-rate-limit';
import { RateLimitInterceptor } from './common/rate-limit/rate-limit.interceptor';
import { RateLimitModule } from './common/rate-limit/rate-limit.module';
import { ConfigModule } from './config/config.module';
import { parseEnv } from './config/env';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { AssetModule } from './modules/asset/asset.module';
import { AuthModule } from './modules/auth/auth.module';
import { BoardModule } from './modules/board/board.module';
import { CommentModule } from './modules/comment/comment.module';
import { NotificationModule } from './modules/notification/notification.module';
import { GroupModule } from './modules/group/group.module';
import { InstanceModule } from './modules/instance/instance.module';
import { InviteModule } from './modules/invite/invite.module';
import { LinkModule } from './modules/link/link.module';
import { PermissionModule } from './modules/permission/permission.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { SearchModule } from './modules/search/search.module';
import { ShareModule } from './modules/share/share.module';
import { AuditModule } from './modules/audit/audit.module';
import { ShortcutModule } from './modules/shortcut/shortcut.module';
import { AccountModule } from './modules/account/account.module';
import { TemplateModule } from './modules/template/template.module';
import { TrashModule } from './modules/trash/trash.module';
import { UserModule } from './modules/user/user.module';
import { VersionModule } from './modules/version/version.module';
import { WebhookModule } from './modules/webhook/webhook.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';
import { RedisModule } from './redis/redis.module';

const env = parseEnv(process.env);

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: env.LOG_LEVEL,
        transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined,
        redact: ['req.headers.authorization', 'req.headers.cookie'],
        autoLogging: { ignore: (req) => req.url?.startsWith('/api/health') === true },
      },
    }),
    ConfigModule,
    DatabaseModule,
    RedisModule,
    RateLimitModule,
    AuthModule,
    RealtimeModule,
    PermissionModule,
    WorkspaceModule,
    BoardModule,
    ShortcutModule,
    SearchModule,
    VersionModule,
    CommentModule,
    NotificationModule,
    AssetModule,
    LinkModule,
    GroupModule,
    UserModule,
    AccountModule,
    TrashModule,
    InviteModule,
    InstanceModule,
    HealthModule,
    ShareModule,
    AuditModule,
    WebhookModule,
    TemplateModule,
  ],
  providers: [
    // Order matters: rate limiting, then authentication, whose claims the role guards read.
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: AccessTokenGuard },
    { provide: APP_GUARD, useClass: GlobalRoleGuard },
    { provide: APP_GUARD, useClass: WorkspaceRoleGuard },
    { provide: APP_GUARD, useClass: UserRateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: RateLimitInterceptor },
  ],
})
export class AppModule {}
