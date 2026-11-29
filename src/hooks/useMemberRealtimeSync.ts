import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { db, firebaseAuth, OperationType } from '../firebase';
import {
  ackJoinSignal,
  clearAwaitingParticipantSync,
  emitJoinSignal,
  isAwaitingParticipantSync,
  isPermissionDeniedError,
  isValidFirestoreRuleId,
  JOIN_SIGNALS_SUBCOLLECTION,
  logFirestoreSyncWarning,
  mergeMemberSyncIntoTrip,
  publishTripMemberSyncDoc,
  resolveServerSnapshotForLocalTrip,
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

  const computeTripFingerprint = useCallback(
    (source: {
      members?: Array<{
        id: string;
        name: string;
        role: string;
        status: string;
        attendanceStatus?: string;
        specialPreference?: string;
        uid?: string;
        memberType?: string;
        invitedByUid?: string;
      }>;
      joinCode?: string;
      joinCodeEnabled?: boolean;
      joinCodeExpiresAt?: string | null;
      participantUids?: string[];
    }) => {
      return JSON.stringify({
        members: (source.members || []).map((m) => ({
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
        joinCode: source.joinCode || '',
        joinCodeEnabled: source.joinCodeEnabled !== false,
        joinCodeExpiresAt: source.joinCodeExpiresAt ?? null,
        participantUids: source.participantUids || [],
      });
    },
    [],
  );

  const computeSyncFingerprint = useCallback(
    (docData: Pick<TripMemberSyncDoc, 'members' | 'joinCode' | 'joinCodeEnabled' | 'joinCodeExpiresAt' | 'participantUids'>) =>
      computeTripFingerprint(docData),
    [computeTripFingerprint],
  );

  const refreshFromExpressAndPublishIfOwner = useCallback(
    async (tripId: string, shouldPublishOwner: boolean) => {
      try {
        const fresh = await fetchServerTripSnapshot(tripId);
        if (!fresh) return;
        const currentLocal = latestTripRef.current;
        if (!currentLocal || currentLocal.id !== tripId) {
          applyAuthoritativeTripUpdate(fresh);
        } else {
          const resolved = resolveServerSnapshotForLocalTrip(
            currentLocal,
            fresh,
            lastSavedContentByTripIdRef.current[tripId],
          );
          if (resolved.shouldMarkClean) {
            applyAuthoritativeTripUpdate(fresh);
          } else {
            if (typeof fresh.version === 'number') {
              latestServerVersionByTripIdRef.current[fresh.id] = fresh.version;
            }
            setTrip((prev) => (prev?.id === tripId ? resolved.nextTrip : prev));
            setTrips((prev) => prev.map((item) => (item.id === tripId ? resolved.nextTrip : item)));
          }
        }
        if (shouldPublishOwner && authUserId && fresh.ownerId === authUserId) {
          await publishTripMemberSyncDoc(fresh, { actorUid: authUserId });
        }
      } catch (err) {
        console.warn('Không thể làm mới trạng thái thành viên:', err);
      }
    },
    [
      applyAuthoritativeTripUpdate,
      authUserId,
      fetchServerTripSnapshot,
      lastSavedContentByTripIdRef,
      latestServerVersionByTripIdRef,
      latestTripRef,
      setTrip,
      setTrips,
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
    let attemptedJoinSignalRecovery = false;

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

      // Also sync Express server state if updated by another user or another tab, preserving unsaved local edits
      void (async () => {
        try {
          const fresh = await fetchServerTripSnapshot(activeTripId);
          if (cancelled || !fresh) return;
          if (typeof fresh.version === 'number') {
            latestServerVersionByTripIdRef.current[fresh.id] = fresh.version;
          }
          const latestLocal = latestTripRef.current;
          if (!latestLocal || latestLocal.id !== activeTripId) return;
          const resolved = resolveServerSnapshotForLocalTrip(
            latestLocal,
            fresh,
            lastSavedContentByTripIdRef.current[activeTripId],
          );
          if (resolved.shouldMarkClean) {
            applyAuthoritativeTripUpdate(fresh);
          } else {
            setTrip((prev) => (prev?.id === activeTripId ? resolved.nextTrip : prev));
            setTrips((prev) => prev.map((item) => (item.id === activeTripId ? resolved.nextTrip : item)));
          }
        } catch (err) {
          console.warn('Không thể đồng bộ bản mới từ máy chủ:', err);
        }
      })();
    };

    const startParticipantSignalWatch = async () => {
      if (cancelled || !activeTripOwnerId || unsubMySignal) return;
      setSyncStatus('syncing');
      const signalPath = `${TRIP_MEMBER_SYNC_COLLECTION}/${activeTripId}/${JOIN_SIGNALS_SUBCOLLECTION}/${authUserId}`;
      const emitted = await emitJoinSignal(activeTripId, activeTripOwnerId, 'joined', authUserId);
      if (cancelled) return;
      if (!emitted) {
        setSyncStatus('idle');
        return;
      }
      unsubMySignal = subscribeMyJoinSignalDoc(
        activeTripId,
        authUserId,
        (signalStillPending) => {
          if (cancelled) return;
          if (!signalStillPending) {
            clearAwaitingParticipantSync(activeTripId, authUserId);
            unsubMySignal?.();
            unsubMySignal = null;
            attachMainSnapshotListener();
          }
        },
        (error) => {
          logFirestoreSyncWarning(error, OperationType.GET, signalPath);
          unsubMySignal?.();
          unsubMySignal = null;
          setSyncStatus('idle');
        },
      );
    };

    const attachMainSnapshotListener = () => {
      if (cancelled || unsubMain) return;
      const syncPath = `${TRIP_MEMBER_SYNC_COLLECTION}/${activeTripId}`;
      unsubMain = subscribeTripMemberSyncDoc(
        activeTripId,
        handleIncomingSyncDoc,
        (error) => {
          logFirestoreSyncWarning(error, OperationType.GET, syncPath);
          setSyncStatus('idle');
          if (!isOwnerOrAdmin && isPermissionDeniedError(error)) {
            canParticipantWriteSyncRef.current = false;
            setCanParticipantWriteSync(false);
            unsubMain?.();
            unsubMain = null;
            if (!attemptedJoinSignalRecovery && activeTripOwnerId) {
              attemptedJoinSignalRecovery = true;
              void startParticipantSignalWatch();
            }
          }
        },
      );
    };

    if (isOwner) {
      setSyncStatus('syncing');
      const liveTrip = latestTripRef.current;
      if (liveTrip && liveTrip.id === activeTripId && !liveTrip.isSummary) {
        void publishTripMemberSyncDoc(liveTrip, { actorUid: authUserId })
          .catch(() => false)
          .then(() => {
            if (!cancelled) {
              attachMainSnapshotListener();
            }
          });
      } else {
        attachMainSnapshotListener();
      }

      const signalsListPath = `${TRIP_MEMBER_SYNC_COLLECTION}/${activeTripId}/${JOIN_SIGNALS_SUBCOLLECTION}`;
      unsubSignals = subscribeOwnerJoinSignals(
        activeTripId,
        authUserId,
        (signals) => {
          if (cancelled || signals.length === 0) return;
          void (async () => {
            try {
              await refreshFromExpressAndPublishIfOwner(activeTripId, true);
              for (const sig of signals) {
                await ackJoinSignal(activeTripId, sig.signalUid);
              }
            } catch (err) {
              console.warn('Lỗi xử lý tín hiệu thành viên:', err);
            }
          })();
        },
        (error) => {
          logFirestoreSyncWarning(error, OperationType.LIST, signalsListPath);
        },
      );
    } else if (authUserRole === 'admin') {
      setSyncStatus('syncing');
      attachMainSnapshotListener();
    } else {
      // Participant flow: if awaiting owner sync after join, wait on own join_signal doc first
      // to avoid premature permission-denied before owner adds our UID to participantUids.
      const awaiting = isAwaitingParticipantSync(activeTripId, authUserId);
      if (awaiting && activeTripOwnerId) {
        attemptedJoinSignalRecovery = true;
        void startParticipantSignalWatch();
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
      if (updatedTrip.id === activeTripId) {
        lastSyncFingerprintRef.current = computeTripFingerprint(updatedTrip);
      }
      try {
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
      } catch (err) {
        console.warn('Không thể đồng bộ thay đổi thành viên thời gian thực:', err);
      }
    },
    [activeTripId, authUserId, computeTripFingerprint],
  );

  return {
    syncStatus,
    isMemberRealtimeConnected: syncStatus === 'live',
    canParticipantWriteSync,
    publishMemberChange,
  };
}
