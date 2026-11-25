import { makeRoadLegKey, estimateRoadDistanceKm } from './routeProgress';
import {
  estimateTravelMinutes,
  parseRules,
  type ScheduleRules,
  type TravelMatrixLeg,
  type TravelMatrixLookup,
} from '../schedule/scheduleValidator';

export interface MatrixPoint {
  lat: number;
  lng: number;
}

export interface TravelMatrix {
  source: 'osrm-table' | 'road-estimate';
  pointKeys: string[];
  distancesKm: number[][];
  durationsMin: number[][];
  legMap: ReadonlyMap<string, TravelMatrixLeg>;
}

export function makeMatrixCoordKey(pt: MatrixPoint): string {
  return `${pt.lat.toFixed(5)},${pt.lng.toFixed(5)}`;
}

/**
 * Xây dựng ma trận khoảng cách (km) và thời gian (phút) đồng nhất theo ROAD_FACTOR = 1.3
 * và tốc độ trong ScheduleRules khi chưa có OSRM Table API.
 */
export function buildFallbackTravelMatrix(
  points: readonly MatrixPoint[],
  rules: ScheduleRules = parseRules(null),
): TravelMatrix {
  const n = points.length;
  const pointKeys = points.map(makeMatrixCoordKey);
  const distancesKm: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const durationsMin: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const legMap = new Map<string, TravelMatrixLeg>();

  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      const distanceKm = estimateRoadDistanceKm(points[i], points[j]);
      const durationMinutes =
        distanceKm <= 0 ? 0 : Math.max(2, Math.ceil(estimateTravelMinutes(points[i], points[j], rules, false)));
      distancesKm[i][j] = distanceKm;
      durationsMin[i][j] = durationMinutes;
      legMap.set(makeRoadLegKey(points[i], points[j]), { distanceKm, durationMinutes });
    }
  }

  return {
    source: 'road-estimate',
    pointKeys,
    distancesKm,
    durationsMin,
    legMap,
  };
}

/**
 * Tạo TravelMatrix hoàn chỉnh từ kết quả OSRM Table API (`distancesKm`, `durationsMin`),
 * tự động điền fallback thống nhất nếu ô nào bị null/thiếu.
 */
export function buildTravelMatrixFromArrays(
  points: readonly MatrixPoint[],
  distancesKm: readonly (readonly (number | null)[])[],
  durationsMin: readonly (readonly (number | null)[])[],
  source: 'osrm-table' | 'road-estimate' = 'osrm-table',
  rules: ScheduleRules = parseRules(null),
): TravelMatrix {
  const fallback = buildFallbackTravelMatrix(points, rules);
  const n = points.length;
  const cleanDistances = fallback.distancesKm.map((row) => [...row]);
  const cleanDurations = fallback.durationsMin.map((row) => [...row]);
  const legMap = new Map<string, TravelMatrixLeg>(fallback.legMap);

  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      const dKm = distancesKm[i]?.[j];
      const dMin = durationsMin[i]?.[j];
      if (
        typeof dKm === 'number' &&
        Number.isFinite(dKm) &&
        dKm >= 0 &&
        typeof dMin === 'number' &&
        Number.isFinite(dMin) &&
        dMin >= 0
      ) {
        const roundedKm = Number(dKm.toFixed(1));
        const roundedMin = roundedKm < 0.05 ? 0 : Math.max(1, Math.round(dMin));
        cleanDistances[i][j] = roundedKm;
        cleanDurations[i][j] = roundedMin;
        legMap.set(makeRoadLegKey(points[i], points[j]), {
          distanceKm: roundedKm,
          durationMinutes: roundedMin,
        });
      }
    }
  }

  return {
    source,
    pointKeys: fallback.pointKeys,
    distancesKm: cleanDistances,
    durationsMin: cleanDurations,
    legMap,
  };
}

export function createMatrixLookup(
  matrix?: TravelMatrix | null,
  rules: ScheduleRules = parseRules(null),
): TravelMatrixLookup {
  return (from, to) => {
    const key = makeRoadLegKey(from, to);
    const hit = matrix?.legMap.get(key);
    if (hit) return hit;
    const distanceKm = estimateRoadDistanceKm(from, to);
    const durationMinutes =
      distanceKm <= 0 ? 0 : Math.max(2, Math.ceil(estimateTravelMinutes(from, to, rules, false)));
    return { distanceKm, durationMinutes };
  };
}
