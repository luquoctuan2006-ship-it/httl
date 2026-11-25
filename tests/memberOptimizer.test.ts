import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExpenseInvoice, TripData, TripMember } from '../src/types/travel';
import { buildTravelMatrixFromArrays } from '../src/utils/route/travelMatrix';
import { normalizeTripData } from '../src/utils/trip/normalizeTripData';
import {
  optimizeMemberVehicleAndRoomAssignment,
  solveMinimumTransactionSettlement,
  solveOptimalMeetingPoint,
} from '../src/utils/trip/memberOptimizer';

const SAMPLE_MEMBERS: TripMember[] = [
  { id: 'm1', name: 'An', avatar: 'A', role: 'Trưởng đoàn', phone: '', status: 'online', uid: 'u1', memberType: 'account' },
  { id: 'm2', name: 'Bình', avatar: 'B', role: 'Khách du lịch', phone: '', status: 'online', uid: 'u2', memberType: 'account' },
  { id: 'm3', name: 'Chi (Người thân Bình)', avatar: 'C', role: 'Khách du lịch', phone: '', status: 'offline', memberType: 'guest', invitedByUid: 'u2', invitedByName: 'Bình', specialPreference: 'Say xe' },
  { id: 'm4', name: 'Dũng', avatar: 'D', role: 'Khách du lịch', phone: '', status: 'online', uid: 'u4', memberType: 'account' },
  { id: 'm5', name: 'Hà', avatar: 'H', role: 'Khách du lịch', phone: '', status: 'online', uid: 'u5', memberType: 'account' },
  { id: 'm6', name: 'Khánh', avatar: 'K', role: 'Khách VIP', phone: '', status: 'online', uid: 'u6', memberType: 'account' },
];

test('solveMinimumTransactionSettlement finds strictly fewer transactions on disjoint zero-sum groups vs greedy', () => {
  // Craft 5 members forming 2 disjoint zero-sum subgroups:
  // Group 1: A (+1000), B (-1000)
  // Group 2: C (+700), D (+400), E (-1100)
  // Greedy picks largest creditor (+1000) and largest debtor (-1100) across groups -> 4 transfers!
  // Exact DP partitions into {A,B} and {C,D,E} -> 1 + 2 = 3 transfers!
  const members: TripMember[] = SAMPLE_MEMBERS.slice(0, 5);
  const invoices: ExpenseInvoice[] = [
    // Inv 1: A paid 2000 split A,B -> A +1000, B -1000
    { id: 'i1', title: 'Ăn trưa', category: 'meal', amount: 2000, date: '2026-11-10', paidByMemberId: 'm1', splitBetweenMemberIds: ['m1', 'm2'] },
    // Inv 2: C paid 1400 split C,E -> C +700, E -700
    { id: 'i2', title: 'Vé tham quan', category: 'sightseeing', amount: 1400, date: '2026-11-10', paidByMemberId: 'm3', splitBetweenMemberIds: ['m3', 'm5'] },
    // Inv 3: D paid 800 split D,E -> D +400, E -400
    { id: 'i3', title: 'Nước uống', category: 'contingency', amount: 800, date: '2026-11-10', paidByMemberId: 'm4', splitBetweenMemberIds: ['m4', 'm5'] },
  ];

  const res = solveMinimumTransactionSettlement(members, invoices);
  const netSum = res.memberBalances.reduce((s, b) => s + b.netBalance, 0);
  assert.equal(netSum, 0);
  assert.equal(res.greedyTxCount, 4);
  assert.equal(res.optimalTxCount, 3);
  assert.equal(res.savedTxVsGreedy, 1);
  assert.equal(res.solverMethod, 'exact_zero_sum_dp');
});

test('normalizeTripData preserves paidByMemberId and splitBetweenMemberIds on invoices', () => {
  const normalized = normalizeTripData({
    id: 'trip-norm-split',
    code: 'NS-1',
    title: 'Test split',
    status: 'Đang vận hành',
    dates: '10/11/2026 - 12/11/2026',
    originFull: 'Đà Nẵng',
    destinationFull: 'Huế',
    days: [{ dayIndex: 1, dateLabel: '10/11', dayName: 'T3', dateNum: 10, fullDate: '10/11/2026', confirmedCount: 0, pendingCount: 0, activities: [] }],
    invoices: [
      {
        id: 'inv-split',
        title: 'Chi chung',
        category: 'meal',
        amount: 600_000,
        date: '2026-11-10',
        paidByMemberId: 'm2',
        splitBetweenMemberIds: ['m1', 'm2', 'm3'],
      },
    ],
  });

  assert.equal(normalized.invoices?.[0]?.paidByMemberId, 'm2');
  assert.deepEqual(normalized.invoices?.[0]?.splitBetweenMemberIds, ['m1', 'm2', 'm3']);
});

test('optimizeMemberVehicleAndRoomAssignment groups companions together and seats priority passengers up front', () => {
  const res = optimizeMemberVehicleAndRoomAssignment(SAMPLE_MEMBERS, {
    vehicleLabel: 'Xe 29 chỗ',
    bedsPerRoom: 2,
  });

  assert.equal(res.seatsPerVehicle, 29);
  assert.equal(res.vehicles.length, 1);
  assert.equal(res.companionGroupsCount, 1);
  assert.equal(res.splitCompanionGroupsCount, 0);

  // Bình (m2) and Chi (m3, invitedByUid=u2) should stay in the same room
  const binhRoom = res.rooms.find((r) => r.occupants.some((o) => o.memberId === 'm2'));
  assert.ok(binhRoom);
  assert.ok(binhRoom.occupants.some((o) => o.memberId === 'm3'));

  // Chi (Say xe) should be prioritized into front row seats
  assert.ok(res.vehicles[0].frontRowMembers.some((m) => m.memberId === 'm3'));
});

test('solveOptimalMeetingPoint computes 1-median and k-median and honors OSRM TravelMatrix', () => {
  const trip: Pick<TripData, 'waypoints' | 'days' | 'members'> = {
    members: SAMPLE_MEMBERS,
    waypoints: [
      { id: 'w1', code: 'W1', name: 'Sân bay Đà Nẵng', status: 'completed', lat: 16.0439, lng: 108.1994, xPercent: 0, yPercent: 0 },
      { id: 'w2', code: 'W2', name: 'Cầu Rồng', status: 'current', lat: 16.0611, lng: 108.2275, xPercent: 0, yPercent: 0 },
      { id: 'w3', code: 'W3', name: 'Hội An', status: 'pending', lat: 15.8801, lng: 108.338, xPercent: 0, yPercent: 0 },
    ],
    days: [],
  };

  const matrix = buildTravelMatrixFromArrays(
    [
      { lat: 16.0439, lng: 108.1994 },
      { lat: 16.0611, lng: 108.2275 },
      { lat: 15.8801, lng: 108.338 },
    ],
    [
      [0, 3.5, 29.0],
      [3.5, 0, 27.5],
      [29.0, 27.5, 0],
    ],
    [
      [0, 8, 42],
      [8, 0, 38],
      [42, 38, 0],
    ],
    'osrm-table',
  );

  const res = solveOptimalMeetingPoint(trip, 2, matrix);
  assert.equal(res.distanceSource, 'osrm-table');
  assert.equal(res.candidateCount, 3);
  assert.ok(res.oneMedian);
  assert.ok(res.kMedian);
  assert.equal(res.oneMedian.hubs[0].hub.name, 'Cầu Rồng');
  assert.ok(res.kMedian.totalWeightedKm < res.oneMedian.totalWeightedKm);
});
