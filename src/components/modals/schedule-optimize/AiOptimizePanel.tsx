import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Clock,
  TrendingDown,
  Loader2,
  FileDiff,
  Eye,
  RotateCcw,
} from 'lucide-react';
import type { TripData } from '../../../types/travel';
import { authenticatedFetch, safeJsonResponse } from '../../../api';
import { computeOptimizationDiff, type OptimizationDiff } from '../../../utils/schedule/applyOptimization';
import { buildTripScheduleSignature } from '../../../utils/trip/tripSyncHelpers';

const MAX_POLL_DURATION_MS = 130_000;

export interface ScheduleChangeDetail {
  activityId?: string;
  activityTitle?: string;
  oldTime: string;
  newTime: string;
  action: string;
  status?: string;
}

export interface ValidationViolation {
  code: string;
  message: string;
  activityId?: string;
}

export interface OptimizationValidation {
  source: 'gemini' | 'fallback';
  tripSource?: 'server' | 'client';
  repaired: boolean;
  checked: number;
  accepted: number;
  rejected: { id?: string; actionTitle: string; violations: ValidationViolation[] }[];
}

export interface OptimizationRecommendation {
  id?: string;
  actionTitle: string;
  reason: string;
  timeSaved?: string;
  costSaved?: string;
  confidence?: string;
  targetDayIndex?: number;
  scheduleChanges?: ScheduleChangeDetail[];
  updatedActivities?: any[];
  warnings?: ValidationViolation[];
}

interface AiOptimizePanelProps {
  isActive: boolean;
  onClose: () => void;
  trip: TripData;
  onApplyChanges: (actionTitle?: string, actionReason?: string, costSaved?: string, recommendationData?: any) => void;
  isApplied: boolean;
  onUndo?: () => void;
  canUndo?: boolean;
}

export const AiOptimizePanel: React.FC<AiOptimizePanelProps> = ({
  isActive,
  onClose,
  trip,
  onApplyChanges,
  isApplied,
  onUndo,
  canUndo,
}) => {
  const [isSimulating, setIsSimulating] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<OptimizationRecommendation[]>([]);
  const [selectedRecIndex, setSelectedRecIndex] = useState(0);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [validation, setValidation] = useState<OptimizationValidation | null>(null);
  const [activeViewMode, setActiveViewMode] = useState<'cards' | 'diff'>('cards');

  const pollTimeoutRef = useRef<number | null>(null);
  const applyTimeoutRef = useRef<number | null>(null);
  const pollRunIdRef = useRef(0);
  const tripScheduleSignature = buildTripScheduleSignature(trip);

  const clearPolling = () => {
    if (pollTimeoutRef.current !== null) {
      window.clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
    if (applyTimeoutRef.current !== null) {
      window.clearTimeout(applyTimeoutRef.current);
      applyTimeoutRef.current = null;
      setIsSimulating(false);
    }
  };

  const applyResult = (data: any) => {
    const recs: OptimizationRecommendation[] = Array.isArray(data?.recommendations) ? data.recommendations : [];
    const info: OptimizationValidation | null = data?.validation ?? null;
    setRecommendations(recs);
    setSelectedRecIndex(0);
    setValidation(info);
    if (recs.length === 0) {
      setErrorMsg(
        info && info.checked > 0
          ? `Không có phương án nào vượt qua kiểm tra khả thi (${info.rejected.length}/${info.checked} bị loại). Xem lý do bên dưới hoặc điều chỉnh quy tắc rồi phân tích lại.`
          : 'Chưa có phương án phù hợp từ hệ thống. Hãy thử phân tích lại sau.',
      );
    }
    setIsLoading(false);
  };

  const failAnalysis = (message: string) => {
    setRecommendations([]);
    setValidation(null);
    setErrorMsg(message);
    setIsLoading(false);
  };

  const pollJob = async (jobId: string, runId: number, startedAt: number) => {
    if (pollRunIdRef.current !== runId) return;
    if (Date.now() - startedAt > MAX_POLL_DURATION_MS) {
      failAnalysis('Quá thời gian chờ phân tích chuyến đi (130 giây). Vui lòng thử lại.');
      return;
    }

    try {
      const response = await authenticatedFetch(`/api/gemini/jobs/${jobId}`);
      if (pollRunIdRef.current !== runId) return;
      const job = await safeJsonResponse(response);
      if (pollRunIdRef.current !== runId) return;
      if (!response.ok || !job.success) {
        throw new Error(job.error || 'Không thể kiểm tra tiến độ tối ưu');
      }
      setJobStatus(job.job.progress);
      if (job.job.status === 'completed') {
        applyResult(job.job.result);
        return;
      }
      if (job.job.status === 'failed') {
        failAnalysis(job.job.error || 'Phân tích lịch trình thất bại. Vui lòng thử lại.');
        return;
      }
      clearPolling();
      pollTimeoutRef.current = window.setTimeout(() => {
        void pollJob(jobId, runId, startedAt);
      }, 1500);
    } catch (error) {
      if (pollRunIdRef.current !== runId) return;
      failAnalysis(error instanceof Error ? error.message : 'Không thể kiểm tra tiến trình phân tích.');
    }
  };

  const handleAnalyze = async (forceRefresh = false) => {
    clearPolling();
    const runId = ++pollRunIdRef.current;
    const startedAt = Date.now();
    setIsLoading(true);
    setErrorMsg(null);
    setValidation(null);
    setJobStatus('Đang phân tích dữ liệu vận hành');
    try {
      const compactTrip = {
        id: trip.id,
        title: trip.title,
        dates: trip.dates,
        origin: trip.origin,
        destination: trip.destination,
        totalDays: trip.totalDays,
        totalKm: trip.totalKm,
        vehicle: trip.vehicle,
        budgetTotal: trip.budgetTotal,
        days: trip.days?.map((day) => ({
          dayIndex: day.dayIndex,
          fullDate: day.fullDate,
          dispatcherNote: day.dispatcherNote,
          hasWarning: day.hasWarning,
          pendingCount: day.pendingCount,
          activities: day.activities?.map((activity) => ({
            id: activity.id,
            timeStart: activity.timeStart,
            timeEnd: activity.timeEnd,
            title: activity.title,
            location: activity.location,
            status: activity.status,
            type: activity.type,
            cost: activity.cost,
            coordinates: activity.coordinates,
          })),
        })),
        waypoints: trip.waypoints?.map((w) => ({ name: w.name, lat: w.lat, lng: w.lng, openHours: w.openHours })),
      };

      const response = await authenticatedFetch('/api/gemini/optimize-schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentTrip: compactTrip,
          alertDetails: trip.alerts,
          userGoal: 'Ưu tiên an toàn, đúng lịch trình, tránh thời tiết xấu và giảm chi phí phát sinh.',
          forceRefresh: forceRefresh === true,
        }),
      });
      if (pollRunIdRef.current !== runId) return;
      const result = await safeJsonResponse(response);
      if (pollRunIdRef.current !== runId) return;
      if (result.success && result.data) {
        applyResult(result.data);
        return;
      }
      if (result.jobId) {
        await pollJob(result.jobId, runId, startedAt);
        return;
      }
      failAnalysis(result.error || 'Không nhận được phương án từ hệ thống.');
    } catch (error) {
      if (pollRunIdRef.current !== runId) return;
      failAnalysis(error instanceof Error ? error.message : 'Không thể kết nối để phân tích lịch trình.');
    }
  };

  useEffect(() => {
    clearPolling();
    pollRunIdRef.current += 1;
    setRecommendations([]);
    setSelectedRecIndex(0);
    setValidation(null);
    setErrorMsg(null);
    setJobStatus(null);
    setActiveViewMode('cards');
    setIsLoading(false);
    if (isActive) {
      void handleAnalyze(false);
    }
    return () => {
      clearPolling();
      pollRunIdRef.current += 1;
    };
  }, [isActive, tripScheduleSignature]);

  if (!isActive) return null;

  const handleApply = () => {
    const recommendation = recommendations[selectedRecIndex] || recommendations[0];
    if (!recommendation) return;
    clearPolling();
    setIsSimulating(true);
    applyTimeoutRef.current = window.setTimeout(() => {
      applyTimeoutRef.current = null;
      setIsSimulating(false);
      onApplyChanges(recommendation.actionTitle, recommendation.reason, recommendation.costSaved, recommendation);
      onClose();
    }, 600);
  };

  const currentRec = recommendations[selectedRecIndex] || recommendations[0];
  const diff: OptimizationDiff | null = currentRec ? computeOptimizationDiff(trip, currentRec) : null;
  const isFallback = validation?.source === 'fallback';

  return (
    <>
      <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
        {isFallback && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-bold text-amber-950">
                Thông báo chế độ dự phòng (Fallback Active):
              </p>
              <p className="text-amber-900 leading-relaxed font-medium">
                Dịch vụ lập lịch AI không khả dụng. Hệ thống đã chuyển sang <strong>bộ tối ưu theo quy tắc vận hành</strong>, sử dụng dữ liệu chuyến đi thật để kiểm tra khung giờ, thời gian đệm và xung đột.
              </p>
            </div>
          </div>
        )}

        {/* Situation Analysis */}
        <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200">
          <div className="flex items-center justify-between mb-1.5 gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-900">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Rủi ro vận hành đang ghi nhận ({trip.alerts?.length || 0} cảnh báo):</span>
            </div>
            <span className="text-[11px] text-zinc-500 font-medium">
              {trip.origin} → {trip.destination}
            </span>
          </div>
          {trip.alerts && trip.alerts.length > 0 ? (
            <ul className="text-xs text-zinc-700 space-y-1 list-disc list-inside">
              {trip.alerts.map((alert) => (
                <li key={alert.id}>
                  <strong className="text-zinc-950">{alert.title}</strong>: {alert.description}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-zinc-600">
              Tuyến đường hiện tại đang thuận lợi. Hệ thống sẽ rà soát thời gian di chuyển, tối thiểu hóa chi phí phát sinh và đảm bảo nhịp độ nghỉ ngơi cho hành khách.
            </p>
          )}
        </div>

        {/* Tabs: Cards View vs Diff Preview */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 border-b border-zinc-200 pb-2.5 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-xl text-xs font-semibold text-zinc-700">
              <button
                type="button"
                onClick={() => setActiveViewMode('cards')}
                className={`h-8 px-3 rounded-lg flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  activeViewMode === 'cards'
                    ? 'bg-[#142423] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Phương án đề xuất ({recommendations.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveViewMode('diff')}
                disabled={!currentRec}
                className={`h-8 px-3 rounded-lg flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                  activeViewMode === 'diff'
                    ? 'bg-[#142423] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                <FileDiff className="w-3.5 h-3.5" />
                <span>Xem trước khác biệt (Diff Preview)</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleAnalyze(true)}
              disabled={isLoading}
              className="h-8 px-3 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold disabled:opacity-60 transition cursor-pointer whitespace-nowrap"
            >
              {isLoading ? jobStatus || 'Đang phân tích...' : recommendations.length ? 'Phân tích lại' : 'Phân tích ngay'}
            </button>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
              {errorMsg}
            </p>
          )}

          {validation && validation.checked > 0 && (
            <p className="text-[11px] text-zinc-500">
              Kiểm tra khả thi: <strong>{validation.accepted}/{validation.checked}</strong> phương án đạt tiêu chuẩn
              {validation.repaired ? ' (Hệ thống đã tự điều chỉnh một lần theo quy tắc)' : ''}.
              {isFallback && ' Nguồn dữ liệu: Quy tắc vận hành nội bộ (Fallback).'}
            </p>
          )}

          {validation && validation.rejected.length > 0 && (
            <details className="text-xs text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-xl p-3">
              <summary className="cursor-pointer font-semibold text-zinc-800">
                {validation.rejected.length} phương án bị loại vì không khả thi
              </summary>
              <ul className="mt-2 space-y-2">
                {validation.rejected.map((item, index) => (
                  <li key={`${item.id ?? 'rej'}-${index}`}>
                    <span className="font-semibold text-zinc-900">{item.actionTitle}</span>
                    <ul className="list-disc list-inside text-[11px] text-zinc-500">
                      {item.violations.map((violation, vIndex) => (
                        <li key={vIndex}>{violation.message}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {activeViewMode === 'cards' && (
            <div className="space-y-3">
              {recommendations.map((recommendation, index) => {
                const isSelected = selectedRecIndex === index;
                return (
                  <div
                    key={`${recommendation.actionTitle}-${index}`}
                    onClick={() => setSelectedRecIndex(index)}
                    className={`p-4 rounded-2xl border transition cursor-pointer flex flex-col gap-2.5 ${
                      isSelected
                        ? 'border-teal-700 bg-teal-50/40 ring-2 ring-teal-700/15 shadow-xs'
                        : 'border-zinc-200 bg-zinc-50/70 hover:bg-zinc-100/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                          isSelected ? 'bg-teal-700 text-white' : 'bg-zinc-200 text-zinc-800'
                        }`}>
                          {index + 1}
                        </span>
                        <span className="text-xs font-bold text-zinc-950">
                          {recommendation.actionTitle}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isFallback ? (
                          <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            Quy tắc nội bộ
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                            Phương án tự động
                          </span>
                        )}
                        <span className="text-xs font-mono font-bold text-zinc-700 bg-white px-2 py-0.5 rounded border border-zinc-200 tabular-nums">
                          {recommendation.timeSaved || recommendation.costSaved || ''}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-zinc-600 leading-relaxed font-normal">{recommendation.reason}</p>

                    {recommendation.warnings && recommendation.warnings.length > 0 && (
                      <ul className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2 list-disc list-inside space-y-0.5">
                        {recommendation.warnings.map((warning, wIndex) => (
                          <li key={wIndex}>{warning.message}</li>
                        ))}
                      </ul>
                    )}

                    {recommendation.scheduleChanges && recommendation.scheduleChanges.length > 0 && (
                      <div className="mt-1 space-y-1.5 pt-2 border-t border-zinc-200/80">
                        <div className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                          Thay đổi lịch trình (Ngày {recommendation.targetDayIndex || 3}):
                        </div>
                        {recommendation.scheduleChanges.map((change, changeIndex) => (
                          <div key={changeIndex} className="p-2.5 rounded-xl bg-white border border-zinc-200 text-xs flex items-center justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[10px] font-semibold text-zinc-500 bg-zinc-100 px-1 rounded">
                                  {change.activityId}
                                </span>
                                <span className="font-semibold text-zinc-900 truncate block">
                                  {change.activityTitle || `Hoạt động #${changeIndex + 1}`}
                                </span>
                              </div>
                              <span className="text-[11px] text-zinc-500 truncate block mt-0.5">
                                {change.action}
                              </span>
                            </div>
                            <span className="font-mono text-xs font-bold text-teal-800 bg-teal-50 px-2 py-1 rounded border border-teal-200 shrink-0 tabular-nums">
                              {change.oldTime} → {change.newTime}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {activeViewMode === 'diff' && diff && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="p-3 bg-[#142423] border border-[#26403E] rounded-2xl flex items-center justify-between text-xs text-white gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-teal-300">Xem trước ngày {diff.targetDayIndex}:</span>
                  <span className="font-normal text-zinc-200">
                    {diff.changedCount} hoạt động thay đổi · {diff.resolvedAlertsCount} cảnh báo khắc phục · {diff.remainingAlertsCount} cảnh báo giữ nguyên
                  </span>
                </div>
                <span className="font-mono font-medium text-[11px] bg-teal-700 px-2 py-0.5 rounded border border-teal-600 text-white shrink-0">
                  {diff.timeSaved || diff.costSaved || 'An toàn'}
                </span>
              </div>

              <div className="border border-zinc-200 rounded-2xl overflow-hidden shadow-xs">
                <div className="bg-zinc-100 px-3.5 py-2 border-b border-zinc-200 flex items-center justify-between text-[11px] font-bold text-zinc-600 uppercase tracking-wider">
                  <span>So sánh lịch trình hoạt động</span>
                  <span>Trước → Sau tối ưu</span>
                </div>

                <div className="divide-y divide-zinc-100 bg-white">
                  {diff.activityDiffs.map((actDiff) => (
                    <div
                      key={actDiff.activityId}
                      className={`p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition ${
                        actDiff.isChanged
                          ? 'bg-teal-50/40 ring-1 ring-inset ring-teal-700/20'
                          : 'bg-white text-zinc-500 opacity-75'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-semibold text-zinc-500 bg-zinc-100 px-1.5 py-0.5 rounded">
                            {actDiff.activityId}
                          </span>
                          <span className="font-bold text-zinc-950 truncate">
                            {actDiff.title}
                          </span>
                          {actDiff.isChanged ? (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                              Điều chỉnh
                            </span>
                          ) : (
                            <span className="text-[10px] text-zinc-400 font-medium">
                              Giữ nguyên
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                          {actDiff.location} · {actDiff.action || actDiff.before.details}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 font-mono text-xs shrink-0 tabular-nums">
                        <span className={`px-2 py-0.5 rounded ${actDiff.isChanged ? 'line-through text-zinc-400 bg-zinc-100' : 'text-zinc-600'}`}>
                          {actDiff.before.timeStart}–{actDiff.before.timeEnd}
                        </span>
                        {actDiff.isChanged && (
                          <>
                            <span className="text-teal-700 font-bold">→</span>
                            <span className="px-2 py-0.5 rounded bg-teal-700 text-white font-bold shadow-xs">
                              {actDiff.after.timeStart}–{actDiff.after.timeEnd}
                            </span>
                            {actDiff.timeDeltaMinutes !== null && actDiff.timeDeltaMinutes !== 0 && (
                              <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                {actDiff.timeDeltaMinutes < 0 ? `Sớm ${Math.abs(actDiff.timeDeltaMinutes)}'` : `Trễ ${actDiff.timeDeltaMinutes}'`}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border border-zinc-200 rounded-2xl p-3.5 bg-zinc-50/70 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 flex items-center justify-between">
                  <span>Tác động tới các cảnh báo vận hành</span>
                  <span className="text-[10px] font-normal text-zinc-500">
                    Chỉ xóa cảnh báo được đề xuất xử lý thực tế
                  </span>
                </div>

                <div className="space-y-1.5">
                  {diff.alertDiffs.map((ad, idx) => (
                    <div
                      key={ad.alert.id || idx}
                      className={`p-2.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                        ad.isResolved
                          ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                          : 'bg-rose-50/70 border-rose-200 text-rose-950'
                      }`}
                    >
                      {ad.isResolved ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">
                            {ad.alert.title}
                          </span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            ad.isResolved
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}>
                            {ad.isResolved ? 'Sẽ được giải quyết' : 'Vẫn giữ nguyên'}
                          </span>
                        </div>
                        <p className="text-[11px] opacity-80 mt-0.5">
                          {ad.isResolved ? ad.resolveReason || 'Được giải quyết bởi phương án tối ưu này.' : ad.alert.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {!isLoading && !errorMsg && recommendations.length === 0 && (
            <p className="text-xs text-zinc-500">Chạy phân tích để nhận đề xuất từ hệ thống.</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <div className="p-3 rounded-2xl bg-[#142423] border border-[#26403E] text-center text-white">
            <div className="flex items-center justify-center gap-1 text-teal-300 text-xs font-medium mb-1">
              <TrendingDown className="w-3.5 h-3.5" />
              <span>Chi phí tiết kiệm</span>
            </div>
            <span className="text-base font-semibold text-white tabular-nums">{currentRec?.costSaved || '—'}</span>
          </div>

          <div className="p-3 rounded-2xl bg-teal-50/80 border border-teal-200 text-center">
            <div className="flex items-center justify-center gap-1 text-teal-800 text-xs font-semibold mb-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Thời gian tối ưu</span>
            </div>
            <span className="text-base font-bold text-zinc-950 tabular-nums">{currentRec?.timeSaved || '—'}</span>
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="p-4 sm:px-6 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-200 transition cursor-pointer"
          >
            Đóng
          </button>
          {canUndo && onUndo && (
            <button
              type="button"
              onClick={() => {
                onUndo();
                onClose();
              }}
              className="h-9 px-3.5 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-800 transition flex items-center gap-1.5 cursor-pointer border border-rose-200 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Hoàn tác thay đổi lịch</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleApply}
          disabled={isSimulating || recommendations.length === 0}
          className="h-9 px-5 rounded-xl text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white shadow-xs transition flex items-center gap-2 disabled:opacity-60 cursor-pointer whitespace-nowrap"
        >
          {isSimulating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang áp dụng thay đổi lịch...</span>
            </>
          ) : isApplied ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>Cập nhật phương án mới</span>
            </>
          ) : (
            <>
              <span>Xác nhận &amp; Áp dụng ngay</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>
    </>
  );
};
