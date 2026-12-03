import type { Express, Request, RequestHandler } from 'express';
import type { Auth as FirebaseAdminAuth, DecodedIdToken } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { cleanupUserFirestoreData } from '../services/userDataCleanup';

type AuthenticatedRequest = Request & { authUser?: DecodedIdToken };

interface AccountRouteDependencies {
  requireAuth: RequestHandler;
  firebaseAuth: FirebaseAdminAuth | null;
  firestore: Firestore | null;
  recordAuditLog: (user: string, action: string) => Promise<void>;
}

export function registerAccountRoutes(app: Express, dependencies: AccountRouteDependencies) {
  const { requireAuth, firebaseAuth, firestore, recordAuditLog } = dependencies;

  app.delete('/api/account/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!firebaseAuth || !firestore) {
      return res.status(503).json({ success: false, error: 'Firebase Auth / Firestore chưa sẵn sàng' });
    }

    const uid = req.authUser!.uid;
    try {
      const targetUser = await firebaseAuth.getUser(uid);
      await cleanupUserFirestoreData(firestore, uid);
      await firebaseAuth.deleteUser(uid);
      await recordAuditLog(
        targetUser.email || uid,
        `Người dùng tự xóa tài khoản và toàn bộ dữ liệu cá nhân (${targetUser.email || uid})`,
      );
      return res.json({ success: true, message: 'Đã xóa vĩnh viễn tài khoản và toàn bộ dữ liệu của bạn.' });
    } catch (error: unknown) {
      console.error('[Account] Error self-deleting user:', error);
      const errorMessage = error instanceof Error ? error.message : 'Không thể xóa tài khoản lúc này';
      return res.status(500).json({ success: false, error: errorMessage });
    }
  });
}
