import React, { Suspense, lazy, useEffect, useState } from "react";
import { WorkspaceTopShell, type WorkspaceTabItem } from "./WorkspaceTopShell";
import { TimelineSchedule } from "./TimelineSchedule";
import { OfflineIndicator } from "./OfflineIndicator";
import { TripData, Activity, TripMember, Waypoint } from "../../types/travel";
import { AuthUser } from "../../types/auth";
import { isUserTripOwnerOrAdmin } from "../../utils/trip/tripJoinHelpers";
import { isBudgetAlert } from "../../utils/trip/budgetAlerts";
import { countUnreadAlerts, getSeenAlertIds, markAlertsAsSeen } from "../../utils/schedule/seenAlerts";
import {
  CalendarPlus,
  Compass,
  KeyRound,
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
  isAddActivityOpen,
  setIsAddActivityOpen,
  isAlertsModalOpen,
  setIsAlertsModalOpen,
  handleDismissAlert,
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
  onOpenScheduleOptimize,
  onOpenTraditionalPlanner,
  onOpenJoinModal,
  onManageJoinCode,
  onAddGuestCompanion,
  onRemoveGuestCompanion,
  onOpenGuestModeWithCode,
  onLeaveTrip,
  onRefreshCoverPhoto,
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
  isAddActivityOpen: boolean;
  setIsAddActivityOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isAlertsModalOpen: boolean;
  setIsAlertsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleDismissAlert: (id: string) => void;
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
  onOpenScheduleOptimize?: (tab?: "arrange" | "ai") => void;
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
  onRefreshCoverPhoto?: () => Promise<void>;
  isMemberRealtimeConnected?: boolean;
}) {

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
    <div className="rounded-xl bg-[#F7F6F3] border border-[#E6E4DF] p-8 sm:p-12 text-center space-y-5 max-w-2xl mx-auto my-8">
      <div className="w-12 h-12 rounded-xl bg-white border border-[#E6E4DF] text-[#1F6E58] flex items-center justify-center mx-auto shadow-2xs">
        <Compass className="w-6 h-6" />
      </div>
      <div className="space-y-2">
        <h2 className="text-xl sm:text-2xl font-bold text-[#2F3437]">
          Chào {authUser.name}, bạn chưa có chuyến đi nào
        </h2>
        <p className="text-xs sm:text-sm text-zinc-500 max-w-lg mx-auto leading-relaxed">
          Hãy tạo chuyến đi đầu tiên bằng trình lập lịch hoặc nhập mã tham gia nếu bạn được mời vào một hành trình khác.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
        <button
          type="button"
          onClick={onOpenAIPlanner || onOpenTraditionalPlanner || (() => setIsAIPlannerOpen(true))}
          className="h-9 px-4 rounded-lg bg-[#1F6E58] hover:bg-[#185745] text-white font-semibold text-xs transition inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <CalendarPlus className="w-4 h-4" />
          <span>Tạo chuyến đi đầu tiên</span>
        </button>
        {onOpenJoinModal && (
          <button
            type="button"
            onClick={onOpenJoinModal}
            className="h-9 px-4 rounded-lg bg-white hover:bg-[#FAF9F7] text-[#2F3437] font-semibold text-xs border border-[#E6E4DF] transition inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4 text-[#1F6E58]" />
            <span>Tham gia bằng mã</span>
          </button>
        )}
      </div>
    </div>
  );

  const workspaceTabs: WorkspaceTabItem[] = [
    { id: "schedule", label: "1. Lịch trình" },
    { id: "map", label: "2. Bản đồ tuyến" },
    { id: "members", label: "3. Thành viên" },
    ...(!isParticipant ? [{ id: "budget", label: "4. Ngân sách" }] : []),
    {
      id: "trips",
      label: isParticipant ? "4. Danh sách chuyến" : "5. Danh sách chuyến",
      badge: trips.length,
    },
  ];

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-[#F5F4EF] via-[#F2F1EC] to-[#ECEAE3] text-[#2F3437] flex flex-col">
      <WorkspaceTopShell
        trip={trip}
        authUser={authUser}
        role="user"
        currentTab={currentTab}
        tabs={workspaceTabs}
        onSelectTab={(tab) => setCurrentTab(tab)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectActivity={(act, dayIdx) => {
          setSelectedActivity(act);
          setCurrentDayIndex(dayIdx);
          setCurrentTab("schedule");
        }}
        onSelectDay={(dayIdx) => {
          setCurrentDayIndex(dayIdx);
          setCurrentTab("schedule");
        }}
        onSelectLocation={() => setCurrentTab("map")}
        onSelectMember={() => setCurrentTab("members")}
        onToggleAttendance={handleToggleMemberAttendance}
        onOpenEditTripModal={trip && isTripOwner ? () => onOpenEditTripModal?.(trip) : undefined}
        onDeleteCurrentTrip={trip && isTripOwner ? () => onDeleteTrip?.(trip.id) : undefined}
        onRefreshCoverPhoto={trip && isTripOwner ? onRefreshCoverPhoto : undefined}
        onOpenCreateTrip={onOpenAIPlanner || (() => setIsAIPlannerOpen(true))}
        onOpenJoinTrip={onOpenJoinModal}
        onOpenAccount={onOpenAccount}
        onLogout={onLogout}
        isTripParticipant={isParticipant}
        currentUserUid={authUser.id}
      />

      <main className="flex-1 w-full bg-transparent max-w-[1360px] mx-auto px-4 sm:px-8 py-6 space-y-6 min-w-0">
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
              <div className="rounded-lg border border-[#CBE4DA] bg-[#EBF5F1] px-4 py-2.5 flex items-center justify-between text-xs text-[#1F6E58]">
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
              <div className="rounded-xl bg-[#F7F6F3] border border-[#E6E4DF] p-12 text-center text-sm text-zinc-500 font-medium">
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
                  <div className="min-w-0 w-full space-y-3">
                    {isParticipant && (
                      <div className="flex items-center justify-between gap-2 text-xs text-zinc-600 px-1">
                        <span>Bạn đang xem lịch trình với tư cách Hành khách.</span>
                        <button
                          type="button"
                          onClick={() => setCurrentTab("members")}
                          className="font-semibold text-teal-700 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Đoàn &amp; Người thân →</span>
                        </button>
                      </div>
                    )}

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
                      onOpenOptimize={
                        isTripOwner && onOpenScheduleOptimize
                          ? () => onOpenScheduleOptimize("arrange")
                          : undefined
                      }
                      canUndo={Boolean(canUndo && onUndo)}
                      onUndo={onUndo}
                      alertsCount={visibleTripAlerts.length}
                      unreadAlertsCount={unreadAlertCount}
                      onOpenAlerts={handleOpenAlertsModal}
                    />
                  </div>
                )}

                {currentTab === "map" && (
                  <div className="w-full min-w-0">
                    <Suspense fallback={<TabLoadingFallback label="Đang tải bản đồ tuyến đường..." />}>
                      <LiveRouteMap
                        key={trip.id}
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
                    <div className="rounded-xl bg-[#F7F6F3] border border-[#E6E4DF] p-8 text-center space-y-3">
                      <h3 className="text-base font-bold text-[#2F3437]">Thông tin ngân sách nội bộ</h3>
                      <p className="text-xs text-zinc-500 max-w-md mx-auto">
                        Ngân sách và chứng từ chi phí chỉ hiển thị cho chủ chuyến đi hoặc quản trị viên.
                      </p>
                      <button
                        type="button"
                        onClick={() => setCurrentTab("schedule")}
                        className="h-9 px-4 rounded-lg bg-[#1F6E58] hover:bg-[#185745] text-white text-xs font-semibold transition cursor-pointer"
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
              isTripOwner && onOpenScheduleOptimize
                ? () => {
                    setIsAlertsModalOpen(false);
                    onOpenScheduleOptimize("ai");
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
  );
}
