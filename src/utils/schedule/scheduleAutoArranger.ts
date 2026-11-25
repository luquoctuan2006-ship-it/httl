/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Activity, DaySchedule, TripData, Waypoint } from '../../types/travel';
import {
  formatClock,
  isCheckinActivity,
  parseClock,
  parseRules,
  validateDayScheduleLayout,
  type DayValidationReport,
  type ScheduleRules,
} from './scheduleValidator';
import {
  optimizeDayActivitiesByRoute,
  optimizeTripByRouteTSP,
} from '../route/routeTspOptimizer';
import { createMatrixLookup, type TravelMatrix } from '../route/travelMatrix';
import { scheduleOrderedActivities, type RoutingAlgorithmId } from '../route/ttdpSolver';

export interface ScheduleConflict {
  type: 'overlap' | 'zero_buffer' | 'inverted' | 'out_of_bounds';
  activityA: Activity;
  activityB?: Activity;
  message: string;
}

export interface ActivityTimeAdjustment {
  activityId: string;
  activityTitle: string;
  originalTimeStart: string;
  originalTimeEnd: string;
  newTimeStart: string;
  newTimeEnd: string;
  reason: string;
}

export interface RouteOptimizationMetrics {
  originalKm: number;
  optimizedKm: number;
  savedKm: number;
  savedPercent: number;
  changedOrder: boolean;
  originalStopNames?: string[];
  orderedStopNames?: string[];
  algorithmUsed?: RoutingAlgorithmId;
  runtimeMs?: number;
  travelMinutes?: number;
}

export interface AutoArrangeResult {
  updatedDay: DaySchedule;
  conflictsFound: number;
  conflicts: ScheduleConflict[];
  adjustments: ActivityTimeAdjustment[];
  summaryMessage: string;
  routeOptimization?: RouteOptimizationMetrics;
  validation?: DayValidationReport;
}

const parseMinutes = (timeStr?: string): number => parseClock(timeStr) ?? 0;

/**
 * Phát hiện các xung đột thời gian trong một ngày lịch trình
 */
export function detectDayScheduleConflicts(
  activities: Activity[],
  minBufferMinutes = 15,
  rules?: ScheduleRules,
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const sorted = [...activities].sort((a, b) => parseMinutes(a.timeStart) - parseMinutes(b.timeStart));

  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i];
    const currStart = parseMinutes(curr.timeStart);
    const currEnd = parseMinutes(curr.timeEnd);

    if (currEnd <= currStart) {
      conflicts.push({
        type: 'inverted',
        activityA: curr,
        message: `Hoạt động "${curr.title}" có giờ kết thúc (${curr.timeEnd}) nhỏ hơn hoặc bằng giờ bắt đầu (${curr.timeStart}).`,
      });
    } else if (rules && (currStart < rules.dayStartMinutes || currEnd > rules.dayEndMinutes)) {
      conflicts.push({
        type: 'out_of_bounds',
        activityA: curr,
        message: `Hoạt động "${curr.title}" (${curr.timeStart}–${curr.timeEnd}) nằm ngoài khung giờ hoạt động ${formatClock(rules.dayStartMinutes)}–${formatClock(rules.dayEndMinutes)}.`,
      });
    }

    if (i < sorted.length - 1) {
      const next = sorted[i + 1];
      const nextStart = parseMinutes(next.timeStart);

      if (nextStart < currEnd) {
        conflicts.push({
          type: 'overlap',
          activityA: curr,
          activityB: next,
          message: `Chồng chéo thời gian: "${curr.title}" kết thúc lúc ${curr.timeEnd} nhưng "${next.title}" đã bắt đầu lúc ${next.timeStart}.`,
        });
      } else if (curr.location && next.location && curr.location.toLowerCase() !== next.location.toLowerCase()) {
        const gap = nextStart - currEnd;
        if (gap < minBufferMinutes) {
          conflicts.push({
            type: 'zero_buffer',
            activityA: curr,
            activityB: next,
            message: `Thiếu thời gian di chuyển: giữa "${curr.location}" và "${next.location}" chỉ có ${gap} phút (khuyến nghị tối thiểu ${minBufferMinutes} phút).`,
          });
        }
      }
    }
  }

  return conflicts;
}

/**
 * Thuật toán Tự động Lập lịch & Sắp xếp lại lịch trình thông minh (Auto-Reschedule & Unified Constraints)
 * Sử dụng `isCheckinActivity` (tránh nhầm "gửi hành lý" buổi sáng thành check-in >= 14:00),
 * tôn trọng thời gian di chuyển thực tế giữa các điểm và khung giờ ngày (`dayStartMinutes..dayEndMinutes`).
 */
export function autoArrangeDayActivities(
  activities: Activity[],
  options: {
    dayStartClock?: string;
    defaultBufferMinutes?: number;
    keepCompletedAnchored?: boolean;
    waypoints?: readonly Partial<Waypoint>[];
    rules?: ScheduleRules;
    matrix?: TravelMatrix | null;
  } = {},
): {
  reorderedActivities: Activity[];
  adjustments: ActivityTimeAdjustment[];
  conflicts: ScheduleConflict[];
  validation: DayValidationReport;
} {
  const rules = options.rules ?? parseRules(null);
  const effectiveRules: ScheduleRules = {
    ...rules,
    bufferMinutes: options.defaultBufferMinutes ?? rules.bufferMinutes,
    ...(options.dayStartClock
      ? { dayStartMinutes: parseClock(options.dayStartClock) ?? rules.dayStartMinutes }
      : {}),
  };
  const waypoints = options.waypoints ?? [];
  const matrixLookup = createMatrixLookup(options.matrix, effectiveRules);

  if (!activities || activities.length === 0) {
    return {
      reorderedActivities: [],
      adjustments: [],
      conflicts: [],
      validation: validateDayScheduleLayout([], [...waypoints], effectiveRules, matrixLookup),
    };
  }

  const {
    defaultBufferMinutes = 20,
    keepCompletedAnchored = true,
  } = options;

  const conflicts = detectDayScheduleConflicts(activities, defaultBufferMinutes, options.rules);

  const sorted = [...activities].sort((a, b) => parseMinutes(a.timeStart) - parseMinutes(b.timeStart));

  // Nếu có waypoints/matrix hoặc rules được truyền vào, dùng bộ lập lịch thống nhất tôn trọng thời gian di chuyển thực tế, openHours & dayEndMinutes
  const scheduledOutcome = scheduleOrderedActivities(sorted, waypoints, effectiveRules, options.matrix, {
    keepCompletedAnchored,
    respectOriginalStartWhenLater: true,
    dayStartOverride: options.dayStartClock ? parseMinutes(options.dayStartClock) : undefined,
  });

  const adjustments: ActivityTimeAdjustment[] = [];
  const reorderedActivities = scheduledOutcome.activities;

  for (let i = 0; i < sorted.length; i += 1) {
    const orig = sorted[i];
    const next = reorderedActivities[i];
    if (!next) continue;

    if (next.timeStart !== orig.timeStart || next.timeEnd !== orig.timeEnd) {
      const origStart = parseMinutes(orig.timeStart);
      const origEnd = parseMinutes(orig.timeEnd);
      let reason = 'Tự động phân bổ lại khung giờ hợp lệ theo quy tắc vận hành';
      if (origEnd <= origStart) {
        reason = 'Sửa lỗi giờ kết thúc sớm hơn giờ bắt đầu';
      } else if (isCheckinActivity(orig) && origStart < 14 * 60) {
        reason = 'Cân chỉnh giờ nhận phòng khách sạn từ 14:00';
      } else if (i > 0 && origStart < parseMinutes(reorderedActivities[i - 1].timeEnd)) {
        reason = 'Loại bỏ chồng chéo & chèn đủ thời gian di chuyển giữa 2 điểm';
      } else {
        reason = 'Điều chỉnh thời gian di chuyển & khung giờ mở cửa hợp lệ';
      }

      adjustments.push({
        activityId: orig.id,
        activityTitle: orig.title,
        originalTimeStart: orig.timeStart,
        originalTimeEnd: orig.timeEnd,
        newTimeStart: next.timeStart,
        newTimeEnd: next.timeEnd,
        reason,
      });
    }
  }

  return {
    reorderedActivities,
    adjustments,
    conflicts,
    validation: scheduledOutcome.validation,
  };
}

/**
 * Tự động sắp xếp lại lịch trình cho một ngày cụ thể trong chuyến đi
 */
export function autoArrangeDay(
  day: DaySchedule,
  defaultBuffer = 20,
  options: {
    optimizeRouteOrder?: boolean;
    algorithm?: RoutingAlgorithmId;
    rules?: ScheduleRules;
    matrix?: TravelMatrix | null;
    waypoints?: readonly Partial<Waypoint>[];
  } = {},
): AutoArrangeResult {
  const {
    optimizeRouteOrder = false,
    algorithm = 'exact_dp',
    rules = parseRules(null),
    matrix = null,
    waypoints = [],
  } = options;

  if (optimizeRouteOrder) {
    const conflicts = detectDayScheduleConflicts(day.activities, defaultBuffer, options.rules);
    const tspRes = optimizeDayActivitiesByRoute(day, {
      defaultBufferMinutes: defaultBuffer,
      waypoints,
      rules,
      matrix,
      algorithm,
    });
    const origById = new Map(day.activities.map((a) => [a.id, a]));
    const adjustments: ActivityTimeAdjustment[] = [];

    tspRes.updatedDay.activities.forEach((act, newIdx) => {
      const orig = origById.get(act.id);
      if (!orig) return;
      const origIdx = day.activities.findIndex((a) => a.id === act.id);
      if (
        origIdx !== newIdx ||
        orig.timeStart !== act.timeStart ||
        orig.timeEnd !== act.timeEnd
      ) {
        adjustments.push({
          activityId: act.id,
          activityTitle: act.title,
          originalTimeStart: orig.timeStart,
          originalTimeEnd: orig.timeEnd,
          newTimeStart: act.timeStart,
          newTimeEnd: act.timeEnd,
          reason:
            tspRes.changedOrder && origIdx !== newIdx
              ? `Tối ưu thứ tự #${origIdx + 1} → #${newIdx + 1} (${tspRes.algorithmUsed === 'exact_dp' ? 'Exact DP' : tspRes.algorithmUsed.toUpperCase()})`
              : `Cân chỉnh khung giờ di chuyển & đệm ≥ ${defaultBuffer} phút`,
        });
      }
    });

    const algoTag =
      tspRes.algorithmUsed === 'exact_dp'
        ? 'Exact DP (TSPTW)'
        : tspRes.algorithmUsed === 'ils'
          ? 'ILS + Or-opt'
          : 'NN + 2-opt';

    const summaryMessage = tspRes.changedOrder
      ? `Đã tối ưu lộ trình bằng ${algoTag} (tiết kiệm ${tspRes.savedKm} km / ${tspRes.savedPercent}%), kiểm tra ${tspRes.validation.errorCount} vi phạm.`
      : `Thứ tự điểm dừng đã ngắn nhất theo ${algoTag}; các khung giờ đã được cân chỉnh hợp lệ.`;

    return {
      updatedDay: tspRes.updatedDay,
      conflictsFound: conflicts.length,
      conflicts,
      adjustments,
      summaryMessage,
      validation: tspRes.validation,
      routeOptimization: {
        originalKm: tspRes.originalKm,
        optimizedKm: tspRes.optimizedKm,
        savedKm: tspRes.savedKm,
        savedPercent: tspRes.savedPercent,
        changedOrder: tspRes.changedOrder,
        originalStopNames: tspRes.originalStopNames,
        orderedStopNames: tspRes.orderedStopNames,
        algorithmUsed: tspRes.algorithmUsed,
        runtimeMs: tspRes.runtimeMs,
        travelMinutes: tspRes.travelMinutes,
      },
    };
  }

  const { reorderedActivities, adjustments, conflicts, validation } = autoArrangeDayActivities(day.activities, {
    defaultBufferMinutes: defaultBuffer,
    waypoints,
    rules: { ...rules, bufferMinutes: defaultBuffer },
    matrix,
  });

  const updatedDay: DaySchedule = {
    ...day,
    activities: reorderedActivities,
    hasWarning: !validation.valid,
  };

  const summaryMessage =
    adjustments.length === 0
      ? 'Lịch trình ngày này đã cân đối và tuân thủ các quy tắc khung giờ.'
      : `Đã tự động điều chỉnh ${adjustments.length} hoạt động: loại bỏ chồng chéo, chèn đủ thời gian di chuyển & kiểm tra khung giờ.`;

  return {
    updatedDay,
    conflictsFound: conflicts.length,
    conflicts,
    adjustments,
    summaryMessage,
    validation,
  };
}

/**
 * Tự động sắp xếp lại lịch trình cho toàn bộ tất cả các ngày trong chuyến đi
 */
export function autoArrangeEntireTrip(
  trip: TripData,
  options: {
    defaultBuffer?: number;
    optimizeRouteOrder?: boolean;
    algorithm?: RoutingAlgorithmId;
    rules?: ScheduleRules;
    matrix?: TravelMatrix | null;
  } = {},
): {
  updatedTrip: TripData;
  totalAdjustmentsCount: number;
  totalViolationsCount: number;
  dayAdjustments: { dayIndex: number; adjustments: ActivityTimeAdjustment[]; validation: DayValidationReport }[];
  routeOptimization?: RouteOptimizationMetrics;
} {
  const {
    defaultBuffer = 20,
    optimizeRouteOrder = false,
    algorithm = 'exact_dp',
    rules = parseRules(null),
    matrix = null,
  } = options;

  if (optimizeRouteOrder) {
    const tspTripRes = optimizeTripByRouteTSP(trip, {
      defaultBufferMinutes: defaultBuffer,
      rules,
      matrix,
      algorithm,
    });
    let totalAdjustmentsCount = 0;
    const dayAdjustments: { dayIndex: number; adjustments: ActivityTimeAdjustment[]; validation: DayValidationReport }[] = [];

    trip.days.forEach((origDay, dIdx) => {
      const nextDay = tspTripRes.updatedTrip.days[dIdx];
      const dayStat = tspTripRes.dayResults[dIdx];
      if (!nextDay || !dayStat) return;
      const origById = new Map(origDay.activities.map((a) => [a.id, a]));
      const adjs: ActivityTimeAdjustment[] = [];
      nextDay.activities.forEach((act, newIdx) => {
        const orig = origById.get(act.id);
        if (!orig) return;
        const origIdx = origDay.activities.findIndex((a) => a.id === act.id);
        if (origIdx !== newIdx || orig.timeStart !== act.timeStart || orig.timeEnd !== act.timeEnd) {
          adjs.push({
            activityId: act.id,
            activityTitle: act.title,
            originalTimeStart: orig.timeStart,
            originalTimeEnd: orig.timeEnd,
            newTimeStart: act.timeStart,
            newTimeEnd: act.timeEnd,
            reason:
              origIdx !== newIdx
                ? `Tối ưu thứ tự #${origIdx + 1} → #${newIdx + 1}`
                : 'Cân chỉnh giờ di chuyển & đệm',
          });
        }
      });
      if (adjs.length > 0) {
        totalAdjustmentsCount += adjs.length;
        dayAdjustments.push({
          dayIndex: origDay.dayIndex,
          adjustments: adjs,
          validation: dayStat.validation,
        });
      }
    });

    return {
      updatedTrip: tspTripRes.updatedTrip,
      totalAdjustmentsCount,
      totalViolationsCount: tspTripRes.totalViolationsCount,
      dayAdjustments,
      routeOptimization: {
        originalKm: tspTripRes.originalKm,
        optimizedKm: tspTripRes.optimizedKm,
        savedKm: tspTripRes.savedKm,
        savedPercent: tspTripRes.savedPercent,
        changedOrder: tspTripRes.changedDaysCount > 0,
        algorithmUsed: algorithm,
      },
    };
  }

  let totalAdjustmentsCount = 0;
  let totalViolationsCount = 0;
  const dayAdjustments: { dayIndex: number; adjustments: ActivityTimeAdjustment[]; validation: DayValidationReport }[] = [];

  const updatedDays = trip.days.map((day) => {
    const res = autoArrangeDay(day, defaultBuffer, {
      optimizeRouteOrder: false,
      rules,
      matrix,
      waypoints: trip.waypoints,
    });
    totalViolationsCount += res.validation?.errorCount ?? 0;
    if (res.adjustments.length > 0) {
      totalAdjustmentsCount += res.adjustments.length;
      dayAdjustments.push({
        dayIndex: day.dayIndex,
        adjustments: res.adjustments,
        validation: res.validation!,
      });
    }
    return res.updatedDay;
  });

  const updatedTrip: TripData = {
    ...trip,
    days: updatedDays,
  };

  return { updatedTrip, totalAdjustmentsCount, totalViolationsCount, dayAdjustments };
}
