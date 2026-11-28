import { createHash, randomUUID } from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { ActiveGeminiJobLimitError } from '../errors/activeGeminiJobLimitError';
import type { SystemConfig } from '../types/systemConfig';
import { ALLOWED_AI_MODELS } from './systemConfigStore';
import { recordAIErrorLog, recordAIRequestLog } from './systemLogs';
import { TRIP_ID_PATTERN } from './tripStore';
import type { OperationalAlert, TripData } from '../../types/travel';
import { parseGeminiJson } from '../../utils/client/geminiJson';
import { buildRuleBasedScheduleOptimization, pickTripForOptimization, runOptimization } from '../../utils/schedule/scheduleOptimizer';
import { isTripOwnerOrAdmin } from '../../utils/trip/tripRepository';

type GeminiCacheEntry = {
  expiresAt: number;
  value: unknown;
};

type GeminiJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export type GeminiJob = {
  id: string;
  ownerUid: string;
  slotIndex: number;
  status: GeminiJobStatus;
  progress: string;
  createdAt: number;
  updatedAt: number;
  result?: unknown;
  error?: string;
};

interface GeminiServiceOptions {
  getFirestoreOrNull: () => Firestore | null;
  requireFirestore: () => Firestore;
  getTripById: (tripId: string) => Promise<TripData | null>;
  getSystemConfig: () => SystemConfig;
  getGeminiConfig: () => {
    dynamicGeminiModel: string;
    dynamicGeminiTemperature: number;
    dynamicGeminiMaxTokens: number;
    dynamicGeminiSystemPrompt: string;
  };
}

interface GenerateWithGeminiOptions {
  responseSchema?: Schema;
  thinkingLevel?: ThinkingLevel;
  minOutputTokens?: number;
}

const GEMINI_JOB_TTL_MS = 15 * 60 * 1000;
const MAX_GEMINI_CACHE_ENTRIES = 200;

const ITINERARY_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['title', 'routeSummary', 'budget', 'candidatePlaces', 'days'],
  properties: {
    tripCode: { type: Type.STRING },
    title: { type: Type.STRING },
    routeSummary: {
      type: Type.OBJECT,
      required: ['origin', 'destination', 'totalKm'],
      properties: {
        origin: { type: Type.STRING },
        destination: { type: Type.STRING },
        totalKm: { type: Type.NUMBER },
        vehicle: { type: Type.STRING },
        destinationsCount: { type: Type.INTEGER },
      },
    },
    budget: {
      type: Type.OBJECT,
      required: ['total', 'used', 'unit', 'breakdown', 'assessment'],
      properties: {
        total: { type: Type.INTEGER },
        used: { type: Type.INTEGER },
        unit: { type: Type.STRING },
        breakdown: {
          type: Type.OBJECT,
          properties: {
            transport: { type: Type.INTEGER },
            hotel: { type: Type.INTEGER },
            meal: { type: Type.INTEGER },
            sightseeing: { type: Type.INTEGER },
            contingency: { type: Type.INTEGER },
          },
        },
        assessment: {
          type: Type.OBJECT,
          properties: {
            status: { type: Type.STRING },
            summary: { type: Type.STRING },
            advice: { type: Type.STRING },
          },
        },
      },
    },
    candidatePlaces: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['id', 'name', 'category', 'location', 'estimatedCost'],
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          category: { type: Type.STRING },
          priceTier: { type: Type.STRING },
          location: { type: Type.STRING },
          estimatedCost: { type: Type.INTEGER },
          openHours: { type: Type.STRING },
          suggestedDay: { type: Type.INTEGER },
          description: { type: Type.STRING },
          reason: { type: Type.STRING },
          onRoute: { type: Type.BOOLEAN },
          coordinates: {
            type: Type.OBJECT,
            properties: {
              lat: { type: Type.NUMBER },
              lng: { type: Type.NUMBER },
            },
          },
        },
      },
    },
    days: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['dayIndex', 'activities'],
        properties: {
          dayIndex: { type: Type.INTEGER },
          dateLabel: { type: Type.STRING },
          fullDate: { type: Type.STRING },
          summary: { type: Type.STRING },
          activities: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['id', 'timeStart', 'timeEnd', 'title', 'location', 'type', 'cost'],
              properties: {
                id: { type: Type.STRING },
                timeStart: { type: Type.STRING },
                timeEnd: { type: Type.STRING },
                title: { type: Type.STRING },
                location: { type: Type.STRING },
                status: { type: Type.STRING },
                type: { type: Type.STRING },
                openHours: { type: Type.STRING },
                details: { type: Type.STRING },
                cost: { type: Type.INTEGER },
                coordinates: {
                  type: Type.OBJECT,
                  properties: {
                    lat: { type: Type.NUMBER },
                    lng: { type: Type.NUMBER },
                  },
                },
              },
            },
          },
        },
      },
    },
    aiOperationalSuggestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          impact: { type: Type.STRING },
          description: { type: Type.STRING },
          savingEstimate: { type: Type.STRING },
          confidence: { type: Type.STRING },
        },
      },
    },
    potentialRisks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          level: { type: Type.STRING },
          advice: { type: Type.STRING },
        },
      },
    },
  },
};

const OPTIMIZE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['recommendations', 'dispatcherNotice'],
  properties: {
    recommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['id', 'actionTitle', 'reason', 'targetDayIndex', 'scheduleChanges'],
        properties: {
          id: { type: Type.STRING },
          actionTitle: { type: Type.STRING },
          reason: { type: Type.STRING },
          timeSaved: { type: Type.STRING },
          costSaved: { type: Type.STRING },
          confidence: { type: Type.STRING },
          targetDayIndex: { type: Type.INTEGER },
          scheduleChanges: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['activityId', 'newTime'],
              properties: {
                activityId: { type: Type.STRING },
                newTime: { type: Type.STRING },
                action: { type: Type.STRING },
              },
            },
          },
          resolvedAlertIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
      },
    },
    dispatcherNotice: { type: Type.STRING },
  },
};

function formatVietnamLogTime(date = new Date()): string {
  return date.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });
}

function extractJsonText(response: unknown): string {
  const resp = response as { candidates?: Array<{ finishReason?: string }>; text?: string };
  const finishReason = resp?.candidates?.[0]?.finishReason;
  const text = typeof resp?.text === 'string' ? resp.text : '';
  if (finishReason === 'MAX_TOKENS') {
    throw new Error('Phản hồi AI bị cắt do vượt giới hạn token. Hãy tăng Max Output Tokens hoặc giảm số ngày.');
  }
  if (!text.trim()) {
    throw new Error(`Gemini không trả nội dung (finishReason: ${finishReason ?? 'unknown'}).`);
  }
  return text;
}

export function createGeminiService({
  getFirestoreOrNull,
  requireFirestore,
  getTripById,
  getSystemConfig,
  getGeminiConfig,
}: GeminiServiceOptions) {
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
  const envFallbackModel = process.env.GEMINI_FALLBACK_MODEL?.trim();
  const geminiFallbackModel =
    envFallbackModel && ALLOWED_AI_MODELS.includes(envFallbackModel) ? envFallbackModel : 'gemini-3.1-flash-lite';
  const geminiCacheTtlMs = Math.max(0, Number.parseInt(process.env.GEMINI_CACHE_TTL_MS || '300000', 10));
  const geminiRequestTimeoutMs = Math.max(30_000, Number.parseInt(process.env.GEMINI_TIMEOUT_MS || '45000', 10));

  const ai = geminiApiKey
    ? new GoogleGenAI({
        apiKey: geminiApiKey,
        httpOptions: {
          timeout: geminiRequestTimeoutMs,
          retryOptions: { attempts: 1 },
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      })
    : null;

  const geminiCache = new Map<string, GeminiCacheEntry>();
  const inFlightGeminiRequests = new Map<string, Promise<unknown>>();

  function geminiJobSlotRef(uid: string, slotIndex: number) {
    return requireFirestore().collection('gemini_job_slots').doc(`${uid}_${slotIndex}`);
  }

  async function releaseGeminiJobSlot(job: Pick<GeminiJob, 'id' | 'ownerUid' | 'slotIndex'>): Promise<void> {
    const db = requireFirestore();
    const slotRef = db.collection('gemini_job_slots').doc(`${job.ownerUid}_${job.slotIndex}`);
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(slotRef);
      if (snapshot.exists && snapshot.data()?.jobId === job.id) {
        transaction.delete(slotRef);
      }
    });
  }

  async function updateGeminiJob(job: GeminiJob, updates: Partial<GeminiJob>, terminal = false): Promise<GeminiJob> {
    const db = requireFirestore();
    const jobRef = db.collection('gemini_jobs').doc(job.id);
    const slotRef = geminiJobSlotRef(job.ownerUid, job.slotIndex);

    return db.runTransaction(async (transaction) => {
      const [jobSnapshot, slotSnapshot] = await Promise.all([transaction.get(jobRef), transaction.get(slotRef)]);
      if (!jobSnapshot.exists) throw new Error(`Gemini job ${job.id} không còn tồn tại`);
      const currentJob = jobSnapshot.data() as GeminiJob;
      const updatedJob = { ...currentJob, ...updates, updatedAt: Date.now() };
      transaction.set(jobRef, updatedJob);

      if (terminal && slotSnapshot.exists && slotSnapshot.data()?.jobId === job.id) {
        transaction.delete(slotRef);
      } else if (!terminal && slotSnapshot.exists && slotSnapshot.data()?.jobId === job.id) {
        transaction.set(slotRef, { jobId: job.id, leaseUntil: Date.now() + 5 * 60 * 1000 });
      }
      return updatedJob;
    });
  }

  function getAiConfigFingerprint(): string {
    const cfg = getGeminiConfig();
    const promptHash = createHash('sha256')
      .update(`${cfg.dynamicGeminiModel}|${cfg.dynamicGeminiMaxTokens}|${cfg.dynamicGeminiTemperature}|${cfg.dynamicGeminiSystemPrompt}`)
      .digest('hex')
      .slice(0, 12);
    return promptHash;
  }

  function createGeminiCacheKey(operation: string, payload: unknown, uid?: string): string {
    const userPrefix = uid ? `${uid}:` : '';
    const configPrefix = getAiConfigFingerprint();
    return `${userPrefix}${configPrefix}:${operation}:${JSON.stringify(payload)}`;
  }

  function getCachedGeminiResult(cacheKey: string): unknown | undefined {
    const cached = geminiCache.get(cacheKey);
    if (!cached) return undefined;

    if (cached.expiresAt <= Date.now()) {
      geminiCache.delete(cacheKey);
      return undefined;
    }

    return cached.value;
  }

  function setCachedGeminiResult(cacheKey: string, value: unknown): void {
    geminiCache.set(cacheKey, { expiresAt: Date.now() + geminiCacheTtlMs, value });

    while (geminiCache.size > MAX_GEMINI_CACHE_ENTRIES) {
      const oldestKey = geminiCache.keys().next().value;
      if (oldestKey === undefined) break;
      geminiCache.delete(oldestKey);
    }
  }

  async function generateWithGemini(
    prompt: string,
    userWhoInvoked = 'Hệ thống',
    options?: GenerateWithGeminiOptions,
  ): Promise<{ text?: string; candidates?: Array<{ finishReason?: string }>; resolvedModel: string }> {
    if (!ai) {
      throw new Error('Thiếu GEMINI_API_KEY. Hãy đặt khóa trong tệp .env ở thư mục gốc rồi khởi động lại server.');
    }

    const { dynamicGeminiModel, dynamicGeminiSystemPrompt, dynamicGeminiMaxTokens, dynamicGeminiTemperature } =
      getGeminiConfig();
    const selectedModel = ALLOWED_AI_MODELS.includes(dynamicGeminiModel) ? dynamicGeminiModel : 'gemini-4-hydrogen';
    const models = [selectedModel, 'gemini-4-hydrogen', geminiFallbackModel].filter(
      (model, index, values) => model && values.indexOf(model) === index,
    );
    const startTime = Date.now();

    let hitMaxTokensOnPreviousAttempt = false;

    for (let index = 0; index < models.length; index += 1) {
      const modelId = models[index];
      try {
        const isGemini4 = /^gemini-4/.test(modelId);
        const isGemini3Lite = modelId === 'gemini-3.1-flash-lite';
        const isGemini3 = /^gemini-3/.test(modelId);
        const isGemini25Flash = /^gemini-2\.5-flash/.test(modelId);
        const thinkingConfig = isGemini4
          ? { thinkingLevel: options?.thinkingLevel ?? ThinkingLevel.LOW }
          : isGemini3Lite
            ? { thinkingLevel: options?.thinkingLevel ?? ThinkingLevel.MINIMAL }
            : isGemini3
              ? { thinkingLevel: options?.thinkingLevel ?? ThinkingLevel.LOW }
              : isGemini25Flash
                ? { thinkingBudget: 0 }
                : undefined;

        const baseMaxTokens = Math.max(dynamicGeminiMaxTokens, options?.minOutputTokens ?? 0);
        const effectiveMaxTokens = hitMaxTokensOnPreviousAttempt
          ? Math.min(65536, Math.max(baseMaxTokens * 2, 32768))
          : baseMaxTokens;

        const result = await ai.models.generateContent({
          model: modelId,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            ...(options?.responseSchema ? { responseSchema: options.responseSchema } : {}),
            systemInstruction: dynamicGeminiSystemPrompt,
            maxOutputTokens: effectiveMaxTokens,
            ...(!isGemini4 ? { temperature: dynamicGeminiTemperature } : {}),
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        });

        const finishReason = result.candidates?.[0]?.finishReason;
        const text = typeof result.text === 'string' ? result.text : '';
        if (finishReason === 'MAX_TOKENS') {
          hitMaxTokensOnPreviousAttempt = true;
          const truncatedErr = new Error(
            'Phản hồi AI bị cắt do vượt giới hạn token. Hãy tăng Max Output Tokens hoặc giảm số ngày.',
          ) as Error & { retryable?: boolean; status?: number };
          truncatedErr.retryable = true;
          truncatedErr.status = 500;
          throw truncatedErr;
        }
        if (!text.trim()) {
          const emptyErr = new Error(
            `Gemini không trả nội dung (finishReason: ${finishReason ?? 'unknown'}).`,
          ) as Error & { retryable?: boolean; status?: number };
          emptyErr.retryable = true;
          emptyErr.status = 502;
          throw emptyErr;
        }

        const latency = `${((Date.now() - startTime) / 1000).toFixed(1)}s`;
        const db = getFirestoreOrNull();
        if (db) {
          void recordAIRequestLog(db, {
            id: `req-${randomUUID()}`,
            time: formatVietnamLogTime(),
            user: userWhoInvoked,
            model: modelId,
            prompt: prompt.slice(0, 80) + '...',
            status: 'Hoàn thành',
            latency,
          }).catch((logError) => console.error('[AI Log] Không thể ghi yêu cầu AI:', logError));
        }

        return {
          text,
          candidates: result.candidates?.map((c) => ({ finishReason: c.finishReason })),
          resolvedModel: modelId,
        };
      } catch (error: unknown) {
        const errObj = error as {
          status?: unknown;
          response?: { status?: unknown };
          message?: unknown;
          name?: unknown;
          retryable?: unknown;
          cause?: { code?: unknown };
        };
        const status = Number(errObj?.status ?? errObj?.response?.status ?? 0);
        const message = String(errObj?.message || errObj?.status || error || '');
        const errName = typeof errObj?.name === 'string' ? errObj.name : '';
        const errCauseCode = typeof errObj?.cause?.code === 'string' ? errObj.cause.code : '';
        const isTransientNetworkOrTimeout =
          status === 0 &&
          (errName === 'AbortError' ||
            errName === 'TimeoutError' ||
            /timeout|timed out|abort|econnreset|etimedout|enotfound|eai_again|fetch failed|network|socket/i.test(
              `${message} ${errCauseCode}`,
            ));
        const retryable =
          errObj?.retryable === true ||
          status === 400 ||
          status === 404 ||
          status === 408 ||
          status === 500 ||
          status === 502 ||
          status === 503 ||
          status === 504 ||
          isTransientNetworkOrTimeout;
        const isRateLimit = status === 429 || /RATE_LIMIT|RESOURCE_EXHAUSTED/i.test(message);
        console.error('[Gemini]', modelId, status || '', message.slice(0, 500));

        if (isRateLimit || !retryable || index === models.length - 1) {
          const db = getFirestoreOrNull();
          if (db) {
            void recordAIErrorLog(db, {
              id: `err-${randomUUID()}`,
              time: formatVietnamLogTime(),
              code: `ERR_${status || (isTransientNetworkOrTimeout ? 'TIMEOUT' : 500)}`,
              detail: message.slice(0, 100) || 'Lỗi gọi Gemini API',
              resolved: false,
            }).catch((logError) => console.error('[AI Log] Không thể ghi lỗi AI:', logError));
          }
          throw error;
        }

        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }

    throw new Error('Gemini không phản hồi sau khi thử model dự phòng.');
  }

  function getOrCreateGeminiRequest(cacheKey: string, request: () => Promise<unknown>): Promise<unknown> {
    const existingRequest = inFlightGeminiRequests.get(cacheKey);
    if (existingRequest) return existingRequest;

    const newRequest = request();
    inFlightGeminiRequests.set(cacheKey, newRequest);
    void newRequest.catch(() => undefined).finally(() => {
      inFlightGeminiRequests.delete(cacheKey);
    });
    return newRequest;
  }

  async function buildOptimizePayload(body: unknown, user?: DecodedIdToken) {
    const bodyObj = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const clientTrip = bodyObj.currentTrip && typeof bodyObj.currentTrip === 'object' ? (bodyObj.currentTrip as Partial<TripData>) : null;
    const tripId = typeof clientTrip?.id === 'string' ? clientTrip.id : '';

    let storedTrip: TripData | null = null;
    if (tripId && tripId !== 'active' && TRIP_ID_PATTERN.test(tripId)) {
      let found: TripData | null = null;
      try {
        found = await getTripById(tripId);
      } catch (error) {
        console.warn('[Optimize] Không đọc được chuyến đi từ server, dùng dữ liệu client:', error);
      }
      if (found) {
        if (!isTripOwnerOrAdmin(found, user)) {
          const err = new Error('Chỉ chủ chuyến đi mới có quyền tối ưu lịch trình chuyến đi này.');
          (err as Error & { statusCode?: number }).statusCode = 403;
          throw err;
        }
        storedTrip = found;
      }
    }

    const source = storedTrip ?? clientTrip;
    if (!source || !Array.isArray(source.days)) return null;

    const alerts = storedTrip ? storedTrip.alerts : (bodyObj.alertDetails as unknown[]);
    return {
      tripSource: (storedTrip ? 'server' : 'client') as 'server' | 'client',
      currentTrip: pickTripForOptimization(source),
      alertDetails: (Array.isArray(alerts) ? (alerts as OperationalAlert[]) : []).slice(0, 10),
      userGoal: typeof bodyObj.userGoal === 'string' ? bodyObj.userGoal.slice(0, 300) : '',
      rules: getSystemConfig().rules,
    };
  }

  function runScheduleOptimization(payload: Parameters<typeof runOptimization>[0], userActor = 'Hệ thống') {
    const rules = getSystemConfig().rules;
    const configFingerprint = getAiConfigFingerprint();
    return runOptimization(payload, {
      ask: async (prompt, dedupeKey) => {
        const scopedKey = dedupeKey ? `${configFingerprint}:${dedupeKey}` : null;
        const response = scopedKey
          ? await getOrCreateGeminiRequest(scopedKey, () =>
              generateWithGemini(prompt, userActor, {
                responseSchema: OPTIMIZE_RESPONSE_SCHEMA,
                minOutputTokens: 8192,
              }),
            )
          : await generateWithGemini(prompt, userActor, {
              responseSchema: OPTIMIZE_RESPONSE_SCHEMA,
              minOutputTokens: 8192,
            });
        return parseGeminiJson(extractJsonText(response));
      },
      fallback: (p) => buildRuleBasedScheduleOptimization(p),
      defaultRules: rules,
      warn: (message, error) => console.warn(message, error),
    });
  }

  async function executeGeminiOperation(operation: string, payload: unknown, userActor = 'Hệ thống'): Promise<unknown> {
    if (operation === 'generate-itinerary') {
      const raw = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
      const destination = typeof raw.destination === 'string' && raw.destination.trim()
        ? raw.destination.trim().slice(0, 100)
        : 'Đà Lạt';
      const startLocation = typeof raw.origin === 'string' && raw.origin.trim()
        ? raw.origin.trim().slice(0, 80)
        : typeof raw.startLocation === 'string' && raw.startLocation.trim()
          ? raw.startLocation.trim().slice(0, 80)
          : 'TP. Hồ Chí Minh';
      const normalizedDays = Math.min(Math.max(Number.parseInt(String(raw.days), 10) || 3, 2), 7);
      const budget = typeof raw.budget === 'string' ? raw.budget.trim().slice(0, 60) : 'Tiêu chuẩn';
      const budgetAmountVnd = Number.isFinite(Number(raw.budgetAmountVnd)) && Number(raw.budgetAmountVnd) > 0
        ? Math.round(Number(raw.budgetAmountVnd))
        : 0;
      const planningMethod = typeof raw.planningMethod === 'string' ? raw.planningMethod.trim().slice(0, 50) : 'balanced';
      const transportMode = typeof raw.transportMode === 'string' ? raw.transportMode.trim().slice(0, 50) : 'auto';
      const selectedStops = Array.isArray(raw.selectedStops)
        ? raw.selectedStops
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 60))
            .slice(0, 10)
        : [];
      const travelStyle = typeof raw.travelStyle === 'string' ? raw.travelStyle.trim().slice(0, 60) : 'Khám phá văn hóa & ẩm thực';
      const groupType = typeof raw.groupType === 'string' ? raw.groupType.trim().slice(0, 60) : 'Nhóm du khách';
      const preferences = typeof raw.preferences === 'string' ? raw.preferences.trim().slice(0, 180) : 'Tránh nắng gắt buổi trưa';

      const methodInstructionMap: Record<string, string> = {
        balanced: 'Cân bằng tổng thể: hài hòa giữa tham quan, ẩm thực, nghỉ ngơi và ngân sách.',
        cost_saving: 'Tiết kiệm chi phí tối đa: ưu tiên điểm tham quan miễn phí hoặc giá vé thấp, quán ăn địa phương hợp lý.',
        shortest_route: 'Tối ưu quãng đường ngắn nhất (TSP): gom các điểm gần nhau trong cùng buổi/ngày để giảm km di chuyển.',
        relaxed_pacing: 'Nhịp độ thư giãn: giãn cách nghỉ ngơi thoải mái, tránh hoạt động ngoài trời khung 11:30–13:30.',
        highlight_intensive: 'Khám phá tối đa: ưu tiên nhiều điểm check-in nổi bật, trải nghiệm đặc sắc trên tuyến.',
      };
      const methodRule = methodInstructionMap[planningMethod] || methodInstructionMap.balanced;

      const transportInstructionMap: Record<string, string> = {
        auto: 'Tự chọn phương tiện phù hợp quy mô đoàn.',
        tourist_bus: 'Xe du lịch đoàn (16-45 chỗ).',
        private_car: 'Ô tô gia đình / tự lái (4-7 chỗ).',
        flight_shuttle: 'Máy bay kết hợp xe trung chuyển địa phương.',
        train_shuttle: 'Tàu hỏa du lịch kết hợp xe địa phương.',
        motorbike: 'Xe máy / phượt linh hoạt.',
      };
      const transportRule = transportInstructionMap[transportMode] || transportInstructionMap.auto;

      const budgetLine = budgetAmountVnd > 0
        ? `${budget} (Hạn mức tối đa: ${budgetAmountVnd.toLocaleString('vi-VN')} VND cho cả đoàn)`
        : budget;
      const stopsLine = selectedStops.length > 0
        ? `Các điểm dừng ưu tiên trên tuyến cần ghé qua: ${selectedStops.join(', ')}.`
        : 'Chủ động chọn các điểm dừng hợp lý dọc tuyến và tại điểm đến.';

      const prompt = `Lập kế hoạch du lịch Việt Nam dưới đây. Chỉ trả về một JSON hợp lệ, không markdown hoặc văn bản ngoài JSON.
Xuất phát: ${startLocation}
Điểm đến chính: ${destination}
Số ngày: ${normalizedDays}
Ngân sách ban đầu mục tiêu: ${budgetLine}
Phương pháp lập lịch: ${methodRule}
Phương thức di chuyển: ${transportRule}
${stopsLine}
Phong cách: ${travelStyle}
Đối tượng: ${groupType}
Yêu cầu riêng: ${preferences}
Lộ trình bắt đầu từ "${startLocation}", đi qua các điểm ưu tiên (nếu có) tới "${destination}".
RÀNG BUỘC BẮT BUỘC VỀ ĐỊA LÝ & KHẢ THI:
- Toàn bộ quán ăn, khách sạn và điểm tham quan tại điểm đến PHẢI thực tế nằm tại "${destination}" (hoặc đúng các điểm dừng đã nêu ở trên); KHÔNG tự ý bịa điểm ở tỉnh xa không liên quan (ví dụ không đưa quán ăn ở Ninh Bình/Thanh Hóa vào cùng ngày với Châu Đốc nếu không thuộc tuyến chọn). Nếu "${startLocation}" cách "${destination}" quá xa (> 300 km), Ngày 1 đi thẳng tới "${destination}" rồi mới ăn uống/nhận phòng tại "${destination}".
- Trong mảng "days", MỖI NGÀY chỉ đưa tối đa 1 khách sạn / nhận phòng (type: "hotel" hoặc "checkin") từ 14:00 trở đi; các khách sạn thay thế khác chỉ đặt trong "candidatePlaces", KHÔNG đưa cả 2-3 khách sạn vào activities của cùng 1 ngày.
- Mọi hoạt động trong ngày phải nằm trọn trong khung giờ 07:30–21:30, không chồng giờ, chừa tối thiểu 20 phút + thời gian di chuyển thực tế giữa 2 điểm; bữa trưa xếp khoảng 11:30–13:30.
- Trong days[i].fullDate / summary chỉ ghi mô tả chủ đề ngắn gọn (VD: "Khám phá trung tâm & ẩm thực"), KHÔNG ghi ngày giả dạng YYYY-MM-DD.
Trả về chính xác ${normalizedDays} ngày liên tiếp trong mảng "days"; mỗi ngày từ 2 đến 4 hoạt động chuẩn mực (tham quan, ăn uống, nhận phòng/lưu trú, di chuyển), không để days hoặc activities rỗng.
Mọi số tiền (cost, total, used, breakdown, estimatedCost) PHẢI là số nguyên VNĐ thực tế cho cả đoàn (ví dụ 350000, 12000000), KHÔNG dùng đơn vị rút gọn kiểu "12 triệu"; budget.unit = "VND".
Trong budget.assessment hãy đối chiếu và cảnh báo xem phương án đề xuất có vừa ngân sách ban đầu hay không: status chỉ nhận "sufficient" (vừa ngân sách), "tight" (sát ngân sách) hoặc "exceeded" (vượt ngân sách), kèm summary và advice ngắn gọn.
ĐẶC BIỆT QUAN TRỌNG: Trong mảng "candidatePlaces", hãy gợi ý từ 10 đến 14 địa điểm cụ thể để người dùng xem qua và tự tick chọn/bỏ chọn các option, PHẢI bao gồm đầy đủ 3 nhóm:
- 2–3 lựa chọn Khách sạn / Lưu trú (category: "hotel") ở các mức giá khác nhau (VD: Tiết kiệm, Tiêu chuẩn, Cao cấp) ghi rõ estimatedCost cho số đêm của đoàn.
- 3–4 lựa chọn Quán ăn / Nhà hàng đặc sản (category: "meal") từ bình dân đến nhà hàng cao cấp (VD: quán địa phương, nhà hàng đặc sản) kèm món nổi bật trong description.
- 4–6 lựa chọn Điểm tham quan / Vui chơi / Trải nghiệm (category: "sightseeing") gồm cả điểm nằm dọc tuyến đi (onRoute: true) và tại "${destination}" (onRoute: false), cả miễn phí và có vé.
Các địa điểm đã có trong "days" nên dùng cùng tên/địa điểm với các option chính trong "candidatePlaces", đồng thời "candidatePlaces" cần có thêm các option thay thế (rẻ hơn hoặc cao cấp hơn) để người dùng cân đối ngân sách ban đầu.
- Các trường mô tả (details, description, reason, summary, advice) viết thật súc tích dưới 15 từ, tuyệt đối không lặp chữ.
Mỗi hoạt động trong days cần có: id, timeStart (HH:mm), timeEnd (HH:mm), title, location, status ("Đã xác nhận"), type ("transport" | "meal" | "sightseeing" | "hotel" | "checkin" | "briefing"), openHours (VD "07:30 - 17:30"), details (tối đa 15 từ), cost (số nguyên VND), coordinates {lat, lng}. Tọa độ phải là số thập phân WGS84 thực tế tại Việt Nam.
Chỉ nêu rủi ro có căn cứ trong potentialRisks (level: "error" | "warning" | "info").
Schema: {tripCode,title,routeSummary:{origin,destination,totalKm,vehicle,destinationsCount},budget:{total,used,unit,breakdown:{transport,hotel,meal,sightseeing,contingency},assessment:{status,summary,advice}},candidatePlaces:[{id,name,category,priceTier,location,estimatedCost,openHours,suggestedDay,description,reason,onRoute,coordinates:{lat,lng}}],days:[{dayIndex,dateLabel,fullDate,summary,activities:[{id,timeStart,timeEnd,title,location,status,type,openHours,details,cost,coordinates:{lat,lng}}]}],aiOperationalSuggestions:[{id,title,impact,description,savingEstimate,confidence}],potentialRisks:[{title,level,advice}]}.`;

      const sanitizedKey = {
        promptVersion: 7,
        configFingerprint: getAiConfigFingerprint(),
        startLocation,
        destination,
        days: normalizedDays,
        budget,
        budgetAmountVnd,
        planningMethod,
        transportMode,
        selectedStops,
        travelStyle,
        groupType,
        preferences,
      };
      const response = await getOrCreateGeminiRequest(`generate-itinerary:${JSON.stringify(sanitizedKey)}`, () =>
        generateWithGemini(prompt, userActor, {
          responseSchema: ITINERARY_RESPONSE_SCHEMA,
          minOutputTokens: 16384,
        }),
      );
      const parsed = parseGeminiJson(extractJsonText(response));
      const parsedPlan = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      const generatedDays = parsedPlan?.days;
      if (
        !Array.isArray(generatedDays) ||
        generatedDays.length !== normalizedDays ||
        generatedDays.some((day) => {
          if (!day || typeof day !== 'object') return true;
          const activities = (day as Record<string, unknown>).activities;
          return !Array.isArray(activities) || activities.length === 0;
        })
      ) {
        throw new Error('Gemini trả về lịch trình thiếu ngày hoặc hoạt động. Vui lòng tạo lại.');
      }

      const parseClockMinutes = (rawClock: unknown): number | null => {
        if (typeof rawClock !== 'string') return null;
        const m = rawClock.trim().match(/^(\d{1,2}):(\d{2})$/);
        if (!m) return null;
        const hh = Number(m[1]);
        const mm = Number(m[2]);
        if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
        return hh * 60 + mm;
      };
      const fmtClock = (mins: number) =>
        `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

      const extraCandidatePlaces: Record<string, unknown>[] = Array.isArray(parsedPlan?.candidatePlaces)
        ? parsedPlan.candidatePlaces.filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        : [];

      const sanitizedDays = generatedDays.map((rawDay, idx) => {
        const dayObj = { ...(rawDay as Record<string, unknown>) };
        const cleanThemeText = (val: unknown) =>
          typeof val === 'string'
            ? val
                .replace(/\b\d{4}-\d{2}-\d{2}\b\s*(?:•|:|-|–)?\s*/g, '')
                .replace(/\b\d{1,2}\/\d{1,2}\/\d{4}\b\s*(?:•|:|-|–)?\s*/g, '')
                .replace(/^[•:–-\s]+|[•:–-\s]+$/g, '')
                .trim()
            : '';
        if (typeof dayObj.fullDate === 'string') {
          dayObj.fullDate = cleanThemeText(dayObj.fullDate);
        }
        if (typeof dayObj.summary === 'string') {
          dayObj.summary = cleanThemeText(dayObj.summary);
        }

        let hasLodgingToday = false;
        const rawActivities = Array.isArray(dayObj.activities) ? dayObj.activities : [];
        const keptActivities: Record<string, unknown>[] = [];
        for (const rawAct of rawActivities) {
          if (!rawAct || typeof rawAct !== 'object') continue;
          const act = { ...(rawAct as Record<string, unknown>) };
          const sMinRaw = parseClockMinutes(act.timeStart);
          const sMin = Math.min(sMinRaw !== null ? sMinRaw : 8 * 60, 23 * 60 + 29);
          const eMinRaw = parseClockMinutes(act.timeEnd);
          const eMin = eMinRaw !== null && eMinRaw > sMin ? eMinRaw : Math.min(23 * 60 + 59, sMin + 90);
          act.timeStart = fmtClock(sMin);
          act.timeEnd = fmtClock(eMin);

          const typeStr = typeof act.type === 'string' ? act.type : '';
          const titleDetails = `${typeof act.title === 'string' ? act.title : ''} ${typeof act.details === 'string' ? act.details : ''}`;
          const isLodging =
            (typeStr === 'hotel' || typeStr === 'checkin') &&
            !/gửi hành lý|ky gui hanh ly|trả phòng|check-?out/i.test(titleDetails);
          if (isLodging && hasLodgingToday && keptActivities.length >= 1) {
            // Giữ tối đa 1 khách sạn trong ngày, chuyển lựa chọn phụ sang candidatePlaces
            const title = typeof act.title === 'string' ? act.title.trim() : '';
            if (title && !extraCandidatePlaces.some((c) => typeof c.name === 'string' && c.name.trim().toLowerCase() === title.toLowerCase())) {
              extraCandidatePlaces.push({
                id: `cand-lodging-${idx + 1}-${extraCandidatePlaces.length + 1}`,
                name: title,
                category: 'hotel',
                location: typeof act.location === 'string' && act.location.trim() ? act.location.trim() : destination,
                estimatedCost: Number(act.cost) || 0,
                openHours: typeof act.openHours === 'string' && act.openHours.trim() ? act.openHours.trim() : '14:00 - 22:00',
                suggestedDay: idx + 1,
                description: typeof act.details === 'string' ? act.details : 'Lựa chọn lưu trú thay thế',
                reason: 'Khách sạn gợi ý thêm để so sánh ngân sách',
                onRoute: false,
                ...(act.coordinates && typeof act.coordinates === 'object' ? { coordinates: act.coordinates } : {}),
              });
            }
            continue;
          }
          if (isLodging) hasLodgingToday = true;
          keptActivities.push(act);
        }

        dayObj.activities = keptActivities.length > 0 ? keptActivities : rawActivities.slice(0, 1);
        return dayObj;
      });

      return {
        ...parsedPlan,
        days: sanitizedDays,
        candidatePlaces: extraCandidatePlaces.slice(0, 18),
      };
    }

    return runScheduleOptimization(payload as Parameters<typeof runOptimization>[0], userActor);
  }

  async function createGeminiJob(
    operation: string,
    payload: unknown,
    ownerUid: string,
    userActor = 'Hệ thống',
    cacheKey?: string,
  ): Promise<GeminiJob> {
    const db = requireFirestore();
    const now = Date.now();
    const job: GeminiJob = {
      id: `gemini-${randomUUID()}`,
      ownerUid,
      slotIndex: -1,
      status: 'queued',
      progress: 'Đang chuẩn bị yêu cầu',
      createdAt: now,
      updatedAt: now,
    };

    const jobRef = db.collection('gemini_jobs').doc(job.id);
    const slotRefs = [0, 1].map((slotIndex) => db.collection('gemini_job_slots').doc(`${ownerUid}_${slotIndex}`));
    const reservedJob = await db.runTransaction(async (transaction) => {
      const [first, second] = await Promise.all([transaction.get(slotRefs[0]), transaction.get(slotRefs[1])]);
      const slotIndex = [first, second].findIndex(
        (snapshot) => !snapshot.exists || Number(snapshot.data()?.leaseUntil || 0) <= now,
      );
      if (slotIndex < 0) {
        throw new ActiveGeminiJobLimitError('Bạn đang có 2 tác vụ AI đang được xử lý. Vui lòng chờ hoàn tất trước khi tạo mới.');
      }

      const reserved = { ...job, slotIndex };
      transaction.set(jobRef, reserved);
      transaction.set(slotRefs[slotIndex], { jobId: job.id, leaseUntil: now + 5 * 60 * 1000 });
      return reserved;
    });

    void (async () => {
      try {
        await updateGeminiJob(reservedJob, {
          status: 'running',
          progress: 'Gemini đang xử lý',
        });
        const result = await executeGeminiOperation(operation, payload, userActor);
        await updateGeminiJob(
          reservedJob,
          {
            status: 'completed',
            progress: 'Đã hoàn tất',
            result,
            error: undefined,
          },
          true,
        );
        if (cacheKey && result) setCachedGeminiResult(cacheKey, result);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Lỗi xử lý Gemini';
        try {
          await updateGeminiJob(
            reservedJob,
            {
              status: 'failed',
              progress: 'Xảy ra lỗi',
              error: message,
            },
            true,
          );
        } catch (storageError) {
          console.error('[Gemini Job] Không thể lưu trạng thái lỗi:', storageError);
        }
      }
    })();
    return reservedJob;
  }

  function startFirestoreCleanupInterval() {
    const interval = setInterval(async () => {
      const now = Date.now();
      const db = getFirestoreOrNull();
      if (!db) return;

      try {
        const snap = await db.collection('gemini_jobs')
          .where('createdAt', '<=', now - GEMINI_JOB_TTL_MS)
          .limit(25)
          .get();
        if (!snap.empty) {
          for (const doc of snap.docs) {
            const job = doc.data() as GeminiJob;
            if (job.ownerUid && Number.isInteger(job.slotIndex)) {
              await releaseGeminiJobSlot(job);
            }
            await doc.ref.delete();
          }
        }
      } catch (error) {
        console.error('[Gemini Job] Không thể dọn job hết hạn:', error);
      }

      try {
        const expiredLogsSnap = await db.collection('audit_logs')
          .where('expiresAt', '<', now)
          .limit(50)
          .get();
        if (!expiredLogsSnap.empty) {
          const batch = db.batch();
          expiredLogsSnap.docs.forEach((doc) => batch.delete(doc.ref));
          await batch.commit();
        }
      } catch (error) {
        console.error('[Audit Log] Không thể dọn nhật ký hết hạn:', error);
      }

      for (const collectionName of ['rate_limits', 'ai_request_logs', 'ai_error_logs']) {
        try {
          const expired = await db.collection(collectionName)
            .where('expiresAt', '<=', new Date(now))
            .limit(100)
            .get();
          if (!expired.empty) {
            const batch = db.batch();
            expired.docs.forEach((doc) => batch.delete(doc.ref));
            await batch.commit();
          }
        } catch (error) {
          console.error(`[${collectionName}] Không thể dọn dữ liệu hết hạn:`, error);
        }
      }
    }, 60_000);
    interval.unref();
    return interval;
  }

  return {
    ai,
    createGeminiCacheKey,
    getCachedGeminiResult,
    createGeminiJob,
    buildOptimizePayload,
    runScheduleOptimization,
    generateWithGemini,
    startFirestoreCleanupInterval,
  };
}
