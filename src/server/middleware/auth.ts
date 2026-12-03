import type { NextFunction, Request, Response } from 'express';
import type { Auth as FirebaseAdminAuth, DecodedIdToken } from 'firebase-admin/auth';

export type AuthenticatedRequest = Request & { authUser?: DecodedIdToken };

interface AuthMiddlewareOptions {
  firebaseAuth: FirebaseAdminAuth | null;
  hasServiceAccountCredentials: boolean;
  syncSystemConfigIfStale: (force?: boolean) => Promise<void>;
}

export function createAuthMiddleware({
  firebaseAuth,
  hasServiceAccountCredentials,
  syncSystemConfigIfStale,
}: AuthMiddlewareOptions) {
  async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    const authorization = req.header('authorization');
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) return res.status(401).json({ success: false, error: 'Vui lòng đăng nhập' });

    if (!firebaseAuth) {
      return res.status(503).json({
        success: false,
        error: 'Máy chủ chưa cấu hình Firebase Admin nên không thể xác thực.',
      });
    }

    try {
      await syncSystemConfigIfStale();
      const decoded = await firebaseAuth.verifyIdToken(token, hasServiceAccountCredentials);
      req.authUser = decoded;
      return next();
    } catch (err: unknown) {
      const errCode = (err as { code?: string })?.code;
      if (errCode === 'auth/user-disabled') {
        return res.status(403).json({
          success: false,
          error: 'Tài khoản của bạn đã bị vô hiệu hóa. Vui lòng liên hệ hỗ trợ.',
        });
      }
      return res.status(401).json({ success: false, error: 'Token không hợp lệ, đã hết hạn hoặc đã bị thu hồi' });
    }
  }

  return { requireAuth };
}
