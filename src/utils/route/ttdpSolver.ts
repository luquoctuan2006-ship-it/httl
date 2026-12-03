import type { Activity, DaySchedule, Waypoint } from '../../types/travel';
import type {
  CandidatePlaceItem,
  EditableAiActivity,
  EditableAiDay,
  PlanningMethodId,
} from '../../components/modals/trip-planner/aiPlannerHelpers';
import { normalizeActivityType } from '../../components/modals/trip-planner/helpers';
import {
  effectiveBufferMinutes,
  estimateTravelMinutes,
  formatClock,
  isCheckinActivity,
  parseClock,
  parseRules,
  parseTimeRange,
  validateDayScheduleLayout,
  type DayValidationReport,
  type ScheduleRules,
} from '../schedule/scheduleValidator';
import { estimateRoadDistanceKm } from './routeProgress';
import { createMatrixLookup, type TravelMatrix } from './travelMatrix';
import { isLegacyHashedCoordinate, lookupCoordinates, normalizeVietnameseText } from './vietnamGeo';

export type RoutingAlgorithmId =
  | 'original'
  | 'nearest_neighbor'
  | 'nn_2opt'
  | 'ils'
  | 'exact_dp';

export interface RouteNode {
  id: string;
  name: string;
  lat: number;
  lng: number;
  locked?: boolean;
}

export interface ScheduledDayOutcome {
  activities: Activity[];
  validation: DayValidationReport;
  totalKm: number;
  travelMinutes: number;
  endClock: string;
}

export interface DayOptimalSolveResult {
  algorithmUsed: RoutingAlgorithmId;
  updatedDay: DaySchedule;
  orderedStopNames: string[];
  originalStopNames: string[];
  originalKm: number;
  optimizedKm: number;
  savedKm: number;
  savedPercent: number;
  changedOrder: boolean;
  reorderedCount: number;
  travelMinutes: number;
  validation: DayValidationReport;
  originalValidation: DayValidationReport;
  runtimeMs: number;
}

export interface AlgorithmBenchmarkRow {
  algorithm: RoutingAlgorithmId;
  label: string;
  totalKm: number;
  travelMinutes: number;
  hardViolations: number;
  softWarnings: number;
  makespanEndClock: string;
  runtimeMs: number;
  orderedStopNames: string[];
  isExactOptimal: boolean;
}

export interface TtdpCandidateSolveResult {
  selectedCandidateIds: string[];
  days: EditableAiDay[];
  dayValidations: Record<number, DayValidationReport>;
  totalKm: number;
  estimatedTotalVnd: number;
  utilityScore: number;
  totalHardViolations: number;
  totalSoftWarnings: number;
  runtimeMs: number;
  solverMethod: 'branch_and_bound_exact' | 'utility_insertion_swap';
  modelAssumptions: string;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function isUsableCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    (Math.abs(lat) > 0.0001 || Math.abs(lng) > 0.0001)
  );
}

export function resolveSolverActivityCoords(
  activity: Pick<Activity, 'title' | 'location' | 'coordinates'>,
  waypoints: readonly Partial<Waypoint>[] = [],
): { lat: number; lng: number } | null {
  if (
    activity.coordinates &&
    isUsableCoord(activity.coordinates.lat, activity.coordinates.lng) &&
    !isLegacyHashedCoordinate(
      activity.location || activity.title,
      activity.coordinates.lat,
      activity.coordinates.lng,
    )
  ) {
    return { lat: activity.coordinates.lat, lng: activity.coordinates.lng };
  }
  const haystack = `${activity.title ?? ''} ${activity.location ?? ''}`.toLowerCase();
  for (const wp of waypoints) {
    const name = typeof wp.name === 'string' ? wp.name.trim().toLowerCase() : '';
    if (name.length >= 2 && haystack.includes(name) && isUsableCoord(wp.lat, wp.lng)) {
      return { lat: wp.lat as number, lng: wp.lng as number };
    }
  }
  return lookupCoordinates(activity.location || activity.title);
}

function edgeDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  matrix?: TravelMatrix | null,
  rules?: ScheduleRules,
): number {
  if (matrix) {
    const leg = createMatrixLookup(matrix, rules)(a, b);
    if (leg) return leg.distanceKm;
  }
  return estimateRoadDistanceKm(a, b);
}

function edgeTravelMinutes(
  from: { lat: number; lng: number; title?: string; location?: string },
  to: { lat: number; lng: number; title?: string; location?: string },
  rules: ScheduleRules,
  matrix?: TravelMatrix | null,
): number {
  const isPass = /đèo/i.test(`${from.title || ''} ${from.location || ''} ${to.title || ''} ${to.location || ''}`);
  if (!isPass && matrix) {
    const leg = matrix.legMap.get(`${from.lat.toFixed(5)},${from.lng.toFixed(5)}->${to.lat.toFixed(5)},${to.lng.toFixed(5)}`);
    if (leg) return leg.durationMinutes;
  }
  const km = estimateRoadDistanceKm(from, to);
  if (km <= 0) return 0;
  return Math.max(2, Math.ceil(estimateTravelMinutes(from, to, rules, isPass)));
}

function parseOpenWindow(raw?: string): { start: number; end: number } | null {
  if (!raw || typeof raw !== 'string') return null;
  const parsed = parseTimeRange(raw.replace(/\s*(đến|to)\s*/i, ' - '));
  if (!parsed || parsed.end === null || parsed.end <= parsed.start) return null;
  return { start: parsed.start, end: parsed.end };
}

function findWaypointOpenHours(
  activity: Pick<Activity, 'title' | 'location'> & { openHours?: string },
  waypoints: readonly Partial<Waypoint>[],
): { start: number; end: number } | null {
  const own = parseOpenWindow(activity.openHours);
  if (own) return own;
  const haystack = `${activity.title ?? ''} ${activity.location ?? ''}`.toLowerCase();
  const wp = waypoints.find(
    (w) => typeof w.name === 'string' && w.name.trim().length >= 2 && haystack.includes(w.name.trim().toLowerCase()),
  );
  return parseOpenWindow(wp?.openHours);
}

// ───────────────────────────── Segment Solvers ─────────────────────────────

function segmentTourDistance(
  segment: readonly RouteNode[],
  leftAnchor: RouteNode | null,
  rightAnchor: RouteNode | null,
  dist: (a: RouteNode, b: RouteNode) => number,
): number {
  if (segment.length === 0) return 0;
  let sum = leftAnchor ? dist(leftAnchor, segment[0]) : 0;
  for (let i = 1; i < segment.length; i += 1) {
    sum += dist(segment[i - 1], segment[i]);
  }
  if (rightAnchor) {
    sum += dist(segment[segment.length - 1], rightAnchor);
  }
  return sum;
}

function solveSegmentNN(
  segment: readonly RouteNode[],
  leftAnchor: RouteNode | null,
  dist: (a: RouteNode, b: RouteNode) => number,
  seedStartIdx?: number,
): RouteNode[] {
  const remaining = [...segment];
  const result: RouteNode[] = [];
  if (typeof seedStartIdx === 'number' && seedStartIdx >= 0 && seedStartIdx < remaining.length) {
    result.push(remaining.splice(seedStartIdx, 1)[0]);
  }
  while (remaining.length > 0) {
    const last = result[result.length - 1] ?? leftAnchor;
    let bestIdx = 0;
    if (last) {
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i += 1) {
        const d = dist(last, remaining[i]);
        if (d < bestDist - 1e-6) {
          bestDist = d;
          bestIdx = i;
        }
      }
    }
    result.push(remaining.splice(bestIdx, 1)[0]);
  }
  return result;
}

function runTwoOptAndOrOpt(
  initial: readonly RouteNode[],
  leftAnchor: RouteNode | null,
  rightAnchor: RouteNode | null,
  dist: (a: RouteNode, b: RouteNode) => number,
  includeOrOpt: boolean,
): RouteNode[] {
  const path = [...initial];
  let improved = true;
  let guard = 0;

  while (improved && guard < 150) {
    improved = false;
    guard += 1;

    // 2-opt
    for (let i = 0; i < path.length - 1; i += 1) {
      for (let j = i + 1; j < path.length; j += 1) {
        const beforeA = i > 0 ? path[i - 1] : leftAnchor;
        const afterB = j + 1 < path.length ? path[j + 1] : rightAnchor;
        const currEdges =
          (beforeA ? dist(beforeA, path[i]) : 0) + (afterB ? dist(path[j], afterB) : 0);
        const swapEdges =
          (beforeA ? dist(beforeA, path[j]) : 0) + (afterB ? dist(path[i], afterB) : 0);

        if (swapEdges + 1e-4 < currEdges) {
          let l = i;
          let r = j;
          while (l < r) {
            const tmp = path[l];
            path[l] = path[r];
            path[r] = tmp;
            l += 1;
            r -= 1;
          }
          improved = true;
        }
      }
    }

    if (!includeOrOpt || path.length < 3) continue;

    // Or-opt (relocate chains of length 1 or 2)
    const chainLengths = [1, 2];
    for (const chainLen of chainLengths) {
      if (path.length <= chainLen) continue;
      for (let i = 0; i <= path.length - chainLen; i += 1) {
        const prevI = i > 0 ? path[i - 1] : leftAnchor;
        const afterChain = i + chainLen < path.length ? path[i + chainLen] : rightAnchor;
        const removeGain =
          (prevI ? dist(prevI, path[i]) : 0) +
          (afterChain ? dist(path[i + chainLen - 1], afterChain) : 0) -
          (prevI && afterChain ? dist(prevI, afterChain) : 0);

        let bestDelta = -1e-4;
        let bestPos = -1;

        for (let pos = 0; pos <= path.length - chainLen; pos += 1) {
          if (pos === i) continue;
          const remaining = [...path.slice(0, i), ...path.slice(i + chainLen)];
          const prevP = pos > 0 ? remaining[pos - 1] : leftAnchor;
          const nextP = pos < remaining.length ? remaining[pos] : rightAnchor;
          const insertCost =
            (prevP ? dist(prevP, path[i]) : 0) +
            (nextP ? dist(path[i + chainLen - 1], nextP) : 0) -
            (prevP && nextP ? dist(prevP, nextP) : 0);
          const delta = insertCost - removeGain;
          if (delta < bestDelta) {
            bestDelta = delta;
            bestPos = pos;
          }
        }

        if (bestPos !== -1) {
          const chain = path.splice(i, chainLen);
          path.splice(bestPos, 0, ...chain);
          improved = true;
          break;
        }
      }
      if (improved) break;
    }
  }

  return path;
}

function solveSegmentILS(
  segment: readonly RouteNode[],
  leftAnchor: RouteNode | null,
  rightAnchor: RouteNode | null,
  dist: (a: RouteNode, b: RouteNode) => number,
): RouteNode[] {
  let best = runTwoOptAndOrOpt(
    solveSegmentNN(segment, leftAnchor, dist),
    leftAnchor,
    rightAnchor,
    dist,
    true,
  );
  let bestCost = segmentTourDistance(best, leftAnchor, rightAnchor, dist);

  if (segment.length <= 3) return best;

  // Deterministic multi-start + double-bridge / swap perturbation
  const numStarts = Math.min(segment.length, 6);
  for (let s = 0; s < numStarts; s += 1) {
    const candidate = runTwoOptAndOrOpt(
      solveSegmentNN(segment, leftAnchor, dist, s),
      leftAnchor,
      rightAnchor,
      dist,
      true,
    );
    const cost = segmentTourDistance(candidate, leftAnchor, rightAnchor, dist);
    if (cost + 1e-4 < bestCost) {
      best = candidate;
      bestCost = cost;
    }
  }

  // Deterministic perturbations around current best
  for (let iter = 0; iter < 10; iter += 1) {
    const perturbed = [...best];
    const a = iter % (perturbed.length - 1);
    const b = Math.min(perturbed.length - 1, a + 1 + ((iter * 3) % (perturbed.length - a - 1)));
    const tmp = perturbed[a];
    perturbed[a] = perturbed[b];
    perturbed[b] = tmp;

    if (perturbed.length >= 6) {
      const c = Math.floor(perturbed.length / 2);
      const d = perturbed.length - 1;
      const t2 = perturbed[c];
      perturbed[c] = perturbed[d];
      perturbed[d] = t2;
    }

    const improved = runTwoOptAndOrOpt(perturbed, leftAnchor, rightAnchor, dist, true);
    const cost = segmentTourDistance(improved, leftAnchor, rightAnchor, dist);
    if (cost + 1e-4 < bestCost) {
      best = improved;
      bestCost = cost;
    }
  }

  return best;
}

/**
 * Held-Karp Exact Bitmask Dynamic Programming cho đoạn di động có m <= 10 nút.
 * Tìm thứ tự tối ưu toàn cục tuyệt đối (global minimum) giữa leftAnchor và rightAnchor.
 */
export function solveSegmentExactHeldKarpDP(
  segment: readonly RouteNode[],
  leftAnchor: RouteNode | null,
  rightAnchor: RouteNode | null,
  dist: (a: RouteNode, b: RouteNode) => number,
): RouteNode[] {
  const m = segment.length;
  if (m <= 1) return [...segment];
  if (m > 10) {
    return solveSegmentILS(segment, leftAnchor, rightAnchor, dist);
  }

  const pairDist: number[][] = Array.from({ length: m }, (_, i) =>
    Array.from({ length: m }, (_, j) => (i === j ? 0 : dist(segment[i], segment[j]))),
  );
  const fullMask = (1 << m) - 1;
  const totalStates = 1 << m;
  const dp = new Float64Array(totalStates * m).fill(Infinity);
  const parent = new Int16Array(totalStates * m).fill(-1);

  for (let i = 0; i < m; i += 1) {
    const mask = 1 << i;
    dp[mask * m + i] = leftAnchor ? dist(leftAnchor, segment[i]) : 0;
  }

  for (let mask = 1; mask <= fullMask; mask += 1) {
    for (let last = 0; last < m; last += 1) {
      if ((mask & (1 << last)) === 0) continue;
      const curCost = dp[mask * m + last];
      if (!Number.isFinite(curCost)) continue;

      for (let next = 0; next < m; next += 1) {
        if ((mask & (1 << next)) !== 0) continue;
        const nextMask = mask | (1 << next);
        const candCost = curCost + pairDist[last][next];
        const idx = nextMask * m + next;
        if (candCost < dp[idx] - 1e-6) {
          dp[idx] = candCost;
          parent[idx] = last;
        }
      }
    }
  }

  let bestLast = 0;
  let bestTotal = Infinity;
  for (let last = 0; last < m; last += 1) {
    const endCost = dp[fullMask * m + last] + (rightAnchor ? dist(segment[last], rightAnchor) : 0);
    if (endCost < bestTotal - 1e-6) {
      bestTotal = endCost;
      bestLast = last;
    }
  }

  const orderedIndices: number[] = [];
  let mask = fullMask;
  let curr = bestLast;
  while (curr !== -1) {
    orderedIndices.push(curr);
    const prev = parent[mask * m + curr];
    mask ^= 1 << curr;
    curr = prev;
  }
  orderedIndices.reverse();
  return orderedIndices.map((idx) => segment[idx]);
}

export interface TimeWindowNode extends RouteNode {
  durationMin: number;
  twStart: number;
  twEnd: number;
  fixedStartMin?: number;
  fixedEndMin?: number;
  locationKey: string;
  isPass?: boolean;
}

interface TwDpLabel {
  violations: number;
  distKm: number;
  endMin: number;
  prevLast: number;
  prevLabelIdx: number;
}

/**
 * Exact Bitmask Dynamic Programming có xét Time Windows (TSPTW) cho đoạn di động m <= 10 nút.
 * Trạng thái `(mask, last)` lưu các nhãn Pareto tối giản `(violations, distKm, endMin)`:
 * ưu tiên tối thiểu hóa số vi phạm khung giờ (twStart..twEnd, dayEndMinutes, khóa check-in/bữa trưa),
 * sau đó tối thiểu hóa tổng quãng đường (km), rồi tới thời điểm kết thúc sớm nhất.
 */
export function solveSegmentTimeWindowExactDP(
  segment: readonly TimeWindowNode[],
  leftAnchor: TimeWindowNode | null,
  rightAnchor: TimeWindowNode | null,
  rules: ScheduleRules,
  matrix?: TravelMatrix | null,
): TimeWindowNode[] {
  const m = segment.length;
  if (m <= 1) return [...segment];

  const dist = (a: RouteNode, b: RouteNode) => edgeDistanceKm(a, b, matrix, rules);
  if (m > 10) {
    return solveSegmentILS(segment, leftAnchor, rightAnchor, dist) as TimeWindowNode[];
  }

  const buffer = effectiveBufferMinutes(rules);
  const gapMinBetween = (a: TimeWindowNode, b: TimeWindowNode): number => {
    const travel = edgeTravelMinutes(
      { lat: a.lat, lng: a.lng, title: a.name, location: a.locationKey },
      { lat: b.lat, lng: b.lng, title: b.name, location: b.locationKey },
      rules,
      matrix,
    );
    return Math.max(buffer, travel);
  };

  const pairDist: number[][] = Array.from({ length: m }, (_, i) =>
    Array.from({ length: m }, (_, j) => (i === j ? 0 : dist(segment[i], segment[j]))),
  );
  const pairGap: number[][] = Array.from({ length: m }, (_, i) =>
    Array.from({ length: m }, (_, j) => (i === j ? 0 : gapMinBetween(segment[i], segment[j]))),
  );

  const fullMask = (1 << m) - 1;
  const totalStates = 1 << m;
  const dp: TwDpLabel[][] = Array.from({ length: totalStates * m }, () => []);

  const insertPareto = (bucket: TwDpLabel[], cand: TwDpLabel) => {
    for (let k = 0; k < bucket.length; k += 1) {
      const ex = bucket[k];
      if (
        ex.violations <= cand.violations &&
        ex.distKm <= cand.distKm + 1e-6 &&
        ex.endMin <= cand.endMin
      ) {
        return; // Dominated by existing label
      }
    }
    const filtered = bucket.filter(
      (ex) =>
        !(
          cand.violations <= ex.violations &&
          cand.distKm <= ex.distKm + 1e-6 &&
          cand.endMin <= ex.endMin
        ),
    );
    filtered.push(cand);
    filtered.sort(
      (a, b) => a.violations - b.violations || a.distKm - b.distKm || a.endMin - b.endMin,
    );
    if (filtered.length > 8) filtered.length = 8;
    bucket.splice(0, bucket.length, ...filtered);
  };

  const leftBaseEnd = leftAnchor?.fixedEndMin ?? rules.dayStartMinutes;
  for (let i = 0; i < m; i += 1) {
    const node = segment[i];
    const startDist = leftAnchor ? dist(leftAnchor, node) : 0;
    const arrival = leftAnchor ? leftBaseEnd + gapMinBetween(leftAnchor, node) : leftBaseEnd;
    const rawStartMin = Math.max(arrival, node.twStart);
    const startMin = Math.min(rawStartMin, 24 * 60 - 31);
    const endMin = Math.min(24 * 60 - 1, Math.max(startMin + 30, rawStartMin + node.durationMin));
    const hardViol = rawStartMin > startMin || endMin > node.twEnd || endMin > rules.dayEndMinutes ? 1 : 0;
    insertPareto(dp[(1 << i) * m + i], {
      violations: hardViol,
      distKm: startDist,
      endMin,
      prevLast: -1,
      prevLabelIdx: -1,
    });
  }

  for (let mask = 1; mask <= fullMask; mask += 1) {
    for (let last = 0; last < m; last += 1) {
      if ((mask & (1 << last)) === 0) continue;
      const curLabels = dp[mask * m + last];
      if (curLabels.length === 0) continue;

      for (let next = 0; next < m; next += 1) {
        if ((mask & (1 << next)) !== 0) continue;
        const nextMask = mask | (1 << next);
        const targetBucket = dp[nextMask * m + next];
        const nextNode = segment[next];
        const stepDist = pairDist[last][next];
        const stepGap = pairGap[last][next];

        for (let lIdx = 0; lIdx < curLabels.length; lIdx += 1) {
          const cur = curLabels[lIdx];
          const arrival = cur.endMin + stepGap;
          const rawStartMin = Math.max(arrival, nextNode.twStart);
          const startMin = Math.min(rawStartMin, 24 * 60 - 31);
          const endMin = Math.min(24 * 60 - 1, Math.max(startMin + 30, rawStartMin + nextNode.durationMin));
          const stepViol = rawStartMin > startMin || endMin > nextNode.twEnd || endMin > rules.dayEndMinutes ? 1 : 0;
          insertPareto(targetBucket, {
            violations: cur.violations + stepViol,
            distKm: cur.distKm + stepDist,
            endMin,
            prevLast: last,
            prevLabelIdx: lIdx,
          });
        }
      }
    }
  }

  let bestLast = 0;
  let bestLabelIdx = 0;
  let bestViol = Infinity;
  let bestDist = Infinity;
  let bestEnd = Infinity;

  for (let last = 0; last < m; last += 1) {
    const labels = dp[fullMask * m + last];
    const extraDist = rightAnchor ? dist(segment[last], rightAnchor) : 0;
    const rightGap = rightAnchor ? gapMinBetween(segment[last], rightAnchor) : 0;
    const rightDeadline = rightAnchor?.fixedStartMin;

    for (let lIdx = 0; lIdx < labels.length; lIdx += 1) {
      const lbl = labels[lIdx];
      const rightViol =
        typeof rightDeadline === 'number' && lbl.endMin + rightGap > rightDeadline ? 1 : 0;
      const totalViol = lbl.violations + rightViol;
      const totalDist = lbl.distKm + extraDist;
      if (
        totalViol < bestViol ||
        (totalViol === bestViol &&
          (totalDist < bestDist - 1e-6 ||
            (Math.abs(totalDist - bestDist) <= 1e-6 && lbl.endMin < bestEnd)))
      ) {
        bestViol = totalViol;
        bestDist = totalDist;
        bestEnd = lbl.endMin;
        bestLast = last;
        bestLabelIdx = lIdx;
      }
    }
  }

  const orderedIndices: number[] = [];
  let mask = fullMask;
  let curr = bestLast;
  let lIdx = bestLabelIdx;
  while (curr !== -1) {
    orderedIndices.push(curr);
    const lbl = dp[mask * m + curr][lIdx];
    if (!lbl) break;
    const prevLast = lbl.prevLast;
    const prevLIdx = lbl.prevLabelIdx;
    mask ^= 1 << curr;
    curr = prevLast;
    lIdx = prevLIdx;
  }
  orderedIndices.reverse();
  return orderedIndices.map((idx) => segment[idx]);
}

export function optimizeStopSequenceWithAlgorithm(
  points: readonly RouteNode[],
  options: {
    anchorFirst?: boolean;
    algorithm?: Exclude<RoutingAlgorithmId, 'original'>;
    matrix?: TravelMatrix | null;
    rules?: ScheduleRules;
  } = {},
): {
  orderedIds: string[];
  orderedPoints: RouteNode[];
  originalKm: number;
  optimizedKm: number;
  savedKm: number;
  savedPercent: number;
  changedOrder: boolean;
  algorithmUsed: Exclude<RoutingAlgorithmId, 'original'>;
  isExactOptimal: boolean;
} {
  const { anchorFirst = true, algorithm = 'exact_dp', matrix = null, rules } = options;
  const dist = (a: RouteNode, b: RouteNode) => edgeDistanceKm(a, b, matrix, rules);

  const computePathKm = (seq: readonly RouteNode[]) => {
    if (seq.length < 2) return 0;
    let total = 0;
    for (let i = 1; i < seq.length; i += 1) {
      total += dist(seq[i - 1], seq[i]);
    }
    return Number(total.toFixed(1));
  };

  if (points.length <= 2) {
    const km = computePathKm(points);
    return {
      orderedIds: points.map((p) => p.id),
      orderedPoints: [...points],
      originalKm: km,
      optimizedKm: km,
      savedKm: 0,
      savedPercent: 0,
      changedOrder: false,
      algorithmUsed: algorithm,
      isExactOptimal: points.length <= 2 || algorithm === 'exact_dp',
    };
  }

  const isAnchor = (idx: number) => (anchorFirst && idx === 0) || Boolean(points[idx]?.locked);
  const path = [...points];
  let idx = 0;
  let anySegment = false;
  let usedExactForAllSegments = algorithm === 'exact_dp';

  while (idx < path.length) {
    if (isAnchor(idx)) {
      idx += 1;
      continue;
    }
    const segStart = idx;
    while (idx < path.length && !isAnchor(idx)) idx += 1;
    const segEnd = idx - 1;
    const segLen = segEnd - segStart + 1;
    if (segLen < 2) continue;

    const segment = path.slice(segStart, segEnd + 1);
    const leftAnchor = segStart > 0 ? path[segStart - 1] : null;
    const rightAnchor = segEnd + 1 < path.length ? path[segEnd + 1] : null;

    let solved: RouteNode[];
    if (algorithm === 'nearest_neighbor') {
      solved = solveSegmentNN(segment, leftAnchor, dist);
      usedExactForAllSegments = false;
    } else if (algorithm === 'nn_2opt') {
      solved = runTwoOptAndOrOpt(solveSegmentNN(segment, leftAnchor, dist), leftAnchor, rightAnchor, dist, false);
      usedExactForAllSegments = false;
    } else if (algorithm === 'ils') {
      solved = solveSegmentILS(segment, leftAnchor, rightAnchor, dist);
      usedExactForAllSegments = false;
    } else {
      if (segLen <= 10) {
        solved = solveSegmentExactHeldKarpDP(segment, leftAnchor, rightAnchor, dist);
      } else {
        solved = solveSegmentILS(segment, leftAnchor, rightAnchor, dist);
        usedExactForAllSegments = false;
      }
    }

    path.splice(segStart, segLen, ...solved);
    anySegment = true;
  }

  const originalKm = computePathKm(points);
  if (!anySegment) {
    return {
      orderedIds: points.map((p) => p.id),
      orderedPoints: [...points],
      originalKm,
      optimizedKm: originalKm,
      savedKm: 0,
      savedPercent: 0,
      changedOrder: false,
      algorithmUsed: algorithm,
      isExactOptimal: usedExactForAllSegments,
    };
  }

  const optimizedCandidateKm = computePathKm(path);
  const accept = optimizedCandidateKm + 0.05 < originalKm;
  const finalPoints = accept ? path : [...points];
  const optimizedKm = accept ? optimizedCandidateKm : originalKm;
  const savedKm = Number(Math.max(0, originalKm - optimizedKm).toFixed(1));
  const savedPercent = originalKm > 0 ? Math.round((savedKm / originalKm) * 100) : 0;
  const changedOrder = finalPoints.some((p, i) => p.id !== points[i].id);

  return {
    orderedIds: finalPoints.map((p) => p.id),
    orderedPoints: finalPoints,
    originalKm,
    optimizedKm,
    savedKm,
    savedPercent,
    changedOrder,
    algorithmUsed: algorithm,
    isExactOptimal: usedExactForAllSegments,
  };
}

// ───────────────────────────── Unified Day Time Scheduler ─────────────────────────────

export function scheduleOrderedActivities(
  orderedActivities: readonly (Activity & { openHours?: string })[],
  waypoints: readonly Partial<Waypoint>[],
  rules: ScheduleRules,
  matrix?: TravelMatrix | null,
  options: {
    keepCompletedAnchored?: boolean;
    respectOriginalStartWhenLater?: boolean;
    dayStartOverride?: number;
  } = {},
): ScheduledDayOutcome {
  const {
    keepCompletedAnchored = true,
    respectOriginalStartWhenLater = true,
    dayStartOverride,
  } = options;
  const buffer = effectiveBufferMinutes(rules);
  const matrixLookup = createMatrixLookup(matrix, rules);

  let pointer = Math.max(rules.dayStartMinutes, dayStartOverride ?? rules.dayStartMinutes);
  const firstOrigStart = parseClock(orderedActivities[0]?.timeStart);
  if (respectOriginalStartWhenLater && firstOrigStart !== null && firstOrigStart > pointer) {
    pointer = Math.min(firstOrigStart, rules.dayEndMinutes - 60);
  }

  let prevLocated: { lat: number; lng: number; title?: string; location?: string } | null = null;
  let totalKm = 0;
  let totalTravelMin = 0;

  const scheduled: Activity[] = orderedActivities.map((act, idx) => {
    const origStart = parseClock(act.timeStart);
    const origEnd = parseClock(act.timeEnd);
    let duration =
      origStart !== null && origEnd !== null && origEnd > origStart
        ? Math.max(30, origEnd - origStart)
        : 60;
    if (rules.priorities.elderlyPacing && act.type === 'sightseeing' && duration > 180) {
      duration = 180;
    }

    const coords = resolveSolverActivityCoords(act, waypoints);

    if (keepCompletedAnchored && (act.status === 'Hoàn tất' || act.status === 'Đang diễn ra')) {
      if (coords) {
        if (prevLocated) {
          totalKm += edgeDistanceKm(prevLocated, coords, matrix, rules);
          totalTravelMin += edgeTravelMinutes(prevLocated, coords, rules, matrix);
        }
        prevLocated = { ...coords, title: act.title, location: act.location };
      }
      if (origEnd !== null) {
        pointer = Math.max(pointer, origEnd);
      }
      return act;
    }

    let requiredGap = 0;
    let legKm = 0;
    let legMin = 0;
    if (idx > 0) {
      if (coords && prevLocated) {
        legKm = edgeDistanceKm(prevLocated, coords, matrix, rules);
        legMin = edgeTravelMinutes(prevLocated, { ...coords, title: act.title, location: act.location }, rules, matrix);
        totalKm += legKm;
        totalTravelMin += legMin;
        requiredGap = Math.max(buffer, legMin);
      } else {
        requiredGap = buffer;
      }
    }

    if (coords) {
      prevLocated = { ...coords, title: act.title, location: act.location };
    }

    let startMin = pointer + (idx > 0 ? requiredGap : 0);
    if (respectOriginalStartWhenLater && origStart !== null && origEnd !== null && origEnd > origStart) {
      startMin = Math.max(startMin, origStart);
    }

    // Check-in thực sự (>= 14:00) - KHÔNG khóa hoạt động gửi hành lý buổi sáng
    if (isCheckinActivity(act)) {
      startMin = Math.max(startMin, 14 * 60);
    }

    // Bữa trưa tự nhiên trong khung 11:30 - 13:30
    if (act.type === 'meal' && /trưa/i.test(`${act.title} ${act.details || ''}`)) {
      if (startMin < 11 * 60 + 30 && startMin + duration <= 14 * 60) {
        startMin = Math.max(startMin, 11 * 60 + 30);
      }
    }

    // Tránh nắng gắt 11:30–13:30 cho tham quan ngoài trời nếu đủ thời gian lùi qua 13:30
    if (
      rules.priorities.avoidHotNoonSun &&
      act.type === 'sightseeing' &&
      startMin < 13 * 60 + 30 &&
      startMin + duration > 11 * 60 + 30
    ) {
      const overlapNoon = Math.min(startMin + duration, 13 * 60 + 30) - Math.max(startMin, 11 * 60 + 30);
      if (overlapNoon > 30 && 13 * 60 + 30 + duration <= rules.dayEndMinutes) {
        const openWin = findWaypointOpenHours(act, waypoints);
        if (!openWin || (13 * 60 + 30 >= openWin.start && 13 * 60 + 30 + duration <= openWin.end)) {
          startMin = 13 * 60 + 30;
        }
      }
    }

    // Giờ mở cửa (openHours)
    const openWindow = rules.conflictChecks.openingHoursMismatch
      ? findWaypointOpenHours(act, waypoints)
      : null;
    if (openWindow) {
      if (startMin < openWindow.start) {
        startMin = openWindow.start;
      }
      if (startMin + duration > openWindow.end && openWindow.end - startMin >= 30) {
        duration = openWindow.end - startMin;
      }
    }

    // Bảo vệ không vượt quá dayEndMinutes nếu chỉ cần nén nhẹ thời lượng (>= 30p)
    if (startMin + duration > rules.dayEndMinutes && rules.dayEndMinutes - startMin >= 30) {
      duration = rules.dayEndMinutes - startMin;
    }

    // Tuyệt đối không để startMin >= 23:59 làm start === end (23:59–23:59)
    const safeStartMin = Math.min(startMin, 24 * 60 - 31);
    const endMin = Math.min(24 * 60 - 1, Math.max(safeStartMin + 30, safeStartMin + duration));
    pointer = endMin;

    const newStart = formatClock(safeStartMin);
    const newEnd = formatClock(endMin);
    return newStart !== act.timeStart || newEnd !== act.timeEnd
      ? { ...act, timeStart: newStart, timeEnd: newEnd }
      : act;
  });

  const validation = validateDayScheduleLayout(scheduled, [...waypoints], rules, matrixLookup);
  const lastEnd = scheduled.length > 0 ? scheduled[scheduled.length - 1].timeEnd : formatClock(rules.dayStartMinutes);

  return {
    activities: scheduled,
    validation,
    totalKm: Number(totalKm.toFixed(1)),
    travelMinutes: Math.round(totalTravelMin),
    endClock: lastEnd,
  };
}

/**
 * Chỉ neo điểm đầu tiên khi điểm đó thực sự mang ý nghĩa điểm xuất phát / hành trình cố định
 * (hoạt động đã hoàn tất/đang diễn ra, chặng di chuyển, khởi hành từ khách sạn buổi sáng không phải check-in,
 * hoặc tên khớp điểm xuất phát). Tránh neo tùy tiện điểm tham quan/ăn uống đầu tiên vốn làm tăng tới +40% quãng đường.
 */
export function shouldAnchorFirstActivity(
  firstActivity?: Activity,
  originName?: string,
): boolean {
  if (!firstActivity) return false;
  if (firstActivity.status === 'Hoàn tất' || firstActivity.status === 'Đang diễn ra') return true;
  if (firstActivity.type === 'transport') return true;
  if (firstActivity.type === 'hotel' && !isCheckinActivity(firstActivity)) return true;

  const normText = normalizeVietnameseText(`${firstActivity.title} ${firstActivity.location}`);
  if (
    /\b(xuat phat|khoi hanh|don doan|san bay|ga tau|ben xe|tap trung)\b/.test(normText)
  ) {
    return true;
  }
  if (originName) {
    const normOrig = normalizeVietnameseText(originName);
    if (normOrig.length >= 2 && normText.includes(normOrig)) return true;
  }
  return false;
}

function buildTimeWindowNodeFromActivity(
  act: Activity & { openHours?: string },
  coords: { lat: number; lng: number },
  waypoints: readonly Partial<Waypoint>[],
  rules: ScheduleRules,
  locked: boolean,
): TimeWindowNode {
  const origStart = parseClock(act.timeStart);
  const origEnd = parseClock(act.timeEnd);
  let durationMin =
    origStart !== null && origEnd !== null && origEnd > origStart
      ? Math.max(30, origEnd - origStart)
      : 60;
  if (rules.priorities.elderlyPacing && act.type === 'sightseeing' && durationMin > 180) {
    durationMin = 180;
  }

  let twStart = rules.dayStartMinutes;
  let twEnd = rules.dayEndMinutes;
  if (isCheckinActivity(act)) {
    twStart = Math.max(twStart, 14 * 60);
  }
  if (act.type === 'meal' && /trưa/i.test(`${act.title} ${act.details || ''}`)) {
    twStart = Math.max(twStart, 11 * 60 + 30);
    twEnd = Math.min(twEnd, 14 * 60 + 30);
  }
  if (
    act.type === 'meal' &&
    /ăn tối|bữa tối|cơm tối|tiệc tối|gala dinner/i.test(`${act.title} ${act.details || ''}`)
  ) {
    twStart = Math.max(twStart, 17 * 60 + 30);
  }
  const openWin = rules.conflictChecks.openingHoursMismatch
    ? findWaypointOpenHours(act, waypoints)
    : null;
  if (openWin) {
    twStart = Math.max(twStart, openWin.start);
    twEnd = Math.min(twEnd, openWin.end);
  }

  return {
    id: act.id,
    name: act.location?.trim() || act.title,
    lat: coords.lat,
    lng: coords.lng,
    locked,
    durationMin,
    twStart,
    twEnd: Math.max(twStart + 30, twEnd),
    ...(locked && origStart !== null ? { fixedStartMin: origStart } : {}),
    ...(locked && origEnd !== null ? { fixedEndMin: origEnd } : {}),
    locationKey: (act.location || act.title || '').trim().toLowerCase(),
  };
}

function optimizeStopSequenceWithTimeWindows(
  nodes: readonly TimeWindowNode[],
  options: {
    anchorFirst: boolean;
    algorithm: Exclude<RoutingAlgorithmId, 'original'>;
    matrix?: TravelMatrix | null;
    rules: ScheduleRules;
  },
): {
  orderedIds: string[];
  originalKm: number;
  optimizedKm: number;
  savedKm: number;
  savedPercent: number;
  changedOrder: boolean;
} {
  if (options.algorithm !== 'exact_dp') {
    const seqRes = optimizeStopSequenceWithAlgorithm(nodes, {
      anchorFirst: options.anchorFirst,
      algorithm: options.algorithm,
      matrix: options.matrix,
      rules: options.rules,
    });
    return {
      orderedIds: seqRes.orderedIds,
      originalKm: seqRes.originalKm,
      optimizedKm: seqRes.optimizedKm,
      savedKm: seqRes.savedKm,
      savedPercent: seqRes.savedPercent,
      changedOrder: seqRes.changedOrder,
    };
  }

  const buffer = effectiveBufferMinutes(options.rules);
  const gapMinBetween = (a: TimeWindowNode, b: TimeWindowNode): number => {
    const travel = edgeTravelMinutes(
      { lat: a.lat, lng: a.lng, title: a.name, location: a.locationKey },
      { lat: b.lat, lng: b.lng, title: b.name, location: b.locationKey },
      options.rules,
      options.matrix,
    );
    return Math.max(buffer, travel);
  };
  const countPathViolations = (seq: readonly TimeWindowNode[]): number => {
    let violations = 0;
    let curEnd = options.rules.dayStartMinutes;
    for (let i = 0; i < seq.length; i += 1) {
      const node = seq[i];
      if (node.locked && typeof node.fixedEndMin === 'number') {
        if (i > 0 && typeof node.fixedStartMin === 'number') {
          const gap = gapMinBetween(seq[i - 1], node);
          if (curEnd + gap > node.fixedStartMin) violations += 1;
        }
        curEnd = Math.max(curEnd, node.fixedEndMin);
        continue;
      }
      const arrival = i === 0 ? curEnd : curEnd + gapMinBetween(seq[i - 1], node);
      const rawStartMin = Math.max(arrival, node.twStart);
      const startMin = Math.min(rawStartMin, 24 * 60 - 31);
      const endMin = Math.min(24 * 60 - 1, Math.max(startMin + 30, rawStartMin + node.durationMin));
      if (rawStartMin > startMin || endMin > node.twEnd || endMin > options.rules.dayEndMinutes) {
        violations += 1;
      }
      curEnd = endMin;
    }
    return violations;
  };

  const dist = (a: TimeWindowNode, b: TimeWindowNode) => edgeDistanceKm(a, b, options.matrix, options.rules);
  const computePathKm = (seq: readonly TimeWindowNode[]) => {
    if (seq.length < 2) return 0;
    let total = 0;
    for (let i = 1; i < seq.length; i += 1) {
      total += dist(seq[i - 1], seq[i]);
    }
    return Number(total.toFixed(1));
  };

  if (nodes.length < 2) {
    const km = computePathKm(nodes);
    return {
      orderedIds: nodes.map((n) => n.id),
      originalKm: km,
      optimizedKm: km,
      savedKm: 0,
      savedPercent: 0,
      changedOrder: false,
    };
  }

  const isAnchor = (idx: number) => (options.anchorFirst && idx === 0) || Boolean(nodes[idx]?.locked);
  const path = [...nodes];
  let idx = 0;
  let anySegment = false;

  while (idx < path.length) {
    if (isAnchor(idx)) {
      idx += 1;
      continue;
    }
    const segStart = idx;
    while (idx < path.length && !isAnchor(idx)) idx += 1;
    const segEnd = idx - 1;
    const segLen = segEnd - segStart + 1;
    if (segLen < 2) continue;

    const segment = path.slice(segStart, segEnd + 1);
    const leftAnchor = segStart > 0 ? path[segStart - 1] : null;
    const rightAnchor = segEnd + 1 < path.length ? path[segEnd + 1] : null;
    const solved = solveSegmentTimeWindowExactDP(
      segment,
      leftAnchor,
      rightAnchor,
      options.rules,
      options.matrix,
    );
    path.splice(segStart, segLen, ...solved);
    anySegment = true;
  }

  const originalKm = computePathKm(nodes);
  if (!anySegment) {
    return {
      orderedIds: nodes.map((n) => n.id),
      originalKm,
      optimizedKm: originalKm,
      savedKm: 0,
      savedPercent: 0,
      changedOrder: false,
    };
  }

  const originalViolations = countPathViolations(nodes);
  const candidateViolations = countPathViolations(path);
  const optimizedCandidateKm = computePathKm(path);
  const accept =
    candidateViolations < originalViolations ||
    (candidateViolations === originalViolations && optimizedCandidateKm + 0.05 < originalKm);
  const finalPoints = accept ? path : [...nodes];
  const optimizedKm = accept ? optimizedCandidateKm : originalKm;
  const savedKm = Number(Math.max(0, originalKm - optimizedKm).toFixed(1));
  const savedPercent = originalKm > 0 ? Math.round((savedKm / originalKm) * 100) : 0;
  const changedOrder = finalPoints.some((p, i) => p.id !== nodes[i].id);

  return {
    orderedIds: finalPoints.map((p) => p.id),
    originalKm,
    optimizedKm,
    savedKm,
    savedPercent,
    changedOrder,
  };
}

function buildOrderedDayActivities(
  originalActivities: readonly Activity[],
  waypoints: readonly Partial<Waypoint>[],
  algorithm: RoutingAlgorithmId,
  keepCompletedAnchored: boolean,
  rules: ScheduleRules,
  matrix?: TravelMatrix | null,
  anchorFirstOverride?: boolean,
): {
  sequence: Activity[];
  originalKm: number;
  optimizedKm: number;
  savedKm: number;
  savedPercent: number;
  changedOrder: boolean;
} {
  if (algorithm === 'original' || originalActivities.length < 2) {
    const pts = originalActivities
      .map((a) => resolveSolverActivityCoords(a, waypoints))
      .filter((c): c is { lat: number; lng: number } => Boolean(c));
    let km = 0;
    for (let i = 1; i < pts.length; i += 1) {
      km += edgeDistanceKm(pts[i - 1], pts[i], matrix, rules);
    }
    const rounded = Number(km.toFixed(1));
    return {
      sequence: [...originalActivities],
      originalKm: rounded,
      optimizedKm: rounded,
      savedKm: 0,
      savedPercent: 0,
      changedOrder: false,
    };
  }

  const locatedEntries: { activity: Activity; node: TimeWindowNode }[] = [];
  for (const act of originalActivities) {
    const coords = resolveSolverActivityCoords(act, waypoints);
    if (!coords) continue;
    const isLocked =
      keepCompletedAnchored && (act.status === 'Hoàn tất' || act.status === 'Đang diễn ra');
    locatedEntries.push({
      activity: act,
      node: buildTimeWindowNodeFromActivity(act, coords, waypoints, rules, isLocked),
    });
  }

  const anchorFirst =
    typeof anchorFirstOverride === 'boolean'
      ? anchorFirstOverride
      : shouldAnchorFirstActivity(locatedEntries[0]?.activity);

  const seqResult = optimizeStopSequenceWithTimeWindows(
    locatedEntries.map((e) => e.node),
    {
      anchorFirst,
      algorithm,
      matrix,
      rules,
    },
  );

  const byId = new Map(locatedEntries.map((e) => [e.activity.id, e.activity]));
  const orderedLocated = seqResult.orderedIds
    .map((id) => byId.get(id))
    .filter((a): a is Activity => Boolean(a));

  let cursor = 0;
  const sequence = seqResult.changedOrder
    ? originalActivities.map((act) =>
        resolveSolverActivityCoords(act, waypoints) ? orderedLocated[cursor++] || act : act,
      )
    : [...originalActivities];

  return {
    sequence,
    originalKm: seqResult.originalKm,
    optimizedKm: seqResult.optimizedKm,
    savedKm: seqResult.savedKm,
    savedPercent: seqResult.savedPercent,
    changedOrder: seqResult.changedOrder,
  };
}

/**
 * Bộ giải tối ưu cho 1 ngày kết hợp thứ tự tuyến đường + lập lịch thời gian hợp lệ
 * qua bộ kiểm tra khả thi `validateDayScheduleLayout`.
 */
export function solveDayScheduleOptimal(
  day: DaySchedule,
  options: {
    waypoints?: readonly Partial<Waypoint>[];
    rules?: ScheduleRules;
    matrix?: TravelMatrix | null;
    algorithm?: RoutingAlgorithmId;
    keepCompletedAnchored?: boolean;
    respectOriginalStartWhenLater?: boolean;
    anchorFirst?: boolean;
  } = {},
): DayOptimalSolveResult {
  const startedAt = nowMs();
  const waypoints = options.waypoints ?? [];
  const rules = options.rules ?? parseRules(null);
  const matrix = options.matrix ?? null;
  const algorithm = options.algorithm ?? 'exact_dp';
  const keepCompletedAnchored = options.keepCompletedAnchored ?? true;
  const respectOriginalStartWhenLater = options.respectOriginalStartWhenLater ?? false;

  const originalActivities = [...(day.activities || [])].sort(
    (a, b) => (parseClock(a.timeStart) ?? 0) - (parseClock(b.timeStart) ?? 0),
  );
  const originalValidation = validateDayScheduleLayout(
    originalActivities,
    [...waypoints],
    rules,
    createMatrixLookup(matrix, rules),
  );

  const built = buildOrderedDayActivities(
    originalActivities,
    waypoints,
    algorithm,
    keepCompletedAnchored,
    rules,
    matrix,
    options.anchorFirst,
  );

  const scheduled = scheduleOrderedActivities(built.sequence, waypoints, rules, matrix, {
    keepCompletedAnchored,
    respectOriginalStartWhenLater,
  });

  // Nếu thứ tự mới tạo thêm vi phạm cứng so với thứ tự gốc khi tái lập lịch cùng luật, thử giữ thứ tự gốc
  let finalActivities = scheduled.activities;
  let finalValidation = scheduled.validation;
  let finalKm = built.optimizedKm;
  let finalTravelMinutes = scheduled.travelMinutes;
  let finalChangedOrder = built.changedOrder;

  if (built.changedOrder) {
    const baselineScheduled = scheduleOrderedActivities(
      originalActivities,
      waypoints,
      rules,
      matrix,
      { keepCompletedAnchored, respectOriginalStartWhenLater },
    );
    const worsensHard =
      scheduled.validation.errorCount > baselineScheduled.validation.errorCount;
    if (worsensHard) {
      finalActivities = baselineScheduled.activities;
      finalValidation = baselineScheduled.validation;
      finalKm = built.originalKm;
      finalTravelMinutes = baselineScheduled.travelMinutes;
      finalChangedOrder = false;
    }
  }

  let reorderedCount = 0;
  finalActivities.forEach((act, idx) => {
    const orig = originalActivities[idx];
    if (!orig || orig.id !== act.id || orig.timeStart !== act.timeStart || orig.timeEnd !== act.timeEnd) {
      reorderedCount += 1;
    }
  });

  const savedKm = Number(Math.max(0, built.originalKm - finalKm).toFixed(1));
  const savedPercent = built.originalKm > 0 ? Math.round((savedKm / built.originalKm) * 100) : 0;

  return {
    algorithmUsed: algorithm,
    updatedDay: {
      ...day,
      activities: finalActivities,
      hasWarning: !finalValidation.valid,
    },
    orderedStopNames: finalActivities.map((a) => a.location?.trim() || a.title),
    originalStopNames: originalActivities.map((a) => a.location?.trim() || a.title),
    originalKm: built.originalKm,
    optimizedKm: finalKm,
    savedKm,
    savedPercent,
    changedOrder: finalChangedOrder,
    reorderedCount,
    travelMinutes: finalTravelMinutes,
    validation: finalValidation,
    originalValidation,
    runtimeMs: Number((nowMs() - startedAt).toFixed(3)),
  };
}

/**
 * Đánh giá thực nghiệm (Benchmark): So sánh 5 thuật toán trên cùng dữ liệu ngày & ma trận di chuyển.
 */
export function benchmarkDayRoutingAlgorithms(
  day: DaySchedule,
  options: {
    waypoints?: readonly Partial<Waypoint>[];
    rules?: ScheduleRules;
    matrix?: TravelMatrix | null;
    keepCompletedAnchored?: boolean;
  } = {},
): AlgorithmBenchmarkRow[] {
  const waypoints = options.waypoints ?? [];
  const rules = options.rules ?? parseRules(null);
  const matrix = options.matrix ?? null;
  const keepCompletedAnchored = options.keepCompletedAnchored ?? true;
  const matrixLookup = createMatrixLookup(matrix, rules);

  const originalActivities = [...(day.activities || [])].sort(
    (a, b) => (parseClock(a.timeStart) ?? 0) - (parseClock(b.timeStart) ?? 0),
  );

  // Thứ tự gốc: giữ nguyên giờ gốc để đo đúng tình trạng gốc trước khi lập lịch
  const origStartTs = nowMs();
  const origPts = originalActivities
    .map((a) => resolveSolverActivityCoords(a, waypoints))
    .filter((c): c is { lat: number; lng: number } => Boolean(c));
  let origKm = 0;
  let origTravelMin = 0;
  for (let i = 1; i < origPts.length; i += 1) {
    origKm += edgeDistanceKm(origPts[i - 1], origPts[i], matrix, rules);
    origTravelMin += edgeTravelMinutes(origPts[i - 1], origPts[i], rules, matrix);
  }
  const origValidation = validateDayScheduleLayout(originalActivities, [...waypoints], rules, matrixLookup);
  const origEndClock =
    originalActivities.length > 0
      ? originalActivities[originalActivities.length - 1].timeEnd
      : formatClock(rules.dayStartMinutes);
  const originalRow: AlgorithmBenchmarkRow = {
    algorithm: 'original',
    label: 'Thứ tự gốc (Original)',
    totalKm: Number(origKm.toFixed(1)),
    travelMinutes: Math.round(origTravelMin),
    hardViolations: origValidation.errorCount,
    softWarnings: origValidation.warningCount,
    makespanEndClock: origEndClock,
    runtimeMs: Number((nowMs() - origStartTs).toFixed(3)),
    orderedStopNames: originalActivities.map((a) => a.location?.trim() || a.title),
    isExactOptimal: false,
  };

  const algoConfigs: Array<{ id: Exclude<RoutingAlgorithmId, 'original'>; label: string }> = [
    { id: 'nearest_neighbor', label: 'Nearest Neighbor (TSP + hậu kiểm)' },
    { id: 'nn_2opt', label: 'NN + 2-opt (TSP + hậu kiểm)' },
    { id: 'ils', label: 'ILS + Or-opt (TSP + hậu kiểm)' },
    { id: 'exact_dp', label: 'Exact DP (TSPTW — Kèm khung giờ)' },
  ];

  const rows: AlgorithmBenchmarkRow[] = [originalRow];

  const movableCount = originalActivities.filter(
    (a) =>
      resolveSolverActivityCoords(a, waypoints) &&
      !(keepCompletedAnchored && (a.status === 'Hoàn tất' || a.status === 'Đang diễn ra')),
  ).length;

  for (const cfg of algoConfigs) {
    const t0 = nowMs();
    const built = buildOrderedDayActivities(
      originalActivities,
      waypoints,
      cfg.id,
      keepCompletedAnchored,
      rules,
      matrix,
    );
    const scheduled = scheduleOrderedActivities(built.sequence, waypoints, rules, matrix, {
      keepCompletedAnchored,
      respectOriginalStartWhenLater: false,
    });
    const elapsed = Number((nowMs() - t0).toFixed(3));
    rows.push({
      algorithm: cfg.id,
      label: cfg.label,
      totalKm: built.optimizedKm,
      travelMinutes: scheduled.travelMinutes,
      hardViolations: scheduled.validation.errorCount,
      softWarnings: scheduled.validation.warningCount,
      makespanEndClock: scheduled.endClock,
      runtimeMs: elapsed,
      orderedStopNames: scheduled.activities.map((a) => a.location?.trim() || a.title),
      isExactOptimal: cfg.id === 'exact_dp' && movableCount <= 10,
    });
  }

  return rows;
}

// ───────────────────────────── Simplified Multi-Day Candidate Selection + TSPTW ─────────────────────────────

function candidateUtilityScore(
  cand: CandidatePlaceItem,
  planningMethod: PlanningMethodId,
  selectedStopNames: readonly string[],
  budgetCapVnd: number,
  centroid?: { lat: number; lng: number } | null,
): number {
  let base = 50;
  if (cand.categoryGroup === 'hotel') base = 85;
  else if (cand.categoryGroup === 'meal') base = 70;
  else if (cand.categoryGroup === 'sightseeing') base = 65;
  else if (cand.categoryGroup === 'transport') base = 55;

  if (cand.onRoute) base += 15;

  const normCand = normalizeVietnameseText(`${cand.name} ${cand.location}`);
  const matchesStop = selectedStopNames.some((s) => {
    const n = normalizeVietnameseText(s);
    return n.length >= 2 && normCand.includes(n);
  });
  if (matchesStop) base += 35;

  if (planningMethod === 'cost_saving') {
    const costRatio = budgetCapVnd > 0 ? cand.estimatedCost / budgetCapVnd : 0;
    base += Math.max(0, 30 - costRatio * 120);
  } else if (planningMethod === 'highlight_intensive') {
    if (cand.categoryGroup === 'sightseeing' || cand.categoryGroup === 'meal') base += 22;
  } else if (planningMethod === 'relaxed_pacing') {
    if (cand.categoryGroup === 'hotel') base += 18;
    if (cand.categoryGroup === 'sightseeing') base += 6;
  } else if (planningMethod === 'shortest_route' && centroid && cand.coordinates) {
    const kmFromCenter = estimateRoadDistanceKm(centroid, cand.coordinates);
    base += Math.max(-15, 20 - kmFromCenter * 0.4);
  }

  return Math.max(10, Math.round(base));
}

function estimateCandidateDurationMinutes(cand: CandidatePlaceItem, planningMethod: PlanningMethodId): number {
  if (cand.categoryGroup === 'hotel') return 60;
  if (cand.categoryGroup === 'meal') return 60;
  if (cand.categoryGroup === 'transport') return 60;
  return planningMethod === 'relaxed_pacing' ? 120 : 90;
}

/**
 * Mô hình chọn điểm đơn giản hóa (Simplified Multi-Day Knapsack + Per-Day TSPTW Exact DP):
 * - Giả định 1: Giá trị hữu dụng (utility) của từng ứng viên được chấm theo trọng số chuyên biệt + ưu tiên người dùng.
 * - Giả định 2: Bước Branch & Bound lọc tổ hợp tối đa hóa tổng utility dưới tổng ngân sách & quỹ thời gian ước lượng
 *   (gồm thời gian dừng + thời gian di chuyển trung bình ước tính), giới hạn tối đa `daysCount` khách sạn để tránh chọn trùng.
 * - Giả định 3: Phân bổ ngày khởi tạo theo `suggestedDay` (có cân bằng tải ngày), sau đó mới giải TSPTW Exact DP
 *   (không neo tùy tiện điểm đầu nếu không phải điểm xuất phát/khách sạn cố định) và kiểm tra qua `scheduleValidator`.
 */
export function solveTtdpCandidateSelection(params: {
  candidates: readonly CandidatePlaceItem[];
  days: readonly EditableAiDay[];
  budgetTargetVnd: number;
  unitemizedBaseCostVnd?: number;
  planningMethod?: PlanningMethodId;
  selectedStopNames?: readonly string[];
  rules?: ScheduleRules;
  matrix?: TravelMatrix | null;
}): TtdpCandidateSolveResult {
  const startedAt = nowMs();
  const {
    candidates,
    days,
    budgetTargetVnd,
    unitemizedBaseCostVnd = 0,
    planningMethod = 'balanced',
    selectedStopNames = [],
    rules = parseRules(null),
    matrix = null,
  } = params;

  const daysCount = Math.max(1, days.length);
  const existingSelectedActivities = days.flatMap((day) =>
    day.activities.filter((activity) => activity.selected && !activity.routeLeg),
  );
  const existingSelectedCostVnd = existingSelectedActivities.reduce(
    (sum, activity) => sum + Math.max(0, Math.round(activity.cost || 0)),
    0,
  );
  const existingSelectedCandidateIds = new Set(
    existingSelectedActivities
      .map((activity) => activity.sourceCandidateId)
      .filter((id): id is string => Boolean(id)),
  );
  const existingSelectedTitles = new Set(
    existingSelectedActivities.map((activity) => normalizeVietnameseText(activity.title)).filter(Boolean),
  );
  const availBudget =
    budgetTargetVnd > 0
      ? Math.max(
          0,
          Math.round(
            budgetTargetVnd - unitemizedBaseCostVnd - existingSelectedCostVnd,
          ),
        )
      : Infinity;

  const additionalCandidates = candidates.filter((candidate) =>
    !existingSelectedCandidateIds.has(candidate.id) &&
    !existingSelectedTitles.has(normalizeVietnameseText(candidate.name)),
  );

  const coordList = additionalCandidates
    .map((c) => c.coordinates)
    .filter((c): c is { lat: number; lng: number } => Boolean(c));
  const centroid =
    coordList.length > 0
      ? {
          lat: coordList.reduce((s, c) => s + c.lat, 0) / coordList.length,
          lng: coordList.reduce((s, c) => s + c.lng, 0) / coordList.length,
        }
      : null;

  // Ước lượng thời gian di chuyển trung bình giữa các ứng viên để tính quỹ thời gian thực tế hơn
  let avgLegTransitMin = effectiveBufferMinutes(rules);
  if (coordList.length >= 2) {
    let sumMin = 0;
    let pairs = 0;
    for (let i = 0; i < Math.min(coordList.length, 8); i += 1) {
      for (let j = i + 1; j < Math.min(coordList.length, 8); j += 1) {
        sumMin += Math.max(
          effectiveBufferMinutes(rules),
          edgeTravelMinutes(coordList[i], coordList[j], rules, matrix),
        );
        pairs += 1;
      }
    }
    if (pairs > 0) avgLegTransitMin = Math.min(90, Math.round(sumMin / pairs));
  }

  const scored = additionalCandidates.map((cand) => ({
    cand,
    utility: candidateUtilityScore(cand, planningMethod, selectedStopNames, budgetTargetVnd, centroid),
    durationMin: estimateCandidateDurationMinutes(cand, planningMethod),
    cost: Math.max(0, Math.round(cand.estimatedCost || 0)),
    isHotel: cand.categoryGroup === 'hotel',
  }));

  const dailyBudgetMinutes = Math.max(180, rules.dayEndMinutes - rules.dayStartMinutes - 60);
  const fullDaySpanMinutes = Math.max(240, rules.dayEndMinutes - rules.dayStartMinutes);
  const maxStopsPerDay = planningMethod === 'relaxed_pacing' ? 4 : planningMethod === 'highlight_intensive' ? 6 : 5;
  const totalMaxStops = daysCount * maxStopsPerDay;
  const totalTimeCapacity = daysCount * dailyBudgetMinutes;
  const maxHotelsAllowed = Math.max(1, daysCount);

  const isSameHotelCluster = (a: CandidatePlaceItem, b: CandidatePlaceItem): boolean => {
    if (a.coordinates && b.coordinates) {
      return estimateRoadDistanceKm(a.coordinates, b.coordinates) <= 35;
    }
    const locA = normalizeVietnameseText(a.location || a.name);
    const locB = normalizeVietnameseText(b.location || b.name);
    return Boolean(locA && locB && (locA === locB || locA.includes(locB) || locB.includes(locA)));
  };

  let chosenIndices: number[] = [];
  let solverMethod: TtdpCandidateSolveResult['solverMethod'] = 'utility_insertion_swap';

  if (scored.length <= 14) {
    solverMethod = 'branch_and_bound_exact';
    const order = scored.map((_, idx) => idx).sort((a, b) => {
      const ratioA = scored[a].utility / (1 + scored[a].cost / 1_000_000);
      const ratioB = scored[b].utility / (1 + scored[b].cost / 1_000_000);
      return ratioB - ratioA;
    });

    const suffixUtility = new Array<number>(order.length + 1).fill(0);
    for (let i = order.length - 1; i >= 0; i -= 1) {
      suffixUtility[i] = suffixUtility[i + 1] + scored[order[i]].utility;
    }

    let bestUtility = -1;
    let bestCostUsed = Infinity;
    let bestPick: number[] = [];
    const curPick: number[] = [];
    const pickedHotelItems: CandidatePlaceItem[] = [];

    const dfs = (
      pos: number,
      costUsed: number,
      timeUsed: number,
      curUtility: number,
      hotelsPicked: number,
    ) => {
      if (curUtility + suffixUtility[pos] < bestUtility) return;
      if (
        curUtility > bestUtility ||
        (curUtility === bestUtility && costUsed < bestCostUsed)
      ) {
        bestUtility = curUtility;
        bestCostUsed = costUsed;
        bestPick = [...curPick];
      }
      if (pos >= order.length || curPick.length >= totalMaxStops) return;

      const idx = order[pos];
      const item = scored[idx];
      const estStepTime = item.durationMin + (curPick.length > 0 ? avgLegTransitMin : 0);
      const nextHotels = hotelsPicked + (item.isHotel ? 1 : 0);
      const conflictsExistingHotelCluster =
        item.isHotel && pickedHotelItems.some((existing) => isSameHotelCluster(existing, item.cand));

      if (
        nextHotels <= maxHotelsAllowed &&
        !conflictsExistingHotelCluster &&
        costUsed + item.cost <= availBudget &&
        timeUsed + estStepTime <= totalTimeCapacity
      ) {
        curPick.push(idx);
        if (item.isHotel) pickedHotelItems.push(item.cand);
        dfs(
          pos + 1,
          costUsed + item.cost,
          timeUsed + estStepTime,
          curUtility + item.utility,
          nextHotels,
        );
        if (item.isHotel) pickedHotelItems.pop();
        curPick.pop();
      }
      dfs(pos + 1, costUsed, timeUsed, curUtility, hotelsPicked);
    };

    dfs(0, 0, 0, 0, 0);
    chosenIndices = bestPick;
  } else {
    const ranked = scored
      .map((item, idx) => ({
        idx,
        item,
        ratio: item.utility / (1 + item.cost / 500_000),
      }))
      .sort((a, b) => b.ratio - a.ratio);

    let costUsed = 0;
    let timeUsed = 0;
    let hotelsPicked = 0;
    const pickedSet = new Set<number>();

    const hasHotelClusterConflict = (candIdx: number, ignoringIdx?: number): boolean => {
      const target = scored[candIdx];
      if (!target.isHotel) return false;
      for (const existingIdx of pickedSet) {
        if (existingIdx === ignoringIdx) continue;
        if (scored[existingIdx].isHotel && isSameHotelCluster(scored[existingIdx].cand, target.cand)) {
          return true;
        }
      }
      return false;
    };

    for (const entry of ranked) {
      if (pickedSet.size >= totalMaxStops) break;
      const nextHotels = hotelsPicked + (entry.item.isHotel ? 1 : 0);
      const stepTime = entry.item.durationMin + (pickedSet.size > 0 ? avgLegTransitMin : 0);
      if (
        nextHotels <= maxHotelsAllowed &&
        !hasHotelClusterConflict(entry.idx) &&
        costUsed + entry.item.cost <= availBudget &&
        timeUsed + stepTime <= totalTimeCapacity
      ) {
        pickedSet.add(entry.idx);
        costUsed += entry.item.cost;
        timeUsed += stepTime;
        hotelsPicked = nextHotels;
      }
    }

    let improved = true;
    while (improved) {
      improved = false;
      for (let addIdx = 0; addIdx < scored.length; addIdx += 1) {
        if (pickedSet.has(addIdx)) continue;
        for (const remIdx of [...pickedSet]) {
          const deltaUtil = scored[addIdx].utility - scored[remIdx].utility;
          if (deltaUtil <= 0) continue;
          const nextCost = costUsed - scored[remIdx].cost + scored[addIdx].cost;
          const nextTime = timeUsed - scored[remIdx].durationMin + scored[addIdx].durationMin;
          const nextHotels =
            hotelsPicked - (scored[remIdx].isHotel ? 1 : 0) + (scored[addIdx].isHotel ? 1 : 0);
          if (
            nextHotels <= maxHotelsAllowed &&
            !hasHotelClusterConflict(addIdx, remIdx) &&
            nextCost <= availBudget &&
            nextTime <= totalTimeCapacity
          ) {
            pickedSet.delete(remIdx);
            pickedSet.add(addIdx);
            costUsed = nextCost;
            timeUsed = nextTime;
            hotelsPicked = nextHotels;
            improved = true;
            break;
          }
        }
        if (improved) break;
      }
    }

    chosenIndices = [...pickedSet];
  }

  const chosenSet = new Set(chosenIndices);
  const chosenCandidates = chosenIndices.map((idx) => scored[idx].cand);
  const selectedIds = chosenCandidates.map((c) => c.id);

  // Phân bổ các ứng viên được chọn vào các ngày: tối đa 1 khách sạn/ngày, tôn trọng cụm địa lý & quỹ thời gian trong ngày
  const byDay = new Map<number, CandidatePlaceItem[]>();
  for (const d of days) byDay.set(d.dayIndex, []);

  const estimateBucketLoadMinutes = (bucket: CandidatePlaceItem[]): number => {
    if (bucket.length === 0) return 0;
    let total = 0;
    let prevCoord: { lat: number; lng: number; name?: string; location?: string } | null = null;
    for (let i = 0; i < bucket.length; i += 1) {
      const item = bucket[i];
      total += estimateCandidateDurationMinutes(item, planningMethod);
      if (item.coordinates) {
        if (prevCoord) {
          total += Math.max(
            effectiveBufferMinutes(rules),
            edgeTravelMinutes(prevCoord, item.coordinates, rules, matrix),
          );
        }
        prevCoord = { ...item.coordinates, name: item.name, location: item.location };
      } else if (i > 0) {
        total += effectiveBufferMinutes(rules);
      }
    }
    return total;
  };

  const assignmentOrder = [...chosenCandidates].sort((a, b) => {
    const prio = (c: CandidatePlaceItem) => (c.categoryGroup === 'hotel' ? 0 : c.onRoute ? 1 : 2);
    return prio(a) - prio(b) || a.suggestedDay - b.suggestedDay;
  });

  for (const cand of assignmentOrder) {
    const preferred =
      days.find((d) => d.dayIndex === cand.suggestedDay)?.dayIndex ?? days[0]?.dayIndex ?? 1;
    let bestDayIndex = preferred;
    let bestPenalty = Infinity;

    for (const d of days) {
      const bucket = byDay.get(d.dayIndex) || [];
      const hasHotelAlready =
        cand.categoryGroup === 'hotel' && bucket.some((existing) => existing.categoryGroup === 'hotel');
      const loadAfter = estimateBucketLoadMinutes([...bucket, cand]);
      const maxMinJump =
        cand.coordinates && bucket.some((x) => x.coordinates)
          ? Math.max(
              ...bucket
                .filter((x) => x.coordinates)
                .map((x) => edgeTravelMinutes(x.coordinates!, cand.coordinates!, rules, matrix)),
            )
          : 0;

      const penalty =
        (hasHotelAlready ? 1_000_000 : 0) +
        (bucket.length >= maxStopsPerDay ? 100_000 : 0) +
        (loadAfter > fullDaySpanMinutes ? 10_000 + (loadAfter - fullDaySpanMinutes) * 10 : 0) +
        (maxMinJump > 120 ? 5_000 + maxMinJump : 0) +
        (d.dayIndex !== preferred ? 200 : 0) +
        bucket.length * 25;

      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestDayIndex = d.dayIndex;
      }
    }

    const chosenBucket = byDay.get(bestDayIndex) || [];
    chosenBucket.push(cand);
    byDay.set(bestDayIndex, chosenBucket);
  }

  const dayValidations: Record<number, DayValidationReport> = {};
  let totalKm = 0;
  let totalHardViolations = 0;
  let totalSoftWarnings = 0;

  const updatedDays: EditableAiDay[] = days.map((day) => {
    const pickedInDay = byDay.get(day.dayIndex) || [];
    const selectedActivities: EditableAiActivity[] = [];
    const unselectedActivities: EditableAiActivity[] = [];

    for (const act of day.activities) {
      if (act.routeLeg) {
        selectedActivities.push({ ...act, selected: true });
        continue;
      }
      const normTitle = normalizeVietnameseText(act.title);
      const matchedInSelected = pickedInDay.some(
        (c) =>
          c.id === act.sourceCandidateId ||
          `cand-from-${act.id}` === c.id ||
          (normTitle && normalizeVietnameseText(c.name) === normTitle),
      );
      if (matchedInSelected) {
        selectedActivities.push({ ...act, selected: true });
      } else {
        unselectedActivities.push({ ...act, selected: false });
      }
    }

    let extraIdx = 0;
    for (const cand of pickedInDay) {
      const alreadyIncluded = selectedActivities.some(
        (a) =>
          a.sourceCandidateId === cand.id ||
          `cand-from-${a.id}` === cand.id ||
          normalizeVietnameseText(a.title) === normalizeVietnameseText(cand.name),
      );
      if (!alreadyIncluded) {
        extraIdx += 1;
        const duration = estimateCandidateDurationMinutes(cand, planningMethod);
        selectedActivities.push({
          id: `act-ttdp-${day.dayIndex}-${extraIdx}-${cand.id.slice(0, 8)}`,
          sourceCandidateId: cand.id,
          timeStart: '08:00',
          timeEnd: formatClock(8 * 60 + duration),
          title: cand.name,
          location: cand.location || cand.name,
          status: 'Đã xác nhận',
          type: normalizeActivityType(cand.categoryGroup || cand.category),
          details: cand.description,
          cost: cand.estimatedCost,
          selected: true,
          openHours: cand.openHours,
          ...(cand.coordinates ? { coordinates: cand.coordinates } : {}),
        });
      }
    }

    // Đặt hoạt động khởi hành/di chuyển có chủ đích lên đầu nếu có; ngược lại để TSPTW DP chọn điểm đầu tối ưu tự do
    const intentionalStartIdx = selectedActivities.findIndex((a) => shouldAnchorFirstActivity(a));
    if (intentionalStartIdx > 0) {
      const [starter] = selectedActivities.splice(intentionalStartIdx, 1);
      selectedActivities.unshift(starter);
    }
    const hasIntentionalAnchor = intentionalStartIdx !== -1;

    const syntheticDay: DaySchedule = {
      dayIndex: day.dayIndex,
      dateLabel: day.dateLabel,
      dayName: day.dayName,
      dateNum: day.dateNum,
      fullDate: day.fullDate,
      confirmedCount: selectedActivities.length,
      pendingCount: 0,
      dispatcherNote: day.dispatcherNote,
      activities: selectedActivities,
    };

    const solvedDay = solveDayScheduleOptimal(syntheticDay, {
      rules,
      matrix,
      algorithm: 'exact_dp',
      keepCompletedAnchored: false,
      respectOriginalStartWhenLater: false,
      anchorFirst: hasIntentionalAnchor,
    });

    totalKm += solvedDay.optimizedKm;

    const solvedById = new Map(selectedActivities.map((a) => [a.id, a]));
    const reorderedSelected: EditableAiActivity[] = solvedDay.updatedDay.activities.map((a) => ({
      ...(solvedById.get(a.id) || a),
      ...a,
      selected: true,
    }));
    const outboundLegs = selectedActivities.filter((act) => act.routeLeg === 'outbound');
    const returnLegs = selectedActivities.filter((act) => act.routeLeg === 'return');
    const finalSelected = [
      ...outboundLegs,
      ...reorderedSelected.filter((act) => !act.routeLeg),
      ...returnLegs,
    ];
    const finalValidation = validateDayScheduleLayout(
      finalSelected,
      [],
      rules,
      createMatrixLookup(matrix, rules),
    );
    dayValidations[day.dayIndex] = finalValidation;
    totalHardViolations += finalValidation.errorCount;
    totalSoftWarnings += finalValidation.warningCount;

    return {
      ...day,
      confirmedCount: finalSelected.length,
      hasWarning: !finalValidation.valid,
      activities: [...finalSelected, ...unselectedActivities],
    };
  });

  const selectedCostVnd = updatedDays.reduce(
    (sum, d) =>
      sum + d.activities.filter((a) => a.selected).reduce((s, a) => s + Math.max(0, Math.round(a.cost || 0)), 0),
    0,
  );
  const estimatedTotalVnd = selectedCostVnd + unitemizedBaseCostVnd;
  const utilityScore = chosenIndices.reduce((s, idx) => s + scored[idx].utility, 0);

  return {
    selectedCandidateIds: selectedIds,
    days: updatedDays,
    dayValidations,
    totalKm: Math.max(0, Math.round(totalKm)),
    estimatedTotalVnd,
    utilityScore,
    totalHardViolations,
    totalSoftWarnings,
    runtimeMs: Number((nowMs() - startedAt).toFixed(3)),
    solverMethod,
    modelAssumptions:
      'Mô hình chọn điểm đơn giản hóa (0-1 Knapsack theo ngân sách & quỹ thời gian ước lượng, gán ngày theo suggestedDay, sau đó xếp thứ tự theo TSPTW Exact DP).',
  };
}
