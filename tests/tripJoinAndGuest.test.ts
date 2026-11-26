import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { initialTripData } from './fixtures/mockData';
import { normalizeTripData, normalizeTripSummary } from '../src/utils/trip/normalizeTripData';
import type { TripData } from '../src/types/travel';
import { cloneTripForTemplate } from '../src/utils/trip/tripHelpers';
import {
  buildGuestInviteUrl,
  computeJoinCodeExpiresAt,
  formatJoinCodeRemaining,
  generateTripJoinCode,
  guestTripToReadOnlyTripData,
  isJoinCodeActive,
  isJoinCodeExpired,
  isUserTripOwnerOrAdmin,
  isValidJoinCodeFormat,
  normalizeJoinCode,
  sanitizeTripForGuest,
  sanitizeTripForParticipant,
} from '../src/utils/trip/tripJoinHelpers';
import {
  clearStoredGuestSession,
  loadStoredGuestSession,
  saveStoredGuestSession,
} from '../src/utils/client/guestSession';
import {
  canAccessTrip,
  isTripOwnerOrAdmin,
  upsertTripForUser,
  type FirestoreDbLike,
} from '../src/utils/trip/tripRepository';
import {
  buildTripMemberSyncPayload,
  mergeMemberSyncIntoTrip,
  sanitizeMemberForSync,
} from '../src/services/memberRealtimeSync';
import { createInMemoryFirestore } from '../src/server/services/inMemoryFirestore';
import { createTripStore } from '../src/server/services/tripStore';
import { registerTripManagementRoutes } from '../src/server/routes/tripManagement';
import { registerGuestRoutes } from '../src/server/routes/guest';

function createMockDb(initialDocs: Record<string, TripData>): FirestoreDbLike {
  const store = new Map<string, Record<string, unknown>>(
    Object.entries(initialDocs).map(([id, doc]) => [id, structuredClone(doc) as unknown as Record<string, unknown>]),
  );

  return {
    collection: () => ({
      doc: (id: string) => ({ id }),
    }),
    runTransaction: async (fn) => {
      const tx = {
        get: async (docRef: { id: string }) => {
          const data = store.get(docRef.id);
          return {
            exists: Boolean(data),
            data: () => (data ? structuredClone(data) : undefined),
          };
        },
        set: (docRef: { id: string }, data: Record<string, unknown>) => {
          store.set(docRef.id, structuredClone(data));
        },
      };
      return await fn(tx);
    },
  };
}

test('join code normalization, validation, and generation', () => {
  assert.equal(normalizeJoinCode('  v8k-4m2 '), 'V8K4M2');
  assert.equal(isValidJoinCodeFormat('V8K4M2'), true);
  assert.equal(isValidJoinCodeFormat('abc'), false);
  assert.equal(isValidJoinCodeFormat('V8K4M2!'), false);

  const generated = generateTripJoinCode(6);
  assert.equal(generated.length, 6);
  assert.equal(isValidJoinCodeFormat(generated), true);

  assert.equal(
    buildGuestInviteUrl('v8k4m2', 'https://voyager.example'),
    'https://voyager.example/?guestCode=V8K4M2',
  );
});

test('normalizeTripData and normalizeTripSummary preserve joinCode, participantUids, and member link metadata', () => {
  const input: TripData = {
    ...structuredClone(initialTripData),
    id: 'trip-join-1',
    ownerId: 'user-a',
    joinCode: '  ab12cd ',
    joinCodeEnabled: true,
    participantUids: ['user-b', 'user-a', ''],
    members: [
      {
        id: 'mem-1',
        name: 'Nguyễn Văn A',
        avatar: 'NA',
        role: 'Trưởng đoàn',
        phone: '0901112223',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'user-a',
        memberType: 'account',
      },
      {
        id: 'mem-2',
        name: 'Trần Thị B',
        avatar: 'TB',
        role: 'Khách du lịch',
        phone: '0904445556',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'user-b',
        memberType: 'account',
      },
      {
        id: 'guest-1',
        name: 'Bà Ngoại B',
        avatar: 'NB',
        role: 'Khách du lịch',
        phone: '0907778889',
        status: 'online',
        attendanceStatus: 'Chưa điểm danh',
        memberType: 'guest',
        invitedByUid: 'user-b',
        invitedByName: 'Trần Thị B',
      },
    ],
  };

  const full = normalizeTripData(input);
  assert.equal(full.joinCode, 'AB12CD');
  assert.equal(full.joinCodeEnabled, true);
  assert.deepEqual(full.participantUids, ['user-b', 'user-a']);
  assert.equal(full.members[1].uid, 'user-b');
  assert.equal(full.members[1].memberType, 'account');
  assert.equal(full.members[2].memberType, 'guest');
  assert.equal(full.members[2].invitedByUid, 'user-b');
  assert.equal(full.members[2].invitedByName, 'Trần Thị B');

  const summary = normalizeTripSummary(input);
  assert.equal(summary.joinCode, 'AB12CD');
  assert.equal(summary.joinCodeEnabled, true);
  assert.deepEqual(summary.participantUids, ['user-b', 'user-a']);
});

test('cloneTripForTemplate clears joinCode, participantUids, and account links', () => {
  const source: TripData = {
    ...structuredClone(initialTripData),
    id: 'trip-template-src',
    ownerId: 'user-a',
    joinCode: 'JOIN99',
    joinCodeEnabled: false,
    participantUids: ['user-b'],
    members: [
      {
        id: 'mem-b',
        name: 'User B',
        avatar: 'UB',
        role: 'Khách du lịch',
        phone: '0900000000',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'user-b',
        memberType: 'account',
        invitedByUid: 'user-a',
        invitedByName: 'User A',
      },
    ],
  };

  const cloned = cloneTripForTemplate(source, 'user-c');
  assert.equal(cloned.ownerId, 'user-c');
  assert.equal(cloned.joinCode, undefined);
  assert.equal(cloned.participantUids, undefined);
  assert.equal(cloned.joinCodeEnabled, true);
  assert.equal(cloned.members[0].uid, undefined);
  assert.equal(cloned.members[0].memberType, 'manual');
  assert.equal(cloned.members[0].invitedByUid, undefined);
  assert.equal(cloned.members[0].invitedByName, undefined);
});

test('participant HK user can read trip but cannot overwrite full trip via upsertTripForUser; removing member revokes access', async () => {
  const tripDoc: TripData = {
    ...structuredClone(initialTripData),
    id: 'trip-perm-1',
    ownerId: 'user-a',
    participantUids: ['user-b'],
    version: 1,
    members: [
      {
        id: 'mem-a',
        name: 'User A',
        avatar: 'UA',
        role: 'Trưởng đoàn',
        phone: '0901234567',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'user-a',
        memberType: 'account',
      },
      {
        id: 'mem-b',
        name: 'User B',
        avatar: 'UB',
        role: 'Khách du lịch',
        phone: '0907654321',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'user-b',
        memberType: 'account',
      },
    ],
  };

  assert.equal(canAccessTrip(tripDoc, { uid: 'user-b', role: 'user' }), true);
  assert.equal(isTripOwnerOrAdmin(tripDoc, { uid: 'user-b', role: 'user' }), false);
  assert.equal(isUserTripOwnerOrAdmin(tripDoc, 'user-b', 'user'), false);

  const db = createMockDb({ [tripDoc.id]: tripDoc });

  // User B attempts full PUT -> forbidden
  const forbiddenOutcome = await upsertTripForUser(
    db,
    { ...tripDoc, title: 'Hacked title' },
    { uid: 'user-b', role: 'user' },
    () => new Date().toISOString(),
  );
  assert.equal(forbiddenOutcome.status, 'forbidden');

  // Owner A removes User B from members -> participantUids should automatically drop user-b
  const ownerUpdateOutcome = await upsertTripForUser(
    db,
    {
      ...tripDoc,
      members: tripDoc.members.filter((m) => m.uid !== 'user-b'),
    },
    { uid: 'user-a', role: 'user' },
    () => new Date().toISOString(),
  );
  assert.equal(ownerUpdateOutcome.status, 'ok');
  if (ownerUpdateOutcome.status === 'ok') {
    assert.deepEqual(ownerUpdateOutcome.trip.participantUids || [], []);
    assert.equal(canAccessTrip(ownerUpdateOutcome.trip, { uid: 'user-b', role: 'user' }), false);
  }
});

test('sanitizeTripForGuest strips financial data, UIDs, AI notes, and passenger phones while retaining staff contacts', () => {
  const source: TripData = {
    ...structuredClone(initialTripData),
    id: 'trip-guest-1',
    ownerId: 'user-a',
    joinCode: 'GUE789',
    participantUids: ['user-b'],
    budgetTotal: 150000000,
    budgetUsed: 45000000,
    invoices: [
      { id: 'inv-1', title: 'Internal Invoice', category: 'hotel', amount: 25000000, date: '2026-05-01' },
    ],
    members: [
      {
        id: 'staff-1',
        name: 'Nguyễn Văn Lái',
        avatar: 'NL',
        role: 'Tài xế',
        phone: '0909888777',
        status: 'online',
        attendanceStatus: 'Có mặt',
      },
      {
        id: 'staff-2',
        name: 'Lê Hướng Dẫn',
        avatar: 'LD',
        role: 'Hướng dẫn viên',
        phone: '0909555444',
        status: 'online',
        attendanceStatus: 'Có mặt',
      },
      {
        id: 'pax-1',
        name: 'Trần Khách Hàng',
        avatar: 'TK',
        role: 'Khách du lịch',
        phone: '0911222333',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'user-b',
        memberType: 'account',
      },
    ],
  };

  const sanitized = sanitizeTripForGuest(source);
  const rawJson = JSON.stringify(sanitized);

  assert.equal(rawJson.includes('user-a'), false);
  assert.equal(rawJson.includes('user-b'), false);
  assert.equal(rawJson.includes('Internal Invoice'), false);
  assert.equal(rawJson.includes('0911222333'), false);
  assert.equal((sanitized as unknown as Record<string, unknown>).budgetTotal, undefined);
  assert.equal((sanitized as unknown as Record<string, unknown>).invoices, undefined);

  // Staff contacts remain visible
  assert.equal(sanitized.members[0].phone, '0909888777');
  assert.equal(sanitized.members[1].phone, '0909555444');
  // Passenger phone is masked
  assert.equal(sanitized.members[2].phone, '');

  // Activity costs are removed
  const firstActivity = sanitized.days[0]?.activities[0];
  assert.ok(firstActivity);
  assert.equal((firstActivity as unknown as Record<string, unknown>).cost, undefined);

  // Can convert back to read-only TripData safely for LiveRouteMap
  const readOnlyTrip = guestTripToReadOnlyTripData(sanitized);
  assert.equal(readOnlyTrip.budgetTotal, 0);
  assert.deepEqual(readOnlyTrip.aiSuggestions, []);
  assert.equal(readOnlyTrip.days.length, source.days.length);
});

test('sanitizeTripForParticipant strips financials, hidden waypoints, budget alerts, and other users UIDs while keeping viewer and companion links', () => {
  const source: TripData = {
    ...structuredClone(initialTripData),
    id: 'trip-part-1',
    ownerId: 'user-a',
    participantUids: ['user-b', 'user-c'],
    budgetTotal: 90000000,
    budgetUsed: 30000000,
    budgetRemaining: 60000000,
    budgetUsedPercent: 33,
    invoices: [
      { id: 'inv-secret', title: 'Hotel Invoice', category: 'hotel', amount: 12000000, date: '2026-06-01' },
    ],
    customCategoryAllocations: { hotel: 40000000 },
    aiSuggestions: [
      {
        id: 'ai-cost-1',
        title: 'Internal AI cost tip',
        badge: 'Chi phí',
        description: 'Gợi ý tối ưu chi phí nội bộ',
      },
    ],
    aiSavingsEstimate: '5.000.000 ₫',
    aiConfidence: '92%',
    waypoints: [
      { id: 'wp-vis', code: 'WP1', name: 'Điểm công khai', lat: 10.7, lng: 106.6, xPercent: 20, yPercent: 30, status: 'pending' },
      { id: 'wp-hid', code: 'WP2', name: 'Điểm nội bộ', lat: 10.8, lng: 106.7, xPercent: 40, yPercent: 50, status: 'pending', isHidden: true },
    ],
    alerts: [
      {
        id: 'alert-budget-1',
        title: 'Vượt ngân sách',
        description: 'Chi phí vượt 10%',
        severity: 'warning',
        category: 'budget',
        timeAgo: '09:00',
      },
      {
        id: 'alert-weather-1',
        title: 'Cảnh báo mưa',
        description: 'Mưa nhẹ buổi chiều',
        severity: 'info',
        category: 'weather',
        timeAgo: '14:00',
      },
    ],
    members: [
      {
        id: 'mem-owner',
        name: 'Trưởng đoàn A',
        avatar: 'TA',
        role: 'Trưởng đoàn',
        phone: '0901111111',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'user-a',
        memberType: 'account',
      },
      {
        id: 'mem-viewer',
        name: 'Thành viên B',
        avatar: 'TB',
        role: 'Khách du lịch',
        phone: '0902222222',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'user-b',
        memberType: 'account',
      },
      {
        id: 'mem-other',
        name: 'Thành viên C',
        avatar: 'TC',
        role: 'Khách du lịch',
        phone: '0903333333',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'user-c',
        memberType: 'account',
      },
      {
        id: 'mem-guest-b',
        name: 'Bé Bi (người thân B)',
        avatar: 'BB',
        role: 'Khách du lịch',
        phone: '',
        status: 'online',
        attendanceStatus: 'Chưa điểm danh',
        memberType: 'guest',
        invitedByUid: 'user-b',
        invitedByName: 'Thành viên B',
      },
      {
        id: 'mem-guest-c',
        name: 'Người thân C',
        avatar: 'NC',
        role: 'Khách du lịch',
        phone: '',
        status: 'online',
        attendanceStatus: 'Chưa điểm danh',
        memberType: 'guest',
        invitedByUid: 'user-c',
        invitedByName: 'Thành viên C',
      },
    ],
  };

  const sanitized = sanitizeTripForParticipant(source, 'user-b');
  const rawJson = JSON.stringify(sanitized);

  // Financials & internal fields are zeroed or stripped
  assert.equal(sanitized.budgetTotal, 0);
  assert.equal(sanitized.budgetUsed, 0);
  assert.equal(sanitized.budgetRemaining, 0);
  assert.equal(sanitized.budgetUsedPercent, 0);
  assert.equal((sanitized as unknown as Record<string, unknown>).invoices, undefined);
  assert.equal((sanitized as unknown as Record<string, unknown>).customCategoryAllocations, undefined);
  assert.equal((sanitized as unknown as Record<string, unknown>).participantUids, undefined);
  assert.deepEqual(sanitized.aiSuggestions, []);
  assert.equal(sanitized.aiSavingsEstimate, '');
  assert.equal(sanitized.aiConfidence, '');
  assert.equal(rawJson.includes('Hotel Invoice'), false);
  assert.equal(rawJson.includes('Internal AI cost tip'), false);

  // Activity costs stripped
  const firstAct = sanitized.days[0]?.activities[0];
  assert.ok(firstAct);
  assert.equal((firstAct as unknown as Record<string, unknown>).cost, undefined);

  // Hidden waypoints & budget alerts filtered out while public/weather alerts stay
  assert.deepEqual(sanitized.waypoints.map((w) => w.id), ['wp-vis']);
  assert.deepEqual(sanitized.alerts.map((a) => a.id), ['alert-weather-1']);

  // ownerId stays intact for client isTripOwner check, other UIDs are stripped
  assert.equal(sanitized.ownerId, 'user-a');
  assert.equal(sanitized.members.find((m) => m.id === 'mem-owner')?.uid, undefined);
  assert.equal(sanitized.members.find((m) => m.id === 'mem-other')?.uid, undefined);
  assert.equal(sanitized.members.find((m) => m.id === 'mem-guest-c')?.invitedByUid, undefined);

  // Viewer's own uid and viewer's invited companion link are preserved
  assert.equal(sanitized.members.find((m) => m.id === 'mem-viewer')?.uid, 'user-b');
  assert.equal(sanitized.members.find((m) => m.id === 'mem-guest-b')?.invitedByUid, 'user-b');
});

test('guestSession persists and clears sanitized trip data in localStorage for offline resume', () => {
  const makeStorage = () => {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };
  };

  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
  };

  try {
    const guestTrip = sanitizeTripForGuest({
      ...structuredClone(initialTripData),
      id: 'trip-guest-offline',
      joinCode: 'OFF123',
    });
    saveStoredGuestSession('off123', 'Nguyễn Khách', guestTrip);

    const loaded = loadStoredGuestSession();
    assert.ok(loaded);
    assert.equal(loaded.joinCode, 'OFF123');
    assert.equal(loaded.guestName, 'Nguyễn Khách');
    assert.equal(loaded.trip?.id, 'trip-guest-offline');
    assert.ok(typeof loaded.cachedAt === 'string' && loaded.cachedAt.length > 0);

    clearStoredGuestSession();
    assert.equal(loadStoredGuestSession(), null);

    // Expired guest session should automatically clear on load
    const expiredGuestTrip = sanitizeTripForGuest({
      ...structuredClone(initialTripData),
      id: 'trip-guest-expired',
      joinCode: 'EXP999',
      joinCodeExpiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    saveStoredGuestSession('exp999', 'Khách Hết Hạn', expiredGuestTrip);
    assert.equal(loadStoredGuestSession(), null);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('join code expiration helpers compute, evaluate, and format remaining validity cleanly', () => {
  const baseMs = Date.UTC(2026, 5, 1, 10, 0, 0);
  const expiresIso = computeJoinCodeExpiresAt(60, baseMs);
  assert.equal(expiresIso, new Date(baseMs + 60 * 60_000).toISOString());
  assert.equal(computeJoinCodeExpiresAt(null, baseMs), null);

  assert.equal(isJoinCodeExpired(expiresIso, baseMs + 59 * 60_000), false);
  assert.equal(isJoinCodeExpired(expiresIso, baseMs + 60 * 60_000), true);
  assert.equal(isJoinCodeExpired(null, baseMs + 999_999), false);

  const activeTrip = { joinCode: 'ABC123', joinCodeEnabled: true, joinCodeExpiresAt: expiresIso };
  assert.equal(isJoinCodeActive(activeTrip, baseMs + 10_000), true);
  assert.equal(isJoinCodeActive(activeTrip, baseMs + 61 * 60_000), false);

  assert.equal(formatJoinCodeRemaining(null, baseMs), 'Không giới hạn');
  assert.equal(formatJoinCodeRemaining(expiresIso, baseMs + 61 * 60_000), 'Đã hết hạn');
  assert.equal(formatJoinCodeRemaining(expiresIso, baseMs + 58 * 60_000), 'Còn 02:00');
});

test('memberRealtimeSync strips PII phone from Firestore payloads and preserves local phones on merge', () => {
  const source: TripData = {
    ...structuredClone(initialTripData),
    id: 'trip-sync-1',
    ownerId: 'owner-uid-1',
    joinCode: 'SYN123',
    joinCodeEnabled: true,
    joinCodeExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
    participantUids: ['pax-uid-2'],
    version: 4,
    members: [
      {
        id: 'mem-owner',
        name: 'Trưởng đoàn A',
        avatar: 'TA',
        role: 'Trưởng đoàn',
        phone: '0901112223',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'owner-uid-1',
        memberType: 'account',
      },
      {
        id: 'mem-pax',
        name: 'Thành viên B',
        avatar: 'TB',
        role: 'Khách du lịch',
        phone: '0909998887',
        status: 'online',
        attendanceStatus: 'Chưa điểm danh',
        uid: 'pax-uid-2',
        memberType: 'account',
      },
    ],
  };

  const sanitizedItem = sanitizeMemberForSync(source.members[0]);
  assert.equal((sanitizedItem as unknown as Record<string, unknown>).phone, undefined);

  const syncPayload = buildTripMemberSyncPayload(source, 'owner-uid-1');
  assert.ok(syncPayload);
  assert.equal(JSON.stringify(syncPayload).includes('0901112223'), false);
  assert.equal(JSON.stringify(syncPayload).includes('0909998887'), false);
  assert.deepEqual(syncPayload.participantUids, ['pax-uid-2']);
  assert.equal(syncPayload.joinCode, 'SYN123');

  // Simulate participant toggling attendance from remote device
  const remoteSync = {
    ...syncPayload,
    members: syncPayload.members.map((m) =>
      m.id === 'mem-pax' ? { ...m, attendanceStatus: 'Có mặt' as const } : m,
    ),
    membersStatus: '2/2 đã điểm danh',
    updatedByUid: 'pax-uid-2',
  };

  const merged = mergeMemberSyncIntoTrip(source, remoteSync);
  assert.equal(merged.members.find((m) => m.id === 'mem-pax')?.attendanceStatus, 'Có mặt');
  // Local phone numbers remain intact
  assert.equal(merged.members.find((m) => m.id === 'mem-owner')?.phone, '0901112223');
  assert.equal(merged.members.find((m) => m.id === 'mem-pax')?.phone, '0909998887');
});

test('join-code expiration automatically locks joinCode across owner, participant join, and guest endpoints', async () => {
  const firestore = createInMemoryFirestore();
  const store = createTripStore(() => firestore);

  const tripId = 'trip-exp-test-1';
  const expiredAt = new Date(Date.now() - 120_000).toISOString();
  const baseTrip: TripData = {
    ...structuredClone(initialTripData),
    id: tripId,
    ownerId: 'owner-1',
    joinCode: 'EXP123',
    joinCodeEnabled: true,
    joinCodeExpiresAt: expiredAt,
    participantUids: [],
    version: 1,
    members: [
      {
        id: 'mem-owner-1',
        name: 'Chủ Tour',
        avatar: 'CT',
        role: 'Trưởng đoàn',
        phone: '0901234567',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'owner-1',
        memberType: 'account',
      },
    ],
  };
  await store.createTripDoc(baseTrip);

  const app = express();
  app.use(express.json());
  let activeUid = 'pax-2';
  registerTripManagementRoutes(app, {
    requireAuth: (req, _res, next) => {
      (req as express.Request & { authUser?: Record<string, unknown> }).authUser = {
        uid: activeUid,
        name: activeUid === 'owner-1' ? 'Chủ Tour' : 'Hành Khách Hai',
        email: `${activeUid}@example.com`,
      };
      next();
    },
    requireFirestore: () => firestore,
    listTripsForUser: store.listTripsForUser,
    loadUserTrips: store.loadUserTrips,
    getTripById: store.getTripById,
    findTripByJoinCode: store.findTripByJoinCode,
    autoLockExpiredJoinCode: store.autoLockExpiredJoinCode,
    generateUniqueJoinCode: store.generateUniqueJoinCode,
    createTripDoc: store.createTripDoc,
    deleteTripDoc: store.deleteTripDoc,
    recordAuditLog: async () => {},
  });
  registerGuestRoutes(app, {
    findTripByJoinCode: store.findTripByJoinCode,
    autoLockExpiredJoinCode: store.autoLockExpiredJoinCode,
    rateLimiter: (_req, _res, next) => next(),
  });

  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Guest access rejects expired code and auto-locks trip
    const guestRes = await fetch(`${baseUrl}/api/guest/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ joinCode: 'EXP123', guestName: 'Cô Lan' }),
    });
    assert.equal(guestRes.status, 403);
    const guestBody = (await guestRes.json()) as { code?: string };
    assert.equal(guestBody.code, 'JOIN_CODE_EXPIRED');

    const afterGuestTrip = await store.getTripById(tripId);
    assert.equal(afterGuestTrip?.joinCodeEnabled, false);

    // 2. Owner sets fresh 60-minute expiry & re-enables code
    activeUid = 'owner-1';
    const renewRes = await fetch(`${baseUrl}/api/trips/${tripId}/join-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'set_expiry', expiresInMinutes: 60 }),
    });
    assert.equal(renewRes.status, 200);
    const renewBody = (await renewRes.json()) as { trip?: TripData };
    assert.equal(renewBody.trip?.joinCodeEnabled, true);
    assert.ok(renewBody.trip?.joinCodeExpiresAt && !isJoinCodeExpired(renewBody.trip));

    // Guest GET now succeeds
    const okGuestRes = await fetch(`${baseUrl}/api/guest/trip?code=EXP123`);
    assert.equal(okGuestRes.status, 200);

    // 3. Simulate code expiry again and verify POST /api/trips/join rejects + auto-locks
    await firestore.collection('trips').doc(tripId).set(
      { ...afterGuestTrip, joinCodeEnabled: true, joinCodeExpiresAt: expiredAt },
      { merge: true },
    );
    activeUid = 'pax-2';
    const joinRes = await fetch(`${baseUrl}/api/trips/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ joinCode: 'EXP123' }),
    });
    assert.equal(joinRes.status, 403);
    const joinBody = (await joinRes.json()) as { code?: string };
    assert.equal(joinBody.code, 'JOIN_CODE_EXPIRED');

    const lockedTrip = await store.getTripById(tripId);
    assert.equal(lockedTrip?.joinCodeEnabled, false);
  } finally {
    server.close();
  }
});
