import { Injectable, UnauthorizedException } from '@nestjs/common';
import { SupabaseService } from '../../common/supabase.service';

@Injectable()
export class AuthService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async login(email: string, password: string) {
    if (!this.supabaseService.isConfigured) {
      throw new UnauthorizedException('Supabase Auth is not configured');
    }
    const { data, error } = await this.supabaseService.anon.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.session) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
      user: {
        id: data.user.id,
        email: data.user.email,
      },
    };
  }

  async refresh(refreshToken: string) {
    if (!this.supabaseService.isConfigured) {
      throw new UnauthorizedException('Supabase Auth is not configured');
    }
    const { data, error } = await this.supabaseService.anon.auth.refreshSession({
      refresh_token: refreshToken,
    });
    if (error || !data.session) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    return {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
    };
  }

  async logout(accessToken?: string) {
    if (accessToken) {
      this.supabaseService.tokenVerifier.invalidateToken(accessToken);
      if (this.supabaseService.isConfigured) {
        await this.supabaseService.admin.auth.admin.signOut(accessToken, 'local');
      }
    }
    return { ok: true };
  }

  async requestPasswordReset(email: string) {
    if (!this.supabaseService.isConfigured) {
      throw new UnauthorizedException('Supabase Auth is not configured');
    }
    const { error } = await this.supabaseService.anon.auth.resetPasswordForEmail(email);
    if (error) {
      throw new UnauthorizedException(error.message);
    }
    return { ok: true };
  }
}
