import type { D1Database } from '../db/types.ts';
import { PalletTrackDbService, type AuthenticatedUser } from './palletTrackDbService.ts';
import { realtimeBroker } from '../realtime/realtimeHub.ts';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function errorResponse(
  message: string,
  status = 400,
  code?: string,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(
    JSON.stringify({
      error: message,
      code: code || 'BAD_REQUEST',
    }),
    {
      status,
      headers: {
        'Content-Type': 'application/json',
        ...CORS_HEADERS,
        ...extraHeaders,
      },
    }
  );
}

export function extractSessionTokenFromRequest(request: Request): string | null {
  try {
    const url = new URL(request.url);
    const queryToken = url.searchParams.get('token');
    if (queryToken && queryToken.trim()) {
      return queryToken.trim();
    }
  } catch {
    // Ignore URL parse error
  }
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    const match = cookieHeader.match(/(?:^|;\s*)pallettrack_session=([^;]+)/);
    if (match) {
      return decodeURIComponent(match[1].trim());
    }
  }
  return null;
}

function extractToken(request: Request): string | null {
  return extractSessionTokenFromRequest(request);
}

function buildSetCookieHeader(token: string, maxAge = 28800): string {
  return `pallettrack_session=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`;
}

function buildClearCookieHeader(): string {
  return `pallettrack_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
}

function isAdminRole(role?: string): boolean {
  const r = (role || '').trim().toLowerCase();
  return r === 'super_admin' || r === 'business_owner' || r === 'admin';
}

function isSupervisorOrAdminRole(role?: string): boolean {
  const r = (role || '').trim().toLowerCase();
  return r === 'super_admin' || r === 'business_owner' || r === 'admin' || r === 'supervisor';
}

function isEmployeeRole(role?: string): boolean {
  const r = (role || '').trim().toLowerCase();
  return r === 'employee' || r === 'operator';
}

function resolveErrorStatus(err: any, fallback = 400): { status: number; code: string } {
  if (typeof err?.status === 'number') {
    const code =
      err?.code ||
      (err.status === 403
        ? 'FORBIDDEN'
        : err.status === 404
        ? 'NOT_FOUND'
        : err.status === 409
        ? 'CONFLICT'
        : 'BAD_REQUEST');
    return { status: err.status, code };
  }
  const msg = String(err?.message || '');
  if (msg.startsWith('Forbidden:')) return { status: 403, code: 'FORBIDDEN' };
  if (msg.toLowerCase().includes('not found')) return { status: 404, code: 'NOT_FOUND' };
  return { status: fallback, code: err?.code || 'BAD_REQUEST' };
}

export async function handlePalletTrackApiRequest(
  request: Request,
  db: D1Database,
  env?: { INITIAL_SETUP_SECRET?: string; [key: string]: unknown }
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: CORS_HEADERS,
    });
  }

  if (!path.startsWith('/api/')) {
    return null;
  }

  const defaultSuperAdminPin =
    (env && typeof env === 'object' && 'SUPER_ADMIN_PIN' in env
      ? String(env.SUPER_ADMIN_PIN ?? '').trim()
      : typeof process !== 'undefined' && process.env?.SUPER_ADMIN_PIN
      ? String(process.env.SUPER_ADMIN_PIN).trim()
      : '');

  const service = new PalletTrackDbService(db, { defaultSuperAdminPin });
  const userAgent = request.headers.get('user-agent') || undefined;
  const ipAddress =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for') ||
    undefined;

  const expectedSetupSecret =
    (env && typeof env === 'object' && 'INITIAL_SETUP_SECRET' in env
      ? String(env.INITIAL_SETUP_SECRET ?? '').trim()
      : typeof process !== 'undefined' && process.env?.INITIAL_SETUP_SECRET
      ? String(process.env.INITIAL_SETUP_SECRET).trim()
      : '');

  const configuredBusinessId =
    (env && typeof env === 'object' && 'BUSINESS_ID' in env
      ? String(env.BUSINESS_ID ?? '').trim()
      : typeof process !== 'undefined' && process.env?.BUSINESS_ID
      ? String(process.env.BUSINESS_ID).trim()
      : '');

  try {
    await service.ensureSchemaReady();

    // -------------------------------------------------------------------------
    // 1. Health check
    // -------------------------------------------------------------------------
    if (path === '/api/health') {
      try {
        const ping = await db.prepare('SELECT 1 as alive').first();
        const prov = await service.getProvisionStatus();
        const hasGeminiKey = Boolean(
          (typeof env?.GEMINI_API_KEY === 'string' && env.GEMINI_API_KEY.trim().length > 0) ||
            (typeof process !== 'undefined' && process.env?.GEMINI_API_KEY?.trim())
        );
        return jsonResponse({
          status: 'ok',
          app: 'PalletTick',
          tagline: 'Track every part. Every pallet. Every order.',
          database: 'Cloudflare D1 (centralised)',
          dbConnected: Boolean(ping),
          geminiConfigured: hasGeminiKey,
          hasSuperAdmin: prov.hasSuperAdmin,
          hasAdmin: prov.hasAdmin,
          adminCount: prov.adminCount,
          totalUsers: prov.totalUsers,
          multiBusiness: true,
          timestamp: new Date().toISOString(),
        });
      } catch (err: any) {
        return jsonResponse(
          {
            status: 'degraded',
            app: 'PalletTick',
            database: 'Cloudflare D1 (error)',
            dbConnected: false,
            error: err?.message,
            timestamp: new Date().toISOString(),
          },
          500
        );
      }
    }

    // -------------------------------------------------------------------------
    // 2. Public Authentication & Business Registration / Invite Acceptance
    // -------------------------------------------------------------------------

    if (path === '/api/auth/provision-status' && method === 'GET') {
      const status = await service.getProvisionStatus();
      return jsonResponse(status);
    }

    // GET /api/auth/login-directory?businessId=... or ?business=...
    if (path === '/api/auth/login-directory' && method === 'GET') {
      const requestedBizId = (
        url.searchParams.get('businessId') ||
        url.searchParams.get('business') ||
        ''
      ).trim();
      const targetBizId = requestedBizId || configuredBusinessId || null;
      const directory = await service.listLoginDirectory(targetBizId);
      return jsonResponse(
        {
          users: directory.users,
          businessId: directory.businessId,
          businessName: directory.businessName,
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    // POST /api/businesses/register (Public self-service business creation -> Business Owner)
    if (path === '/api/businesses/register' && method === 'POST') {
      const body: any = await request.json().catch(() => ({}));
      try {
        const result = await service.registerBusiness({
          businessName: body.businessName,
          industry: body.industry,
          abn: body.abn,
          contactEmail: body.contactEmail,
          contactPhone: body.contactPhone,
          address: body.address,
          siteName: body.siteName,
          siteCode: body.siteCode,
          ownerName: body.ownerName,
          ownerCode: body.ownerCode ?? body.ownerEmployeeCode,
          ownerPin: body.ownerPin,
          userAgent,
          ipAddress,
        });
        return jsonResponse(
          {
            success: true,
            business: result.business,
            user: result.user,
            token: result.token,
            expiresAt: result.expiresAt,
            requiresBusinessSelection: false,
            message: `Business "${result.business.name}" created successfully.`,
          },
          201,
          { 'Set-Cookie': buildSetCookieHeader(result.token) }
        );
      } catch (err: any) {
        const { status, code } = resolveErrorStatus(err, 400);
        return errorResponse(err?.message || 'Failed to register business', status, code);
      }
    }

    // POST /api/businesses/invites/accept (Join an existing business via invite code)
    if (path === '/api/businesses/invites/accept' && method === 'POST') {
      const body: any = await request.json().catch(() => ({}));
      try {
        const result = await service.acceptBusinessInvite({
          inviteCode: body.inviteCode,
          employeeName: body.employeeName,
          employeeCode: body.employeeCode,
          pin: body.pin,
          existingAccount: Boolean(body.existingAccount) || body.mode === 'existing',
          userAgent,
          ipAddress,
        });
        return jsonResponse(
          {
            success: true,
            user: result.user,
            token: result.token,
            expiresAt: result.expiresAt,
            activeBusiness: result.activeBusiness,
            requiresBusinessSelection: false,
            message: 'Invite accepted successfully.',
          },
          201,
          { 'Set-Cookie': buildSetCookieHeader(result.token) }
        );
      } catch (err: any) {
        const { status, code } = resolveErrorStatus(err, 400);
        return errorResponse(err?.message || 'Failed to accept business invite', status, code);
      }
    }

    // POST /api/auth/setup-admin (One-time initial Super Admin provisioning)
    if (path === '/api/auth/setup-admin' && method === 'POST') {
      const body: any = await request.json().catch(() => ({}));
      if (!body.employeeName || !body.employeeCode || !body.pin) {
        return errorResponse(
          'Missing required fields: employeeName, employeeCode, and 4-digit pin are required.',
          400,
          'MISSING_FIELDS'
        );
      }
      try {
        const result = await service.setupInitialAdmin({
          employeeName: body.employeeName,
          employeeCode: body.employeeCode,
          pin: body.pin,
          setupSecret: typeof body.setupSecret === 'string' ? body.setupSecret : '',
          expectedSetupSecret,
          userAgent,
          ipAddress,
        });
        return jsonResponse(
          {
            success: true,
            user: result.user,
            token: result.token,
            expiresAt: result.expiresAt,
            requiresBusinessSelection: result.requiresBusinessSelection,
            message: 'Initial Super Admin provisioned successfully.',
          },
          201,
          { 'Set-Cookie': buildSetCookieHeader(result.token) }
        );
      } catch (err: any) {
        const statusCode =
          typeof err?.status === 'number'
            ? err.status
            : err?.code === 'SETUP_SECRET_NOT_CONFIGURED' || err?.code === 'SETUP_SECRET_WEAK'
            ? 503
            : err?.code === 'SETUP_RATE_LIMITED'
            ? 429
            : err?.code === 'SETUP_ALREADY_COMPLETED' || err?.code === 'INVALID_SETUP_SECRET'
            ? 403
            : 400;
        return errorResponse(
          err?.message || 'Failed to provision initial Super Admin',
          statusCode,
          err?.code || 'SETUP_FAILED'
        );
      }
    }

    // POST /api/auth/login (4-digit passcode authentication with lockout protection & multi-business detection)
    if (path === '/api/auth/login' && method === 'POST') {
      const body: any = await request.json().catch(() => ({}));
      const { employeeCode, pin, businessId } = body;
      if (!employeeCode || !pin) {
        return errorResponse('Invalid Employee ID or passcode', 401, 'INVALID_CREDENTIALS');
      }

      try {
        const result = await service.loginWithPin(
          employeeCode,
          pin,
          userAgent,
          ipAddress,
          (typeof businessId === 'string' ? businessId.trim() : '') || configuredBusinessId || null
        );
        return jsonResponse(
          {
            success: true,
            user: result.user,
            token: result.token,
            expiresAt: result.expiresAt,
            activeBusiness: result.activeBusiness,
            businesses: result.businesses,
            requiresBusinessSelection: result.requiresBusinessSelection,
          },
          200,
          { 'Set-Cookie': buildSetCookieHeader(result.token) }
        );
      } catch (err: any) {
        const msg = err?.message || 'Invalid Employee ID or passcode';
        const isLockout = msg.includes('locked');
        const isDeactivated = msg.includes('deactivated') || msg.includes('not currently assigned');
        return errorResponse(
          msg,
          isLockout ? 429 : isDeactivated ? 403 : 401,
          isLockout ? 'ACCOUNT_LOCKED' : isDeactivated ? 'ACCOUNT_DEACTIVATED' : 'INVALID_CREDENTIALS'
        );
      }
    }

    // POST /api/auth/logout
    if (path === '/api/auth/logout' && method === 'POST') {
      const token = extractToken(request);
      if (token) {
        realtimeBroker.disconnectSessionToken(token);
        await service.revokeSession(token);
      }
      return jsonResponse(
        { success: true, message: 'Logged out successfully.' },
        200,
        { 'Set-Cookie': buildClearCookieHeader() }
      );
    }

    // GET /api/auth/session
    if (path === '/api/auth/session' && method === 'GET') {
      const token = extractToken(request);
      if (!token) {
        return errorResponse('No active session token provided', 401, 'UNAUTHORIZED');
      }
      const user = await service.validateSession(token);
      if (!user) {
        return errorResponse(
          'Session expired or invalid. Please log in again.',
          401,
          'SESSION_EXPIRED',
          { 'Set-Cookie': buildClearCookieHeader() }
        );
      }
      return jsonResponse({
        authenticated: true,
        user,
        requiresBusinessSelection:
          !user.activeBusinessId && (user.globalRole === 'super_admin' || user.businesses.length > 0),
      });
    }

    // -------------------------------------------------------------------------
    // Session & Business Context Guards
    // -------------------------------------------------------------------------
    async function authenticateSession(): Promise<{ user: AuthenticatedUser; token: string } | Response> {
      const token = extractToken(request);
      if (!token) {
        return errorResponse(
          'Authentication required. Please log in with your 4-digit PIN.',
          401,
          'UNAUTHORIZED'
        );
      }
      const user = await service.validateSession(token);
      if (!user) {
        return errorResponse(
          'Session expired or invalid. Please log in again.',
          401,
          'SESSION_EXPIRED',
          { 'Set-Cookie': buildClearCookieHeader() }
        );
      }
      return { user, token };
    }

    async function authenticateBusinessSession(): Promise<
      { user: AuthenticatedUser; token: string; businessId: string } | Response
    > {
      const auth = await authenticateSession();
      if (auth instanceof Response) return auth;
      if (!auth.user.activeBusinessId) {
        return errorResponse(
          'Please select an active business workspace before continuing.',
          409,
          'BUSINESS_SELECTION_REQUIRED'
        );
      }
      return {
        user: auth.user,
        token: auth.token,
        businessId: auth.user.activeBusinessId,
      };
    }

    // -------------------------------------------------------------------------
    // 2b. Authenticated Multi-Business Switching & Workspace Listing
    // -------------------------------------------------------------------------

    // POST /api/auth/change-pin (Self-service passcode update — first login with 0000 or Settings)
    if (path === '/api/auth/change-pin' && method === 'POST') {
      const auth = await authenticateSession();
      if (auth instanceof Response) return auth;
      const body: any = await request.json().catch(() => ({}));
      try {
        const result = await service.changeOwnPin(
          auth.user,
          {
            currentPin: typeof body.currentPin === 'string' ? body.currentPin : undefined,
            newPin: typeof body.newPin === 'string' ? body.newPin : '',
            isFirstLoginSetup: Boolean(body.isFirstLoginSetup),
          },
          auth.token
        );
        return jsonResponse(result, 200);
      } catch (err: any) {
        const { status, code } = resolveErrorStatus(err, 400);
        return errorResponse(err?.message || 'Failed to update passcode', status, code);
      }
    }

    // POST /api/auth/switch-business
    if (path === '/api/auth/switch-business' && method === 'POST') {
      const auth = await authenticateSession();
      if (auth instanceof Response) return auth;

      const body: any = await request.json().catch(() => ({}));
      const targetBizId = String(body?.businessId || '').trim();
      if (!targetBizId) {
        return errorResponse('businessId is required.', 400, 'MISSING_BUSINESS_ID');
      }

      try {
        const updatedUser = await service.switchBusiness(auth.token, auth.user, targetBizId);
        // Disconnect old WebSocket room so client cleanly reconnects to the new business room
        realtimeBroker.disconnectSessionToken(auth.token, 'Switched business workspace');
        return jsonResponse({
          success: true,
          user: updatedUser,
          activeBusinessId: updatedUser.activeBusinessId,
          activeBusinessName: updatedUser.activeBusinessName,
          businesses: updatedUser.businesses,
        });
      } catch (err: any) {
        const { status, code } = resolveErrorStatus(err, 403);
        return errorResponse(err?.message || 'Unable to switch business', status, code);
      }
    }

    // GET /api/businesses (List businesses the current user belongs to)
    if (path === '/api/businesses' && method === 'GET') {
      const auth = await authenticateSession();
      if (auth instanceof Response) return auth;
      return jsonResponse({
        businesses: auth.user.businesses,
        activeBusinessId: auth.user.activeBusinessId,
        activeBusinessName: auth.user.activeBusinessName,
      });
    }

    // -------------------------------------------------------------------------
    // 2c. Active Business Settings & Employee Invites (/api/businesses/current*)
    // -------------------------------------------------------------------------
    if (path.startsWith('/api/businesses/current')) {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;

      if ((path === '/api/businesses/current' || path === '/api/businesses/current/') && method === 'GET') {
        const profile = await service.getBusinessProfile(businessId);
        return jsonResponse(profile);
      }

      if (
        (path === '/api/businesses/current' || path === '/api/businesses/current/') &&
        (method === 'PATCH' || method === 'PUT')
      ) {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse(
            'Forbidden: Business Owner or Administrator privileges are required to update business settings.',
            403,
            'FORBIDDEN'
          );
        }
        const body: any = await request.json().catch(() => ({}));
        try {
          const updated = await service.updateBusinessProfile(businessId, body, currentUser);
          return jsonResponse(updated);
        } catch (err: any) {
          const { status, code } = resolveErrorStatus(err, 400);
          return errorResponse(err?.message || 'Failed to update business settings', status, code);
        }
      }

      if (path === '/api/businesses/current/invites' && method === 'GET') {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse('Forbidden: Business Owner or Administrator privileges required.', 403, 'FORBIDDEN');
        }
        const invites = await service.listBusinessInvites(businessId, currentUser);
        return jsonResponse(invites);
      }

      if (path === '/api/businesses/current/invites' && method === 'POST') {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse('Forbidden: Business Owner or Administrator privileges required.', 403, 'FORBIDDEN');
        }
        const body: any = await request.json().catch(() => ({}));
        try {
          const created = await service.createBusinessInvite(businessId, body, currentUser);
          return jsonResponse(created, 201);
        } catch (err: any) {
          const { status, code } = resolveErrorStatus(err, 400);
          return errorResponse(err?.message || 'Failed to create invite', status, code);
        }
      }

      const inviteMatch = path.match(/^\/api\/businesses\/current\/invites\/([^/]+)\/?$/);
      if (inviteMatch && method === 'DELETE') {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse('Forbidden: Business Owner or Administrator privileges required.', 403, 'FORBIDDEN');
        }
        const inviteId = decodeURIComponent(inviteMatch[1]);
        const result = await service.revokeBusinessInvite(businessId, inviteId, currentUser);
        return jsonResponse(result);
      }
    }

    // -------------------------------------------------------------------------
    // 3. Business-Scoped Employee Management & Lockout Unlock (/api/users*)
    // -------------------------------------------------------------------------
    if (path.startsWith('/api/users')) {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;

      // GET /api/users - Allowed for Supervisor, Admin, Business Owner, and Super Admin
      // (Supervisors need employee visibility to identify & unlock 15-minute PIN lockouts)
      if (path === '/api/users' && method === 'GET') {
        if (!isSupervisorOrAdminRole(currentUser.role)) {
          return errorResponse(
            'Forbidden: Supervisor or Administrator privileges required.',
            403,
            'FORBIDDEN'
          );
        }
        const users = await service.listUsers(businessId, currentUser);
        return jsonResponse(users);
      }

      // POST /api/users - Create employee within active business (Admin, Business Owner, Super Admin)
      if (path === '/api/users' && method === 'POST') {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse(
            'Forbidden: Business Owner or Administrator privileges required to create accounts.',
            403,
            'FORBIDDEN'
          );
        }
        const body: any = await request.json().catch(() => ({}));
        try {
          const created = await service.createUser(body, currentUser, businessId);
          return jsonResponse(created, 201);
        } catch (err: any) {
          const { status, code } = resolveErrorStatus(err, 400);
          return errorResponse(err?.message || 'Failed to create account', status, code);
        }
      }

      // GET /api/users/check-employee-id?code=...&excludeUserId=...
      // Allowed for Admin, Business Owner, and Super Admin
      if (path === '/api/users/check-employee-id' && method === 'GET') {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse(
            'Forbidden: Business Owner or Administrator privileges required to validate Employee IDs.',
            403,
            'FORBIDDEN'
          );
        }
        const codeParam = url.searchParams.get('code') || '';
        const excludeUserId = url.searchParams.get('excludeUserId') || undefined;
        try {
          const result = await service.checkEmployeeIdAvailability(codeParam, businessId, excludeUserId);
          return jsonResponse(result);
        } catch (err: any) {
          const { status, code } = resolveErrorStatus(err, 400);
          return errorResponse(err?.message || 'Failed to check Employee ID availability', status, code);
        }
      }

      const userMatch = path.match(/^\/api\/users\/([^/]+)(.*)$/);
      if (userMatch) {
        const targetUserId = decodeURIComponent(userMatch[1]);
        const sub = userMatch[2];

        // POST /api/users/:id/unlock - Remove current 15-minute PIN lockout
        // Allowed for Supervisor, Admin, Business Owner, and Super Admin within this business
        if (sub === '/unlock' && method === 'POST') {
          if (!isSupervisorOrAdminRole(currentUser.role)) {
            return errorResponse(
              'Forbidden: Supervisor or Administrator privileges required to remove a PIN lockout.',
              403,
              'FORBIDDEN'
            );
          }
          try {
            const res = await service.unlockUserAccount(targetUserId, currentUser, businessId);
            return jsonResponse(res);
          } catch (err: any) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || 'Failed to unlock user account', status, code);
          }
        }

        // All remaining account management actions require Business Owner, Admin, or Super Admin
        if (!isAdminRole(currentUser.role)) {
          return errorResponse(
            'Forbidden: Business Owner or Administrator privileges required to manage accounts.',
            403,
            'FORBIDDEN'
          );
        }

        // POST /api/users/:id/lock - Manually lock an account and revoke active sessions
        if (sub === '/lock' && method === 'POST') {
          const body: any = await request.json().catch(() => ({}));
          const durationMinutes = Number(body.durationMinutes) || 15;
          try {
            const res = await service.lockUserAccount(
              targetUserId,
              currentUser,
              businessId,
              durationMinutes
            );
            realtimeBroker.disconnectUser(targetUserId, 'Account locked by administrator', businessId);
            return jsonResponse(res);
          } catch (err: any) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || 'Failed to lock user account', status, code);
          }
        }

        // POST /api/users/:id/reset-pin
        if (sub === '/reset-pin' && method === 'POST') {
          const body: any = await request.json().catch(() => ({}));
          const pinValue = body.pin ?? body.newPin;
          if (!pinValue) {
            return errorResponse('New 4-digit PIN is required.', 400);
          }
          try {
            const res = await service.resetUserPin(targetUserId, pinValue, currentUser, businessId);
            realtimeBroker.disconnectUser(targetUserId, 'PIN reset by administrator');
            return jsonResponse(res);
          } catch (err: any) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || 'Failed to reset PIN', status, code);
          }
        }

        // PATCH /api/users/:id
        if ((sub === '' || sub === '/') && (method === 'PATCH' || method === 'PUT')) {
          const body: any = await request.json().catch(() => ({}));
          try {
            const updated = await service.updateUser(targetUserId, body, currentUser, businessId);
            if (body.active === false || !updated.active) {
              realtimeBroker.disconnectUser(
                targetUserId,
                'Account deactivated by administrator',
                businessId
              );
            }
            return jsonResponse(updated);
          } catch (err: any) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || 'Failed to update user', status, code);
          }
        }

        // DELETE /api/users/:id
        if ((sub === '' || sub === '/') && method === 'DELETE') {
          try {
            const deleted = await service.deleteUser(targetUserId, currentUser, businessId);
            realtimeBroker.disconnectUser(
              targetUserId,
              'Removed from business workspace',
              businessId
            );
            return jsonResponse(deleted);
          } catch (err: any) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || 'Failed to delete user', status, code);
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // 3b. Business-Scoped Real-Time Sync & Presence
    // -------------------------------------------------------------------------
    if (path === '/api/realtime/events' && method === 'GET') {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { businessId } = auth;

      const sinceSeq = Math.max(0, Number(url.searchParams.get('sinceSeq')) || 0);
      const deliveryId = url.searchParams.get('deliveryId') || undefined;
      const events = await realtimeBroker.getEventsSince(db, businessId, sinceSeq, deliveryId);
      const latestSeq = await realtimeBroker.getLatestSequenceNumber(db, businessId);
      const presence = realtimeBroker.getPresenceSummary(businessId, deliveryId || null);

      return jsonResponse({
        businessId,
        events,
        latestSeq,
        presence,
        timestamp: new Date().toISOString(),
      });
    }

    if (path === '/api/realtime/presence' && method === 'GET') {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { businessId } = auth;

      const deliveryId = url.searchParams.get('deliveryId') || null;
      const presence = realtimeBroker.getPresenceSummary(businessId, deliveryId);
      const latestSeq = await realtimeBroker.getLatestSequenceNumber(db, businessId);

      return jsonResponse({
        businessId,
        presence,
        latestSeq,
        timestamp: new Date().toISOString(),
      });
    }

    // POST /api/deliveries/processing
    if (path === '/api/deliveries/processing' && method === 'POST') {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;

      const body: any = await request.json().catch(() => ({}));
      const rtEvent = await realtimeBroker.publishEvent(db, {
        businessId,
        type: 'delivery:processing',
        userId: currentUser.id,
        employeeName: currentUser.employeeName,
        employeeRole: currentUser.role,
        payload: {
          status: body.status || 'processing',
          fileName: body.fileName || 'Delivery Docket',
          fileCount: Number(body.fileCount) || 1,
          employeeName: currentUser.employeeName,
        },
      });

      return jsonResponse({
        success: true,
        sequenceNumber: rtEvent.sequenceNumber,
      });
    }

    // -------------------------------------------------------------------------
    // 4. Safe Local Storage / IndexedDB migration endpoint (tenant-scoped)
    // -------------------------------------------------------------------------
    if (path === '/api/deliveries/migrate' && method === 'POST') {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;

      if (isEmployeeRole(currentUser.role)) {
        return errorResponse('Forbidden: Employee role cannot trigger data migration.', 403, 'FORBIDDEN');
      }

      const body: any = await request.json().catch(() => ({}));
      const { deliveries } = body;
      if (!Array.isArray(deliveries)) {
        return errorResponse('Expected an array of deliveries to migrate in "deliveries" field.', 400);
      }
      const result = await service.migrateLocalDeliveries(deliveries, businessId);
      return jsonResponse({
        success: true,
        message: `Migration complete: ${result.importedCount} imported, ${result.skippedCount} skipped (already in database).`,
        ...result,
      });
    }

    // -------------------------------------------------------------------------
    // 5. Deliveries Collection (tenant-scoped)
    // -------------------------------------------------------------------------
    if (path === '/api/deliveries') {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;

      if (method === 'GET') {
        const list = await service.listDeliveries(businessId);
        return jsonResponse(list);
      }

      if (method === 'POST') {
        const body: any = await request.json().catch(() => null);
        if (!body || !body.docketNumber) {
          return errorResponse('Missing required delivery docketNumber', 400);
        }
        if (body.name !== undefined && body.name !== null && typeof body.name !== 'string') {
          return errorResponse('Docket name must be a string.', 400, 'VALIDATION_ERROR');
        }
        if (typeof body.name === 'string' && body.name.trim().length > 120) {
          return errorResponse('Docket name must be 120 characters or fewer.', 400, 'VALIDATION_ERROR');
        }
        body.createdBy = currentUser.id;
        try {
          const created = await service.createDelivery(body, businessId);
          if (created) {
            const rtEvent = await realtimeBroker.publishEvent(db, {
              businessId,
              type: 'delivery:created',
              deliveryId: created.id,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: created.version || 1,
              payload: {
                delivery: created,
                createdByName: currentUser.employeeName,
              },
            });
            return jsonResponse({ ...created, sequenceNumber: rtEvent.sequenceNumber }, 201);
          }
          return jsonResponse(created, 201);
        } catch (err: any) {
          if (err?.code === 'DUPLICATE_DOCKET' || err?.status === 409) {
            return new Response(
              JSON.stringify({
                error: err.message,
                code: 'DUPLICATE_DOCKET',
                existingDeliveryId: err.existingDeliveryId,
              }),
              {
                status: 409,
                headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
              }
            );
          }
          throw err;
        }
      }
    }

    // 5b. Bulk Clear All Dockets (tenant-scoped)
    if (path === '/api/deliveries/clear-all' && method === 'POST') {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;

      if (!isSupervisorOrAdminRole(currentUser.role)) {
        return errorResponse(
          'Forbidden: Only Super Admin, Business Owner, Admin, or Supervisor roles can clear all dockets.',
          403,
          'FORBIDDEN'
        );
      }

      const cleared = await service.clearAllDeliveries(businessId);
      const rtEvent = await realtimeBroker.publishEvent(db, {
        businessId,
        type: 'deliveries:cleared',
        userId: currentUser.id,
        employeeName: currentUser.employeeName,
        employeeRole: currentUser.role,
        payload: {
          deletedDeliveriesCount: cleared.deletedDeliveriesCount,
          clearedBy: currentUser.employeeName,
        },
      });
      return jsonResponse({
        success: true,
        deletedDeliveries: cleared.deletedDeliveriesCount,
        deletedGroups: cleared.deletedGroupsCount,
        ...cleared,
        sequenceNumber: rtEvent.sequenceNumber,
      });
    }

    // -------------------------------------------------------------------------
    // 6. Specific Delivery Operations (tenant-scoped)
    // -------------------------------------------------------------------------
    const deliveryPathMatch = path.match(/^\/api\/deliveries\/([^/]+)(.*)$/);
    if (deliveryPathMatch) {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;

      const deliveryId = decodeURIComponent(deliveryPathMatch[1]);
      const subPath = deliveryPathMatch[2];

      if (subPath === '' || subPath === '/') {
        if (method === 'GET') {
          const delivery = await service.getDeliveryById(deliveryId, businessId);
          if (!delivery) {
            return errorResponse(`Delivery not found: ${deliveryId}`, 404, 'NOT_FOUND');
          }
          return jsonResponse(delivery);
        }

        if (method === 'PUT' || method === 'PATCH') {
          const body: any = await request.json().catch(() => ({}));
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return errorResponse('Invalid delivery update payload.', 400, 'VALIDATION_ERROR');
          }
          if (body.name !== undefined && body.name !== null && typeof body.name !== 'string') {
            return errorResponse('Docket name must be a string.', 400, 'VALIDATION_ERROR');
          }
          if (typeof body.name === 'string' && body.name.trim().length > 120) {
            return errorResponse('Docket name must be 120 characters or fewer.', 400, 'VALIDATION_ERROR');
          }
          const definedKeys = Object.keys(body).filter((k) => body[k] !== undefined);
          const isNameOnlyUpdate = definedKeys.length > 0 && definedKeys.every((k) => k === 'name');

          if (isEmployeeRole(currentUser.role) && !isNameOnlyUpdate) {
            return errorResponse(
              'Forbidden: Employees cannot modify delivery headers or status.',
              403,
              'FORBIDDEN'
            );
          }

          const prevDelivery = await service.getDeliveryById(deliveryId, businessId);
          if (!prevDelivery) {
            return errorResponse(`Delivery not found: ${deliveryId}`, 404, 'NOT_FOUND');
          }
          const updatePayload = isEmployeeRole(currentUser.role)
            ? { name: body.name }
            : body;
          const updated = await service.updateDelivery(deliveryId, updatePayload, businessId);
          if (updated) {
            const prevStatus = prevDelivery?.status || (prevDelivery as any)?.deliveryStatus;
            const nextStatus = updated.status || (updated as any).deliveryStatus;
            const eventType =
              prevDelivery && prevStatus !== 'completed' && nextStatus === 'completed'
                ? 'delivery:completed'
                : prevDelivery && prevStatus === 'completed' && nextStatus === 'receiving'
                ? 'delivery:reopened'
                : 'delivery:updated';

            const rtEvent = await realtimeBroker.publishEvent(db, {
              businessId,
              type: eventType,
              deliveryId: updated.id,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: updated.version || 1,
              payload: {
                delivery: updated,
                status: nextStatus,
                updatedByName: currentUser.employeeName,
              },
            });
            return jsonResponse({ ...updated, sequenceNumber: rtEvent.sequenceNumber });
          }
          return jsonResponse(updated);
        }

        if (method === 'DELETE') {
          if (url.searchParams.get('completedOnly') === '1') {
            const targetDel = await service.getDeliveryById(deliveryId, businessId);
            if (!targetDel) {
              return errorResponse(`Delivery not found: ${deliveryId}`, 404, 'NOT_FOUND');
            }
            const isDone =
              targetDel.status === 'completed' ||
              (targetDel.parts.length > 0 &&
                targetDel.parts.every(
                  (p: any) =>
                    p.status === 'received' &&
                    (p.verificationStatus === 'verified' ||
                      (p.receivedQuantity ?? 0) >= Math.max(1, p.quantity ?? 1))
                ));
            if (!isDone) {
              return errorResponse(
                'Only completed dockets can be deleted individually. Complete all parts or use Clear All Dockets.',
                409,
                'INCOMPLETE_DOCKET_DELETE_BLOCKED'
              );
            }
          }

          const deleted = await service.deleteDelivery(deliveryId, businessId);
          if (!deleted || !deleted.deleted) {
            return errorResponse(`Delivery not found: ${deliveryId}`, 404, 'NOT_FOUND');
          }
          const rtEvent = await realtimeBroker.publishEvent(db, {
            businessId,
            type: 'delivery:deleted',
            deliveryId,
            userId: currentUser.id,
            employeeName: currentUser.employeeName,
            employeeRole: currentUser.role,
            payload: {
              deliveryId,
              docketNumber: deleted.docketNumber,
              deletedBy: currentUser.employeeName,
            },
          });
          return jsonResponse({
            success: true,
            deleted: true,
            id: deliveryId,
            docketNumber: deleted.docketNumber,
            sequenceNumber: rtEvent.sequenceNumber,
          });
        }
      }

      if (subPath === '/parts' || subPath === '/parts/') {
        if (method === 'GET') {
          const parts = await service.getDeliveryParts(deliveryId, businessId);
          return jsonResponse(parts);
        }

        if (method === 'POST') {
          const body: any = await request.json().catch(() => ({}));
          if (!body || !String(body.partNumber || '').trim()) {
            return errorResponse('Part Number is required when adding a part.', 400);
          }
          try {
            const added = await service.addDeliveryPart(
              deliveryId,
              body,
              {
                id: currentUser.id,
                employeeName: currentUser.employeeName,
                role: currentUser.role,
              },
              businessId
            );
            const rtEvent = await realtimeBroker.publishEvent(db, {
              businessId,
              type: 'part:added',
              deliveryId,
              partId: added.part?.id,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: added.delivery?.version || 1,
              payload: {
                part: added.part,
                delivery: added.delivery,
                actorName: currentUser.employeeName,
              },
            });
            return jsonResponse({ ...added, sequenceNumber: rtEvent.sequenceNumber }, 201);
          } catch (err: any) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || 'Failed to add part to delivery', status, code);
          }
        }

        if (method === 'PUT') {
          const body: any = await request.json().catch(() => ({}));
          const partsArray = Array.isArray(body) ? body : body?.parts;
          if (!Array.isArray(partsArray)) {
            return errorResponse('Expected an array of parts in "parts" field.', 400);
          }
          try {
            const saved = await service.batchSaveDeliveryParts(
              deliveryId,
              partsArray,
              {
                id: currentUser.id,
                employeeName: currentUser.employeeName,
                role: currentUser.role,
              },
              businessId
            );
            const rtEvent = await realtimeBroker.publishEvent(db, {
              businessId,
              type: 'parts:batch_saved',
              deliveryId,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: saved.delivery?.version || 1,
              payload: {
                delivery: saved.delivery,
                actorName: currentUser.employeeName,
              },
            });
            return jsonResponse({ ...saved, sequenceNumber: rtEvent.sequenceNumber }, 200);
          } catch (err: any) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || 'Failed to save parts list', status, code);
          }
        }
      }

      const partReceiveMatch = subPath.match(/^\/parts\/([^/]+)\/(?:receive|quantity)$/);
      if (partReceiveMatch && (method === 'POST' || method === 'PUT')) {
        const partId = decodeURIComponent(partReceiveMatch[1]);
        const body: any = await request.json().catch(() => ({}));
        if (typeof body.receivedQuantity === 'undefined') {
          return errorResponse('receivedQuantity is required', 400);
        }

        if (isEmployeeRole(currentUser.role) && body.scannedVia === 'manual' && body.overrideAllowed === false) {
          return errorResponse('Forbidden: Employees cannot manually override quantities.', 403, 'FORBIDDEN');
        }

        const receivePayload = {
          ...body,
          scannedVia: body.scannedVia || body.scanType || 'qr',
          scannedCode: body.scannedCode || body.code,
          userId: currentUser.id,
          employeeName: currentUser.employeeName,
          employeeRole: currentUser.role,
          eventAction:
            body.eventAction || (Number(body.receivedQuantity) > 0 ? 'part_receive' : 'part_untick'),
        };

        try {
          const result = await service.updatePartReceivedQuantity(
            deliveryId,
            partId,
            receivePayload,
            businessId
          );
          if (result.duplicate) {
            await realtimeBroker.publishEvent(db, {
              businessId,
              type: 'part:duplicate_rejected',
              deliveryId,
              partId,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              payload: {
                part: result.part,
                alreadyScannedBy: (result as any).alreadyScannedBy,
                alreadyScannedAt: (result as any).alreadyScannedAt,
                attemptedBy: currentUser.employeeName,
                message: result.message,
              },
            });
            return jsonResponse(result, 409);
          }

          if (!(result as any).idempotentReplay) {
            const isUndo =
              result.part?.status === 'outstanding' || Number(result.part?.receivedQuantity) === 0;
            const isPartialQtyUpdate =
              !isUndo &&
              result.part?.verificationStatus === 'quantity_mismatch' &&
              Number(result.part?.receivedQuantity) < Number(result.part?.quantity);
            const eventType = isUndo
              ? 'part:scan_reversed'
              : body.scannedVia === 'manual' || isPartialQtyUpdate
              ? 'quantity:updated'
              : 'part:scanned';

            const rtEvent = await realtimeBroker.publishEvent(db, {
              businessId,
              type: eventType,
              deliveryId,
              partId,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: (result as any).deliveryVersion || 1,
              payload: {
                part: result.part,
                scanEvent: result.scanEvent,
                scannedByName: currentUser.employeeName,
                receivedQuantity: result.part?.receivedQuantity,
                requiredQuantity: result.part?.quantity,
                deliveryStats: (result as any).deliveryStats,
                deliveryVersion: (result as any).deliveryVersion || 1,
              },
            });
            return jsonResponse({ ...result, sequenceNumber: rtEvent.sequenceNumber }, 200);
          }

          return jsonResponse(result, 200);
        } catch (err: any) {
          const { status, code } = resolveErrorStatus(err, 404);
          return errorResponse(err?.message || 'Failed to update part quantity', status, code);
        }
      }

      const partItemMatch = subPath.match(/^\/parts\/([^/]+)\/?$/);
      if (partItemMatch) {
        const partId = decodeURIComponent(partItemMatch[1]);

        if (method === 'PATCH' || method === 'PUT') {
          const body: any = await request.json().catch(() => ({}));
          try {
            const updated = await service.updateDeliveryPart(
              deliveryId,
              partId,
              body,
              {
                id: currentUser.id,
                employeeName: currentUser.employeeName,
                role: currentUser.role,
              },
              businessId
            );
            const rtEvent = await realtimeBroker.publishEvent(db, {
              businessId,
              type: 'part:edited',
              deliveryId,
              partId,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: updated.delivery?.version || 1,
              payload: {
                part: updated.part,
                delivery: updated.delivery,
                actorName: currentUser.employeeName,
              },
            });
            return jsonResponse({ ...updated, sequenceNumber: rtEvent.sequenceNumber }, 200);
          } catch (err: any) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || 'Failed to update part', status, code);
          }
        }

        if (method === 'DELETE') {
          try {
            const body: any = await request.json().catch(() => ({}));
            const deleted = await service.deleteDeliveryPart(
              deliveryId,
              partId,
              {
                id: currentUser.id,
                employeeName: currentUser.employeeName,
                role: currentUser.role,
              },
              { supervisorApproved: Boolean(body?.supervisorApproved) },
              businessId
            );
            const rtEvent = await realtimeBroker.publishEvent(db, {
              businessId,
              type: 'part:deleted',
              deliveryId,
              partId,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: deleted.delivery?.version || 1,
              payload: {
                deletedPartId: deleted.deletedPartId,
                delivery: deleted.delivery,
                actorName: currentUser.employeeName,
              },
            });
            return jsonResponse({ ...deleted, sequenceNumber: rtEvent.sequenceNumber }, 200);
          } catch (err: any) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || 'Failed to delete part', status, code);
          }
        }
      }

      if (subPath === '/scans' || subPath.startsWith('/scans/')) {
        if (method === 'DELETE' || method === 'PUT' || method === 'PATCH') {
          return errorResponse(
            'Forbidden: Audit scan history is immutable and cannot be modified or erased.',
            403,
            'AUDIT_HISTORY_IMMUTABLE'
          );
        }

        if (subPath === '/scans' && method === 'GET') {
          const scans = await service.getScanHistory(deliveryId, businessId);
          return jsonResponse(scans);
        }

        if (subPath === '/scans' && method === 'POST') {
          const body: any = await request.json().catch(() => ({}));
          if (!body.code || !body.scanType) {
            return errorResponse('code and scanType are required', 400);
          }

          const scanPayload = {
            ...body,
            userId: currentUser.id,
            employeeName: currentUser.employeeName,
            employeeRole: currentUser.role,
            eventAction: body.eventAction || 'scan_logged',
          };

          try {
            const scan = await service.recordScanEvent(deliveryId, scanPayload, businessId);
            return jsonResponse(scan, 201);
          } catch (err: any) {
            const { status, code } = resolveErrorStatus(err, 404);
            return errorResponse(err?.message || 'Failed to record scan event', status, code);
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // 7. Docket Groups Endpoints (tenant-scoped)
    // -------------------------------------------------------------------------
    if (path === '/api/groups') {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;

      if (method === 'GET') {
        const groups = await service.listGroups(businessId);
        return jsonResponse(groups);
      }

      if (method === 'POST') {
        const body: any = await request.json().catch(() => ({}));
        if (typeof body?.name !== 'string' || !body.name.trim()) {
          return errorResponse('Group name is required.', 400, 'VALIDATION_ERROR');
        }
        if (body.name.trim().length > 120) {
          return errorResponse('Group name must be 120 characters or fewer.', 400, 'VALIDATION_ERROR');
        }
        const created = await service.createGroup(
          {
            name: body.name.trim(),
            deliveryIds: Array.isArray(body.deliveryIds) ? body.deliveryIds : [],
            createdBy: currentUser.id,
          },
          businessId
        );
        const rtEvent = await realtimeBroker.publishEvent(db, {
          businessId,
          type: 'group:created',
          userId: currentUser.id,
          employeeName: currentUser.employeeName,
          employeeRole: currentUser.role,
          payload: { group: created, actorName: currentUser.employeeName },
        });
        return jsonResponse({ ...created, sequenceNumber: rtEvent.sequenceNumber }, 201);
      }
    }

    const groupMatch = path.match(/^\/api\/groups\/([^/]+)(.*)$/);
    if (groupMatch) {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;

      const groupId = decodeURIComponent(groupMatch[1]);
      const subPath = groupMatch[2] || '';

      if (subPath === '' || subPath === '/') {
        if (method === 'GET') {
          const group = await service.getGroupById(groupId, businessId);
          if (!group) {
            return errorResponse(`Docket group not found: ${groupId}`, 404, 'NOT_FOUND');
          }
          return jsonResponse(group);
        }

        if (method === 'PATCH' || method === 'PUT') {
          const body: any = await request.json().catch(() => ({}));
          if (body?.name !== undefined) {
            if (typeof body.name !== 'string' || !body.name.trim()) {
              return errorResponse('Group name cannot be empty.', 400, 'VALIDATION_ERROR');
            }
            if (body.name.trim().length > 120) {
              return errorResponse('Group name must be 120 characters or fewer.', 400, 'VALIDATION_ERROR');
            }
          }
          try {
            const updated = await service.updateGroup(
              groupId,
              {
                name: body?.name,
                deliveryIds: Array.isArray(body?.deliveryIds) ? body.deliveryIds : undefined,
              },
              businessId,
              currentUser.id
            );
            const rtEvent = await realtimeBroker.publishEvent(db, {
              businessId,
              type: 'group:updated',
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              payload: { group: updated, actorName: currentUser.employeeName },
            });
            return jsonResponse({ ...updated, sequenceNumber: rtEvent.sequenceNumber });
          } catch (err: any) {
            const { status, code } = resolveErrorStatus(err, 404);
            return errorResponse(err?.message || 'Failed to update docket group', status, code);
          }
        }

        if (method === 'DELETE') {
          const deleted = await service.deleteGroup(groupId, businessId);
          if (!deleted.deleted) {
            return errorResponse(`Docket group not found: ${groupId}`, 404, 'NOT_FOUND');
          }
          const rtEvent = await realtimeBroker.publishEvent(db, {
            businessId,
            type: 'group:deleted',
            userId: currentUser.id,
            employeeName: currentUser.employeeName,
            employeeRole: currentUser.role,
            payload: { groupId, name: deleted.name, deletedBy: currentUser.employeeName },
          });
          return jsonResponse({
            success: true,
            id: groupId,
            sequenceNumber: rtEvent.sequenceNumber,
          });
        }
      }

      if (subPath === '/dockets' && method === 'POST') {
        const body: any = await request.json().catch(() => ({}));
        const idsToAdd: string[] = Array.isArray(body?.deliveryIds)
          ? body.deliveryIds
          : body?.deliveryId
          ? [body.deliveryId]
          : [];
        if (idsToAdd.length === 0) {
          return errorResponse('deliveryId or deliveryIds is required.', 400);
        }
        try {
          let updatedGroup = null;
          for (const dId of idsToAdd) {
            updatedGroup = await service.addDeliveryToGroup(groupId, String(dId), businessId, currentUser.id);
          }
          const rtEvent = await realtimeBroker.publishEvent(db, {
            businessId,
            type: 'group:updated',
            userId: currentUser.id,
            employeeName: currentUser.employeeName,
            employeeRole: currentUser.role,
            payload: { group: updatedGroup, actorName: currentUser.employeeName },
          });
          return jsonResponse({ ...updatedGroup, sequenceNumber: rtEvent.sequenceNumber });
        } catch (err: any) {
          return errorResponse(err?.message || 'Failed to add docket to group', 404, 'NOT_FOUND');
        }
      }

      const removeMemberMatch = subPath.match(/^\/dockets\/([^/]+)\/?$/);
      if (removeMemberMatch && method === 'DELETE') {
        const deliveryIdToRemove = decodeURIComponent(removeMemberMatch[1]);
        try {
          const updatedGroup = await service.removeDeliveryFromGroup(groupId, deliveryIdToRemove, businessId);
          const rtEvent = await realtimeBroker.publishEvent(db, {
            businessId,
            type: 'group:updated',
            userId: currentUser.id,
            employeeName: currentUser.employeeName,
            employeeRole: currentUser.role,
            payload: { group: updatedGroup, actorName: currentUser.employeeName },
          });
          return jsonResponse({ ...updatedGroup, sequenceNumber: rtEvent.sequenceNumber });
        } catch (err: any) {
          return errorResponse(err?.message || 'Failed to remove docket from group', 404, 'NOT_FOUND');
        }
      }

      if (subPath === '/scan' && method === 'POST') {
        const body: any = await request.json().catch(() => ({}));
        const scannedCode = String(body?.code ?? body?.scannedCode ?? '').trim();
        if (!scannedCode) {
          return errorResponse('Scanned part code is required.', 400);
        }
        try {
          const result: any = await service.scanGroupPart(
            groupId,
            {
              code: scannedCode,
              scannedVia: body.scannedVia || body.scanType || 'qr',
              receivedQuantity:
                body.receivedQuantity !== undefined ? Number(body.receivedQuantity) : undefined,
              mode: body.mode,
              targetDeliveryId:
                typeof body.targetDeliveryId === 'string' ? body.targetDeliveryId : undefined,
              targetPartId:
                typeof body.targetPartId === 'string' ? body.targetPartId : undefined,
              idempotencyKey:
                typeof body.idempotencyKey === 'string' ? body.idempotencyKey : undefined,
              notes: typeof body.notes === 'string' ? body.notes : undefined,
              rawOcrText: typeof body.rawOcrText === 'string' ? body.rawOcrText : undefined,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
            },
            businessId
          );

          if (result.status === 'not_found') {
            return new Response(
              JSON.stringify({
                ...result,
                code: 'PART_NOT_IN_GROUP',
                error: result.message,
              }),
              {
                status: 404,
                headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
              }
            );
          }

          if (result.status === 'ambiguous') {
            return new Response(
              JSON.stringify({
                ...result,
                candidates: result.conflictCandidates || result.candidates || [],
                code: 'AMBIGUOUS_GROUP_PART',
                error: result.message,
              }),
              {
                status: 409,
                headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
              }
            );
          }

          if (result.duplicate) {
            await realtimeBroker.publishEvent(db, {
              businessId,
              type: 'part:duplicate_rejected',
              deliveryId: result.deliveryId,
              partId: result.part?.id,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              payload: {
                part: result.part,
                alreadyScannedBy: result.alreadyScannedBy,
                alreadyScannedAt: result.alreadyScannedAt,
                attemptedBy: currentUser.employeeName,
                message: result.message,
              },
            });
            return jsonResponse(result, 409);
          }

          if (!result.idempotentReplay && result.part && result.deliveryId) {
            const eventType =
              body.scannedVia === 'manual' ||
              (result.part.verificationStatus === 'quantity_mismatch' &&
                Number(result.part.receivedQuantity) < Number(result.part.quantity))
                ? 'quantity:updated'
                : 'part:scanned';

            const rtEvent = await realtimeBroker.publishEvent(db, {
              businessId,
              type: eventType,
              deliveryId: result.deliveryId,
              partId: result.part.id,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: result.deliveryVersion || 1,
              payload: {
                part: result.part,
                scanEvent: result.scanEvent,
                scannedByName: currentUser.employeeName,
                receivedQuantity: result.part.receivedQuantity,
                requiredQuantity: result.part.quantity,
                deliveryStats: result.deliveryStats,
                deliveryVersion: result.deliveryVersion || 1,
                groupId,
              },
            });
            return jsonResponse({ ...result, sequenceNumber: rtEvent.sequenceNumber }, 200);
          }

          return jsonResponse(result, 200);
        } catch (err: any) {
          const { status, code } = resolveErrorStatus(err, 400);
          return errorResponse(err?.message || 'Group scan failed', status, code);
        }
      }
    }

    // -------------------------------------------------------------------------
    // 8. Dashboard Active Scanning Time Sessions (tenant-scoped)
    // -------------------------------------------------------------------------
    if (path.startsWith('/api/scanning-sessions')) {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;

      if (path === '/api/scanning-sessions' && method === 'GET') {
        const limitParam = Number(url.searchParams.get('limit')) || 1000;
        const sessions = await service.listScanningSessions(businessId, limitParam);
        return jsonResponse({
          sessions,
          serverTimestamp: new Date().toISOString(),
        });
      }

      if (path === '/api/scanning-sessions/sync' && method === 'POST') {
        const body: any = await request.json().catch(() => ({}));
        const incoming = Array.isArray(body?.sessions) ? body.sessions : [];
        const result = await service.syncScanningSessions(incoming, currentUser, businessId);
        return jsonResponse({
          success: true,
          syncedIds: result.syncedIds,
          serverTimestamp: result.serverTimestamp,
        });
      }
    }

    return null;
  } catch (err: any) {
    console.error('PalletTick API Error:', err);
    return errorResponse(err?.message || 'Internal database server error', 500, 'INTERNAL_ERROR');
  }
}
