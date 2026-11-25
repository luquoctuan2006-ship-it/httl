import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TripData } from '../src/types/travel';
import { normalizeTripData } from '../src/utils/trip/normalizeTripData';
import {
  forecastTripSpending,
  optimizeCategoryAllocations,
  solveMinimumLossBudgetCut,
} from '../src/utils/trip/budgetOptimizer';

function buildBudgetOptimizationTrip(budgetTotal = 10_000_000): TripData {
  return normalizeTripData({
    id: 'trip-opt-budget-1',
    code: 'OPT-B1',
    title: 'Đà Nẵng - Hội An 3 ngày',
    status: 'Đang vận hành',
    dates: '10/11/2026 - 12/11/2026',
    origin: 'DN',
    originFull: 'Đà Nẵng',
    destination: 'HA',
    destinationFull: 'Hội An',
    currentDay: 1,
    totalDays: 3,
    budgetTotal,
    days: [
      {
        dayIndex: 1,
        dateLabel: '10/11',
        dayName: 'T3',
        dateNum: 10,
        fullDate: '10/11/2026',
        confirmedCount: 3,
        pendingCount: 0,
        activities: [
          {
            id: 'act-1',
            timeStart: '08:00',
            timeEnd: '09:30',
            title: 'Thuê xe đưa đón sân bay',
            location: 'Sân bay Đà Nẵng',
            status: 'Hoàn tất',
            type: 'transport',
            details: '',
            cost: 1_500_000,
          },
          {
            id: 'act-2',
            timeStart: '10:00',
            timeEnd: '12:00',
            title: 'Cáp treo Bà Nà Hills (Điểm nhấn)',
            location: 'Bà Nà Hills',
            status: 'Đã xác nhận',
            type: 'sightseeing',
            details: '',
            highlight: true,
            cost: 3_600_000,
          },
          {
            id: 'act-3',
            timeStart: '19:00',
            timeEnd: '20:30',
            title: 'Nhà hàng hải sản cao cấp',
            location: 'Biển Mỹ Khê',
            status: 'Đã xác nhận',
            type: 'meal',
            details: '',
            cost: 2_800_000,
          },
        ],
      },
      {
        dayIndex: 2,
        dateLabel: '11/11',
        dayName: 'T4',
        dateNum: 11,
        fullDate: '11/11/2026',
        confirmedCount: 2,
        pendingCount: 0,
        activities: [
          {
            id: 'act-4',
            timeStart: '09:00',
            timeEnd: '11:30',
            title: 'Ngũ Hành Sơn & Làng đá',
            location: 'Ngũ Hành Sơn',
            status: 'Đã xác nhận',
            type: 'sightseeing',
            details: '',
            highlight: true,
            cost: 1_200_000,
          },
          {
            id: 'act-5',
            timeStart: '14:00',
            timeEnd: '17:00',
            title: 'Trải nghiệm spa & du thuyền tùy chọn',
            location: 'Sông Hàn',
            status: 'Cần xử lý',
            type: 'sightseeing',
            details: '',
            highlight: false,
            cost: 2_500_000,
          },
        ],
      },
      {
        dayIndex: 3,
        dateLabel: '12/11',
        dayName: 'T5',
        dateNum: 12,
        fullDate: '12/11/2026',
        confirmedCount: 1,
        pendingCount: 0,
        activities: [
          {
            id: 'act-6',
            timeStart: '10:00',
            timeEnd: '11:30',
            title: 'Phố cổ Hội An',
            location: 'Hội An',
            status: 'Đã xác nhận',
            type: 'sightseeing',
            details: '',
            highlight: true,
            cost: 900_000,
          },
        ],
      },
    ],
    invoices: [
      {
        id: 'inv-1',
        title: 'Phí gửi xe & nước uống ngày 1',
        category: 'contingency',
        amount: 400_000,
        date: '2026-11-10',
        dayIndex: 1,
      },
    ],
  });
}

test('optimizeCategoryAllocations maximizes concave utility while respecting committed floors and total budget', () => {
  const trip = buildBudgetOptimizationTrip(14_000_000);
  const result = optimizeCategoryAllocations(trip, {
    transport: 2,
    hotel: 2,
    meal: 3,
    sightseeing: 5,
    contingency: 2,
  });

  const sumOptimal =
    result.optimalAllocations.transport +
    result.optimalAllocations.hotel +
    result.optimalAllocations.meal +
    result.optimalAllocations.sightseeing +
    result.optimalAllocations.contingency;

  assert.equal(sumOptimal, 14_000_000);
  assert.equal(result.floorInfeasibleOverBudget, false);
  assert.ok(result.optimalSatisfactionScore >= result.fixedSatisfactionScore);
  assert.ok(result.optimalDeficitCategories <= result.fixedDeficitCategories);

  // Committed spend in sightseeing is 3.6M + 1.2M + 2.5M + 0.9M = 8.2M; solver must cover it
  assert.ok(result.optimalAllocations.sightseeing >= 8_200_000);
});

test('solveMinimumLossBudgetCut preserves more experience utility than greedy drop-costliest baseline', () => {
  const trip = buildBudgetOptimizationTrip(10_000_000);
  // Total spent = 1.5 + 3.6 + 2.8 + 1.2 + 2.5 + 0.9 + 0.4 = 12.9M => over by 2.9M
  // Greedy drops act-2 (3.6M, highlight=true, high utility!).
  // Optimal 0-1 Knapsack should pick act-5 (2.5M, non-highlight) + act-6 (0.9M) OR act-3 (2.8M) + ... avoiding dropping act-2 if cheaper utility exists!
  const cut = solveMinimumLossBudgetCut(trip);

  assert.equal(cut.isOverBudget, true);
  assert.equal(cut.overBudgetAmount, 2_900_000);
  assert.equal(cut.canFullyCover, true);
  assert.ok(cut.optimalPlan.totalSavedVnd >= 2_900_000);
  assert.ok(cut.optimalPlan.totalUtilityLost <= cut.greedyBaseline.totalUtilityLost);
  // Completed act-1 must never be recommended for cutting
  assert.equal(
    cut.optimalPlan.selectedItems.some((item) => item.activityId === 'act-1'),
    false,
  );
});

test('forecastTripSpending produces linear and composite pace models with early warning detection', () => {
  const trip = buildBudgetOptimizationTrip(10_000_000);
  const forecast = forecastTripSpending(trip, 1);

  assert.equal(forecast.totalDays, 3);
  assert.equal(forecast.elapsedDays, 1);
  assert.equal(forecast.daySeries.length, 3);
  assert.ok(forecast.compositeModel.projectedTotal > 10_000_000);
  assert.equal(forecast.earlyWarningLevel, 'critical');
  assert.ok(forecast.compositeModel.projectedOverrunDay !== null);
});
