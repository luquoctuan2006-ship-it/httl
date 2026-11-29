import type { GuestTripData, TripData, TripMember } from '../../types/travel';
import { isBudgetAlert } from './budgetAlerts';

const JOIN_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const STAFF_ROLES: ReadonlySet<string> = new Set(['Trưởng đoàn', 'Hướng dẫn viên', 'Tài xế']);
export const MEMBER_ROLES = ['Khách du lịch', 'Khách VIP', 'Trưởng đoàn', 'Hướng dẫn viên', 'Tài xế'] as const;
export const MAX_GUEST_COMPANIONS_PER_PASSENGER = 10;
export const DEFAULT_JOIN_CODE_TTL_MINUTES = 1440; // 24 giờ mặc định
export const MAX_JOIN_CODE_TTL_MINUTES = 43200; // Tối đa 30 ngày

export const JOIN_CODE_EXPIRY_PRESETS: ReadonlyArray<{ label: string; minutes: number | null }> = [
  { label: '15 phút', minutes: 15 },
  { label: '1 giờ', minutes: 60 },
  { label: '6 giờ', minutes: 360 },
  { label: '24 giờ', minutes: 1440 },
  { label: '3 ngày', minutes: 4320 },
  { label: '7 ngày', minutes: 10080 },
  { label: 'Không giới hạn', minutes: null },
];

export function isStaffRole(role: string | undefined | null): boolean {
  return Boolean(role && STAFF_ROLES.has(role));
}

export function countPassengerMembers(members: readonly Pick<TripMember, 'role'>[] | undefined | null): number {
  if (!Array.isArray(members)) return 0;
  return members.filter((m) => !isStaffRole(m.role)).length;
}

export function normalizeJoinCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

export function isValidJoinCodeFormat(code: string): boolean {
  return /^[A-Z0-9]{5,12}$/.test(code);
}

export function generateTripJoinCode(length = 6): string {
  const safeLength = Math.max(5, Math.min(10, length));
  const randomValues = new Uint8Array(safeLength);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(randomValues);
  } else {
    for (let i = 0; i < safeLength; i += 1) {
      randomValues[i] = Math.floor(Math.random() * 256);
    }
  }

  let out = '';
  for (let i = 0; i < safeLength; i += 1) {
    out += JOIN_CODE_CHARS[randomValues[i] % JOIN_CODE_CHARS.length];
  }
  return out;
}

export function normalizeJoinCodeExpiresAt(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 64);
  if (!trimmed) return undefined;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString();
}

export function computeJoinCodeExpiresAt(
  ttlMinutes: number | null | undefined,
  nowMs = Date.now(),
): string | null {
  if (ttlMinutes === null) return null;
  const minutes =
    typeof ttlMinutes === 'number' && Number.isFinite(ttlMinutes) && ttlMinutes > 0
      ? Math.min(MAX_JOIN_CODE_TTL_MINUTES, Math.max(1, Math.round(ttlMinutes)))
      : DEFAULT_JOIN_CODE_TTL_MINUTES;
  return new Date(nowMs + minutes * 60_000).toISOString();
}

export function isJoinCodeExpired(
  tripOrExpiry:
    | Pick<TripData, 'joinCodeExpiresAt'>
    | Pick<GuestTripData, 'joinCodeExpiresAt'>
    | string
    | null
    | undefined,
  nowMs = Date.now(),
): boolean {
  const raw =
    typeof tripOrExpiry === 'string' || tripOrExpiry == null
      ? tripOrExpiry
      : tripOrExpiry.joinCodeExpiresAt;
  if (!raw) return false;
  const expiresMs = Date.parse(raw);
  if (!Number.isFinite(expiresMs)) return false;
  return nowMs >= expiresMs;
}

export function isJoinCodeActive(
  trip: Pick<TripData, 'joinCode' | 'joinCodeEnabled' | 'joinCodeExpiresAt'> | null | undefined,
  nowMs = Date.now(),
): boolean {
  return Boolean(trip?.joinCode && trip.joinCodeEnabled !== false && !isJoinCodeExpired(trip, nowMs));
}

export function formatJoinCodeRemaining(
  expiresAt: string | null | undefined,
  nowMs = Date.now(),
): string {
  if (!expiresAt) return 'Không giới hạn';
  const expiresMs = Date.parse(expiresAt);
  if (!Number.isFinite(expiresMs)) return 'Không giới hạn';
  const diffMs = expiresMs - nowMs;
  if (diffMs <= 0) return 'Đã hết hạn';

  const totalSeconds = Math.ceil(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return hours > 0 ? `Còn ${days} ngày ${hours} giờ` : `Còn ${days} ngày`;
  }
  if (hours > 0) {
    return minutes > 0 ? `Còn ${hours} giờ ${minutes} phút` : `Còn ${hours} giờ`;
  }
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return `Còn ${mm}:${ss}`;
}

export function getMemberInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || 'HK').toUpperCase();
}

export function isUserTripOwnerOrAdmin(
  trip: Partial<TripData> | null | undefined,
  userId?: string | null,
  role?: 'user' | 'admin' | unknown,
): boolean {
  if (!trip) return false;
  if (role === 'admin') return true;
  if (!userId) return false;
  // Chuyến cũ chưa có ownerId không cho user thường tự ý sở hữu ngoài chủ chuyến thật
  return Boolean(trip.ownerId && trip.ownerId === userId);
}

export function buildGuestInviteUrl(joinCode: string, origin?: string): string {
  const cleanCode = normalizeJoinCode(joinCode);
  const baseOrigin =
    origin ||
    (typeof window !== 'undefined' && window.location ? window.location.origin : '');
  if (!cleanCode) return baseOrigin;
  return `${baseOrigin}/?guestCode=${encodeURIComponent(cleanCode)}`;
}

/**
 * Loại bỏ toàn bộ dữ liệu tài chính nội bộ, hóa đơn, UID và số điện thoại cá nhân của hành khách
 * trước khi trả về cho giao diện Hành khách không có tài khoản.
 */
export function sanitizeTripForGuest(trip: TripData): GuestTripData {
  const safeMembers: GuestTripData['members'] = (trip.members || []).map((m: TripMember) => {
    const isStaff = isStaffRole(m.role);
    return {
      id: m.id,
      name: m.name,
      avatar: m.avatar || getMemberInitials(m.name),
      role: m.role,
      status: m.status,
      attendanceStatus: m.attendanceStatus,
      ...(m.specialPreference ? { specialPreference: m.specialPreference } : {}),
      ...(m.memberType ? { memberType: m.memberType } : {}),
      ...(m.invitedByName ? { invitedByName: m.invitedByName } : {}),
      phone: isStaff ? (m.phone || '') : '',
    };
  });

  const safeDays = (trip.days || []).map((day) => ({
    ...day,
    activities: (day.activities || []).map((act) => {
      const { cost: _cost, ...restAct } = act;
      return restAct;
    }),
  }));

  const computedPassengerCount =
    Array.isArray(trip.members) && trip.members.length > 0
      ? countPassengerMembers(trip.members)
      : (trip.telematics?.passengerCount ?? 0);

  return {
    id: trip.id,
    joinCode: trip.joinCode || '',
    ...(trip.joinCodeExpiresAt !== undefined ? { joinCodeExpiresAt: trip.joinCodeExpiresAt } : {}),
    code: trip.code,
    title: trip.title,
    status: trip.status,
    dates: trip.dates,
    origin: trip.origin,
    originFull: trip.originFull,
    destination: trip.destination,
    destinationFull: trip.destinationFull,
    ...(trip.coverImageUrl ? { coverImageUrl: trip.coverImageUrl } : {}),
    destinationsCount: trip.destinationsCount,
    totalKm: trip.totalKm,
    vehicle: trip.vehicle,
    currentDay: trip.currentDay,
    totalDays: trip.totalDays,
    totalActivities: trip.totalActivities,
    confirmedActivities: trip.confirmedActivities,
    pendingActivities: trip.pendingActivities,
    membersTotal: safeMembers.length,
    membersStatus: trip.membersStatus,
    members: safeMembers,
    weather: trip.weather,
    telematics: {
      from: trip.telematics?.from || trip.originFull,
      to: trip.telematics?.to || trip.destinationFull,
      vehicleType: trip.telematics?.vehicleType || trip.vehicle,
      licensePlate: trip.telematics?.licensePlate,
      driver: trip.telematics?.driver || 'Chưa phân công',
      driverPhone: trip.telematics?.driverPhone || '',
      passengerCount: computedPassengerCount,
    },
    waypoints: (trip.waypoints || []).filter((wp) => !wp.isHidden),
    alerts: (trip.alerts || []).filter((a) => !isBudgetAlert(a)),
    days: safeDays,
  };
}

export function guestTripToReadOnlyTripData(guestTrip: GuestTripData): TripData {
  return {
    id: guestTrip.id,
    joinCode: guestTrip.joinCode,
    joinCodeEnabled: !isJoinCodeExpired(guestTrip),
    ...(guestTrip.joinCodeExpiresAt !== undefined ? { joinCodeExpiresAt: guestTrip.joinCodeExpiresAt } : {}),
    code: guestTrip.code,
    title: guestTrip.title,
    status: guestTrip.status,
    dates: guestTrip.dates,
    origin: guestTrip.origin,
    originFull: guestTrip.originFull,
    destination: guestTrip.destination,
    destinationFull: guestTrip.destinationFull,
    ...(guestTrip.coverImageUrl ? { coverImageUrl: guestTrip.coverImageUrl } : {}),
    destinationsCount: guestTrip.destinationsCount,
    totalKm: guestTrip.totalKm,
    vehicle: guestTrip.vehicle,
    currentDay: guestTrip.currentDay,
    totalDays: guestTrip.totalDays,
    totalActivities: guestTrip.totalActivities,
    confirmedActivities: guestTrip.confirmedActivities,
    pendingActivities: guestTrip.pendingActivities,
    budgetTotal: 0,
    budgetUsed: 0,
    budgetRemaining: 0,
    budgetUsedPercent: 0,
    membersOnline: guestTrip.members.filter((m) => m.status === 'online').length,
    membersTotal: guestTrip.membersTotal,
    membersStatus: guestTrip.membersStatus,
    members: guestTrip.members,
    weather: guestTrip.weather,
    telematics: guestTrip.telematics,
    waypoints: guestTrip.waypoints,
    alerts: guestTrip.alerts,
    aiSuggestions: [],
    aiSavingsEstimate: '0 ₫',
    aiConfidence: '',
    days: guestTrip.days,
  };
}

/**
 * Loại bỏ toàn bộ dữ liệu ngân sách, hóa đơn, chi phí hoạt động, cảnh báo ngân sách,
 * gợi ý AI nội bộ, điểm ẩn và UID của thành viên khác trước khi trả về cho Hành khách (participant).
 * Giữ lại `uid` của chính viewer và `invitedByUid` của người thân do viewer đăng ký để UI/điểm danh hoạt động đúng.
 */
export function sanitizeTripForParticipant(trip: TripData, viewerUid?: string): TripData {
  const safeMembers: TripMember[] = (trip.members || []).map((m) => {
    const isSelf = Boolean(viewerUid && m.uid === viewerUid);
    const isInvitedByViewer = Boolean(viewerUid && m.invitedByUid === viewerUid);
    const { uid: _uid, invitedByUid: _invitedByUid, ...restMember } = m;
    return {
      ...restMember,
      ...(isSelf && m.uid ? { uid: m.uid } : {}),
      ...(isInvitedByViewer && m.invitedByUid ? { invitedByUid: m.invitedByUid } : {}),
    };
  });

  const safeDays = (trip.days || []).map((day) => ({
    ...day,
    activities: (day.activities || []).map((act) => {
      const { cost: _cost, ...restAct } = act;
      return restAct;
    }),
  }));

  const {
    invoices: _invoices,
    customCategoryAllocations: _allocations,
    participantUids: _participantUids,
    ...restTrip
  } = trip;

  return {
    ...restTrip,
    budgetTotal: 0,
    budgetUsed: 0,
    budgetRemaining: 0,
    budgetUsedPercent: 0,
    members: safeMembers,
    waypoints: (trip.waypoints || []).filter((wp) => !wp.isHidden),
    alerts: (trip.alerts || []).filter((a) => !isBudgetAlert(a)),
    aiSuggestions: [],
    aiSavingsEstimate: '',
    aiConfidence: '',
    days: safeDays,
  };
}
