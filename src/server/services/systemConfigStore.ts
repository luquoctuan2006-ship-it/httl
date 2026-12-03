import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type { SystemConfig } from '../types/systemConfig';

export const ALLOWED_AI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
];

const SYSTEM_CONFIG_SYNC_TTL_MS = 15_000;

export function createSystemConfigStore(getFirestoreOrNull: () => Firestore | null) {
  const envGeminiModel = process.env.GEMINI_MODEL?.trim();
  let dynamicGeminiModel = envGeminiModel && ALLOWED_AI_MODELS.includes(envGeminiModel) ? envGeminiModel : 'gemini-4-hydrogen';
  let dynamicGeminiTemperature = 0.55;
  let dynamicGeminiMaxTokens = 16000;
  let dynamicGeminiSystemPrompt = 'Bạn là chuyên gia điều phối tour du lịch cao cấp tại Việt Nam.';
  let lastSystemConfigSyncAt = 0;

  let activeSystemConfig: SystemConfig = {
    aiModel: dynamicGeminiModel,
    temperature: dynamicGeminiTemperature,
    maxTokens: dynamicGeminiMaxTokens,
    systemPrompt: dynamicGeminiSystemPrompt,
    rules: {
      bufferMinutes: '20',
      startHour: '07:30',
      endHour: '21:30',
      budgetCapDaily: '8.000.000 ₫',
      budgetAlertThreshold: '90%',
      contingencyPercent: '10%',
      citySpeedLimit: '40 km/h',
      highwaySpeedLimit: '60 km/h',
      passSpeedLimit: '35 km/h',
      conflictChecks: {
        overlapTime: true,
        openingHoursMismatch: true,
        impossibleTransit: true,
        hotelCheckinConflict: true,
      },
      optimizationPriorities: {
        costSaving: true,
        transitTimeMinimization: true,
        avoidHotNoonSun: true,
        elderlyPacing: false,
      },
    },
  };

  function applySnapshot(data: Partial<SystemConfig>): void {
    if (typeof data.aiModel === 'string' && ALLOWED_AI_MODELS.includes(data.aiModel.trim())) {
      dynamicGeminiModel = data.aiModel.trim();
    }
    if (typeof data.temperature === 'number' && Number.isFinite(data.temperature) && data.temperature >= 0 && data.temperature <= 1) {
      dynamicGeminiTemperature = data.temperature;
    }
    if (typeof data.maxTokens === 'number' && Number.isInteger(data.maxTokens) && data.maxTokens >= 256 && data.maxTokens <= 65536) {
      dynamicGeminiMaxTokens = data.maxTokens;
    }
    if (typeof data.systemPrompt === 'string' && data.systemPrompt.trim().length > 0) {
      dynamicGeminiSystemPrompt = data.systemPrompt.trim().slice(0, 5000);
    }
    if (data.rules && typeof data.rules === 'object' && !Array.isArray(data.rules)) {
      const loadedRules = { ...activeSystemConfig.rules };
      if (typeof data.rules.bufferMinutes === 'string' && !isNaN(parseInt(data.rules.bufferMinutes, 10))) {
        const b = parseInt(data.rules.bufferMinutes, 10);
        if (b >= 5 && b <= 120) loadedRules.bufferMinutes = String(b);
      }
      if (typeof data.rules.startHour === 'string' && /^\d{1,2}:\d{2}$/.test(data.rules.startHour.trim())) {
        loadedRules.startHour = data.rules.startHour.trim();
      }
      if (typeof data.rules.endHour === 'string' && /^\d{1,2}:\d{2}$/.test(data.rules.endHour.trim())) {
        loadedRules.endHour = data.rules.endHour.trim();
      }
      if (typeof data.rules.budgetCapDaily === 'string') loadedRules.budgetCapDaily = data.rules.budgetCapDaily.slice(0, 50);
      if (typeof data.rules.budgetAlertThreshold === 'string') loadedRules.budgetAlertThreshold = data.rules.budgetAlertThreshold.slice(0, 20);
      if (typeof data.rules.contingencyPercent === 'string') loadedRules.contingencyPercent = data.rules.contingencyPercent.slice(0, 20);
      if (typeof data.rules.citySpeedLimit === 'string') loadedRules.citySpeedLimit = data.rules.citySpeedLimit.slice(0, 30);
      if (typeof data.rules.highwaySpeedLimit === 'string') loadedRules.highwaySpeedLimit = data.rules.highwaySpeedLimit.slice(0, 30);
      if (typeof data.rules.passSpeedLimit === 'string') loadedRules.passSpeedLimit = data.rules.passSpeedLimit.slice(0, 30);
      if (data.rules.conflictChecks && typeof data.rules.conflictChecks === 'object') {
        for (const [k, v] of Object.entries(data.rules.conflictChecks)) {
          if (typeof v === 'boolean') loadedRules.conflictChecks[k] = v;
        }
      }
      if (data.rules.optimizationPriorities && typeof data.rules.optimizationPriorities === 'object') {
        for (const [k, v] of Object.entries(data.rules.optimizationPriorities)) {
          if (typeof v === 'boolean') loadedRules.optimizationPriorities[k] = v;
        }
      }
      activeSystemConfig.rules = loadedRules;
    }
    activeSystemConfig = {
      ...activeSystemConfig,
      aiModel: dynamicGeminiModel,
      temperature: dynamicGeminiTemperature,
      maxTokens: dynamicGeminiMaxTokens,
      systemPrompt: dynamicGeminiSystemPrompt,
    };
  }

  async function loadSystemConfig(): Promise<void> {
    const db = getFirestoreOrNull();
    if (!db) return;
    try {
      const docRef = db.collection('system_config').doc('admin_settings');
      const snap = await docRef.get();
      if (snap.exists) {
        applySnapshot(snap.data() as Partial<SystemConfig>);
        lastSystemConfigSyncAt = Date.now();
        console.log('[SystemConfig] Loaded and validated runtime settings from Firestore.');
      } else {
        await docRef.set({
          ...activeSystemConfig,
          updatedAt: FieldValue.serverTimestamp(),
        });
        lastSystemConfigSyncAt = Date.now();
        console.log('[SystemConfig] Initialized default runtime settings in Firestore.');
      }
    } catch (err) {
      console.warn('[SystemConfig] Error reading from Firestore:', err);
    }
  }

  async function syncSystemConfigIfStale(force = false): Promise<void> {
    const db = getFirestoreOrNull();
    if (!db) return;
    if (!force && Date.now() - lastSystemConfigSyncAt < SYSTEM_CONFIG_SYNC_TTL_MS) return;
    try {
      const snap = await db.collection('system_config').doc('admin_settings').get();
      if (snap.exists) {
        applySnapshot(snap.data() as Partial<SystemConfig>);
      }
      lastSystemConfigSyncAt = Date.now();
    } catch (err) {
      console.warn('[SystemConfig] Sync from Firestore failed:', err);
    }
  }

  return {
    loadSystemConfig,
    syncSystemConfigIfStale,
    getSystemConfig: () => activeSystemConfig,
    getConfigState: () => ({
      activeSystemConfig,
      dynamicGeminiModel,
      dynamicGeminiTemperature,
      dynamicGeminiMaxTokens,
      dynamicGeminiSystemPrompt,
    }),
  };
}
