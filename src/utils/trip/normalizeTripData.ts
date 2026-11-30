import { Activity, DaySchedule, TripData, Waypoint, TripMember, OperationalAlert, AISuggestion, ExpenseInvoice, RouteStopWeather } from '../../types/travel';
import { isLegacyHashedCoordinate } from '../route/vietnamGeo';
import {
  countPassengerMembers,
  getMemberInitials,
  isValidJoinCodeFormat,
  normalizeJoinCode,
  normalizeJoinCodeExpiresAt,
} from './tripJoinHelpers';

function createEmptyTripTemplate(overrides?: { id?: string; isSummary?: boolean }): TripData {
  return {
    id: overrides?.id?.trim() ? overrides.id.trim().slice(0, 128) : `trip-${Date.now()}`,
    ...(overrides?.isSummary ? { isSummary: true } : {}),
    code: 'VN-TOUR',
    title: 'Chuyến đi mới',
    status: 'Chuẩn bị',
    dates: '',
    origin: '',
    originFull: '',
    destination: '',
    destinationFull: '',
    destinationsCount: 0,
    totalKm: 0,
    vehicle: 'Xe du lịch',
    currentDay: 1,
    totalDays: 1,
    totalActivities: 0,
    confirmedActivities: 0,
    pendingActivities: 0,
    budgetTotal: 0,
    budgetUsed: 0,
    budgetRemaining: 0,
    budgetUsedPercent: 0,
    membersOnline: 0,
    membersTotal: 0,
    membersStatus: 'Chưa điểm danh',
    weather: { temp: 0, description: '', rainProb: '', rainProbTime: '' },
    telematics: {
      from: '',
      to: '',
      vehicleType: 'Xe du lịch',
      driver: 'Chưa phân công',
      driverPhone: '',
      passengerCount: 0,
    },
    waypoints: [],
    alerts: [],
    aiSuggestions: [],
    aiSavingsEstimate: '0 ₫',
    aiConfidence: '',
    members: [],
    days: [],
  };
}

export const MAX_INVOICES_PER_TRIP = 100;

function normalizeCoverImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

const VALID_STATUSES: Activity['status'][] = ['Hoàn tất', 'Đang diễn ra', 'Cần xử lý', 'Đã xác nhận', 'Chờ duyệt'];
const VALID_TYPES: Activity['type'][] = ['transport', 'meal', 'sightseeing', 'hotel', 'checkin', 'briefing'];

function normalizeMember(raw: unknown, idx: number): TripMember {
  const m = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = typeof m.name === 'string' && m.name.trim() ? m.name.trim().slice(0, 120) : `Thành viên ${idx + 1}`;
  const avatar = typeof m.avatar === 'string' && m.avatar.trim() ? m.avatar.trim().slice(0, 8) : getMemberInitials(name);
  const role = typeof m.role === 'string' && m.role.trim() ? m.role.trim().slice(0, 60) : 'Khách du lịch';
  const phone = typeof m.phone === 'string' ? m.phone.trim().slice(0, 30) : '';
  const memberType = m.memberType === 'account' || m.memberType === 'guest' || m.memberType === 'manual'
    ? m.memberType
    : undefined;
  const status =
    m.status === 'online' || m.status === 'busy' || m.status === 'offline'
      ? (memberType === 'guest' ? 'offline' : m.status)
      : (memberType === 'guest' || memberType === 'manual' ? 'offline' : 'online');
  const attendanceStatus =
    m.attendanceStatus === 'Có mặt' || m.attendanceStatus === 'Vắng mặt' || m.attendanceStatus === 'Chưa điểm danh'
      ? m.attendanceStatus
      : undefined;

  const member: TripMember = {
    id: typeof m.id === 'string' && m.id.trim() ? m.id.trim().slice(0, 128) : `member-${idx + 1}`,
    name,
    avatar,
    role,
    phone,
    status,
    ...(attendanceStatus ? { attendanceStatus } : {}),
    ...(typeof m.specialPreference === 'string' && m.specialPreference.trim()
      ? { specialPreference: m.specialPreference.trim().slice(0, 200) }
      : {}),
    ...(typeof m.uid === 'string' && m.uid.trim() ? { uid: m.uid.trim().slice(0, 128) } : {}),
    ...(memberType ? { memberType } : {}),
    ...(typeof m.invitedByUid === 'string' && m.invitedByUid.trim() ? { invitedByUid: m.invitedByUid.trim().slice(0, 128) } : {}),
    ...(typeof m.invitedByName === 'string' && m.invitedByName.trim() ? { invitedByName: m.invitedByName.trim().slice(0, 120) } : {}),
  };
  return member;
}

function normalizeActivity(raw: unknown, idx: number, dayIdx: number): Activity {
  const isObject = raw && typeof raw === 'object';
  const item = (isObject ? raw : {}) as Record<string, unknown>;

  const rawId = typeof item.id === 'string' ? item.id.trim() : '';
  const id = rawId.length > 0 ? rawId.slice(0, 128) : `act-${dayIdx}-${idx + 1}`;

  const rawTitle = typeof item.title === 'string' ? item.title.trim() : '';
  const title = rawTitle.length > 0 ? rawTitle.slice(0, 200) : `Hoạt động ${idx + 1}`;

  const rawStart = typeof item.timeStart === 'string' ? item.timeStart.trim() : '';
  const rawEnd = typeof item.timeEnd === 'string' ? item.timeEnd.trim() : '';
  const hasValidStart = isValidClock(rawStart);
  const hasValidEnd = isValidClock(rawEnd);
  const startMinutes = hasValidStart ? clockToMinutes(rawStart) : null;
  const endMinutes = hasValidEnd ? clockToMinutes(rawEnd) : null;
  const hasValidTimeRange =
    startMinutes !== null && endMinutes !== null && endMinutes > startMinutes;
  const timeStart = hasValidTimeRange ? rawStart : '08:00';
  const timeEnd = hasValidTimeRange ? rawEnd : '09:30';

  const location = typeof item.location === 'string'
    ? item.location.trim().slice(0, 200)
    : '';

  const hasValidStatus = typeof item.status === 'string' && VALID_STATUSES.includes(item.status as Activity['status']);
  // If activity was corrupted or lacked required fields, set status to 'Chờ duyệt' for human dispatcher review
  const isCorrupted = !isObject || rawTitle.length === 0 || !hasValidTimeRange || !hasValidStatus;
  const status: Activity['status'] = isCorrupted
    ? 'Chờ duyệt'
    : (item.status as Activity['status']);

  const type = VALID_TYPES.includes(item.type as Activity['type'])
    ? (item.type as Activity['type'])
    : 'sightseeing';

  const details = typeof item.details === 'string'
    ? item.details.trim().slice(0, 500)
    : '';

  const cost = typeof item.cost === 'number' && Number.isFinite(item.cost) && item.cost >= 0
    ? item.cost
    : 0;

  const res: Activity = {
    id,
    timeStart,
    timeEnd,
    title,
    location,
    status,
    type,
    details,
    cost,
  };

  if (typeof item.highlight === 'boolean') res.highlight = item.highlight;
  if (typeof item.notes === 'string') res.notes = item.notes.slice(0, 300);
  if (
    item.previousStatus === 'Đã xác nhận' ||
    item.previousStatus === 'Cần xử lý' ||
    item.previousStatus === 'Chờ duyệt'
  ) {
    res.previousStatus = item.previousStatus;
  }
  if (item.coordinates && typeof item.coordinates === 'object') {
    const c = item.coordinates as { lat?: number; lng?: number };
    if (
      typeof c.lat === 'number' &&
      typeof c.lng === 'number' &&
      Number.isFinite(c.lat) &&
      Number.isFinite(c.lng) &&
      c.lat >= -90 &&
      c.lat <= 90 &&
      c.lng >= -180 &&
      c.lng <= 180 &&
      !isLegacyHashedCoordinate(location || title, c.lat, c.lng)
    ) {
      res.coordinates = { lat: c.lat, lng: c.lng };
    }
  }

  return res;
}

function clockToMinutes(value: string): number | null {
  const match = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function isValidClock(value: string): boolean {
  return clockToMinutes(value) !== null;
}

function normalizeWaypoint(raw: unknown, index: number): Waypoint | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const item = raw as Record<string, unknown>;
  const name = typeof item.name === 'string' ? item.name.trim().slice(0, 150) : '';
  if (!name) return null;

  const rawLat = item.lat;
  const rawLng = item.lng;
  const hasValidCoordinates =
    typeof rawLat === 'number' &&
    typeof rawLng === 'number' &&
    Number.isFinite(rawLat) &&
    Number.isFinite(rawLng) &&
    rawLat >= -90 &&
    rawLat <= 90 &&
    rawLng >= -180 &&
    rawLng <= 180 &&
    !isLegacyHashedCoordinate(name, rawLat, rawLng);

  const waypoint: Waypoint = {
    id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 128) : `wp-${index + 1}`,
    code: typeof item.code === 'string' && item.code.trim() ? item.code.trim().slice(0, 30) : String(index + 1).padStart(2, '0'),
    name,
    status: item.status === 'completed' || item.status === 'current' || item.status === 'pending'
      ? item.status
      : 'pending',
    lat: hasValidCoordinates ? rawLat : 0,
    lng: hasValidCoordinates ? rawLng : 0,
    xPercent: typeof item.xPercent === 'number' && Number.isFinite(item.xPercent)
      ? Math.min(100, Math.max(0, item.xPercent))
      : 50,
    yPercent: typeof item.yPercent === 'number' && Number.isFinite(item.yPercent)
      ? Math.min(100, Math.max(0, item.yPercent))
      : 50,
  };

  for (const key of ['arrivalTime', 'departureTime', 'category', 'categoryLabel', 'openHours', 'ticketPrice', 'description'] as const) {
    const value = item[key];
    if (typeof value === 'string' && value.trim()) waypoint[key] = value.trim().slice(0, 300);
  }
  if (typeof item.isHidden === 'boolean') waypoint.isHidden = item.isHidden;
  if (typeof item.isCustom === 'boolean') waypoint.isCustom = item.isCustom;

  return waypoint;
}

const MAX_DAYS = 30;
const MAX_ACTIVITIES_PER_DAY = 50;

export function normalizeTripData(value: unknown): TripData {
  if (!value || typeof value !== 'object') return createEmptyTripTemplate();

  const candidate = value as Record<string, unknown>;
  const dayNamesCycle = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

  // Giới hạn tối đa 30 ngày
  const rawDays = Array.isArray(candidate.days) ? candidate.days.slice(0, MAX_DAYS) : [];

  const days: DaySchedule[] = rawDays.map((dayRaw, idx) => {
    const day = (dayRaw && typeof dayRaw === 'object' ? dayRaw : {}) as Record<string, unknown>;
    const dayIndex = typeof day.dayIndex === 'number' && day.dayIndex > 0 ? day.dayIndex : idx + 1;
    const fallbackDayName = dayNamesCycle[(dayIndex - 1) % 7];
    const dayName = typeof day.dayName === 'string' && day.dayName.trim() ? day.dayName.trim() : fallbackDayName;
    const dateNum = typeof day.dateNum === 'number' ? day.dateNum : dayIndex;
    const fullDate = typeof day.fullDate === 'string' && day.fullDate.trim() ? day.fullDate.trim() : `Ngày ${dayIndex}`;
    const dateLabel = typeof day.dateLabel === 'string' && day.dateLabel.trim() ? day.dateLabel.trim() : `${dayName} ${dateNum}`;

    // Chuẩn hóa và sửa lỗi hoạt động (tối đa 50 hoạt động/ngày), không xóa mất hoạt động
    const rawActs = Array.isArray(day.activities) ? day.activities.slice(0, MAX_ACTIVITIES_PER_DAY) : [];
    const activities: Activity[] = rawActs.map((actRaw, actIdx) => normalizeActivity(actRaw, actIdx, dayIndex));

    const confirmedCount = activities.filter((a) => a.status === 'Hoàn tất' || a.status === 'Đã xác nhận').length;
    const pendingCount = activities.filter((a) => a.status === 'Cần xử lý' || a.status === 'Đang diễn ra' || a.status === 'Chờ duyệt').length;

    return {
      dayIndex,
      dayName,
      dateNum,
      fullDate,
      dateLabel,
      dispatcherNote: typeof day.dispatcherNote === 'string' ? day.dispatcherNote.slice(0, 500) : '',
      activities,
      confirmedCount,
      pendingCount,
      hasWarning: Boolean(day.hasWarning),
    };
  });

  const allActivities = days.flatMap((d) => d.activities);
  const totalActs = allActivities.length;
  const confirmedActs = allActivities.filter((a) => a.status === 'Hoàn tất' || a.status === 'Đã xác nhận').length;
  const pendingActs = allActivities.filter((a) => a.status === 'Cần xử lý' || a.status === 'Đang diễn ra' || a.status === 'Chờ duyệt').length;

  const totalDays = typeof candidate.totalDays === 'number' && candidate.totalDays > 0
    ? Math.min(candidate.totalDays, MAX_DAYS)
    : Math.max(days.length, 1);

  const safeCurrentDay = typeof candidate.currentDay === 'number' && days.some((d) => d.dayIndex === candidate.currentDay)
    ? candidate.currentDay
    : (days[0]?.dayIndex ?? 1);

  // Không mượn dữ liệu mẫu của initialTripData khi candidate thiếu budget/members/waypoints/alerts
  const budgetTotal = typeof candidate.budgetTotal === 'number' && Number.isFinite(candidate.budgetTotal) && candidate.budgetTotal >= 0
    ? candidate.budgetTotal
    : 0;

  const budgetUsed = typeof candidate.budgetUsed === 'number' && Number.isFinite(candidate.budgetUsed) && candidate.budgetUsed >= 0
    ? candidate.budgetUsed
    : 0;

  const budgetRemaining = Math.max(0, budgetTotal - budgetUsed);
  const budgetUsedPercent = budgetTotal > 0 ? Math.min(100, Math.round((budgetUsed / budgetTotal) * 100)) : 0;

  const id = typeof candidate.id === 'string' && candidate.id.trim()
    ? candidate.id.trim().slice(0, 128)
    : `trip-${Date.now()}`;

  const code = typeof candidate.code === 'string' && candidate.code.trim()
    ? candidate.code.trim().slice(0, 64)
    : 'VN-TOUR';

  const title = typeof candidate.title === 'string' && candidate.title.trim()
    ? candidate.title.trim().slice(0, 200)
    : 'Chuyến đi mới';

  const status = candidate.status === 'Chuẩn bị' || candidate.status === 'Hoàn thành'
    ? candidate.status
    : 'Đang vận hành';

  const dates = typeof candidate.dates === 'string' ? candidate.dates.slice(0, 100) : '';
  const origin = typeof candidate.origin === 'string' ? candidate.origin.slice(0, 10) : '';
  const originFull = typeof candidate.originFull === 'string' ? candidate.originFull.slice(0, 150) : '';
  const destination = typeof candidate.destination === 'string' ? candidate.destination.slice(0, 10) : '';
  const destinationFull = typeof candidate.destinationFull === 'string' ? candidate.destinationFull.slice(0, 150) : '';
  const coverImageUrl = normalizeCoverImageUrl(candidate.coverImageUrl);
  const destinationsCount = typeof candidate.destinationsCount === 'number' ? candidate.destinationsCount : 0;
  const totalKm = typeof candidate.totalKm === 'number' ? candidate.totalKm : 0;
  const vehicle = typeof candidate.vehicle === 'string' ? candidate.vehicle.slice(0, 100) : 'Xe du lịch';

  const members: TripMember[] = Array.isArray(candidate.members)
    ? candidate.members.slice(0, 100).map((m, idx) => normalizeMember(m, idx))
    : [];

  const normalizedJoinCode = normalizeJoinCode(candidate.joinCode);
  const joinCode = isValidJoinCodeFormat(normalizedJoinCode) ? normalizedJoinCode : undefined;
  const joinCodeEnabled = typeof candidate.joinCodeEnabled === 'boolean' ? candidate.joinCodeEnabled : true;
  const joinCodeExpiresAt = normalizeJoinCodeExpiresAt(candidate.joinCodeExpiresAt);
  const participantUids = Array.isArray(candidate.participantUids)
    ? Array.from(
        new Set(
          candidate.participantUids
            .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
            .map((u) => u.trim().slice(0, 128)),
        ),
      ).slice(0, 100)
    : [];

  const membersTotal = typeof candidate.membersTotal === 'number' ? candidate.membersTotal : members.length;
  const membersOnline = typeof candidate.membersOnline === 'number' ? candidate.membersOnline : 0;
  const membersStatus = typeof candidate.membersStatus === 'string' ? candidate.membersStatus.slice(0, 100) : 'Chưa điểm danh';

  // Bảo toàn dữ liệu thời tiết và metadata dùng chung của LiveRouteMap.
  const rawWeather = candidate.weather && typeof candidate.weather === 'object'
    ? (candidate.weather as Record<string, unknown>)
    : null;

  const stopForecasts: RouteStopWeather[] = Array.isArray(rawWeather?.stopForecasts)
    ? rawWeather.stopForecasts
        .slice(0, 20)
        .flatMap((rawItem): RouteStopWeather[] => {
          if (!rawItem || typeof rawItem !== 'object') return [];
          const sf = rawItem as Record<string, unknown>;
          const stopId = typeof sf.stopId === 'string' ? sf.stopId.trim().slice(0, 128) : '';
          const stopName = typeof sf.stopName === 'string' ? sf.stopName.trim().slice(0, 150) : '';
          const lat = typeof sf.lat === 'number' && Number.isFinite(sf.lat) ? sf.lat : NaN;
          const lng = typeof sf.lng === 'number' && Number.isFinite(sf.lng) ? sf.lng : NaN;
          const temp = typeof sf.temp === 'number' && Number.isFinite(sf.temp) ? sf.temp : NaN;
          if (
            !stopId ||
            !stopName ||
            Number.isNaN(lat) ||
            Number.isNaN(lng) ||
            lat < -90 ||
            lat > 90 ||
            lng < -180 ||
            lng > 180 ||
            Number.isNaN(temp)
          ) {
            return [];
          }
          return [{
            stopId,
            stopName,
            lat,
            lng,
            temp,
            description: typeof sf.description === 'string' ? sf.description.slice(0, 100) : '',
            rainProb: typeof sf.rainProb === 'string' ? sf.rainProb.slice(0, 20) : '',
            rainProbTime: typeof sf.rainProbTime === 'string' ? sf.rainProbTime.slice(0, 20) : '',
            ...(typeof sf.humidity === 'number' && Number.isFinite(sf.humidity) ? { humidity: sf.humidity } : {}),
            ...(typeof sf.windSpeed === 'string' ? { windSpeed: sf.windSpeed.slice(0, 30) } : {}),
            ...(typeof sf.weatherCode === 'number' && Number.isFinite(sf.weatherCode) ? { weatherCode: sf.weatherCode } : {}),
          }];
        })
    : [];

  const weather: TripData['weather'] = rawWeather
    ? {
        temp: typeof rawWeather.temp === 'number' && Number.isFinite(rawWeather.temp) ? rawWeather.temp : 0,
        description: typeof rawWeather.description === 'string' ? rawWeather.description.slice(0, 100) : '',
        rainProb: typeof rawWeather.rainProb === 'string' ? rawWeather.rainProb.slice(0, 20) : '',
        rainProbTime: typeof rawWeather.rainProbTime === 'string' ? rawWeather.rainProbTime.slice(0, 20) : '',
        ...(typeof rawWeather.humidity === 'number' && Number.isFinite(rawWeather.humidity) ? { humidity: rawWeather.humidity } : {}),
        ...(typeof rawWeather.windSpeed === 'string' ? { windSpeed: rawWeather.windSpeed.slice(0, 30) } : {}),
        ...(typeof rawWeather.isLive === 'boolean' ? { isLive: rawWeather.isLive } : {}),
        ...(typeof rawWeather.lastFetched === 'string' ? { lastFetched: rawWeather.lastFetched.slice(0, 50) } : {}),
        ...(typeof rawWeather.sharedAt === 'string' ? { sharedAt: rawWeather.sharedAt.slice(0, 40) } : {}),
        ...(typeof rawWeather.sharedRouteSignature === 'string'
          ? { sharedRouteSignature: rawWeather.sharedRouteSignature.slice(0, 80) }
          : {}),
        ...(stopForecasts.length > 0 ? { stopForecasts } : {}),
      }
    : {
        temp: 0,
        description: '',
        rainProb: '',
        rainProbTime: '',
      };

  // Bảo toàn các trường viễn thông / phương tiện (licensePlate, driverMemberId)
  const rawTelematics = candidate.telematics && typeof candidate.telematics === 'object'
    ? (candidate.telematics as Record<string, unknown>)
    : null;

  const gpsSource = rawTelematics?.gpsSource === 'gps' || rawTelematics?.gpsSource === 'manual' || rawTelematics?.gpsSource === 'route'
    ? rawTelematics.gpsSource
    : undefined;

  const defaultPassengerCount = countPassengerMembers(members);

  const telematics: TripData['telematics'] = rawTelematics
    ? {
        from: typeof rawTelematics.from === 'string' ? rawTelematics.from.slice(0, 150) : originFull,
        to: typeof rawTelematics.to === 'string' ? rawTelematics.to.slice(0, 150) : destinationFull,
        vehicleType: typeof rawTelematics.vehicleType === 'string' ? rawTelematics.vehicleType.slice(0, 100) : vehicle,
        driver: typeof rawTelematics.driver === 'string' ? rawTelematics.driver.slice(0, 100) : 'Chưa phân công',
        driverPhone: typeof rawTelematics.driverPhone === 'string' ? rawTelematics.driverPhone.slice(0, 30) : '',
        passengerCount: typeof rawTelematics.passengerCount === 'number' && Number.isFinite(rawTelematics.passengerCount)
          ? rawTelematics.passengerCount
          : defaultPassengerCount,
        ...(typeof rawTelematics.vehicleId === 'string' && rawTelematics.vehicleId.trim() ? { vehicleId: rawTelematics.vehicleId.trim().slice(0, 64) } : {}),
        ...(typeof rawTelematics.licensePlate === 'string' ? { licensePlate: rawTelematics.licensePlate.slice(0, 20) } : {}),
        ...(typeof rawTelematics.driverMemberId === 'string' ? { driverMemberId: rawTelematics.driverMemberId.slice(0, 128) } : {}),
        ...(typeof rawTelematics.currentLat === 'number' && Number.isFinite(rawTelematics.currentLat) && rawTelematics.currentLat >= -90 && rawTelematics.currentLat <= 90
          ? { currentLat: rawTelematics.currentLat }
          : {}),
        ...(typeof rawTelematics.currentLng === 'number' && Number.isFinite(rawTelematics.currentLng) && rawTelematics.currentLng >= -180 && rawTelematics.currentLng <= 180
          ? { currentLng: rawTelematics.currentLng }
          : {}),
        ...(typeof rawTelematics.gpsUpdatedAt === 'string' && rawTelematics.gpsUpdatedAt.trim() ? { gpsUpdatedAt: rawTelematics.gpsUpdatedAt.trim().slice(0, 64) } : {}),
        ...(gpsSource ? { gpsSource } : {}),
        ...(typeof rawTelematics.speedKmh === 'number' && Number.isFinite(rawTelematics.speedKmh) && rawTelematics.speedKmh >= 0
          ? { speedKmh: Math.round(rawTelematics.speedKmh) }
          : {}),
      }
    : {
        from: originFull,
        to: destinationFull,
        vehicleType: vehicle,
        driver: 'Chưa phân công',
        driverPhone: '',
        passengerCount: defaultPassengerCount,
      };

  const waypoints: Waypoint[] = Array.isArray(candidate.waypoints)
    ? candidate.waypoints
        .slice(0, 50)
        .flatMap((wp, index) => {
          const normalizedWaypoint = normalizeWaypoint(wp, index);
          return normalizedWaypoint ? [normalizedWaypoint] : [];
        })
    : [];

  const alerts: OperationalAlert[] = Array.isArray(candidate.alerts)
    ? (candidate.alerts as OperationalAlert[]).slice(0, 50)
    : [];

  const aiSuggestions: AISuggestion[] = Array.isArray(candidate.aiSuggestions)
    ? (candidate.aiSuggestions as AISuggestion[]).slice(0, 10)
    : [];

  const aiSavingsEstimate = typeof candidate.aiSavingsEstimate === 'string'
    ? candidate.aiSavingsEstimate.slice(0, 50)
    : '0 ₫';

  const aiConfidence = typeof candidate.aiConfidence === 'string'
    ? candidate.aiConfidence.slice(0, 20)
    : '';

  const version = typeof candidate.version === 'number' && Number.isInteger(candidate.version) && candidate.version > 0
    ? candidate.version
    : undefined;

  // Strict property set: NO unknown prototype or random fields can pollute Firestore
  const normalized: TripData = {
    id,
    ...(typeof candidate.ownerId === 'string' ? { ownerId: candidate.ownerId } : {}),
    ...(joinCode ? { joinCode } : {}),
    joinCodeEnabled,
    ...(joinCodeExpiresAt !== undefined ? { joinCodeExpiresAt } : {}),
    ...(participantUids.length > 0 ? { participantUids } : {}),
    code,
    title,
    status,
    dates,
    origin,
    originFull,
    destination,
    destinationFull,
    ...(coverImageUrl ? { coverImageUrl } : {}),
    destinationsCount,
    totalKm,
    vehicle,
    currentDay: safeCurrentDay,
    totalDays,
    totalActivities: totalActs,
    confirmedActivities: confirmedActs,
    pendingActivities: pendingActs,
    budgetTotal,
    budgetUsed,
    budgetRemaining,
    budgetUsedPercent,
    membersOnline,
    membersTotal,
    membersStatus,
    weather,
    telematics,
    waypoints,
    alerts,
    aiSuggestions,
    aiSavingsEstimate,
    aiConfidence,
    members,
    days,
    ...(typeof version === 'number' ? { version } : {}),
  };

  if (Array.isArray(candidate.invoices)) {
    const validCategories = new Set(['transport', 'hotel', 'meal', 'sightseeing', 'contingency']);
    normalized.invoices = candidate.invoices.slice(0, MAX_INVOICES_PER_TRIP).map((rawInv, idx) => {
      const inv = (rawInv && typeof rawInv === 'object' ? rawInv : {}) as Record<string, unknown>;
      const cat = typeof inv.category === 'string' && validCategories.has(inv.category)
        ? (inv.category as ExpenseInvoice['category'])
        : 'contingency';
      const item: ExpenseInvoice = {
        id: typeof inv.id === 'string' && inv.id.trim() ? inv.id.trim().slice(0, 128) : `inv-${idx + 1}`,
        title: typeof inv.title === 'string' && inv.title.trim() ? inv.title.trim().slice(0, 200) : 'Khoản chi',
        category: cat,
        amount: typeof inv.amount === 'number' && Number.isFinite(inv.amount) && inv.amount >= 0 ? inv.amount : 0,
        date: typeof inv.date === 'string' ? inv.date.slice(0, 40) : '',
      };
      if (typeof inv.linkedActivityId === 'string' && inv.linkedActivityId.trim()) {
        item.linkedActivityId = inv.linkedActivityId.trim().slice(0, 128);
      }
      if (typeof inv.paidByMemberId === 'string' && inv.paidByMemberId.trim()) {
        item.paidByMemberId = inv.paidByMemberId.trim().slice(0, 128);
      }
      if (Array.isArray(inv.splitBetweenMemberIds)) {
        const cleanSplits = inv.splitBetweenMemberIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim().slice(0, 128))
          .slice(0, 100);
        if (cleanSplits.length > 0) {
          item.splitBetweenMemberIds = Array.from(new Set(cleanSplits));
        }
      }
      if (typeof inv.vendor === 'string' && inv.vendor.trim()) item.vendor = inv.vendor.trim().slice(0, 150);
      if (typeof inv.invoiceNumber === 'string' && inv.invoiceNumber.trim()) item.invoiceNumber = inv.invoiceNumber.trim().slice(0, 80);
      if (typeof inv.dayIndex === 'number' && Number.isFinite(inv.dayIndex) && inv.dayIndex > 0) item.dayIndex = inv.dayIndex;
      if (typeof inv.note === 'string' && inv.note.trim()) item.note = inv.note.trim().slice(0, 300);
      if (typeof inv.receiptId === 'string' && /^[a-zA-Z0-9_-]{4,128}$/.test(inv.receiptId.trim())) {
        item.receiptId = inv.receiptId.trim();
      }
      if (typeof inv.receiptImage === 'string' && inv.receiptImage.startsWith('data:image/') && inv.receiptImage.length <= 260_000) {
        item.receiptImage = inv.receiptImage;
      }
      if (typeof inv.updatedAt === 'string' && inv.updatedAt.trim()) item.updatedAt = inv.updatedAt.trim().slice(0, 64);
      return item;
    });
  }

  if (candidate.customCategoryAllocations && typeof candidate.customCategoryAllocations === 'object') {
    const rawAlloc = candidate.customCategoryAllocations as Record<string, unknown>;
    const cleanAlloc: NonNullable<TripData['customCategoryAllocations']> = {};
    for (const key of ['transport', 'hotel', 'meal', 'sightseeing', 'contingency'] as const) {
      const val = rawAlloc[key];
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        cleanAlloc[key] = Math.round(val);
      }
    }
    if (Object.keys(cleanAlloc).length > 0) {
      normalized.customCategoryAllocations = cleanAlloc;
    }
  }

  return normalized;
}

export function normalizeTripSummary(value: unknown, fallbackId?: string): TripData {
  if (!value || typeof value !== 'object') {
    return createEmptyTripTemplate({ id: fallbackId, isSummary: true });
  }

  const candidate = value as Record<string, unknown>;
  const rawDays = Array.isArray(candidate.days) ? candidate.days : [];
  const rawActivitiesCount = rawDays.reduce((acc, day) => {
    const acts = day && typeof day === 'object' && Array.isArray((day as Record<string, unknown>).activities)
      ? ((day as Record<string, unknown>).activities as unknown[]).length
      : 0;
    return acc + acts;
  }, 0);

  const id = typeof candidate.id === 'string' && candidate.id.trim()
    ? candidate.id.trim().slice(0, 128)
    : (fallbackId ? fallbackId.trim().slice(0, 128) : `trip-${Date.now()}`);

  const code = typeof candidate.code === 'string' && candidate.code.trim()
    ? candidate.code.trim().slice(0, 64)
    : 'VN-TOUR';

  const title = typeof candidate.title === 'string' && candidate.title.trim()
    ? candidate.title.trim().slice(0, 200)
    : 'Chuyến đi mới';

  const status = candidate.status === 'Chuẩn bị' || candidate.status === 'Hoàn thành'
    ? candidate.status
    : 'Đang vận hành';

  const originFull = typeof candidate.originFull === 'string' ? candidate.originFull.slice(0, 150) : '';
  const destinationFull = typeof candidate.destinationFull === 'string' ? candidate.destinationFull.slice(0, 150) : '';
  const summaryCoverImageUrl = normalizeCoverImageUrl(candidate.coverImageUrl);
  const vehicle = typeof candidate.vehicle === 'string' ? candidate.vehicle.slice(0, 100) : 'Xe du lịch';

  const totalDays = typeof candidate.totalDays === 'number' && candidate.totalDays > 0
    ? Math.min(candidate.totalDays, MAX_DAYS)
    : Math.max(rawDays.length, 1);

  const totalActivities = typeof candidate.totalActivities === 'number' && candidate.totalActivities >= 0
    ? candidate.totalActivities
    : rawActivitiesCount;

  const confirmedActivities = typeof candidate.confirmedActivities === 'number' && candidate.confirmedActivities >= 0
    ? candidate.confirmedActivities
    : 0;

  const pendingActivities = typeof candidate.pendingActivities === 'number' && candidate.pendingActivities >= 0
    ? candidate.pendingActivities
    : Math.max(0, totalActivities - confirmedActivities);

  const budgetTotal = typeof candidate.budgetTotal === 'number' && Number.isFinite(candidate.budgetTotal) && candidate.budgetTotal >= 0
    ? candidate.budgetTotal
    : 0;

  const budgetUsed = typeof candidate.budgetUsed === 'number' && Number.isFinite(candidate.budgetUsed) && candidate.budgetUsed >= 0
    ? candidate.budgetUsed
    : 0;

  const budgetRemaining = typeof candidate.budgetRemaining === 'number' && Number.isFinite(candidate.budgetRemaining) && candidate.budgetRemaining >= 0
    ? candidate.budgetRemaining
    : Math.max(0, budgetTotal - budgetUsed);

  const budgetUsedPercent = typeof candidate.budgetUsedPercent === 'number' && Number.isFinite(candidate.budgetUsedPercent)
    ? Math.min(100, Math.max(0, Math.round(candidate.budgetUsedPercent)))
    : (budgetTotal > 0 ? Math.min(100, Math.round((budgetUsed / budgetTotal) * 100)) : 0);

  const membersTotal = typeof candidate.membersTotal === 'number' && candidate.membersTotal >= 0
    ? candidate.membersTotal
    : (Array.isArray(candidate.members) ? candidate.members.length : 0);

  const membersOnline = typeof candidate.membersOnline === 'number' && candidate.membersOnline >= 0
    ? candidate.membersOnline
    : 0;

  const rawTelematics = candidate.telematics && typeof candidate.telematics === 'object'
    ? (candidate.telematics as Record<string, unknown>)
    : null;

  const version = typeof candidate.version === 'number' && Number.isInteger(candidate.version) && candidate.version > 0
    ? candidate.version
    : undefined;

  const normalizedSummaryJoinCode = normalizeJoinCode(candidate.joinCode);
  const summaryJoinCode = isValidJoinCodeFormat(normalizedSummaryJoinCode) ? normalizedSummaryJoinCode : undefined;
  const summaryJoinCodeEnabled = typeof candidate.joinCodeEnabled === 'boolean' ? candidate.joinCodeEnabled : true;
  const summaryJoinCodeExpiresAt = normalizeJoinCodeExpiresAt(candidate.joinCodeExpiresAt);
  const summaryParticipantUids = Array.isArray(candidate.participantUids)
    ? Array.from(
        new Set(
          candidate.participantUids
            .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
            .map((u) => u.trim().slice(0, 128)),
        ),
      ).slice(0, 100)
    : [];

  return {
    id,
    isSummary: true,
    ...(typeof candidate.ownerId === 'string' ? { ownerId: candidate.ownerId } : {}),
    ...(summaryJoinCode ? { joinCode: summaryJoinCode } : {}),
    joinCodeEnabled: summaryJoinCodeEnabled,
    ...(summaryJoinCodeExpiresAt !== undefined ? { joinCodeExpiresAt: summaryJoinCodeExpiresAt } : {}),
    ...(summaryParticipantUids.length > 0 ? { participantUids: summaryParticipantUids } : {}),
    code,
    title,
    status,
    dates: typeof candidate.dates === 'string' ? candidate.dates.slice(0, 100) : '',
    origin: typeof candidate.origin === 'string' ? candidate.origin.slice(0, 10) : '',
    originFull,
    destination: typeof candidate.destination === 'string' ? candidate.destination.slice(0, 10) : '',
    destinationFull,
    ...(summaryCoverImageUrl ? { coverImageUrl: summaryCoverImageUrl } : {}),
    destinationsCount: typeof candidate.destinationsCount === 'number' ? candidate.destinationsCount : 0,
    totalKm: typeof candidate.totalKm === 'number' ? candidate.totalKm : 0,
    vehicle,
    currentDay: typeof candidate.currentDay === 'number' && candidate.currentDay > 0 ? candidate.currentDay : 1,
    totalDays,
    totalActivities,
    confirmedActivities,
    pendingActivities,
    budgetTotal,
    budgetUsed,
    budgetRemaining,
    budgetUsedPercent,
    membersOnline,
    membersTotal,
    membersStatus: typeof candidate.membersStatus === 'string' ? candidate.membersStatus.slice(0, 100) : 'Chưa điểm danh',
    weather: { temp: 0, description: '', rainProb: '', rainProbTime: '' },
    telematics: {
      from: typeof rawTelematics?.from === 'string' ? rawTelematics.from.slice(0, 150) : originFull,
      to: typeof rawTelematics?.to === 'string' ? rawTelematics.to.slice(0, 150) : destinationFull,
      vehicleType: typeof rawTelematics?.vehicleType === 'string' ? rawTelematics.vehicleType.slice(0, 100) : vehicle,
      driver: typeof rawTelematics?.driver === 'string' ? rawTelematics.driver.slice(0, 100) : 'Chưa phân công',
      driverPhone: '',
      passengerCount:
        typeof rawTelematics?.passengerCount === 'number' && Number.isFinite(rawTelematics.passengerCount)
          ? rawTelematics.passengerCount
          : membersTotal,
    },
    waypoints: [],
    alerts: [],
    aiSuggestions: [],
    aiSavingsEstimate: typeof candidate.aiSavingsEstimate === 'string' ? candidate.aiSavingsEstimate.slice(0, 50) : '0 ₫',
    aiConfidence: typeof candidate.aiConfidence === 'string' ? candidate.aiConfidence.slice(0, 20) : '',
    members: [],
    days: [],
    ...(typeof version === 'number' ? { version } : {}),
  };
}
