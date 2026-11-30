import type { Activity, DaySchedule, TripData, Waypoint } from '../../../types/travel';
import { estimateRoadDistanceKm, haversineDistanceKm } from '../../../utils/route/routeProgress';
import { createMatrixLookup, type TravelMatrix } from '../../../utils/route/travelMatrix';
import {
  solveDayScheduleOptimal,
  type RoutingAlgorithmId,
} from '../../../utils/route/ttdpSolver';
import {
  formatClock,
  parseClock,
  parseRules,
  validateDayScheduleLayout,
  type DayValidationReport,
  type ScheduleRules,
} from '../../../utils/schedule/scheduleValidator';
import {
  buildAIPlanWaypoints,
  lookupCoordinates,
  normalizeVietnameseText,
  searchLocalPlaces,
  VIETNAM_LOCATIONS,
} from '../../../utils/route/vietnamGeo';
import {
  solveMinimumLossBudgetCut,
  type BudgetCutOptimizationResult,
} from '../../../utils/trip/budgetOptimizer';
import {
  mapAiBudgetBreakdownToAllocations,
  normalizeActivityType,
  normalizeAiMoney,
  resolveActivityCoordinatesWithFallback,
  buildDayCalendarMetadata,
} from './helpers';

export type PlanningMethodId =
  | 'balanced'
  | 'cost_saving'
  | 'shortest_route'
  | 'relaxed_pacing'
  | 'highlight_intensive';

export type TransportModeId =
  | 'auto'
  | 'tourist_bus'
  | 'private_car'
  | 'flight_shuttle'
  | 'train_shuttle'
  | 'motorbike';

export interface PlanningMethodOption {
  id: PlanningMethodId;
  label: string;
  shortDesc: string;
}

export interface TransportModeOption {
  id: TransportModeId;
  label: string;
  shortDesc: string;
}

export interface BudgetPresetOption {
  label: string;
  amountVnd: number;
}

export const PLANNING_METHODS: PlanningMethodOption[] = [
  {
    id: 'balanced',
    label: 'Cân bằng tổng thể',
    shortDesc: 'Hài hòa tham quan, nghỉ ngơi và ngân sách',
  },
  {
    id: 'cost_saving',
    label: 'Tiết kiệm chi phí',
    shortDesc: 'Ưu tiên điểm vé thấp / miễn phí, tối ưu chi tiêu',
  },
  {
    id: 'shortest_route',
    label: 'Đi tuyến đường ngắn nhất',
    shortDesc: 'Gom cụm điểm gần nhau, hạn chế đi vòng ngược',
  },
  {
    id: 'relaxed_pacing',
    label: 'Nhịp độ thư giãn',
    shortDesc: 'Giãn nghỉ thoải mái, tránh nắng gắt 11:30–13:30',
  },
  {
    id: 'highlight_intensive',
    label: 'Khám phá tối đa',
    shortDesc: 'Ưu tiên dày điểm check-in & đặc sản nổi bật',
  },
];

export const TRANSPORT_MODES: TransportModeOption[] = [
  { id: 'auto', label: 'Tự động theo số khách', shortDesc: 'Tự chọn xe 16 / 29 chỗ phù hợp đoàn' },
  { id: 'tourist_bus', label: 'Xe du lịch đoàn', shortDesc: 'Xe 16–45 chỗ phục vụ trọn tuyến' },
  { id: 'private_car', label: 'Ô tô tự lái / Xe 7 chỗ', shortDesc: 'Linh hoạt giờ giấc cho nhóm nhỏ' },
  { id: 'flight_shuttle', label: 'Máy bay + Xe trung chuyển', shortDesc: 'Tiết kiệm thời gian tuyến xa' },
  { id: 'train_shuttle', label: 'Tàu hỏa + Xe địa phương', shortDesc: 'Trải nghiệm ngắm cảnh dọc đường' },
  { id: 'motorbike', label: 'Xe máy / Tự túc', shortDesc: 'Phù hợp phượt ngắn ngày' },
];

export const BUDGET_PRESETS: BudgetPresetOption[] = [
  { label: 'Tiết kiệm (15 - 25 triệu)', amountVnd: 20_000_000 },
  { label: 'Tiêu chuẩn (30 - 45 triệu)', amountVnd: 35_000_000 },
  { label: 'Cao cấp / Nghỉ dưỡng (> 60 triệu)', amountVnd: 65_000_000 },
];

export function resolveVehicleLabel(
  mode: TransportModeId,
  memberCount: number,
  aiVehicle?: unknown,
): string {
  if (mode === 'private_car') return 'Ô tô 7 chỗ / Xe gia đình';
  if (mode === 'tourist_bus') return memberCount > 24 ? 'Xe 45 chỗ Universe' : memberCount > 15 ? 'Xe 29 chỗ tiêu chuẩn' : 'Xe 16 chỗ Ford Transit';
  if (mode === 'flight_shuttle') return 'Máy bay + Xe trung chuyển';
  if (mode === 'train_shuttle') return 'Tàu hỏa + Xe địa phương';
  if (mode === 'motorbike') return 'Xe máy / Tự túc';
  if (typeof aiVehicle === 'string' && aiVehicle.trim()) return aiVehicle.trim();
  return memberCount > 16 ? 'Xe 29 chỗ tiêu chuẩn' : 'Xe 16 chỗ Ford Transit';
}

export interface RouteCorridorStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  distanceFromOriginKm: number;
  detourKm: number;
  relation: 'on_route' | 'near_destination';
}

const CANONICAL_VN_STOPS: Array<{ name: string; lat: number; lng: number }> = (() => {
  const byCoord = new Map<string, { name: string; lat: number; lng: number; accented: boolean }>();
  for (const [key, coords] of Object.entries(VIETNAM_LOCATIONS)) {
    const coordKey = `${coords.lat.toFixed(4)},${coords.lng.toFixed(4)}`;
    const accented = key !== normalizeVietnameseText(key);
    const prev = byCoord.get(coordKey);
    const display =
      key === 'tp.hồ chí minh' || key === 'tp.hcm' || key === 'tp hcm' || key === 'hồ chí minh'
        ? 'TP. Hồ Chí Minh'
        : key
            .split(' ')
            .filter(Boolean)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
    if (!prev || (!prev.accented && accented) || (prev.accented === accented && display.length < prev.name.length)) {
      byCoord.set(coordKey, { name: display, lat: coords.lat, lng: coords.lng, accented });
    }
  }
  return Array.from(byCoord.values()).map(({ name, lat, lng }) => ({ name, lat, lng }));
})();

/**
 * Gợi ý các địa điểm nằm dọc hành lang tuyến Xuất phát → Điểm đến (hoặc lân cận điểm đến).
 * Giúp người dùng xem và tick chọn các điểm ghé trên chuyến đi ngay trước khi tạo lịch trình.
 */
export function suggestRouteCorridorStops(
  origin: string,
  destination: string,
  originCoords?: { lat: number; lng: number },
  destCoords?: { lat: number; lng: number },
  limit = 8,
): RouteCorridorStop[] {
  const pStart = originCoords || lookupCoordinates(origin);
  const pEnd = destCoords || lookupCoordinates(destination);
  const normOrigin = normalizeVietnameseText(origin);
  const normDest = normalizeVietnameseText(destination);

  if (!pEnd && !pStart) return [];

  if (!pStart || !pEnd || haversineDistanceKm(pStart, pEnd) < 25) {
    const anchor = pEnd || pStart!;
    return CANONICAL_VN_STOPS
      .filter((s) => {
        const norm = normalizeVietnameseText(s.name);
        return norm !== normOrigin && norm !== normDest;
      })
      .map((s) => {
        const dist = haversineDistanceKm(anchor, s);
        return {
          id: `corridor-${normalizeVietnameseText(s.name).replace(/\s+/g, '-')}`,
          name: s.name,
          lat: s.lat,
          lng: s.lng,
          distanceFromOriginKm: Math.round(dist),
          detourKm: Math.round(dist),
          relation: 'near_destination' as const,
        };
      })
      .filter((s) => s.detourKm <= 160)
      .sort((a, b) => a.detourKm - b.detourKm)
      .slice(0, limit);
  }

  const directKm = haversineDistanceKm(pStart, pEnd);
  const maxDetourKm = Math.max(45, Math.min(110, directKm * 0.28));
  const results: Array<RouteCorridorStop & { progress: number }> = [];

  for (const stop of CANONICAL_VN_STOPS) {
    const norm = normalizeVietnameseText(stop.name);
    if (!norm || norm === normOrigin || norm === normDest) continue;
    const d1 = haversineDistanceKm(pStart, stop);
    const d2 = haversineDistanceKm(stop, pEnd);
    const detour = d1 + d2 - directKm;
    const nearDest = d2 <= 120;

    if (detour <= maxDetourKm || nearDest) {
      const progress = Math.max(0, Math.min(1, d1 / Math.max(1, d1 + d2)));
      results.push({
        id: `corridor-${norm.replace(/\s+/g, '-')}`,
        name: stop.name,
        lat: stop.lat,
        lng: stop.lng,
        distanceFromOriginKm: Math.round(d1 * 1.2),
        detourKm: Math.max(0, Math.round(detour)),
        relation: detour <= maxDetourKm ? 'on_route' : 'near_destination',
        progress,
      });
    }
  }

  // Cũng ưu tiên nếu điểm đến khớp searchLocalPlaces có địa danh phụ
  if (results.length === 0 && destination.trim().length >= 2) {
    for (const local of searchLocalPlaces(destination, 4)) {
      const norm = normalizeVietnameseText(local.name);
      if (norm !== normOrigin && norm !== normDest) {
        results.push({
          id: local.id,
          name: local.name,
          lat: local.lat,
          lng: local.lng,
          distanceFromOriginKm: Math.round(directKm),
          detourKm: 0,
          relation: 'near_destination',
          progress: 1,
        });
      }
    }
  }

  return results
    .sort((a, b) => {
      if (a.relation !== b.relation) return a.relation === 'on_route' ? -1 : 1;
      return a.progress - b.progress || a.detourKm - b.detourKm;
    })
    .slice(0, limit)
    .map(({ progress: _p, ...item }) => item);
}

export interface EditableAiActivity extends Activity {
  selected: boolean;
  openHours?: string;
  sourceCandidateId?: string;
  routeLeg?: 'outbound' | 'return';
}

export interface EditableAiDay extends Omit<DaySchedule, 'activities'> {
  activities: EditableAiActivity[];
}

export type CandidateCategoryGroup = 'hotel' | 'meal' | 'sightseeing' | 'transport';

export interface CandidatePlaceItem {
  id: string;
  name: string;
  category: string;
  categoryGroup: CandidateCategoryGroup;
  priceTier?: string;
  location: string;
  estimatedCost: number;
  openHours: string;
  suggestedDay: number;
  description: string;
  reason: string;
  onRoute: boolean;
  coordinates?: { lat: number; lng: number };
}

export function normalizeCandidateCategory(rawCategory: string): CandidateCategoryGroup {
  const norm = normalizeVietnameseText(rawCategory);
  if (norm === 'hotel' || norm === 'checkin' || norm.includes('khach san') || norm.includes('luu tru') || norm.includes('resort') || norm.includes('homestay')) {
    return 'hotel';
  }
  if (norm === 'meal' || norm === 'food' || norm.includes('quan') || norm.includes('nha hang') || norm.includes('am thuc') || norm.includes('an uong')) {
    return 'meal';
  }
  if (norm === 'transport' || norm.includes('di chuyen') || norm.includes('xe') || norm.includes('tram dung')) {
    return 'transport';
  }
  return 'sightseeing';
}

export interface BudgetAssessmentSummary {
  status: 'sufficient' | 'tight' | 'exceeded' | 'unknown';
  label: string;
  summary: string;
  advice: string;
  targetBudgetVnd: number;
  estimatedTotalVnd: number;
  selectedActivitiesCostVnd: number;
  unitemizedBaseCostVnd: number;
  diffVnd: number;
  percentUsed: number;
  recommendedBudgetVnd: number;
  categoryBreakdown: {
    transport: number;
    hotel: number;
    meal: number;
    sightseeing: number;
    contingency: number;
  };
  topCostDrivers: Array<{ id: string; title: string; location: string; cost: number; dayIndex: number }>;
}

export interface EditableAiPlanState {
  title: string;
  tripCode: string;
  origin: string;
  destination: string;
  totalKm: number;
  vehicle: string;
  days: EditableAiDay[];
  candidatePlaces: CandidatePlaceItem[];
  aiBreakdown?: {
    transport?: number;
    hotel?: number;
    meal?: number;
    sightseeing?: number;
    contingency?: number;
  };
  aiBudgetAssessment?: {
    status?: string;
    summary?: string;
    advice?: string;
  };
  rawTotalActivitiesCost: number;
  rawBreakdownSum: number;
}

export function buildEditableAiPlan(
  rawPlan: Record<string, unknown>,
  startDateIso: string,
  fallbackOrigin: string,
  fallbackDestination: string,
  memberCount: number,
  transportMode: TransportModeId,
  stamp = Date.now(),
): EditableAiPlanState {
  const unitHint = typeof (rawPlan.budget as Record<string, unknown> | undefined)?.unit === 'string'
    ? String((rawPlan.budget as Record<string, unknown>).unit)
    : 'VND';
  const routeSummary = (rawPlan.routeSummary && typeof rawPlan.routeSummary === 'object'
    ? rawPlan.routeSummary
    : {}) as Record<string, unknown>;

  const origin =
    typeof routeSummary.origin === 'string' && routeSummary.origin.trim()
      ? routeSummary.origin.trim()
      : fallbackOrigin.trim() || 'TP. Hồ Chí Minh';
  const destination =
    typeof routeSummary.destination === 'string' && routeSummary.destination.trim()
      ? routeSummary.destination.trim()
      : fallbackDestination.trim() || 'Đà Lạt';

  const rawDays = Array.isArray(rawPlan.days) ? rawPlan.days : [];
  const days: EditableAiDay[] = rawDays.map((rawDay, dayIdx) => {
    const d = (rawDay && typeof rawDay === 'object' ? rawDay : {}) as Record<string, unknown>;
    const dayIndex = dayIdx + 1;
    const rawActs = Array.isArray(d.activities) ? d.activities : [];

    const rawActivities: EditableAiActivity[] = rawActs
      .map((rawAct, actIdx): EditableAiActivity => {
        const act = (rawAct && typeof rawAct === 'object' ? rawAct : {}) as Record<string, unknown>;
        const title =
          typeof act.title === 'string' && act.title.trim()
            ? act.title.trim().slice(0, 200)
            : `Hoạt động ${actIdx + 1}`;
        const location =
          typeof act.location === 'string' && act.location.trim()
            ? act.location.trim().slice(0, 200)
            : destination;
        const parsedStart = parseClock(typeof act.timeStart === 'string' ? act.timeStart : undefined);
        const startMin = Math.min(parsedStart !== null ? parsedStart : 8 * 60, 23 * 60 + 29);
        const parsedEnd = parseClock(typeof act.timeEnd === 'string' ? act.timeEnd : undefined);
        const endMin =
          parsedEnd !== null && parsedEnd > startMin
            ? parsedEnd
            : Math.min(23 * 60 + 59, startMin + 90);
        const timeStart = formatClock(startMin);
        const timeEnd = formatClock(endMin);
        const coordinates = resolveActivityCoordinatesWithFallback(location, title, act.coordinates);
        const openHours = typeof act.openHours === 'string' && act.openHours.trim() ? act.openHours.trim().slice(0, 40) : undefined;
        const routeLeg =
          act.routeLeg === 'outbound' || act.routeLeg === 'return' ? act.routeLeg : undefined;

        return {
          id: `act-ai-${stamp}-${dayIndex}-${actIdx + 1}`,
          timeStart,
          timeEnd,
          title,
          location,
          status: 'Đã xác nhận',
          type: normalizeActivityType(act.type),
          details:
            typeof act.details === 'string' && act.details.trim()
              ? act.details.trim().slice(0, 500)
              : 'Hoạt động theo lộ trình gợi ý tự động',
          cost: normalizeAiMoney(act.cost, unitHint),
          selected: true,
          ...(openHours ? { openHours } : {}),
          ...(routeLeg ? { routeLeg } : {}),
          ...(coordinates ? { coordinates } : {}),
        };
      })
      .sort((a, b) => a.timeStart.localeCompare(b.timeStart));

    let dayHasPrimaryHotel = false;
    const activities: EditableAiActivity[] = rawActivities.map((act) => {
      const isLodging =
        (act.type === 'hotel' || act.type === 'checkin') &&
        !/gửi hành lý|ky gui hanh ly|trả phòng|check-?out/i.test(`${act.title} ${act.details || ''}`);
      if (isLodging) {
        if (dayHasPrimaryHotel) {
          return { ...act, selected: false };
        }
        dayHasPrimaryHotel = true;
      }
      return act;
    });

    const calendarMeta = buildDayCalendarMetadata(
      startDateIso,
      dayIndex,
      typeof d.fullDate === 'string' && d.fullDate.trim()
        ? d.fullDate
        : typeof d.summary === 'string'
          ? d.summary
          : undefined,
    );

    return {
      dayIndex,
      ...calendarMeta,
      confirmedCount: activities.length,
      pendingCount: 0,
      dispatcherNote:
        (typeof d.summary === 'string' && d.summary.trim()) ||
        (typeof d.dispatcherNote === 'string' && d.dispatcherNote.trim()) ||
        'Theo dõi hành trình',
      activities,
    };
  });

  const rawCandidates = Array.isArray(rawPlan.candidatePlaces) ? rawPlan.candidatePlaces : [];
  const candidatePlaces: CandidatePlaceItem[] = rawCandidates
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 18)
    .map((item, idx) => {
      const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 120) : `Địa điểm gợi ý ${idx + 1}`;
      const location = typeof item.location === 'string' && item.location.trim() ? item.location.trim().slice(0, 150) : name;
      const coords = resolveActivityCoordinatesWithFallback(location, name, item.coordinates);
      const rawDay = Number(item.suggestedDay);
      const suggestedDay =
        Number.isInteger(rawDay) && rawDay >= 1 && rawDay <= Math.max(1, days.length)
          ? rawDay
          : 1;
      const rawCategory = typeof item.category === 'string' && item.category.trim() ? item.category.trim() : 'sightseeing';
      const priceTier = typeof item.priceTier === 'string' && item.priceTier.trim() ? item.priceTier.trim().slice(0, 40) : undefined;
      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `cand-${stamp}-${idx + 1}`,
        name,
        category: rawCategory,
        categoryGroup: normalizeCandidateCategory(rawCategory),
        ...(priceTier ? { priceTier } : {}),
        location,
        estimatedCost: normalizeAiMoney(item.estimatedCost ?? item.cost, unitHint),
        openHours: typeof item.openHours === 'string' && item.openHours.trim() ? item.openHours.trim() : '07:30 - 17:30',
        suggestedDay,
        description:
          typeof item.description === 'string' && item.description.trim()
            ? item.description.trim()
            : 'Điểm dừng gợi ý phù hợp với hành trình.',
        reason:
          typeof item.reason === 'string' && item.reason.trim()
            ? item.reason.trim()
            : 'Phù hợp tuyến đường & sở thích đã chọn',
        onRoute: Boolean(item.onRoute),
        ...(coords ? { coordinates: coords } : {}),
      };
    })
    .filter((candidate) => candidate.categoryGroup !== 'transport');

  // Đảm bảo mọi hoạt động chính (lưu trú, quán ăn, tham quan) trong lịch trình gốc đều có mặt để người dùng xem & tick bật/tắt
  const existingNameKeys = new Set(
    candidatePlaces.map((c) => normalizeVietnameseText(c.name)).filter(Boolean),
  );
  for (const day of days) {
    for (const act of day.activities) {
      if (act.routeLeg) continue;
      const normTitle = normalizeVietnameseText(act.title);
      if (normTitle && existingNameKeys.has(normTitle)) {
        continue;
      }
      if (normTitle) existingNameKeys.add(normTitle);
      candidatePlaces.push({
        id: `cand-from-${act.id}`,
        name: act.title,
        category: act.type,
        categoryGroup: normalizeCandidateCategory(act.type),
        location: act.location,
        estimatedCost: act.cost || 0,
        openHours: act.openHours || '07:30 - 18:00',
        suggestedDay: day.dayIndex,
        description: act.details,
        reason: 'Đã đưa vào lộ trình đề xuất ban đầu',
        onRoute: false,
        ...(act.coordinates ? { coordinates: act.coordinates } : {}),
      });
    }
  }

  const budgetObj = (rawPlan.budget && typeof rawPlan.budget === 'object'
    ? rawPlan.budget
    : {}) as Record<string, unknown>;
  const aiBreakdown = mapAiBudgetBreakdownToAllocations(budgetObj.breakdown, unitHint);
  const rawAssessment = (budgetObj.assessment && typeof budgetObj.assessment === 'object'
    ? budgetObj.assessment
    : undefined) as Record<string, unknown> | undefined;

  const rawTotalActivitiesCost = days.reduce(
    (sum, d) => sum + d.activities.reduce((s, a) => s + (a.cost || 0), 0),
    0,
  );
  const rawBreakdownSum = aiBreakdown
    ? (aiBreakdown.transport || 0) +
      (aiBreakdown.hotel || 0) +
      (aiBreakdown.meal || 0) +
      (aiBreakdown.sightseeing || 0) +
      (aiBreakdown.contingency || 0)
    : 0;

  const rawKm = Number(routeSummary.totalKm);
  const totalKm = Number.isFinite(rawKm) && rawKm > 0 ? Math.round(rawKm) : Math.max(1, days.length) * 80;

  return {
    title:
      typeof rawPlan.title === 'string' && rawPlan.title.trim()
        ? rawPlan.title.trim()
        : `Hành trình ${origin} → ${destination} ${days.length} ngày`,
    tripCode:
      typeof rawPlan.tripCode === 'string' && rawPlan.tripCode.trim()
        ? rawPlan.tripCode.trim().toUpperCase()
        : `VN-${Math.floor(100 + Math.random() * 900)}`,
    origin,
    destination,
    totalKm,
    vehicle: resolveVehicleLabel(transportMode, memberCount, routeSummary.vehicle),
    days,
    candidatePlaces,
    ...(aiBreakdown ? { aiBreakdown } : {}),
    ...(rawAssessment
      ? {
          aiBudgetAssessment: {
            status: typeof rawAssessment.status === 'string' ? rawAssessment.status : undefined,
            summary: typeof rawAssessment.summary === 'string' ? rawAssessment.summary : undefined,
            advice: typeof rawAssessment.advice === 'string' ? rawAssessment.advice : undefined,
          },
        }
      : {}),
    rawTotalActivitiesCost,
    rawBreakdownSum,
  };
}

/**
 * Đánh giá ngân sách theo thời gian thực dựa trên các địa điểm/hoạt động người dùng đang chọn
 * so với ngân sách mục tiêu (targetBudgetVnd).
 */
export function evaluateAiPlanBudget(params: {
  targetBudgetVnd: number;
  days: EditableAiDay[];
  aiBreakdown?: EditableAiPlanState['aiBreakdown'];
  rawTotalActivitiesCost: number;
  rawBreakdownSum: number;
  memberCount: number;
  daysCount: number;
}): BudgetAssessmentSummary {
  const {
    targetBudgetVnd,
    days,
    aiBreakdown,
    rawTotalActivitiesCost,
    rawBreakdownSum,
  } = params;

  const selectedEntries = days.flatMap((d) =>
    d.activities
      .filter((a) => a.selected)
      .map((a) => ({ dayIndex: d.dayIndex, activity: a })),
  );

  const selectedByCategory = {
    transport: 0,
    hotel: 0,
    meal: 0,
    sightseeing: 0,
    contingency: 0,
  };

  for (const { activity } of selectedEntries) {
    const cost = Math.max(0, Math.round(activity.cost || 0));
    if (activity.type === 'transport') selectedByCategory.transport += cost;
    else if (activity.type === 'hotel' || activity.type === 'checkin') selectedByCategory.hotel += cost;
    else if (activity.type === 'meal') selectedByCategory.meal += cost;
    else if (activity.type === 'sightseeing') selectedByCategory.sightseeing += cost;
    else selectedByCategory.contingency += cost;
  }

  const selectedActivitiesCostVnd =
    selectedByCategory.transport +
    selectedByCategory.hotel +
    selectedByCategory.meal +
    selectedByCategory.sightseeing +
    selectedByCategory.contingency;

  // Phần chi nền chưa tách thành dòng hoạt động (nếu AI bóc tách breakdown cao hơn tổng cost từng hoạt động)
  const unitemizedBaseCostVnd =
    selectedEntries.length > 0 && rawBreakdownSum > rawTotalActivitiesCost
      ? Math.round(rawBreakdownSum - rawTotalActivitiesCost)
      : 0;

  const categoryBreakdown = {
    transport: Math.max(selectedByCategory.transport, aiBreakdown?.transport ? Math.round(selectedByCategory.transport + Math.max(0, (aiBreakdown.transport || 0) - rawTotalActivitiesCost * 0.28) * (unitemizedBaseCostVnd > 0 ? 0.35 : 0)) : 0),
    hotel: Math.max(selectedByCategory.hotel, aiBreakdown?.hotel ? Math.round(selectedByCategory.hotel + Math.max(0, (aiBreakdown.hotel || 0) - rawTotalActivitiesCost * 0.35) * (unitemizedBaseCostVnd > 0 ? 0.45 : 0)) : 0),
    meal: selectedByCategory.meal,
    sightseeing: selectedByCategory.sightseeing,
    contingency: selectedByCategory.contingency,
  };

  // Bảo đảm tổng categoryBreakdown khớp đúng estimatedTotalVnd = selectedActivitiesCostVnd + unitemizedBaseCostVnd
  const estimatedTotalVnd = selectedActivitiesCostVnd + unitemizedBaseCostVnd;
  const catSum =
    categoryBreakdown.transport +
    categoryBreakdown.hotel +
    categoryBreakdown.meal +
    categoryBreakdown.sightseeing +
    categoryBreakdown.contingency;
  if (catSum !== estimatedTotalVnd) {
    const delta = estimatedTotalVnd - catSum;
    categoryBreakdown.contingency = Math.max(0, categoryBreakdown.contingency + delta);
  }

  const topCostDrivers = [...selectedEntries]
    .filter((e) => (e.activity.cost || 0) > 0)
    .sort((a, b) => (b.activity.cost || 0) - (a.activity.cost || 0))
    .slice(0, 3)
    .map((e) => ({
      id: e.activity.id,
      title: e.activity.title,
      location: e.activity.location,
      cost: Math.round(e.activity.cost || 0),
      dayIndex: e.dayIndex,
    }));

  const cleanTarget = Number.isFinite(targetBudgetVnd) && targetBudgetVnd > 0 ? Math.round(targetBudgetVnd) : 0;
  const recommendedBudgetVnd = Math.max(estimatedTotalVnd, Math.round(estimatedTotalVnd * 1.1));

  if (cleanTarget <= 0) {
    return {
      status: 'unknown',
      label: 'Chưa đặt hạn mức cụ thể',
      summary: `Tổng chi dự kiến cho ${selectedEntries.length} địa điểm/hoạt động đang chọn là ${estimatedTotalVnd.toLocaleString('vi-VN')} ₫.`,
      advice: 'Hãy nhập hạn mức ngân sách mong muốn (VNĐ) để hệ thống đối chiếu thừa/thiếu chính xác.',
      targetBudgetVnd: 0,
      estimatedTotalVnd,
      selectedActivitiesCostVnd,
      unitemizedBaseCostVnd,
      diffVnd: 0,
      percentUsed: 0,
      recommendedBudgetVnd,
      categoryBreakdown,
      topCostDrivers,
    };
  }

  const diffVnd = cleanTarget - estimatedTotalVnd;
  const percentUsed = Math.round((estimatedTotalVnd / cleanTarget) * 100);

  if (estimatedTotalVnd > cleanTarget) {
    const overVnd = estimatedTotalVnd - cleanTarget;
    return {
      status: 'exceeded',
      label: 'Vượt ngân sách ban đầu',
      summary: `Cảnh báo: Tổng chi các option đang chọn (${estimatedTotalVnd.toLocaleString('vi-VN')} ₫) vượt ngân sách ban đầu ${overVnd.toLocaleString('vi-VN')} ₫ (${percentUsed}%).`,
      advice:
        topCostDrivers.length > 0
          ? `Bạn có thể bỏ chọn "${topCostDrivers[0].title}" (${topCostDrivers[0].cost.toLocaleString('vi-VN')} ₫), đổi sang khách sạn/quán ăn tiết kiệm hơn hoặc nâng ngân sách lên ${recommendedBudgetVnd.toLocaleString('vi-VN')} ₫.`
          : `Nên bỏ bớt lựa chọn chi phí cao hoặc nâng ngân sách ban đầu lên tối thiểu ${recommendedBudgetVnd.toLocaleString('vi-VN')} ₫.`,
      targetBudgetVnd: cleanTarget,
      estimatedTotalVnd,
      selectedActivitiesCostVnd,
      unitemizedBaseCostVnd,
      diffVnd,
      percentUsed,
      recommendedBudgetVnd,
      categoryBreakdown,
      topCostDrivers,
    };
  }

  if (estimatedTotalVnd >= cleanTarget * 0.85) {
    return {
      status: 'tight',
      label: 'Sát ngân sách ban đầu',
      summary: `Các lựa chọn hiện tại đạt ${percentUsed}% ngân sách ban đầu, còn dự phòng ${diffVnd.toLocaleString('vi-VN')} ₫.`,
      advice: 'Vừa khít ngân sách ban đầu nhưng biên dự phòng mỏng (< 15%), cân nhắc kỹ nếu chọn thêm điểm vé cao.',
      targetBudgetVnd: cleanTarget,
      estimatedTotalVnd,
      selectedActivitiesCostVnd,
      unitemizedBaseCostVnd,
      diffVnd,
      percentUsed,
      recommendedBudgetVnd,
      categoryBreakdown,
      topCostDrivers,
    };
  }

  return {
    status: 'sufficient',
    label: 'Vừa ngân sách ban đầu',
    summary: `Các lựa chọn hiện tại vừa ngân sách ban đầu (${percentUsed}%), còn dư ${diffVnd.toLocaleString('vi-VN')} ₫ cho chi phí phát sinh.`,
    advice: 'Bạn có thể yên tâm giữ nguyên hoặc tick chọn thêm quán ăn, điểm tham quan gợi ý nếu muốn.',
    targetBudgetVnd: cleanTarget,
    estimatedTotalVnd,
    selectedActivitiesCostVnd,
    unitemizedBaseCostVnd,
    diffVnd,
    percentUsed,
    recommendedBudgetVnd,
    categoryBreakdown,
    topCostDrivers,
  };
}

function isCandidateMatchedByActivity(act: EditableAiActivity, candidate: CandidatePlaceItem): boolean {
  if (act.sourceCandidateId && act.sourceCandidateId === candidate.id) return true;
  if (`cand-from-${act.id}` === candidate.id) return true;
  const normCandName = normalizeVietnameseText(candidate.name);
  const normTitle = normalizeVietnameseText(act.title);
  const normLoc = normalizeVietnameseText(act.location);
  if (normCandName && (normTitle === normCandName || normLoc === normCandName)) return true;
  return false;
}

export function findMatchingCandidateActivity(
  days: EditableAiDay[],
  candidate: CandidatePlaceItem,
): { dayIndex: number; activity: EditableAiActivity } | null {
  let firstUnselected: { dayIndex: number; activity: EditableAiActivity } | null = null;
  for (const day of days) {
    for (const act of day.activities) {
      if (isCandidateMatchedByActivity(act, candidate)) {
        if (act.selected) return { dayIndex: day.dayIndex, activity: act };
        if (!firstUnselected) firstUnselected = { dayIndex: day.dayIndex, activity: act };
      }
    }
  }
  return firstUnselected;
}

function buildNewActivityFromCandidate(
  candidate: CandidatePlaceItem,
  targetDay: EditableAiDay,
  stamp: number,
): EditableAiActivity {
  const selectedInDay = targetDay.activities.filter((a) => a.selected);
  const lastEndMin = selectedInDay.reduce((maxMin, act) => {
    const end = parseClock(act.timeEnd);
    return end !== null && end > maxMin ? end : maxMin;
  }, 8 * 60);
  const startMin = Math.min(20 * 60, lastEndMin + (selectedInDay.length > 0 ? 20 : 0));
  const endMin = Math.min(21 * 60 + 30, startMin + 90);

  return {
    id: `act-cand-${stamp}-${Math.random().toString(36).slice(2, 6)}`,
    sourceCandidateId: candidate.id,
    timeStart: formatClock(startMin),
    timeEnd: formatClock(endMin),
    title: candidate.name,
    location: candidate.location || candidate.name,
    status: 'Đã xác nhận',
    type: normalizeActivityType(candidate.categoryGroup || candidate.category),
    details: candidate.description,
    cost: candidate.estimatedCost,
    selected: true,
    openHours: candidate.openHours,
    ...(candidate.coordinates ? { coordinates: candidate.coordinates } : {}),
  };
}

export function toggleCandidateOptionInPlan(
  plan: EditableAiPlanState,
  candidate: CandidatePlaceItem,
  targetDayIndex: number,
  stamp = Date.now(),
): { plan: EditableAiPlanState; action: 'selected' | 'unselected' } {
  const matched = findMatchingCandidateActivity(plan.days, candidate);

  if (matched) {
    const nextSelected = !matched.activity.selected;
    const targetDay = plan.days.find((d) => d.dayIndex === targetDayIndex);
    if (nextSelected && targetDay && matched.dayIndex !== targetDay.dayIndex) {
      const selectedInTarget = targetDay.activities.filter((a) => a.selected);
      const lastEndMin = selectedInTarget.reduce((maxMin, act) => {
        const end = parseClock(act.timeEnd);
        return end !== null && end > maxMin ? end : maxMin;
      }, 8 * 60);
      const actStart = parseClock(matched.activity.timeStart);
      const actEnd = parseClock(matched.activity.timeEnd);
      const duration =
        actStart !== null && actEnd !== null && actEnd > actStart
          ? Math.min(240, Math.max(30, actEnd - actStart))
          : 90;
      const startMin =
        selectedInTarget.length === 0 && actStart !== null
          ? Math.min(20 * 60, actStart)
          : Math.min(20 * 60, lastEndMin + (selectedInTarget.length > 0 ? 20 : 0));
      const endMin = Math.min(23 * 60 + 59, startMin + duration);
      const movedActivity: EditableAiActivity = {
        ...matched.activity,
        timeStart: formatClock(startMin),
        timeEnd: formatClock(endMin),
        selected: true,
        sourceCandidateId: candidate.id,
      };
      const nextDays = plan.days.map((day) => {
        if (day.dayIndex === matched.dayIndex) {
          return {
            ...day,
            activities: day.activities.filter((act) => act.id !== matched.activity.id),
          };
        }
        if (day.dayIndex === targetDay.dayIndex) {
          return {
            ...day,
            activities: [...day.activities, movedActivity].sort((a, b) =>
              a.timeStart.localeCompare(b.timeStart),
            ),
          };
        }
        return day;
      });
      return {
        plan: { ...plan, days: nextDays },
        action: 'selected',
      };
    }

    const nextDays = plan.days.map((day) => {
      if (day.dayIndex !== matched.dayIndex) return day;
      return {
        ...day,
        activities: day.activities.map((act) =>
          act.id === matched.activity.id
            ? { ...act, selected: nextSelected, sourceCandidateId: candidate.id }
            : act,
        ),
      };
    });
    return {
      plan: { ...plan, days: nextDays },
      action: nextSelected ? 'selected' : 'unselected',
    };
  }

  const targetDay = plan.days.find((d) => d.dayIndex === targetDayIndex) || plan.days[0];
  if (!targetDay) return { plan, action: 'selected' };
  const newActivity = buildNewActivityFromCandidate(candidate, targetDay, stamp);

  return {
    plan: {
      ...plan,
      days: plan.days.map((day) =>
        day.dayIndex === targetDay.dayIndex
          ? {
              ...day,
              activities: [...day.activities, newActivity].sort((a, b) =>
                a.timeStart.localeCompare(b.timeStart),
              ),
            }
          : day,
      ),
    },
    action: 'selected',
  };
}

export function changeCandidateOptionDayInPlan(
  plan: EditableAiPlanState,
  candidate: CandidatePlaceItem,
  targetDayIndex: number,
): EditableAiPlanState {
  const matched = findMatchingCandidateActivity(plan.days, candidate);
  if (!matched || matched.dayIndex === targetDayIndex) return plan;

  const destinationDay = plan.days.find((d) => d.dayIndex === targetDayIndex);
  if (!destinationDay) return plan;

  const movedActivity: EditableAiActivity = {
    ...matched.activity,
    sourceCandidateId: candidate.id,
    selected: true,
  };

  return {
    ...plan,
    days: plan.days.map((day) => {
      if (day.dayIndex === matched.dayIndex) {
        return {
          ...day,
          activities: day.activities.filter((act) => act.id !== matched.activity.id),
        };
      }
      if (day.dayIndex === targetDayIndex) {
        return {
          ...day,
          activities: [...day.activities, movedActivity].sort((a, b) =>
            a.timeStart.localeCompare(b.timeStart),
          ),
        };
      }
      return day;
    }),
  };
}

/**
 * Tối ưu thứ tự các hoạt động ĐANG ĐƯỢC CHỌN trong 1 ngày bằng TSPTW Solver
 * (Exact DP kèm Time Windows cho <= 10 điểm hoặc ILS cho > 10 điểm) kết hợp kiểm tra khả thi `validateDayScheduleLayout`,
 * giữ nguyên các hoạt động đang bị bỏ chọn ở cuối danh sách để người dùng có thể tick chọn lại bất kỳ lúc nào.
 */
export function optimizeEditableDayWithTsp(
  day: EditableAiDay,
  options: {
    algorithm?: RoutingAlgorithmId;
    rules?: ScheduleRules;
    matrix?: TravelMatrix | null;
  } = {},
): {
  day: EditableAiDay;
  savedKm: number;
  changedOrder: boolean;
  validation: DayValidationReport;
} {
  const rules = options.rules ?? parseRules(null);
  const selected = day.activities.filter((a) => a.selected);
  const unselected = day.activities.filter((a) => !a.selected);
  if (selected.length < 2) {
    return {
      day,
      savedKm: 0,
      changedOrder: false,
      validation: validateDayScheduleLayout(selected, [], rules, createMatrixLookup(options.matrix, rules)),
    };
  }

  const daySchedule: DaySchedule = {
    dayIndex: day.dayIndex,
    dateLabel: day.dateLabel,
    dayName: day.dayName,
    dateNum: day.dateNum,
    fullDate: day.fullDate,
    confirmedCount: selected.length,
    pendingCount: 0,
    dispatcherNote: day.dispatcherNote,
    activities: selected,
  };

  const solved = solveDayScheduleOptimal(daySchedule, {
    rules,
    matrix: options.matrix ?? null,
    algorithm: options.algorithm ?? 'exact_dp',
    keepCompletedAnchored: false,
    respectOriginalStartWhenLater: false,
  });

  const selectedMap = new Map(selected.map((a) => [a.id, a]));
  const reorderedSelected: EditableAiActivity[] = solved.updatedDay.activities.map((act) => ({
    ...(selectedMap.get(act.id) || act),
    ...act,
    selected: true,
  }));
  const outboundLegs = selected.filter((act) => act.routeLeg === 'outbound');
  const returnLegs = selected.filter((act) => act.routeLeg === 'return');
  const reorderedWithoutRouteLegs = reorderedSelected.filter((act) => !act.routeLeg);
  const finalSelected = [...outboundLegs, ...reorderedWithoutRouteLegs, ...returnLegs];
  const validation = validateDayScheduleLayout(
    finalSelected,
    [],
    rules,
    createMatrixLookup(options.matrix, rules),
  );

  return {
    day: {
      ...day,
      activities: [...finalSelected, ...unselected],
    },
    savedKm: solved.savedKm,
    changedOrder:
      selected.map((act) => act.id).join('|') !== finalSelected.map((act) => act.id).join('|'),
    validation,
  };
}

export function validateEditablePlanDays(
  days: readonly EditableAiDay[],
  rules: ScheduleRules = parseRules(null),
  matrix?: TravelMatrix | null,
): {
  byDay: Record<number, DayValidationReport>;
  totalErrors: number;
  totalWarnings: number;
} {
  const lookup = createMatrixLookup(matrix, rules);
  const byDay: Record<number, DayValidationReport> = {};
  let totalErrors = 0;
  let totalWarnings = 0;

  for (const day of days) {
    const selected = day.activities.filter((a) => a.selected);
    const report = validateDayScheduleLayout(selected, [], rules, lookup);
    byDay[day.dayIndex] = report;
    totalErrors += report.errorCount;
    totalWarnings += report.warningCount;
  }

  return { byDay, totalErrors, totalWarnings };
}

/**
 * Tính tổng quãng đường (km) toàn tuyến `origin -> các điểm đang chọn -> destination`
 * sử dụng chung `buildAIPlanWaypoints` và `TravelMatrix` (OSRM Table hoặc ROAD_FACTOR = 1.3),
 * giúp tổng km khi xem trước, sau khi chạy Knapsack + TSPTW Exact DP và khi lưu vào LiveRouteMap luôn đồng nhất.
 */
export function computeEditablePlanRouteKm(params: {
  origin: string;
  destination: string;
  days: readonly EditableAiDay[];
  originCoordinates?: { lat: number; lng: number } | null;
  destinationCoordinates?: { lat: number; lng: number } | null;
  matrix?: TravelMatrix | null;
  rules?: ScheduleRules;
  fallbackKm?: number;
}): number {
  const orderedDays = [...params.days].sort((a, b) => a.dayIndex - b.dayIndex);
  const selectedActivities = orderedDays.flatMap((day) =>
    day.activities
      .filter((a) => a.selected)
      .sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || '')),
  );

  const waypoints = buildAIPlanWaypoints(params.origin, params.destination, selectedActivities, {
    origin: params.originCoordinates ?? lookupCoordinates(params.origin),
    destination: params.destinationCoordinates ?? lookupCoordinates(params.destination),
  });

  const located = waypoints.filter(
    (wp): wp is Waypoint & { lat: number; lng: number } =>
      typeof wp.lat === 'number' &&
      typeof wp.lng === 'number' &&
      Number.isFinite(wp.lat) &&
      Number.isFinite(wp.lng) &&
      (Math.abs(wp.lat) > 0.0001 || Math.abs(wp.lng) > 0.0001),
  );

  if (located.length < 2) {
    return Math.max(0, Math.round(params.fallbackKm ?? Math.max(1, orderedDays.length) * 80));
  }

  const lookup = createMatrixLookup(params.matrix, params.rules ?? parseRules(null));
  let sumKm = 0;
  for (let i = 1; i < located.length; i += 1) {
    const leg = lookup(located[i - 1], located[i]);
    sumKm += leg ? leg.distanceKm : estimateRoadDistanceKm(located[i - 1], located[i]);
  }

  return sumKm > 0
    ? Math.round(sumKm)
    : Math.max(0, Math.round(params.fallbackKm ?? Math.max(1, orderedDays.length) * 80));
}

/**
 * Kết nối trực tiếp bài toán cắt giảm ngân sách tối thiểu thiệt hại (0-1 Knapsack Min-Loss)
 * vào màn hình xem trước tạo chuyến AI khi người dùng chọn vượt ngân sách ban đầu.
 */
export function computeAiPreviewMinLossCut(params: {
  targetBudgetVnd: number;
  unitemizedBaseCostVnd: number;
  days: readonly EditableAiDay[];
  origin: string;
  destination: string;
  vehicle: string;
}): BudgetCutOptimizationResult | null {
  const cleanTarget = Number.isFinite(params.targetBudgetVnd) && params.targetBudgetVnd > 0
    ? Math.round(params.targetBudgetVnd)
    : 0;
  if (cleanTarget <= 0) return null;

  const selectedCostVnd = params.days.reduce(
    (sum, d) =>
      sum + d.activities.filter((a) => a.selected).reduce((s, a) => s + Math.max(0, Math.round(a.cost || 0)), 0),
    0,
  );
  const estimatedTotalVnd = selectedCostVnd + Math.max(0, Math.round(params.unitemizedBaseCostVnd));
  if (estimatedTotalVnd <= cleanTarget) return null;

  const effectiveActivityBudget = Math.max(1, cleanTarget - Math.max(0, Math.round(params.unitemizedBaseCostVnd)));
  const syntheticTrip: TripData = {
    id: 'preview-budget-cut',
    code: 'PREVIEW',
    title: 'Preview',
    status: 'Chuẩn bị',
    dates: '',
    origin: params.origin,
    originFull: params.origin,
    destination: params.destination,
    destinationFull: params.destination,
    destinationsCount: 0,
    totalKm: 0,
    vehicle: params.vehicle,
    currentDay: 1,
    totalDays: params.days.length,
    totalActivities: 0,
    confirmedActivities: 0,
    pendingActivities: 0,
    budgetTotal: effectiveActivityBudget,
    budgetUsed: selectedCostVnd,
    budgetRemaining: effectiveActivityBudget - selectedCostVnd,
    budgetUsedPercent: 0,
    membersOnline: 1,
    membersTotal: 1,
    membersStatus: '',
    weather: { temp: 0, description: '', rainProb: '', rainProbTime: '' },
    telematics: { from: params.origin, to: params.destination, vehicleType: params.vehicle, driver: '', driverPhone: '', passengerCount: 1 },
    waypoints: [],
    alerts: [],
    aiSuggestions: [],
    aiSavingsEstimate: '',
    aiConfidence: '',
    members: [],
    days: params.days.map((d) => ({
      dayIndex: d.dayIndex,
      dateLabel: d.dateLabel,
      dayName: d.dayName,
      dateNum: d.dateNum,
      fullDate: d.fullDate,
      confirmedCount: 0,
      pendingCount: 0,
      dispatcherNote: d.dispatcherNote,
      activities: d.activities
        .filter((a) => a.selected)
        .map(({ selected: _s, openHours: _oh, sourceCandidateId: _src, ...act }) => act),
    })),
  };

  return solveMinimumLossBudgetCut(syntheticTrip, effectiveActivityBudget);
}

export type CandidateSpatialStatus = 'on_route' | 'central' | 'nearby' | 'far' | 'unlocated';

export interface CandidateSpatialInfo {
  status: CandidateSpatialStatus;
  label: string;
  detailLabel: string;
  distanceToRouteKm: number | null;
  distanceToCenterKm: number | null;
}

function pointToSegmentDistanceKm(
  point: { lat: number; lng: number },
  segA: { lat: number; lng: number },
  segB: { lat: number; lng: number },
): number {
  const meanLatRad = (((segA.lat + segB.lat + point.lat) / 3) * Math.PI) / 180;
  const cosLat = Math.max(0.2, Math.cos(meanLatRad));
  const ax = segA.lng * cosLat;
  const ay = segA.lat;
  const bx = segB.lng * cosLat;
  const by = segB.lat;
  const px = point.lng * cosLat;
  const py = point.lat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    return haversineDistanceKm(point, segA);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const proj = {
    lat: segA.lat + t * (segB.lat - segA.lat),
    lng: segA.lng + t * (segB.lng - segA.lng),
  };
  return haversineDistanceKm(point, proj);
}

/**
 * Phân loại vị trí không gian của từng địa điểm gợi ý:
 * - "Tiện đường": nằm sát hành lang tuyến đi (<= 3.5 km từ đoạn tuyến hoặc được đánh dấu onRoute)
 * - "Trung tâm": nằm trong bán kính <= 4.5 km quanh tâm điểm đến
 * - "Lân cận": bán kính <= 15 km quanh trung tâm hoặc <= 10 km từ tuyến
 * - "Xa trung tâm": > 15 km
 */
export function computeCandidateSpatialProximity(params: {
  candidate: Pick<CandidatePlaceItem, 'coordinates' | 'onRoute'>;
  routePoints: ReadonlyArray<{ lat: number; lng: number }>;
  centerPoint?: { lat: number; lng: number } | null;
}): CandidateSpatialInfo {
  const { candidate, routePoints, centerPoint } = params;
  const coords = candidate.coordinates;

  if (!coords || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) {
    if (candidate.onRoute) {
      return {
        status: 'on_route',
        label: 'Tiện đường',
        detailLabel: 'Trên hành lang tuyến',
        distanceToRouteKm: null,
        distanceToCenterKm: null,
      };
    }
    return {
      status: 'unlocated',
      label: 'Chưa rõ tọa độ',
      detailLabel: 'Theo khu vực gợi ý',
      distanceToRouteKm: null,
      distanceToCenterKm: null,
    };
  }

  const distanceToCenterKm =
    centerPoint && Number.isFinite(centerPoint.lat) && Number.isFinite(centerPoint.lng)
      ? Number(haversineDistanceKm(coords, centerPoint).toFixed(1))
      : null;

  let minRouteKm: number | null = null;
  if (routePoints.length >= 2) {
    let best = Infinity;
    for (let i = 1; i < routePoints.length; i += 1) {
      const dist = pointToSegmentDistanceKm(coords, routePoints[i - 1], routePoints[i]);
      if (dist < best) best = dist;
    }
    if (Number.isFinite(best)) {
      minRouteKm = Number(best.toFixed(1));
    }
  } else if (routePoints.length === 1) {
    minRouteKm = Number(haversineDistanceKm(coords, routePoints[0]).toFixed(1));
  }

  // Nếu nằm ngay sát trung tâm điểm đến (<= 2.5 km), ưu tiên nhãn "Trung tâm"
  // trừ khi candidate thực sự là trạm/điểm dừng dọc tuyến ở ngoài điểm đến
  if (distanceToCenterKm !== null && distanceToCenterKm <= 2.5 && !candidate.onRoute) {
    return {
      status: 'central',
      label: 'Trung tâm',
      detailLabel: distanceToCenterKm <= 0.4 ? 'Ngay trung tâm' : `Cách tâm ${distanceToCenterKm} km`,
      distanceToRouteKm: minRouteKm,
      distanceToCenterKm,
    };
  }

  if (candidate.onRoute || (minRouteKm !== null && minRouteKm <= 3.5 && (distanceToCenterKm === null || distanceToCenterKm > 2.5))) {
    return {
      status: 'on_route',
      label: 'Tiện đường',
      detailLabel:
        minRouteKm !== null && minRouteKm > 0.3
          ? `Cách tuyến ${minRouteKm} km`
          : 'Ngay trên tuyến',
      distanceToRouteKm: minRouteKm,
      distanceToCenterKm,
    };
  }

  if (distanceToCenterKm !== null && distanceToCenterKm <= 4.5) {
    return {
      status: 'central',
      label: 'Trung tâm',
      detailLabel: `Cách tâm ${distanceToCenterKm} km`,
      distanceToRouteKm: minRouteKm,
      distanceToCenterKm,
    };
  }

  if (
    (distanceToCenterKm !== null && distanceToCenterKm <= 15) ||
    (minRouteKm !== null && minRouteKm <= 10)
  ) {
    const refKm =
      minRouteKm !== null && (distanceToCenterKm === null || minRouteKm < distanceToCenterKm)
        ? `Cách tuyến ${minRouteKm} km`
        : `Cách tâm ${distanceToCenterKm} km`;
    return {
      status: 'nearby',
      label: 'Gần tuyến / tâm',
      detailLabel: refKm,
      distanceToRouteKm: minRouteKm,
      distanceToCenterKm,
    };
  }

  return {
    status: 'far',
    label: 'Khu vực ngoài tâm',
    detailLabel:
      distanceToCenterKm !== null
        ? `Cách tâm ${distanceToCenterKm} km`
        : minRouteKm !== null
          ? `Cách tuyến ${minRouteKm} km`
          : 'Xa trung tâm',
    distanceToRouteKm: minRouteKm,
    distanceToCenterKm,
  };
}



