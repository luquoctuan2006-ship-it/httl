import type { Activity, DaySchedule, TripData, Waypoint } from '../../types/travel';
import {
  parseClock,
  parseRules,
  type DayValidationReport,
  type ScheduleRules,
} from '../schedule/scheduleValidator';
import { estimateRoadDistanceKm, haversineDistanceKm } from './routeProgress';
import { createMatrixLookup, type TravelMatrix } from './travelMatrix';
import { syncTripRouteMetadata } from './tripRouteSync';
import {
  optimizeStopSequenceWithAlgorithm,
  resolveSolverActivityCoords,
  solveDayScheduleOptimal,
  type RoutingAlgorithmId,
} from './ttdpSolver';

export interface TspRoutePoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  locked?: boolean;
}

export interface TspSequenceResult {
  orderedIds: string[];
  orderedPoints: TspRoutePoint[];
  originalKm: number;
  optimizedKm: number;
  savedKm: number;
  savedPercent: number;
  changedOrder: boolean;
  algorithmUsed?: Exclude<RoutingAlgorithmId, 'original'>;
  isExactOptimal?: boolean;
}

export interface DayRouteTspResult {
  updatedDay: DaySchedule;
  orderedStopNames: string[];
  originalStopNames: string[];
  originalKm: number;
  optimizedKm: number;
  savedKm: number;
  savedPercent: number;
  changedOrder: boolean;
  reorderedCount: number;
  algorithmUsed: RoutingAlgorithmId;
  travelMinutes: number;
  runtimeMs: number;
  validation: DayValidationReport;
}

export interface TripRouteTspResult {
  updatedTrip: TripData;
  originalKm: number;
  optimizedKm: number;
  savedKm: number;
  savedPercent: number;
  changedDaysCount: number;
  totalViolationsCount: number;
  dayResults: {
    dayIndex: number;
    originalKm: number;
    optimizedKm: number;
    savedKm: number;
    changedOrder: boolean;
    orderedStopNames: string[];
    validation: DayValidationReport;
    algorithmUsed: RoutingAlgorithmId;
    runtimeMs: number;
  }[];
}

export function resolveActivityCoordinate(
  activity: Activity,
  waypoints: readonly Partial<Waypoint>[] = [],
): { lat: number; lng: number } | null {
  return resolveSolverActivityCoords(activity, waypoints);
}

export function computePointSequenceKm(
  points: readonly Pick<TspRoutePoint, 'lat' | 'lng'>[],
  mode: 'road_estimate' | 'haversine' = 'road_estimate',
  matrix?: TravelMatrix | null,
): number {
  if (points.length < 2) return 0;
  let total = 0;
  const lookup = matrix ? createMatrixLookup(matrix) : null;
  for (let i = 1; i < points.length; i += 1) {
    if (mode === 'haversine') {
      total += haversineDistanceKm(points[i - 1], points[i]);
    } else if (lookup) {
      total += lookup(points[i - 1], points[i])?.distanceKm ?? estimateRoadDistanceKm(points[i - 1], points[i]);
    } else {
      total += estimateRoadDistanceKm(points[i - 1], points[i]);
    }
  }
  return Number(total.toFixed(1));
}

/**
 * Tối ưu thứ tự điểm dừng bằng Held-Karp Exact DP (khi đoạn di động <= 10 điểm)
 * hoặc Iterated Local Search (ILS + Or-opt + 2-opt) cho quy mô lớn hơn,
 * sử dụng chung một ma trận khoảng cách đường bộ (`TravelMatrix` / `ROAD_FACTOR = 1.3`).
 * Giữ cố định điểm xuất phát và các điểm đã khóa (`locked`).
 */
export function optimizeStopSequenceTSP(
  points: readonly TspRoutePoint[],
  options: {
    anchorFirst?: boolean;
    algorithm?: Exclude<RoutingAlgorithmId, 'original'>;
    matrix?: TravelMatrix | null;
    rules?: ScheduleRules;
  } = {},
): TspSequenceResult {
  const { anchorFirst = true, algorithm = 'exact_dp', matrix = null, rules } = options;
  const res = optimizeStopSequenceWithAlgorithm(points, {
    anchorFirst,
    algorithm,
    matrix,
    rules,
  });
  return {
    orderedIds: res.orderedIds,
    orderedPoints: res.orderedPoints,
    originalKm: res.originalKm,
    optimizedKm: res.optimizedKm,
    savedKm: res.savedKm,
    savedPercent: res.savedPercent,
    changedOrder: res.changedOrder,
    algorithmUsed: res.algorithmUsed,
    isExactOptimal: res.isExactOptimal,
  };
}

function withCustomBuffer(baseRules: ScheduleRules, bufferOverride?: number): ScheduleRules {
  if (typeof bufferOverride !== 'number' || !Number.isFinite(bufferOverride) || bufferOverride < 0) {
    return baseRules;
  }
  return {
    ...baseRules,
    bufferMinutes: bufferOverride,
  };
}

/**
 * Tối ưu thứ tự & khung giờ hoạt động trong 1 ngày qua bộ giải thống nhất (`ttdpSolver`)
 * và kiểm tra ràng buộc khả thi (`scheduleValidator`).
 */
export function optimizeDayActivitiesByRoute(
  day: DaySchedule,
  options: {
    defaultBufferMinutes?: number;
    keepCompletedAnchored?: boolean;
    waypoints?: readonly Partial<Waypoint>[];
    rules?: ScheduleRules;
    matrix?: TravelMatrix | null;
    algorithm?: RoutingAlgorithmId;
  } = {},
): DayRouteTspResult {
  const {
    defaultBufferMinutes,
    keepCompletedAnchored = true,
    waypoints = [],
    rules = parseRules(null),
    matrix = null,
    algorithm = 'exact_dp',
  } = options;

  const effectiveRules = withCustomBuffer(rules, defaultBufferMinutes);
  const sortedOrig = [...(day.activities || [])].sort(
    (a, b) => (parseClock(a.timeStart) ?? 0) - (parseClock(b.timeStart) ?? 0),
  );

  if (sortedOrig.length < 2) {
    const emptyRes = solveDayScheduleOptimal(
      { ...day, activities: sortedOrig },
      {
        waypoints,
        rules: effectiveRules,
        matrix,
        algorithm: 'original',
        keepCompletedAnchored,
      },
    );
    return {
      updatedDay: { ...day, activities: sortedOrig },
      orderedStopNames: sortedOrig.map((a) => a.location?.trim() || a.title),
      originalStopNames: sortedOrig.map((a) => a.location?.trim() || a.title),
      originalKm: 0,
      optimizedKm: 0,
      savedKm: 0,
      savedPercent: 0,
      changedOrder: false,
      reorderedCount: 0,
      algorithmUsed: algorithm,
      travelMinutes: 0,
      runtimeMs: emptyRes.runtimeMs,
      validation: emptyRes.validation,
    };
  }

  const solved = solveDayScheduleOptimal(day, {
    waypoints,
    rules: effectiveRules,
    matrix,
    algorithm,
    keepCompletedAnchored,
    respectOriginalStartWhenLater: false,
  });

  return {
    updatedDay: solved.updatedDay,
    orderedStopNames: solved.orderedStopNames,
    originalStopNames: solved.originalStopNames,
    originalKm: solved.originalKm,
    optimizedKm: solved.optimizedKm,
    savedKm: solved.savedKm,
    savedPercent: solved.savedPercent,
    changedOrder: solved.changedOrder,
    reorderedCount: solved.reorderedCount,
    algorithmUsed: solved.algorithmUsed,
    travelMinutes: solved.travelMinutes,
    runtimeMs: solved.runtimeMs,
    validation: solved.validation,
  };
}

/**
 * Tối ưu lộ trình cho toàn bộ các ngày trong chuyến đi qua TTDP/TSP Solver & Validator,
 * đồng thời cập nhật danh sách waypoints và tổng quãng đường `totalKm`.
 */
export function optimizeTripByRouteTSP(
  trip: TripData,
  options: {
    defaultBufferMinutes?: number;
    rules?: ScheduleRules;
    matrix?: TravelMatrix | null;
    algorithm?: RoutingAlgorithmId;
  } = {},
): TripRouteTspResult {
  const {
    defaultBufferMinutes,
    rules = parseRules(null),
    matrix = null,
    algorithm = 'exact_dp',
  } = options;
  const dayResults: TripRouteTspResult['dayResults'] = [];
  let totalOriginalKm = 0;
  let totalOptimizedKm = 0;
  let changedDaysCount = 0;
  let totalViolationsCount = 0;

  const updatedDays = (trip.days || []).map((day) => {
    const res = optimizeDayActivitiesByRoute(day, {
      defaultBufferMinutes,
      waypoints: trip.waypoints,
      rules,
      matrix,
      algorithm,
    });
    totalOriginalKm += res.originalKm;
    totalOptimizedKm += res.optimizedKm;
    totalViolationsCount += res.validation.errorCount;
    if (res.changedOrder) changedDaysCount += 1;
    dayResults.push({
      dayIndex: day.dayIndex,
      originalKm: res.originalKm,
      optimizedKm: res.optimizedKm,
      savedKm: res.savedKm,
      changedOrder: res.changedOrder,
      orderedStopNames: res.orderedStopNames,
      validation: res.validation,
      algorithmUsed: res.algorithmUsed,
      runtimeMs: res.runtimeMs,
    });
    return res.updatedDay;
  });

  const syncedTrip = syncTripRouteMetadata({
    ...trip,
    days: updatedDays,
  });

  const roundedOrig = Number(totalOriginalKm.toFixed(1));
  const roundedOpt = Number(totalOptimizedKm.toFixed(1));
  const savedKm = Number(Math.max(0, roundedOrig - roundedOpt).toFixed(1));
  const savedPercent = roundedOrig > 0 ? Math.round((savedKm / roundedOrig) * 100) : 0;

  return {
    updatedTrip: syncedTrip,
    originalKm: roundedOrig,
    optimizedKm: roundedOpt,
    savedKm,
    savedPercent,
    changedDaysCount,
    totalViolationsCount,
    dayResults,
  };
}
