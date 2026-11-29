import React, { Suspense, lazy } from "react";
import { WorkspaceTopShell, type WorkspaceTabItem } from "../dashboard/WorkspaceTopShell";
import { TimelineSchedule } from "../dashboard/TimelineSchedule";
import { OfflineIndicator } from "../dashboard/OfflineIndicator";
import { TripData, Activity, TripMember, Waypoint } from "../../types/travel";
import { AuthUser } from "../../types/auth";
import { AlertTriangle, Compass } from "lucide-react";

const LiveRouteMap = lazy(() =>
  import("../dashboard/LiveRouteMap").then((m) => ({ default: m.LiveRouteMap })),
);
const MembersView = lazy(() =>
  import("../trips/MembersView").then((m) => ({ default: m.MembersView })),
);
const BudgetView = lazy(() =>
  import("../trips/BudgetView").then((m) => ({ default: m.BudgetView })),
);
const AddActivityModal = lazy(() =>
  import("../modals/AddActivityModal").then((m) => ({ default: m.AddActivityModal })),
);
const AlertsListModal = lazy(() =>
  import("../modals/AlertsListModal").then((m) => ({ default: m.AlertsListModal })),
);
const ActivityDetailModal = lazy(() =>
  import("../modals/ActivityDetailModal").then((m) => ({ default: m.ActivityDetailModal })),
);
const AdminTripsManagementView = lazy(() =>
  import("./AdminTripsManagementView").then((m) => ({ default: m.AdminTripsManagementView })),
);
const AdminUsersManagementView = lazy(() =>
  import("./AdminUsersManagementView").then((m) => ({ default: m.AdminUsersManagementView })),
);
const AdminAIManagementView = lazy(() =>
  import("./AdminAIManagementView").then((m) => ({ default: m.AdminAIManagementView })),
);

const AdminPanelFallback = ({ label = "Đang tải phân hệ..." }: { label?: string }) => (
  <div className="rounded-2xl bg-white border border-zinc-200 p-10 text-center text-xs font-semibold text-zinc-500">
    {label}
  </div>
);

export function AdminDashboard({
  trip,
  trips,
  tripsLoaded = true,
  onSelectTrip,
  currentTab,
  setCurrentTab,
  currentDayIndex,
  setCurrentDayIndex,
  filterMode,
  setFilterMode,
  searchQuery,
  setSearchQuery,
  firebaseStatus,
  isAIApplied,
  authUser,
  onLogout,
  onOpenAccount,
  setIsAIPlannerOpen,
  isAddActivityOpen,
  setIsAddActivityOpen,
  isAlertsModalOpen,
  setIsAlertsModalOpen,
  selectedActivity,
  setSelectedActivity,
  handleSelectTab,
  handleAddActivity,
  handleUpdateActivityStatus,
  handleDeleteActivity,
  handleEditActivity,
  handleAddDay,
  handleDeleteDay,
  handleUpdateDayNote,
  handleToggleMemberAttendance,
  handleUpdateMembers,
  handleUpdateTrip,
  handleDismissAlert,
  handleUpdateTripBudget,
  canUndo,
  onUndo,
  onOpenEditTripModal,
  onDeleteTrip,
  onCloneTrip,
  onSelectWaypoint,
  onScanAlerts,
  isScanningAlerts,
  pendingSyncCount = 0,
  cachedAt = null,
  onRetryOfflineSync,
  onOpenAIPlanner,
  onOpenScheduleOptimize,
  onEnsureFullTrip,
  onManageJoinCode,
  onAddGuestCompanion,
  onRemoveGuestCompanion,
  onOpenGuestModeWithCode,
  onRefreshCoverPhoto,
  isMemberRealtimeConnected = false,
}: {
  trip: TripData | null;
  trips: TripData[];
  tripsLoaded?: boolean;
  onSelectTrip: (trip: TripData) => void;
  currentTab: string;
  setCurrentTab: React.Dispatch<React.SetStateAction<string>>;
  currentDayIndex: number;
  setCurrentDayIndex: React.Dispatch<React.SetStateAction<number>>;
  filterMode: 'timeline' | 'all';
  setFilterMode: React.Dispatch<React.SetStateAction<'timeline' | 'all'>>;
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  firebaseStatus: 'loading' | 'connected' | 'error';
  isAIApplied: boolean;
  authUser: AuthUser;
  onLogout: () => void;
  onOpenAccount?: () => void;
  setIsAIPlannerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isAddActivityOpen: boolean;
  setIsAddActivityOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isAlertsModalOpen: boolean;
  setIsAlertsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  selectedActivity: Activity | null;
  setSelectedActivity: React.Dispatch<React.SetStateAction<Activity | null>>;
  handleSelectTab: (tab: string) => void;
  handleAddActivity: (newAct: Activity, targetDayIndex?: number) => void;
  handleUpdateActivityStatus: (id: string, newStatus: Activity['status']) => void;
  handleDeleteActivity: (id: string) => void;
  handleEditActivity: (activity: Activity) => void;
  handleAddDay: () => Promise<void>;
  handleDeleteDay: (dayIndex: number) => Promise<void>;
  handleUpdateDayNote: (dayIndex: number, note: string) => Promise<void>;
  handleToggleMemberAttendance: (id: string) => Promise<void>;
  handleUpdateMembers: (members: TripMember[]) => Promise<void>;
  handleUpdateTrip: (trip: TripData, message?: string) => Promise<void | boolean>;
  handleDismissAlert: (id: string) => void;
  handleUpdateTripBudget: (updated: TripData) => Promise<void | boolean>;
  canUndo?: boolean;
  onUndo?: () => void;
  onOpenEditTripModal?: (tripTarget?: TripData) => void;
  onDeleteTrip?: (tripId: string) => void;
  onCloneTrip?: (trip: TripData) => void;
  onSelectWaypoint?: (wp: Waypoint) => void;
  onScanAlerts?: () => Promise<void>;
  isScanningAlerts?: boolean;
  pendingSyncCount?: number;
  cachedAt?: string | null;
  onRetryOfflineSync?: () => void;
  onOpenAIPlanner?: () => void;
  onOpenScheduleOptimize?: (tab?: 'arrange' | 'ai') => void;
  onEnsureFullTrip?: (tripId: string) => Promise<TripData | null>;
  onManageJoinCode?: (
    action: 'generate' | 'rotate' | 'toggle' | 'set_expiry',
    options?: { enabled?: boolean; expiresInMinutes?: number | null; silent?: boolean },
  ) => Promise<void>;
  onAddGuestCompanion?: (payload: { name: string; phone?: string; specialPreference?: string }) => Promise<void>;
  onRemoveGuestCompanion?: (memberId: string) => Promise<void>;
  onOpenGuestModeWithCode?: (joinCode: string, guestName?: string) => Promise<void>;
  onRefreshCoverPhoto?: () => Promise<void>;
  isMemberRealtimeConnected?: boolean;
}) {
  const emptyTripNotice = (
    <div className="rounded-xl bg-[#F7F6F3] border border-[#E6E4DF] p-10 text-center space-y-4">
      <div className="w-12 h-12 rounded-xl bg-white border border-[#E6E4DF] text-[#1F6E58] flex items-center justify-center mx-auto">
        <Compass className="w-6 h-6" />
      </div>
      <h3 className="text-lg font-bold text-[#2F3437]">Chưa có chuyến đi nào được chọn</h3>
      <p className="text-xs text-zinc-500 max-w-md mx-auto">
        Chọn một chuyến đi trong mục Quản lý chuyến đi hoặc tạo mới để điều phối lịch trình, bản đồ, thành viên và ngân sách.
      </p>
      <button
        type="button"
        onClick={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
        className="h-9 px-4 rounded-lg bg-[#1F6E58] hover:bg-[#185745] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
      >
        + Tạo chuyến đi mới
      </button>
    </div>
  );

  const activeAlertsCount = trip ? (trip.alerts || []).length : 0;

  const adminTabs: WorkspaceTabItem[] = [
    { id: 'users', label: 'Người dùng' },
    { id: 'trips', label: 'Quản lý chuyến đi', badge: trips.length },
    { id: 'ai', label: 'Quản lý AI' },
  ];

  const tripSecondaryTabs: WorkspaceTabItem[] = trip
    ? [
        { id: 'schedule', label: '1. Lịch trình' },
        { id: 'map', label: '2. Bản đồ tuyến' },
        { id: 'members', label: '3. Thành viên' },
        { id: 'budget', label: '4. Ngân sách' },
      ]
    : [];

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-[#F5F4EF] via-[#F2F1EC] to-[#ECEAE3] text-[#2F3437] flex flex-col">
      <WorkspaceTopShell
        trip={trip}
        authUser={authUser}
        role="admin"
        currentTab={currentTab}
        tabs={adminTabs}
        secondaryTabs={tripSecondaryTabs}
        onSelectTab={handleSelectTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectActivity={(act, dayIdx) => {
          setSelectedActivity(act);
          setCurrentDayIndex(dayIdx);
          setCurrentTab('schedule');
        }}
        onSelectDay={(dayIdx) => {
          setCurrentDayIndex(dayIdx);
          setCurrentTab('schedule');
        }}
        onSelectLocation={() => setCurrentTab('map')}
        onSelectMember={() => setCurrentTab('members')}
        onToggleAttendance={handleToggleMemberAttendance}
        onOpenEditTripModal={trip ? () => onOpenEditTripModal?.(trip) : undefined}
        onDeleteCurrentTrip={trip ? () => onDeleteTrip?.(trip.id) : undefined}
        onRefreshCoverPhoto={trip ? onRefreshCoverPhoto : undefined}
        onOpenCreateTrip={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
        onOpenAccount={onOpenAccount}
        onLogout={onLogout}
        currentUserUid={authUser.id}
      />

      <main className="flex-1 w-full bg-transparent max-w-[1360px] mx-auto px-4 sm:px-8 py-6 space-y-6 min-w-0">
        <OfflineIndicator
          pendingSyncCount={pendingSyncCount}
          cachedAt={cachedAt}
          onRetrySync={onRetryOfflineSync}
        />

          {firebaseStatus === 'error' && (
            <div
              role="status"
              className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>Không thể đồng bộ cơ sở dữ liệu Firestore Cloud</span>
            </div>
          )}

          {currentTab === 'users' && (
            <Suspense fallback={<AdminPanelFallback label="Đang tải quản lý người dùng..." />}>
              <AdminUsersManagementView />
            </Suspense>
          )}
          {!tripsLoaded && !['users', 'ai'].includes(currentTab) ? (
            <div className="rounded-2xl bg-white border border-zinc-200 p-12 text-center text-sm text-zinc-500">
              Đang tải dữ liệu hệ thống...
            </div>
          ) : (
            <>

              {currentTab === 'trips' && (
                <Suspense fallback={<AdminPanelFallback label="Đang tải quản lý chuyến đi..." />}>
                  <AdminTripsManagementView
                    trip={trip}
                    trips={trips}
                    onSelectTrip={onSelectTrip}
                    onOpenCreateModal={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
                    onEditTrip={onOpenEditTripModal}
                    onDeleteTrip={onDeleteTrip}
                    onCloneTrip={onCloneTrip}
                    currentUserUid={authUser.id}
                    searchQuery={searchQuery}
                    onClearSearch={() => setSearchQuery('')}
                    onUpdateTrip={handleUpdateTrip}
                    onEnsureFullTrip={onEnsureFullTrip}
                  />
                </Suspense>
              )}
              {currentTab === 'ai' && (
                <Suspense fallback={<AdminPanelFallback label="Đang tải quản lý AI..." />}>
                  <AdminAIManagementView onOpenAIPlanner={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))} trip={trip} isAIApplied={isAIApplied} />
                </Suspense>
              )}

              {currentTab === 'schedule' && (
                trip ? (
                  <TimelineSchedule
                    days={trip.days}
                    currentDayIndex={currentDayIndex}
                    onSelectDay={setCurrentDayIndex}
                    onAddActivity={() => setIsAddActivityOpen(true)}
                    onSelectActivity={(act) => setSelectedActivity(act)}
                    filterMode={filterMode}
                    onToggleFilterMode={() => setFilterMode(filterMode === 'timeline' ? 'all' : 'timeline')}
                    searchQuery={searchQuery}
                    onClearSearch={() => setSearchQuery('')}
                    onUpdateStatus={handleUpdateActivityStatus}
                    onAddDay={handleAddDay}
                    onDeleteDay={handleDeleteDay}
                    onUpdateDayNote={handleUpdateDayNote}
                    onOpenOptimize={onOpenScheduleOptimize ? () => onOpenScheduleOptimize('arrange') : undefined}
                    canUndo={Boolean(canUndo && onUndo)}
                    onUndo={onUndo}
                    alertsCount={activeAlertsCount}
                    onOpenAlerts={() => setIsAlertsModalOpen(true)}
                  />
                ) : emptyTripNotice
              )}

              {currentTab === 'map' && (
                trip ? (
                  <Suspense fallback={<AdminPanelFallback label="Đang tải bản đồ tuyến đường..." />}>
                    <LiveRouteMap
                      key={trip.id}
                      trip={trip}
                      onSelectWaypoint={onSelectWaypoint}
                      onUpdateTrip={handleUpdateTrip}
                      searchQuery={searchQuery}
                      onClearSearch={() => setSearchQuery('')}
                    />
                  </Suspense>
                ) : emptyTripNotice
              )}

              {currentTab === 'members' && (
                trip ? (
                  <Suspense fallback={<AdminPanelFallback label="Đang tải danh sách thành viên..." />}>
                    <MembersView
                      key={trip.id}
                      tripId={trip.id}
                      members={trip.members}
                      onToggleStatus={handleToggleMemberAttendance}
                      onUpdateMembers={handleUpdateMembers}
                      searchQuery={searchQuery}
                      onClearSearch={() => setSearchQuery('')}
                      joinCode={trip.joinCode}
                      joinCodeEnabled={trip.joinCodeEnabled ?? true}
                      joinCodeExpiresAt={trip.joinCodeExpiresAt ?? null}
                      isRealtimeSyncActive={isMemberRealtimeConnected}
                      isTripOwner
                      currentUserUid={authUser.id}
                      onManageJoinCode={onManageJoinCode}
                      onAddGuestCompanion={onAddGuestCompanion}
                      onRemoveGuestCompanion={onRemoveGuestCompanion}
                      onOpenGuestModeWithCode={onOpenGuestModeWithCode}
                      isAdmin
                    />
                  </Suspense>
                ) : emptyTripNotice
              )}

              {currentTab === 'budget' && (
                trip ? (
                  <Suspense fallback={<AdminPanelFallback label="Đang tải quản lý ngân sách..." />}>
                    <BudgetView
                      trip={trip}
                      onUpdateTripBudget={handleUpdateTripBudget}
                      searchQuery={searchQuery}
                      onClearSearch={() => setSearchQuery('')}
                      isAdmin
                    />
                  </Suspense>
                ) : emptyTripNotice
              )}
            </>
          )}

        </main>

      {trip && isAddActivityOpen && (
        <Suspense fallback={null}>
          <AddActivityModal
            isOpen={isAddActivityOpen}
            onClose={() => setIsAddActivityOpen(false)}
            dayIndex={currentDayIndex}
            days={trip.days}
            defaultLocation={trip.destinationFull}
            onAdd={handleAddActivity}
          />
        </Suspense>
      )}
      {trip && isAlertsModalOpen && (
        <Suspense fallback={null}>
          <AlertsListModal
            isOpen={isAlertsModalOpen}
            onClose={() => setIsAlertsModalOpen(false)}
            alerts={trip.alerts}
            onDismissAlert={handleDismissAlert}
            onTriggerAI={
              onOpenScheduleOptimize
                ? () => {
                    setIsAlertsModalOpen(false);
                    onOpenScheduleOptimize('ai');
                  }
                : undefined
            }
            onScanAlerts={onScanAlerts}
            isScanningAlerts={isScanningAlerts}
          />
        </Suspense>
      )}
      {selectedActivity && (
        <Suspense fallback={null}>
          <ActivityDetailModal
            activity={selectedActivity}
            onClose={() => setSelectedActivity(null)}
            onUpdateStatus={handleUpdateActivityStatus}
            onDeleteActivity={handleDeleteActivity}
            onEditActivity={handleEditActivity}
          />
        </Suspense>
      )}
    </div>
  );
}
