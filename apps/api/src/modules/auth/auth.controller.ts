import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { LoginSchema } from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { AppCacheService } from '../../common/app-cache.service';
import { Public } from '../../common/permissions.decorator';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthService } from './auth.service';

class LoginDto {
  @ApiProperty({ example: 'admin@retailerp.local' })
  email!: string;

  @ApiProperty({ example: 'StrongPass123!' })
  password!: string;
}

const RefreshSchema = z.object({ refreshToken: z.string().min(10) });
const ResetSchema = z.object({ email: z.string().email() });

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly cache: AppCacheService,
  ) {}

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Sign in with Supabase email and password' })
  login(@Body(new ZodValidationPipe(LoginSchema)) body: LoginDto) {
    return this.authService.login(body.email, body.password);
  }

  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Refresh Supabase access session' })
  refresh(@Body(new ZodValidationPipe(RefreshSchema)) body: { refreshToken: string }) {
    return this.authService.refresh(body.refreshToken);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Get verified tenant, employee, role, permission, and location context' })
  me(@CurrentUser() user: AuthenticatedContext) {
    return user;
  }

  @ApiBearerAuth()
  @Post('logout')
  @ApiOperation({ summary: 'Revoke current Supabase session' })
  logout(@CurrentUser() user: AuthenticatedContext, @Req() req: { accessToken?: string }) {
    this.cache.invalidatePrefix('auth:ctx:');
    if (user?.userId) {
      this.cache.invalidatePrefix(`auth:ctx:`);
    }
    return this.authService.logout(req.accessToken);
  }

  @Public()
  @Post('password-reset')
  @ApiOperation({ summary: 'Trigger Supabase password reset email' })
  resetPassword(@Body(new ZodValidationPipe(ResetSchema)) body: { email: string }) {
    return this.authService.requestPasswordReset(body.email);
  }
}
