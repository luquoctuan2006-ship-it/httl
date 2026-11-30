import React, { useEffect, useMemo, useRef, useState } from 'react';
import { authenticatedFetch, safeJsonResponse } from '../../../api';
import { createAiRiskAlerts, detectScheduleAndWeatherAlerts } from '../../../utils/schedule/alertDetector';
import {
  computeTripBudgetSummaryFields,
  resolveInitialTripCategoryAllocations,
  syncBudgetAlertsIntoTrip,
} from '../../../utils/trip/budgetAlerts';
import { countPassengerMembers } from '../../../utils/trip/tripJoinHelpers';
import { buildAIPlanWaypoints, lookupCoordinates, normalizeVietnameseText } from '../../../utils/route/vietnamGeo';
import { syncDaysWithStartDate } from '../../../utils/route/tripRouteSync';
import { parseRules } from '../../../utils/schedule/scheduleValidator';
import { buildFallbackTravelMatrix, type TravelMatrix } from '../../../utils/route/travelMatrix';
import { solveTtdpCandidateSelection, type TtdpCandidateSolveResult } from '../../../utils/route/ttdpSolver';
import { fetchTravelMatrixClient } from '../../dashboard/live-route-map/useRoadRouting';
import type { DaySchedule, TripData } from '../../../types/travel';
import type { PlaceCoordinates } from '../../common/PlaceAutocompleteInput';
import {
  BUDGET_PRESETS,
  buildEditableAiPlan,
  changeCandidateOptionDayInPlan,
  computeAiPreviewMinLossCut,
  computeEditablePlanRouteKm,
  evaluateAiPlanBudget,
  optimizeEditableDayWithTsp,
  suggestRouteCorridorStops,
  toggleCandidateOptionInPlan,
  validateEditablePlanDays,
  type CandidatePlaceItem,
  type EditableAiPlanState,
  type PlanningMethodId,
  type TransportModeId,
} from './aiPlannerHelpers';
import {
  buildMembers,
  buildTripDatesLabel,
  computeEstimatedRouteKm,
  getTodayISODate,
  normalizeAiSuggestions,
  parseGroupSize,
  type TripCreatorOwner,
} from './helpers';

interface UseAiTripPlannerOptions {
  owner?: TripCreatorOwner;
  isOpen: boolean;
  initialTab: 'traditional' | 'ai';
  onApplyPlan: (trip: TripData) => Promise<void>;
  onClose: () => void;
  setErrorMsg: React.Dispatch<React.SetStateAction<string | null>>;
  setSuccessMsg: React.Dispatch<React.SetStateAction<string | null>>;
  setIsSaving: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useAiTripPlanner({
  owner,
  isOpen,
  initialTab,
  onApplyPlan,
  onClose,
  setErrorMsg,
  setSuccessMsg,
  setIsSaving,
}: UseAiTripPlannerOptions) {
  const [aiOrigin, setAiOrigin] = useState('TP. Hồ Chí Minh');
  const [aiOriginCoordinates, setAiOriginCoordinates] = useState<PlaceCoordinates | undefined>(() => {
    const c = lookupCoordinates('TP. Hồ Chí Minh');
    return c ? { lat: c.lat, lng: c.lng } : undefined;
  });
  const [aiDestination, setAiDestination] = useState('');
  const [aiDestinationCoordinates, setAiDestinationCoordinates] = useState<PlaceCoordinates | undefined>(undefined);
  const [aiDays, setAiDays] = useState(3);
  const [aiStartDate, setAiStartDateState] = useState(getTodayISODate);

  const [aiBudget, setAiBudget] = useState(BUDGET_PRESETS[1].label);
  const [aiBudgetAmount, setAiBudgetAmount] = useState<number>(BUDGET_PRESETS[1].amountVnd);

  const [aiPlanningMethod, setAiPlanningMethod] = useState<PlanningMethodId>('balanced');
  const [aiTransportMode, setAiTransportMode] = useState<TransportModeId>('auto');
  const [selectedStopNames, setSelectedStopNames] = useState<string[]>([]);
  const [customStopInput, setCustomStopInput] = useState('');

  const [aiTravelStyle, setAiTravelStyle] = useState('Văn hóa, Di sản & Ẩm thực bản địa');
  const [aiGroupType, setAiGroupType] = useState('Đoàn gia đình & bạn bè (15 người)');
  const [aiPreferences, setAiPreferences] = useState(
    'Ưu tiên điểm tham quan mát mẻ buổi trưa, ẩm thực địa phương đặc sắc, hành trình di chuyển hợp lý',
  );

  const [aiIsLoading, setAiIsLoading] = useState(false);
  const [aiJobStatus, setAiJobStatus] = useState<string | null>(null);
  const [aiGeneratedPlan, setAiGeneratedPlan] = useState<any>(null);
  const [editablePlan, setEditablePlan] = useState<EditableAiPlanState | null>(null);
  const [previewMatrix, setPreviewMatrix] = useState<TravelMatrix | null>(null);
  const [ttdpSolveMeta, setTtdpSolveMeta] = useState<Pick<
    TtdpCandidateSolveResult,
    'utilityScore' | 'runtimeMs' | 'solverMethod' | 'totalHardViolations' | 'selectedCandidateIds' | 'modelAssumptions'
  > | null>(null);

  const aiPollTimerRef = useRef<number | null>(null);
  const aiPollRunIdRef = useRef(0);
  const needsMatrixScheduleSyncRef = useRef(false);
  const aiStartDateRef = useRef(aiStartDate);
  aiStartDateRef.current = aiStartDate;
  const aiDestinationRef = useRef(aiDestination);
  aiDestinationRef.current = aiDestination;
  const prevCorridorStopNamesRef = useRef<Set<string>>(new Set());
  const isApplyingRef = useRef(false);

  const clearAiPolling = () => {
    if (aiPollTimerRef.current !== null) {
      window.clearTimeout(aiPollTimerRef.current);
      aiPollTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      clearAiPolling();
      aiPollRunIdRef.current += 1;
      setAiIsLoading(false);
      setAiJobStatus(null);
    }
    return () => {
      clearAiPolling();
      aiPollRunIdRef.current += 1;
    };
  }, [initialTab, isOpen]);

  const corridorStops = useMemo(
    () =>
      aiDestination.trim()
        ? suggestRouteCorridorStops(aiOrigin, aiDestination, aiOriginCoordinates, aiDestinationCoordinates)
        : [],
    [aiOrigin, aiDestination, aiOriginCoordinates, aiDestinationCoordinates],
  );

  useEffect(() => {
    const nextNames = new Set(corridorStops.map((stop) => normalizeVietnameseText(stop.name)));
    const prevNames = prevCorridorStopNamesRef.current;
    if (prevNames.size > 0) {
      setSelectedStopNames((prev) =>
        prev.filter((stopName) => {
          const norm = normalizeVietnameseText(stopName);
          return !prevNames.has(norm) || nextNames.has(norm);
        }),
      );
    }
    prevCorridorStopNamesRef.current = nextNames;
  }, [corridorStops]);

  const handleSetAiDestination: React.Dispatch<React.SetStateAction<string>> = (nextVal) => {
    const prevDest = aiDestinationRef.current;
    const resolved = typeof nextVal === 'function' ? nextVal(prevDest) : nextVal;
    const prevNorm = normalizeVietnameseText(prevDest);
    const nextNorm = normalizeVietnameseText(resolved);
    const switchedToDifferentDest =
      Boolean(prevNorm) &&
      (!nextNorm ||
        (prevNorm.length >= 2 &&
          nextNorm.length >= 2 &&
          !nextNorm.includes(prevNorm) &&
          !prevNorm.includes(nextNorm)));

    aiDestinationRef.current = resolved;
    setAiDestination(resolved);
    if (switchedToDifferentDest) {
      setSelectedStopNames([]);
      setCustomStopInput('');
    }
  };

  const resetAiForm = () => {
    const defaultOrigin = 'TP. Hồ Chí Minh';
    const defaultOriginCoord = lookupCoordinates(defaultOrigin);
    const freshStartDate = getTodayISODate();

    setAiOrigin(defaultOrigin);
    setAiOriginCoordinates(
      defaultOriginCoord ? { lat: defaultOriginCoord.lat, lng: defaultOriginCoord.lng } : undefined,
    );
    aiDestinationRef.current = '';
    setAiDestination('');
    setAiDestinationCoordinates(undefined);
    setAiDays(3);
    aiStartDateRef.current = freshStartDate;
    setAiStartDateState(freshStartDate);
    setAiBudget(BUDGET_PRESETS[1].label);
    setAiBudgetAmount(BUDGET_PRESETS[1].amountVnd);
    setAiPlanningMethod('balanced');
    setAiTransportMode('auto');
    setSelectedStopNames([]);
    setCustomStopInput('');
    prevCorridorStopNamesRef.current = new Set();
    setAiTravelStyle('Văn hóa, Di sản & Ẩm thực bản địa');
    setAiGroupType('Đoàn gia đình & bạn bè (15 người)');
    setAiPreferences(
      'Ưu tiên điểm tham quan mát mẻ buổi trưa, ẩm thực địa phương đặc sắc, hành trình di chuyển hợp lý',
    );
    setAiGeneratedPlan(null);
    setEditablePlan(null);
    setPreviewMatrix(null);
    setTtdpSolveMeta(null);
    setAiJobStatus(null);
    needsMatrixScheduleSyncRef.current = false;
  };

  const memberCount = useMemo(() => parseGroupSize(aiGroupType), [aiGroupType]);

  const handleSelectBudgetPreset = (presetLabel: string) => {
    setAiBudget(presetLabel);
    const matched = BUDGET_PRESETS.find((p) => p.label === presetLabel);
    if (matched) {
      setAiBudgetAmount(matched.amountVnd);
    }
  };

  const handleToggleRouteStop = (stopName: string) => {
    const clean = stopName.trim();
    if (!clean) return;
    setSelectedStopNames((prev) => {
      const norm = normalizeVietnameseText(clean);
      const exists = prev.some((item) => normalizeVietnameseText(item) === norm);
      if (exists) {
        return prev.filter((item) => normalizeVietnameseText(item) !== norm);
      }
      if (prev.length >= 10) return prev;
      return [...prev, clean];
    });
  };

  const handleAddCustomStop = () => {
    const clean = customStopInput.trim();
    if (!clean) return;
    const norm = normalizeVietnameseText(clean);
    if (!selectedStopNames.some((s) => normalizeVietnameseText(s) === norm) && selectedStopNames.length < 10) {
      setSelectedStopNames((prev) => [...prev, clean]);
    }
    setCustomStopInput('');
  };

  const activeRules = useMemo(
    () =>
      parseRules({
        optimizationPriorities: {
          costSaving: aiPlanningMethod === 'cost_saving' || aiPlanningMethod === 'balanced',
          transitTimeMinimization: aiPlanningMethod === 'shortest_route' || aiPlanningMethod === 'balanced',
          avoidHotNoonSun: true,
          elderlyPacing: aiPlanningMethod === 'relaxed_pacing',
        },
      }),
    [aiPlanningMethod],
  );

  const setAiStartDate: React.Dispatch<React.SetStateAction<string>> = (nextVal) => {
    const resolved = typeof nextVal === 'function' ? nextVal(aiStartDateRef.current) : nextVal;
    aiStartDateRef.current = resolved;
    setAiStartDateState(resolved);
    setEditablePlan((prevPlan) =>
      prevPlan
        ? {
            ...prevPlan,
            days: syncDaysWithStartDate(prevPlan.days, resolved),
          }
        : prevPlan,
    );
  };

  const previewCoordsMeta = useMemo(() => {
    if (!editablePlan) return { signature: '', points: [] as { lat: number; lng: number }[] };
    const uniqueMap = new Map<string, { lat: number; lng: number }>();
    const addPt = (pt?: { lat: number; lng: number } | null) => {
      if (!pt || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) return;
      if (Math.abs(pt.lat) <= 0.0001 && Math.abs(pt.lng) <= 0.0001) return;
      uniqueMap.set(`${pt.lat.toFixed(5)},${pt.lng.toFixed(5)}`, pt);
    };
    addPt(aiOriginCoordinates ?? lookupCoordinates(editablePlan.origin));
    addPt(aiDestinationCoordinates ?? lookupCoordinates(editablePlan.destination));
    for (const c of editablePlan.candidatePlaces) addPt(c.coordinates);
    for (const d of editablePlan.days) {
      for (const a of d.activities) addPt(a.coordinates);
    }
    const points = [...uniqueMap.values()];
    const signature = points.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join('|');
    return { signature, points };
  }, [editablePlan, aiOriginCoordinates, aiDestinationCoordinates]);

  const previewMatrixFetchParamsRef = useRef({
    points: previewCoordsMeta.points,
    activeRules,
    aiOriginCoordinates,
    aiDestinationCoordinates,
  });
  previewMatrixFetchParamsRef.current = {
    points: previewCoordsMeta.points,
    activeRules,
    aiOriginCoordinates,
    aiDestinationCoordinates,
  };

  const activeRulesKey = `${activeRules.priorities.avoidHotNoonSun ? 1 : 0}:${activeRules.priorities.elderlyPacing ? 1 : 0}:${activeRules.bufferMinutes}:${activeRules.dayStartMinutes}:${activeRules.dayEndMinutes}`;

  useEffect(() => {
    const { signature } = previewCoordsMeta;
    const { points, activeRules: currentRules, aiOriginCoordinates: origCoords, aiDestinationCoordinates: destCoords } =
      previewMatrixFetchParamsRef.current;
    if (!signature || points.length < 2) {
      setPreviewMatrix(null);
      return;
    }
    let cancelled = false;
    void fetchTravelMatrixClient(points, currentRules).then((matrix) => {
      if (cancelled) return;
      setPreviewMatrix(matrix);
      setEditablePlan((prev) => {
        if (!prev) return prev;
        let syncedDays = prev.days;
        const shouldSyncSchedule = needsMatrixScheduleSyncRef.current;
        needsMatrixScheduleSyncRef.current = false;
        if (shouldSyncSchedule && matrix.source === 'osrm-table') {
          const postMatrixValidation = validateEditablePlanDays(prev.days, currentRules, matrix);
          if (aiPlanningMethod === 'shortest_route' || postMatrixValidation.totalErrors > 0) {
            syncedDays = prev.days.map((day) => {
              const dayReport = postMatrixValidation.byDay[day.dayIndex];
              if (aiPlanningMethod !== 'shortest_route' && (!dayReport || dayReport.errorCount === 0)) {
                return day;
              }
              if (aiPlanningMethod === 'shortest_route') {
                return optimizeEditableDayWithTsp(day, {
                  algorithm: 'exact_dp',
                  rules: currentRules,
                  matrix,
                }).day;
              }
              const origRes = optimizeEditableDayWithTsp(day, {
                algorithm: 'original',
                rules: currentRules,
                matrix,
              });
              if (origRes.validation.errorCount === 0) return origRes.day;
              const dpRes = optimizeEditableDayWithTsp(day, {
                algorithm: 'exact_dp',
                rules: currentRules,
                matrix,
              });
              return dpRes.validation.errorCount < origRes.validation.errorCount ? dpRes.day : origRes.day;
            });
          }
        }
        const nextKm = computeEditablePlanRouteKm({
          origin: prev.origin,
          destination: prev.destination,
          days: syncedDays,
          originCoordinates: origCoords,
          destinationCoordinates: destCoords,
          matrix,
          rules: currentRules,
          fallbackKm: prev.totalKm,
        });
        return syncedDays !== prev.days || nextKm !== prev.totalKm
          ? { ...prev, days: syncedDays, totalKm: nextKm }
          : prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [previewCoordsMeta.signature, activeRulesKey]);

  const initializeEditablePlan = (rawPlan: any) => {
    const built = buildEditableAiPlan(
      rawPlan || {},
      aiStartDate,
      aiOrigin,
      aiDestination,
      memberCount,
      aiTransportMode,
    );
    setTtdpSolveMeta(null);

    const immediatePoints: Array<{ lat: number; lng: number }> = [];
    for (const d of built.days) {
      for (const a of d.activities) {
        if (a.coordinates && Number.isFinite(a.coordinates.lat) && Number.isFinite(a.coordinates.lng)) {
          immediatePoints.push(a.coordinates);
        }
      }
    }
    const immediateMatrix =
      immediatePoints.length >= 2 ? buildFallbackTravelMatrix(immediatePoints, activeRules) : null;

    // Đảm bảo lịch trình AI sau khi sinh luôn đi qua bộ Solver & Validator thống nhất nếu chọn TSP hoặc nếu ngày có xung đột cứng
    const initialValidation = validateEditablePlanDays(built.days, activeRules, immediateMatrix);
    const nextDays =
      aiPlanningMethod === 'shortest_route' || initialValidation.totalErrors > 0
        ? built.days.map((day) => {
            const dayReport = initialValidation.byDay[day.dayIndex];
            if (aiPlanningMethod !== 'shortest_route' && (!dayReport || dayReport.errorCount === 0)) {
              return day;
            }
            if (aiPlanningMethod === 'shortest_route') {
              return optimizeEditableDayWithTsp(day, {
                algorithm: 'exact_dp',
                rules: activeRules,
                matrix: immediateMatrix,
              }).day;
            }
            const origRes = optimizeEditableDayWithTsp(day, {
              algorithm: 'original',
              rules: activeRules,
              matrix: immediateMatrix,
            });
            if (origRes.validation.errorCount === 0) return origRes.day;
            const dpRes = optimizeEditableDayWithTsp(day, {
              algorithm: 'exact_dp',
              rules: activeRules,
              matrix: immediateMatrix,
            });
            return dpRes.validation.errorCount < origRes.validation.errorCount ? dpRes.day : origRes.day;
          })
        : built.days;

    needsMatrixScheduleSyncRef.current = true;

    const syncedKm = computeEditablePlanRouteKm({
      origin: built.origin,
      destination: built.destination,
      days: nextDays,
      originCoordinates: aiOriginCoordinates,
      destinationCoordinates: aiDestinationCoordinates,
      matrix: immediateMatrix,
      rules: activeRules,
      fallbackKm: built.totalKm,
    });

    setEditablePlan({ ...built, days: nextDays, totalKm: syncedKm });
    setAiGeneratedPlan(rawPlan);
  };

  const pollAiJob = async (jobId: string, runId: number, startedAt: number) => {
    if (aiPollRunIdRef.current !== runId) return;
    if (Date.now() - startedAt > 130_000) {
      setErrorMsg('Quá thời gian chờ tạo lịch trình (130 giây). Vui lòng thử lại.');
      setAiIsLoading(false);
      return;
    }

    try {
      const response = await authenticatedFetch(`/api/gemini/jobs/${jobId}`);
      if (aiPollRunIdRef.current !== runId) return;
      const job = await safeJsonResponse(response);
      if (aiPollRunIdRef.current !== runId) return;
      if (!response.ok || !job.success) {
        throw new Error(job.error || 'Không thể kiểm tra tiến độ lập lịch');
      }
      setAiJobStatus(job.job.progress);
      if (job.job.status === 'completed') {
        initializeEditablePlan(job.job.result);
        setAiIsLoading(false);
        return;
      }
      if (job.job.status === 'failed') {
        throw new Error(job.job.error || 'Không thể hoàn tất lịch trình');
      }
      clearAiPolling();
      aiPollTimerRef.current = window.setTimeout(() => {
        void pollAiJob(jobId, runId, startedAt);
      }, 1500);
    } catch (error) {
      if (aiPollRunIdRef.current !== runId) return;
      setErrorMsg(error instanceof Error ? error.message : 'Không thể tạo lịch trình');
      setAiIsLoading(false);
    }
  };

  const handleGenerateAI = async () => {
    const shouldForceRefresh = Boolean(aiGeneratedPlan || editablePlan);
    setErrorMsg(null);
    setSuccessMsg(null);
    setAiGeneratedPlan(null);
    setEditablePlan(null);
    setPreviewMatrix(null);
    setTtdpSolveMeta(null);
    needsMatrixScheduleSyncRef.current = false;

    const cleanOrigin = aiOrigin.trim() || 'TP. Hồ Chí Minh';
    const cleanDest = aiDestination.trim();
    if (!cleanDest) {
      setErrorMsg('Vui lòng nhập Điểm đến du lịch (VD: Đà Lạt, Nha Trang, Sa Pa, Phú Quốc).');
      return;
    }

    clearAiPolling();
    const runId = ++aiPollRunIdRef.current;
    const startedAt = Date.now();
    setAiIsLoading(true);
    setAiJobStatus('Đang phân tích tuyến đường, địa điểm & ngân sách...');

    try {
      const response = await authenticatedFetch('/api/gemini/generate-itinerary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin: cleanOrigin,
          startLocation: cleanOrigin,
          destination: cleanDest,
          days: aiDays,
          budget: aiBudget,
          budgetAmountVnd: aiBudgetAmount,
          planningMethod: aiPlanningMethod,
          transportMode: aiTransportMode,
          selectedStops: selectedStopNames,
          travelStyle: aiTravelStyle,
          groupType: aiGroupType,
          preferences: aiPreferences,
          forceRefresh: shouldForceRefresh,
        }),
      });
      if (aiPollRunIdRef.current !== runId) return;
      const result = await safeJsonResponse(response);
      if (aiPollRunIdRef.current !== runId) return;
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Không thể tạo lịch trình');
      }
      if (result.cached && result.data) {
        initializeEditablePlan(result.data);
        setAiIsLoading(false);
        return;
      }
      if (!result.jobId) {
        throw new Error(result.error || 'Máy chủ không trả về mã tiến trình');
      }
      await pollAiJob(result.jobId, runId, startedAt);
    } catch (error) {
      if (aiPollRunIdRef.current !== runId) return;
      setErrorMsg(error instanceof Error ? error.message : 'Không thể tạo lịch trình');
      setAiIsLoading(false);
    }
  };

  const budgetEvaluation = useMemo(() => {
    if (!editablePlan) return null;
    return evaluateAiPlanBudget({
      targetBudgetVnd: aiBudgetAmount,
      days: editablePlan.days,
      aiBreakdown: editablePlan.aiBreakdown,
      rawTotalActivitiesCost: editablePlan.rawTotalActivitiesCost,
      rawBreakdownSum: editablePlan.rawBreakdownSum,
      memberCount,
      daysCount: editablePlan.days.length || aiDays,
    });
  }, [editablePlan, aiBudgetAmount, memberCount, aiDays]);

  const planValidation = useMemo(() => {
    if (!editablePlan) return null;
    return validateEditablePlanDays(editablePlan.days, activeRules, previewMatrix);
  }, [editablePlan, activeRules, previewMatrix]);

  const minLossBudgetCut = useMemo(() => {
    if (!editablePlan || !budgetEvaluation || budgetEvaluation.status !== 'exceeded') return null;
    return computeAiPreviewMinLossCut({
      targetBudgetVnd: aiBudgetAmount,
      unitemizedBaseCostVnd: budgetEvaluation.unitemizedBaseCostVnd,
      days: editablePlan.days,
      origin: editablePlan.origin,
      destination: editablePlan.destination,
      vehicle: editablePlan.vehicle,
    });
  }, [editablePlan, budgetEvaluation, aiBudgetAmount]);

  const repairModifiedDaysIfNeeded = (days: EditableAiPlanState['days']) => {
    const validation = validateEditablePlanDays(days, activeRules, previewMatrix);
    if (aiPlanningMethod !== 'shortest_route' && validation.totalErrors === 0) {
      return days;
    }
    return days.map((day) => {
      const dayReport = validation.byDay[day.dayIndex];
      if (aiPlanningMethod !== 'shortest_route' && (!dayReport || dayReport.errorCount === 0)) {
        return day;
      }
      if (aiPlanningMethod === 'shortest_route') {
        return optimizeEditableDayWithTsp(day, {
          algorithm: 'exact_dp',
          rules: activeRules,
          matrix: previewMatrix,
        }).day;
      }
      const origRes = optimizeEditableDayWithTsp(day, {
        algorithm: 'original',
        rules: activeRules,
        matrix: previewMatrix,
      });
      if (origRes.validation.errorCount === 0) return origRes.day;
      const dpRes = optimizeEditableDayWithTsp(day, {
        algorithm: 'exact_dp',
        rules: activeRules,
        matrix: previewMatrix,
      });
      return dpRes.validation.errorCount < origRes.validation.errorCount ? dpRes.day : origRes.day;
    });
  };

  const handleToggleActivitySelected = (dayIndex: number, activityId: string) => {
    needsMatrixScheduleSyncRef.current = false;
    setErrorMsg(null);
    if (
      editablePlan?.days
        .find((day) => day.dayIndex === dayIndex)
        ?.activities.find((activity) => activity.id === activityId)?.routeLeg
    ) {
      return;
    }
    setEditablePlan((prev) => {
      if (!prev) return prev;
      let becameSelected = false;
      const rawNextDays = prev.days.map((day) =>
        day.dayIndex === dayIndex
          ? {
              ...day,
              activities: day.activities.map((act) => {
                if (act.id !== activityId) return act;
                const nextSelected = !act.selected;
                if (nextSelected) becameSelected = true;
                return { ...act, selected: nextSelected };
              }),
            }
          : day,
      );
      const nextDays = becameSelected ? repairModifiedDaysIfNeeded(rawNextDays) : rawNextDays;
      return {
        ...prev,
        days: nextDays,
        totalKm: computeEditablePlanRouteKm({
          origin: prev.origin,
          destination: prev.destination,
          days: nextDays,
          originCoordinates: aiOriginCoordinates,
          destinationCoordinates: aiDestinationCoordinates,
          matrix: previewMatrix,
          rules: activeRules,
          fallbackKm: prev.totalKm,
        }),
      };
    });
  };

  const handleToggleCandidateOption = (candidate: CandidatePlaceItem, targetDayIndex: number) => {
    needsMatrixScheduleSyncRef.current = false;
    setErrorMsg(null);
    if (!editablePlan) return;
    const result = toggleCandidateOptionInPlan(editablePlan, candidate, targetDayIndex);
    const repairedDays =
      result.action === 'selected' ? repairModifiedDaysIfNeeded(result.plan.days) : result.plan.days;
    const nextTotalKm = computeEditablePlanRouteKm({
      origin: result.plan.origin,
      destination: result.plan.destination,
      days: repairedDays,
      originCoordinates: aiOriginCoordinates,
      destinationCoordinates: aiDestinationCoordinates,
      matrix: previewMatrix,
      rules: activeRules,
      fallbackKm: result.plan.totalKm,
    });
    setEditablePlan({ ...result.plan, days: repairedDays, totalKm: nextTotalKm });
    setSuccessMsg(
      result.action === 'selected'
        ? `Đã chọn "${candidate.name}" vào Ngày ${targetDayIndex}.`
        : `Đã bỏ chọn "${candidate.name}".`,
    );
  };

  const handleChangeCandidateDay = (candidate: CandidatePlaceItem, targetDayIndex: number) => {
    needsMatrixScheduleSyncRef.current = false;
    setErrorMsg(null);
    setEditablePlan((prev) => {
      if (!prev) return prev;
      const nextPlan = changeCandidateOptionDayInPlan(prev, candidate, targetDayIndex);
      const repairedDays = repairModifiedDaysIfNeeded(nextPlan.days);
      return {
        ...nextPlan,
        days: repairedDays,
        totalKm: computeEditablePlanRouteKm({
          origin: nextPlan.origin,
          destination: nextPlan.destination,
          days: repairedDays,
          originCoordinates: aiOriginCoordinates,
          destinationCoordinates: aiDestinationCoordinates,
          matrix: previewMatrix,
          rules: activeRules,
          fallbackKm: nextPlan.totalKm,
        }),
      };
    });
  };

  const handleOptimizePreviewWithTsp = () => {
    if (!editablePlan) return;
    needsMatrixScheduleSyncRef.current = false;
    let totalSaved = 0;
    let anyChanged = false;
    let totalViolations = 0;
    const nextDays = editablePlan.days.map((day) => {
      const res = optimizeEditableDayWithTsp(day, {
        algorithm: 'exact_dp',
        rules: activeRules,
        matrix: previewMatrix,
      });
      totalSaved += res.savedKm;
      totalViolations += res.validation.errorCount;
      if (res.changedOrder) anyChanged = true;
      return res.day;
    });

    const nextTotalKm = computeEditablePlanRouteKm({
      origin: editablePlan.origin,
      destination: editablePlan.destination,
      days: nextDays,
      originCoordinates: aiOriginCoordinates,
      destinationCoordinates: aiDestinationCoordinates,
      matrix: previewMatrix,
      rules: activeRules,
      fallbackKm: editablePlan.totalKm,
    });

    setEditablePlan((prev) =>
      prev
        ? {
            ...prev,
            days: nextDays,
            totalKm: nextTotalKm,
          }
        : prev,
    );

    if (anyChanged && totalSaved > 0.1) {
      setSuccessMsg(
        `Đã sắp xếp lại lịch trình, rút ngắn khoảng ${totalSaved.toFixed(1)} km. Còn ${totalViolations} vấn đề về giờ giấc hoặc di chuyển.`,
      );
    } else {
      setSuccessMsg(
        `Thứ tự các điểm dừng không thể cải thiện thêm. Còn ${totalViolations} vấn đề về giờ giấc hoặc di chuyển.`,
      );
    }
  };

  const handleRunTtdpCandidateSolver = () => {
    if (!editablePlan) return;
    needsMatrixScheduleSyncRef.current = false;
    setErrorMsg(null);
    const solved = solveTtdpCandidateSelection({
      candidates: editablePlan.candidatePlaces,
      days: editablePlan.days,
      budgetTargetVnd: aiBudgetAmount,
      unitemizedBaseCostVnd: budgetEvaluation?.unitemizedBaseCostVnd ?? 0,
      planningMethod: aiPlanningMethod,
      selectedStopNames,
      rules: activeRules,
      matrix: previewMatrix,
    });

    const fullRouteKm = computeEditablePlanRouteKm({
      origin: editablePlan.origin,
      destination: editablePlan.destination,
      days: solved.days,
      originCoordinates: aiOriginCoordinates,
      destinationCoordinates: aiDestinationCoordinates,
      matrix: previewMatrix,
      rules: activeRules,
      fallbackKm: editablePlan.totalKm,
    });

    setEditablePlan((prev) =>
      prev
        ? {
            ...prev,
            days: solved.days,
            totalKm: fullRouteKm,
          }
        : prev,
    );
    setTtdpSolveMeta({
      utilityScore: solved.utilityScore,
      runtimeMs: solved.runtimeMs,
      solverMethod: solved.solverMethod,
      totalHardViolations: solved.totalHardViolations,
      selectedCandidateIds: solved.selectedCandidateIds,
      modelAssumptions: solved.modelAssumptions,
    });

    setSuccessMsg(
      `Đã chọn ${solved.selectedCandidateIds.length} địa điểm phù hợp trong ${solved.runtimeMs} ms. Chi phí dự kiến: ${solved.estimatedTotalVnd.toLocaleString('vi-VN')} ₫. ${
        solved.totalHardViolations === 0
          ? 'Lịch trình không còn vấn đề về giờ giấc hoặc di chuyển.'
          : `Lịch trình vẫn còn ${solved.totalHardViolations} vấn đề về giờ giấc hoặc di chuyển; hãy xem cảnh báo theo từng ngày.`
      }`,
    );
  };

  const handleApplyMinLossBudgetCut = () => {
    if (!editablePlan || !minLossBudgetCut || minLossBudgetCut.optimalPlan.selectedItems.length === 0) return;
    needsMatrixScheduleSyncRef.current = false;
    const dropSet = new Set(minLossBudgetCut.optimalPlan.selectedItems.map((item) => item.activityId));
    setEditablePlan((prev) => {
      if (!prev) return prev;
      const nextDays = prev.days.map((day) => ({
        ...day,
        activities: day.activities.map((act) =>
          dropSet.has(act.id) ? { ...act, selected: false } : act,
        ),
      }));
      return {
        ...prev,
        days: nextDays,
        totalKm: computeEditablePlanRouteKm({
          origin: prev.origin,
          destination: prev.destination,
          days: nextDays,
          originCoordinates: aiOriginCoordinates,
          destinationCoordinates: aiDestinationCoordinates,
          matrix: previewMatrix,
          rules: activeRules,
          fallbackKm: prev.totalKm,
        }),
      };
    });
    setSuccessMsg(
      `Đã cắt giảm tối ưu ${minLossBudgetCut.optimalPlan.selectedItems.length} mục (-${minLossBudgetCut.optimalPlan.totalSavedVnd.toLocaleString('vi-VN')} ₫ · giữ ${minLossBudgetCut.optimalPlan.preservedUtilityPercent}% trải nghiệm).`,
    );
  };

  const handleRaiseBudgetToRecommended = () => {
    if (!budgetEvaluation) return;
    setAiBudgetAmount(budgetEvaluation.recommendedBudgetVnd);
    setSuccessMsg(
      `Đã cập nhật hạn mức ngân sách lên ${budgetEvaluation.recommendedBudgetVnd.toLocaleString('vi-VN')} ₫.`,
    );
  };

  const handleApplyAIPlan = async () => {
    if (isApplyingRef.current || !aiGeneratedPlan || !editablePlan) return;

    const selectedActivitiesCount = editablePlan.days.reduce(
      (sum, day) => sum + day.activities.filter((a) => a.selected).length,
      0,
    );
    if (selectedActivitiesCount === 0) {
      setErrorMsg('Vui lòng chọn ít nhất 1 địa điểm / hoạt động để tạo chuyến đi.');
      return;
    }

    isApplyingRef.current = true;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const stamp = Date.now();
      const rawFormattedDays: DaySchedule[] = editablePlan.days.map((day) => {
        const selectedActs = day.activities
          .filter((a) => a.selected)
            .map(({ selected: _selected, openHours: _openHours, sourceCandidateId: _src, routeLeg: _routeLeg, ...act }) => act)
          .sort((a, b) => a.timeStart.localeCompare(b.timeStart));
        return {
          dayIndex: day.dayIndex,
          dateLabel: day.dateLabel,
          dayName: day.dayName,
          dateNum: day.dateNum,
          fullDate: day.fullDate,
          confirmedCount: selectedActs.length,
          pendingCount: 0,
          dispatcherNote: day.dispatcherNote,
          activities: selectedActs,
        };
      });

      const formattedDays = syncDaysWithStartDate(rawFormattedDays, aiStartDate);
      const formattedActivities = formattedDays.flatMap((day) => day.activities);
      const selectedActivitiesWithMeta = editablePlan.days.flatMap((day) =>
        day.activities
          .filter((a) => a.selected)
          .sort((a, b) => a.timeStart.localeCompare(b.timeStart)),
      );
      const resolvedDaysCount = formattedDays.length || aiDays;
      const startName = editablePlan.origin;
      const endName = editablePlan.destination;

      const aiWaypoints = buildAIPlanWaypoints(startName, endName, selectedActivitiesWithMeta, {
        origin: aiOriginCoordinates || lookupCoordinates(startName),
        destination: aiDestinationCoordinates || lookupCoordinates(endName),
      });

      const totalKm = computeEditablePlanRouteKm({
        origin: startName,
        destination: endName,
        days: editablePlan.days,
        originCoordinates: aiOriginCoordinates,
        destinationCoordinates: aiDestinationCoordinates,
        matrix: previewMatrix,
        rules: activeRules,
        fallbackKm: computeEstimatedRouteKm(aiWaypoints, resolvedDaysCount * 80),
      });

      const estimatedNeed = budgetEvaluation?.estimatedTotalVnd || 0;
      const budgetTotal =
        aiBudgetAmount > 0
          ? Math.round(aiBudgetAmount)
          : Math.max(Math.round(estimatedNeed * 1.15), 10_000_000);

      const customCategoryAllocations =
        budgetEvaluation && estimatedNeed > 0
          ? budgetEvaluation.categoryBreakdown
          : undefined;

      const { aiSuggestions, aiSavingsEstimate, aiConfidence } = normalizeAiSuggestions(
        aiGeneratedPlan.aiOperationalSuggestions,
        aiGeneratedPlan.aiSavingsEstimate,
        aiGeneratedPlan.aiConfidence,
      );

      const members = buildMembers(memberCount, owner, `trip-ai-${stamp}`);
      const membersOnline = members.filter((m) => m.status === 'online').length;

      const newTrip: TripData = {
        id: `trip-ai-${stamp}`,
        code: editablePlan.tripCode,
        title: editablePlan.title,
        status: 'Chuẩn bị',
        dates: buildTripDatesLabel(aiStartDate, resolvedDaysCount),
        origin: startName.slice(0, 3).toUpperCase(),
        originFull: startName,
        destination: endName.slice(0, 3).toUpperCase(),
        destinationFull: endName,
        destinationsCount: aiWaypoints.length || resolvedDaysCount,
        totalKm,
        vehicle: editablePlan.vehicle,
        currentDay: 1,
        totalDays: resolvedDaysCount,
        totalActivities: formattedActivities.length,
        confirmedActivities: formattedActivities.length,
        pendingActivities: 0,
        budgetTotal,
        budgetUsed: 0,
        budgetRemaining: budgetTotal,
        budgetUsedPercent: 0,
        ...(customCategoryAllocations ? { customCategoryAllocations } : {}),
        membersOnline,
        membersTotal: members.length,
        membersStatus: `0/${members.length} đã điểm danh`,
        weather: {
          temp: 0,
          description: '',
          rainProb: '',
          rainProbTime: '',
        },
        telematics: {
          from: startName,
          to: endName,
          vehicleType: editablePlan.vehicle,
          driver: 'Chưa phân công',
          driverPhone: '',
          passengerCount: countPassengerMembers(members),
        },
        waypoints: aiWaypoints,
        alerts: [],
        aiSuggestions,
        aiSavingsEstimate,
        aiConfidence,
        members,
        days: formattedDays,
      };

      const initialAllocations = resolveInitialTripCategoryAllocations(newTrip);
      if (initialAllocations) newTrip.customCategoryAllocations = initialAllocations;

      Object.assign(newTrip, computeTripBudgetSummaryFields(newTrip));

      newTrip.alerts = createAiRiskAlerts(newTrip.id, aiGeneratedPlan.potentialRisks);
      newTrip.alerts = detectScheduleAndWeatherAlerts(newTrip);
      const { trip: budgetSyncedTrip } = syncBudgetAlertsIntoTrip(newTrip);

      await onApplyPlan(budgetSyncedTrip);
      resetAiForm();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu chuyến đi.');
    } finally {
      isApplyingRef.current = false;
      setIsSaving(false);
    }
  };

  return {
    aiOrigin,
    setAiOrigin,
    aiOriginCoordinates,
    setAiOriginCoordinates,
    aiDestination,
    setAiDestination: handleSetAiDestination,
    aiDestinationCoordinates,
    setAiDestinationCoordinates,
    aiDays,
    setAiDays,
    aiStartDate,
    setAiStartDate,
    aiBudget,
    onSelectBudgetPreset: handleSelectBudgetPreset,
    aiBudgetAmount,
    setAiBudgetAmount,
    aiPlanningMethod,
    setAiPlanningMethod,
    aiTransportMode,
    setAiTransportMode,
    corridorStops,
    selectedStopNames,
    customStopInput,
    setCustomStopInput,
    onToggleRouteStop: handleToggleRouteStop,
    onAddCustomStop: handleAddCustomStop,
    aiTravelStyle,
    setAiTravelStyle,
    aiGroupType,
    setAiGroupType,
    memberCount,
    aiPreferences,
    setAiPreferences,
    aiIsLoading,
    aiJobStatus,
    aiGeneratedPlan,
    editablePlan,
    budgetEvaluation,
    minLossBudgetCut,
    planValidation,
    matrixSource: previewMatrix?.source ?? 'road-estimate',
    ttdpSolveMeta,
    onToggleActivitySelected: handleToggleActivitySelected,
    onToggleCandidateOption: handleToggleCandidateOption,
    onChangeCandidateDay: handleChangeCandidateDay,
    onOptimizePreviewWithTsp: handleOptimizePreviewWithTsp,
    onRunTtdpCandidateSolver: handleRunTtdpCandidateSolver,
    onApplyMinLossBudgetCut: handleApplyMinLossBudgetCut,
    onRaiseBudgetToRecommended: handleRaiseBudgetToRecommended,
    onGenerateAI: handleGenerateAI,
    onApplyAIPlan: handleApplyAIPlan,
  };
}
