import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ROAD_FACTOR,
  estimateRoadDistanceKm,
} from '../src/utils/route/routeProgress';
import {
  ROAD_FACTOR as VALIDATOR_ROAD_FACTOR,
  isCheckinActivity,
  parseRules,
  validateDayScheduleLayout,
} from '../src/utils/schedule/scheduleValidator';
import {
  buildFallbackTravelMatrix,
  buildTravelMatrixFromArrays,
} from '../src/utils/route/travelMatrix';
import {
  benchmarkDayRoutingAlgorithms,
  optimizeStopSequenceWithAlgorithm,
  shouldAnchorFirstActivity,
  solveDayScheduleOptimal,
  solveSegmentExactHeldKarpDP,
  solveTtdpCandidateSelection,
  type RouteNode,
} from '../src/utils/route/ttdpSolver';
import { autoArrangeDayActivities } from '../src/utils/schedule/scheduleAutoArranger';
import { computeOsrmTableMatrix } from '../src/server/routes/routing';
import type { Activity, DaySchedule } from '../src/types/travel';
import type { CandidatePlaceItem, EditableAiDay } from '../src/components/modals/trip-planner/aiPlannerHelpers';

test('ROAD_FACTOR đồng nhất 1.3 giữa routeProgress và scheduleValidator', () => {
  assert.equal(ROAD_FACTOR, 1.3);
  assert.equal(VALIDATOR_ROAD_FACTOR, 1.3);
});

test('isCheckinActivity không khóa Gửi hành lý buổi sáng sang 14:00 trong autoArrangeDayActivities', () => {
  const activities: Activity[] = [
    {
      id: 'drop-luggage',
      timeStart: '08:30',
      timeEnd: '09:00',
      title: 'Gửi hành lý khách sạn Đà Lạt',
      location: 'Khách sạn Ana Mandara',
      status: 'Đã xác nhận',
      type: 'hotel',
      details: 'Gửi hành lý trước giờ tham quan',
    },
    {
      id: 'checkin-real',
      timeStart: '13:00',
      timeEnd: '14:00',
      title: 'Nhận phòng khách sạn nghỉ ngơi',
      location: 'Khách sạn Ana Mandara',
      status: 'Đã xác nhận',
      type: 'hotel',
      details: 'Check-in nhận phòng',
    },
  ];

  assert.equal(isCheckinActivity(activities[0]), false);
  assert.equal(isCheckinActivity(activities[1]), true);

  const arranged = autoArrangeDayActivities(activities, { defaultBufferMinutes: 20 });
  // Gửi hành lý giữ buổi sáng 08:30, không bị đẩy xuống 14:00
  assert.equal(arranged.reorderedActivities[0].timeStart, '08:30');
  // Nhận phòng thực sự được đẩy tới >= 14:00
  assert.equal(arranged.reorderedActivities[1].timeStart, '14:00');
});

test('Held-Karp Exact DP đạt tối ưu toàn cục tuyệt đối (trùng vét cạn mọi hoán vị)', () => {
  const anchorLeft: RouteNode = { id: 'start', name: 'Start', lat: 16.0, lng: 108.0, locked: true };
  const anchorRight: RouteNode = { id: 'end', name: 'End', lat: 16.0, lng: 108.25, locked: true };
  const segment: RouteNode[] = [
    { id: 'n1', name: 'A', lat: 16.0, lng: 108.05 },
    { id: 'n2', name: 'B', lat: 16.0, lng: 107.96 },
    { id: 'n3', name: 'C', lat: 16.0, lng: 108.22 },
    { id: 'n4', name: 'D', lat: 16.0, lng: 107.8 },
  ];

  const dist = (a: RouteNode, b: RouteNode) => estimateRoadDistanceKm(a, b);
  const nnSeq = optimizeStopSequenceWithAlgorithm([anchorLeft, ...segment, anchorRight], {
    anchorFirst: true,
    algorithm: 'nearest_neighbor',
  });
  const dpOrdered = solveSegmentExactHeldKarpDP(segment, anchorLeft, anchorRight, dist);

  const tourKm = (nodes: RouteNode[]) => {
    let s = 0;
    for (let i = 1; i < nodes.length; i += 1) s += dist(nodes[i - 1], nodes[i]);
    return Number(s.toFixed(1));
  };

  // Vét cạn toàn bộ 4! = 24 hoán vị để kiểm chứng Held-Karp DP đạt nghiệm tối ưu toàn cục
  const permute = (arr: RouteNode[]): RouteNode[][] => {
    if (arr.length <= 1) return [arr];
    const out: RouteNode[][] = [];
    for (let i = 0; i < arr.length; i += 1) {
      const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
      for (const p of permute(rest)) out.push([arr[i], ...p]);
    }
    return out;
  };
  const bruteMinKm = Math.min(...permute(segment).map((p) => tourKm([anchorLeft, ...p, anchorRight])));
  const dpKm = tourKm([anchorLeft, ...dpOrdered, anchorRight]);

  assert.equal(dpKm, bruteMinKm);
  assert.ok(dpKm <= nnSeq.optimizedKm);
});

test('solveTtdpCandidateSelection tôn trọng ngân sách tối đa và tạo lịch trình 0 vi phạm', () => {
  const candidates: CandidatePlaceItem[] = [
    {
      id: 'h1',
      name: 'Khách sạn Trung Tâm Đà Lạt',
      category: 'hotel',
      categoryGroup: 'hotel',
      location: 'Đà Lạt',
      estimatedCost: 4_000_000,
      openHours: '14:00 - 22:00',
      suggestedDay: 1,
      description: 'Lưu trú trung tâm',
      reason: 'Thuận tiện đi lại',
      onRoute: false,
      coordinates: { lat: 11.9404, lng: 108.4583 },
    },
    {
      id: 'h2-lux',
      name: 'Resort Siêu Sang Đắt Đỏ',
      category: 'hotel',
      categoryGroup: 'hotel',
      location: 'Tuyền Lâm, Đà Lạt',
      estimatedCost: 22_000_000,
      openHours: '14:00 - 22:00',
      suggestedDay: 1,
      description: 'Resort cao cấp',
      reason: 'Nghỉ dưỡng',
      onRoute: false,
      coordinates: { lat: 11.8942, lng: 108.4316 },
    },
    {
      id: 'm1',
      name: 'Cơm Niêu Hương Việt',
      category: 'meal',
      categoryGroup: 'meal',
      location: 'Đà Lạt',
      estimatedCost: 1_500_000,
      openHours: '10:30 - 21:00',
      suggestedDay: 1,
      description: 'Ăn trưa đoàn',
      reason: 'Đặc sản địa phương',
      onRoute: true,
      coordinates: { lat: 11.9441, lng: 108.4422 },
    },
    {
      id: 's1',
      name: 'Thác Datanla',
      category: 'sightseeing',
      categoryGroup: 'sightseeing',
      location: 'Đà Lạt',
      estimatedCost: 1_200_000,
      openHours: '07:30 - 17:00',
      suggestedDay: 1,
      description: 'Tham quan thác',
      reason: 'Nổi tiếng',
      onRoute: true,
      coordinates: { lat: 11.9022, lng: 108.4494 },
    },
  ];

  const days: EditableAiDay[] = [
    {
      dayIndex: 1,
      dateLabel: 'T6 01',
      dayName: 'T6',
      dateNum: 1,
      fullDate: 'Thứ Sáu, 01/05',
      confirmedCount: 0,
      pendingCount: 0,
      activities: [],
    },
  ];

  const rules = parseRules(null);
  const pts = candidates.map((c) => c.coordinates!).filter(Boolean);
  const matrix = buildFallbackTravelMatrix(pts, rules);

  const solved = solveTtdpCandidateSelection({
    candidates,
    days,
    budgetTargetVnd: 8_000_000,
    planningMethod: 'balanced',
    selectedStopNames: ['Thác Datanla'],
    rules,
    matrix,
  });

  assert.ok(solved.estimatedTotalVnd <= 8_000_000);
  assert.ok(!solved.selectedCandidateIds.includes('h2-lux'));
  assert.ok(solved.selectedCandidateIds.includes('h1'));
  assert.ok(solved.selectedCandidateIds.includes('s1'));
  assert.equal(solved.totalHardViolations, 0);
  assert.equal(solved.solverMethod, 'branch_and_bound_exact');
});

test('TTDP trừ chi phí hoạt động đã chọn khỏi ngân sách trước khi thêm điểm mới', () => {
  const candidates: CandidatePlaceItem[] = [
    {
      id: 'cheap-sight',
      name: 'Điểm tham quan rẻ',
      category: 'sightseeing',
      categoryGroup: 'sightseeing',
      location: 'Đà Lạt',
      estimatedCost: 1_500_000,
      openHours: '07:00 - 17:00',
      suggestedDay: 1,
      description: '',
      reason: '',
      onRoute: true,
      coordinates: { lat: 11.94, lng: 108.44 },
    },
    {
      id: 'expensive-sight',
      name: 'Điểm tham quan đắt',
      category: 'sightseeing',
      categoryGroup: 'sightseeing',
      location: 'Đà Lạt',
      estimatedCost: 3_000_000,
      openHours: '07:00 - 17:00',
      suggestedDay: 1,
      description: '',
      reason: '',
      onRoute: true,
      coordinates: { lat: 11.95, lng: 108.45 },
    },
  ];

  const days: EditableAiDay[] = [
    {
      dayIndex: 1,
      dateLabel: 'T6 01',
      dayName: 'T6',
      dateNum: 1,
      fullDate: 'Thứ Sáu, 01/05',
      confirmedCount: 1,
      pendingCount: 0,
      activities: [
        {
          id: 'existing-hotel',
          timeStart: '14:00',
          timeEnd: '15:00',
          title: 'Khách sạn đã chọn',
          location: 'Đà Lạt',
          status: 'Đã xác nhận',
          type: 'hotel',
          details: '',
          cost: 6_000_000,
          selected: true,
        },
      ],
    },
  ];

  const solved = solveTtdpCandidateSelection({
    candidates,
    days,
    budgetTargetVnd: 8_000_000,
    planningMethod: 'balanced',
    rules: parseRules(null),
  });

  assert.ok(solved.estimatedTotalVnd <= 8_000_000);
  assert.ok(solved.selectedCandidateIds.includes('cheap-sight'));
  assert.ok(!solved.selectedCandidateIds.includes('expensive-sight'));
});

test('benchmarkDayRoutingAlgorithms trả về đầy đủ 5 thuật toán với metric hợp lệ', () => {
  const day: DaySchedule = {
    dayIndex: 1,
    dateLabel: 'T2 01',
    dayName: 'T2',
    dateNum: 1,
    fullDate: 'Ngày 1',
    confirmedCount: 4,
    pendingCount: 0,
    activities: [
      {
        id: 'b1',
        timeStart: '08:00',
        timeEnd: '09:00',
        title: 'Đà Nẵng',
        location: 'Đà Nẵng',
        status: 'Đã xác nhận',
        type: 'transport',
        details: '',
        coordinates: { lat: 16.0544, lng: 108.2022 },
      },
      {
        id: 'b2',
        timeStart: '09:10',
        timeEnd: '11:00',
        title: 'Hội An',
        location: 'Hội An',
        status: 'Đã xác nhận',
        type: 'sightseeing',
        details: '',
        coordinates: { lat: 15.8801, lng: 108.338 },
      },
      {
        id: 'b3',
        timeStart: '11:10',
        timeEnd: '13:00',
        title: 'Bà Nà Hills',
        location: 'Bà Nà Hills',
        status: 'Đã xác nhận',
        type: 'sightseeing',
        details: '',
        coordinates: { lat: 15.9977, lng: 107.9964 },
      },
      {
        id: 'b4',
        timeStart: '13:10',
        timeEnd: '15:00',
        title: 'Ngũ Hành Sơn',
        location: 'Ngũ Hành Sơn',
        status: 'Đã xác nhận',
        type: 'sightseeing',
        details: '',
        coordinates: { lat: 16.0025, lng: 108.2631 },
      },
    ],
  };

  const rows = benchmarkDayRoutingAlgorithms(day, { rules: parseRules(null) });
  assert.equal(rows.length, 5);
  assert.deepEqual(
    rows.map((r) => r.algorithm),
    ['original', 'nearest_neighbor', 'nn_2opt', 'ils', 'exact_dp'],
  );

  const origRow = rows.find((r) => r.algorithm === 'original')!;
  const exactRow = rows.find((r) => r.algorithm === 'exact_dp')!;
  assert.ok(exactRow.totalKm < origRow.totalKm);
  assert.equal(exactRow.isExactOptimal, true);
  assert.equal(exactRow.hardViolations, 0);
  assert.ok(exactRow.runtimeMs >= 0);
});

test('validateDayScheduleLayout phát hiện vi phạm giờ mở cửa & ngoài khung ngày', () => {
  const rules = parseRules({ startHour: '07:30', endHour: '21:30' });
  const report = validateDayScheduleLayout(
    [
      {
        id: 'late-stop',
        timeStart: '21:00',
        timeEnd: '22:30',
        title: 'Bảo tàng đóng cửa sớm',
        location: 'Bảo tàng',
        type: 'sightseeing',
        status: 'Đã xác nhận',
        openHours: '08:00 - 17:00',
      },
    ],
    [],
    rules,
  );
  assert.equal(report.valid, false);
  assert.ok(report.errors.some((e) => e.code === 'OUT_OF_DAY_WINDOW'));
  assert.ok(report.errors.some((e) => e.code === 'OUTSIDE_OPENING_HOURS'));
});

test('computeOsrmTableMatrix và buildTravelMatrixFromArrays chuẩn hóa ma trận OSRM Table', async () => {
  const pts = [
    { lat: 16.0544, lng: 108.2022 },
    { lat: 15.8801, lng: 108.338 },
  ];
  const mockFetch = (async () =>
    ({
      ok: true,
      json: async () => ({
        code: 'Ok',
        distances: [
          [0, 28400],
          [28500, 0],
        ],
        durations: [
          [0, 2400],
          [2460, 0],
        ],
      }),
    }) as unknown as Response) as typeof fetch;

  const res = await computeOsrmTableMatrix(pts, mockFetch);
  assert.equal(res.status, 200);
  if (res.status === 200) {
    assert.equal(res.source, 'osrm-table');
    assert.equal(res.distancesKm[0][1], 28.4);
    assert.equal(res.durationsMin[0][1], 40);

    const matrix = buildTravelMatrixFromArrays(pts, res.distancesKm, res.durationsMin, 'osrm-table');
    assert.equal(matrix.source, 'osrm-table');
    assert.equal(matrix.distancesKm[0][1], 28.4);
    assert.equal(matrix.durationsMin[1][0], 41);
  }
});

test('TSPTW Exact DP chọn thứ tự thỏa khung giờ mở cửa thay vì thứ tự ngắn nhất bị vi phạm', () => {
  const rules = parseRules({
    startHour: '08:00',
    endHour: '20:00',
    optimizationPriorities: { avoidHotNoonSun: false },
  });
  const waypoints = [
    {
      id: 'wp-afternoon',
      name: 'Điểm Gần',
      openHours: '12:00 - 17:00',
      lat: 16.01,
      lng: 108.0,
    },
    {
      id: 'wp-morning',
      name: 'Điểm Xa',
      openHours: '08:30 - 10:30',
      lat: 16.06,
      lng: 108.0,
    },
  ];
  const day: DaySchedule = {
    dayIndex: 1,
    dateLabel: 'T2 01',
    dayName: 'T2',
    dateNum: 1,
    fullDate: 'Ngày 1',
    confirmedCount: 3,
    pendingCount: 0,
    activities: [
      {
        id: 'start',
        timeStart: '08:00',
        timeEnd: '08:30',
        title: 'Điểm xuất phát',
        location: 'Trung tâm',
        status: 'Đã xác nhận',
        type: 'transport',
        details: '',
        coordinates: { lat: 16.0, lng: 108.0 },
      },
      {
        id: 'a-afternoon',
        timeStart: '08:40',
        timeEnd: '10:10',
        title: 'Khu vui chơi buổi chiều',
        location: 'Điểm Gần',
        status: 'Đã xác nhận',
        type: 'sightseeing',
        details: '',
        coordinates: { lat: 16.01, lng: 108.0 },
      },
      {
        id: 'b-morning',
        timeStart: '10:20',
        timeEnd: '11:20',
        title: 'Chợ phiên buổi sáng',
        location: 'Điểm Xa',
        status: 'Đã xác nhận',
        type: 'sightseeing',
        details: '',
        coordinates: { lat: 16.06, lng: 108.0 },
      },
    ],
  };

  const solved = solveDayScheduleOptimal(day, {
    waypoints,
    rules,
    algorithm: 'exact_dp',
    keepCompletedAnchored: false,
  });

  assert.deepEqual(
    solved.updatedDay.activities.map((a) => a.id),
    ['start', 'b-morning', 'a-afternoon'],
  );
  assert.equal(solved.validation.errorCount, 0);
});

test('shouldAnchorFirstActivity chỉ neo điểm đầu có chủ đích để tránh tuyến dài hơn +40%', () => {
  const sightseeingFirst: Activity = {
    id: 's-mid',
    timeStart: '08:00',
    timeEnd: '09:00',
    title: 'Bảo tàng Chăm',
    location: 'Bảo tàng Chăm',
    status: 'Đã xác nhận',
    type: 'sightseeing',
    details: '',
    coordinates: { lat: 16.05, lng: 108.0 },
  };
  const transportFirst: Activity = {
    ...sightseeingFirst,
    id: 't-start',
    type: 'transport',
    title: 'Đón đoàn tại sân bay',
  };
  const luggageFirst: Activity = {
    ...sightseeingFirst,
    id: 'h-luggage',
    type: 'hotel',
    title: 'Gửi hành lý khách sạn',
  };

  assert.equal(shouldAnchorFirstActivity(sightseeingFirst), false);
  assert.equal(shouldAnchorFirstActivity(transportFirst), true);
  assert.equal(shouldAnchorFirstActivity(luggageFirst), true);

  const day: DaySchedule = {
    dayIndex: 1,
    dateLabel: 'T3 02',
    dayName: 'T3',
    dateNum: 2,
    fullDate: 'Ngày 2',
    confirmedCount: 3,
    pendingCount: 0,
    activities: [
      sightseeingFirst,
      {
        id: 's-west',
        timeStart: '09:30',
        timeEnd: '10:30',
        title: 'Điểm Tây',
        location: 'Tây',
        status: 'Đã xác nhận',
        type: 'sightseeing',
        details: '',
        coordinates: { lat: 16.0, lng: 108.0 },
      },
      {
        id: 's-east',
        timeStart: '11:00',
        timeEnd: '12:00',
        title: 'Điểm Đông',
        location: 'Đông',
        status: 'Đã xác nhận',
        type: 'sightseeing',
        details: '',
        coordinates: { lat: 16.1, lng: 108.0 },
      },
    ],
  };

  const rules = parseRules({ optimizationPriorities: { avoidHotNoonSun: false } });
  const freeStartRes = solveDayScheduleOptimal(day, { rules, algorithm: 'exact_dp' });
  const forcedAnchorRes = solveDayScheduleOptimal(day, {
    rules,
    algorithm: 'exact_dp',
    anchorFirst: true,
  });

  assert.ok(freeStartRes.optimizedKm < forcedAnchorRes.optimizedKm);
});

test('solveTtdpCandidateSelection giới hạn số khách sạn theo số ngày và trả về modelAssumptions minh bạch', () => {
  const candidates: CandidatePlaceItem[] = [
    {
      id: 'h1',
      name: 'Khách sạn A',
      category: 'hotel',
      categoryGroup: 'hotel',
      location: 'Đà Lạt',
      estimatedCost: 2_000_000,
      openHours: '14:00 - 22:00',
      suggestedDay: 1,
      description: 'Khách sạn 1',
      reason: 'Trung tâm',
      onRoute: true,
      coordinates: { lat: 11.94, lng: 108.45 },
    },
    {
      id: 'h2',
      name: 'Khách sạn B',
      category: 'hotel',
      categoryGroup: 'hotel',
      location: 'Đà Lạt',
      estimatedCost: 2_200_000,
      openHours: '14:00 - 22:00',
      suggestedDay: 1,
      description: 'Khách sạn 2',
      reason: 'View đẹp',
      onRoute: true,
      coordinates: { lat: 11.945, lng: 108.455 },
    },
    {
      id: 's1',
      name: 'Hồ Xuân Hương',
      category: 'sightseeing',
      categoryGroup: 'sightseeing',
      location: 'Đà Lạt',
      estimatedCost: 100_000,
      openHours: '06:00 - 21:00',
      suggestedDay: 1,
      description: 'Tham quan hồ',
      reason: 'Biểu tượng thành phố',
      onRoute: true,
      coordinates: { lat: 11.942, lng: 108.448 },
    },
  ];

  const days: EditableAiDay[] = [
    {
      dayIndex: 1,
      dateLabel: 'T6 01',
      dayName: 'T6',
      dateNum: 1,
      fullDate: 'Thứ Sáu, 01/05',
      confirmedCount: 0,
      pendingCount: 0,
      activities: [],
    },
  ];

  const solved = solveTtdpCandidateSelection({
    candidates,
    days,
    budgetTargetVnd: 50_000_000,
    planningMethod: 'balanced',
    rules: parseRules(null),
  });

  const pickedHotels = solved.selectedCandidateIds.filter((id) => id === 'h1' || id === 'h2');
  assert.equal(pickedHotels.length, 1);
  assert.ok(solved.selectedCandidateIds.includes('s1'));
  assert.match(solved.modelAssumptions, /Mô hình chọn điểm đơn giản hóa/i);
});

test('solveTtdpCandidateSelection không chọn trùng 2 khách sạn cùng điểm đến ngay cả trên chuyến đi nhiều ngày', () => {
  const candidates: CandidatePlaceItem[] = [
    {
      id: 'h-chau-doc-1',
      name: 'Nhà nghỉ Bình Minh',
      category: 'hotel',
      categoryGroup: 'hotel',
      location: 'Châu Đốc, An Giang',
      estimatedCost: 1_500_000,
      openHours: '14:00 - 22:00',
      suggestedDay: 1,
      description: 'Nhà nghỉ tiết kiệm',
      reason: 'Giá tốt',
      onRoute: false,
      coordinates: { lat: 10.7067, lng: 105.1167 },
    },
    {
      id: 'h-chau-doc-2',
      name: 'Victoria Nui Sam Lodge',
      category: 'hotel',
      categoryGroup: 'hotel',
      location: 'Núi Sam, Châu Đốc, An Giang',
      estimatedCost: 5_500_000,
      openHours: '14:00 - 22:00',
      suggestedDay: 1,
      description: 'Khu nghỉ dưỡng cao cấp',
      reason: 'View đẹp',
      onRoute: false,
      coordinates: { lat: 10.678, lng: 105.085 },
    },
    {
      id: 's-mieu',
      name: 'Miếu Bà Chúa Xứ',
      category: 'sightseeing',
      categoryGroup: 'sightseeing',
      location: 'Núi Sam, Châu Đốc, An Giang',
      estimatedCost: 0,
      openHours: '06:00 - 21:00',
      suggestedDay: 2,
      description: 'Điểm tâm linh nổi tiếng',
      reason: 'Trung tâm Châu Đốc',
      onRoute: false,
      coordinates: { lat: 10.6805, lng: 105.0875 },
    },
  ];

  const days: EditableAiDay[] = [1, 2, 3].map((dayIndex) => ({
    dayIndex,
    dateLabel: `T7 0${dayIndex}`,
    dayName: 'T7',
    dateNum: dayIndex,
    fullDate: `T7, 0${dayIndex}/12/2026`,
    confirmedCount: 0,
    pendingCount: 0,
    activities: [],
  }));

  const solved = solveTtdpCandidateSelection({
    candidates,
    days,
    budgetTargetVnd: 35_000_000,
    planningMethod: 'balanced',
    rules: parseRules(null),
  });

  const pickedHotels = solved.selectedCandidateIds.filter(
    (id) => id === 'h-chau-doc-1' || id === 'h-chau-doc-2',
  );
  assert.equal(pickedHotels.length, 1);
  assert.equal(solved.totalHardViolations, 0);
});

test('solveDayScheduleOptimal không bao giờ tạo giờ kẹp vô hiệu 23:59–23:59 dù khoảng cách liên tỉnh quá lớn', () => {
  const day: DaySchedule = {
    dayIndex: 1,
    dateLabel: 'T7 28',
    dayName: 'T7',
    dateNum: 28,
    fullDate: 'T7, 28/11/2026',
    confirmedCount: 2,
    pendingCount: 0,
    activities: [
      {
        id: 'nb',
        timeStart: '09:00',
        timeEnd: '10:00',
        title: 'Nhà hàng Ninh Bình',
        location: 'Ninh Bình',
        status: 'Đã xác nhận',
        type: 'meal',
        details: '',
        coordinates: { lat: 20.2506, lng: 105.9745 },
      },
      {
        id: 'ag',
        timeStart: '14:00',
        timeEnd: '15:00',
        title: 'Nhà nghỉ Bình Minh',
        location: 'Châu Đốc, An Giang',
        status: 'Đã xác nhận',
        type: 'hotel',
        details: 'Nhận phòng',
        coordinates: { lat: 10.7067, lng: 105.1167 },
      },
    ],
  };

  const res = solveDayScheduleOptimal(day, {
    algorithm: 'exact_dp',
    rules: parseRules(null),
  });
  for (const act of res.updatedDay.activities) {
    assert.notEqual(`${act.timeStart}-${act.timeEnd}`, '23:59-23:59');
    assert.ok(act.timeStart < act.timeEnd, `Expected timeStart < timeEnd, got ${act.timeStart}-${act.timeEnd}`);
  }
});


