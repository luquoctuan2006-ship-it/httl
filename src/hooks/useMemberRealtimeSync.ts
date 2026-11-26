import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { db, firebaseAuth, handleFirestoreError, OperationType } from '../firebase';
import {
  ackJoinSignal,
  clearAwaitingParticipantSync,
  emitJoinSignal,
  isAwaitingParticipantSync,
  isValidFirestoreRuleId,
  mergeMemberSyncIntoTrip,
  publishTripMemberSyncDoc,
  subscribeMyJoinSignalDoc,
  subscribeOwnerJoinSignals,
  subscribeTripMemberSyncDoc,
  TRIP_MEMBER_SYNC_COLLECTION,
  type TripMemberSyncDoc,
} from '../services/memberRealtimeSync';
import type { TripData } from '../types/travel';
import { getTripComparableJson } from '../utils/trip/tripRepository';

interface UseMemberRealtimeSyncOptions {
  trip: TripData | null;
  authUserId: string | null;
  authUserRole?: 'user' | 'admin';
  isOnline: boolean;
  hasConflict: boolean;
  latestTripRef: MutableRefObject<TripData | null>;
  lastSavedContentByTripIdRef: MutableRefObject<Record<string, string>>;
  latestServerVersionByTripIdRef: MutableRefObject<Record<string, number>>;
  setTrip: Dispatch<SetStateAction<TripData | null>>;
  setTrips: Dispatch<SetStateAction<TripData[]>>;
  fetchServerTripSnapshot: (tripId: string) => Promise<TripData | null>;
  applyAuthoritativeTripUpdate: (
    serverTrip: TripData,
    options?: { select?: boolean; prependIfNew?: boolean },
  ) => TripData;
}

export function useMemberRealtimeSync({
  trip,
  authUserId,
  authUserRole,
  isOnline,
  hasConflict,
  latestTripRef,
  lastSavedContentByTripIdRef,
  latestServerVersionByTripIdRef,
  setTrip,
  setTrips,
  fetchServerTripSnapshot,
  applyAuthoritativeTripUpdate,
}: UseMemberRealtimeSyncOptions) {
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'live'>('idle');
  const [canParticipantWriteSync, setCanParticipantWriteSync] = useState<boolean>(false);
  const lastSyncFingerprintRef = useRef<string>('');
  const canParticipantWriteSyncRef = useRef<boolean>(false);

  const activeTripId = trip?.id || '';
  const activeTripOwnerId = trip?.ownerId || '';
  const isSummary = Boolean(trip?.isSummary);
  const isOwner = Boolean(authUserId && activeTripOwnerId && authUserId === activeTripOwnerId);
  const isOwnerOrAdmin = Boolean(isOwner || authUserRole === 'admin');

  const computeSyncFingerprint = useCallback((docData: Pick<TripMemberSyncDoc, 'members' | 'joinCode' | 'joinCodeEnabled' | 'joinCodeExpiresAt' | 'participantUids'>) => {
    return JSON.stringify({
      members: docData.members.map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        status: m.status,
        attendanceStatus: m.attendanceStatus,
        specialPreference: m.specialPreference || '',
        uid: m.uid || '',
        memberType: m.memberType || '',
        invitedByUid: m.invitedByUid || '',
      })),
      joinCode: docData.joinCode || '',
      joinCodeEnabled: docData.joinCodeEnabled,
      joinCodeExpiresAt: docData.joinCodeExpiresAt ?? null,
      participantUids: docData.participantUids || [],
    });
  }, []);

  const refreshFromExpressAndPublishIfOwner = useCallback(
    async (tripId: string, shouldPublishOwner: boolean) => {
      const fresh = await fetchServerTripSnapshot(tripId);
      if (!fresh) return;
      const currentLocal = latestTripRef.current;
      const isCleanLocal =
        !currentLocal ||
        currentLocal.id !== tripId ||
        getTripComparableJson(currentLocal) === lastSavedContentByTripIdRef.current[tripId];

      if (isCleanLocal) {
        applyAuthoritativeTripUpdate(fresh);
      }
      if (shouldPublishOwner && authUserId && fresh.ownerId === authUserId) {
        await publishTripMemberSyncDoc(fresh, { actorUid: authUserId });
      }
    },
    [
      applyAuthoritativeTripUpdate,
      authUserId,
      fetchServerTripSnapshot,
      lastSavedContentByTripIdRef,
      latestTripRef,
    ],
  );

  // Publish owner updates & subscribe to real-time onSnapshot listeners
  useEffect(() => {
    canParticipantWriteSyncRef.current = false;
    setCanParticipantWriteSync(false);

    if (
      !db ||
      !firebaseAuth?.currentUser ||
      !authUserId ||
      !activeTripId ||
      isSummary ||
      !isOnline ||
      hasConflict ||
      !isValidFirestoreRuleId(activeTripId)
    ) {
      setSyncStatus('idle');
      return;
    }

    let cancelled = false;
    let unsubMain: (() => void) | null = null;
    let unsubSignals: (() => void) | null = null;
    let unsubMySignal: (() => void) | null = null;

    const handleIncomingSyncDoc = (syncDoc: TripMemberSyncDoc | null) => {
      if (cancelled) return;
      if (!syncDoc) {
        setSyncStatus(isOwner ? 'live' : 'idle');
        return;
      }

      if (!isOwner) {
        canParticipantWriteSyncRef.current = true;
        setCanParticipantWriteSync(true);
        clearAwaitingParticipantSync(activeTripId, authUserId);
      }
      setSyncStatus('live');

      const currentLocal = latestTripRef.current;
      if (!currentLocal || currentLocal.id !== activeTripId) return;

      const incomingFingerprint = computeSyncFingerprint(syncDoc);
      const localSyncMembers = (currentLocal.members || []).map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        status: m.status,
        attendanceStatus: m.attendanceStatus,
        specialPreference: m.specialPreference || '',
        uid: m.uid || '',
        memberType: m.memberType || '',
        invitedByUid: m.invitedByUid || '',
      }));
      const localFingerprint = JSON.stringify({
        members: localSyncMembers,
        joinCode: currentLocal.joinCode || '',
        joinCodeEnabled: currentLocal.joinCodeEnabled !== false,
        joinCodeExpiresAt: currentLocal.joinCodeExpiresAt ?? null,
        participantUids: currentLocal.participantUids || [],
      });

      if (incomingFingerprint === localFingerprint || incomingFingerprint === lastSyncFingerprintRef.current) {
        return;
      }
      lastSyncFingerprintRef.current = incomingFingerprint;

      // Immediately reflect member & join-code updates in React state while keeping local phones
      const merged = mergeMemberSyncIntoTrip(currentLocal, syncDoc);
      const wasCleanBefore =
        getTripComparableJson(currentLocal) === lastSavedContentByTripIdRef.current[activeTripId];

      setTrip((prev) => (prev?.id === activeTripId ? merged : prev));
      setTrips((prev) => prev.map((item) => (item.id === activeTripId ? merged : item)));
      if (wasCleanBefore) {
        lastSavedContentByTripIdRef.current[activeTripId] = getTripComparableJson(merged);
      }

      // Also sync Express server state if updated by another user
      if (syncDoc.updatedByUid !== authUserId) {
        void (async () => {
          const fresh = await fetchServerTripSnapshot(activeTripId);
          if (cancelled || !fresh) return;
          if (typeof fresh.version === 'number') {
            latestServerVersionByTripIdRef.current[fresh.id] = fresh.version;
          }
          const latestLocal = latestTripRef.current;
          if (!latestLocal || latestLocal.id !== activeTripId) return;
          applyAuthoritativeTripUpdate(fresh);
        })();
      }
    };

    const attachMainSnapshotListener = () => {
      if (cancelled || unsubMain) return;
      const syncPath = `${TRIP_MEMBER_SYNC_COLLECTION}/${activeTripId}`;
      unsubMain = subscribeTripMemberSyncDoc(
        activeTripId,
        handleIncomingSyncDoc,
        (error) => {
          // If participant gets permission-denied (e.g., removed from trip or awaiting owner sync),
          // emit signal once if still awaiting; otherwise raise structured FirestoreErrorInfo.
          const errMessage = error instanceof Error ? error.message : String(error);
          if (!isOwnerOrAdmin && errMessage.toLowerCase().includes('permission')) {
            canParticipantWriteSyncRef.current = false;
            setCanParticipantWriteSync(false);
          }
          handleFirestoreError(error, OperationType.GET, syncPath);
        },
      );
    };

    if (isOwner) {
      setSyncStatus('syncing');
      const liveTrip = latestTripRef.current;
      if (liveTrip && liveTrip.id === activeTripId && !liveTrip.isSummary) {
        void publishTripMemberSyncDoc(liveTrip, { actorUid: authUserId }).then(() => {
          if (!cancelled) {
            attachMainSnapshotListener();
          }
        });
      } else {
        attachMainSnapshotListener();
      }

      unsubSignals = subscribeOwnerJoinSignals(activeTripId, authUserId, (signals) => {
        if (cancelled || signals.length === 0) return;
        void (async () => {
          await refreshFromExpressAndPublishIfOwner(activeTripId, true);
          for (const sig of signals) {
            await ackJoinSignal(activeTripId, sig.signalUid);
          }
        })();
      });
    } else if (authUserRole === 'admin') {
      setSyncStatus('syncing');
      attachMainSnapshotListener();
    } else {
      // Participant flow: if awaiting owner sync after join, wait on own join_signal doc first
      // to avoid premature permission-denied before owner adds our UID to participantUids.
      const awaiting = isAwaitingParticipantSync(activeTripId, authUserId);
      if (awaiting && activeTripOwnerId) {
        setSyncStatus('syncing');
        void emitJoinSignal(activeTripId, activeTripOwnerId, 'joined', authUserId);
        unsubMySignal = subscribeMyJoinSignalDoc(activeTripId, authUserId, (signalStillPending) => {
          if (cancelled) return;
          if (!signalStillPending) {
            clearAwaitingParticipantSync(activeTripId, authUserId);
            unsubMySignal?.();
            unsubMySignal = null;
            attachMainSnapshotListener();
          }
        });
      } else {
        setSyncStatus('syncing');
        attachMainSnapshotListener();
      }
    }

    return () => {
      cancelled = true;
      unsubMain?.();
      unsubSignals?.();
      unsubMySignal?.();
    };
  }, [
    activeTripId,
    activeTripOwnerId,
    applyAuthoritativeTripUpdate,
    authUserId,
    authUserRole,
    computeSyncFingerprint,
    fetchServerTripSnapshot,
    hasConflict,
    isOnline,
    isOwner,
    isOwnerOrAdmin,
    isSummary,
    lastSavedContentByTripIdRef,
    latestServerVersionByTripIdRef,
    latestTripRef,
    refreshFromExpressAndPublishIfOwner,
    setTrip,
    setTrips,
  ]);

  const publishMemberChange = useCallback(
    async (updatedTrip: TripData) => {
      if (!authUserId || !firebaseAuth?.currentUser || !db || updatedTrip.isSummary) return;
      const isTripOwnerNow = Boolean(updatedTrip.ownerId && updatedTrip.ownerId === authUserId);
      if (isTripOwnerNow) {
        await publishTripMemberSyncDoc(updatedTrip, { actorUid: authUserId });
        return;
      }
      if (canParticipantWriteSyncRef.current) {
        await publishTripMemberSyncDoc(updatedTrip, {
          actorUid: authUserId,
          allowParticipantUpdate: true,
        });
        return;
      }
      if (updatedTrip.ownerId) {
        await emitJoinSignal(updatedTrip.id, updatedTrip.ownerId, 'joined', authUserId);
      }
    },
    [authUserId],
  );

  return {
    syncStatus,
    isMemberRealtimeConnected: syncStatus === 'live',
    canParticipantWriteSync,
    publishMemberChange,
  };
}
