import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AssetModule } from '../asset/asset.module';
import { InstanceRepository } from '../instance/instance.repository';
import { InviteRepository } from '../invite/invite.repository';
import { UserRepository } from '../user/user.repository';
import { ApiKeyController } from './api-key.controller';
import { ApiKeyService } from './api-key.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';
import { OidcService } from './oidc/oidc.service';

// Global: the application-wide access token guard needs TokenService.
@Global()
@Module({
  imports: [JwtModule.register({}), AssetModule],
  controllers: [AuthController, ApiKeyController],
  providers: [
    AuthService,
    ApiKeyService,
    PasswordService,
    TokenService,
    OidcService,
    UserRepository,
    InstanceRepository,
    InviteRepository,
  ],
  exports: [
    OidcService,
    TokenService,
    ApiKeyService,
    PasswordService,
    UserRepository,
    InstanceRepository,
    InviteRepository,
  ],
})
export class AuthModule {}
