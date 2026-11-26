import assert from 'node:assert/strict';
import test from 'node:test';
import { createAiRiskAlerts } from '../src/utils/schedule/alertDetector';
import { buildAIPlanWaypoints, lookupCoordinates } from '../src/utils/route/vietnamGeo';
import {
  buildEditableAiPlan,
  changeCandidateOptionDayInPlan,
  computeAiPreviewMinLossCut,
  computeCandidateSpatialProximity,
  computeEditablePlanRouteKm,
  evaluateAiPlanBudget,
  findMatchingCandidateActivity,
  normalizeCandidateCategory,
  optimizeEditableDayWithTsp,
  suggestRouteCorridorStops,
  toggleCandidateOptionInPlan,
} from '../src/components/modals/trip-planner/aiPlannerHelpers';
import { solveTtdpCandidateSelection } from '../src/utils/route/ttdpSolver';
import { buildManualTrip } from '../src/components/modals/trip-planner/buildManualTrip';

test('AI waypoints use valid generated coordinates, skip unknown locations, and retain route endpoints', () => {
  assert.equal(lookupCoordinates('Điểm không có tọa độ'), null);

  const waypoints = buildAIPlanWaypoints('Đà Nẵng', 'Huế', [
    {
      location: 'Bà Nà Hills',
      timeStart: '09:00',
      coordinates: { lat: 15.9977, lng: 107.9964 },
    },
    {
      location: 'Điểm không có tọa độ',
      coordinates: { lat: 91, lng: 181 },
    },
  ]);

  assert.equal(waypoints.length, 3);
  assert.equal(waypoints[0].name, 'Đà Nẵng');
  assert.equal(waypoints.at(-1)?.name, 'Huế');
  assert.deepEqual(
    { lat: waypoints[1].lat, lng: waypoints[1].lng, arrivalTime: waypoints[1].arrivalTime },
    { lat: 15.9977, lng: 107.9964, arrivalTime: '09:00' },
  );
  assert.ok(waypoints.every((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng)));
});

test('AI operational risks become visible categorized alerts', () => {
  const alerts = createAiRiskAlerts('trip-ai-1', [
    { title: 'Mưa lớn buổi chiều', level: 'high', advice: 'Chuyển hoạt động ngoài trời vào buổi sáng.' },
    { title: 'Thiếu thời gian di chuyển', level: 'warning', advice: 'Bổ sung thời gian đệm.' },
    { title: '', level: 'error', advice: 'Bỏ qua mục không có tiêu đề.' },
  ]);

  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].severity, 'error');
  assert.equal(alerts[0].category, 'weather');
  assert.equal(alerts[1].severity, 'warning');
  assert.equal(alerts[1].category, 'traffic');
});

test('suggestRouteCorridorStops suggests intermediate route stops and excludes endpoints', () => {
  const stops = suggestRouteCorridorStops('TP. Hồ Chí Minh', 'Đà Lạt');
  assert.ok(stops.length > 0, 'Expected at least one corridor/nearby stop between TP.HCM and Đà Lạt');
  assert.ok(stops.every((s) => s.name !== 'TP. Hồ Chí Minh' && s.name !== 'Đà Lạt'));
  assert.ok(stops.every((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng)));
});

test('buildEditableAiPlan & evaluateAiPlanBudget dynamically evaluate sufficient, tight, and exceeded states', () => {
  const plan = buildEditableAiPlan(
    {
      title: 'Tuyến Sài Gòn - Đà Lạt',
      routeSummary: { origin: 'TP. Hồ Chí Minh', destination: 'Đà Lạt', totalKm: 310 },
      budget: {
        unit: 'VND',
        breakdown: {
          transport: 4_000_000,
          hotel: 6_000_000,
          meal: 3_000_000,
          sightseeing: 2_000_000,
          contingency: 0,
        },
      },
      days: [
        {
          dayIndex: 1,
          summary: 'Khởi hành lên cao nguyên',
          activities: [
            {
              timeStart: '08:00',
              timeEnd: '12:00',
              title: 'Xe du lịch di chuyển',
              location: 'Bảo Lộc',
              type: 'transport',
              cost: 4_000_000,
              openHours: '00:00 - 24:00',
            },
            {
              timeStart: '14:00',
              timeEnd: '17:00',
              title: 'Nhận phòng resort cao cấp',
              location: 'Hồ Tuyền Lâm',
              type: 'hotel',
              cost: 6_000_000,
              openHours: '14:00 - 22:00',
            },
            {
              timeStart: '18:00',
              timeEnd: '20:00',
              title: 'Bữa tối đặc sản',
              location: 'Chợ Đêm Đà Lạt',
              type: 'meal',
              cost: 3_000_000,
            },
            {
              timeStart: '20:30',
              timeEnd: '22:00',
              title: 'Vé show nghệ thuật',
              location: 'Quảng trường Lâm Viên',
              type: 'sightseeing',
              cost: 2_000_000,
            },
          ],
        },
      ],
      candidatePlaces: [
        {
          id: 'cand-1',
          name: 'Thác Datanla',
          category: 'sightseeing',
          location: 'Thác Datanla, Đà Lạt',
          estimatedCost: 1_200_000,
          openHours: '07:00 - 17:00',
          suggestedDay: 1,
          description: 'Trải nghiệm máng trượt xuyên rừng thông.',
          reason: 'Nằm ngay trục cửa ngõ vào Đà Lạt',
          onRoute: true,
        },
      ],
    },
    '2026-12-01',
    'TP. Hồ Chí Minh',
    'Đà Lạt',
    10,
    'tourist_bus',
    1000,
  );

  assert.equal(plan.days.length, 1);
  assert.equal(plan.days[0].activities.length, 4);
  assert.equal(plan.candidatePlaces.length, 5);
  assert.equal(plan.candidatePlaces[0].name, 'Thác Datanla');
  assert.equal(plan.candidatePlaces[0].onRoute, true);

  // Total = 15,000,000 VND
  const exceededEval = evaluateAiPlanBudget({
    targetBudgetVnd: 12_000_000,
    days: plan.days,
    aiBreakdown: plan.aiBreakdown,
    rawTotalActivitiesCost: plan.rawTotalActivitiesCost,
    rawBreakdownSum: plan.rawBreakdownSum,
    memberCount: 10,
    daysCount: 1,
  });
  assert.equal(exceededEval.status, 'exceeded');
  assert.equal(exceededEval.estimatedTotalVnd, 15_000_000);
  assert.equal(exceededEval.diffVnd, -3_000_000);

  // Tight: 16,000,000 target vs 15,000,000 estimated (93.75% >= 85%)
  const tightEval = evaluateAiPlanBudget({
    targetBudgetVnd: 16_000_000,
    days: plan.days,
    aiBreakdown: plan.aiBreakdown,
    rawTotalActivitiesCost: plan.rawTotalActivitiesCost,
    rawBreakdownSum: plan.rawBreakdownSum,
    memberCount: 10,
    daysCount: 1,
  });
  assert.equal(tightEval.status, 'tight');

  // Toggle off the 6,000,000 hotel activity -> new total 9,000,000 vs 12,000,000 target => sufficient!
  const trimmedDays = plan.days.map((d) => ({
    ...d,
    activities: d.activities.map((a) =>
      a.title.includes('resort') ? { ...a, selected: false } : a,
    ),
  }));
  const sufficientEval = evaluateAiPlanBudget({
    targetBudgetVnd: 12_000_000,
    days: trimmedDays,
    aiBreakdown: plan.aiBreakdown,
    rawTotalActivitiesCost: plan.rawTotalActivitiesCost,
    rawBreakdownSum: plan.rawBreakdownSum,
    memberCount: 10,
    daysCount: 1,
  });
  assert.equal(sufficientEval.status, 'sufficient');
  assert.equal(sufficientEval.estimatedTotalVnd, 9_000_000);
  assert.equal(sufficientEval.diffVnd, 3_000_000);
});

test('optimizeEditableDayWithTsp keeps unselected activities intact while optimizing selected ones', () => {
  const result = optimizeEditableDayWithTsp({
    dayIndex: 1,
    dateLabel: '01/12',
    dayName: 'Thứ Ba',
    dateNum: 1,
    fullDate: '2026-12-01',
    confirmedCount: 3,
    pendingCount: 0,
    dispatcherNote: 'Test TSP',
    activities: [
      {
        id: 'a1',
        timeStart: '08:00',
        timeEnd: '09:00',
        title: 'Xuất phát Đà Lạt',
        location: 'Đà Lạt',
        status: 'Đã xác nhận',
        type: 'transport',
        details: '',
        cost: 0,
        selected: true,
        coordinates: { lat: 11.9404, lng: 108.4583 },
      },
      {
        id: 'a2',
        timeStart: '09:30',
        timeEnd: '10:30',
        title: 'Nha Trang (bị bỏ chọn)',
        location: 'Nha Trang',
        status: 'Đã xác nhận',
        type: 'sightseeing',
        details: '',
        cost: 100_000,
        selected: false,
        coordinates: { lat: 12.2388, lng: 109.1967 },
      },
      {
        id: 'a3',
        timeStart: '11:00',
        timeEnd: '12:00',
        title: 'Hồ Xuân Hương',
        location: 'Hồ Xuân Hương',
        status: 'Đã xác nhận',
        type: 'sightseeing',
        details: '',
        cost: 0,
        selected: true,
        coordinates: { lat: 11.9436, lng: 108.4426 },
      },
    ],
  });

  assert.equal(result.day.activities.length, 3);
  const unselected = result.day.activities.find((a) => a.id === 'a2');
  assert.equal(unselected?.selected, false);
  assert.equal(result.day.activities.at(-1)?.id, 'a2');
});

test('toggleCandidateOptionInPlan & changeCandidateOptionDayInPlan let users browse hotels/meals, toggle options, and check initial budget', () => {
  assert.equal(normalizeCandidateCategory('hotel'), 'hotel');
  assert.equal(normalizeCandidateCategory('food'), 'meal');
  assert.equal(normalizeCandidateCategory('Quán ăn đặc sản'), 'meal');

  const plan = buildEditableAiPlan(
    {
      routeSummary: { origin: 'TP. Hồ Chí Minh', destination: 'Đà Lạt', totalKm: 310 },
      days: [
        {
          dayIndex: 1,
          summary: 'Ngày 1',
          activities: [
            {
              timeStart: '09:00',
              timeEnd: '11:00',
              title: 'Hồ Xuân Hương',
              location: 'Đà Lạt',
              type: 'sightseeing',
              cost: 0,
            },
          ],
        },
        {
          dayIndex: 2,
          summary: 'Ngày 2',
          activities: [
            {
              timeStart: '09:00',
              timeEnd: '11:00',
              title: 'Thung Lũng Tình Yêu',
              location: 'Đà Lạt',
              type: 'sightseeing',
              cost: 2_500_000,
            },
          ],
        },
      ],
      candidatePlaces: [
        {
          id: 'hotel-1',
          name: 'Ana Mandara Villas Dalat',
          category: 'hotel',
          priceTier: 'Cao cấp',
          location: 'Lê Lai, Đà Lạt',
          estimatedCost: 9_000_000,
          openHours: '14:00 - 12:00',
          suggestedDay: 1,
          description: 'Biệt thự cổ giữa rừng thông.',
          reason: 'Lưu trú cao cấp cho đoàn',
          onRoute: false,
        },
        {
          id: 'meal-1',
          name: 'Lẩu gà lá é Tao Ngộ',
          category: 'meal',
          priceTier: 'Tiết kiệm',
          location: 'Đà Lạt',
          estimatedCost: 1_800_000,
          openHours: '09:00 - 22:00',
          suggestedDay: 1,
          description: 'Đặc sản lẩu gà lá é.',
          reason: 'Quán nổi tiếng giá hợp lý',
          onRoute: false,
        },
      ],
    },
    '2026-12-01',
    'TP. Hồ Chí Minh',
    'Đà Lạt',
    10,
    'tourist_bus',
    2000,
  );

  // Initially neither hotel-1 nor meal-1 is selected -> cost = 2,500,000 (within 10,000,000 initial budget)
  const hotelOpt = plan.candidatePlaces.find((p) => p.id === 'hotel-1')!;
  const mealOpt = plan.candidatePlaces.find((p) => p.id === 'meal-1')!;
  assert.equal(findMatchingCandidateActivity(plan.days, hotelOpt), null);

  // Select luxury hotel (9,000,000) -> total 11,500,000 > 10,000,000 => exceeded!
  const step1 = toggleCandidateOptionInPlan(plan, hotelOpt, 1, 2001);
  assert.equal(step1.action, 'selected');
  assert.equal(findMatchingCandidateActivity(step1.plan.days, hotelOpt)?.activity.selected, true);

  const evalOver = evaluateAiPlanBudget({
    targetBudgetVnd: 10_000_000,
    days: step1.plan.days,
    aiBreakdown: step1.plan.aiBreakdown,
    rawTotalActivitiesCost: step1.plan.rawTotalActivitiesCost,
    rawBreakdownSum: step1.plan.rawBreakdownSum,
    memberCount: 10,
    daysCount: 2,
  });
  assert.equal(evalOver.status, 'exceeded');

  // Toggle hotel off and add meal-1 -> total 4,300,000 <= 10,000,000 => sufficient!
  const step2 = toggleCandidateOptionInPlan(step1.plan, hotelOpt, 1, 2002);
  assert.equal(step2.action, 'unselected');
  const step3 = toggleCandidateOptionInPlan(step2.plan, mealOpt, 1, 2003);
  assert.equal(step3.action, 'selected');

  // Move meal-1 to Day 2
  const step4 = changeCandidateOptionDayInPlan(step3.plan, mealOpt, 2);
  assert.equal(findMatchingCandidateActivity(step4.days, mealOpt)?.dayIndex, 2);

  const evalOk = evaluateAiPlanBudget({
    targetBudgetVnd: 10_000_000,
    days: step4.days,
    aiBreakdown: step4.aiBreakdown,
    rawTotalActivitiesCost: step4.rawTotalActivitiesCost,
    rawBreakdownSum: step4.rawBreakdownSum,
    memberCount: 10,
    daysCount: 2,
  });
  assert.equal(evalOk.status, 'sufficient');
  assert.equal(evalOk.estimatedTotalVnd, 4_300_000);
});

test('computeEditablePlanRouteKm preserves full intercity route km even after TOPTW intra-day optimization', () => {
  const plan = buildEditableAiPlan(
    {
      routeSummary: { origin: 'TP. Hồ Chí Minh', destination: 'Đà Lạt', totalKm: 308 },
      days: [
        {
          dayIndex: 1,
          summary: 'Ngày 1',
          activities: [
            {
              timeStart: '09:00',
              timeEnd: '10:30',
              title: 'Hồ Xuân Hương',
              location: 'Hồ Xuân Hương',
              type: 'sightseeing',
              cost: 100_000,
              coordinates: { lat: 11.9436, lng: 108.4426 },
            },
            {
              timeStart: '11:30',
              timeEnd: '13:00',
              title: 'Chợ Đà Lạt',
              location: 'Đà Lạt',
              type: 'meal',
              cost: 400_000,
              coordinates: { lat: 11.9404, lng: 108.4583 },
            },
          ],
        },
      ],
      candidatePlaces: [
        {
          id: 'c1',
          name: 'Hồ Xuân Hương',
          category: 'sightseeing',
          location: 'Hồ Xuân Hương',
          estimatedCost: 100_000,
          openHours: '06:00 - 21:00',
          suggestedDay: 1,
          description: 'Trung tâm thành phố',
          reason: 'Cảnh đẹp',
          onRoute: false,
          coordinates: { lat: 11.9436, lng: 108.4426 },
        },
        {
          id: 'c2',
          name: 'Chợ Đà Lạt',
          category: 'meal',
          location: 'Đà Lạt',
          estimatedCost: 400_000,
          openHours: '06:00 - 22:00',
          suggestedDay: 1,
          description: 'Ẩm thực',
          reason: 'Đặc sản',
          onRoute: false,
          coordinates: { lat: 11.9404, lng: 108.4583 },
        },
      ],
    },
    '2026-12-01',
    'TP. Hồ Chí Minh',
    'Đà Lạt',
    10,
    'tourist_bus',
    3000,
  );

  const solved = solveTtdpCandidateSelection({
    candidates: plan.candidatePlaces,
    days: plan.days,
    budgetTargetVnd: 5_000_000,
    planningMethod: 'balanced',
  });
  // Intra-day km only measures Dalat inner points (~2 km), omitting TP.HCM -> Dalat
  assert.ok(solved.totalKm < 20);

  const syncedFullRouteKm = computeEditablePlanRouteKm({
    origin: plan.origin,
    destination: plan.destination,
    days: solved.days,
  });
  // Intercity route km (TP.HCM -> Hồ Xuân Hương -> Đà Lạt) matches LiveRouteMap (~280-360 km)
  assert.ok(syncedFullRouteKm > 250, `Expected intercity km > 250, got ${syncedFullRouteKm}`);
});

test('computeAiPreviewMinLossCut selects minimum-utility-loss subset when exceeded and buildManualTrip preserves arrivalTime across stops', () => {
  const plan = buildEditableAiPlan(
    {
      routeSummary: { origin: 'Đà Nẵng', destination: 'Huế', totalKm: 100 },
      days: [
        {
          dayIndex: 1,
          summary: 'Ngày 1',
          activities: [
            {
              timeStart: '08:00',
              timeEnd: '11:00',
              title: 'Vé cáp treo Bà Nà',
              location: 'Đà Nẵng',
              type: 'sightseeing',
              cost: 4_000_000,
            },
            {
              timeStart: '12:00',
              timeEnd: '13:30',
              title: 'Cơm niêu đặc sản',
              location: 'Đà Nẵng',
              type: 'meal',
              cost: 1_500_000,
            },
            {
              timeStart: '14:30',
              timeEnd: '17:00',
              title: 'Check-in khách sạn trung tâm',
              location: 'Huế',
              type: 'hotel',
              cost: 5_000_000,
            },
          ],
        },
      ],
      candidatePlaces: [],
    },
    '2026-12-01',
    'Đà Nẵng',
    'Huế',
    8,
    'tourist_bus',
    4000,
  );

  const cut = computeAiPreviewMinLossCut({
    targetBudgetVnd: 7_000_000,
    unitemizedBaseCostVnd: 0,
    days: plan.days,
    origin: plan.origin,
    destination: plan.destination,
    vehicle: plan.vehicle,
  });
  assert.ok(cut);
  assert.equal(cut.isOverBudget, true);
  assert.equal(cut.canFullyCover, true);
  assert.ok(cut.optimalPlan.totalSavedVnd >= 3_500_000);

  const manualTrip = buildManualTrip({
    tripTitle: 'Đà Nẵng - Huế 8 điểm',
    tripCode: 'DN-HUE-8',
    origin: 'Đà Nẵng',
    destination: 'Huế',
    startDate: '2026-12-01',
    totalDays: 1,
    vehicle: 'Xe 16 chỗ',
    membersCount: 4,
    budgetEstimated: 10_000_000,
    totalCalculatedCost: 1_000_000,
    totalActivitiesCount: 7,
    manualDays: [
      {
        dayIndex: 1,
        dateLabel: 'T3 1',
        dayName: 'T3',
        dateNum: 1,
        fullDate: 'T3, 01/12/2026',
        confirmedCount: 7,
        pendingCount: 0,
        dispatcherNote: '',
        activities: Array.from({ length: 7 }, (_, i) => ({
          id: `m-act-${i + 1}`,
          timeStart: `${String(8 + i).padStart(2, '0')}:00`,
          timeEnd: `${String(9 + i).padStart(2, '0')}:00`,
          title: `Điểm ${i + 1}`,
          location: `Điểm ${i + 1}`,
          status: 'Đã xác nhận' as const,
          type: 'sightseeing' as const,
          details: '',
          cost: 100_000,
          coordinates: { lat: 16.05 + i * 0.05, lng: 108.15 - i * 0.04 },
        })),
      },
    ],
  });

  // buildAIPlanWaypoints keeps all 7 intermediate stops + origin + destination = 9 waypoints and preserves arrivalTime
  assert.equal(manualTrip.waypoints.length, 9);
  assert.equal(manualTrip.waypoints[1].arrivalTime, '08:00');
});

test('computeCandidateSpatialProximity accurately classifies central, on_route, nearby, far, and unlocated places', () => {
  const origin = { lat: 10.8231, lng: 106.6297 }; // TP.HCM
  const dalatCenter = { lat: 11.9404, lng: 108.4583 }; // Đà Lạt center
  const routePoints = [origin, dalatCenter];

  // Near Đà Lạt center (Hồ Xuân Hương ~1.1 km from center)
  const centralRes = computeCandidateSpatialProximity({
    candidate: { coordinates: { lat: 11.9436, lng: 108.4426 }, onRoute: false },
    routePoints,
    centerPoint: dalatCenter,
  });
  assert.equal(centralRes.status, 'central');
  assert.equal(centralRes.label, 'Trung tâm');

  // Stop along TP.HCM -> Đà Lạt corridor (Bảo Lộc ~11.5473, 107.8077 is right along the segment, >40km from Dalat center)
  const onRouteRes = computeCandidateSpatialProximity({
    candidate: { coordinates: { lat: 11.5473, lng: 107.8077 }, onRoute: true },
    routePoints,
    centerPoint: dalatCenter,
  });
  assert.equal(onRouteRes.status, 'on_route');
  assert.equal(onRouteRes.label, 'Tiện đường');

  // Nearby Dalat (~11 km outside center, e.g., Cầu Đất)
  const nearbyRes = computeCandidateSpatialProximity({
    candidate: { coordinates: { lat: 11.835, lng: 108.535 }, onRoute: false },
    routePoints,
    centerPoint: dalatCenter,
  });
  assert.equal(nearbyRes.status, 'nearby');

  // Far away (>30 km off route and center)
  const farRes = computeCandidateSpatialProximity({
    candidate: { coordinates: { lat: 12.2388, lng: 109.1967 }, onRoute: false },
    routePoints,
    centerPoint: dalatCenter,
  });
  assert.equal(farRes.status, 'far');

  // Unlocated candidate without onRoute flag
  const unlocatedRes = computeCandidateSpatialProximity({
    candidate: { onRoute: false },
    routePoints,
    centerPoint: dalatCenter,
  });
  assert.equal(unlocatedRes.status, 'unlocated');
});




