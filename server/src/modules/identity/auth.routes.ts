import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { UnauthenticatedError } from '../../core/errors.js';
import { PERMISSIONS, ROLES } from '../../core/permissions.js';
import { getAuth, requireSession, SESSION_COOKIE } from '../../plugins/auth.js';
import type { AccountService } from './account.service.js';
import type { AuthService } from './auth.service.js';
import type { MfaService } from './mfa.service.js';
import type { OtpLoginService } from './otp-login.service.js';
import type { IssuedSession } from './session-issuer.js';

const MFA_COOKIE = 'ls_mfa';
const MFA_COOKIE_PATH = '/api/v1/auth/mfa';

const currentUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().nullable(),
  phoneE164: z.string().nullable(),
  fullName: z.string(),
  roles: z.array(z.enum(ROLES)),
  activeRole: z.enum(ROLES),
  permissions: z.array(z.enum(PERMISSIONS)),
  mfaEnabled: z.boolean(),
  gates: z.array(z.enum(['MFA_SETUP_REQUIRED', 'TERMS_PENDING'])),
});

const signedIn = z.object({ status: z.literal('AUTHENTICATED'), user: currentUserSchema });
const accepted = z.object({ message: z.string() });
const sixDigits = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');
const email = z.string().trim().email().max(254);
const newPassword = z.string().min(1).max(128);
const linkToken = z.string().min(20).max(200);

export interface AuthRoutesOptions {
  authService: AuthService;
  otpLoginService: OtpLoginService;
  mfaService: MfaService;
  accountService: AccountService;
  cookieSecure: boolean;
  loginRateLimitPerMinute: number;
}

/** /api/v1/auth: every way of proving identity (LLD 2.1, UC-70). */
export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (app, opts) => {
  const { authService, otpLoginService, mfaService, accountService, cookieSecure } = opts;
  // Brute-force protection per IP on every unauthenticated auth endpoint, on top of per-account lockout.
  const limited = { rateLimit: { max: opts.loginRateLimitPerMinute, timeWindow: '1 minute', keyGenerator: (request: FastifyRequest) => request.ip } };
  const meta = (request: FastifyRequest) => ({ ip: request.ip, userAgent: request.headers['user-agent'], requestId: request.id });

  const startSession = async (request: FastifyRequest, reply: FastifyReply, session: IssuedSession) => {
    reply.setCookie(SESSION_COOKIE, session.token, { httpOnly: true, secure: cookieSecure, sameSite: 'lax', path: '/', expires: session.expiresAt });
    const auth = await authService.authenticate(session.token, { ip: request.ip, requestId: request.id });
    return { status: 'AUTHENTICATED' as const, user: await authService.currentUser(auth) };
  };

  // ── Password (+ TOTP) ────────────────────────────────────────────
  app.post(
    '/login',
    {
      config: limited,
      schema: {
        body: z.object({ email, password: z.string().min(1).max(128) }),
        response: { 200: z.union([signedIn, z.object({ status: z.literal('MFA_REQUIRED') })]) },
      },
    },
    async (request, reply) => {
      const result = await authService.login(request.body.email, request.body.password, meta(request));
      if (result.status === 'MFA_REQUIRED') {
        reply.setCookie(MFA_COOKIE, result.challengeToken, {
          httpOnly: true, secure: cookieSecure, sameSite: 'strict', path: MFA_COOKIE_PATH, expires: result.expiresAt,
        });
        return { status: 'MFA_REQUIRED' as const };
      }
      return startSession(request, reply, result.session);
    },
  );

  app.post(
    '/mfa/verify',
    { config: limited, schema: { body: z.object({ code: sixDigits }), response: { 200: signedIn } } },
    async (request, reply) => {
      const challenge = request.cookies[MFA_COOKIE];
      if (!challenge) throw new UnauthenticatedError('Your sign-in expired. Please sign in again.');
      const { session } = await authService.verifyMfaChallenge(challenge, request.body.code, meta(request));
      reply.clearCookie(MFA_COOKIE, { path: MFA_COOKIE_PATH });
      return startSession(request, reply, session);
    },
  );

  app.post(
    '/mfa/setup',
    { preHandler: requireSession, schema: { response: { 200: z.object({ secret: z.string(), otpauthUri: z.string() }) } } },
    async (request) => mfaService.beginSetup(getAuth(request)),
  );

  app.post(
    '/mfa/enable',
    { preHandler: requireSession, config: limited, schema: { body: z.object({ code: sixDigits }), response: { 204: z.null() } } },
    async (request, reply) => {
      await mfaService.enable(getAuth(request), request.body.code);
      return reply.status(204).send(null);
    },
  );

  // ── Parent mobile OTP ────────────────────────────────────────────
  app.post(
    '/otp/request',
    { config: limited, schema: { body: z.object({ phone: z.string().trim().min(10).max(20) }), response: { 202: accepted } } },
    async (request, reply) => {
      await otpLoginService.request(request.body.phone, meta(request));
      return reply.status(202).send({ message: 'If this number is registered with us, a code is on its way on WhatsApp.' });
    },
  );

  app.post(
    '/otp/verify',
    { config: limited, schema: { body: z.object({ phone: z.string().trim().min(10).max(20), code: sixDigits }), response: { 200: signedIn } } },
    async (request, reply) => {
      const { session } = await otpLoginService.verify(request.body.phone, request.body.code, meta(request));
      return startSession(request, reply, session);
    },
  );

  // ── Invite links and password reset ──────────────────────────────
  app.post(
    '/invite/inspect',
    { config: limited, schema: { body: z.object({ token: linkToken }), response: { 200: z.object({ fullName: z.string(), email: z.string().nullable() }) } } },
    async (request) => accountService.inspectInvite(request.body.token),
  );

  app.post(
    '/invite/accept',
    { config: limited, schema: { body: z.object({ token: linkToken, password: newPassword }), response: { 204: z.null() } } },
    async (request, reply) => {
      await accountService.acceptInvite(request.body.token, request.body.password, meta(request));
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/password/forgot',
    { config: limited, schema: { body: z.object({ email }), response: { 202: accepted } } },
    async (request, reply) => {
      await accountService.forgotPassword(request.body.email, meta(request));
      return reply.status(202).send({ message: 'If an account exists for this email, a reset link is on its way.' });
    },
  );

  app.post(
    '/password/reset',
    { config: limited, schema: { body: z.object({ token: linkToken, password: newPassword }), response: { 204: z.null() } } },
    async (request, reply) => {
      await accountService.resetPassword(request.body.token, request.body.password, meta(request));
      reply.clearCookie(SESSION_COOKIE, { path: '/' });
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/password/change',
    { preHandler: requireSession, config: limited, schema: { body: z.object({ currentPassword: z.string().min(1).max(128), newPassword }), response: { 204: z.null() } } },
    async (request, reply) => {
      await accountService.changePassword(getAuth(request).userId, request.body.currentPassword, request.body.newPassword, meta(request));
      reply.clearCookie(SESSION_COOKIE, { path: '/' });
      return reply.status(204).send(null);
    },
  );

  // ── Session ──────────────────────────────────────────────────────
  app.post('/logout', { preHandler: requireSession, schema: { response: { 204: z.null() } } }, async (request, reply) => {
    await authService.logout(getAuth(request));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.status(204).send(null);
  });

  app.get('/me', { preHandler: requireSession, schema: { response: { 200: currentUserSchema } } }, async (request) =>
    authService.currentUser(getAuth(request)),
  );
};
