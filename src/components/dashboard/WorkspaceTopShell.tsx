import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  Compass,
  Edit2,
  Info,
  KeyRound,
  LogOut,
  MapPin,
  Plane,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react';
import type { Activity, TripData } from '../../types/travel';
import type { AuthUser } from '../../types/auth';
import { Modal } from '../common/Modal';
import coastalRouteImg from '../../assets/images/voyager_coastal_route_1795948113235.jpg';

export interface WorkspaceTabItem {
  id: string;
  label: string;
  badge?: number | string;
}

interface WorkspaceTopShellProps {
  trip: TripData | null;
  authUser: AuthUser;
  role: 'user' | 'admin';
  currentTab: string;
  tabs: WorkspaceTabItem[];
  secondaryTabs?: WorkspaceTabItem[];
  onSelectTab: (tab: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onSelectActivity?: (activity: Activity, dayIndex: number) => void;
  onSelectLocation?: (locationName: string) => void;
  onSelectMember?: (memberId: string) => void;
  onToggleAttendance?: (memberId: string) => void;
  onOpenEditTripModal?: () => void;
  onDeleteCurrentTrip?: () => void;
  onRefreshCoverPhoto?: () => Promise<void>;
  onOpenCreateTrip?: () => void;
  onOpenJoinTrip?: () => void;
  onOpenAccount?: () => void;
  onLogout: () => void;
  isTripParticipant?: boolean;
  currentUserUid?: string;
}

export const WorkspaceTopShell: React.FC<WorkspaceTopShellProps> = ({
  trip,
  authUser,
  role,
  currentTab,
  tabs,
  secondaryTabs = [],
  onSelectTab,
  searchQuery,
  onSearchChange,
  onSelectActivity,
  onSelectLocation,
  onSelectMember,
  onToggleAttendance,
  onOpenEditTripModal,
  onDeleteCurrentTrip,
  onRefreshCoverPhoto,
  onOpenCreateTrip,
  onOpenJoinTrip,
  onOpenAccount,
  onLogout,
  isTripParticipant = false,
  currentUserUid,
}) => {
  const isAdminMode = role === 'admin';
  const inputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isTripDetailsOpen, setIsTripDetailsOpen] = useState(false);
  const [coverLoadError, setCoverLoadError] = useState(false);
  const [isRefreshingCover, setIsRefreshingCover] = useState(false);

  useEffect(() => {
    setIsDeleteConfirmOpen(false);
    setIsTripDetailsOpen(false);
  }, [trip?.id]);

  useEffect(() => {
    setCoverLoadError(false);
  }, [trip?.id, trip?.coverImageUrl]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setIsDropdownOpen(true);
      }
      if (e.key === 'Escape') {
        setIsDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchingActivities: { activity: Activity; dayIndex: number; dayName: string }[] = [];
  if (normalizedQuery && trip) {
    trip.days.forEach((day) => {
      day.activities.forEach((activity) => {
        if (
          activity.title.toLowerCase().includes(normalizedQuery) ||
          activity.location.toLowerCase().includes(normalizedQuery) ||
          activity.details?.toLowerCase().includes(normalizedQuery) ||
          activity.status.toLowerCase().includes(normalizedQuery)
        ) {
          matchingActivities.push({ activity, dayIndex: day.dayIndex, dayName: day.dayName });
        }
      });
    });
  }

  const matchingLocations: { name: string; type: 'waypoint' | 'activity'; subtext?: string }[] = [];
  if (normalizedQuery && trip) {
    const seenLocations = new Set<string>();
    trip.waypoints.forEach((wp) => {
      if (wp.name.toLowerCase().includes(normalizedQuery) || wp.code.toLowerCase().includes(normalizedQuery)) {
        seenLocations.add(wp.name.toLowerCase());
        matchingLocations.push({
          name: wp.name,
          type: 'waypoint',
          subtext: `Điểm dừng #${wp.code} trên lộ trình (${wp.status})`,
        });
      }
    });
    trip.days.forEach((day) => {
      day.activities.forEach((act) => {
        if (act.location.toLowerCase().includes(normalizedQuery) && !seenLocations.has(act.location.toLowerCase())) {
          seenLocations.add(act.location.toLowerCase());
          matchingLocations.push({
            name: act.location,
            type: 'activity',
            subtext: `Địa điểm trong Ngày ${day.dayIndex} (${act.title})`,
          });
        }
      });
    });
  }

  const matchingMembers =
    normalizedQuery && trip
      ? trip.members.filter(
          (m) =>
            m.name.toLowerCase().includes(normalizedQuery) ||
            m.role.toLowerCase().includes(normalizedQuery) ||
            m.phone.toLowerCase().includes(normalizedQuery) ||
            (m.specialPreference && m.specialPreference.toLowerCase().includes(normalizedQuery)),
        )
      : [];

  const totalResults = matchingActivities.length + matchingLocations.length + matchingMembers.length;

  const isTripContextTab = !['trips', 'users', 'ai'].includes(currentTab);
  const pageTitle = isTripContextTab
    ? trip
      ? trip.title
      : isAdminMode
        ? 'Không gian điều phối quản trị'
        : 'Chưa chọn chuyến đi'
    : currentTab === 'users'
      ? 'Quản lý người dùng'
      : currentTab === 'ai'
        ? 'Quản lý gợi ý thông minh'
        : isAdminMode
          ? 'Danh sách chuyến đi hệ thống'
          : 'Danh sách chuyến đi của bạn';

  return (
    <>
      {/* Minimal Notion-style Top Utility Bar */}
      <header className="sticky top-0 z-30 bg-[#F8F7F4]/88 backdrop-blur-md border-b border-[#E6E4DF]">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
          {/* Left: Brand & Breadcrumb */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onSelectTab(isAdminMode ? 'trips' : 'schedule')}
              className="flex items-center gap-2 text-sm font-bold text-[#2F3437] hover:text-[#1F6E58] transition cursor-pointer shrink-0"
            >
              <span className="w-7 h-7 rounded-md bg-[#1F6E58] text-white flex items-center justify-center shrink-0">
                <Compass className="w-4 h-4" />
              </span>
              <span className="tracking-tight">Voyager</span>
            </button>

            {isAdminMode && (
              <span className="text-[11px] font-semibold text-[#1F6E58] bg-[#EBF5F1] px-2 py-0.5 rounded shrink-0">
                Quản trị
              </span>
            )}

            {trip && (
              <div className="hidden md:flex items-center gap-1.5 text-xs text-zinc-400 min-w-0">
                <span>/</span>
                <button
                  type="button"
                  onClick={() => onSelectTab('schedule')}
                  className="truncate max-w-[220px] font-medium text-zinc-700 hover:text-[#1F6E58] cursor-pointer"
                >
                  {trip.title}
                </button>
              </div>
            )}
          </div>

          {/* Center/Right: Global Search + Compact Actions */}
          <div className="flex items-center gap-2 min-w-0 flex-1 justify-end">
            <div ref={searchContainerRef} className="relative w-full max-w-[260px] sm:max-w-[300px]">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setIsDropdownOpen(true)}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setIsDropdownOpen(true);
                }}
                placeholder="Tìm hoạt động, điểm, thành viên..."
                className="w-full h-8 pl-8 pr-10 text-xs rounded-md bg-[#F7F6F3] hover:bg-[#F0EFEA] focus:bg-white text-[#2F3437] border border-transparent focus:border-[#1F6E58] focus:outline-none transition"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    setIsDropdownOpen(false);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-1 text-xs text-zinc-400 hover:text-zinc-800 cursor-pointer"
                  title="Xóa tìm kiếm"
                >
                  ✕
                </button>
              ) : (
                <kbd className="hidden sm:inline-block absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono px-1 py-0.5 rounded bg-white border border-[#E6E4DF] text-zinc-400">
                  ⌘K
                </kbd>
              )}

              {isDropdownOpen && normalizedQuery && (
                <div className="absolute right-0 left-0 sm:left-auto sm:w-[380px] mt-1.5 rounded-lg overflow-hidden z-50 text-xs max-h-[420px] overflow-y-auto bg-white shadow-xl border border-[#E6E4DF] text-zinc-800 divide-y divide-zinc-100">
                  <div className="px-3 py-2 border-b flex items-center justify-between bg-[#F7F6F3] border-[#E6E4DF] text-zinc-700">
                    <span className="font-semibold">Kết quả tìm kiếm ({totalResults})</span>
                    <span className="text-[11px] text-zinc-400">ESC để đóng</span>
                  </div>

                  {totalResults === 0 ? (
                    <div className="p-6 text-center text-zinc-400">
                      Không tìm thấy dữ liệu khớp với &quot;{searchQuery}&quot;.
                    </div>
                  ) : (
                    <div>
                      {matchingActivities.length > 0 && (
                        <div className="p-2">
                          <div className="px-2 py-1 text-[11px] font-semibold text-zinc-500 flex items-center gap-1.5">
                            <Calendar className="w-3 h-3 text-[#1F6E58]" />
                            <span>Hoạt động ({matchingActivities.length})</span>
                          </div>
                          <div className="space-y-1 mt-1">
                            {matchingActivities.slice(0, 5).map(({ activity, dayIndex }) => (
                              <div
                                key={activity.id}
                                onClick={() => {
                                  onSelectActivity?.(activity, dayIndex);
                                  setIsDropdownOpen(false);
                                }}
                                className="p-2 rounded-md cursor-pointer transition flex items-center justify-between gap-2 hover:bg-[#F7F6F3]"
                              >
                                <div className="flex-1 min-w-0">
                                  <div className="font-semibold truncate text-[#2F3437]">{activity.title}</div>
                                  <div className="text-[11px] text-zinc-500 flex items-center gap-1.5 mt-0.5 tabular-nums">
                                    <span className="font-medium text-[#1F6E58]">Ngày {dayIndex}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono">
                                      {activity.timeStart}–{activity.timeEnd}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate">{activity.location}</span>
                                  </div>
                                </div>
                                <span className="text-[11px] text-zinc-500 shrink-0">{activity.status}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {matchingLocations.length > 0 && (
                        <div className="p-2 border-t border-zinc-100">
                          <div className="px-2 py-1 text-[11px] font-semibold text-zinc-500 flex items-center gap-1.5">
                            <MapPin className="w-3 h-3 text-[#1F6E58]" />
                            <span>Địa điểm ({matchingLocations.length})</span>
                          </div>
                          <div className="space-y-1 mt-1">
                            {matchingLocations.slice(0, 4).map((loc, idx) => (
                              <div
                                key={idx}
                                onClick={() => {
                                  onSelectLocation?.(loc.name);
                                  setIsDropdownOpen(false);
                                }}
                                className="p-2 rounded-md cursor-pointer transition flex items-center justify-between gap-2 hover:bg-[#F7F6F3]"
                              >
                                <div className="flex-1 min-w-0">
                                  <div className="font-semibold truncate text-[#2F3437]">{loc.name}</div>
                                  {loc.subtext && (
                                    <div className="text-[11px] text-zinc-400 truncate mt-0.5">{loc.subtext}</div>
                                  )}
                                </div>
                                <span className="text-[11px] font-semibold text-[#1F6E58] shrink-0">Bản đồ →</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {matchingMembers.length > 0 && (
                        <div className="p-2 border-t border-zinc-100">
                          <div className="px-2 py-1 text-[11px] font-semibold text-zinc-500 flex items-center gap-1.5">
                            <Users className="w-3 h-3 text-[#1F6E58]" />
                            <span>Thành viên ({matchingMembers.length})</span>
                          </div>
                          <div className="space-y-1 mt-1">
                            {matchingMembers.slice(0, 4).map((m) => {
                              const canToggleMember =
                                !isTripParticipant ||
                                Boolean(currentUserUid && (m.uid === currentUserUid || m.invitedByUid === currentUserUid));
                              return (
                                <div
                                  key={m.id}
                                  className="p-2 rounded-md transition flex items-center justify-between gap-2 hover:bg-[#F7F6F3]"
                                >
                                  <div
                                    onClick={() => {
                                      onSelectMember?.(m.id);
                                      setIsDropdownOpen(false);
                                    }}
                                    className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer"
                                  >
                                    <div className="w-7 h-7 rounded-full bg-[#1F6E58] text-white font-semibold flex items-center justify-center shrink-0 text-xs">
                                      {m.avatar}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-semibold truncate text-[#2F3437]">{m.name}</div>
                                      <div className="text-[11px] text-zinc-500 truncate">
                                        {m.role}
                                        {m.phone ? ` · ${m.phone}` : ''}
                                      </div>
                                    </div>
                                  </div>

                                  {canToggleMember && onToggleAttendance ? (
                                    <button
                                      type="button"
                                      onClick={() => onToggleAttendance(m.id)}
                                      className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 transition shrink-0 cursor-pointer ${
                                        m.attendanceStatus === 'Có mặt'
                                          ? 'bg-[#1F6E58] text-white'
                                          : 'bg-[#F7F6F3] text-zinc-700 hover:bg-[#EBF5F1] hover:text-[#1F6E58]'
                                      }`}
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>{m.attendanceStatus || 'Điểm danh'}</span>
                                    </button>
                                  ) : (
                                    <span className="text-[11px] text-zinc-500 shrink-0">
                                      {m.attendanceStatus || 'Chưa điểm danh'}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {onOpenJoinTrip && (
              <button
                type="button"
                onClick={onOpenJoinTrip}
                className="h-8 px-2.5 rounded-md border border-[#E6E4DF] bg-white hover:bg-[#F7F6F3] text-[#2F3437] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                title="Tham gia chuyến đi bằng mã"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#1F6E58]" />
                <span className="hidden lg:inline">Nhập mã</span>
              </button>
            )}

            {onOpenCreateTrip && (
              <button
                type="button"
                onClick={onOpenCreateTrip}
                className="h-8 px-3 rounded-md bg-[#1F6E58] hover:bg-[#185745] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tạo chuyến</span>
              </button>
            )}

            <div className="h-5 w-px bg-[#E6E4DF] mx-0.5 hidden sm:block" aria-hidden="true" />

            {onOpenAccount && (
              <button
                type="button"
                onClick={onOpenAccount}
                className="h-8 px-2 rounded-md hover:bg-[#F7F6F3] text-zinc-700 hover:text-[#2F3437] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
                title={`Tài khoản: ${authUser.name}`}
              >
                <UserCog className="w-3.5 h-3.5 text-zinc-500" />
                <span className="hidden md:inline max-w-[110px] truncate">{authUser.name}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onLogout}
              title="Đăng xuất"
              className="h-8 px-2 rounded-md hover:bg-rose-50 text-zinc-500 hover:text-rose-700 text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      {/* Scenic Panoramic Cover Banner (Travel Planner OS style) */}
      <div className="relative h-24 sm:h-32 w-full overflow-hidden border-b border-[#E4E2DC] bg-[#ECEAE3]">
        <img
          src={isTripContextTab && trip?.coverImageUrl && !coverLoadError ? trip.coverImageUrl : coastalRouteImg}
          alt={isTripContextTab && trip?.destinationFull ? `Cảnh quan ${trip.destinationFull}` : 'Cảnh quan hành trình Voyager'}
          onError={() => setCoverLoadError(true)}
          className="w-full h-full object-cover object-center opacity-90 transition-opacity duration-300"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-transparent via-[#F5F4EF]/15 to-[#F5F4EF]/80"
        />
        <div className="absolute inset-0 max-w-[1360px] mx-auto px-4 sm:px-8 py-2.5 flex items-start justify-between pointer-events-none">
          <div>
            {isTripContextTab && trip && onRefreshCoverPhoto && (
              <button
                type="button"
                disabled={isRefreshingCover}
                onClick={async () => {
                  if (isRefreshingCover) return;
                  setIsRefreshingCover(true);
                  try {
                    await onRefreshCoverPhoto();
                  } finally {
                    setIsRefreshingCover(false);
                  }
                }}
                title="Tìm ảnh bìa mới theo nơi đến qua Pixabay"
                className="pointer-events-auto h-7 px-2.5 rounded-md bg-white/90 hover:bg-white text-[#2F3437] border border-[#E6E4DF] shadow-2xs text-[11px] font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 text-[#1F6E58] ${isRefreshingCover ? 'animate-spin' : ''}`} />
                <span>{isRefreshingCover ? 'Đang tìm ảnh...' : 'Đổi ảnh bìa'}</span>
              </button>
            )}
          </div>
          <div className="text-right hidden sm:block self-end">
            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold tracking-[0.14em] uppercase bg-[#1F6E58] text-white shadow-2xs">
              VOYAGER WORKSPACE
            </span>
            <div className="text-xs font-bold tracking-wider uppercase text-[#2F3437] mt-1 drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]">
              {trip ? `${trip.origin} — ${trip.destination}` : 'TRAVEL PLANNER OS'}
            </div>
          </div>
        </div>
      </div>

      {/* Document Page Header + Horizontal Section Tabs (Transparent over soft canvas) */}
      <div className="bg-transparent border-b border-[#E4E2DC]">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8">
          <div className="flex items-end justify-between gap-4">
            <div className="min-w-0 flex-1">
              {/* Overlapping Icon Badge */}
              <div className="-mt-6 sm:-mt-7 mb-3 relative z-10 w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#FAF9F6] border border-[#E4E2DC] shadow-xs flex items-center justify-center text-[#1F6E58]">
                <Plane className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-3xl font-bold text-[#2F3437] tracking-tight">
                  {pageTitle}
                </h1>
                {isTripContextTab && trip && (
                  <button
                    type="button"
                    onClick={() => setIsTripDetailsOpen((prev) => !prev)}
                    aria-expanded={isTripDetailsOpen}
                    title={isTripDetailsOpen ? 'Thu gọn thông tin chuyến đi' : 'Xem thông tin, chỉnh sửa hoặc xóa chuyến đi'}
                    className={`h-7 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer shrink-0 ${
                      isTripDetailsOpen
                        ? 'bg-[#EBF5F1] border-[#CBE4DA] text-[#1F6E58]'
                        : 'bg-white/65 hover:bg-white text-zinc-600 hover:text-[#2F3437] border-[#E4E2DC]'
                    }`}
                  >
                    <Info className="w-3.5 h-3.5" />
                    <span>Chi tiết</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        isTripDetailsOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                )}
              </div>

              {isTripContextTab && trip ? (
                isTripDetailsOpen && (
                  <div className="mt-2.5 p-3 rounded-lg bg-white/75 backdrop-blur-xs border border-[#E4E2DC] flex flex-wrap items-center justify-between gap-3 animate-fade-in">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-600 tabular-nums">
                      <span className="font-mono font-semibold text-[#1F6E58]">{trip.code}</span>
                      <span aria-hidden="true">·</span>
                      <span className={trip.status === 'Đang vận hành' ? 'text-amber-700 font-semibold' : ''}>
                        {trip.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Ngày {trip.currentDay}/{trip.totalDays}
                      </span>
                      {trip.dates && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{trip.dates}</span>
                        </>
                      )}
                      {trip.totalKm > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>~{trip.totalKm} km</span>
                        </>
                      )}
                      {trip.vehicle && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{trip.vehicle}</span>
                        </>
                      )}
                      {isTripParticipant && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#1F6E58]">Hành khách (Chỉ xem)</span>
                        </>
                      )}
                    </div>

                    {(onOpenEditTripModal || onDeleteCurrentTrip) && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onOpenEditTripModal && (
                          <button
                            type="button"
                            onClick={onOpenEditTripModal}
                            className="h-7 px-2.5 rounded-md border border-[#E4E2DC] bg-white hover:bg-[#EBF5F1] text-[#2F3437] hover:text-[#1F6E58] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                          >
                            <Edit2 className="w-3 h-3" />
                            <span>Chỉnh sửa</span>
                          </button>
                        )}
                        {onDeleteCurrentTrip && (
                          <button
                            type="button"
                            onClick={() => setIsDeleteConfirmOpen(true)}
                            className="h-7 px-2.5 rounded-md border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Xóa chuyến</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              ) : (
                <p className="text-xs text-zinc-500 mt-1">
                  {isAdminMode
                    ? 'Theo dõi toàn bộ chuyến đi, tài khoản người dùng và cấu hình điều phối.'
                    : 'Quản lý lịch trình từng ngày, tuyến đường thực tế, thành viên và ngân sách.'}
                </p>
              )}
            </div>
          </div>

          {/* Horizontal Document Tabs */}
          <nav
            aria-label="Điều hướng phân hệ"
            className="mt-5 flex items-center gap-1 sm:gap-2 overflow-x-auto -mb-px"
          >
            {tabs.map((item) => {
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`px-3 py-2.5 text-xs sm:text-[13px] border-b-2 transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-[#1F6E58] text-[#1F6E58] font-semibold'
                      : 'border-transparent text-zinc-500 hover:text-[#2F3437] font-medium'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        isActive ? 'text-[#1F6E58]' : 'text-zinc-400'
                      }`}
                    >
                      ({item.badge})
                    </span>
                  )}
                </button>
              );
            })}

            {secondaryTabs.length > 0 && (
              <>
                <span className="h-4 w-px bg-[#E6E4DF] mx-1 shrink-0" aria-hidden="true" />
                {secondaryTabs.map((item) => {
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectTab(item.id)}
                      className={`px-3 py-2.5 text-xs sm:text-[13px] border-b-2 transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'border-[#1F6E58] text-[#1F6E58] font-semibold'
                          : 'border-transparent text-zinc-500 hover:text-[#2F3437] font-medium'
                      }`}
                    >
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </>
            )}
          </nav>
        </div>
      </div>

      {trip && onDeleteCurrentTrip && (
        <Modal
          isOpen={isDeleteConfirmOpen}
          onClose={() => setIsDeleteConfirmOpen(false)}
          maxWidth="sm"
          hideHeader
        >
          <div className="space-y-4">
            <h3 className="text-base font-bold text-[#2F3437]">Xóa chuyến đi?</h3>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Chuyến đi <strong>{trip.title}</strong> ({trip.code}) cùng toàn bộ lịch trình và chứng từ liên quan sẽ bị xóa vĩnh viễn.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsDeleteConfirmOpen(false)}
                className="h-9 px-3.5 rounded-lg bg-[#F7F6F3] hover:bg-[#ECEAE4] text-[#2F3437] text-xs font-semibold transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteCurrentTrip();
                  setIsDeleteConfirmOpen(false);
                }}
                className="h-9 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition cursor-pointer"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};
