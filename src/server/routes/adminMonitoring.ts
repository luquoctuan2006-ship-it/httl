import type { Express, Request, RequestHandler } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { listAILogs, listAuditLogs } from '../services/systemLogs';

type AuthenticatedRequest = Request & { authUser?: DecodedIdToken };

interface AdminMonitoringDependencies {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  requireFirestore: () => Firestore;
  getGeminiSettings: () => { model: string; temperature: number; maxTokens: number };
  generateWithGemini: (prompt: string, userActor: string) => Promise<{ text?: string; resolvedModel?: string }>;
  recordAuditLog: (user: string, action: string) => Promise<void>;
}

export function registerAdminMonitoringRoutes(app: Express, dependencies: AdminMonitoringDependencies) {
  const { requireAuth, requireAdmin, requireFirestore, getGeminiSettings, generateWithGemini, recordAuditLog } = dependencies;
  // Get AI Logs & Error Monitor
  app.get('/api/admin/ai-logs', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const { requests, errors } = await listAILogs(requireFirestore());
      return res.json({
        success: true,
        requests,
        errors,
        currentModel: getGeminiSettings().model,
        temperature: getGeminiSettings().temperature,
        maxTokens: getGeminiSettings().maxTokens,
      });
    } catch (error) {
      console.error('[AI Logs] Không thể đọc nhật ký từ Firestore:', error);
      return res.status(503).json({ success: false, error: 'Không thể tải nhật ký AI' });
    }
  });
  
  // Get Audit Logs
  app.get('/api/admin/audit-logs', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const logs = await listAuditLogs(requireFirestore());
      return res.json({ success: true, logs });
    } catch (error) {
      console.error('[Audit Logs] Không thể đọc nhật ký từ Firestore:', error);
      return res.status(503).json({ success: false, error: 'Không thể tải nhật ký hoạt động' });
    }
  });
  
  // Test AI Connection & Latency
  app.post('/api/admin/test-ai', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const actor = req.authUser?.email || 'Admin';
    const start = Date.now();
    const configuredModel = getGeminiSettings().model;
    try {
      const prompt = 'Hãy trả về một phản hồi JSON đơn giản xác nhận hệ thống Voyager hoạt động tốt: {"status": "ok", "message": "Kết nối Gemini API thành công", "model": "' + configuredModel + '"}';
      const result = await generateWithGemini(prompt, actor);
      const output = typeof result.text === 'string' ? result.text.trim() : '';
      if (!output) {
        throw new Error('Gemini không trả về nội dung phản hồi.');
      }
      const actualModel = result.resolvedModel || configuredModel;
      const latency = `${((Date.now() - start) / 1000).toFixed(2)}s`;
      recordAuditLog(actor, `Kiểm tra kết nối AI thành công qua ${actualModel} (Độ trễ: ${latency})`);
      return res.json({
        success: true,
        model: actualModel,
        latency,
        output,
      });
    } catch (error: unknown) {
      const latency = `${((Date.now() - start) / 1000).toFixed(2)}s`;
      const errMsg = error instanceof Error ? error.message : String(error);
      recordAuditLog(actor, `Kiểm tra kết nối AI thất bại qua ${configuredModel}: ${errMsg}`);
      return res.status(502).json({
        success: false,
        model: configuredModel,
        latency,
        error: errMsg || 'Lỗi khi gọi AI',
      });
    }
  });
}
