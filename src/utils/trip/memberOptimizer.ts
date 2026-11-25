import type { ExpenseInvoice, TripData, TripMember, Waypoint } from '../../types/travel';
import { estimateRoadDistanceKm, estimateSegmentTravelMinutes } from '../route/routeProgress';
import { createMatrixLookup, type TravelMatrix } from '../route/travelMatrix';
import { isLegacyHashedCoordinate, lookupCoordinates } from '../route/vietnamGeo';
import { isStaffRole } from './tripJoinHelpers';

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

// ───────────────────── 1. Minimum-Transaction Debt Settlement ─────────────────────

export interface MemberNetBalance {
  memberId: string;
  memberName: string;
  role: string;
  paidTotal: number;
  owedTotal: number;
  netBalance: number;
}

export interface SettlementTransfer {
  fromMemberId: string;
  fromMemberName: string;
  toMemberId: string;
  toMemberName: string;
  amount: number;
}

export interface ExpenseSettlementResult {
  totalExpensesVnd: number;
  invoiceCount: number;
  memberBalances: MemberNetBalance[];
  optimalTransfers: SettlementTransfer[];
  greedyTransfers: SettlementTransfer[];
  naivePairwiseTxCount: number;
  greedyTxCount: number;
  optimalTxCount: number;
  savedTxVsNaive: number;
  savedTxVsGreedy: number;
  solverMethod: 'exact_zero_sum_dp' | 'greedy_netting';
  runtimeMs: number;
}

function greedySettleFromNets(
  nets: Array<{ id: string; name: string; net: number }>,
): SettlementTransfer[] {
  const creditors = nets
    .filter((n) => n.net > 0)
    .map((n) => ({ ...n }))
    .sort((a, b) => b.net - a.net || a.id.localeCompare(b.id));
  const debtors = nets
    .filter((n) => n.net < 0)
    .map((n) => ({ id: n.id, name: n.name, debt: -n.net }))
    .sort((a, b) => b.debt - a.debt || a.id.localeCompare(b.id));

  const transfers: SettlementTransfer[] = [];
  let ci = 0;
  let di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const cred = creditors[ci];
    const debt = debtors[di];
    const amt = Math.min(cred.net, debt.debt);
    if (amt > 0) {
      transfers.push({
        fromMemberId: debt.id,
        fromMemberName: debt.name,
        toMemberId: cred.id,
        toMemberName: cred.name,
        amount: amt,
      });
    }
    cred.net -= amt;
    debt.debt -= amt;
    if (cred.net === 0) ci += 1;
    if (debt.debt === 0) di += 1;
  }
  return transfers;
}

function exactMinimumCashFlowDP(
  nonZeroNodes: Array<{ id: string; name: string; net: number }>,
): SettlementTransfer[] | null {
  const m = nonZeroNodes.length;
  if (m === 0) return [];
  if (m > 12) return null;

  const fullMask = (1 << m) - 1;
  const subsetSum = new Int32Array(1 << m);
  for (let mask = 1; mask <= fullMask; mask += 1) {
    const lsb = mask & -mask;
    const bit = Math.clz32(lsb) ^ 31;
    subsetSum[mask] = subsetSum[mask ^ lsb] + nonZeroNodes[bit].net;
  }

  const zeroMasks: number[] = [];
  for (let mask = 1; mask <= fullMask; mask += 1) {
    if (subsetSum[mask] === 0) {
      zeroMasks.push(mask);
    }
  }

  // dp[mask] = max number of disjoint zero-sum subsets that partition mask
  const dp = new Int16Array(1 << m).fill(-1);
  const choice = new Int32Array(1 << m).fill(0);
  dp[0] = 0;

  for (let mask = 1; mask <= fullMask; mask += 1) {
    if (subsetSum[mask] !== 0) continue;
    // Try every zero-sum submask containing lowest set bit of mask to avoid duplicate ordering
    const anchor = mask & -mask;
    let bestCount = 1;
    let bestSub = mask;
    for (const sub of zeroMasks) {
      if ((sub & anchor) === 0) continue;
      if ((sub & mask) !== sub) continue;
      const rest = mask ^ sub;
      if (dp[rest] >= 0 && dp[rest] + 1 > bestCount) {
        bestCount = dp[rest] + 1;
        bestSub = sub;
      }
    }
    dp[mask] = bestCount;
    choice[mask] = bestSub;
  }

  const transfers: SettlementTransfer[] = [];
  let remaining = fullMask;
  while (remaining > 0) {
    const sub = choice[remaining] || remaining;
    const groupNodes: Array<{ id: string; name: string; net: number }> = [];
    for (let i = 0; i < m; i += 1) {
      if ((sub & (1 << i)) !== 0) {
        groupNodes.push(nonZeroNodes[i]);
      }
    }
    transfers.push(...greedySettleFromNets(groupNodes));
    remaining ^= sub;
  }
  return transfers;
}

/**
 * Bài toán chia chi phí tối ưu (Minimum-Cash-Flow / Exact Subset-Zero Settlement):
 * Từ danh sách hóa đơn nhiều người ứng tiền, tìm phương án thanh toán bù trừ ít giao dịch nhất,
 * đối chiếu với số giao dịch thô từng hóa đơn và thuật toán tham lam (Greedy Max-Creditor/Debtor).
 */
export function solveMinimumTransactionSettlement(
  members: readonly TripMember[],
  invoices: readonly ExpenseInvoice[],
): ExpenseSettlementResult {
  const t0 = nowMs();
  const safeMembers = members.length > 0 ? [...members] : [];
  const validInvoices = (invoices || []).filter((inv) => (inv.amount || 0) > 0);

  if (safeMembers.length === 0) {
    return {
      totalExpensesVnd: validInvoices.reduce((s, i) => s + Math.round(i.amount || 0), 0),
      invoiceCount: validInvoices.length,
      memberBalances: [],
      optimalTransfers: [],
      greedyTransfers: [],
      naivePairwiseTxCount: 0,
      greedyTxCount: 0,
      optimalTxCount: 0,
      savedTxVsNaive: 0,
      savedTxVsGreedy: 0,
      solverMethod: 'exact_zero_sum_dp',
      runtimeMs: Number((nowMs() - t0).toFixed(2)),
    };
  }

  const memberMap = new Map(safeMembers.map((m) => [m.id, m]));
  const defaultPayer =
    safeMembers.find((m) => m.role === 'Trưởng đoàn') ?? safeMembers[0];

  const paidBy = new Map<string, number>();
  const owedBy = new Map<string, number>();
  for (const m of safeMembers) {
    paidBy.set(m.id, 0);
    owedBy.set(m.id, 0);
  }

  let totalExpensesVnd = 0;
  let naivePairwiseTxCount = 0;

  for (const inv of validInvoices) {
    const amount = Math.round(inv.amount || 0);
    if (amount <= 0) continue;
    totalExpensesVnd += amount;

    const payerId =
      inv.paidByMemberId && memberMap.has(inv.paidByMemberId)
        ? inv.paidByMemberId
        : defaultPayer.id;
    paidBy.set(payerId, (paidBy.get(payerId) || 0) + amount);

    const rawSplit = (inv.splitBetweenMemberIds || []).filter((id) => memberMap.has(id));
    const participants = rawSplit.length > 0 ? Array.from(new Set(rawSplit)) : safeMembers.map((m) => m.id);

    const baseShare = Math.floor(amount / participants.length);
    let rem = amount - baseShare * participants.length;
    for (const pid of participants) {
      const share = baseShare + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
      owedBy.set(pid, (owedBy.get(pid) || 0) + share);
      if (pid !== payerId && share > 0) {
        naivePairwiseTxCount += 1;
      }
    }
  }

  const memberBalances: MemberNetBalance[] = safeMembers.map((m) => {
    const paidTotal = paidBy.get(m.id) || 0;
    const owedTotal = owedBy.get(m.id) || 0;
    return {
      memberId: m.id,
      memberName: m.name,
      role: m.role,
      paidTotal,
      owedTotal,
      netBalance: paidTotal - owedTotal,
    };
  });

  const nonZeroNodes = memberBalances
    .filter((b) => b.netBalance !== 0)
    .map((b) => ({ id: b.memberId, name: b.memberName, net: b.netBalance }));

  const greedyTransfers = greedySettleFromNets(nonZeroNodes);

  // Pair exact opposite balances first to reduce dimension before DP when m > 12
  let optimalTransfers: SettlementTransfer[];
  let solverMethod: ExpenseSettlementResult['solverMethod'] = 'exact_zero_sum_dp';

  const exactFromDp = exactMinimumCashFlowDP(nonZeroNodes);
  if (exactFromDp !== null) {
    optimalTransfers = exactFromDp;
  } else {
    solverMethod = 'greedy_netting';
    const remaining = [...nonZeroNodes];
    const paired: SettlementTransfer[] = [];
    const used = new Set<number>();
    for (let i = 0; i < remaining.length; i += 1) {
      if (used.has(i)) continue;
      for (let j = i + 1; j < remaining.length; j += 1) {
        if (used.has(j)) continue;
        if (remaining[i].net + remaining[j].net === 0) {
          used.add(i);
          used.add(j);
          const debtor = remaining[i].net < 0 ? remaining[i] : remaining[j];
          const creditor = remaining[i].net > 0 ? remaining[i] : remaining[j];
          paired.push({
            fromMemberId: debtor.id,
            fromMemberName: debtor.name,
            toMemberId: creditor.id,
            toMemberName: creditor.name,
            amount: creditor.net,
          });
          break;
        }
      }
    }
    const leftover = remaining.filter((_, idx) => !used.has(idx));
    optimalTransfers = [...paired, ...greedySettleFromNets(leftover)];
  }

  return {
    totalExpensesVnd,
    invoiceCount: validInvoices.length,
    memberBalances,
    optimalTransfers,
    greedyTransfers,
    naivePairwiseTxCount,
    greedyTxCount: greedyTransfers.length,
    optimalTxCount: optimalTransfers.length,
    savedTxVsNaive: Math.max(0, naivePairwiseTxCount - optimalTransfers.length),
    savedTxVsGreedy: Math.max(0, greedyTransfers.length - optimalTransfers.length),
    solverMethod,
    runtimeMs: Number((nowMs() - t0).toFixed(2)),
  };
}

// ───────────────────── 2. Vehicle & Room Assignment (Bin Packing) ─────────────────────

export interface AssignedMemberSlot {
  memberId: string;
  memberName: string;
  role: string;
  clusterLabel: string;
  prioritySeat: boolean;
  priorityReason?: string;
}

export interface VehicleAssignmentBin {
  vehicleIndex: number;
  label: string;
  capacity: number;
  usedSeats: number;
  frontRowMembers: AssignedMemberSlot[];
  standardMembers: AssignedMemberSlot[];
}

export interface RoomAssignmentBin {
  roomIndex: number;
  label: string;
  capacity: number;
  usedBeds: number;
  occupants: AssignedMemberSlot[];
}

export interface MemberAssignmentResult {
  seatsPerVehicle: number;
  bedsPerRoom: number;
  totalMembers: number;
  companionGroupsCount: number;
  splitCompanionGroupsCount: number;
  priorityPassengersCount: number;
  frontRowSatisfiedCount: number;
  vehicles: VehicleAssignmentBin[];
  rooms: RoomAssignmentBin[];
  occupancyRatePercent: number;
  runtimeMs: number;
}

export function parseVehicleSeatCapacity(vehicleLabel?: string, fallbackMemberCount = 16): number {
  const raw = (vehicleLabel || '').trim();
  const match = raw.match(/(\d{1,2})\s*chỗ/i) || raw.match(/\b(4|7|9|12|16|24|29|35|45)\b/);
  if (match) {
    const n = Number(match[1]);
    if (Number.isFinite(n) && n >= 2 && n <= 60) return n;
  }
  return Math.max(7, Math.min(45, fallbackMemberCount));
}

function getPriorityNeed(member: TripMember): { priority: boolean; reason?: string } {
  const pref = (member.specialPreference || '').trim();
  if (/say xe|chóng mặt|cao tuổi|người già|trẻ em|bầu|xe lăn|khó đi/i.test(pref)) {
    return { priority: true, reason: pref };
  }
  if (member.role === 'Tài xế' || member.role === 'Hướng dẫn viên' || member.role === 'Trưởng đoàn') {
    return { priority: true, reason: member.role };
  }
  if (member.role === 'Khách VIP') {
    return { priority: true, reason: 'Khách VIP' };
  }
  return { priority: false };
}

interface CompanionCluster {
  clusterId: string;
  label: string;
  slots: AssignedMemberSlot[];
}

function buildCompanionClusters(members: readonly TripMember[]): CompanionCluster[] {
  const byHostUid = new Map<string, TripMember[]>();
  const singletons: TripMember[] = [];

  for (const m of members) {
    if (m.memberType === 'guest' && m.invitedByUid) {
      const list = byHostUid.get(m.invitedByUid) || [];
      list.push(m);
      byHostUid.set(m.invitedByUid, list);
    } else if (m.uid && m.memberType !== 'guest') {
      const list = byHostUid.get(m.uid) || [];
      list.unshift(m);
      byHostUid.set(m.uid, list);
    } else {
      singletons.push(m);
    }
  }

  const clusters: CompanionCluster[] = [];
  for (const [hostUid, groupMembers] of byHostUid.entries()) {
    const host = groupMembers.find((m) => m.uid === hostUid) || groupMembers[0];
    const clusterLabel = groupMembers.length > 1 ? `Nhóm ${host.name}` : host.name;
    clusters.push({
      clusterId: `host-${hostUid}`,
      label: clusterLabel,
      slots: groupMembers.map((m) => {
        const need = getPriorityNeed(m);
        return {
          memberId: m.id,
          memberName: m.name,
          role: m.role,
          clusterLabel,
          prioritySeat: need.priority,
          priorityReason: need.reason,
        };
      }),
    });
  }

  for (const m of singletons) {
    const need = getPriorityNeed(m);
    clusters.push({
      clusterId: `single-${m.id}`,
      label: m.name,
      slots: [
        {
          memberId: m.id,
          memberName: m.name,
          role: m.role,
          clusterLabel: m.name,
          prioritySeat: need.priority,
          priorityReason: need.reason,
        },
      ],
    });
  }

  // Sort clusters descending by size, prioritizing groups with priority seats
  clusters.sort(
    (a, b) =>
      b.slots.length - a.slots.length ||
      b.slots.filter((s) => s.prioritySeat).length - a.slots.filter((s) => s.prioritySeat).length,
  );
  return clusters;
}

/**
 * Phân bổ thành viên vào xe và phòng khách sạn theo sức chứa thực tế, nhóm người thân (`invitedByUid`)
 * và ưu tiên ghế đầu cho khách say xe / cao tuổi / trẻ em / điều hành (Best-Fit Decreasing Bin Packing).
 */
export function optimizeMemberVehicleAndRoomAssignment(
  members: readonly TripMember[],
  options: {
    vehicleLabel?: string;
    seatsPerVehicle?: number;
    bedsPerRoom?: number;
  } = {},
): MemberAssignmentResult {
  const t0 = nowMs();
  const safeMembers = members.filter((m) => m.attendanceStatus !== 'Vắng mặt');
  const activeMembers = safeMembers.length > 0 ? safeMembers : [...members];
  const seatsPerVehicle = Math.max(
    2,
    Math.round(options.seatsPerVehicle || parseVehicleSeatCapacity(options.vehicleLabel, activeMembers.length)),
  );
  const bedsPerRoom = Math.max(1, Math.min(8, Math.round(options.bedsPerRoom || 2)));

  const clusters = buildCompanionClusters(activeMembers);
  const companionGroupsCount = clusters.filter((c) => c.slots.length > 1).length;

  // 1. Vehicle Best-Fit Decreasing Packing
  const vehicles: VehicleAssignmentBin[] = [];
  const frontRowCapacity = Math.max(2, Math.min(4, Math.ceil(seatsPerVehicle * 0.2)));

  const allocateToVehicles = (slots: AssignedMemberSlot[]) => {
    // Best-fit vehicle with enough remaining seats
    let bestBin: VehicleAssignmentBin | null = null;
    let bestSlack = Infinity;
    for (const v of vehicles) {
      const free = v.capacity - v.usedSeats;
      if (free >= slots.length && free - slots.length < bestSlack) {
        bestSlack = free - slots.length;
        bestBin = v;
      }
    }
    if (!bestBin) {
      bestBin = {
        vehicleIndex: vehicles.length + 1,
        label: `Xe ${vehicles.length + 1} (${seatsPerVehicle} chỗ)`,
        capacity: seatsPerVehicle,
        usedSeats: 0,
        frontRowMembers: [],
        standardMembers: [],
      };
      vehicles.push(bestBin);
    }

    for (const slot of slots) {
      if (slot.prioritySeat && bestBin.frontRowMembers.length < frontRowCapacity) {
        bestBin.frontRowMembers.push(slot);
      } else {
        bestBin.standardMembers.push(slot);
      }
      bestBin.usedSeats += 1;
    }
  };

  for (const cluster of clusters) {
    if (cluster.slots.length <= seatsPerVehicle) {
      allocateToVehicles(cluster.slots);
    } else {
      for (let i = 0; i < cluster.slots.length; i += seatsPerVehicle) {
        allocateToVehicles(cluster.slots.slice(i, i + seatsPerVehicle));
      }
    }
  }

  // 2. Hotel Room Best-Fit Decreasing Packing (exclude driver if not staying, or include all non-driver)
  const lodgingClusters = buildCompanionClusters(
    activeMembers.filter((m) => !isStaffRole(m.role) || m.role === 'Trưởng đoàn' || m.role === 'Hướng dẫn viên'),
  );
  const rooms: RoomAssignmentBin[] = [];
  let splitCompanionGroupsCount = 0;

  const placeInRooms = (slots: AssignedMemberSlot[]) => {
    let bestRoom: RoomAssignmentBin | null = null;
    let bestSlack = Infinity;
    for (const r of rooms) {
      const free = r.capacity - r.usedBeds;
      if (free >= slots.length && free - slots.length < bestSlack) {
        bestSlack = free - slots.length;
        bestRoom = r;
      }
    }
    if (!bestRoom) {
      bestRoom = {
        roomIndex: rooms.length + 1,
        label: `Phòng ${rooms.length + 1}`,
        capacity: bedsPerRoom,
        usedBeds: 0,
        occupants: [],
      };
      rooms.push(bestRoom);
    }
    bestRoom.occupants.push(...slots);
    bestRoom.usedBeds += slots.length;
  };

  for (const cluster of lodgingClusters) {
    if (cluster.slots.length <= bedsPerRoom) {
      placeInRooms(cluster.slots);
    } else {
      splitCompanionGroupsCount += 1;
      for (let i = 0; i < cluster.slots.length; i += bedsPerRoom) {
        placeInRooms(cluster.slots.slice(i, i + bedsPerRoom));
      }
    }
  }

  const allAssignedSlots = vehicles.flatMap((v) => [...v.frontRowMembers, ...v.standardMembers]);
  const priorityPassengersCount = allAssignedSlots.filter((s) => s.prioritySeat).length;
  const frontRowSatisfiedCount = vehicles.reduce(
    (s, v) => s + v.frontRowMembers.filter((m) => m.prioritySeat).length,
    0,
  );
  const totalRoomCap = rooms.reduce((s, r) => s + r.capacity, 0);
  const totalRoomUsed = rooms.reduce((s, r) => s + r.usedBeds, 0);
  const occupancyRatePercent = totalRoomCap > 0 ? Math.round((totalRoomUsed / totalRoomCap) * 100) : 0;

  return {
    seatsPerVehicle,
    bedsPerRoom,
    totalMembers: activeMembers.length,
    companionGroupsCount,
    splitCompanionGroupsCount,
    priorityPassengersCount,
    frontRowSatisfiedCount,
    vehicles,
    rooms,
    occupancyRatePercent,
    runtimeMs: Number((nowMs() - t0).toFixed(2)),
  };
}

// ───────────────────── 3. Optimal Meeting Point (1-Median & k-Median) ─────────────────────

export interface MeetingCandidateNode {
  id: string;
  name: string;
  lat: number;
  lng: number;
  weight: number;
}

export interface MeetingHubAssignment {
  hub: MeetingCandidateNode;
  coveredStopsCount: number;
  totalWeightedKm: number;
  avgTravelKm: number;
  avgTravelMinutes: number;
}

export interface MeetingPointSolution {
  k: number;
  hubs: MeetingHubAssignment[];
  totalWeightedKm: number;
  avgTravelKm: number;
  avgTravelMinutes: number;
  maxRadiusKm: number;
}

export interface MeetingPointOptimizationResult {
  candidateCount: number;
  totalDemandWeight: number;
  distanceSource: 'osrm-table' | 'road-estimate';
  oneMedian: MeetingPointSolution | null;
  kMedian: MeetingPointSolution | null;
  distanceReductionPercent: number;
  rankedSingleCandidates: Array<{
    node: MeetingCandidateNode;
    totalWeightedKm: number;
    avgTravelKm: number;
    avgTravelMinutes: number;
    maxRadiusKm: number;
  }>;
  runtimeMs: number;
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

export function extractMeetingCandidateNodes(
  trip: Pick<TripData, 'waypoints' | 'days' | 'members'>,
): MeetingCandidateNode[] {
  const nodes: MeetingCandidateNode[] = [];
  const seenCoords = new Set<string>();
  const presentMembers = Math.max(
    1,
    (trip.members || []).filter((m) => m.attendanceStatus !== 'Vắng mặt').length ||
      (trip.members || []).length ||
      1,
  );

  const pushNode = (id: string, name: string, lat: number, lng: number, weight: number) => {
    const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (seenCoords.has(key)) {
      const existing = nodes.find((n) => `${n.lat.toFixed(4)},${n.lng.toFixed(4)}` === key);
      if (existing) existing.weight += weight;
      return;
    }
    seenCoords.add(key);
    nodes.push({ id, name, lat, lng, weight });
  };

  for (const wp of trip.waypoints || []) {
    if (
      !wp.isHidden &&
      isUsableCoord(wp.lat, wp.lng) &&
      !isLegacyHashedCoordinate(wp.name || '', wp.lat, wp.lng)
    ) {
      pushNode(wp.id, wp.name, wp.lat, wp.lng, Math.max(1, Math.round(presentMembers / 2)));
    }
  }

  for (const day of trip.days || []) {
    for (const act of day.activities || []) {
      let lat = act.coordinates?.lat;
      let lng = act.coordinates?.lng;
      const hasRawCoords = typeof lat === 'number' && typeof lng === 'number' && isUsableCoord(lat, lng);
      if (
        !hasRawCoords ||
        isLegacyHashedCoordinate(act.location || act.title, lat as number, lng as number)
      ) {
        const matchedWp = (trip.waypoints || []).find(
          (w: Partial<Waypoint>) =>
            w.name &&
            `${act.title} ${act.location}`.toLowerCase().includes(w.name.toLowerCase()) &&
            isUsableCoord(w.lat, w.lng),
        );
        if (matchedWp && typeof matchedWp.lat === 'number' && typeof matchedWp.lng === 'number') {
          lat = matchedWp.lat;
          lng = matchedWp.lng;
        } else {
          const geo = lookupCoordinates(act.location || act.title);
          if (geo) {
            lat = geo.lat;
            lng = geo.lng;
          }
        }
      }
      if (typeof lat === 'number' && typeof lng === 'number' && isUsableCoord(lat, lng)) {
        pushNode(act.id, act.location || act.title, lat, lng, act.highlight ? 3 : 1);
      }
    }
  }

  return nodes;
}

/**
 * Tìm điểm hẹn / điểm tập trung tối ưu (1-Median Weber & k-Median) trên tập điểm dừng thực tế
 * của chuyến đi để tối thiểu tổng quãng đường di chuyển của các nhóm thành viên.
 */
export function solveOptimalMeetingPoint(
  trip: Pick<TripData, 'waypoints' | 'days' | 'members'>,
  k = 2,
  matrix?: TravelMatrix | null,
): MeetingPointOptimizationResult {
  const t0 = nowMs();
  const nodes = extractMeetingCandidateNodes(trip);
  const n = nodes.length;
  const totalDemandWeight = nodes.reduce((s, node) => s + node.weight, 0);
  const distanceSource: MeetingPointOptimizationResult['distanceSource'] =
    matrix?.source === 'osrm-table' ? 'osrm-table' : 'road-estimate';

  if (n === 0) {
    return {
      candidateCount: 0,
      totalDemandWeight: 0,
      distanceSource,
      oneMedian: null,
      kMedian: null,
      distanceReductionPercent: 0,
      rankedSingleCandidates: [],
      runtimeMs: Number((nowMs() - t0).toFixed(2)),
    };
  }

  const lookup = matrix ? createMatrixLookup(matrix) : null;
  const distKm: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const durMin: number[][] = Array.from({ length: n }, () => Array(n).fill(0));

  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      const leg = lookup?.(nodes[i], nodes[j]);
      const km = leg ? leg.distanceKm : estimateRoadDistanceKm(nodes[i], nodes[j]);
      const mins = leg ? leg.durationMinutes : estimateSegmentTravelMinutes(km);
      distKm[i][j] = km;
      durMin[i][j] = mins;
    }
  }

  const evaluateHubSet = (hubIndices: number[]): MeetingPointSolution => {
    const hubStats = hubIndices.map((hi) => ({
      hub: nodes[hi],
      coveredStopsCount: 0,
      totalWeightedKm: 0,
      totalWeightedMin: 0,
      weightSum: 0,
    }));

    let totalWeightedKm = 0;
    let totalWeightedMin = 0;
    let maxRadiusKm = 0;

    for (let i = 0; i < n; i += 1) {
      let bestSlot = 0;
      let bestKm = Infinity;
      let bestMin = Infinity;
      for (let h = 0; h < hubIndices.length; h += 1) {
        const hi = hubIndices[h];
        if (distKm[i][hi] < bestKm) {
          bestKm = distKm[i][hi];
          bestMin = durMin[i][hi];
          bestSlot = h;
        }
      }
      const w = nodes[i].weight;
      totalWeightedKm += w * bestKm;
      totalWeightedMin += w * bestMin;
      if (bestKm > maxRadiusKm) maxRadiusKm = bestKm;

      hubStats[bestSlot].coveredStopsCount += 1;
      hubStats[bestSlot].totalWeightedKm += w * bestKm;
      hubStats[bestSlot].totalWeightedMin += w * bestMin;
      hubStats[bestSlot].weightSum += w;
    }

    return {
      k: hubIndices.length,
      hubs: hubStats.map((hs) => ({
        hub: hs.hub,
        coveredStopsCount: hs.coveredStopsCount,
        totalWeightedKm: Number(hs.totalWeightedKm.toFixed(1)),
        avgTravelKm: hs.weightSum > 0 ? Number((hs.totalWeightedKm / hs.weightSum).toFixed(1)) : 0,
        avgTravelMinutes: hs.weightSum > 0 ? Math.round(hs.totalWeightedMin / hs.weightSum) : 0,
      })),
      totalWeightedKm: Number(totalWeightedKm.toFixed(1)),
      avgTravelKm: totalDemandWeight > 0 ? Number((totalWeightedKm / totalDemandWeight).toFixed(1)) : 0,
      avgTravelMinutes: totalDemandWeight > 0 ? Math.round(totalWeightedMin / totalDemandWeight) : 0,
      maxRadiusKm: Number(maxRadiusKm.toFixed(1)),
    };
  };

  // Rank all 1-median candidates
  const rankedSingleCandidates = nodes
    .map((node, idx) => {
      const sol = evaluateHubSet([idx]);
      return {
        node,
        totalWeightedKm: sol.totalWeightedKm,
        avgTravelKm: sol.avgTravelKm,
        avgTravelMinutes: sol.avgTravelMinutes,
        maxRadiusKm: sol.maxRadiusKm,
        sol,
      };
    })
    .sort(
      (a, b) =>
        a.totalWeightedKm - b.totalWeightedKm ||
        a.maxRadiusKm - b.maxRadiusKm ||
        b.node.weight - a.node.weight,
    );

  const oneMedian = rankedSingleCandidates[0]?.sol ?? null;

  const targetK = Math.max(2, Math.min(n, Math.round(k)));
  let kMedian: MeetingPointSolution | null = null;

  if (n >= 2) {
    if (n <= 20 && targetK <= 3) {
      let bestSol: MeetingPointSolution | null = null;
      const picked: number[] = [];
      const combine = (startIdx: number) => {
        if (picked.length === targetK) {
          const sol = evaluateHubSet(picked);
          if (
            !bestSol ||
            sol.totalWeightedKm < bestSol.totalWeightedKm - 1e-6 ||
            (Math.abs(sol.totalWeightedKm - bestSol.totalWeightedKm) <= 1e-6 &&
              sol.maxRadiusKm < bestSol.maxRadiusKm)
          ) {
            bestSol = sol;
          }
          return;
        }
        for (let i = startIdx; i <= n - (targetK - picked.length); i += 1) {
          picked.push(i);
          combine(i + 1);
          picked.pop();
        }
      };
      combine(0);
      kMedian = bestSol;
    } else {
      // PAM swap local search for larger candidate sets
      const medoids = Array.from({ length: targetK }, (_, i) => rankedSingleCandidates[i].node).map((nd) =>
        nodes.findIndex((x) => x.id === nd.id),
      );
      let bestSol = evaluateHubSet(medoids);
      let improved = true;
      let iter = 0;
      while (improved && iter < 30) {
        improved = false;
        iter += 1;
        for (let mSlot = 0; mSlot < medoids.length; mSlot += 1) {
          for (let cand = 0; cand < n; cand += 1) {
            if (medoids.includes(cand)) continue;
            const trial = [...medoids];
            trial[mSlot] = cand;
            const sol = evaluateHubSet(trial);
            if (sol.totalWeightedKm < bestSol.totalWeightedKm - 1e-6) {
              medoids[mSlot] = cand;
              bestSol = sol;
              improved = true;
            }
          }
        }
      }
      kMedian = bestSol;
    }
  }

  const distanceReductionPercent =
    oneMedian && kMedian && oneMedian.totalWeightedKm > 0
      ? Number(
          (
            ((oneMedian.totalWeightedKm - kMedian.totalWeightedKm) / oneMedian.totalWeightedKm) *
            100
          ).toFixed(1),
        )
      : 0;

  return {
    candidateCount: n,
    totalDemandWeight,
    distanceSource,
    oneMedian,
    kMedian,
    distanceReductionPercent,
    rankedSingleCandidates: rankedSingleCandidates.slice(0, 6).map(({ sol: _sol, ...rest }) => rest),
    runtimeMs: Number((nowMs() - t0).toFixed(2)),
  };
}
