import React from 'react';
import {
  Bell,
  Plus,
  Coffee,
  Landmark,
  Mountain,
  Bus,
  UtensilsCrossed,
  MapPin,
  Pin,
  RotateCcw,
  SlidersHorizontal,
  Columns3,
  List,
  ArrowUpRight,
} from 'lucide-react';
import { DaySchedule, Activity } from '../../types/travel';

const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  sightseeing: 'Tham quan',
  meal: 'Ăn uống',
  transport: 'Di chuyển',
  hotel: 'Lưu trú',
  checkin: 'Check-in',
  briefing: 'Điều hành',
};

interface TimelineScheduleProps {
  days: DaySchedule[];
  currentDayIndex: number;
  onSelectDay: (dayIndex: number) => void;
  onAddActivity: () => void;
  onSelectActivity: (activity: Activity) => void;
  filterMode: 'timeline' | 'all';
  onToggleFilterMode: () => void;
  canAddActivity?: boolean;
  searchQuery?: string;
  onClearSearch?: () => void;
  onUpdateStatus?: (id: string, newStatus: Activity['status']) => void;
  onAddDay?: () => void;
  onDeleteDay?: (dayIndex: number) => void;
  onUpdateDayNote?: (dayIndex: number, note: string) => void;
  onOpenOptimize?: () => void;
  canUndo?: boolean;
  onUndo?: () => void;
  alertsCount?: number;
  unreadAlertsCount?: number;
  onOpenAlerts?: () => void;
}

export const TimelineSchedule: React.FC<TimelineScheduleProps> = ({
  days,
  currentDayIndex,
  onSelectDay,
  onAddActivity,
  onSelectActivity,
  filterMode,
  onToggleFilterMode,
  canAddActivity = true,
  searchQuery = '',
  onClearSearch,
  onUpdateStatus,
  onAddDay,
  onDeleteDay,
  onUpdateDayNote,
  onOpenOptimize,
  canUndo = false,
  onUndo,
  alertsCount = 0,
  unreadAlertsCount = 0,
  onOpenAlerts,
}) => {
  const currentDay = days.find((d) => d.dayIndex === currentDayIndex) || days[0] || {
    dayIndex: 1,
    fullDate: 'Ngày 1',
    dayName: 'T2',
    dateNum: 1,
    activities: [],
    dispatcherNote: '',
  };
  const normalizedQuery = (searchQuery || '').trim().toLowerCase();

  const matchesSearch = (activity: Activity) => {
    if (!normalizedQuery) return true;
    return (
      activity.title.toLowerCase().includes(normalizedQuery) ||
      activity.location.toLowerCase().includes(normalizedQuery) ||
      (activity.details && activity.details.toLowerCase().includes(normalizedQuery)) ||
      activity.status.toLowerCase().includes(normalizedQuery) ||
      activity.type.toLowerCase().includes(normalizedQuery)
    );
  };

  const filteredActivities = (currentDay.activities || []).filter(matchesSearch);

  const confirmedCount = (currentDay.activities || []).filter(
    (a) => a.status === 'Đã xác nhận' || a.status === 'Hoàn tất',
  ).length;
  const pendingCount = (currentDay.activities || []).filter(
    (a) => a.status === 'Cần xử lý' || a.status === 'Đang diễn ra' || a.status === 'Chờ duyệt',
  ).length;

  const totalTripActivities = days.reduce((sum, d) => sum + (d.activities?.length || 0), 0);
  const totalTripCompleted = days.reduce(
    (sum, d) => sum + (d.activities?.filter((a) => a.status === 'Hoàn tất').length || 0),
    0,
  );

  const otherDaysWithMatches = normalizedQuery
    ? days.filter((d) => d.dayIndex !== currentDay.dayIndex && d.activities.some(matchesSearch))
    : [];

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'meal':
        return <Coffee className="w-3.5 h-3.5 text-amber-700" />;
      case 'hotel':
      case 'checkin':
        return <UtensilsCrossed className="w-3.5 h-3.5 text-zinc-600" />;
      case 'transport':
        return <Bus className="w-3.5 h-3.5 text-[#1F6E58]" />;
      case 'sightseeing':
        return <Mountain className="w-3.5 h-3.5 text-[#1F6E58]" />;
      default:
        return <Landmark className="w-3.5 h-3.5 text-zinc-600" />;
    }
  };

  const getStatusClass = (status: Activity['status']) => {
    switch (status) {
      case 'Hoàn tất':
        return 'text-emerald-800 bg-emerald-50 border-emerald-200';
      case 'Đang diễn ra':
        return 'text-amber-800 bg-amber-50 border-amber-200';
      case 'Cần xử lý':
        return 'text-rose-800 bg-rose-50 border-rose-200';
      case 'Chờ duyệt':
        return 'text-zinc-700 bg-[#F7F6F3] border-[#E6E4DF]';
      case 'Đã xác nhận':
        return 'text-[#1F6E58] bg-[#EBF5F1] border-[#CBE4DA]';
      default:
        return 'text-zinc-700 bg-[#F7F6F3] border-[#E6E4DF]';
    }
  };

  const renderActivityCard = (activity: Activity) => {
    const isOngoing = activity.status === 'Đang diễn ra';
    return (
      <div
        key={activity.id}
        onClick={() => onSelectActivity(activity)}
        className={`rounded-lg border p-3 space-y-2 cursor-pointer transition bg-white ${
          isOngoing
            ? 'border-amber-300 bg-amber-50/35 hover:border-amber-400'
            : 'border-[#E6E4DF] hover:border-[#C5C2B9]'
        }`}
      >
        <div className="flex items-start gap-2 min-w-0">
          <span className="mt-0.5 shrink-0">{getActivityIcon(activity.type)}</span>
          <h4 className="text-[13px] font-semibold text-[#2F3437] leading-snug line-clamp-2 flex-1">
            {activity.title}
          </h4>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
          <span className="font-mono font-medium text-zinc-500">
            {activity.timeStart}–{activity.timeEnd}
          </span>

          <div onClick={(e) => (onUpdateStatus ? e.stopPropagation() : undefined)}>
            {onUpdateStatus ? (
              <select
                aria-label={`Trạng thái hoạt động ${activity.title}`}
                value={activity.status}
                onChange={(e) => onUpdateStatus(activity.id, e.target.value as Activity['status'])}
                className={`border rounded px-1.5 py-0.5 text-[10px] font-semibold outline-none cursor-pointer transition ${getStatusClass(activity.status)}`}
              >
                <option value="Đã xác nhận" className="bg-white text-zinc-900">Đã xác nhận</option>
                <option value="Đang diễn ra" className="bg-white text-zinc-900">Đang diễn ra</option>
                <option value="Cần xử lý" className="bg-white text-zinc-900">Cần xử lý</option>
                <option value="Hoàn tất" className="bg-white text-zinc-900">Hoàn tất</option>
                <option value="Chờ duyệt" className="bg-white text-zinc-900">Chờ duyệt</option>
              </select>
            ) : (
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${getStatusClass(activity.status)}`}>
                {activity.status}
              </span>
            )}
          </div>
        </div>

        {(activity.location || activity.details || (canAddActivity && activity.cost !== undefined && activity.cost > 0)) && (
          <div className="space-y-1 pt-0.5 border-t border-[#F3F2EE] text-[11px] text-zinc-500">
            {activity.location && (
              <div className="flex items-center gap-1 truncate">
                <MapPin className="w-3 h-3 text-[#1F6E58] shrink-0" />
                <span className="truncate">{activity.location}</span>
              </div>
            )}
            {activity.details && (
              <p className="text-zinc-400 line-clamp-2 leading-relaxed">{activity.details}</p>
            )}
            {canAddActivity && activity.cost !== undefined && activity.cost > 0 && (
              <div className="font-mono font-semibold text-zinc-700 tabular-nums">
                {activity.cost.toLocaleString('vi-VN')} ₫
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderActivityRow = (activity: Activity) => {
    const isOngoing = activity.status === 'Đang diễn ra';
    return (
      <div
        key={activity.id}
        onClick={() => onSelectActivity(activity)}
        className={`px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-pointer transition ${
          isOngoing ? 'bg-amber-50/45 hover:bg-amber-50/75' : 'hover:bg-[#FAF9F7]'
        }`}
      >
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="font-mono text-xs font-semibold text-zinc-700 tabular-nums shrink-0 pt-0.5 w-24">
            {activity.timeStart}–{activity.timeEnd}
          </div>

          <div className="w-7 h-7 rounded-md bg-[#F7F6F3] flex items-center justify-center shrink-0">
            {getActivityIcon(activity.type)}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h4 className="text-[13px] sm:text-sm font-semibold text-[#2F3437] leading-snug">
                {activity.title}
              </h4>
              <span className="text-[11px] text-zinc-500">
                {ACTIVITY_TYPE_LABELS[activity.type] || activity.type}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-zinc-500 mt-0.5">
              {activity.location && (
                <span className="inline-flex items-center gap-1 truncate max-w-xs">
                  <MapPin className="w-3 h-3 text-[#1F6E58] shrink-0" />
                  <span className="truncate">{activity.location}</span>
                </span>
              )}
              {activity.details && (
                <span className="text-zinc-400 truncate max-w-md">· {activity.details}</span>
              )}
            </div>
          </div>
        </div>

        <div
          className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-0 sm:pl-3"
          onClick={(e) => (onUpdateStatus ? e.stopPropagation() : undefined)}
        >
          {canAddActivity && activity.cost !== undefined && activity.cost > 0 && (
            <span className="font-mono text-xs font-semibold text-zinc-800 tabular-nums">
              {activity.cost.toLocaleString('vi-VN')} ₫
            </span>
          )}

          {onUpdateStatus ? (
            <select
              aria-label={`Trạng thái hoạt động ${activity.title}`}
              value={activity.status}
              onChange={(e) => onUpdateStatus(activity.id, e.target.value as Activity['status'])}
              className={`border rounded-md px-2.5 py-1 font-semibold outline-none cursor-pointer transition text-xs ${getStatusClass(activity.status)}`}
            >
              <option value="Đã xác nhận" className="bg-white text-zinc-900">Đã xác nhận</option>
              <option value="Đang diễn ra" className="bg-white text-zinc-900">Đang diễn ra</option>
              <option value="Cần xử lý" className="bg-white text-zinc-900">Cần xử lý</option>
              <option value="Hoàn tất" className="bg-white text-zinc-900">Hoàn tất</option>
              <option value="Chờ duyệt" className="bg-white text-zinc-900">Chờ duyệt</option>
            </select>
          ) : (
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${getStatusClass(activity.status)}`}>
              {activity.status}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-4 w-full min-w-0">
      {/* Editorial Section Heading (Travel Planner OS style) */}
      <div className="pb-3 border-b border-[#E6E4DF] flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[#1F6E58] tracking-tight">1. Lịch trình từng ngày</h2>
          <p className="text-xs text-[#9C6653] mt-0.5">
            ↓ Bấm vào từng thẻ để xem chi tiết, chuyển trạng thái hoặc thêm hoạt động theo ngày
          </p>
        </div>

        <span className="text-xs text-zinc-500 tabular-nums shrink-0">
          {filterMode === 'all'
            ? `${days.length} ngày · ${totalTripCompleted}/${totalTripActivities} hoàn tất`
            : `Ngày ${currentDay.dayIndex} (${currentDay.fullDate}) · ${confirmedCount}/${(currentDay.activities || []).length} đã xác nhận`}
        </span>
      </div>

      {/* View Mode & Action Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-[#F7F6F3] p-0.5 rounded-lg border border-[#E6E4DF] text-xs shrink-0">
            <button
              type="button"
              onClick={() => filterMode !== 'all' && onToggleFilterMode()}
              className={`h-7 px-2.5 rounded-md font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                filterMode === 'all'
                  ? 'bg-white text-[#2F3437] font-semibold shadow-2xs'
                  : 'text-zinc-600 hover:text-[#2F3437]'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5 text-[#1F6E58]" />
              <span>Theo cột ngày</span>
            </button>
            <button
              type="button"
              onClick={() => filterMode !== 'timeline' && onToggleFilterMode()}
              className={`h-7 px-2.5 rounded-md font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                filterMode === 'timeline'
                  ? 'bg-white text-[#2F3437] font-semibold shadow-2xs'
                  : 'text-zinc-600 hover:text-[#2F3437]'
              }`}
            >
              <List className="w-3.5 h-3.5 text-[#1F6E58]" />
              <span>Chi tiết 1 ngày</span>
            </button>
          </div>

          {onAddDay && (
            <button
              type="button"
              onClick={onAddDay}
              className="h-8 px-2.5 rounded-md border border-[#E6E4DF] bg-white hover:bg-[#F7F6F3] text-[#1F6E58] text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm ngày</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canUndo && onUndo && (
            <button
              type="button"
              onClick={onUndo}
              className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-md border border-[#E6E4DF] bg-white hover:bg-[#F7F6F3] text-[#2F3437] text-xs font-medium transition cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-zinc-500" />
              <span>Hoàn tác</span>
            </button>
          )}

          {onOpenAlerts && (
            <button
              type="button"
              onClick={onOpenAlerts}
              className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-md border text-xs font-semibold transition cursor-pointer whitespace-nowrap tabular-nums ${
                unreadAlertsCount > 0 || alertsCount > 0
                  ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950'
                  : 'border-[#E6E4DF] bg-white hover:bg-[#F7F6F3] text-[#2F3437]'
              }`}
            >
              <Bell className={`w-3.5 h-3.5 ${unreadAlertsCount > 0 || alertsCount > 0 ? 'text-amber-700' : 'text-zinc-500'}`} />
              <span>
                Cảnh báo
                {unreadAlertsCount > 0
                  ? ` (${unreadAlertsCount} mới)`
                  : alertsCount > 0
                    ? ` (${alertsCount})`
                    : ''}
              </span>
            </button>
          )}

          {onOpenOptimize && (
            <button
              type="button"
              onClick={onOpenOptimize}
              className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-md border border-[#E6E4DF] bg-white hover:bg-[#F7F6F3] text-[#2F3437] text-xs font-semibold transition cursor-pointer whitespace-nowrap"
              title="Sắp xếp giờ/lộ trình và đề xuất tối ưu theo cảnh báo"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#1F6E58]" />
              <span>Tối ưu lịch trình</span>
            </button>
          )}

          {canAddActivity && (
            <button
              type="button"
              onClick={onAddActivity}
              className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md bg-[#1F6E58] hover:bg-[#185745] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm hoạt động</span>
            </button>
          )}
        </div>
      </div>

      {/* Search Notice */}
      {normalizedQuery && (
        <div className="px-4 py-2.5 rounded-lg bg-[#EBF5F1] border border-[#CBE4DA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#142423]">
          <div className="flex items-center gap-2">
            <span>
              Đang lọc theo <strong>&quot;{searchQuery}&quot;</strong>
              {filterMode === 'timeline' ? ` · ${filteredActivities.length} kết quả` : ''}
            </span>
            {filterMode === 'timeline' && otherDaysWithMatches.length > 0 && (
              <span className="text-[#1F6E58]">
                (Ngày khác:{' '}
                {otherDaysWithMatches.map((d, i) => (
                  <React.Fragment key={d.dayIndex}>
                    {i > 0 ? ', ' : ''}
                    <button
                      type="button"
                      onClick={() => onSelectDay(d.dayIndex)}
                      className="font-semibold underline cursor-pointer"
                    >
                      Ngày {d.dayIndex}
                    </button>
                  </React.Fragment>
                ))}
                )
              </span>
            )}
          </div>
          {onClearSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="font-semibold text-rose-700 hover:underline cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}

      {/* Mode A: Notion-style Day-by-Day Columns ('all') */}
      {filterMode === 'all' ? (
        <div className="flex gap-3.5 overflow-x-auto pb-4 items-start">
          {days.map((day) => {
            const dayActs = (day.activities || []).filter(matchesSearch);
            const isSelectedDay = day.dayIndex === currentDayIndex;

            return (
              <div
                key={day.dayIndex}
                className={`w-[272px] sm:w-[292px] shrink-0 overflow-hidden rounded-xl bg-[#FAF9F6]/90 border p-2.5 flex flex-col gap-2 ${
                  isSelectedDay ? 'border-[#C7DFD5]' : 'border-[#E6E4DF]'
                }`}
              >
                {/* Column Header */}
                <div className="px-1 pt-0.5 pb-1 flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded bg-[#E9E7E1] text-[#2F3437] text-xs font-semibold whitespace-nowrap">
                      Ngày {day.dayIndex}
                    </span>
                    <span className="text-xs font-mono text-zinc-500 tabular-nums">
                      {dayActs.length}
                    </span>
                    {day.hasWarning && (
                      <span className="text-amber-600 text-xs" title="Có cảnh báo">•</span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onSelectDay(day.dayIndex);
                      onToggleFilterMode();
                    }}
                    title={day.fullDate ? `${day.fullDate} — Bấm để mở chi tiết` : 'Mở chi tiết ngày này'}
                    className="min-w-0 flex-1 justify-end text-[11px] font-medium text-zinc-500 hover:text-[#1F6E58] inline-flex items-center gap-0.5 cursor-pointer overflow-hidden"
                  >
                    <span className="truncate">{day.fullDate}</span>
                    <ArrowUpRight className="w-3 h-3 shrink-0" />
                  </button>
                </div>

                {/* Activity Cards */}
                {dayActs.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#DFDDD6] bg-white/60 px-3 py-5 text-center text-[11px] text-zinc-400">
                    Chưa có hoạt động
                  </div>
                ) : (
                  <div className="space-y-2">{dayActs.map(renderActivityCard)}</div>
                )}

                {/* Quick Add in Column */}
                <div className="pt-0.5 flex items-center justify-between gap-2">
                  {canAddActivity && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDay(day.dayIndex);
                        onAddActivity();
                      }}
                      className="flex-1 py-1.5 px-2 rounded-md text-xs font-medium text-zinc-500 hover:text-[#1F6E58] hover:bg-white/80 inline-flex items-center gap-1 transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm</span>
                    </button>
                  )}

                  {onDeleteDay && days.length > 1 && (day.activities || []).length === 0 && (
                    <button
                      type="button"
                      onClick={() => onDeleteDay(day.dayIndex)}
                      className="py-1.5 px-2 rounded-md text-[11px] font-medium text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    >
                      Xóa ngày
                    </button>
                  )}
                </div>

                {day.dispatcherNote && (
                  <div className="px-2 py-1.5 rounded-md bg-white/80 border border-[#E6E4DF] text-[11px] text-zinc-600 line-clamp-2">
                    {day.dispatcherNote}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Mode B: Single-Day Focused Timeline ('timeline') */
        <div className="rounded-xl border border-[#E6E4DF] bg-white overflow-hidden">
          <div className="px-4 sm:px-5 bg-[#F7F6F3] border-b border-[#E6E4DF] flex items-center gap-1 overflow-x-auto">
            {days.map((day) => {
              const isActive = day.dayIndex === currentDayIndex;
              const label = `Ngày ${day.dayIndex}${day.dayName ? ` · ${day.dayName}` : ''}`;
              return (
                <button
                  key={day.dayIndex}
                  type="button"
                  onClick={() => onSelectDay(day.dayIndex)}
                  className={`px-3 py-2.5 text-xs font-semibold border-b-2 transition shrink-0 cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'border-[#1F6E58] text-[#1F6E58]'
                      : 'border-transparent text-zinc-500 hover:text-[#2F3437]'
                  }`}
                >
                  <span>{label}</span>
                  {day.hasWarning && !isActive && (
                    <span className="ml-1 text-amber-600" title="Có cảnh báo">•</span>
                  )}
                </button>
              );
            })}
          </div>

          {filteredActivities.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500 space-y-3">
              {normalizedQuery ? (
                <>
                  <p>Không tìm thấy hoạt động nào khớp với &quot;{searchQuery}&quot; trong Ngày {currentDay.dayIndex}.</p>
                  {onClearSearch && (
                    <button
                      type="button"
                      onClick={onClearSearch}
                      className="text-[#1F6E58] font-semibold hover:underline cursor-pointer"
                    >
                      Xem tất cả hoạt động
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p>Chưa có hoạt động nào trong Ngày {currentDay.dayIndex}.</p>
                  <div className="flex items-center justify-center gap-2">
                    {canAddActivity && (
                      <button
                        type="button"
                        onClick={onAddActivity}
                        className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-[#1F6E58] hover:bg-[#185745] text-white text-xs font-semibold transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Thêm hoạt động đầu tiên</span>
                      </button>
                    )}
                    {onDeleteDay && days.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteDay(currentDay.dayIndex)}
                        className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition cursor-pointer"
                      >
                        <span>Xóa ngày trống</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#F0EFEA]">
              {filteredActivities.map(renderActivityRow)}
            </div>
          )}

          {/* Footer Note */}
          <div className="px-4 sm:px-5 py-2.5 bg-[#F7F6F3] border-t border-[#E6E4DF] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-zinc-700 flex-1 min-w-0">
              <Pin className="w-3.5 h-3.5 text-[#1F6E58] shrink-0" />
              <span className="font-semibold text-[#2F3437] shrink-0">
                Ghi chú Ngày {currentDay.dayIndex}:
              </span>
              {onUpdateDayNote ? (
                <input
                  type="text"
                  defaultValue={currentDay.dispatcherNote || ''}
                  key={`${currentDay.dayIndex}-${currentDay.dispatcherNote}`}
                  onBlur={(e) => {
                    if (e.target.value !== (currentDay.dispatcherNote || '')) {
                      onUpdateDayNote(currentDay.dayIndex, e.target.value);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="Nhấp để nhập ghi chú cho ngày này..."
                  className="text-zinc-700 bg-transparent hover:bg-white focus:bg-white px-2 py-1 rounded border border-transparent hover:border-[#E6E4DF] focus:border-[#1F6E58] outline-none w-full truncate transition text-xs"
                />
              ) : (
                <span className="text-zinc-600 truncate">
                  {currentDay.dispatcherNote || 'Theo dõi lịch trình và giữ liên lạc với trưởng đoàn.'}
                </span>
              )}
            </div>

            <div className="text-zinc-500 shrink-0 tabular-nums">
              {pendingCount > 0 ? `${pendingCount} mục cần theo dõi · ` : ''}
              Toàn chuyến: {totalTripCompleted}/{totalTripActivities} hoàn tất
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
