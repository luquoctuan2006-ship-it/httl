import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, firebaseAuth, OperationType, type FirestoreErrorInfo } from '../firebase';
import type { TripData, TripMember } from '../types/travel';
import { getMemberInitials, normalizeJoinCode } from '../utils/trip/tripJoinHelpers';
import { getTripComparableJson } from '../utils/trip/tripRepository';

export const TRIP_MEMBER_SYNC_COLLECTION = 'trip_member_sync';
export const JOIN_SIGNALS_SUBCOLLECTION = 'join_signals';
const RULE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const AWAITING_SYNC_STORAGE_PREFIX = 'voyager_awaiting_member_sync_v1_';

export interface MemberSyncItem {
  id: string;
  name: string;
  avatar: string;
  role: string;
  status: 'online' | 'busy' | 'offline';
  attendanceStatus?: 'Có mặt' | 'Vắng mặt' | 'Chưa điểm danh';
  specialPreference?: string;
  uid?: string;
  memberType?: 'account' | 'guest' | 'manual';
  invitedByUid?: string;
  invitedByName?: string;
}

export interface TripMemberSyncDoc {
  tripId: string;
  ownerId: string;
  participantUids: string[];
  members: MemberSyncItem[];
  membersTotal: number;
  membersOnline: number;
  membersStatus: string;
  joinCode?: string;
  joinCodeEnabled: boolean;
  joinCodeExpiresAt?: string | null;
  version: number;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface JoinSignalDoc {
  tripId: string;
  ownerId: string;
  actorUid: string;
  action: 'joined' | 'left';
  updatedAt?: unknown;
}

export function isValidFirestoreRuleId(value: unknown): value is string {
  return typeof value === 'string' && RULE_ID_REGEX.test(value);
}

export function isPermissionDeniedError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'permission-denied') return true;
  const msg = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  return msg.includes('permission-denied') || msg.includes('missing or insufficient permissions') || msg.includes('permission');
}

export function logFirestoreSyncWarning(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): FirestoreErrorInfo {
  const currentUser = firebaseAuth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.warn('Firestore Sync Warning:', JSON.stringify(errInfo));
  return errInfo;
}

function getAwaitingSyncStorageKey(tripId: string, uid: string): string {
  return `${AWAITING_SYNC_STORAGE_PREFIX}${tripId}_${uid}`;
}

export function markAwaitingParticipantSync(tripId: string, uid: string): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(getAwaitingSyncStorageKey(tripId, uid), '1');
  } catch {
    // Ignore storage errors
  }
}

export function clearAwaitingParticipantSync(tripId: string, uid: string): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(getAwaitingSyncStorageKey(tripId, uid));
  } catch {
    // Ignore storage errors
  }
}

export function isAwaitingParticipantSync(tripId: string, uid: string): boolean {
  if (typeof window === 'undefined' || !window.sessionStorage) return false;
  try {
    return window.sessionStorage.getItem(getAwaitingSyncStorageKey(tripId, uid)) === '1';
  } catch {
    return false;
  }
}

export function sanitizeMemberForSync(member: TripMember): MemberSyncItem {
  const safeName = (member.name || 'Thành viên').trim().slice(0, 120) || 'Thành viên';
  const safeId =
    typeof member.id === 'string' && member.id.trim().length > 0
      ? member.id.trim().slice(0, 128)
      : `mem-${Date.now()}`;
  const safeAvatar = (member.avatar || getMemberInitials(safeName)).trim().slice(0, 16) || 'TV';
  const safeRole = (member.role || 'Khách du lịch').trim().slice(0, 64) || 'Khách du lịch';
  const safeStatus: MemberSyncItem['status'] =
    member.status === 'online' || member.status === 'busy' || member.status === 'offline'
      ? member.status
      : 'offline';

  const item: MemberSyncItem = {
    id: safeId,
    name: safeName,
    avatar: safeAvatar,
    role: safeRole,
    status: safeStatus,
  };

  if (
    member.attendanceStatus === 'Có mặt' ||
    member.attendanceStatus === 'Vắng mặt' ||
    member.attendanceStatus === 'Chưa điểm danh'
  ) {
    item.attendanceStatus = member.attendanceStatus;
  }

  const trimmedPref = typeof member.specialPreference === 'string' ? member.specialPreference.trim().slice(0, 300) : '';
  if (trimmedPref) {
    item.specialPreference = trimmedPref;
  }

  if (isValidFirestoreRuleId(member.uid)) {
    item.uid = member.uid;
  }

  if (member.memberType === 'account' || member.memberType === 'guest' || member.memberType === 'manual') {
    item.memberType = member.memberType;
  }

  if (isValidFirestoreRuleId(member.invitedByUid)) {
    item.invitedByUid = member.invitedByUid;
  }

  const trimmedInviter =
    typeof member.invitedByName === 'string' ? member.invitedByName.trim().slice(0, 120) : '';
  if (trimmedInviter) {
    item.invitedByName = trimmedInviter;
  }

  return item;
}

export function collectSyncParticipantUids(trip: TripData): string[] {
  const uidSet = new Set<string>();
  const ownerId = isValidFirestoreRuleId(trip.ownerId) ? trip.ownerId : '';
  for (const uid of trip.participantUids || []) {
    if (isValidFirestoreRuleId(uid) && uid !== ownerId) {
      uidSet.add(uid);
    }
  }
  for (const member of trip.members || []) {
    if (member.memberType !== 'guest' && isValidFirestoreRuleId(member.uid) && member.uid !== ownerId) {
      uidSet.add(member.uid);
    }
  }
  return Array.from(uidSet).slice(0, 100);
}

export function buildMemberSyncFields(trip: TripData, actorUid: string) {
  const members = (Array.isArray(trip.members) ? trip.members : [])
    .slice(0, 100)
    .map(sanitizeMemberForSync);
  const presentCount = members.filter((m) => m.attendanceStatus === 'Có mặt').length;
  const membersTotal = members.length;
  const membersOnline = members.filter((m) => m.status === 'online').length;
  const membersStatus =
    typeof trip.membersStatus === 'string' && trip.membersStatus.trim()
      ? trip.membersStatus.trim().slice(0, 80)
      : `${presentCount}/${membersTotal} đã điểm danh`;
  const rawVersion = typeof trip.version === 'number' && Number.isFinite(trip.version) ? Math.floor(trip.version) : 0;
  const version = Math.min(1_000_000, Math.max(0, rawVersion));

  return {
    members,
    membersTotal,
    membersOnline,
    membersStatus,
    version,
    updatedByUid: actorUid,
    updatedAt: serverTimestamp(),
  };
}

export function buildTripMemberSyncPayload(trip: TripData, actorUid: string): TripMemberSyncDoc | null {
  if (!isValidFirestoreRuleId(trip.id) || !isValidFirestoreRuleId(trip.ownerId) || !isValidFirestoreRuleId(actorUid)) {
    return null;
  }

  const normalizedJoinCode = normalizeJoinCode(trip.joinCode || '');
  const safeExpiresAt =
    trip.joinCodeExpiresAt === null
      ? null
      : typeof trip.joinCodeExpiresAt === 'string' && trip.joinCodeExpiresAt.trim()
        ? trip.joinCodeExpiresAt.trim().slice(0, 64)
        : null;

  const base = buildMemberSyncFields(trip, actorUid);
  const payload: TripMemberSyncDoc = {
    tripId: trip.id,
    ownerId: trip.ownerId,
    participantUids: collectSyncParticipantUids(trip),
    joinCodeEnabled: trip.joinCodeEnabled !== false,
    joinCodeExpiresAt: safeExpiresAt,
    ...base,
  };

  if (normalizedJoinCode && /^[A-Z0-9]{1,12}$/.test(normalizedJoinCode)) {
    payload.joinCode = normalizedJoinCode;
  }

  return payload;
}

export async function publishTripMemberSyncDoc(
  trip: TripData,
  options?: { allowParticipantUpdate?: boolean; actorUid?: string },
): Promise<boolean> {
  if (!db || trip.isSummary) return false;
  const actorUid = options?.actorUid || firebaseAuth?.currentUser?.uid;
  if (!actorUid || !firebaseAuth?.currentUser) return false;
  if (!isValidFirestoreRuleId(trip.id) || !isValidFirestoreRuleId(actorUid)) return false;

  const isOwner = Boolean(trip.ownerId && trip.ownerId === actorUid);
  const path = `${TRIP_MEMBER_SYNC_COLLECTION}/${trip.id}`;
  const docRef = doc(db, TRIP_MEMBER_SYNC_COLLECTION, trip.id);

  if (isOwner) {
    const payload = buildTripMemberSyncPayload(trip, actorUid);
    if (!payload) return false;
    try {
      await setDoc(docRef, payload);
      return true;
    } catch (error) {
      logFirestoreSyncWarning(error, OperationType.WRITE, path);
      return false;
    }
  }

  if (!options?.allowParticipantUpdate) {
    return false;
  }

  const participantFields = buildMemberSyncFields(trip, actorUid);
  try {
    await updateDoc(docRef, participantFields);
    return true;
  } catch (error) {
    logFirestoreSyncWarning(error, OperationType.UPDATE, path);
    return false;
  }
}

export async function emitJoinSignal(
  tripId: string,
  ownerId: string | undefined,
  action: 'joined' | 'left',
  actorUidOverride?: string,
): Promise<boolean> {
  if (!db || !firebaseAuth?.currentUser) return false;
  const actorUid = actorUidOverride || firebaseAuth.currentUser.uid;
  if (!isValidFirestoreRuleId(tripId) || !isValidFirestoreRuleId(ownerId) || !isValidFirestoreRuleId(actorUid)) {
    return false;
  }
  if (ownerId === actorUid) return false;

  const path = `${TRIP_MEMBER_SYNC_COLLECTION}/${tripId}/${JOIN_SIGNALS_SUBCOLLECTION}/${actorUid}`;
  const signalRef = doc(db, TRIP_MEMBER_SYNC_COLLECTION, tripId, JOIN_SIGNALS_SUBCOLLECTION, actorUid);
  try {
    await setDoc(signalRef, {
      tripId,
      ownerId,
      actorUid,
      action,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    // Only fail loudly via handleFirestoreError if parent sync doc already existed and rejected us;
    // legacy trips without a parent sync doc may not have trip_member_sync/{tripId} yet.
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`Join signal could not be emitted yet (${path}):`, message);
    return false;
  }
}

export function subscribeTripMemberSyncDoc(
  tripId: string,
  onData: (data: TripMemberSyncDoc | null) => void,
  onPermissionOrSyncError?: (error: unknown) => void,
): Unsubscribe {
  if (!db || !isValidFirestoreRuleId(tripId)) {
    return () => {};
  }
  const path = `${TRIP_MEMBER_SYNC_COLLECTION}/${tripId}`;
  const docRef = doc(db, TRIP_MEMBER_SYNC_COLLECTION, tripId);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(snapshot.data() as TripMemberSyncDoc);
    },
    (error) => {
      if (onPermissionOrSyncError) {
        onPermissionOrSyncError(error);
        return;
      }
      logFirestoreSyncWarning(error, OperationType.GET, path);
    },
  );
}

export function subscribeOwnerJoinSignals(
  tripId: string,
  ownerUid: string,
  onSignals: (signals: Array<{ signalUid: string; data: JoinSignalDoc }>) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  if (!db || !isValidFirestoreRuleId(tripId) || !isValidFirestoreRuleId(ownerUid)) {
    return () => {};
  }
  const path = `${TRIP_MEMBER_SYNC_COLLECTION}/${tripId}/${JOIN_SIGNALS_SUBCOLLECTION}`;
  const q = query(
    collection(db, TRIP_MEMBER_SYNC_COLLECTION, tripId, JOIN_SIGNALS_SUBCOLLECTION),
    where('ownerId', '==', ownerUid),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Array<{ signalUid: string; data: JoinSignalDoc }> = [];
      snapshot.forEach((docSnap) => {
        items.push({
          signalUid: docSnap.id,
          data: docSnap.data() as JoinSignalDoc,
        });
      });
      onSignals(items);
    },
    (error) => {
      if (onError) {
        onError(error);
        return;
      }
      logFirestoreSyncWarning(error, OperationType.LIST, path);
    },
  );
}

export function subscribeMyJoinSignalDoc(
  tripId: string,
  myUid: string,
  onExistsChange: (exists: boolean) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  if (!db || !isValidFirestoreRuleId(tripId) || !isValidFirestoreRuleId(myUid)) {
    return () => {};
  }
  const path = `${TRIP_MEMBER_SYNC_COLLECTION}/${tripId}/${JOIN_SIGNALS_SUBCOLLECTION}/${myUid}`;
  const signalRef = doc(db, TRIP_MEMBER_SYNC_COLLECTION, tripId, JOIN_SIGNALS_SUBCOLLECTION, myUid);
  return onSnapshot(
    signalRef,
    (snapshot) => {
      onExistsChange(snapshot.exists());
    },
    (error) => {
      if (onError) {
        onError(error);
        return;
      }
      logFirestoreSyncWarning(error, OperationType.GET, path);
    },
  );
}

export async function ackJoinSignal(tripId: string, signalUid: string): Promise<void> {
  if (!db || !isValidFirestoreRuleId(tripId) || !isValidFirestoreRuleId(signalUid)) return;
  const path = `${TRIP_MEMBER_SYNC_COLLECTION}/${tripId}/${JOIN_SIGNALS_SUBCOLLECTION}/${signalUid}`;
  try {
    await deleteDoc(doc(db, TRIP_MEMBER_SYNC_COLLECTION, tripId, JOIN_SIGNALS_SUBCOLLECTION, signalUid));
  } catch (error) {
    logFirestoreSyncWarning(error, OperationType.DELETE, path);
  }
}

export function mergeMemberSyncIntoTrip(
  currentTrip: TripData,
  syncDoc: TripMemberSyncDoc,
): TripData {
  const existingPhoneById = new Map<string, string>();
  for (const existingMember of currentTrip.members || []) {
    if (existingMember.id && existingMember.phone) {
      existingPhoneById.set(existingMember.id, existingMember.phone);
    }
  }

  const mergedMembers: TripMember[] = (syncDoc.members || []).map((item) => ({
    id: item.id,
    name: item.name,
    avatar: item.avatar,
    role: item.role,
    phone: existingPhoneById.get(item.id) || '',
    status: item.status,
    attendanceStatus: item.attendanceStatus || 'Chưa điểm danh',
    ...(item.specialPreference ? { specialPreference: item.specialPreference } : {}),
    ...(item.uid ? { uid: item.uid } : {}),
    ...(item.memberType ? { memberType: item.memberType } : {}),
    ...(item.invitedByUid ? { invitedByUid: item.invitedByUid } : {}),
    ...(item.invitedByName ? { invitedByName: item.invitedByName } : {}),
  }));

  return {
    ...currentTrip,
    members: mergedMembers,
    membersTotal: syncDoc.membersTotal ?? mergedMembers.length,
    membersOnline:
      syncDoc.membersOnline ?? mergedMembers.filter((m) => m.status === 'online').length,
    membersStatus: syncDoc.membersStatus || currentTrip.membersStatus,
    ...(syncDoc.joinCode !== undefined ? { joinCode: syncDoc.joinCode } : {}),
    joinCodeEnabled: syncDoc.joinCodeEnabled,
    ...(syncDoc.joinCodeExpiresAt !== undefined
      ? { joinCodeExpiresAt: syncDoc.joinCodeExpiresAt }
      : {}),
  };
}

export function resolveServerSnapshotForLocalTrip(
  currentLocal: TripData,
  fresh: TripData,
  lastSavedContentJson?: string,
): { nextTrip: TripData; shouldMarkClean: boolean } {
  const isCleanLocal =
    !lastSavedContentJson ||
    getTripComparableJson(currentLocal) === lastSavedContentJson;

  if (isCleanLocal) {
    return { nextTrip: fresh, shouldMarkClean: true };
  }

  const nextTrip: TripData = {
    ...currentLocal,
    members: fresh.members,
    membersTotal: fresh.membersTotal,
    membersOnline: fresh.membersOnline,
    membersStatus: fresh.membersStatus,
    ...(fresh.joinCode !== undefined ? { joinCode: fresh.joinCode } : {}),
    ...(fresh.joinCodeEnabled !== undefined ? { joinCodeEnabled: fresh.joinCodeEnabled } : {}),
    ...(fresh.joinCodeExpiresAt !== undefined ? { joinCodeExpiresAt: fresh.joinCodeExpiresAt } : {}),
    telematics: {
      ...currentLocal.telematics,
      passengerCount: fresh.telematics?.passengerCount ?? currentLocal.telematics?.passengerCount,
    },
    ...(typeof fresh.version === 'number' ? { version: fresh.version } : {}),
  };

  if (Array.isArray(fresh.participantUids)) {
    nextTrip.participantUids = fresh.participantUids;
  } else {
    delete nextTrip.participantUids;
  }

  return { nextTrip, shouldMarkClean: false };
}
