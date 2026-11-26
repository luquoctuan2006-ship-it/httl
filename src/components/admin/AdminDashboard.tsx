import React, { Suspense, lazy, useState } from "react";
import { Sidebar } from "../dashboard/Sidebar";
import { Header } from "../dashboard/Header";
import { TimelineSchedule } from "../dashboard/TimelineSchedule";
import { OfflineIndicator } from "../dashboard/OfflineIndicator";
import { TripData, Activity, TripMember, Waypoint } from "../../types/travel";
import { AuthUser } from "../../types/auth";
import { AlertTriangle, Bell, Compass, RotateCcw, SlidersHorizontal } from "lucide-react";

const LiveRouteMap = lazy(() =>
  import("../dashboard/LiveRouteMap").then((m) => ({ default: m.LiveRouteMap })),
);
const MembersView = lazy(() =>
  import("../trips/MembersView").then((m) => ({ default: m.MembersView })),
);
const BudgetView = lazy(() =>
  import("../trips/BudgetView").then((m) => ({ default: m.BudgetView })),
);
const AIOptimizeModal = lazy(() =>
  import("../modals/AIOptimizeModal").then((m) => ({ default: m.AIOptimizeModal })),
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
  isAIOptimizeOpen,
  setIsAIOptimizeOpen,
  isAddActivityOpen,
  setIsAddActivityOpen,
  isAlertsModalOpen,
  setIsAlertsModalOpen,
  selectedActivity,
  setSelectedActivity,
  handleSelectTab,
  handleApplyAIOptimization,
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
  onOpenAIOptimize,
  onOpenAutoArrange,
  onEnsureFullTrip,
  onManageJoinCode,
  onAddGuestCompanion,
  onRemoveGuestCompanion,
  onOpenGuestModeWithCode,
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
  isAIOptimizeOpen: boolean;
  setIsAIOptimizeOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isAddActivityOpen: boolean;
  setIsAddActivityOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isAlertsModalOpen: boolean;
  setIsAlertsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  selectedActivity: Activity | null;
  setSelectedActivity: React.Dispatch<React.SetStateAction<Activity | null>>;
  handleSelectTab: (tab: string) => void;
  handleApplyAIOptimization: (actionTitle?: string, actionReason?: string, costSaved?: string, recommendationData?: any) => void;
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
  onOpenAIOptimize?: () => void;
  onOpenAutoArrange?: () => void;
  onEnsureFullTrip?: (tripId: string) => Promise<TripData | null>;
  onManageJoinCode?: (
    action: 'generate' | 'rotate' | 'toggle' | 'set_expiry',
    options?: { enabled?: boolean; expiresInMinutes?: number | null; silent?: boolean },
  ) => Promise<void>;
  onAddGuestCompanion?: (payload: { name: string; phone?: string; specialPreference?: string }) => Promise<void>;
  onRemoveGuestCompanion?: (memberId: string) => Promise<void>;
  onOpenGuestModeWithCode?: (joinCode: string, guestName?: string) => Promise<void>;
  isMemberRealtimeConnected?: boolean;
}) {
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const emptyTripNotice = (
    <div className="rounded-2xl bg-white border border-zinc-200 p-10 text-center space-y-4">
      <div className="w-12 h-12 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center mx-auto">
        <Compass className="w-6 h-6" />
      </div>
      <h3 className="text-lg font-bold text-zinc-950">Chưa có chuyến đi nào được chọn</h3>
      <p className="text-xs text-zinc-500 max-w-md mx-auto">
        Chọn một chuyến đi trong mục Quản lý chuyến đi hoặc tạo mới để điều phối lịch trình, bản đồ, thành viên và ngân sách.
      </p>
      <button
        type="button"
        onClick={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
        className="h-9 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
      >
        + Tạo chuyến đi mới
      </button>
    </div>
  );

  const activeAlertsCount = trip ? (trip.alerts || []).length : 0;

  return (
    <div className="relative flex min-h-screen lg:h-screen w-full overflow-x-hidden lg:overflow-hidden bg-[#F5F6F4] text-zinc-900 font-['Plus_Jakarta_Sans',sans-serif]">
      <div className="relative flex min-h-full lg:h-full w-full min-w-0">
      <Sidebar
        currentTab={currentTab}
        userName={authUser.name}
        userRole={authUser.role}
        onLogout={onLogout}
        onOpenAccount={onOpenAccount}
        onSelectTab={handleSelectTab}
        tripCount={trips.length}
        hasActiveTrip={Boolean(trip)}
        onOpenAIPlanner={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 lg:h-screen lg:overflow-y-auto">
        <Header
          trip={trip}
          role="admin"
          currentUserUid={authUser.id}
          onOpenEditTripModal={trip ? () => onOpenEditTripModal?.(trip) : undefined}
          onDeleteCurrentTrip={trip ? () => onDeleteTrip?.(trip.id) : undefined}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSelectActivity={(act, dayIdx) => {
            setSelectedActivity(act);
            setCurrentDayIndex(dayIdx);
            setCurrentTab('schedule');
          }}
          onSelectLocation={() => setCurrentTab('map')}
          onSelectMember={() => setCurrentTab('members')}
          onToggleAttendance={handleToggleMemberAttendance}
          onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
        />

        <main className="flex-1 p-3 sm:p-5 md:p-6 space-y-6 max-w-[1680px] w-full mx-auto min-w-0">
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
                  <div className="space-y-4">
                    <div className="rounded-2xl bg-white border border-zinc-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-base font-bold text-zinc-950 truncate">
                          Lịch trình hành trình · {trip.title}
                        </h2>
                        <p className="text-xs text-zinc-500 font-medium mt-0.5 tabular-nums truncate">
                          {trip.originFull} → {trip.destinationFull} · {trip.dates} · {trip.totalDays} ngày · {trip.vehicle}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {canUndo && onUndo && (
                          <button
                            type="button"
                            onClick={onUndo}
                            className="h-9 px-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Hoàn tác</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsAlertsModalOpen(true)}
                          className={`h-9 px-3 rounded-xl border text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                            activeAlertsCount > 0
                              ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                          }`}
                        >
                          <Bell className="w-3.5 h-3.5" />
                          <span>Cảnh báo</span>
                          {activeAlertsCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-600 text-white text-[10px] font-bold tabular-nums">
                              {activeAlertsCount}
                            </span>
                          )}
                        </button>
                        {onOpenAutoArrange && (
                          <button
                            type="button"
                            onClick={onOpenAutoArrange}
                            className="h-9 px-3.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            title="Tự động kiểm tra xung đột thời gian, sắp xếp lại thứ tự và chèn khoảng đệm di chuyển"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5 text-teal-700" />
                            <span>Tự động xếp lịch</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsAddActivityOpen(true)}
                          className="h-9 px-4 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                        >
                          + Thêm hoạt động mới
                        </button>
                      </div>
                    </div>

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
                      onOpenAutoArrange={onOpenAutoArrange}
                    />
                  </div>
                ) : emptyTripNotice
              )}

              {currentTab === 'map' && (
                trip ? (
                  <div className="space-y-4">
                    <div>
                      <h2 className="text-lg font-bold text-zinc-950">Quản lý Bản đồ Tuyến đường & Tiến độ Lịch trình</h2>
                      <p className="text-xs text-zinc-500 font-medium">
                        Hiển thị thứ tự điểm tham quan, khoảng cách và thời gian di chuyển dự kiến trên cung đường {trip.originFull} - {trip.destinationFull}
                      </p>
                    </div>
                    <Suspense fallback={<AdminPanelFallback label="Đang tải bản đồ tuyến đường..." />}>
                      <LiveRouteMap
                        trip={trip}
                        onSelectWaypoint={onSelectWaypoint}
                        onUpdateTrip={handleUpdateTrip}
                        searchQuery={searchQuery}
                        onClearSearch={() => setSearchQuery('')}
                      />
                    </Suspense>
                  </div>
                ) : emptyTripNotice
              )}

              {currentTab === 'members' && (
                trip ? (
                  <Suspense fallback={<AdminPanelFallback label="Đang tải danh sách thành viên..." />}>
                    <MembersView
                      key={trip.id}
                      tripId={trip.id}
                      trip={trip}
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
      </div>

      {trip && isAIOptimizeOpen && (
        <Suspense fallback={null}>
          <AIOptimizeModal
            isOpen={isAIOptimizeOpen}
            onClose={() => setIsAIOptimizeOpen(false)}
            trip={trip}
            onApplyChanges={handleApplyAIOptimization}
            isApplied={isAIApplied}
            onUndo={onUndo}
            canUndo={canUndo}
          />
        </Suspense>
      )}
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
            onTriggerAI={() => {
              setIsAlertsModalOpen(false);
              if (onOpenAIOptimize) {
                onOpenAIOptimize();
              } else {
                setIsAIOptimizeOpen(true);
              }
            }}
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
    </div>
  );
}
