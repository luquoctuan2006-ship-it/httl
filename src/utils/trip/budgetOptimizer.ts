import type { Activity, TripData } from '../../types/travel';
import {
  BUDGET_CATEGORY_CONFIGS,
  BUDGET_NEAR_LIMIT_RATIO,
  computeBudgetMetrics,
  type BudgetCategoryId,
  type ResolvedCategoryAllocations,
} from './budgetAlerts';

export type CategoryPriorityWeights = Record<BudgetCategoryId, number>;

export const DEFAULT_CATEGORY_PRIORITY_WEIGHTS: CategoryPriorityWeights = {
  transport: 3,
  hotel: 4,
  meal: 3,
  sightseeing: 3,
  contingency: 2,
};

export interface CategoryAllocationComparisonRow {
  id: BudgetCategoryId;
  name: string;
  shortName: string;
  spent: number;
  priorityWeight: number;
  fixedAllocated: number;
  optimalAllocated: number;
  deltaFromFixed: number;
  fixedDeficit: number;
  optimalDeficit: number;
}

export interface CategoryAllocationOptimizationResult {
  totalBudget: number;
  totalCommittedSpent: number;
  floorInfeasibleOverBudget: boolean;
  fixedAllocations: ResolvedCategoryAllocations;
  optimalAllocations: ResolvedCategoryAllocations;
  fixedSatisfactionScore: number;
  optimalSatisfactionScore: number;
  satisfactionGainPercent: number;
  fixedDeficitCategories: number;
  optimalDeficitCategories: number;
  rows: CategoryAllocationComparisonRow[];
  solverMethod: 'kkt_concave_waterfilling';
  runtimeMs: number;
}

export interface DroppableBudgetActivity {
  activityId: string;
  dayIndex: number;
  title: string;
  location: string;
  type: Activity['type'];
  status: Activity['status'];
  cost: number;
  utilityScore: number;
  highlight: boolean;
}

export interface BudgetCutPlan {
  selectedItems: DroppableBudgetActivity[];
  totalSavedVnd: number;
  totalUtilityLost: number;
  remainingOverBudgetVnd: number;
  preservedUtilityPercent: number;
}

export interface BudgetCutOptimizationResult {
  totalBudget: number;
  currentSpentBudget: number;
  overBudgetAmount: number;
  isOverBudget: boolean;
  canFullyCover: boolean;
  totalDroppableSavings: number;
  totalDroppableUtility: number;
  optimalPlan: BudgetCutPlan;
  greedyBaseline: BudgetCutPlan;
  utilitySavedVsGreedy: number;
  preservedGainPercentPoints: number;
  solverMethod: 'branch_and_bound_exact' | 'ratio_local_search';
  runtimeMs: number;
}

export interface ForecastDayPoint {
  dayIndex: number;
  linearCumulative: number;
  compositeCumulative: number;
  budgetLimit: number;
}

export interface SpendingForecastModelSummary {
  id: 'linear' | 'composite';
  label: string;
  dailyBurnRate: number;
  projectedTotal: number;
  projectedDelta: number;
  projectedPercentUsed: number;
  projectedOverrunDay: number | null;
  warningLevel: 'safe' | 'watch' | 'critical';
}

export interface TripSpendingForecastResult {
  totalBudget: number;
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  actualSpentToDate: number;
  plannedRemainingCommitted: number;
  paceMultiplier: number;
  linearModel: SpendingForecastModelSummary;
  compositeModel: SpendingForecastModelSummary;
  daySeries: ForecastDayPoint[];
  hotspotCategory: {
    id: BudgetCategoryId;
    shortName: string;
    projectedRatioPercent: number;
  } | null;
  earlyWarningLevel: 'safe' | 'watch' | 'critical';
  earlyWarningHeadline: string;
  earlyWarningDetails: string;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

const KEYS: BudgetCategoryId[] = ['transport', 'hotel', 'meal', 'sightseeing', 'contingency'];

function computeConcaveUtility(
  allocations: ResolvedCategoryAllocations,
  weights: CategoryPriorityWeights,
): number {
  let score = 0;
  for (const key of KEYS) {
    const w = Math.max(0.5, Number.isFinite(weights[key]) ? weights[key] : 3);
    const x = Math.max(0, allocations[key]);
    // Normalized concave utility in units of million VND so numbers are readable
    score += w * Math.sqrt(x / 1_000_000 + 0.05);
  }
  return Number(score.toFixed(2));
}

function makeFixedAllocations(totalBudget: number): ResolvedCategoryAllocations {
  const b = Math.max(0, Math.round(totalBudget));
  const raw: ResolvedCategoryAllocations = {
    transport: Math.round(b * 0.28),
    hotel: Math.round(b * 0.35),
    meal: Math.round(b * 0.22),
    sightseeing: Math.round(b * 0.10),
    contingency: Math.round(b * 0.05),
  };
  let diff = b - (raw.transport + raw.hotel + raw.meal + raw.sightseeing + raw.contingency);
  for (const k of KEYS) {
    if (diff === 0) break;
    raw[k] += diff > 0 ? 1 : -1;
    diff += diff > 0 ? -1 : 1;
  }
  return raw;
}

/**
 * Tối ưu phân bổ ngân sách cho 5 hạng mục bằng bài toán tối đa hóa hàm hữu dụng lõm
 * (Concave Marginal-Utility Water-Filling / KKT Exact Continuous Optimum):
 *   max sum_c w_c * sqrt(x_c + eps)
 *   s.t. sum_c x_c = budgetTotal, x_c >= floor_c (chi phí đã cam kết / thực chi + dự phòng tối thiểu)
 */
export function optimizeCategoryAllocations(
  trip: TripData,
  priorityWeights: Partial<CategoryPriorityWeights> = {},
  minContingencyRatio = 0.05,
): CategoryAllocationOptimizationResult {
  const t0 = nowMs();
  const metrics = computeBudgetMetrics(trip);
  const totalBudget = metrics.totalBudget;

  const weights: CategoryPriorityWeights = {
    transport: Math.max(1, Math.min(5, priorityWeights.transport ?? DEFAULT_CATEGORY_PRIORITY_WEIGHTS.transport)),
    hotel: Math.max(1, Math.min(5, priorityWeights.hotel ?? DEFAULT_CATEGORY_PRIORITY_WEIGHTS.hotel)),
    meal: Math.max(1, Math.min(5, priorityWeights.meal ?? DEFAULT_CATEGORY_PRIORITY_WEIGHTS.meal)),
    sightseeing: Math.max(1, Math.min(5, priorityWeights.sightseeing ?? DEFAULT_CATEGORY_PRIORITY_WEIGHTS.sightseeing)),
    contingency: Math.max(1, Math.min(5, priorityWeights.contingency ?? DEFAULT_CATEGORY_PRIORITY_WEIGHTS.contingency)),
  };

  const spentByCat = Object.fromEntries(
    metrics.categories.map((c) => [c.id, c.spent]),
  ) as ResolvedCategoryAllocations;
  const totalCommittedSpent = KEYS.reduce((s, k) => s + spentByCat[k], 0);
  const fixedAllocations = makeFixedAllocations(totalBudget);

  if (totalBudget <= 0) {
    return {
      totalBudget: 0,
      totalCommittedSpent,
      floorInfeasibleOverBudget: totalCommittedSpent > 0,
      fixedAllocations,
      optimalAllocations: { ...fixedAllocations },
      fixedSatisfactionScore: 0,
      optimalSatisfactionScore: 0,
      satisfactionGainPercent: 0,
      fixedDeficitCategories: 0,
      optimalDeficitCategories: 0,
      rows: BUDGET_CATEGORY_CONFIGS.map((cfg) => ({
        id: cfg.id,
        name: cfg.name,
        shortName: cfg.shortName,
        spent: spentByCat[cfg.id],
        priorityWeight: weights[cfg.id],
        fixedAllocated: 0,
        optimalAllocated: 0,
        deltaFromFixed: 0,
        fixedDeficit: spentByCat[cfg.id],
        optimalDeficit: spentByCat[cfg.id],
      })),
      solverMethod: 'kkt_concave_waterfilling',
      runtimeMs: Number((nowMs() - t0).toFixed(2)),
    };
  }

  const floorInfeasibleOverBudget = totalCommittedSpent > totalBudget;
  const floors: ResolvedCategoryAllocations = { ...spentByCat };

  if (floorInfeasibleOverBudget) {
    // Tỷ lệ thu hẹp sàn khi tổng chi đã vượt quá tổng ngân sách
    const scale = totalBudget / totalCommittedSpent;
    for (const k of KEYS) {
      floors[k] = Math.floor(spentByCat[k] * scale);
    }
  } else {
    // Giữ tối thiểu quỹ dự phòng (mặc định 5% hoặc phần còn dư nhỏ hơn nếu tổng chi đã sát trần)
    const spare = totalBudget - totalCommittedSpent;
    const minCont = Math.round(totalBudget * Math.max(0, Math.min(0.2, minContingencyRatio)));
    const extraContNeed = Math.max(0, minCont - floors.contingency);
    floors.contingency += Math.min(spare, extraContNeed);
  }

  const floorsSum = KEYS.reduce((s, k) => s + floors[k], 0);
  const eps = 50_000; // 50k VND smoothing constant for bounded derivative at x=0

  // KKT Water-filling: x_c(lambda) = max(floor_c, (w_c / (2 * lambda))^2 - eps)
  // Solve via monotonic binary search on u = 1 / (2 * lambda)^2 >= 0 -> x_c(u) = max(floor_c, u * w_c^2 - eps)
  const continuousAlloc: Record<BudgetCategoryId, number> = { ...floors };
  if (floorsSum < totalBudget) {
    let low = 0;
    let high = (totalBudget + eps * KEYS.length) / 0.25;
    for (let iter = 0; iter < 64; iter += 1) {
      const mid = (low + high) / 2;
      let sum = 0;
      for (const k of KEYS) {
        sum += Math.max(floors[k], mid * weights[k] * weights[k] - eps);
      }
      if (sum < totalBudget) {
        low = mid;
      } else {
        high = mid;
      }
    }
    const uStar = (low + high) / 2;
    for (const k of KEYS) {
      continuousAlloc[k] = Math.max(floors[k], uStar * weights[k] * weights[k] - eps);
    }
  }

  // Largest-remainder integer rounding to sum cleanly to totalBudget
  const optimalAllocations = {
    transport: Math.floor(continuousAlloc.transport),
    hotel: Math.floor(continuousAlloc.hotel),
    meal: Math.floor(continuousAlloc.meal),
    sightseeing: Math.floor(continuousAlloc.sightseeing),
    contingency: Math.floor(continuousAlloc.contingency),
  };
  let remainder = totalBudget - KEYS.reduce((s, k) => s + optimalAllocations[k], 0);
  const remainders = KEYS.map((k) => ({
    k,
    frac: continuousAlloc[k] - optimalAllocations[k],
    weight: weights[k],
  })).sort((a, b) => b.frac - a.frac || b.weight - a.weight);

  let idx = 0;
  while (remainder > 0 && idx < remainders.length) {
    optimalAllocations[remainders[idx].k] += 1;
    remainder -= 1;
    idx += 1;
  }
  while (remainder < 0) {
    const adjustable = [...KEYS].sort((a, b) => optimalAllocations[b] - optimalAllocations[a]);
    const pick = adjustable.find((k) => optimalAllocations[k] > 0);
    if (!pick) break;
    optimalAllocations[pick] -= 1;
    remainder += 1;
  }

  const fixedSatisfactionScore = computeConcaveUtility(fixedAllocations, weights);
  const optimalSatisfactionScore = computeConcaveUtility(optimalAllocations, weights);
  const satisfactionGainPercent =
    fixedSatisfactionScore > 0
      ? Number((((optimalSatisfactionScore - fixedSatisfactionScore) / fixedSatisfactionScore) * 100).toFixed(1))
      : 0;

  let fixedDeficitCategories = 0;
  let optimalDeficitCategories = 0;
  const rows: CategoryAllocationComparisonRow[] = BUDGET_CATEGORY_CONFIGS.map((cfg) => {
    const spent = spentByCat[cfg.id];
    const fixedAllocated = fixedAllocations[cfg.id];
    const optimalAllocated = optimalAllocations[cfg.id];
    const fixedDeficit = Math.max(0, spent - fixedAllocated);
    const optimalDeficit = Math.max(0, spent - optimalAllocated);
    if (fixedDeficit > 0) fixedDeficitCategories += 1;
    if (optimalDeficit > 0) optimalDeficitCategories += 1;
    return {
      id: cfg.id,
      name: cfg.name,
      shortName: cfg.shortName,
      spent,
      priorityWeight: weights[cfg.id],
      fixedAllocated,
      optimalAllocated,
      deltaFromFixed: optimalAllocated - fixedAllocated,
      fixedDeficit,
      optimalDeficit,
    };
  });

  return {
    totalBudget,
    totalCommittedSpent,
    floorInfeasibleOverBudget,
    fixedAllocations,
    optimalAllocations,
    fixedSatisfactionScore,
    optimalSatisfactionScore,
    satisfactionGainPercent,
    fixedDeficitCategories,
    optimalDeficitCategories,
    rows,
    solverMethod: 'kkt_concave_waterfilling',
    runtimeMs: Number((nowMs() - t0).toFixed(2)),
  };
}

const ACTIVITY_BASE_UTILITY: Record<Activity['type'], number> = {
  hotel: 48,
  checkin: 46,
  transport: 42,
  sightseeing: 36,
  meal: 28,
  briefing: 16,
};

function computeActivityUtilityScore(act: Activity): number {
  const base = ACTIVITY_BASE_UTILITY[act.type] ?? 25;
  const highlightBonus = act.highlight ? 35 : 0;
  const statusBonus =
    act.status === 'Đang diễn ra' ? 32 : act.status === 'Đã xác nhận' ? 14 : 4;
  const costAnchor = Math.min(18, Math.round((act.cost || 0) / 250_000));
  return base + highlightBonus + statusBonus + costAnchor;
}

function buildCutPlan(
  selected: DroppableBudgetActivity[],
  overBudgetAmount: number,
  totalDroppableUtility: number,
): BudgetCutPlan {
  const totalSavedVnd = selected.reduce((sum, item) => sum + item.cost, 0);
  const totalUtilityLost = selected.reduce((sum, item) => sum + item.utilityScore, 0);
  const remainingOverBudgetVnd = Math.max(0, overBudgetAmount - totalSavedVnd);
  const preservedUtilityPercent =
    totalDroppableUtility > 0
      ? Number(Math.max(0, ((totalDroppableUtility - totalUtilityLost) / totalDroppableUtility) * 100).toFixed(1))
      : 100;

  return {
    selectedItems: selected,
    totalSavedVnd,
    totalUtilityLost,
    remainingOverBudgetVnd,
    preservedUtilityPercent,
  };
}

/**
 * Tìm tập hoạt động cần hoãn/cắt giảm sao cho tiết kiệm >= `overBudgetAmount`
 * mà tổng giá trị trải nghiệm (`utilityScore`) bị mất là nhỏ nhất (0-1 Knapsack Min-Loss).
 * So sánh trực tiếp với phương pháp tham lam ("bỏ hoạt động đắt nhất trước").
 */
export function solveMinimumLossBudgetCut(
  trip: TripData,
  targetBudgetOverride?: number,
): BudgetCutOptimizationResult {
  const t0 = nowMs();
  const metrics = computeBudgetMetrics(trip);
  const targetBudget =
    typeof targetBudgetOverride === 'number' && Number.isFinite(targetBudgetOverride) && targetBudgetOverride > 0
      ? Math.round(targetBudgetOverride)
      : metrics.totalBudget;

  const overBudgetAmount = targetBudget > 0 ? Math.max(0, metrics.spentBudget - targetBudget) : 0;

  const droppable: DroppableBudgetActivity[] = [];
  for (const day of trip.days || []) {
    for (const act of day.activities || []) {
      const cost = Math.round(act.cost || 0);
      if (
        cost > 0 &&
        act.status !== 'Hoàn tất' &&
        act.status !== 'Chờ duyệt' &&
        !metrics.linkedActivityIds.has(act.id) &&
        act.type !== 'briefing'
      ) {
        droppable.push({
          activityId: act.id,
          dayIndex: day.dayIndex,
          title: act.title,
          location: act.location,
          type: act.type,
          status: act.status,
          cost,
          utilityScore: computeActivityUtilityScore(act),
          highlight: Boolean(act.highlight),
        });
      }
    }
  }

  const totalDroppableSavings = droppable.reduce((s, d) => s + d.cost, 0);
  const totalDroppableUtility = droppable.reduce((s, d) => s + d.utilityScore, 0);

  if (overBudgetAmount <= 0 || droppable.length === 0) {
    const emptyPlan = buildCutPlan([], overBudgetAmount, totalDroppableUtility);
    return {
      totalBudget: targetBudget,
      currentSpentBudget: metrics.spentBudget,
      overBudgetAmount,
      isOverBudget: overBudgetAmount > 0,
      canFullyCover: overBudgetAmount === 0,
      totalDroppableSavings,
      totalDroppableUtility,
      optimalPlan: emptyPlan,
      greedyBaseline: emptyPlan,
      utilitySavedVsGreedy: 0,
      preservedGainPercentPoints: 0,
      solverMethod: 'branch_and_bound_exact',
      runtimeMs: Number((nowMs() - t0).toFixed(2)),
    };
  }

  // Greedy Baseline: bỏ hoạt động đắt tiền nhất trước (phương pháp ngây thơ)
  const sortedByCostDesc = [...droppable].sort(
    (a, b) => b.cost - a.cost || a.utilityScore - b.utilityScore,
  );
  const greedyItems: DroppableBudgetActivity[] = [];
  let greedySum = 0;
  for (const item of sortedByCostDesc) {
    if (greedySum >= overBudgetAmount) break;
    greedyItems.push(item);
    greedySum += item.cost;
  }
  const greedyBaseline = buildCutPlan(greedyItems, overBudgetAmount, totalDroppableUtility);

  // If even cutting everything doesn't cover overBudgetAmount, both plans take all droppable items
  if (totalDroppableSavings <= overBudgetAmount) {
    const allPlan = buildCutPlan(droppable, overBudgetAmount, totalDroppableUtility);
    return {
      totalBudget: targetBudget,
      currentSpentBudget: metrics.spentBudget,
      overBudgetAmount,
      isOverBudget: true,
      canFullyCover: totalDroppableSavings >= overBudgetAmount,
      totalDroppableSavings,
      totalDroppableUtility,
      optimalPlan: allPlan,
      greedyBaseline: allPlan,
      utilitySavedVsGreedy: 0,
      preservedGainPercentPoints: 0,
      solverMethod: 'branch_and_bound_exact',
      runtimeMs: Number((nowMs() - t0).toFixed(2)),
    };
  }

  let optimalItems: DroppableBudgetActivity[] = [];
  let solverMethod: BudgetCutOptimizationResult['solverMethod'] = 'branch_and_bound_exact';

  if (droppable.length <= 24) {
    // Exact Branch-and-Bound minimizing sum(utilityScore) s.t. sum(cost) >= overBudgetAmount
    const ordered = [...droppable].sort(
      (a, b) => a.utilityScore / a.cost - b.utilityScore / b.cost || b.cost - a.cost,
    );
    const n = ordered.length;
    const suffixCost = new Array<number>(n + 1).fill(0);
    for (let i = n - 1; i >= 0; i -= 1) {
      suffixCost[i] = suffixCost[i + 1] + ordered[i].cost;
    }

    let bestUtil = Infinity;
    let bestExcess = Infinity;
    let bestCount = Infinity;
    let bestMask: number[] = [];
    const currentIndices: number[] = [];

    const dfs = (idx: number, curCost: number, curUtil: number) => {
      if (curUtil > bestUtil) return;
      if (curCost >= overBudgetAmount) {
        const excess = curCost - overBudgetAmount;
        if (
          curUtil < bestUtil ||
          (curUtil === bestUtil && (excess < bestExcess || (excess === bestExcess && currentIndices.length < bestCount)))
        ) {
          bestUtil = curUtil;
          bestExcess = excess;
          bestCount = currentIndices.length;
          bestMask = [...currentIndices];
        }
        return;
      }
      if (idx >= n || curCost + suffixCost[idx] < overBudgetAmount) return;

      // Branch 1: take item idx
      currentIndices.push(idx);
      dfs(idx + 1, curCost + ordered[idx].cost, curUtil + ordered[idx].utilityScore);
      currentIndices.pop();

      // Branch 2: skip item idx
      dfs(idx + 1, curCost, curUtil);
    };

    dfs(0, 0, 0);
    optimalItems = bestMask.map((i) => ordered[i]);
  } else {
    // Large n fallback: lowest utility-per-VND + redundant item pruning
    solverMethod = 'ratio_local_search';
    const byRatio = [...droppable].sort(
      (a, b) => a.utilityScore / a.cost - b.utilityScore / b.cost || a.utilityScore - b.utilityScore,
    );
    const chosen: DroppableBudgetActivity[] = [];
    let sum = 0;
    for (const item of byRatio) {
      if (sum >= overBudgetAmount) break;
      chosen.push(item);
      sum += item.cost;
    }
    // Prune redundant high-utility items if remaining still covers overBudgetAmount
    chosen.sort((a, b) => b.utilityScore - a.utilityScore);
    const kept: DroppableBudgetActivity[] = [];
    let currentTotal = sum;
    for (const item of chosen) {
      if (currentTotal - item.cost >= overBudgetAmount) {
        currentTotal -= item.cost;
      } else {
        kept.push(item);
      }
    }
    optimalItems = kept;
  }

  // Ensure deterministic display order (by dayIndex, then cost)
  optimalItems.sort((a, b) => a.dayIndex - b.dayIndex || a.cost - b.cost);
  const optimalPlan = buildCutPlan(optimalItems, overBudgetAmount, totalDroppableUtility);
  const utilitySavedVsGreedy = Math.max(
    0,
    greedyBaseline.totalUtilityLost - optimalPlan.totalUtilityLost,
  );
  const preservedGainPercentPoints = Number(
    Math.max(0, optimalPlan.preservedUtilityPercent - greedyBaseline.preservedUtilityPercent).toFixed(1),
  );

  return {
    totalBudget: targetBudget,
    currentSpentBudget: metrics.spentBudget,
    overBudgetAmount,
    isOverBudget: true,
    canFullyCover: true,
    totalDroppableSavings,
    totalDroppableUtility,
    optimalPlan,
    greedyBaseline,
    utilitySavedVsGreedy,
    preservedGainPercentPoints,
    solverMethod,
    runtimeMs: Number((nowMs() - t0).toFixed(2)),
  };
}

function resolveWarningLevel(
  projectedTotal: number,
  totalBudget: number,
): 'safe' | 'watch' | 'critical' {
  if (totalBudget <= 0) return 'safe';
  if (projectedTotal > totalBudget) return 'critical';
  if (projectedTotal >= totalBudget * BUDGET_NEAR_LIMIT_RATIO) return 'watch';
  return 'safe';
}

/**
 * Dự báo chi tiêu & cảnh báo sớm theo 2 mô hình để đối chiếu:
 * 1. Ngoại suy tuyến tính theo ngày (Simple Linear Day Extrapolation)
 * 2. Mô hình tổng hợp theo tốc độ tiêu thực tế + chi phí lịch trình còn lại (Schedule-Aware Pace Model)
 */
export function forecastTripSpending(
  trip: TripData,
  currentDayOverride?: number,
): TripSpendingForecastResult {
  const metrics = computeBudgetMetrics(trip);
  const totalBudget = metrics.totalBudget;
  const totalDays = Math.max(1, trip.totalDays || trip.days?.length || 1);
  const rawDay = currentDayOverride ?? trip.currentDay ?? 1;
  const elapsedDays = Math.max(1, Math.min(totalDays, Math.round(rawDay)));
  const remainingDays = Math.max(0, totalDays - elapsedDays);

  const validActivityIds = new Set(metrics.allActivities.map((a) => a.id));
  const linkedIds = metrics.linkedActivityIds;

  let elapsedPlannedBaseline = 0;
  let elapsedCompletedCost = 0;
  let elapsedPendingCommitted = 0;
  let futurePlannedCommitted = 0;

  for (const day of trip.days || []) {
    for (const act of day.activities || []) {
      if (act.status === 'Chờ duyệt' || act.type === 'briefing') continue;
      const cost = Math.max(0, Math.round(act.cost || 0));
      if (day.dayIndex <= elapsedDays) {
        elapsedPlannedBaseline += cost;
        if (!linkedIds.has(act.id)) {
          if (act.status === 'Hoàn tất') {
            elapsedCompletedCost += cost;
          } else {
            elapsedPendingCommitted += cost;
          }
        }
      } else if (!linkedIds.has(act.id)) {
        futurePlannedCommitted += cost;
      }
    }
  }

  let elapsedInvoiceCost = 0;
  let unlinkedInvoiceCost = 0;
  for (const inv of metrics.invoicesList) {
    const amt = Math.max(0, Math.round(inv.amount || 0));
    const invDay = inv.dayIndex && inv.dayIndex > 0 ? inv.dayIndex : elapsedDays;
    if (invDay <= elapsedDays) {
      elapsedInvoiceCost += amt;
    }
    if (!inv.linkedActivityId || !validActivityIds.has(inv.linkedActivityId)) {
      unlinkedInvoiceCost += amt;
    }
  }

  const actualSpentToDate = metrics.actualSpentBudget;
  const spentInElapsedWindow = elapsedInvoiceCost + elapsedCompletedCost;

  // Model 1: Linear Extrapolation
  const linearDailyRate = Math.round(actualSpentToDate / elapsedDays);
  const linearProjectedTotal = Math.round((actualSpentToDate / elapsedDays) * totalDays);
  const linearDelta = totalBudget > 0 ? linearProjectedTotal - totalBudget : 0;
  const linearPercentUsed = totalBudget > 0 ? Math.round((linearProjectedTotal / totalBudget) * 100) : 0;

  // Model 2: Schedule-Aware Pace + Remaining Commitments + Unlinked Incidental Burn
  const rawPaceRatio =
    elapsedPlannedBaseline > 0
      ? spentInElapsedWindow / elapsedPlannedBaseline
      : actualSpentToDate > 0 && totalBudget > 0
        ? (actualSpentToDate / elapsedDays) / Math.max(1, totalBudget / totalDays)
        : 1;
  // Shrink pace ratio mildly toward 1.0 on day 1 to avoid extreme noise
  const shrinkage = Math.min(1, elapsedDays / Math.max(2, totalDays * 0.5));
  const smoothedPace = 1 + (rawPaceRatio - 1) * shrinkage;
  const paceMultiplier = Number(Math.max(0.75, Math.min(1.65, smoothedPace)).toFixed(2));

  // Unlinked incidental invoices tend to recur lightly across remaining days
  const unlinkedDailyBurn = Math.round((unlinkedInvoiceCost / elapsedDays) * 0.5);
  const adjustedFutureBurn = Math.round(
    elapsedPendingCommitted +
      futurePlannedCommitted * paceMultiplier +
      unlinkedDailyBurn * remainingDays,
  );
  const compositeProjectedTotal = Math.max(
    metrics.spentBudget,
    Math.round(actualSpentToDate + adjustedFutureBurn),
  );
  const compositeDelta = totalBudget > 0 ? compositeProjectedTotal - totalBudget : 0;
  const compositePercentUsed = totalBudget > 0 ? Math.round((compositeProjectedTotal / totalBudget) * 100) : 0;

  const daySeries: ForecastDayPoint[] = [];
  let linearOverrunDay: number | null = null;
  let compositeOverrunDay: number | null = null;

  for (let d = 1; d <= totalDays; d += 1) {
    const linearCumulative = Math.round((actualSpentToDate / elapsedDays) * d);

    let compositeCumulative: number;
    if (d < elapsedDays) {
      compositeCumulative = Math.round((actualSpentToDate / elapsedDays) * d);
    } else if (d === elapsedDays) {
      compositeCumulative = Math.round(actualSpentToDate + elapsedPendingCommitted);
    } else {
      const progressFuture = remainingDays > 0 ? (d - elapsedDays) / remainingDays : 1;
      const tailBurn = Math.max(0, compositeProjectedTotal - (actualSpentToDate + elapsedPendingCommitted));
      compositeCumulative = Math.round(
        actualSpentToDate + elapsedPendingCommitted + tailBurn * progressFuture,
      );
    }

    if (totalBudget > 0) {
      if (linearOverrunDay === null && linearCumulative > totalBudget) linearOverrunDay = d;
      if (compositeOverrunDay === null && compositeCumulative > totalBudget) compositeOverrunDay = d;
    }

    daySeries.push({
      dayIndex: d,
      linearCumulative,
      compositeCumulative,
      budgetLimit: totalBudget,
    });
  }

  const linearWarning = resolveWarningLevel(linearProjectedTotal, totalBudget);
  const compositeWarning = resolveWarningLevel(compositeProjectedTotal, totalBudget);

  const hotspot = [...metrics.categories]
    .filter((c) => c.allocated > 0 && c.spent > 0)
    .map((c) => {
      const projectedCat = Math.round(c.spent * Math.max(1, paceMultiplier));
      return {
        id: c.id,
        shortName: c.shortName,
        projectedRatioPercent: Math.round((projectedCat / c.allocated) * 100),
      };
    })
    .sort((a, b) => b.projectedRatioPercent - a.projectedRatioPercent)[0] ?? null;

  const earlyWarningLevel: 'safe' | 'watch' | 'critical' =
    compositeWarning === 'critical' || linearWarning === 'critical'
      ? 'critical'
      : compositeWarning === 'watch' || linearWarning === 'watch'
        ? 'watch'
        : 'safe';

  let earlyWarningHeadline = 'Tốc độ chi tiêu nằm trong vùng an toàn';
  let earlyWarningDetails =
    `Theo mô hình tổng hợp (hệ số nhịp độ ${paceMultiplier}x), tổng chi cuối chuyến dự kiến đạt ${compositeProjectedTotal.toLocaleString('vi-VN')} ₫.`;

  if (earlyWarningLevel === 'critical') {
    earlyWarningHeadline = compositeOverrunDay
      ? `Cảnh báo sớm: Nguy cơ vượt ngân sách tại Ngày ${compositeOverrunDay}`
      : 'Cảnh báo sớm: Dự báo chi tiêu vượt hạn mức tổng';
    earlyWarningDetails =
      `Nếu giữ tốc độ tiêu hiện tại (${paceMultiplier}x), cuối tour dự kiến chi ${compositeProjectedTotal.toLocaleString('vi-VN')} ₫ (vượt +${Math.max(0, compositeDelta).toLocaleString('vi-VN')} ₫).`;
  } else if (earlyWarningLevel === 'watch') {
    earlyWarningHeadline = 'Lưu ý sớm: Chi tiêu dự báo chạm ngưỡng cảnh báo (≥85%)';
    earlyWarningDetails =
      `Dự báo cuối tour đạt ${compositePercentUsed}% hạn mức (${compositeProjectedTotal.toLocaleString('vi-VN')} ₫). Cần theo dõi chặt các khoản phát sinh mới.`;
  }

  return {
    totalBudget,
    totalDays,
    elapsedDays,
    remainingDays,
    actualSpentToDate,
    plannedRemainingCommitted: metrics.plannedCommittedBudget,
    paceMultiplier,
    linearModel: {
      id: 'linear',
      label: 'Ngoại suy tuyến tính theo ngày',
      dailyBurnRate: linearDailyRate,
      projectedTotal: linearProjectedTotal,
      projectedDelta: linearDelta,
      projectedPercentUsed: linearPercentUsed,
      projectedOverrunDay: linearOverrunDay,
      warningLevel: linearWarning,
    },
    compositeModel: {
      id: 'composite',
      label: 'Tổng hợp tốc độ tiêu + lịch trình còn lại',
      dailyBurnRate: remainingDays > 0 ? Math.round(adjustedFutureBurn / remainingDays) : linearDailyRate,
      projectedTotal: compositeProjectedTotal,
      projectedDelta: compositeDelta,
      projectedPercentUsed: compositePercentUsed,
      projectedOverrunDay: compositeOverrunDay,
      warningLevel: compositeWarning,
    },
    daySeries,
    hotspotCategory: hotspot,
    earlyWarningLevel,
    earlyWarningHeadline,
    earlyWarningDetails,
  };
}
