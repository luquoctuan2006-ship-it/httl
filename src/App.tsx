/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { safeJsonResponse } from './api';
import { useAuthSession } from './hooks/useAuthSession';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useRealtimeAlertScanner } from './hooks/useRealtimeAlertScanner';
import { useMemberRealtimeSync } from './hooks/useMemberRealtimeSync';
import { useTripActions } from './hooks/useTripActions';
import { useTripPersistence } from './hooks/useTripPersistence';
import type { Activity, GuestTripData, TripData } from './types/travel';
import {
  clearGuestCodeFromUrl,
  clearStoredGuestSession,
  extractGuestCodeFromUrl,
  loadStoredGuestSession,
  saveStoredGuestSession,
  type ActiveGuestSession,
} from './utils/client/guestSession';
import {
  isJoinCodeExpired,
  isUserTripOwnerOrAdmin,
  isValidJoinCodeFormat,
  normalizeJoinCode,
} from './utils/trip/tripJoinHelpers';

const AuthScreen = lazy(() =>
  import('./components/auth/AuthScreen').then((m) => ({ default: m.AuthScreen })),
);
const GuestTripView = lazy(() =>
  import('./components/guest/GuestTripView').then((m) => ({ default: m.GuestTripView })),
);
const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const UserDashboard = lazy(() =>
  import('./components/dashboard/UserDashboard').then((m) => ({ default: m.UserDashboard })),
);
const TripPlannerModal = lazy(() =>
  import('./components/modals/TripPlannerModal').then((m) => ({ default: m.TripPlannerModal })),
);
const ScheduleOptimizeModal = lazy(() =>
  import('./components/modals/ScheduleOptimizeModal').then((m) => ({ default: m.ScheduleOptimizeModal })),
);
const EditTripModal = lazy(() =>
  import('./components/modals/EditTripModal').then((m) => ({ default: m.EditTripModal })),
);
const JoinTripModal = lazy(() =>
  import('./components/modals/JoinTripModal').then((m) => ({ default: m.JoinTripModal })),
);
const AccountModal = lazy(() =>
  import('./components/modals/AccountModal').then((m) => ({ default: m.AccountModal })),
);
const SyncConflictModal = lazy(() =>
  import('./components/modals/SyncConflictModal').then((m) => ({ default: m.SyncConflictModal })),
);

const FullPageLoadingFallback = ({ message = 'Đang tải giao diện...' }: { message?: string }) => (
  <div className="min-h-screen bg-white flex items-center justify-center text-sm text-zinc-600 font-medium">
    {message}
  </div>
);

export default function App() {
  const { authUser, authUserId, authLoading, clearAuthUser, updateAuthUserName } = useAuthSession();
  const isOnline = useOnlineStatus();

  const [currentTab, setCurrentTab] = useState<string>('schedule');
  const prevAuthSessionRef = useRef<string>('');
  const [currentDayIndex, setCurrentDayIndex] = useState<number>(1);
  const [filterMode, setFilterMode] = useState<'timeline' | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modals & toast state
  const [isAIPlannerOpen, setIsAIPlannerOpen] = useState<boolean>(false);
  const [plannerInitialTab, setPlannerInitialTab] = useState<'traditional' | 'ai'>('traditional');
  const [scheduleOptimizeModal, setScheduleOptimizeModal] = useState<{
    open: boolean;
    tab: 'arrange' | 'ai';
  }>({ open: false, tab: 'arrange' });
  const [isAddActivityOpen, setIsAddActivityOpen] = useState<boolean>(false);
  const [isAlertsModalOpen, setIsAlertsModalOpen] = useState<boolean>(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState<boolean>(false);
  const [isJoinTripModalOpen, setIsJoinTripModalOpen] = useState<boolean>(false);
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
  const [isEditTripModalOpen, setIsEditTripModalOpen] = useState<boolean>(false);
  const [tripToEdit, setTripToEdit] = useState<TripData | null>(null);
  const [urlGuestCode] = useState<string>(() => extractGuestCodeFromUrl());
  const [guestSession, setGuestSession] = useState<ActiveGuestSession | null>(null);
  const guestRestoreAttemptedRef = useRef<boolean>(false);
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type: 'success' | 'error' | 'info';
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  const isAdminMode = authUser?.role === 'admin';

  useEffect(() => {
    const sessionKey = authUser ? `${authUser.id}:${authUser.role}` : '';
    if (sessionKey && prevAuthSessionRef.current !== sessionKey) {
      prevAuthSessionRef.current = sessionKey;
      setCurrentTab(authUser?.role === 'admin' ? 'trips' : 'schedule');
    } else if (!sessionKey) {
      prevAuthSessionRef.current = '';
    }
  }, [authUser]);

  const showToast = useCallback((
    text: string,
    type: 'success' | 'error' | 'info' = 'success',
    actionLabel?: string,
    onAction?: () => void,
  ) => {
    setToastMessage({ text, type, actionLabel, onAction });
    window.setTimeout(() => {
      setToastMessage((current) => (current?.text === text ? null : current));
    }, 4500);
  }, []);

  const handleClearAuthAndGuest = useCallback(() => {
    setGuestSession((prev) => (prev?.enteredFromAccount ? null : prev));
    clearAuthUser();
  }, [clearAuthUser]);

  const persistence = useTripPersistence({
    authUserId,
    authUserRole: authUser?.role,
    isOnline,
    onClearAuthUser: handleClearAuthAndGuest,
    setCurrentDayIndex,
    showToast,
  });

  const canScanActiveTrip = Boolean(
    authUser &&
      persistence.trip &&
      isUserTripOwnerOrAdmin(persistence.trip, authUserId, authUser.role),
  );

  const {
    notificationsEnabled,
    isScanningAlerts,
    handleToggleNotifications,
    handleScanRealtimeAlerts,
  } = useRealtimeAlertScanner({
    authUserId,
    activeTripId: persistence.trip?.id,
    canScanAlerts: canScanActiveTrip,
    isOnline,
    loadedTripUserId: persistence.loadedTripUserId,
    hasConflict: Boolean(persistence.conflictState),
    latestTripRef: persistence.latestTripRef,
    lastSavedContentByTripIdRef: persistence.lastSavedContentByTripIdRef,
    latestServerVersionByTripIdRef: persistence.latestServerVersionByTripIdRef,
    saveQueueRef: persistence.saveQueueRef,
    setTrip: persistence.setTrip,
    setFirebaseStatus: persistence.setFirebaseStatus,
    saveTripToFirestore: persistence.saveTripToFirestore,
    showToast,
  });

  const memberSync = useMemberRealtimeSync({
    trip: persistence.trip,
    authUserId,
    authUserRole: authUser?.role,
    isOnline,
    hasConflict: Boolean(persistence.conflictState),
    latestTripRef: persistence.latestTripRef,
    lastSavedContentByTripIdRef: persistence.lastSavedContentByTripIdRef,
    latestServerVersionByTripIdRef: persistence.latestServerVersionByTripIdRef,
    setTrip: persistence.setTrip,
    setTrips: persistence.setTrips,
    fetchServerTripSnapshot: persistence.fetchServerTripSnapshot,
    applyAuthoritativeTripUpdate: persistence.applyAuthoritativeTripUpdate,
  });

  const actions = useTripActions({
    trip: persistence.trip,
    trips: persistence.trips,
    authUserId,
    authUserRole: authUser?.role,
    currentDayIndex,
    setTrip: persistence.setTrip,
    setTrips: persistence.setTrips,
    setCurrentDayIndex,
    setCurrentTab,
    setSelectedActivity,
    tripToEdit,
    setTripToEdit,
    setIsEditTripModalOpen,
    setIsAIPlannerOpen,
    setPlannerInitialTab,
    setScheduleOptimizeModal,
    saveTripToFirestore: persistence.saveTripToFirestore,
    executeTripPut: persistence.executeTripPut,
    fetchServerTripSnapshot: persistence.fetchServerTripSnapshot,
    ensureFullTrip: persistence.ensureFullTrip,
    applyAuthoritativeTripUpdate: persistence.applyAuthoritativeTripUpdate,
    removeTripFromLocalState: persistence.removeTripFromLocalState,
    performSignOutAndClearCache: persistence.performSignOutAndClearCache,
    setConflictState: persistence.setConflictState,
    saveQueueRef: persistence.saveQueueRef,
    lastSavedContentByTripIdRef: persistence.lastSavedContentByTripIdRef,
    latestServerVersionByTripIdRef: persistence.latestServerVersionByTripIdRef,
    publishMemberChange: memberSync.publishMemberChange,
    showToast,
  });

  const handleOpenGuestModeWithCode = useCallback(
    async (rawCode: string, guestName?: string, enteredFromAccount = true) => {
      const cleanCode = normalizeJoinCode(rawCode);
      if (!isValidJoinCodeFormat(cleanCode)) {
        showToast('Mã tham gia chưa hợp lệ.', 'error');
        return;
      }

      try {
        const response = await fetch('/api/guest/access', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            joinCode: cleanCode,
            guestName: guestName?.trim() || undefined,
          }),
        });
        const result = await safeJsonResponse<{
          success?: boolean;
          error?: string;
          joinCode?: string;
          guestName?: string;
          trip?: GuestTripData;
        }>(response);

        if (!response.ok || !result?.success || !result.trip) {
          throw new Error(result?.error || 'Không thể mở giao diện Hành khách bằng mã này.');
        }

        if (isJoinCodeExpired(result.trip)) {
          if (!enteredFromAccount) {
            clearStoredGuestSession();
          }
          throw new Error('Mã tham gia chuyến đi đã hết hạn và tự động bị khóa.');
        }

        const resolvedName = result.guestName || guestName?.trim() || 'Hành khách';
        const resolvedCode = result.joinCode || cleanCode;
        const nowIso = new Date().toISOString();
        if (!enteredFromAccount) {
          saveStoredGuestSession(resolvedCode, resolvedName, result.trip);
          clearGuestCodeFromUrl();
        }
        setGuestSession({
          joinCode: resolvedCode,
          guestName: resolvedName,
          trip: result.trip,
          enteredFromAccount,
          cachedAt: nowIso,
        });
      } catch (error) {
        if (!enteredFromAccount && (typeof navigator === 'undefined' || !navigator.onLine)) {
          const stored = loadStoredGuestSession();
          if (stored?.trip && stored.joinCode === cleanCode && !isJoinCodeExpired(stored.trip)) {
            setGuestSession({
              joinCode: stored.joinCode,
              guestName: stored.guestName,
              trip: stored.trip,
              enteredFromAccount: false,
              cachedAt: stored.cachedAt,
            });
            showToast('Đang hiển thị lịch trình hành khách đã lưu ngoại tuyến.', 'info');
            return;
          }
        }
        showToast(error instanceof Error ? error.message : 'Không thể mở giao diện Hành khách.', 'error');
      }
    },
    [showToast],
  );

  const handleRefreshGuestTrip = useCallback(
    async (silent = false) => {
      if (!guestSession) return;
      try {
        const response = await fetch(
          `/api/guest/trip?code=${encodeURIComponent(guestSession.joinCode)}`,
        );
        const result = await safeJsonResponse<{
          success?: boolean;
          error?: string;
          code?: string;
          trip?: GuestTripData;
        }>(response);
        if (!response.ok || !result?.success || !result.trip) {
          const lockMessage =
            result?.error || 'Mã chuyến đi hiện đã hết hạn hoặc đã bị khóa bởi trưởng đoàn.';
          if (response.status === 403 || response.status === 404) {
            if (!guestSession.enteredFromAccount) {
              clearStoredGuestSession();
            }
            setGuestSession((prev) => (prev ? { ...prev, lockedReason: lockMessage } : null));
          }
          if (!silent) {
            showToast(lockMessage, 'error');
          }
          return;
        }
        if (isJoinCodeExpired(result.trip)) {
          const lockMessage = 'Mã tham gia chuyến đi đã hết hạn và tự động bị khóa.';
          if (!guestSession.enteredFromAccount) {
            clearStoredGuestSession();
          }
          setGuestSession((prev) => (prev ? { ...prev, lockedReason: lockMessage } : null));
          if (!silent) {
            showToast(lockMessage, 'error');
          }
          return;
        }
        const nowIso = new Date().toISOString();
        if (!guestSession.enteredFromAccount) {
          saveStoredGuestSession(guestSession.joinCode, guestSession.guestName, result.trip);
        }
        setGuestSession((prev) =>
          prev ? { ...prev, trip: result.trip!, lockedReason: undefined, cachedAt: nowIso } : null,
        );
        if (!silent) {
          showToast('Đã làm mới lịch trình chuyến đi.', 'success');
        }
      } catch (error) {
        if (!silent) {
          showToast(error instanceof Error ? error.message : 'Không thể làm mới lịch trình.', 'error');
        }
      }
    },
    [guestSession, showToast],
  );

  const handleExitGuestMode = useCallback(() => {
    clearStoredGuestSession();
    clearGuestCodeFromUrl();
    setGuestSession(null);
  }, []);

  useEffect(() => {
    if (authLoading || authUser || guestSession || guestRestoreAttemptedRef.current) return;
    guestRestoreAttemptedRef.current = true;
    const stored = loadStoredGuestSession();
    const codeToRestore = urlGuestCode || stored?.joinCode || '';
    if (!codeToRestore) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine && stored?.trip && stored.joinCode === codeToRestore) {
      setGuestSession({
        joinCode: stored.joinCode,
        guestName: stored.guestName,
        trip: stored.trip,
        enteredFromAccount: false,
        cachedAt: stored.cachedAt,
      });
      return;
    }

    const guestNameToUse = urlGuestCode ? '' : stored?.guestName || '';
    void handleOpenGuestModeWithCode(codeToRestore, guestNameToUse, false);
  }, [authLoading, authUser, guestSession, urlGuestCode, handleOpenGuestModeWithCode]);

  useEffect(() => {
    const adminExclusiveTabs = ['ai'];
    if (!isAdminMode && adminExclusiveTabs.includes(currentTab)) {
      setCurrentTab('schedule');
      return;
    }
    if (
      authUser &&
      persistence.trip &&
      !isUserTripOwnerOrAdmin(persistence.trip, authUserId, authUser.role) &&
      currentTab === 'budget'
    ) {
      setCurrentTab('schedule');
    }
  }, [isAdminMode, currentTab, authUser, authUserId, persistence.trip]);

  useEffect(() => {
    const trip = persistence.trip;
    if (trip?.days && trip.days.length > 0) {
      if (!trip.days.some((d) => d.dayIndex === currentDayIndex)) {
        const fallbackDay =
          trip.currentDay && trip.days.some((d) => d.dayIndex === trip.currentDay)
            ? trip.currentDay
            : trip.days[0].dayIndex;
        setCurrentDayIndex(fallbackDay);
      }
    }
  }, [persistence.trip, currentDayIndex]);

  const handleSelectTab = (tab: string) => {
    const adminExclusiveTabs = ['ai'];
    if (!isAdminMode && adminExclusiveTabs.includes(tab)) {
      setCurrentTab('schedule');
      return;
    }
    setCurrentTab(tab);
  };

  if (guestSession) {
    return (
      <Suspense fallback={<FullPageLoadingFallback message="Đang tải giao diện Hành khách..." />}>
        <GuestTripView
          guestTrip={guestSession.trip}
          guestName={guestSession.guestName}
          joinCode={guestSession.joinCode}
          enteredFromAccount={guestSession.enteredFromAccount}
          cachedAt={guestSession.cachedAt}
          lockedReason={guestSession.lockedReason}
          onRefresh={() => handleRefreshGuestTrip(false)}
          onSilentSync={() => handleRefreshGuestTrip(true)}
          onLockExpired={(reason) => {
            if (!guestSession.enteredFromAccount) {
              clearStoredGuestSession();
            }
            setGuestSession((prev) => (prev ? { ...prev, lockedReason: reason } : null));
          }}
          onExitGuestMode={handleExitGuestMode}
        />
      </Suspense>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F5F6F4] flex items-center justify-center text-sm text-zinc-600 font-medium">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (!authUser) {
    return (
      <Suspense fallback={<FullPageLoadingFallback message="Đang tải trang đăng nhập..." />}>
        <AuthScreen
          initialGuestCode={urlGuestCode}
          onEnterGuestTrip={({ joinCode, guestName, trip }) => {
            saveStoredGuestSession(joinCode, guestName, trip);
            clearGuestCodeFromUrl();
            setGuestSession({
              joinCode,
              guestName,
              trip,
              enteredFromAccount: false,
              cachedAt: new Date().toISOString(),
            });
          }}
        />
      </Suspense>
    );
  }

  const sharedDashboardProps = {
    trip: persistence.trip,
    trips: persistence.trips,
    tripsLoaded: persistence.tripsLoaded,
    onSelectTrip: actions.handleSelectTrip,
    currentTab,
    setCurrentTab,
    currentDayIndex,
    setCurrentDayIndex,
    filterMode,
    setFilterMode,
    searchQuery,
    setSearchQuery,
    firebaseStatus: persistence.firebaseStatus,
    isAIApplied: actions.isAIApplied,
    authUser,
    onLogout: persistence.handleLogout,
    onOpenAccount: () => setIsAccountModalOpen(true),
    setIsAIPlannerOpen,
    isAddActivityOpen,
    setIsAddActivityOpen,
    isAlertsModalOpen,
    setIsAlertsModalOpen,
    selectedActivity,
    setSelectedActivity,
    handleApplyAIOptimization: actions.handleApplyAIOptimization,
    handleAddActivity: actions.handleAddActivity,
    handleUpdateActivityStatus: actions.handleUpdateActivityStatus,
    handleDeleteActivity: actions.handleDeleteActivity,
    handleEditActivity: actions.handleEditActivity,
    handleAddDay: actions.handleAddDay,
    handleDeleteDay: actions.handleDeleteDay,
    handleUpdateDayNote: actions.handleUpdateDayNote,
    handleToggleMemberAttendance: actions.handleToggleMemberAttendance,
    handleUpdateMembers: actions.handleUpdateMembers,
    handleUpdateTrip: actions.handleUpdateTrip,
    handleDismissAlert: actions.handleDismissAlert,
    handleUpdateTripBudget: actions.handleUpdateTripBudget,
    canUndo: Boolean(
      actions.lastOptimizedTripSnapshot &&
        persistence.trip &&
        actions.lastOptimizedTripSnapshot.id === persistence.trip.id,
    ),
    onUndo: actions.handleUndoOptimization,
    onOpenEditTripModal: actions.handleOpenEditTripModal,
    onDeleteTrip: actions.handleDeleteTrip,
    onCloneTrip: actions.handleCloneTrip,
    onRefreshCoverPhoto: actions.handleRefreshCoverPhoto,
    onSelectWaypoint: actions.handleSelectWaypoint,
    onScanAlerts: () => handleScanRealtimeAlerts(false),
    isScanningAlerts,
    pendingSyncCount: persistence.pendingSyncCount,
    cachedAt: persistence.cachedAt,
    onRetryOfflineSync: () => void persistence.syncPendingOfflineTrips(true),
    onOpenAIPlanner: actions.handleOpenAIPlanner,
    onOpenScheduleOptimize: actions.handleOpenScheduleOptimize,
    onManageJoinCode: actions.handleManageJoinCode,
    onAddGuestCompanion: actions.handleAddGuestCompanion,
    onRemoveGuestCompanion: actions.handleRemoveGuestCompanion,
    onOpenGuestModeWithCode: (code: string, name?: string) =>
      handleOpenGuestModeWithCode(code, name, true),
    isMemberRealtimeConnected: memberSync.isMemberRealtimeConnected,
  };

  return (
    <>
      <Suspense fallback={<FullPageLoadingFallback message="Đang tải không gian làm việc..." />}>
        {authUser.role === 'admin' ? (
          <AdminDashboard
            {...sharedDashboardProps}
            handleSelectTab={handleSelectTab}
            onEnsureFullTrip={persistence.ensureFullTrip}
          />
        ) : (
          <UserDashboard
            {...sharedDashboardProps}
            notificationsEnabled={notificationsEnabled}
            onToggleNotifications={() => void handleToggleNotifications()}
            onOpenTraditionalPlanner={actions.handleOpenTraditionalPlanner}
            onOpenJoinModal={() => setIsJoinTripModalOpen(true)}
            onLeaveTrip={actions.handleLeaveTrip}
          />
        )}
      </Suspense>

      {persistence.hydratingTripId && (
        <div
          role="status"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#2F3437] text-white text-xs font-semibold border border-[#2F3437] shadow-lg"
        >
          Đang tải chi tiết chuyến đi...
        </div>
      )}

      {/* Modal Lập lịch trình Đa năng — chỉ mount khi mở */}
      {isAIPlannerOpen && (
        <Suspense fallback={null}>
          <TripPlannerModal
            isOpen={isAIPlannerOpen}
            onClose={() => setIsAIPlannerOpen(false)}
            onApplyPlan={actions.handleApplyGeneratedTrip}
            initialTab={plannerInitialTab}
            owner={{ uid: authUser.id, name: authUser.name }}
          />
        </Suspense>
      )}

      {/* Modal Tối ưu Lịch trình Hợp nhất (Thuật toán + AI) — chỉ mount khi mở */}
      {scheduleOptimizeModal.open && persistence.trip && (
        <Suspense fallback={null}>
          <ScheduleOptimizeModal
            isOpen={scheduleOptimizeModal.open}
            initialTab={scheduleOptimizeModal.tab}
            onClose={() => setScheduleOptimizeModal((prev) => ({ ...prev, open: false }))}
            currentDay={persistence.trip.days.find((d) => d.dayIndex === currentDayIndex) || persistence.trip.days[0]}
            trip={persistence.trip}
            onApplyDay={actions.handleApplyAutoArrangeDay}
            onApplyTrip={actions.handleApplyAutoArrangeTrip}
            onApplyChanges={actions.handleApplyAIOptimization}
            isApplied={actions.isAIApplied}
            onUndo={actions.handleUndoOptimization}
            canUndo={Boolean(
              actions.lastOptimizedTripSnapshot &&
                persistence.trip &&
                actions.lastOptimizedTripSnapshot.id === persistence.trip.id,
            )}
          />
        </Suspense>
      )}

      {/* Modal Chỉnh sửa thông tin chuyến đi — chỉ mount khi mở */}
      {isEditTripModalOpen && tripToEdit && (
        <Suspense fallback={null}>
          <EditTripModal
            isOpen={isEditTripModalOpen}
            onClose={() => setIsEditTripModalOpen(false)}
            trip={tripToEdit}
            onSave={actions.handleSaveEditedTrip}
          />
        </Suspense>
      )}

      {/* Modal Tham gia chuyến đi bằng mã mời — chỉ mount khi mở */}
      {isJoinTripModalOpen && (
        <Suspense fallback={null}>
          <JoinTripModal
            isOpen={isJoinTripModalOpen}
            onClose={() => setIsJoinTripModalOpen(false)}
            defaultDisplayName={authUser.name}
            onJoinTrip={actions.handleJoinTripByCode}
          />
        </Suspense>
      )}

      {/* Modal Quản lý tài khoản — chỉ mount khi mở */}
      {isAccountModalOpen && (
        <Suspense fallback={null}>
          <AccountModal
            isOpen={isAccountModalOpen}
            onClose={() => setIsAccountModalOpen(false)}
            authUser={authUser}
            onProfileUpdated={updateAuthUserName}
            onAccountDeleted={() => {
              setIsAccountModalOpen(false);
              void persistence.performSignOutAndClearCache(authUserId);
            }}
            onShowToast={(text, type) => showToast(text, type)}
          />
        </Suspense>
      )}

      {/* Modal xử lý xung đột đồng bộ phiên bản (409) — chỉ mount khi có xung đột */}
      {Boolean(persistence.conflictState) && (
        <Suspense fallback={null}>
          <SyncConflictModal
            localTrip={persistence.conflictState?.localTrip || null}
            serverTrip={persistence.conflictState?.serverTrip || null}
            isResolving={persistence.isResolvingConflict}
            onKeepLocal={() => void persistence.handleKeepLocalConflict()}
            onUseServer={persistence.handleUseServerConflict}
            onDismiss={persistence.dismissConflict}
          />
        </Suspense>
      )}

      {/* Modal cảnh báo khi đăng xuất còn dữ liệu ngoại tuyến chưa đồng bộ */}
      {persistence.isLogoutConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-zinc-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-white border-b border-zinc-200 text-zinc-900 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-zinc-950">Cảnh báo dữ liệu chưa đồng bộ</h3>
                <p className="text-xs text-zinc-500">Đăng xuất sẽ xóa bộ nhớ đệm ngoại tuyến trên máy</p>
              </div>
            </div>
            <div className="p-5 space-y-4 text-xs text-zinc-700 leading-relaxed">
              <p>
                Hiện vẫn còn <strong>{Math.max(1, persistence.pendingSyncCount)} thay đổi</strong> đang lưu tạm trên thiết bị chưa được đồng bộ lên máy chủ. Để tránh lộ dữ liệu đoàn khách và ảnh chứng từ, thao tác đăng xuất sẽ xóa sạch cache ngoại tuyến khỏi trình duyệt này.
              </p>
              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-zinc-200">
                <button
                  type="button"
                  onClick={() => persistence.setIsLogoutConfirmOpen(false)}
                  disabled={persistence.isSyncingBeforeLogout}
                  className="h-9 px-3.5 rounded-xl border border-zinc-200 bg-white font-semibold text-zinc-700 hover:bg-zinc-50 transition cursor-pointer whitespace-nowrap"
                >
                  Hủy
                </button>
                {isOnline && (
                  <button
                    type="button"
                    onClick={() => void persistence.handleSyncAndLogout()}
                    disabled={persistence.isSyncingBeforeLogout}
                    className="h-9 px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {persistence.isSyncingBeforeLogout ? 'Đang đồng bộ...' : 'Đồng bộ rồi đăng xuất'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void persistence.performSignOutAndClearCache()}
                  disabled={persistence.isSyncingBeforeLogout}
                  className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  Vẫn đăng xuất &amp; Xóa cache
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-lg shadow-xl border text-xs font-semibold transition-all duration-300 bg-[#2F3437] text-white border-[#2F3437] animate-in fade-in slide-in-from-bottom-2"
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              toastMessage.type === 'error'
                ? 'bg-rose-400'
                : toastMessage.type === 'info'
                  ? 'bg-amber-400'
                  : 'bg-[#8CD3BE]'
            }`}
          />
          <span className="flex-1">{toastMessage.text}</span>
          {toastMessage.onAction && (
            <button
              onClick={() => {
                toastMessage.onAction?.();
                setToastMessage(null);
              }}
              className="ml-2 h-7 px-2.5 rounded-md bg-[#1F6E58] hover:bg-[#185745] text-white text-[11px] font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{toastMessage.actionLabel || 'Hoàn tác'}</span>
            </button>
          )}
        </div>
      )}
    </>
  );
}
