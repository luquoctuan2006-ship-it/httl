import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialTripData } from './fixtures/mockData';
import { createInMemoryFirestore } from '../src/server/services/inMemoryFirestore';
import { createTripStore } from '../src/server/services/tripStore';
import { cleanupUserFirestoreData } from '../src/server/routes/adminUsers';
import {
  isPermissionDeniedError,
  resolveServerSnapshotForLocalTrip,
} from '../src/services/memberRealtimeSync';
import { getTripComparableJson } from '../src/utils/trip/tripRepository';
import { buildAIPlanWaypoints } from '../src/utils/route/vietnamGeo';
import type { TripData } from '../src/types/travel';

test('deleteTripDoc removes trip_receipts, trip_member_sync, and nested join_signals', async () => {
  const db = createInMemoryFirestore();
  const store = createTripStore(() => db);
  const tripId = 'trip-cleanup-1';

  await store.createTripDoc({
    ...structuredClone(initialTripData),
    id: tripId,
    ownerId: 'owner-1',
    version: 1,
  });
  await db.collection('trip_receipts').doc('rcpt-1').set({ id: 'rcpt-1', tripId, ownerId: 'owner-1' });
  await db.collection('trip_member_sync').doc(tripId).set({
    tripId,
    ownerId: 'owner-1',
    participantUids: ['pax-1'],
    members: [],
    membersTotal: 0,
    membersOnline: 0,
    membersStatus: '0/0 đã điểm danh',
    joinCodeEnabled: true,
    version: 1,
    updatedByUid: 'owner-1',
  });
  await db
    .collection('trip_member_sync')
    .doc(tripId)
    .collection('join_signals')
    .doc('pax-1')
    .set({ tripId, ownerId: 'owner-1', actorUid: 'pax-1', action: 'joined' });

  await store.deleteTripDoc(tripId);

  assert.equal((await db.collection('trips').doc(tripId).get()).exists, false);
  assert.equal((await db.collection('trip_receipts').doc('rcpt-1').get()).exists, false);
  assert.equal((await db.collection('trip_member_sync').doc(tripId).get()).exists, false);
  assert.equal(
    (await db.collection('trip_member_sync').doc(tripId).collection('join_signals').doc('pax-1').get()).exists,
    false,
  );
});

test('cleanupUserFirestoreData cleans owned sync docs, gemini_job_slots, admins, and joined sync docs', async () => {
  const db = createInMemoryFirestore();
  const userId = 'deleted-user-1';
  const ownedTripId = 'owned-trip-1';
  const joinedTripId = 'joined-trip-1';

  // Owned trip + related records
  await db.collection('trips').doc(ownedTripId).set({
    ...structuredClone(initialTripData),
    id: ownedTripId,
    ownerId: userId,
    version: 2,
  });
  await db.collection('trip_receipts').doc('rcpt-owned').set({ id: 'rcpt-owned', tripId: ownedTripId, ownerId: userId });
  await db.collection('trip_member_sync').doc(ownedTripId).set({ tripId: ownedTripId, ownerId: userId });
  await db
    .collection('trip_member_sync')
    .doc(ownedTripId)
    .collection('join_signals')
    .doc('other-pax')
    .set({ tripId: ownedTripId, ownerId: userId, actorUid: 'other-pax', action: 'joined' });

  // Joined trip + sync doc + signal
  await db.collection('trips').doc(joinedTripId).set({
    ...structuredClone(initialTripData),
    id: joinedTripId,
    ownerId: 'owner-2',
    participantUids: [userId, 'keep-pax'],
    members: [
      { id: 'm-owner', name: 'Owner', avatar: 'OW', role: 'Trưởng đoàn', phone: '', status: 'online', uid: 'owner-2', memberType: 'account', attendanceStatus: 'Có mặt' },
      { id: 'm-del', name: 'Deleted User', avatar: 'DU', role: 'Khách du lịch', phone: '', status: 'online', uid: userId, memberType: 'account', attendanceStatus: 'Có mặt' },
      { id: 'm-guest', name: 'Guest Of Deleted', avatar: 'GD', role: 'Khách du lịch', phone: '', status: 'offline', memberType: 'guest', invitedByUid: userId, attendanceStatus: 'Chưa điểm danh' },
      { id: 'm-keep', name: 'Keep Pax', avatar: 'KP', role: 'Khách du lịch', phone: '', status: 'online', uid: 'keep-pax', memberType: 'account', attendanceStatus: 'Có mặt' },
    ],
    version: 4,
  });
  await db.collection('trip_member_sync').doc(joinedTripId).set({
    tripId: joinedTripId,
    ownerId: 'owner-2',
    participantUids: [userId, 'keep-pax'],
    members: [
      { id: 'm-owner', name: 'Owner', avatar: 'OW', role: 'Trưởng đoàn', status: 'online', uid: 'owner-2', memberType: 'account', attendanceStatus: 'Có mặt' },
      { id: 'm-del', name: 'Deleted User', avatar: 'DU', role: 'Khách du lịch', status: 'online', uid: userId, memberType: 'account', attendanceStatus: 'Có mặt' },
      { id: 'm-guest', name: 'Guest Of Deleted', avatar: 'GD', role: 'Khách du lịch', status: 'offline', memberType: 'guest', invitedByUid: userId, attendanceStatus: 'Chưa điểm danh' },
      { id: 'm-keep', name: 'Keep Pax', avatar: 'KP', role: 'Khách du lịch', status: 'online', uid: 'keep-pax', memberType: 'account', attendanceStatus: 'Có mặt' },
    ],
    membersTotal: 4,
    membersOnline: 3,
    membersStatus: '3/4 đã điểm danh',
    joinCodeEnabled: true,
    version: 4,
    updatedByUid: 'owner-2',
  });
  await db
    .collection('trip_member_sync')
    .doc(joinedTripId)
    .collection('join_signals')
    .doc(userId)
    .set({ tripId: joinedTripId, ownerId: 'owner-2', actorUid: userId, action: 'joined' });

  // User metadata, admin doc, gemini jobs & slots
  await db.collection('users').doc(userId).set({ uid: userId });
  await db.collection('user_metadata').doc(userId).set({ uid: userId });
  await db.collection('admins').doc(userId).set({ uid: userId, role: 'admin' });
  await db.collection('gemini_jobs').doc('job-1').set({ id: 'job-1', ownerUid: userId });
  await db.collection('gemini_job_slots').doc(`${userId}_0`).set({ ownerUid: userId });
  await db.collection('gemini_job_slots').doc(`${userId}_1`).set({ ownerUid: userId });

  await cleanupUserFirestoreData(db, userId);

  assert.equal((await db.collection('trips').doc(ownedTripId).get()).exists, false);
  assert.equal((await db.collection('trip_receipts').doc('rcpt-owned').get()).exists, false);
  assert.equal((await db.collection('trip_member_sync').doc(ownedTripId).get()).exists, false);
  assert.equal(
    (await db.collection('trip_member_sync').doc(ownedTripId).collection('join_signals').doc('other-pax').get()).exists,
    false,
  );
  assert.equal((await db.collection('users').doc(userId).get()).exists, false);
  assert.equal((await db.collection('user_metadata').doc(userId).get()).exists, false);
  assert.equal((await db.collection('admins').doc(userId).get()).exists, false);
  assert.equal((await db.collection('gemini_jobs').doc('job-1').get()).exists, false);
  assert.equal((await db.collection('gemini_job_slots').doc(`${userId}_0`).get()).exists, false);
  assert.equal((await db.collection('gemini_job_slots').doc(`${userId}_1`).get()).exists, false);

  const joinedTripSnap = await db.collection('trips').doc(joinedTripId).get();
  const joinedTripData = joinedTripSnap.data() as TripData;
  assert.deepEqual(joinedTripData.participantUids, ['keep-pax']);
  assert.equal(joinedTripData.members.length, 2);

  const joinedSyncSnap = await db.collection('trip_member_sync').doc(joinedTripId).get();
  const joinedSyncData = joinedSyncSnap.data() as { participantUids: string[]; members: Array<{ id: string }>; membersTotal: number };
  assert.deepEqual(joinedSyncData.participantUids, ['keep-pax']);
  assert.deepEqual(joinedSyncData.members.map((m) => m.id), ['m-owner', 'm-keep']);
  assert.equal(joinedSyncData.membersTotal, 2);
  assert.equal(
    (await db.collection('trip_member_sync').doc(joinedTripId).collection('join_signals').doc(userId).get()).exists,
    false,
  );
});

test('resolveServerSnapshotForLocalTrip preserves unsaved local itinerary edits when member sync refreshes', () => {
  const baseline: TripData = {
    ...structuredClone(initialTripData),
    id: 'trip-dirty-1',
    version: 3,
  };
  const baselineJson = getTripComparableJson(baseline);

  const dirtyLocal: TripData = {
    ...structuredClone(baseline),
    title: 'Tiêu đề mới chưa kịp lưu',
    budgetTotal: 99_000_000,
  };

  const serverFresh: TripData = {
    ...structuredClone(baseline),
    version: 4,
    joinCode: 'NEW999',
    participantUids: ['pax-new'],
    members: [
      ...baseline.members,
      {
        id: 'mem-new',
        name: 'Hành khách Mới',
        avatar: 'HM',
        role: 'Khách du lịch',
        phone: '0909123456',
        status: 'online',
        attendanceStatus: 'Có mặt',
        uid: 'pax-new',
        memberType: 'account',
      },
    ],
    membersTotal: baseline.members.length + 1,
    membersOnline: baseline.members.filter((m) => m.status === 'online').length + 1,
  };

  const dirtyOutcome = resolveServerSnapshotForLocalTrip(dirtyLocal, serverFresh, baselineJson);
  assert.equal(dirtyOutcome.shouldMarkClean, false);
  assert.equal(dirtyOutcome.nextTrip.title, 'Tiêu đề mới chưa kịp lưu');
  assert.equal(dirtyOutcome.nextTrip.budgetTotal, 99_000_000);
  assert.equal(dirtyOutcome.nextTrip.version, 4);
  assert.equal(dirtyOutcome.nextTrip.joinCode, 'NEW999');
  assert.deepEqual(dirtyOutcome.nextTrip.participantUids, ['pax-new']);
  assert.equal(dirtyOutcome.nextTrip.members.find((m) => m.id === 'mem-new')?.phone, '0909123456');

  const cleanOutcome = resolveServerSnapshotForLocalTrip(baseline, serverFresh, baselineJson);
  assert.equal(cleanOutcome.shouldMarkClean, true);
  assert.equal(cleanOutcome.nextTrip.title, serverFresh.title);
});

test('isPermissionDeniedError recognizes Firebase permission-denied errors and ignores unrelated ones', () => {
  assert.equal(isPermissionDeniedError({ code: 'permission-denied', message: 'Missing or insufficient permissions' }), true);
  assert.equal(isPermissionDeniedError(new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.')), true);
  assert.equal(isPermissionDeniedError(new Error('Network request failed')), false);
});

test('buildAIPlanWaypoints preserves openHours onto Waypoints', () => {
  const waypoints = buildAIPlanWaypoints('Đà Nẵng', 'Huế', [
    {
      location: 'Cầu Vàng Bà Nà',
      timeStart: '08:30',
      openHours: '07:30-17:30',
      coordinates: { lat: 15.9977, lng: 107.9881 },
    },
  ]);
  const stop = waypoints.find((w) => w.name === 'Cầu Vàng Bà Nà');
  assert.ok(stop);
  assert.equal(stop.openHours, '07:30-17:30');
  assert.equal(stop.arrivalTime, '08:30');
});
