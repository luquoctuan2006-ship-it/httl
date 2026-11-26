import React, { Suspense, lazy, useEffect, useState } from "react";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { TimelineSchedule } from "./TimelineSchedule";
import { OfflineIndicator } from "./OfflineIndicator";
import { TripData, Activity, TripMember, Waypoint } from "../../types/travel";
import { AuthUser } from "../../types/auth";
import { isUserTripOwnerOrAdmin } from "../../utils/trip/tripJoinHelpers";
import { isBudgetAlert } from "../../utils/trip/budgetAlerts";
import { countUnreadAlerts, getSeenAlertIds, markAlertsAsSeen } from "../../utils/schedule/seenAlerts";
import {
  Bell,
  Calendar,
  CalendarPlus,
  Compass,
  KeyRound,
  RotateCcw,
  Users,
} from "lucide-react";

const LiveRouteMap = lazy(() =>
  import("./LiveRouteMap").then((m) => ({ default: m.LiveRouteMap })),
);
const TripsListView = lazy(() =>
  import("../trips/TripsListView").then((m) => ({ default: m.TripsListView })),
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

const TabLoadingFallback = ({ label = "Đang tải giao diện..." }: { label?: string }) => (
  <div className="rounded-xl bg-white border border-zinc-200 p-10 text-center text-xs font-semibold text-zinc-500">
    {label}
  </div>
);

export function UserDashboard({
  trip,
  trips,
  tripsLoaded = true,
  onSelectTrip,
  currentTab,
  currentDayIndex,
  setCurrentDayIndex,
  filterMode,
  setFilterMode,
  searchQuery,
  setSearchQuery,
  firebaseStatus,
  authUser,
  onLogout,
  onOpenAccount,
  setCurrentTab,
  setSelectedActivity,
  selectedActivity,
  handleUpdateActivityStatus,
  handleDeleteActivity,
  handleEditActivity,
  handleAddDay,
  handleDeleteDay,
  handleUpdateDayNote,
  handleToggleMemberAttendance,
  handleUpdateMembers,
  handleUpdateTrip,
  setIsAIPlannerOpen,
  isAIOptimizeOpen,
  setIsAIOptimizeOpen,
  isAddActivityOpen,
  setIsAddActivityOpen,
  isAlertsModalOpen,
  setIsAlertsModalOpen,
  handleDismissAlert,
  isAIApplied,
  handleApplyAIOptimization,
  handleAddActivity,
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
  onOpenTraditionalPlanner,
  onOpenJoinModal,
  onManageJoinCode,
  onAddGuestCompanion,
  onRemoveGuestCompanion,
  onOpenGuestModeWithCode,
  onLeaveTrip,
  isMemberRealtimeConnected = false,
}: {
  trip: TripData | null;
  trips: TripData[];
  tripsLoaded?: boolean;
  onSelectTrip: (trip: TripData) => void;
  currentTab: string;
  currentDayIndex: number;
  setCurrentDayIndex: React.Dispatch<React.SetStateAction<number>>;
  filterMode: "timeline" | "all";
  setFilterMode: React.Dispatch<React.SetStateAction<"timeline" | "all">>;
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  firebaseStatus: "loading" | "connected" | "error";
  authUser: AuthUser;
  onLogout: () => void;
  onOpenAccount?: () => void;
  setCurrentTab: React.Dispatch<React.SetStateAction<string>>;
  setSelectedActivity: React.Dispatch<React.SetStateAction<Activity | null>>;
  selectedActivity: Activity | null;
  handleUpdateActivityStatus: (id: string, newStatus: Activity["status"]) => void;
  handleDeleteActivity: (id: string) => void;
  handleEditActivity: (activity: Activity) => void;
  handleAddDay: () => Promise<void>;
  handleDeleteDay: (dayIndex: number) => Promise<void>;
  handleUpdateDayNote: (dayIndex: number, note: string) => Promise<void>;
  handleToggleMemberAttendance: (id: string, nextStatus?: TripMember["attendanceStatus"]) => Promise<void>;
  handleUpdateMembers: (members: TripMember[]) => Promise<void>;
  handleUpdateTrip: (trip: TripData, message?: string) => Promise<void | boolean>;
  setIsAIPlannerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isAIOptimizeOpen: boolean;
  setIsAIOptimizeOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isAddActivityOpen: boolean;
  setIsAddActivityOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isAlertsModalOpen: boolean;
  setIsAlertsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleDismissAlert: (id: string) => void;
  isAIApplied: boolean;
  handleApplyAIOptimization: (
    actionTitle?: string,
    actionReason?: string,
    costSaved?: string,
    recommendationData?: any,
  ) => void;
  handleAddActivity: (newAct: Activity, targetDayIndex?: number) => void;
  handleUpdateTripBudget: (updated: TripData) => Promise<void | boolean>;
  canUndo?: boolean;
  onUndo?: () => void;
  onOpenEditTripModal?: (tripTarget?: TripData) => void;
  onDeleteTrip?: (tripId: string) => void;
  onCloneTrip?: (trip: TripData) => void;
  onSelectWaypoint?: (wp: Waypoint) => void;
  onScanAlerts?: () => Promise<void>;
  isScanningAlerts?: boolean;
  notificationsEnabled?: boolean;
  onToggleNotifications?: () => void;
  pendingSyncCount?: number;
  cachedAt?: string | null;
  onRetryOfflineSync?: () => void;
  onOpenAIPlanner?: () => void;
  onOpenAIOptimize?: () => void;
  onOpenAutoArrange?: () => void;
  onOpenTraditionalPlanner?: () => void;
  onOpenJoinModal?: () => void;
  onManageJoinCode?: (
    action: "generate" | "rotate" | "toggle" | "set_expiry",
    options?: { enabled?: boolean; expiresInMinutes?: number | null; silent?: boolean },
  ) => Promise<void>;
  onAddGuestCompanion?: (payload: {
    name: string;
    phone?: string;
    specialPreference?: string;
  }) => Promise<void>;
  onRemoveGuestCompanion?: (memberId: string) => Promise<void>;
  onOpenGuestModeWithCode?: (joinCode: string, guestName?: string) => Promise<void>;
  onLeaveTrip?: () => Promise<void>;
  isMemberRealtimeConnected?: boolean;
}) {
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const isTripOwner = trip ? isUserTripOwnerOrAdmin(trip, authUser.id, authUser.role) : true;
  const isParticipant = Boolean(trip && !isTripOwner);
  const visibleTripAlerts = trip
    ? isParticipant
      ? (trip.alerts || []).filter((a) => !isBudgetAlert(a))
      : trip.alerts || []
    : [];

  const [seenAlertIds, setSeenAlertIds] = useState<Set<string>>(() => getSeenAlertIds(trip?.id));

  useEffect(() => {
    setSeenAlertIds(getSeenAlertIds(trip?.id));
  }, [trip?.id]);

  useEffect(() => {
    if (!trip?.id || !isAlertsModalOpen || visibleTripAlerts.length === 0) return;
    setSeenAlertIds(markAlertsAsSeen(trip.id, visibleTripAlerts.map((a) => a.id)));
  }, [trip?.id, isAlertsModalOpen, visibleTripAlerts]);

  const unreadAlertCount = countUnreadAlerts(visibleTripAlerts, seenAlertIds);

  const handleOpenAlertsModal = () => {
    if (trip?.id && visibleTripAlerts.length > 0) {
      setSeenAlertIds(markAlertsAsSeen(trip.id, visibleTripAlerts.map((a) => a.id)));
    }
    setIsAlertsModalOpen(true);
  };

  const renderEmptyState = () => (
    <div className="rounded-2xl bg-white border border-zinc-200 p-8 sm:p-12 text-center space-y-5 max-w-2xl mx-auto my-8">
      <div className="w-12 h-12 rounded-xl bg-[#142423] text-teal-300 flex items-center justify-center mx-auto">
        <Compass className="w-6 h-6" />
      </div>
      <div className="space-y-2">
        <h2 className="text-xl sm:text-2xl font-bold text-zinc-950">
          Chào {authUser.name}, bạn chưa có chuyến đi nào
        </h2>
        <p className="text-xs sm:text-sm text-zinc-500 max-w-lg mx-auto leading-relaxed">
          Hãy tạo chuyến đi đầu tiên bằng trình lập lịch hoặc nhập mã tham gia nếu bạn được mời vào một hành trình khác.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
        <button
          type="button"
          onClick={onOpenTraditionalPlanner || onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
          className="h-9 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs transition inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <CalendarPlus className="w-4 h-4" />
          <span>Tạo chuyến đi đầu tiên</span>
        </button>
        <button
          type="button"
          onClick={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
          className="h-9 px-4 rounded-xl bg-white hover:bg-zinc-50 text-zinc-800 border border-zinc-200 font-semibold text-xs transition inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <Calendar className="w-4 h-4 text-teal-700" />
          <span>Lập lịch tự động</span>
        </button>
        {onOpenJoinModal && (
          <button
            type="button"
            onClick={onOpenJoinModal}
            className="h-9 px-4 rounded-xl bg-white hover:bg-zinc-50 text-zinc-800 font-semibold text-xs border border-zinc-200 transition inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4 text-teal-700" />
            <span>Tham gia bằng mã</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="relative flex min-h-screen lg:h-screen w-full overflow-x-hidden lg:overflow-hidden bg-[#F5F6F4] text-zinc-900">
      <div className="relative flex min-h-full lg:h-full w-full min-w-0">
        <Sidebar
          currentTab={currentTab}
          userName={authUser.name}
          userRole={authUser.role}
          onLogout={onLogout}
          onOpenAccount={onOpenAccount}
          onSelectTab={(tab) => setCurrentTab(tab)}
          tripCount={trips.length}
          onOpenAIPlanner={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
          onOpenJoinTrip={onOpenJoinModal}
          hideBudgetTab={isParticipant}
          isMobileOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
        />

        <div className="flex-1 flex flex-col min-w-0 lg:h-screen lg:overflow-y-auto">
          <Header
            trip={trip}
            role="user"
            isTripParticipant={isParticipant}
            currentUserUid={authUser.id}
            onOpenEditTripModal={trip && isTripOwner ? () => onOpenEditTripModal?.(trip) : undefined}
            onDeleteCurrentTrip={trip && isTripOwner ? () => onDeleteTrip?.(trip.id) : undefined}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onSelectActivity={(act, dayIdx) => {
              setSelectedActivity(act);
              setCurrentDayIndex(dayIdx);
              setCurrentTab("schedule");
            }}
            onSelectLocation={() => setCurrentTab("map")}
            onSelectMember={() => setCurrentTab("members")}
            onToggleAttendance={handleToggleMemberAttendance}
            onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
          />

          <main className="flex-1 p-4 sm:p-6 space-y-5 max-w-[1480px] w-full mx-auto min-w-0">
            <OfflineIndicator
              pendingSyncCount={pendingSyncCount}
              cachedAt={cachedAt}
              onRetrySync={onRetryOfflineSync}
            />

            {trip && firebaseStatus === "error" && (
              <div
                role="status"
                className="text-xs font-medium flex items-center justify-between px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-800"
              >
                <span>Không thể kết nối máy chủ đồng bộ — thay đổi đang được lưu tạm cục bộ.</span>
              </div>
            )}

            {searchQuery && (
              <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 flex items-center justify-between text-xs text-teal-950">
                <span className="font-medium">
                  Đang lọc theo từ khóa: <strong className="font-semibold">&quot;{searchQuery}&quot;</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  Xóa lọc
                </button>
              </div>
            )}

            {!tripsLoaded ? (
              <div className="rounded-xl bg-white border border-zinc-200 p-12 text-center text-sm text-zinc-500 font-medium">
                Đang tải dữ liệu chuyến đi của bạn...
              </div>
            ) : currentTab === "trips" ? (
              <Suspense fallback={<TabLoadingFallback label="Đang tải danh sách chuyến đi..." />}>
                <TripsListView
                  trips={trips}
                  currentTrip={trip}
                  onSelectTrip={onSelectTrip}
                  onOpenCreateModal={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
                  onOpenJoinModal={onOpenJoinModal}
                  onEditTrip={onOpenEditTripModal}
                  onDeleteTrip={onDeleteTrip}
                  onCloneTrip={onCloneTrip}
                  readOnly={false}
                  currentUserUid={authUser.id}
                  searchQuery={searchQuery}
                  onClearSearch={() => setSearchQuery("")}
                />
              </Suspense>
            ) : !trip ? (
              renderEmptyState()
            ) : (
              <>
                {currentTab === "schedule" && (
                  <div className="min-w-0 w-full space-y-4">
                    <div className="rounded-xl bg-white border border-zinc-200 px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-600">
                        <span className="font-semibold text-zinc-950">
                          {trip.originFull} → {trip.destinationFull}
                        </span>
                        <span aria-hidden="true" className="text-zinc-300">·</span>
                        <span className="tabular-nums">{trip.dates}</span>
                        <span aria-hidden="true" className="text-zinc-300">·</span>
                        <span className="tabular-nums">{trip.totalDays} ngày</span>
                        {trip.vehicle && (
                          <>
                            <span aria-hidden="true" className="text-zinc-300">·</span>
                            <span>{trip.vehicle}</span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isParticipant && (
                          <button
                            type="button"
                            onClick={() => setCurrentTab("members")}
                            className="h-9 px-3 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Users className="w-3.5 h-3.5 text-teal-700" />
                            <span>Đoàn &amp; Người thân</span>
                          </button>
                        )}
                        {canUndo && onUndo && (
                          <button
                            type="button"
                            onClick={onUndo}
                            className="h-9 px-3 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-zinc-600" />
                            <span>Hoàn tác</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleOpenAlertsModal}
                          className={`h-9 px-3 rounded-lg border text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                            unreadAlertCount > 0
                              ? "border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950"
                              : "border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-800"
                          }`}
                        >
                          <Bell className={`w-3.5 h-3.5 ${unreadAlertCount > 0 ? "text-amber-700" : "text-zinc-500"}`} />
                          <span>Cảnh báo</span>
                          {visibleTripAlerts.length > 0 && (
                            <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded bg-white/80 border border-current/15">
                              {unreadAlertCount > 0 ? `${unreadAlertCount} mới` : visibleTripAlerts.length}
                            </span>
                          )}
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
                      onToggleFilterMode={() => setFilterMode(filterMode === "timeline" ? "all" : "timeline")}
                      canAddActivity={isTripOwner}
                      searchQuery={searchQuery}
                      onClearSearch={() => setSearchQuery("")}
                      onUpdateStatus={isTripOwner ? handleUpdateActivityStatus : undefined}
                      onAddDay={isTripOwner ? handleAddDay : undefined}
                      onDeleteDay={isTripOwner ? handleDeleteDay : undefined}
                      onUpdateDayNote={isTripOwner ? handleUpdateDayNote : undefined}
                      onOpenAutoArrange={isTripOwner ? onOpenAutoArrange : undefined}
                      onOpenAIOptimize={
                        isTripOwner ? onOpenAIOptimize || (() => setIsAIOptimizeOpen(true)) : undefined
                      }
                    />
                  </div>
                )}

                {currentTab === "map" && (
                  <div className="w-full min-w-0">
                    <Suspense fallback={<TabLoadingFallback label="Đang tải bản đồ tuyến đường..." />}>
                      <LiveRouteMap
                        trip={trip}
                        onSelectWaypoint={onSelectWaypoint}
                        onUpdateTrip={isTripOwner ? handleUpdateTrip : undefined}
                        readOnly={isParticipant}
                        searchQuery={searchQuery}
                        onClearSearch={() => setSearchQuery("")}
                      />
                    </Suspense>
                  </div>
                )}

                {currentTab === "members" && (
                  <div className="w-full min-w-0">
                    <Suspense fallback={<TabLoadingFallback label="Đang tải danh sách thành viên..." />}>
                      <MembersView
                        key={trip.id}
                        tripId={trip.id}
                        trip={trip}
                        members={trip.members}
                        onToggleStatus={handleToggleMemberAttendance}
                        onUpdateMembers={isTripOwner ? handleUpdateMembers : undefined}
                        searchQuery={searchQuery}
                        onClearSearch={() => setSearchQuery("")}
                        joinCode={trip.joinCode}
                        joinCodeEnabled={trip.joinCodeEnabled ?? true}
                        joinCodeExpiresAt={trip.joinCodeExpiresAt ?? null}
                        isRealtimeSyncActive={isMemberRealtimeConnected}
                        isTripOwner={isTripOwner}
                        currentUserUid={authUser.id}
                        onManageJoinCode={isTripOwner ? onManageJoinCode : undefined}
                        onAddGuestCompanion={onAddGuestCompanion}
                        onRemoveGuestCompanion={onRemoveGuestCompanion}
                        onOpenGuestModeWithCode={onOpenGuestModeWithCode}
                        onLeaveTrip={isParticipant ? onLeaveTrip : undefined}
                      />
                    </Suspense>
                  </div>
                )}

                {currentTab === "budget" &&
                  (isParticipant ? (
                    <div className="rounded-xl bg-white border border-zinc-200 p-8 text-center space-y-3">
                      <h3 className="text-base font-bold text-zinc-950">Thông tin ngân sách nội bộ</h3>
                      <p className="text-xs text-zinc-500 max-w-md mx-auto">
                        Ngân sách và chứng từ chi phí chỉ hiển thị cho chủ chuyến đi hoặc quản trị viên.
                      </p>
                      <button
                        type="button"
                        onClick={() => setCurrentTab("schedule")}
                        className="h-9 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition cursor-pointer"
                      >
                        Quay lại Lịch trình
                      </button>
                    </div>
                  ) : (
                    <div className="w-full min-w-0">
                      <Suspense fallback={<TabLoadingFallback label="Đang tải quản lý ngân sách..." />}>
                        <BudgetView
                          trip={trip}
                          onUpdateTripBudget={handleUpdateTripBudget}
                          searchQuery={searchQuery}
                          onClearSearch={() => setSearchQuery("")}
                        />
                      </Suspense>
                    </div>
                  ))}
              </>
            )}
          </main>
        </div>

        {trip && isTripOwner && isAIOptimizeOpen && (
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
        {trip && isTripOwner && isAddActivityOpen && (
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
              alerts={visibleTripAlerts}
              onDismissAlert={isTripOwner ? handleDismissAlert : undefined}
              onTriggerAI={
                isTripOwner
                  ? () => {
                      setIsAlertsModalOpen(false);
                      if (onOpenAIOptimize) {
                        onOpenAIOptimize();
                      } else {
                        setIsAIOptimizeOpen(true);
                      }
                    }
                  : undefined
              }
              onScanAlerts={isTripOwner ? onScanAlerts : undefined}
              isScanningAlerts={isScanningAlerts}
            />
          </Suspense>
        )}
        {selectedActivity && (
          <Suspense fallback={null}>
            <ActivityDetailModal
              activity={selectedActivity}
              onClose={() => setSelectedActivity(null)}
              onUpdateStatus={isTripOwner ? handleUpdateActivityStatus : undefined}
              onDeleteActivity={isTripOwner ? handleDeleteActivity : undefined}
              onEditActivity={isTripOwner ? handleEditActivity : undefined}
              canEdit={isTripOwner}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
