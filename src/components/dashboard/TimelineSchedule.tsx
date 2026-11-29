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

  const filteredActivities = (currentDay.activities || []).filter((activity) => {
    if (!normalizedQuery) return true;
    return (
      activity.title.toLowerCase().includes(normalizedQuery) ||
      activity.location.toLowerCase().includes(normalizedQuery) ||
      (activity.details && activity.details.toLowerCase().includes(normalizedQuery)) ||
      activity.status.toLowerCase().includes(normalizedQuery) ||
      activity.type.toLowerCase().includes(normalizedQuery)
    );
  });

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
    ? days.filter(
        (d) =>
          d.dayIndex !== currentDay.dayIndex &&
          d.activities.some(
            (a) =>
              a.title.toLowerCase().includes(normalizedQuery) ||
              a.location.toLowerCase().includes(normalizedQuery) ||
              (a.details && a.details.toLowerCase().includes(normalizedQuery)),
          ),
      )
    : [];

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'meal':
        return <Coffee className="w-4 h-4 text-amber-600" />;
      case 'hotel':
      case 'checkin':
        return <UtensilsCrossed className="w-4 h-4 text-zinc-600" />;
      case 'transport':
        return <Bus className="w-4 h-4 text-teal-700" />;
      case 'sightseeing':
        return <Mountain className="w-4 h-4 text-emerald-700" />;
      default:
        return <Landmark className="w-4 h-4 text-zinc-600" />;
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
        return 'text-zinc-700 bg-zinc-50 border-zinc-200';
      case 'Đã xác nhận':
        return 'text-teal-800 bg-teal-50 border-teal-200';
      default:
        return 'text-zinc-700 bg-zinc-100 border-zinc-200';
    }
  };

  const renderActivityRow = (activity: Activity) => {
    const isOngoing = activity.status === 'Đang diễn ra';
    return (
      <div
        key={activity.id}
        onClick={() => onSelectActivity(activity)}
        className={`px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-pointer transition ${
          isOngoing ? 'bg-amber-50/45 hover:bg-amber-50/75' : 'hover:bg-zinc-50/90'
        }`}
      >
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="font-mono text-xs font-semibold text-zinc-700 tabular-nums shrink-0 pt-0.5 w-24">
            {activity.timeStart}–{activity.timeEnd}
          </div>

          <div className="w-7 h-7 rounded-md bg-zinc-100/90 flex items-center justify-center shrink-0">
            {getActivityIcon(activity.type)}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h4 className="text-[13px] sm:text-sm font-semibold text-zinc-950 leading-snug">
                {activity.title}
              </h4>
              <span className="text-[11px] text-zinc-500">
                {ACTIVITY_TYPE_LABELS[activity.type] || activity.type}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-zinc-500 mt-0.5">
              {activity.location && (
                <span className="inline-flex items-center gap-1 truncate max-w-xs">
                  <MapPin className="w-3 h-3 text-teal-700 shrink-0" />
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
              className={`border rounded-lg px-2.5 py-1 font-semibold outline-none cursor-pointer transition text-xs ${getStatusClass(activity.status)}`}
            >
              <option value="Đã xác nhận" className="bg-white text-zinc-900">Đã xác nhận</option>
              <option value="Đang diễn ra" className="bg-white text-zinc-900">Đang diễn ra</option>
              <option value="Cần xử lý" className="bg-white text-zinc-900">Cần xử lý</option>
              <option value="Hoàn tất" className="bg-white text-zinc-900">Hoàn tất</option>
              <option value="Chờ duyệt" className="bg-white text-zinc-900">Chờ duyệt</option>
            </select>
          ) : (
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${getStatusClass(activity.status)}`}>
              {activity.status}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white text-zinc-900 rounded-xl border border-zinc-200 overflow-hidden flex flex-col w-full max-w-full min-w-0">
      {/* Single Unified Workspace Toolbar */}
      <div className="px-4 sm:px-5 py-3 border-b border-zinc-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="inline-flex items-center bg-zinc-100 p-0.5 rounded-lg border border-zinc-200/80 text-xs shrink-0">
            <button
              type="button"
              onClick={() => filterMode !== 'timeline' && onToggleFilterMode()}
              className={`h-7 px-3 rounded-md font-semibold transition cursor-pointer whitespace-nowrap ${
                filterMode === 'timeline' ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              Theo ngày
            </button>
            <button
              type="button"
              onClick={() => filterMode !== 'all' && onToggleFilterMode()}
              className={`h-7 px-3 rounded-md font-semibold transition cursor-pointer whitespace-nowrap ${
                filterMode === 'all' ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              Tất cả ngày
            </button>
          </div>

          <span className="text-xs text-zinc-500 tabular-nums truncate">
            {filterMode === 'all'
              ? `${days.length} ngày · ${totalTripCompleted}/${totalTripActivities} hoàn tất`
              : `Ngày ${currentDay.dayIndex} (${currentDay.fullDate}) · ${confirmedCount}/${(currentDay.activities || []).length} đã xác nhận`}
          </span>
        </div>

        {/* Unified Action Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canUndo && onUndo && (
            <button
              type="button"
              onClick={onUndo}
              className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-zinc-500" />
              <span>Hoàn tác</span>
            </button>
          )}

          {onOpenAlerts && (
            <button
              type="button"
              onClick={onOpenAlerts}
              className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-semibold transition cursor-pointer whitespace-nowrap tabular-nums ${
                unreadAlertsCount > 0 || alertsCount > 0
                  ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950'
                  : 'border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700'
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
              className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
              title="Sắp xếp giờ/lộ trình và đề xuất tối ưu theo cảnh báo"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-teal-700" />
              <span>Tối ưu lịch trình</span>
            </button>
          )}

          {canAddActivity && (
            <button
              type="button"
              onClick={onAddActivity}
              className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm hoạt động</span>
            </button>
          )}
        </div>
      </div>

      {/* Underline Day Tabs (Single-day mode) */}
      {filterMode === 'timeline' && (
        <div className="px-4 sm:px-5 bg-zinc-50/70 border-b border-zinc-200 flex items-center gap-1 overflow-x-auto">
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
                    ? 'border-teal-700 text-teal-800'
                    : 'border-transparent text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <span>{label}</span>
                {day.hasWarning && !isActive && (
                  <span className="ml-1 text-amber-600" title="Có cảnh báo">•</span>
                )}
              </button>
            );
          })}

          {onAddDay && (
            <button
              type="button"
              onClick={onAddDay}
              className="px-2.5 py-2 text-xs font-semibold text-teal-700 hover:text-teal-800 transition shrink-0 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm ngày</span>
            </button>
          )}
        </div>
      )}

      {/* Search Filter Notice */}
      {normalizedQuery && (
        <div className="px-5 py-2.5 bg-teal-50/70 border-b border-teal-200 flex flex-wrap items-center justify-between gap-2 text-xs text-teal-950">
          <div className="flex items-center gap-2">
            <span>Đang lọc theo <strong>&quot;{searchQuery}&quot;</strong> · {filteredActivities.length} kết quả</span>
            {otherDaysWithMatches.length > 0 && (
              <span className="text-teal-800">
                (Ngày khác:{' '}
                {otherDaysWithMatches.map((d, i) => (
                  <React.Fragment key={d.dayIndex}>
                    {i > 0 ? ', ' : ''}
                    <button
                      type="button"
                      onClick={() => onSelectDay(d.dayIndex)}
                      className="font-semibold underline hover:text-teal-950 cursor-pointer"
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
              className="font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}

      {/* Schedule List */}
      {filterMode === 'all' ? (
        <div className="divide-y divide-zinc-200 max-h-[720px] overflow-y-auto">
          {days.map((day) => {
            const dayActs = (day.activities || []).filter((activity) => {
              if (!normalizedQuery) return true;
              return (
                activity.title.toLowerCase().includes(normalizedQuery) ||
                activity.location.toLowerCase().includes(normalizedQuery) ||
                (activity.details && activity.details.toLowerCase().includes(normalizedQuery)) ||
                activity.status.toLowerCase().includes(normalizedQuery) ||
                activity.type.toLowerCase().includes(normalizedQuery)
              );
            });
            const isSelectedDay = day.dayIndex === currentDayIndex;

            return (
              <div key={day.dayIndex}>
                <div className="px-4 sm:px-5 py-2.5 bg-zinc-50 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-teal-700">Ngày {day.dayIndex}</span>
                    <span className="text-xs font-semibold text-zinc-950">{day.fullDate}</span>
                    {day.dispatcherNote && (
                      <span className="text-xs text-zinc-500 hidden md:inline truncate max-w-md">
                        · {day.dispatcherNote}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="text-zinc-500 tabular-nums">{dayActs.length} hoạt động</span>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDay(day.dayIndex);
                        onToggleFilterMode();
                      }}
                      className={`font-semibold cursor-pointer ${
                        isSelectedDay ? 'text-teal-700' : 'text-zinc-600 hover:text-teal-700'
                      }`}
                    >
                      Mở chi tiết ngày →
                    </button>
                  </div>
                </div>

                {dayActs.length === 0 ? (
                  <p className="px-5 py-4 text-xs text-zinc-400">Chưa có hoạt động nào trong ngày này.</p>
                ) : (
                  <div className="divide-y divide-zinc-100">
                    {dayActs.map(renderActivityRow)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : filteredActivities.length === 0 ? (
        <div className="p-8 text-center text-xs text-zinc-500 space-y-3">
          {normalizedQuery ? (
            <>
              <p>Không tìm thấy hoạt động nào khớp với &quot;{searchQuery}&quot; trong Ngày {currentDay.dayIndex}.</p>
              {onClearSearch && (
                <button
                  type="button"
                  onClick={onClearSearch}
                  className="text-teal-700 font-semibold hover:underline cursor-pointer"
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
                    className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition cursor-pointer"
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
        <div className="divide-y divide-zinc-100">
          {filteredActivities.map(renderActivityRow)}
        </div>
      )}

      {/* Footer Note */}
      <div className="px-4 sm:px-5 py-2.5 bg-zinc-50 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-zinc-700 flex-1 min-w-0">
          <Pin className="w-3.5 h-3.5 text-teal-700 shrink-0" />
          <span className="font-semibold text-zinc-900 shrink-0">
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
              className="text-zinc-700 bg-transparent hover:bg-white focus:bg-white px-2 py-1 rounded border border-transparent hover:border-zinc-300 focus:border-teal-700 outline-none w-full truncate transition text-xs"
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
  );
};
