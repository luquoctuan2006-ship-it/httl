import { useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { authenticatedFetch, safeJsonResponse } from '../api';
import { normalizeTripData } from '../utils/trip/normalizeTripData';
import type { Activity, DaySchedule, TripData, TripMember, Waypoint } from '../types/travel';
import { applyScheduleChangesStrict, filterAlertsByRecommendation } from '../utils/schedule/applyOptimization';
import { clearTripPendingOfflineSync } from '../utils/client/offlineStorage';
import { cloneTripForTemplate, findMatchingActivityForWaypoint, recomputeTripActivityStats } from '../utils/trip/tripHelpers';
import { getTripComparableJson } from '../utils/trip/tripRepository';
import { countPassengerMembers, isUserTripOwnerOrAdmin } from '../utils/trip/tripJoinHelpers';
import { buildCalendarDayMeta, syncDaysWithStartDate, syncTripRouteMetadata } from '../utils/route/tripRouteSync';
import {
  AuthSessionError,
  formatTripDatesRange,
  parseTripDatesRange,
  PayloadTooLargeError,
  type SingleFlightQueue,
} from '../utils/trip/tripSyncHelpers';
import { computeTripBudgetSummaryFields, syncBudgetAlertsIntoTrip } from '../utils/trip/budgetAlerts';
import { detectScheduleAndWeatherAlerts } from '../utils/schedule/alertDetector';
import {
  emitJoinSignal,
  markAwaitingParticipantSync,
  resolveServerSnapshotForLocalTrip,
} from '../services/memberRealtimeSync';
import { fetchDestinationCoverPhoto } from '../services/destinationPhotoClient';

const HAS_EXPLICIT_DATE_REGEX =
  /(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\s*[–—-]\s*\d{1,2}\s*THG\s*\d{1,2})/i;

function resolveTripStartDateIso(tripData: TripData): string | null {
  if (!HAS_EXPLICIT_DATE_REGEX.test(String(tripData.dates || ''))) {
    return null;
  }
  return parseTripDatesRange(tripData.dates, tripData.totalDays || tripData.days.length || 1).startDate;
}

function computeUpdatedDatesRange(startDateIso: string, daysCount: number): string {
  const match = startDateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + Math.max(0, daysCount - 1)),
  );
  const endIso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate(),
  ).padStart(2, '0')}`;
  return formatTripDatesRange(startDateIso, endIso);
}

interface UseTripActionsOptions {
  trip: TripData | null;
  trips: TripData[];
  authUserId: string | null;
  authUserRole?: 'user' | 'admin';
  currentDayIndex: number;
  setTrip: Dispatch<SetStateAction<TripData | null>>;
  setTrips: Dispatch<SetStateAction<TripData[]>>;
  setCurrentDayIndex: Dispatch<SetStateAction<number>>;
  setCurrentTab: (tab: string) => void;
  setSelectedActivity: (activity: Activity | null) => void;
  tripToEdit: TripData | null;
  setTripToEdit: (trip: TripData | null) => void;
  setIsEditTripModalOpen: (open: boolean) => void;
  setIsAIPlannerOpen: (open: boolean) => void;
  setPlannerInitialTab: (tab: 'traditional' | 'ai') => void;
  setScheduleOptimizeModal: Dispatch<SetStateAction<{ open: boolean; tab: 'arrange' | 'ai' }>>;
  saveTripToFirestore: (updatedTrip: TripData, successMessage?: string) => Promise<void | boolean>;
  executeTripPut: (
    candidateTrip: TripData,
    options?: {
      forceServerVersion?: number;
      alignWithSessionVersion?: boolean;
      onPreparedTrip?: (prepared: TripData) => void;
    },
  ) => Promise<
    | { status: 'ok'; savedTrip: TripData; version?: number }
    | { status: 'conflict'; localTrip: TripData; serverTrip: TripData | null }
  >;
  fetchServerTripSnapshot: (tripId: string) => Promise<TripData | null>;
  ensureFullTrip: (tripOrId: TripData | string) => Promise<TripData | null>;
  applyAuthoritativeTripUpdate: (
    serverTrip: TripData,
    options?: { select?: boolean; prependIfNew?: boolean },
  ) => TripData;
  removeTripFromLocalState: (tripId: string) => Promise<TripData | null>;
  performSignOutAndClearCache: (uidOverride?: string | null) => Promise<void>;
  setConflictState: Dispatch<SetStateAction<{ localTrip: TripData; serverTrip: TripData } | null>>;
  saveQueueRef: MutableRefObject<SingleFlightQueue>;
  lastSavedContentByTripIdRef: MutableRefObject<Record<string, string>>;
  latestServerVersionByTripIdRef: MutableRefObject<Record<string, number>>;
  publishMemberChange?: (updatedTrip: TripData) => Promise<void>;
  showToast: (
    text: string,
    type?: 'success' | 'error' | 'info',
    actionLabel?: string,
    onAction?: () => void,
  ) => void;
}

export function useTripActions({
  trip,
  trips,
  authUserId,
  authUserRole,
  currentDayIndex,
  setTrip,
  setTrips,
  setCurrentDayIndex,
  setCurrentTab,
  setSelectedActivity,
  tripToEdit,
  setTripToEdit,
  setIsEditTripModalOpen,
  setIsAIPlannerOpen,
  setPlannerInitialTab,
  setScheduleOptimizeModal,
  saveTripToFirestore,
  executeTripPut,
  fetchServerTripSnapshot,
  ensureFullTrip,
  applyAuthoritativeTripUpdate,
  removeTripFromLocalState,
  performSignOutAndClearCache,
  setConflictState,
  saveQueueRef,
  lastSavedContentByTripIdRef,
  latestServerVersionByTripIdRef,
  publishMemberChange,
  showToast,
}: UseTripActionsOptions) {
  const [isAIApplied, setIsAIApplied] = useState<boolean>(false);
  const [lastOptimizedTripSnapshot, setLastOptimizedTripSnapshot] = useState<TripData | null>(null);
  const lastOptimizedTripSnapshotRef = useRef<TripData | null>(null);
  const coverVariantByTripIdRef = useRef<Record<string, number>>({});

  const updateOptimizationSnapshot = (snapshot: TripData | null) => {
    lastOptimizedTripSnapshotRef.current = snapshot;
    setLastOptimizedTripSnapshot(snapshot);
  };

  const ensureTripOwner = (targetTrip: TripData | null | undefined): targetTrip is TripData => {
    if (!targetTrip) return false;
    if (!isUserTripOwnerOrAdmin(targetTrip, authUserId, authUserRole)) {
      showToast('Chỉ người tạo chuyến mới có quyền chỉnh sửa hoạt động và thay đổi trạng thái.', 'error');
      return false;
    }
    return true;
  };

  const handleUndoOptimization = async () => {
    const snapshot = lastOptimizedTripSnapshotRef.current;
    if (!ensureTripOwner(trip)) return;
    if (!snapshot || snapshot.id !== trip.id) {
      updateOptimizationSnapshot(null);
      setIsAIApplied(false);
      showToast('Không có phương án nào để hoàn tác', 'info');
      return;
    }
    const previous = structuredClone(snapshot);
    updateOptimizationSnapshot(null);
    setIsAIApplied(false);
    setTrip(previous);
    await saveTripToFirestore(previous, 'Đã hoàn tác phương án tối ưu thành công!');
  };

  const handleOpenEditTripModal = async (tripTarget?: TripData) => {
    const resolved = tripTarget || trip;
    if (!ensureTripOwner(resolved)) return;
    let targetToEdit = resolved;
    if (resolved.isSummary) {
      const fullTrip = await ensureFullTrip(resolved);
      if (!fullTrip) {
        showToast('Không thể tải chi tiết chuyến đi để chỉnh sửa khi đang ngoại tuyến.', 'error');
        return;
      }
      targetToEdit = fullTrip;
    }
    setTripToEdit(targetToEdit);
    setIsEditTripModalOpen(true);
  };

  const handleSaveEditedTrip = async (updatedFields: Partial<TripData>) => {
    const target = tripToEdit || trip;
    if (!ensureTripOwner(target)) return;
    const mergedBase: TripData = {
      ...target,
      ...updatedFields,
    };
    const { trip: merged, newlyTriggeredAlerts } = syncBudgetAlertsIntoTrip(mergedBase);
    if (trip && target.id === trip.id) {
      if (merged.days?.length) {
        setCurrentDayIndex((prev) => Math.min(prev, merged.days.length));
      }
      await saveTripToFirestore(merged, 'Đã cập nhật thông tin chuyến đi thành công!');
      const overAlert = newlyTriggeredAlerts.find((a) => a.severity === 'error');
      if (overAlert) {
        showToast(`Cảnh báo ngân sách: ${overAlert.title}`, 'error');
      }
    } else {
      try {
        await saveQueueRef.current.enqueue(async () => {
          const outcome = await executeTripPut(merged, { alignWithSessionVersion: true });
          if (outcome.status === 'conflict') {
            if (outcome.serverTrip) {
              setConflictState({ localTrip: outcome.localTrip, serverTrip: outcome.serverTrip });
              showToast('Phát hiện xung đột phiên bản — bản sửa của bạn vẫn được giữ nguyên.', 'info');
            } else {
              showToast('Xung đột phiên bản: Không thể cập nhật chuyến đi.', 'error');
            }
            return;
          }
          const finalMerged = outcome.savedTrip;
          lastSavedContentByTripIdRef.current[finalMerged.id] = getTripComparableJson(finalMerged);
          setTrips((prev) => prev.map((t) => (t.id === finalMerged.id ? finalMerged : t)));
          showToast('Đã cập nhật thông tin chuyến đi thành công!', 'success');
        });
      } catch (err: any) {
        showToast(err?.message || 'Không thể cập nhật chuyến đi', 'error');
      }
    }
    setIsEditTripModalOpen(false);
  };

  const handleDeleteTrip = async (tripId: string) => {
    const candidate = trips.find((t) => t.id === tripId) || (trip?.id === tripId ? trip : null);
    if (candidate && !ensureTripOwner(candidate)) return;
    try {
      const response = await authenticatedFetch(`/api/trips/${encodeURIComponent(tripId)}`, {
        method: 'DELETE',
      });
      const result = await safeJsonResponse(response);
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Lỗi khi xóa chuyến đi');
      }

      const nextTrips = trips.filter((t) => t.id !== tripId);
      setTrips(nextTrips);
      delete lastSavedContentByTripIdRef.current[tripId];

      if (trip?.id === tripId) {
        setSelectedActivity(null);
        setIsAIApplied(false);
        updateOptimizationSnapshot(null);
        if (nextTrips.length > 0) {
          const candidate = nextTrips[0];
          const resolvedFallback = candidate.isSummary ? await ensureFullTrip(candidate) : candidate;
          if (resolvedFallback) {
            setTrip(resolvedFallback);
            setCurrentDayIndex(resolvedFallback.currentDay || 1);
          } else {
            setTrip(null);
            setCurrentDayIndex(1);
          }
        } else if (result.activeTrip) {
          const fallbackActive = normalizeTripData(result.activeTrip);
          setTrip(fallbackActive);
          setTrips([fallbackActive]);
          setCurrentDayIndex(fallbackActive.currentDay || 1);
        } else {
          setTrip(null);
          setCurrentDayIndex(1);
        }
      }

      if (authUserId) {
        clearTripPendingOfflineSync(authUserId, tripId);
      }

      showToast(result.message || 'Đã xóa chuyến đi thành công', 'success');
    } catch (error: any) {
      console.error('Delete trip error:', error);
      showToast(error.message || 'Không thể xóa chuyến đi', 'error');
    }
  };

  const handleCloneTrip = async (sourceTrip: TripData) => {
    let resolvedSource = sourceTrip;
    if (sourceTrip.isSummary) {
      const hydrated = await ensureFullTrip(sourceTrip);
      if (!hydrated) {
        showToast('Không thể tải chi tiết chuyến đi để nhân bản.', 'error');
        return;
      }
      resolvedSource = hydrated;
    }
    const clonedPayload = cloneTripForTemplate(resolvedSource, authUserId || undefined);
    try {
      const response = await authenticatedFetch('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clonedPayload),
      });
      const result = await safeJsonResponse(response);
      if (!response.ok || !result.success || !result.trip) {
        throw new Error(result?.error || 'Không thể nhân bản chuyến đi');
      }

      const savedClone = normalizeTripData(result.trip);
      lastSavedContentByTripIdRef.current[savedClone.id] = getTripComparableJson(savedClone);
      setTrips((prev) => [savedClone, ...prev.filter((t) => t.id !== savedClone.id)]);
      setTrip(savedClone);
      setCurrentDayIndex(1);
      setIsAIApplied(false);
      updateOptimizationSnapshot(null);
      void publishMemberChange?.(savedClone);
      showToast(`Đã nhân bản thành tour "${savedClone.title}"!`, 'success');
    } catch (error: any) {
      console.error('Clone trip error:', error);
      showToast(error?.message || 'Lỗi khi nhân bản chuyến đi', 'error');
    }
  };

  const handleSelectWaypoint = (waypoint: Waypoint) => {
    if (!trip) return;
    const match = findMatchingActivityForWaypoint(trip, waypoint);
    if (match) {
      setCurrentDayIndex(match.dayIndex);
      setSelectedActivity(match.activity);
      setCurrentTab('schedule');
      showToast(`Đã mở chặng "${match.activity.title}" (Ngày ${match.dayIndex})`, 'info');
    } else {
      const timeRange = [waypoint.arrivalTime, waypoint.departureTime].filter(Boolean).join(' - ');
      showToast(
        `Điểm dừng "${waypoint.name}"${timeRange ? ` (${timeRange})` : ''} chưa gắn hoạt động chi tiết trong lịch trình.`,
        'info',
      );
    }
  };

  const handleOpenTraditionalPlanner = () => {
    setPlannerInitialTab('traditional');
    setIsAIPlannerOpen(true);
  };

  const handleOpenAIPlanner = () => {
    setPlannerInitialTab('ai');
    setIsAIPlannerOpen(true);
  };

  const handleOpenScheduleOptimize = (tab: 'arrange' | 'ai' = 'arrange') => {
    if (!ensureTripOwner(trip)) return;
    if (tab === 'arrange' && (!trip.days || trip.days.length === 0)) {
      showToast('Chuyến đi chưa có ngày lịch trình nào để sắp xếp tự động.', 'info');
      return;
    }
    setScheduleOptimizeModal({ open: true, tab });
  };

  const commitScheduleTripMutation = async (
    draftTrip: TripData,
    options?: {
      successMessage?: string;
      warnBudgetExceeded?: boolean;
      rescanScheduleAlerts?: boolean;
      beforeSave?: () => void;
    },
  ) => {
    const routeSynced = syncTripRouteMetadata(draftTrip);
    const withBudget: TripData = {
      ...routeSynced,
      ...computeTripBudgetSummaryFields(routeSynced),
    };
    const withScheduleAlerts: TripData = options?.rescanScheduleAlerts
      ? {
          ...withBudget,
          alerts: detectScheduleAndWeatherAlerts(withBudget),
        }
      : withBudget;
    const { trip: updatedTrip, newlyTriggeredAlerts } = syncBudgetAlertsIntoTrip(withScheduleAlerts);
    options?.beforeSave?.();
    const saved = await saveTripToFirestore(updatedTrip, options?.successMessage);
    if (options?.warnBudgetExceeded) {
      const overAlert = newlyTriggeredAlerts.find((a) => a.severity === 'error');
      if (overAlert) {
        showToast(`Cảnh báo: ${overAlert.title}`, 'error');
      }
    }
    return { updatedTrip, saved: saved !== false };
  };

  const handleApplyAutoArrangeDay = async (updatedDay: DaySchedule, message: string) => {
    if (!ensureTripOwner(trip)) return;
    const snapshot = structuredClone(trip);
    const stats = recomputeTripActivityStats(
      trip.days.map((d) => (d.dayIndex === updatedDay.dayIndex ? updatedDay : d)),
    );
    const { saved } = await commitScheduleTripMutation(
      { ...trip, ...stats },
      { rescanScheduleAlerts: true },
    );
    if (saved) {
      updateOptimizationSnapshot(snapshot);
      setIsAIApplied(false);
      showToast(message, 'success', 'Hoàn tác', () => void handleUndoOptimization());
    }
  };

  const handleApplyAutoArrangeTrip = async (updatedTrip: TripData, message: string) => {
    if (!ensureTripOwner(updatedTrip)) return;
    const snapshot = trip && trip.id === updatedTrip.id ? structuredClone(trip) : null;
    const { saved } = await commitScheduleTripMutation(updatedTrip, {
      rescanScheduleAlerts: true,
    });
    if (saved) {
      updateOptimizationSnapshot(snapshot);
      setIsAIApplied(false);
      if (snapshot) {
        showToast(message, 'success', 'Hoàn tác', () => void handleUndoOptimization());
      } else {
        showToast(message, 'success');
      }
    }
  };

  const handleApplyAIOptimization = async (
    actionTitle?: string,
    actionReason?: string,
    costSaved?: string,
    recommendationData?: any,
  ) => {
    if (!ensureTripOwner(trip)) return;
    updateOptimizationSnapshot(structuredClone(trip));

    const targetDayIndex =
      recommendationData?.targetDayIndex ??
      trip.days.find((d) => d.hasWarning || d.pendingCount > 0)?.dayIndex ??
      currentDayIndex;

    const scheduleChanges: any[] = Array.isArray(recommendationData?.scheduleChanges)
      ? recommendationData.scheduleChanges
      : [];

    let allChangedActivities: Activity[] = [];

    const updatedDays = trip.days.map((day) => {
      if (day.dayIndex === targetDayIndex) {
        const { updatedDay, changedActivities } = applyScheduleChangesStrict(
          day,
          scheduleChanges,
          actionTitle,
          actionReason,
        );
        allChangedActivities = changedActivities;
        return updatedDay;
      }
      return day;
    });

    const stats = recomputeTripActivityStats(updatedDays);

    const { remainingAlerts, resolvedAlerts } = filterAlertsByRecommendation(
      trip.alerts,
      recommendationData || { actionTitle, reason: actionReason, scheduleChanges },
      allChangedActivities,
      targetDayIndex,
    );

    await commitScheduleTripMutation(
      {
        ...trip,
        ...stats,
        alerts: remainingAlerts,
        aiSavingsEstimate: costSaved || trip.aiSavingsEstimate || '',
      },
      { beforeSave: () => setIsAIApplied(true) },
    );

    showToast(
      `Đã áp dụng tối ưu lịch Ngày ${targetDayIndex} (đã xử lý ${resolvedAlerts.length} cảnh báo)!`,
      'success',
      'Hoàn tác',
      () => void handleUndoOptimization(),
    );
  };

  const handleAddActivity = async (newAct: Activity, targetDayIndex?: number) => {
    if (!ensureTripOwner(trip)) return;
    const dayTarget = targetDayIndex ?? currentDayIndex;
    let dayMatched = false;
    const updatedDays = trip.days.map((d) => {
      if (d.dayIndex === dayTarget) {
        dayMatched = true;
        return { ...d, activities: [...d.activities, newAct] };
      }
      return d;
    });

    if (!dayMatched && updatedDays.length > 0) {
      updatedDays[0] = { ...updatedDays[0], activities: [...updatedDays[0].activities, newAct] };
    }

    await commitScheduleTripMutation(
      {
        ...trip,
        ...recomputeTripActivityStats(updatedDays),
      },
      {
        successMessage: `Đã thêm hoạt động "${newAct.title}"!`,
        warnBudgetExceeded: true,
      },
    );
  };

  const handleAddDay = async () => {
    if (!ensureTripOwner(trip)) return;
    const nextDayIndex = trip.days.length > 0 ? Math.max(...trip.days.map((d) => d.dayIndex)) + 1 : 1;
    const startDateIso = resolveTripStartDateIso(trip);
    const calendarMeta = buildCalendarDayMeta(startDateIso || '', nextDayIndex);
    const newDay: DaySchedule = {
      dayIndex: nextDayIndex,
      ...calendarMeta,
      confirmedCount: 0,
      pendingCount: 0,
      dispatcherNote: 'Chặng mới được thêm vào lịch trình',
      activities: [],
    };
    const updatedDays = [...trip.days, newDay];
    const nextDates = startDateIso
      ? computeUpdatedDatesRange(startDateIso, updatedDays.length) || trip.dates
      : trip.dates;
    const updatedTrip: TripData = {
      ...trip,
      dates: nextDates,
      totalDays: updatedDays.length,
      days: updatedDays,
    };
    setCurrentDayIndex(nextDayIndex);
    await saveTripToFirestore(updatedTrip, `Đã thêm Ngày ${nextDayIndex} vào lịch trình!`);
  };

  const handleDeleteDay = async (dayIndexToDelete: number) => {
    if (!ensureTripOwner(trip)) return;
    if (trip.days.length <= 1) {
      showToast('Hành trình cần ít nhất 1 ngày!', 'error');
      return;
    }
    const reindexedDays = trip.days
      .filter((d) => d.dayIndex !== dayIndexToDelete)
      .map((d, idx) => {
        const nextIdx = idx + 1;
        const oldIdx = d.dayIndex;
        const dayPrefixRegex = new RegExp(`^Ngày\\s*${oldIdx}\\b`, 'i');
        const nextFullDate = !d.fullDate
          ? `Ngày ${nextIdx}`
          : dayPrefixRegex.test(d.fullDate)
            ? d.fullDate.replace(dayPrefixRegex, `Ngày ${nextIdx}`)
            : d.fullDate;
        const nextDateLabel =
          d.dateLabel === `${d.dayName} ${oldIdx}` || d.dateLabel === `Ngày ${oldIdx}`
            ? `${d.dayName || 'Ngày'} ${nextIdx}`.trim()
            : d.dateLabel;
        const nextDayName = d.dayName === `N${oldIdx}` ? `N${nextIdx}` : d.dayName;
        const nextDateNum = d.dateNum === oldIdx ? nextIdx : d.dateNum;
        return {
          ...d,
          dayIndex: nextIdx,
          dateLabel: nextDateLabel,
          dayName: nextDayName,
          dateNum: nextDateNum,
          fullDate: nextFullDate,
        };
      });
    const startDateIso = resolveTripStartDateIso(trip);
    const updatedDays = startDateIso ? syncDaysWithStartDate(reindexedDays, startDateIso) : reindexedDays;
    const nextDates = startDateIso
      ? computeUpdatedDatesRange(startDateIso, updatedDays.length) || trip.dates
      : trip.dates;

    const deletedDayObj = trip.days.find((d) => d.dayIndex === dayIndexToDelete);
    const deletedActIds = new Set((deletedDayObj?.activities || []).map((a) => a.id));
    const updatedInvoices = (trip.invoices || []).map((inv) => {
      const cleanedLink =
        inv.linkedActivityId && deletedActIds.has(inv.linkedActivityId) ? undefined : inv.linkedActivityId;
      let nextDayIndex = inv.dayIndex;
      if (inv.dayIndex === dayIndexToDelete) {
        nextDayIndex = Math.min(dayIndexToDelete, updatedDays.length);
      } else if (inv.dayIndex && inv.dayIndex > dayIndexToDelete) {
        nextDayIndex = inv.dayIndex - 1;
      }
      return {
        ...inv,
        dayIndex: nextDayIndex,
        linkedActivityId: cleanedLink,
      };
    });

    await commitScheduleTripMutation(
      {
        ...trip,
        ...recomputeTripActivityStats(updatedDays),
        dates: nextDates,
        totalDays: updatedDays.length,
        invoices: updatedInvoices,
        currentDay: Math.min(currentDayIndex, updatedDays.length),
      },
      {
        beforeSave: () => setCurrentDayIndex((prev) => Math.min(prev, updatedDays.length)),
        successMessage: `Đã xóa Ngày ${dayIndexToDelete} khỏi lịch trình!`,
      },
    );
  };

  const handleUpdateDayNote = async (dayIndex: number, note: string) => {
    if (!ensureTripOwner(trip)) return;
    const updatedDays = trip.days.map((d) => (d.dayIndex === dayIndex ? { ...d, dispatcherNote: note } : d));
    const updatedTrip: TripData = { ...trip, days: updatedDays };
    await saveTripToFirestore(updatedTrip, `Đã lưu ghi chú Ngày ${dayIndex}!`);
  };

  const handleUpdateActivityStatus = async (id: string, newStatus: Activity['status']) => {
    if (!ensureTripOwner(trip)) return;
    let activityTitle = '';
    const updatedDays = trip.days.map((d) => ({
      ...d,
      activities: d.activities.map((a) => {
        if (a.id === id) {
          activityTitle = a.title;
          return { ...a, status: newStatus };
        }
        return a;
      }),
    }));

    await commitScheduleTripMutation(
      {
        ...trip,
        ...recomputeTripActivityStats(updatedDays),
      },
      {
        successMessage: `Đã chuyển "${activityTitle || 'Hoạt động'}" sang "${newStatus}"!`,
        warnBudgetExceeded: true,
      },
    );
  };

  const handleDeleteActivity = async (id: string) => {
    if (!ensureTripOwner(trip)) return;
    let deletedTitle = '';
    const updatedDays = trip.days.map((d) => ({
      ...d,
      activities: d.activities.filter((a) => {
        if (a.id === id) {
          deletedTitle = a.title;
          return false;
        }
        return true;
      }),
    }));

    const updatedInvoices = (trip.invoices || []).map((inv) =>
      inv.linkedActivityId === id ? { ...inv, linkedActivityId: undefined } : inv,
    );

    await commitScheduleTripMutation(
      {
        ...trip,
        ...recomputeTripActivityStats(updatedDays),
        invoices: updatedInvoices,
      },
      {
        successMessage: `Đã xóa hoạt động "${deletedTitle || id}"!`,
      },
    );
  };

  const handleEditActivity = async (updatedActivity: Activity) => {
    if (!ensureTripOwner(trip)) return;
    const updatedDays = trip.days.map((d) => ({
      ...d,
      activities: d.activities.map((a) => (a.id === updatedActivity.id ? updatedActivity : a)),
    }));

    await commitScheduleTripMutation(
      {
        ...trip,
        ...recomputeTripActivityStats(updatedDays),
      },
      {
        successMessage: `Đã cập nhật hoạt động "${updatedActivity.title}"!`,
        warnBudgetExceeded: true,
      },
    );
  };

  const handleToggleMemberAttendance = async (
    id: string,
    explicitStatus?: TripMember['attendanceStatus'],
  ) => {
    if (!trip) return;
    const member = trip.members.find((item) => item.id === id);
    if (!member) return;

    let attendanceStatus: TripMember['attendanceStatus'];
    if (explicitStatus) {
      attendanceStatus = explicitStatus;
    } else if (member.attendanceStatus === 'Có mặt') {
      attendanceStatus = 'Vắng mặt';
    } else if (member.attendanceStatus === 'Vắng mặt') {
      attendanceStatus = 'Chưa điểm danh';
    } else {
      attendanceStatus = 'Có mặt';
    }

    if (member.attendanceStatus === attendanceStatus) return;

    const tripId = trip.id;
    const buildUpdatedMembersState = (sourceMembers: TripMember[]) => {
      const members = sourceMembers.map((item) => (item.id === id ? { ...item, attendanceStatus } : item));
      const presentCount = members.filter((item) => item.attendanceStatus === 'Có mặt').length;
      return {
        members,
        membersTotal: members.length,
        membersOnline: members.filter((m) => m.status === 'online').length,
        membersStatus:
          members.length > 0 ? `${presentCount}/${members.length} đã điểm danh` : 'Chưa có thành viên',
      };
    };

    const optimisticDerived = buildUpdatedMembersState(trip.members);
    const optimisticTrip: TripData = {
      ...trip,
      ...optimisticDerived,
    };

    let shouldSkipFullTripFallback = false;

    try {
      await saveQueueRef.current.enqueue(async () => {
        const sendAttendancePatch = async (versionToUse?: number) => {
          const response = await authenticatedFetch(
            `/api/trips/${encodeURIComponent(tripId)}/members/${encodeURIComponent(id)}/attendance`,
            {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ attendanceStatus, version: versionToUse }),
            },
          );
          const result = await safeJsonResponse(response);
          if (response.status === 401 || response.status === 403) {
            throw new AuthSessionError(response.status, result?.error || undefined);
          }
          return { response, result };
        };

        const initialVersion = latestServerVersionByTripIdRef.current[tripId] ?? trip.version;
        const firstAttempt = await sendAttendancePatch(initialVersion);
        let activeResult = firstAttempt.result;
        let syncedServerSnapshot: TripData | null = null;

        if (firstAttempt.response.status === 409) {
          const freshNormalized = await fetchServerTripSnapshot(tripId);
          if (!freshNormalized) {
            shouldSkipFullTripFallback = true;
            throw new Error(firstAttempt.result?.error || 'Không thể đồng bộ dữ liệu điểm danh mới nhất từ máy chủ.');
          }
          if (typeof freshNormalized.version === 'number') {
            latestServerVersionByTripIdRef.current[freshNormalized.id] = freshNormalized.version;
          }

          const freshMember = freshNormalized.members.find((item) => item.id === id);
          if (!freshMember) {
            shouldSkipFullTripFallback = true;
            setTrip((prev) => {
              if (!prev || prev.id !== tripId) return prev;
              const resolved = resolveServerSnapshotForLocalTrip(
                prev,
                freshNormalized,
                lastSavedContentByTripIdRef.current[tripId],
              );
              if (resolved.shouldMarkClean) {
                lastSavedContentByTripIdRef.current[tripId] = getTripComparableJson(resolved.nextTrip);
              }
              return resolved.nextTrip;
            });
            showToast('Thành viên này không còn trong danh sách mới nhất trên máy chủ.', 'info');
            return;
          }

          if (freshMember.attendanceStatus === attendanceStatus) {
            let adoptedTrip: TripData = freshNormalized;
            setTrip((prev) => {
              if (!prev || prev.id !== tripId) return prev;
              const resolved = resolveServerSnapshotForLocalTrip(
                prev,
                freshNormalized,
                lastSavedContentByTripIdRef.current[tripId],
              );
              adoptedTrip = resolved.nextTrip;
              if (resolved.shouldMarkClean) {
                lastSavedContentByTripIdRef.current[tripId] = getTripComparableJson(resolved.nextTrip);
              }
              return resolved.nextTrip;
            });
            void publishMemberChange?.(adoptedTrip);
            showToast(`Đã lưu điểm danh: ${member.name} (${attendanceStatus})`, 'success');
            return;
          }

          const retryAttempt = await sendAttendancePatch(freshNormalized.version);
          if (retryAttempt.response.status === 409) {
            shouldSkipFullTripFallback = true;
            throw new Error(
              retryAttempt.result?.error || 'Dữ liệu thành viên vừa được cập nhật ở phiên khác. Vui lòng thử bấm lại.',
            );
          }
          if (!retryAttempt.response.ok || !retryAttempt.result?.success) {
            if (retryAttempt.response.status >= 400 && retryAttempt.response.status < 500) {
              shouldSkipFullTripFallback = true;
            }
            throw new Error(retryAttempt.result?.error || 'Không thể lưu điểm danh');
          }
          activeResult = retryAttempt.result;
          syncedServerSnapshot = freshNormalized;
        } else if (!firstAttempt.response.ok || !firstAttempt.result?.success) {
          if (firstAttempt.response.status >= 400 && firstAttempt.response.status < 500) {
            shouldSkipFullTripFallback = true;
          }
          throw new Error(firstAttempt.result?.error || 'Không thể lưu điểm danh');
        }

        const authoritativeVersion =
          typeof activeResult?.version === 'number'
            ? activeResult.version
            : syncedServerSnapshot?.version;
        if (typeof authoritativeVersion === 'number') {
          latestServerVersionByTripIdRef.current[tripId] = authoritativeVersion;
        }

        const serverAuthoritativeTrip = syncedServerSnapshot
          ? {
              ...syncedServerSnapshot,
              ...buildUpdatedMembersState(syncedServerSnapshot.members),
              ...(typeof authoritativeVersion === 'number' ? { version: authoritativeVersion } : {}),
            }
          : null;

        let syncedNextTrip: TripData | null = serverAuthoritativeTrip;
        setTrip((prev) => {
          if (!prev || prev.id !== tripId) return prev;
          const prevWasClean = getTripComparableJson(prev) === lastSavedContentByTripIdRef.current[tripId];
          let nextTrip: TripData;
          if (serverAuthoritativeTrip) {
            const resolved = resolveServerSnapshotForLocalTrip(
              prev,
              serverAuthoritativeTrip,
              lastSavedContentByTripIdRef.current[tripId],
            );
            nextTrip = resolved.nextTrip;
          } else {
            nextTrip = {
              ...prev,
              ...buildUpdatedMembersState(prev.members),
              ...(typeof authoritativeVersion === 'number' ? { version: authoritativeVersion } : {}),
            };
          }
          syncedNextTrip = nextTrip;
          if (prevWasClean) {
            lastSavedContentByTripIdRef.current[tripId] = getTripComparableJson(nextTrip);
          }
          return nextTrip;
        });
        void publishMemberChange?.(
          syncedNextTrip || {
            ...optimisticTrip,
            ...(typeof authoritativeVersion === 'number' ? { version: authoritativeVersion } : {}),
          },
        );
        showToast(`Đã lưu điểm danh: ${member.name} (${attendanceStatus})`, 'success');
      });
    } catch (error) {
      if (error instanceof AuthSessionError) {
        if (error.status === 403 && !isUserTripOwnerOrAdmin(trip, authUserId, authUserRole)) {
          showToast(error.message || 'Bạn chỉ có thể điểm danh cho bản thân hoặc người thân do mình đăng ký.', 'error');
          return;
        }
        await performSignOutAndClearCache(authUserId);
        showToast('Phiên đăng nhập không hợp lệ hoặc tài khoản đã bị vô hiệu hóa.', 'error');
        return;
      }
      if (shouldSkipFullTripFallback || !isUserTripOwnerOrAdmin(trip, authUserId, authUserRole)) {
        showToast(error instanceof Error ? error.message : 'Không thể lưu trạng thái điểm danh.', 'error');
        return;
      }
      console.warn('PATCH điểm danh thất bại, chuyển sang lưu toàn bộ chuyến đi:', error);
      const saved = await saveTripToFirestore(
        optimisticTrip,
        `Đã lưu điểm danh: ${member.name} (${attendanceStatus})`,
      );
      if (saved) {
        void publishMemberChange?.(optimisticTrip);
      }
    }
  };

  const handleUpdateTripBudget = async (updatedTrip: TripData): Promise<boolean> => {
    if (!ensureTripOwner(updatedTrip)) {
      throw new Error('Bạn không có quyền chỉnh sửa ngân sách của chuyến đi này.');
    }
    if (updatedTrip.isSummary) {
      throw new Error('Cần tải đầy đủ dữ liệu chuyến đi trước khi cập nhật ngân sách.');
    }
    const normalizedBudgetTrip: TripData = {
      ...updatedTrip,
      ...computeTripBudgetSummaryFields(updatedTrip),
    };
    const { trip: syncedTrip, newlyTriggeredAlerts } = syncBudgetAlertsIntoTrip(normalizedBudgetTrip);
    const didSync = await saveTripToFirestore(syncedTrip, 'Đã cập nhật ngân sách và chứng từ chuyến đi!');
    const overAlert = newlyTriggeredAlerts.find((a) => a.severity === 'error');
    const nearAlert = !overAlert ? newlyTriggeredAlerts.find((a) => a.severity === 'warning') : undefined;
    if (overAlert) {
      showToast(`Cảnh báo vượt hạn mức: ${overAlert.title}`, 'error');
    } else if (nearAlert) {
      showToast(`Lưu ý ngân sách: ${nearAlert.title}`, 'info');
    }
    return didSync !== false;
  };

  const handleUpdateMembers = async (updatedMembers: TripMember[]) => {
    if (!ensureTripOwner(trip)) return;

    const remainingAccountUids = new Set(
      updatedMembers
        .filter((m) => m.uid && m.memberType !== 'guest')
        .map((m) => m.uid as string),
    );
    if (trip.ownerId) {
      remainingAccountUids.add(trip.ownerId);
    }

    const cleanedMembers = updatedMembers.filter(
      (m) => !(m.memberType === 'guest' && m.invitedByUid && !remainingAccountUids.has(m.invitedByUid)),
    );

    const presentCount = cleanedMembers.filter((item) => item.attendanceStatus === 'Có mặt').length;
    const membersStatus = `${presentCount}/${cleanedMembers.length} đã điểm danh`;
    const passengerCount = countPassengerMembers(cleanedMembers);

    const drivers = cleanedMembers.filter((m) => m.role === 'Tài xế');
    const wasLinked = Boolean(trip.telematics.driverMemberId);
    const noDriverYet = !trip.telematics.driver || trip.telematics.driver === 'Chưa phân công';
    const assigned =
      drivers.find((m) => m.id === trip.telematics.driverMemberId) ||
      drivers.find((m) => m.name === trip.telematics.driver) ||
      (wasLinked || noDriverYet ? drivers[0] : undefined);

    const { driverMemberId: _previousDriverId, ...baseTelematics } = trip.telematics;
    let telematics: TripData['telematics'] = { ...trip.telematics, passengerCount };
    if (assigned) {
      telematics = {
        ...baseTelematics,
        driver: assigned.name,
        driverPhone: assigned.phone,
        driverMemberId: assigned.id,
        passengerCount,
      };
    } else if (wasLinked) {
      telematics = {
        ...baseTelematics,
        driver: 'Chưa phân công',
        driverPhone: '',
        passengerCount,
      };
    }

    const updatedTrip: TripData = {
      ...trip,
      members: cleanedMembers,
      membersStatus,
      membersTotal: cleanedMembers.length,
      membersOnline: cleanedMembers.filter((m) => m.status === 'online').length,
      telematics,
    };
    const saved = await saveTripToFirestore(updatedTrip, 'Đã cập nhật danh sách thành viên!');
    if (saved !== false) {
      void publishMemberChange?.(updatedTrip);
    }
  };

  const handleUpdateTrip = async (updatedTrip: TripData, message?: string) => {
    if (!ensureTripOwner(updatedTrip)) return;
    await saveTripToFirestore(updatedTrip, message || 'Đã đồng bộ dữ liệu chuyến đi!');
  };

  const handleDismissAlert = async (id: string) => {
    if (!ensureTripOwner(trip)) return;
    const updatedTrip: TripData = {
      ...trip,
      alerts: trip.alerts.filter((a) => a.id !== id),
    };
    await saveTripToFirestore(updatedTrip);
  };

  const handleSelectTrip = async (selectedTrip: TripData) => {
    const latestFromList = trips.find((t) => t.id === selectedTrip.id) || selectedTrip;
    let resolvedTrip: TripData | null = latestFromList;
    if (latestFromList.isSummary) {
      resolvedTrip = await ensureFullTrip(latestFromList);
      if (!resolvedTrip) {
        showToast('Không thể tải chi tiết chuyến đi khi đang ngoại tuyến.', 'error');
        return;
      }
    }
    setTrip(resolvedTrip);
    setCurrentDayIndex(resolvedTrip.currentDay || 1);
    if (resolvedTrip.id !== trip?.id) {
      setIsAIApplied(false);
      updateOptimizationSnapshot(null);
    }
    setCurrentTab('schedule');
  };

  const handleApplyGeneratedTrip = async (newTrip: TripData) => {
    const response = await authenticatedFetch('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newTrip),
    });
    const result = await safeJsonResponse(response);
    if (response.status === 413) {
      throw new PayloadTooLargeError(result?.error || undefined);
    }
    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Không thể lưu chuyến đi mới');
    }

    const savedTrip = normalizeTripData(result.trip);
    lastSavedContentByTripIdRef.current[savedTrip.id] = getTripComparableJson(savedTrip);
    if (typeof savedTrip.version === 'number') {
      latestServerVersionByTripIdRef.current[savedTrip.id] = savedTrip.version;
    }
    setTrips((prev) => [savedTrip, ...prev.filter((item) => item.id !== savedTrip.id)]);
    setTrip(savedTrip);
    setCurrentDayIndex(1);
    setIsAIApplied(false);
    updateOptimizationSnapshot(null);
    setCurrentTab('schedule');
    void publishMemberChange?.(savedTrip);
    showToast(`Đã tạo chuyến đi ${savedTrip.title} thành công!`, 'success');
  };

  const handleJoinTripByCode = async (payload: {
    joinCode: string;
    phone?: string;
    specialPreference?: string;
    displayName?: string;
  }) => {
    const response = await authenticatedFetch('/api/trips/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await safeJsonResponse(response);
    if (!response.ok || !result?.success || !result?.trip) {
      throw new Error(result?.error || 'Không thể tham gia chuyến đi bằng mã này.');
    }

    const joinedTrip = applyAuthoritativeTripUpdate(result.trip, {
      select: true,
      prependIfNew: true,
    });
    if (authUserId && joinedTrip.ownerId && joinedTrip.ownerId !== authUserId) {
      markAwaitingParticipantSync(joinedTrip.id, authUserId);
      void emitJoinSignal(joinedTrip.id, joinedTrip.ownerId, 'joined', authUserId);
    }
    setIsAIApplied(false);
    updateOptimizationSnapshot(null);
    setCurrentTab('schedule');
    showToast(result.message || `Đã tham gia chuyến đi "${joinedTrip.title}" với tư cách Hành khách!`, 'success');
  };

  const handleManageJoinCode = async (
    action: 'generate' | 'rotate' | 'toggle' | 'set_expiry',
    options?: { enabled?: boolean; expiresInMinutes?: number | null; silent?: boolean },
  ) => {
    if (!ensureTripOwner(trip)) return;
    try {
      const targetEnabled =
        typeof options?.enabled === 'boolean' ? options.enabled : trip.joinCodeEnabled === false;
      const response = await authenticatedFetch(`/api/trips/${encodeURIComponent(trip.id)}/join-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          ...(action === 'toggle' ? { enabled: targetEnabled } : {}),
          ...(options && 'expiresInMinutes' in options
            ? { expiresInMinutes: options.expiresInMinutes }
            : {}),
        }),
      });
      const result = await safeJsonResponse(response);
      if (!response.ok || !result?.success || !result?.trip) {
        throw new Error(result?.error || 'Không thể cập nhật mã mời chuyến đi.');
      }

      const updated = applyAuthoritativeTripUpdate(result.trip);
      void publishMemberChange?.(updated);

      if (options?.silent) {
        return;
      }

      if (action === 'toggle') {
        showToast(
          updated.joinCodeEnabled === false
            ? 'Đã khóa mã tham gia chuyến đi.'
            : 'Đã mở lại mã tham gia chuyến đi!',
          'info',
        );
      } else if (action === 'set_expiry') {
        showToast(
          updated.joinCodeExpiresAt
            ? 'Đã cập nhật thời hạn tự động khóa mã tham gia.'
            : 'Đã đặt mã tham gia ở chế độ không giới hạn thời gian.',
          'success',
        );
      } else {
        showToast(
          action === 'rotate'
            ? `Đã đổi sang mã mời mới: ${updated.joinCode}`
            : `Đã tạo mã mời chuyến đi: ${updated.joinCode}`,
          'success',
        );
      }
    } catch (error) {
      if (!options?.silent) {
        showToast(error instanceof Error ? error.message : 'Không thể cập nhật mã mời.', 'error');
      }
    }
  };

  const handleAddGuestCompanion = async (payload: {
    name: string;
    phone?: string;
    specialPreference?: string;
  }) => {
    if (!trip) return;
    const response = await authenticatedFetch(`/api/trips/${encodeURIComponent(trip.id)}/guest-companions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await safeJsonResponse(response);
    if (!response.ok || !result?.success || !result?.trip) {
      throw new Error(result?.error || 'Không thể thêm người thân vào đoàn.');
    }

    const updated = applyAuthoritativeTripUpdate(result.trip);
    void publishMemberChange?.(updated);
    showToast(result.message || `Đã thêm "${payload.name}" vào danh sách hành khách.`, 'success');
  };

  const handleRemoveGuestCompanion = async (memberId: string) => {
    if (!trip) return;
    try {
      const response = await authenticatedFetch(
        `/api/trips/${encodeURIComponent(trip.id)}/guest-companions/${encodeURIComponent(memberId)}`,
        { method: 'DELETE' },
      );
      const result = await safeJsonResponse(response);
      if (!response.ok || !result?.success || !result?.trip) {
        throw new Error(result?.error || 'Không thể xóa người thân khỏi đoàn.');
      }

      const updated = applyAuthoritativeTripUpdate(result.trip);
      void publishMemberChange?.(updated);
      showToast('Đã xóa người thân khỏi danh sách đoàn.', 'info');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Không thể xóa người thân.', 'error');
    }
  };

  const handleLeaveTrip = async () => {
    if (!trip) return;
    try {
      const leavingTripId = trip.id;
      const ownerId = trip.ownerId;
      const response = await authenticatedFetch(`/api/trips/${encodeURIComponent(leavingTripId)}/leave`, {
        method: 'POST',
      });
      const result = await safeJsonResponse(response);
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || 'Không thể rời khỏi chuyến đi.');
      }

      if (authUserId && ownerId && ownerId !== authUserId) {
        void emitJoinSignal(leavingTripId, ownerId, 'left', authUserId);
      }

      const nextActive = await removeTripFromLocalState(leavingTripId);
      setIsAIApplied(false);
      updateOptimizationSnapshot(null);
      setCurrentTab(nextActive ? 'schedule' : 'trips');
      showToast(result.message || 'Đã rời khỏi chuyến đi.', 'info');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Không thể rời chuyến đi.', 'error');
    }
  };

  const handleRefreshCoverPhoto = async () => {
    if (!ensureTripOwner(trip)) return;
    const nextVariant = trip.coverImageUrl
      ? (coverVariantByTripIdRef.current[trip.id] ?? 0) + 1
      : 0;
    coverVariantByTripIdRef.current[trip.id] = nextVariant;

    const photo = await fetchDestinationCoverPhoto({
      destination: trip.destinationFull,
      origin: trip.originFull,
      title: trip.title,
      variant: nextVariant,
    });

    if (!photo?.url) {
      showToast('Chưa tìm thấy ảnh bìa mới cho nơi đến hoặc máy chủ chưa cấu hình PIXABAY_API_KEY.', 'info');
      return;
    }

    if (photo.url === trip.coverImageUrl) {
      showToast('Đây là ảnh phù hợp nhất hiện có cho điểm đến này.', 'info');
      return;
    }

    await saveTripToFirestore(
      { ...trip, coverImageUrl: photo.url },
      'Đã cập nhật ảnh bìa nơi đến!',
    );
  };

  return {
    isAIApplied,
    lastOptimizedTripSnapshot,
    handleUndoOptimization,
    handleOpenEditTripModal,
    handleSaveEditedTrip,
    handleDeleteTrip,
    handleCloneTrip,
    handleSelectWaypoint,
    handleOpenTraditionalPlanner,
    handleOpenAIPlanner,
    handleOpenScheduleOptimize,
    handleApplyAutoArrangeDay,
    handleApplyAutoArrangeTrip,
    handleApplyAIOptimization,
    handleAddActivity,
    handleAddDay,
    handleDeleteDay,
    handleUpdateDayNote,
    handleUpdateActivityStatus,
    handleDeleteActivity,
    handleEditActivity,
    handleToggleMemberAttendance,
    handleUpdateTripBudget,
    handleUpdateMembers,
    handleUpdateTrip,
    handleRefreshCoverPhoto,
    handleDismissAlert,
    handleSelectTrip,
    handleApplyGeneratedTrip,
    handleJoinTripByCode,
    handleManageJoinCode,
    handleAddGuestCompanion,
    handleRemoveGuestCompanion,
    handleLeaveTrip,
  };
}
