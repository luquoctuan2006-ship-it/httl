import React, { Suspense, lazy, useState } from "react";
import { Sidebar } from "../dashboard/Sidebar";
import { Header } from "../dashboard/Header";
import { TimelineSchedule } from "../dashboard/TimelineSchedule";
import { OfflineIndicator } from "../dashboard/OfflineIndicator";
import { TripData, Activity, TripMember, Waypoint } from "../../types/travel";
import { AuthUser } from "../../types/auth";
import { Compass } from "lucide-react";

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
const AdminDashboardView = lazy(() =>
  import("./AdminDashboardView").then((m) => ({ default: m.AdminDashboardView })),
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
  <div className="rounded-3xl bg-[#090B11] border border-neutral-800 p-10 text-center text-xs font-semibold text-neutral-400">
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
  onManageJoinCode?: (action: 'generate' | 'rotate' | 'toggle') => Promise<void>;
  onAddGuestCompanion?: (payload: { name: string; phone?: string; specialPreference?: string }) => Promise<void>;
  onRemoveGuestCompanion?: (memberId: string) => Promise<void>;
  onOpenGuestModeWithCode?: (joinCode: string, guestName?: string) => Promise<void>;
}) {
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const emptyTripNotice = (
    <div className="rounded-3xl bg-[#090B11] border border-neutral-800 p-10 text-center space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-blue-600/15 border border-blue-500/30 text-blue-400 flex items-center justify-center mx-auto">
        <Compass className="w-6 h-6" />
      </div>
      <h3 className="text-lg font-black text-white">Chưa có chuyến đi nào trong hệ thống</h3>
      <p className="text-xs text-neutral-400 max-w-md mx-auto">
        Tạo chuyến đi đầu tiên để sắp xếp lịch trình, theo dõi cảnh báo hoặc phân tích dữ liệu hoạch định.
      </p>
      <button
        type="button"
        onClick={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
        className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition"
      >
        + Tạo chuyến đi mới
      </button>
    </div>
  );

  return (
    <div className="relative flex min-h-screen lg:h-screen w-full overflow-x-hidden lg:overflow-hidden bg-[radial-gradient(circle_at_top_left,#0E172A,#07090F_35%,#05070C_100%)] text-neutral-200 font-['Plus_Jakarta_Sans',sans-serif]">
      <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(37,99,235,0.14),transparent_42%,rgba(220,38,38,0.10))] pointer-events-none" />
      <div className="relative flex min-h-full lg:h-full w-full min-w-0">
      <Sidebar
        currentTab={currentTab}
        userName={authUser.name}
        userRole={authUser.role}
        onLogout={onLogout}
        onOpenAccount={onOpenAccount}
        onSelectTab={handleSelectTab}
        tripCount={trips.length}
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
              className="px-4 py-2.5 rounded-xl bg-red-600/10 border border-red-500/35 text-red-300 text-xs font-semibold flex items-center gap-2"
            >
              <span>⚠️</span>
              <span>Không thể đồng bộ cơ sở dữ liệu Firestore Cloud</span>
            </div>
          )}

          {currentTab === 'users' && (
            <Suspense fallback={<AdminPanelFallback label="Đang tải quản lý người dùng..." />}>
              <AdminUsersManagementView />
            </Suspense>
          )}
          {!tripsLoaded && !['users', 'ai'].includes(currentTab) ? (
            <div className="rounded-3xl bg-[#090B11] border border-neutral-800 p-12 text-center text-sm text-neutral-400">
              Đang tải dữ liệu hệ thống...
            </div>
          ) : (
            <>
              {currentTab === 'dashboard' && (
                trip ? (
                  <Suspense fallback={<AdminPanelFallback label="Đang tải tổng quan quản trị..." />}>
                    <AdminDashboardView
                      trip={trip}
                      trips={trips}
                      onNavigate={handleSelectTab}
                      onOpenAIPlanner={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
                      onOpenAIOptimize={onOpenAIOptimize || (() => setIsAIOptimizeOpen(true))}
                    />
                  </Suspense>
                ) : emptyTripNotice
              )}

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
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-xl font-black text-white">Chi tiết Lịch trình Toàn bộ Hành trình</h2>
                        <p className="text-xs text-neutral-400 font-medium">
                          Xem và chỉnh sửa toàn bộ các chặng từ Ngày 1 đến Ngày {trip.totalDays}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {onOpenAutoArrange && (
                          <button
                            onClick={onOpenAutoArrange}
                            className="px-3.5 py-2 bg-gradient-to-r from-blue-600 to-red-600 hover:from-blue-500 hover:to-red-500 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-950/40 transition flex items-center gap-1.5 cursor-pointer"
                            title="Tự động kiểm tra xung đột thời gian, sắp xếp lại thứ tự và chèn khoảng đệm di chuyển"
                          >
                            <span>⚡ Tự động xếp lịch</span>
                          </button>
                        )}
                        <button
                          onClick={() => setIsAddActivityOpen(true)}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-950/40 transition cursor-pointer"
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
                      <h2 className="text-xl font-black text-white">Quản lý Bản đồ Tuyến đường & Tiến độ Lịch trình</h2>
                      <p className="text-xs text-neutral-400 font-medium">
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
