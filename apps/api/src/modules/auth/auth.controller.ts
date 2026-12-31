import { Body, Controller, Get, Headers, HttpCode, Inject, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../../common/context.js';
import { Ip, Limit, Me, Public, SignedIn, zEmail, zod, zPassword, zText } from '../../common/http.js';
import { DEMO_ACCOUNTS, type DemoKey } from '../../demo/accounts.js';
import { AuthService, type NewSession } from './auth.service.js';

const Login = z.strictObject({ email: zEmail, password: z.string().min(1).max(200) });
const Email = z.strictObject({ email: zEmail });
const Code = z.strictObject({ email: zEmail, code: z.string().regex(/^\d{6}$/, 'Kod 6 haneli olmalı.'), fullName: zText(100, 3).optional() });
const TokenPassword = z.strictObject({ token: z.string().min(20).max(100), password: zPassword });
const ChangePassword = z.strictObject({ current: z.string().min(1).max(200), next: zPassword });
const Demo = z.strictObject({ key: z.enum(DEMO_ACCOUNTS.map((a) => a.key) as [DemoKey, ...DemoKey[]]) });

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  private start(res: Response, session: NewSession): { csrfToken: string } {
    const { name, options } = this.auth.cookie();
    res.cookie(name, session.token, options);
    return { csrfToken: session.csrfToken };
  }

  @Get('me') @Public()
  async me(@Me() user: AuthUser | undefined) {
    return { user: user ? await this.auth.describe(user) : null };
  }

  @Post('login') @Public() @Limit(60, 60) @HttpCode(200)
  async login(@Body(zod(Login)) body: z.infer<typeof Login>, @Ip() ip: string, @Headers('user-agent') ua: string, @Res({ passthrough: true }) res: Response) {
    return this.start(res, await this.auth.login(body.email, body.password, ip, ua));
  }

  @Post('code') @Public() @Limit(60, 600) @HttpCode(202)
  async code(@Body(zod(Email)) body: z.infer<typeof Email>) {
    await this.auth.requestCode(body.email);
    return { ok: true };
  }

  @Post('code/verify') @Public() @Limit(120, 600) @HttpCode(200)
  async verify(@Body(zod(Code)) body: z.infer<typeof Code>, @Headers('user-agent') ua: string, @Res({ passthrough: true }) res: Response) {
    return this.start(res, await this.auth.verifyCode(body.email, body.code, body.fullName, ua));
  }

  @Post('forgot') @Public() @Limit(30, 600) @HttpCode(202)
  async forgot(@Body(zod(Email)) body: z.infer<typeof Email>) {
    await this.auth.requestReset(body.email);
    return { ok: true };
  }

  @Post('reset') @Public() @Limit(10, 600) @HttpCode(200)
  async reset(@Body(zod(TokenPassword)) body: z.infer<typeof TokenPassword>, @Headers('user-agent') ua: string, @Res({ passthrough: true }) res: Response) {
    return this.start(res, await this.auth.setPasswordWithToken(body.token, 'PASSWORD_RESET', body.password, ua));
  }

  @Post('activate') @Public() @Limit(10, 600) @HttpCode(200)
  async activate(@Body(zod(TokenPassword)) body: z.infer<typeof TokenPassword>, @Headers('user-agent') ua: string, @Res({ passthrough: true }) res: Response) {
    return this.start(res, await this.auth.setPasswordWithToken(body.token, 'ACTIVATION', body.password, ua));
  }

  @Post('change-password') @SignedIn() @Limit(10, 600) @HttpCode(204)
  async changePassword(@Me() user: AuthUser, @Body(zod(ChangePassword)) body: z.infer<typeof ChangePassword>) {
    await this.auth.changePassword(user, body.current, body.next);
  }

  @Post('logout') @SignedIn() @HttpCode(204)
  async logout(@Me() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(user, false);
    res.clearCookie(this.auth.cookie().name, { path: '/' });
  }

  @Post('logout-all') @SignedIn() @HttpCode(204)
  async logoutAll(@Me() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(user, true);
    res.clearCookie(this.auth.cookie().name, { path: '/' });
  }

  @Get('demo') @Public()
  demoAccounts() {
    return this.auth.demoAccounts();
  }

  @Post('demo') @Public() @Limit(30, 60) @HttpCode(200)
  async demo(@Body(zod(Demo)) body: z.infer<typeof Demo>, @Headers('user-agent') ua: string, @Res({ passthrough: true }) res: Response) {
    return this.start(res, await this.auth.demoLogin(body.key, ua));
  }
}
