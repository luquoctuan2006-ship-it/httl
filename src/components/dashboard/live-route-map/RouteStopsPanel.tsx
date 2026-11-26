import React from 'react';
import {
  ArrowDownRight,
  CheckCircle2,
  Clock,
  CloudSun,
  Compass,
  ExternalLink,
  MapPin,
  Navigation2,
  Route,
  SlidersHorizontal,
} from 'lucide-react';
import type { RouteStopWeather } from '../../../types/travel';
import {
  formatTravelDuration,
  type RouteProgressSummary,
  type RouteStopItem,
  type RouteStopStatus,
} from '../../../utils/route/routeProgress';
import { findStopWeather, getDayClusterColor, type MapColorMode } from './mapHelpers';
import { getStopKey } from './useLiveRouteMap';

interface RouteStopsPanelProps {
  progress: RouteProgressSummary;
  colorMode?: MapColorMode;
  stopForecasts?: RouteStopWeather[];
  selectedStopKey: string | null;
  onFocusStop: (stop: RouteStopItem) => void;
  onChangeStopStatus?: (stop: RouteStopItem, nextStatus: RouteStopStatus) => void;
  onOpenStopActivity?: (stop: RouteStopItem) => void;
  tspPreview?: {
    originalKm: number;
    optimizedKm: number;
    savedKm: number;
    savedPercent: number;
    savedMinutes?: number;
    matrixSource?: 'osrm-table' | 'road-estimate';
    showBeforeAfterCompare: boolean;
    onToggleBeforeAfterCompare: () => void;
    isApplying: boolean;
    onApply: () => void;
  };
  osrmSyncAction?: {
    osrmKm: number;
    currentTripKm: number;
    onSync: () => void;
  };
}

const STATUS_BADGE: Record<RouteStopStatus, { label: string; badgeClass: string; dotClass: string }> = {
  completed: {
    label: 'Đã tham quan',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-[#142423] text-white',
  },
  current: {
    label: 'Đang tham quan',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-600 text-white',
  },
  pending: {
    label: 'Sắp tới',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    dotClass: 'bg-teal-700 text-white',
  },
};

export const RouteStopsPanel: React.FC<RouteStopsPanelProps> = ({
  progress,
  colorMode = 'status',
  stopForecasts,
  selectedStopKey,
  onFocusStop,
  onChangeStopStatus,
  onOpenStopActivity,
  tspPreview,
  osrmSyncAction,
}) => {
  const {
    stops,
    totalStops,
    completedStops,
    totalRouteKm,
    totalTravelMinutes,
    stopProgressPercent,
    routingSource,
    unlocatedStopsCount,
  } = progress;

  if (stops.length === 0) {
    return null;
  }

  let seenFirstLocatedStop = false;

  const routingFootnote =
    routingSource === 'osrm'
      ? 'Quãng đường & thời gian chặng được tính theo tuyến đường bộ từ OSRM; tiến độ cập nhật theo trạng thái điểm dừng trên lịch trình (không sử dụng GPS theo dõi xe).'
      : routingSource === 'mixed'
        ? 'Một số chặng sử dụng tuyến đường bộ OSRM, các chặng còn lại tạm ước tính theo tọa độ; tiến độ cập nhật theo trạng thái điểm dừng (không sử dụng GPS xe).'
        : 'Hiện chưa kết nối được dữ liệu đường bộ OSRM nên khoảng cách & thời gian chặng đang tạm ước tính theo tọa độ; tiến độ cập nhật theo trạng thái điểm dừng (không sử dụng GPS xe).';

  return (
    <div className="border-t border-zinc-200 bg-zinc-50/70 p-4 sm:px-5 space-y-3">
      {/* Section Header & Progress Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-teal-700" />
          <h3 className="text-xs font-bold tracking-wide text-zinc-800">
            Thứ tự địa điểm & Chặng di chuyển
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600 font-semibold tabular-nums">
          <span>
            Hoàn tất: <strong className="text-zinc-950">{completedStops}/{totalStops}</strong> ({stopProgressPercent}%)
          </span>
          <span className="text-zinc-300">·</span>
          <span>
            Tổng quãng đường {routingSource === 'osrm' ? 'đường bộ' : 'ước tính'}:{' '}
            <strong className="text-zinc-950">{totalRouteKm} km</strong>
          </span>
          <span className="text-zinc-300">·</span>
          <span>
            Thời gian dự kiến: <strong className="text-teal-800">~{formatTravelDuration(totalTravelMinutes)}</strong>
          </span>
        </div>
      </div>

      {/* TSP Optimization & OSRM Distance Sync Banners */}
      {tspPreview && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs text-teal-950 min-w-0">
            <Route className="w-4 h-4 text-teal-700 shrink-0" />
            <span>
              Bộ giải <strong>TSPTW / Exact DP ({tspPreview.matrixSource === 'osrm-table' ? 'Ma trận OSRM' : 'Ước tính ×1.3'})</strong> tìm thấy lộ trình ngắn hơn:{' '}
              <span className="line-through text-zinc-500 font-mono tabular-nums">{tspPreview.originalKm} km</span>{' '}
              ➔ <strong className="text-teal-800 font-mono tabular-nums">{tspPreview.optimizedKm} km</strong>{' '}
              <span className="font-bold text-emerald-700 font-mono tabular-nums">
                (tiết kiệm {tspPreview.savedKm} km · {tspPreview.savedPercent}%
                {tspPreview.savedMinutes && tspPreview.savedMinutes > 0 ? ` · ~${tspPreview.savedMinutes} phút` : ''})
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={tspPreview.onToggleBeforeAfterCompare}
              className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                tspPreview.showBeforeAfterCompare
                  ? 'border-teal-700 bg-white text-teal-800'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              {tspPreview.showBeforeAfterCompare ? 'Đang phủ 2 tuyến Trước/Sau' : 'So sánh trên bản đồ'}
            </button>
            <button
              type="button"
              onClick={tspPreview.onApply}
              disabled={tspPreview.isApplying}
              className="h-8 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0 whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{tspPreview.isApplying ? 'Đang sắp xếp...' : 'Sắp xếp lộ trình tối ưu'}</span>
            </button>
          </div>
        </div>
      )}

      {osrmSyncAction && (
        <div className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-800">
          <span>
            Khoảng cách đường bộ thực tế từ <strong>OSRM</strong> là{' '}
            <strong className="text-teal-800">{osrmSyncAction.osrmKm} km</strong> (thông số chuyến hiện lưu{' '}
            {osrmSyncAction.currentTripKm} km).
          </span>
          <button
            type="button"
            onClick={osrmSyncAction.onSync}
            className="h-8 px-2.5 rounded-lg bg-[#142423] hover:bg-[#192B29] text-white font-semibold transition cursor-pointer shrink-0 whitespace-nowrap"
          >
            Cập nhật {osrmSyncAction.osrmKm} km thực tế
          </button>
        </div>
      )}

      {/* Ordered Stops List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[300px] overflow-y-auto pr-1">
        {stops.map((stop) => {
          const key = getStopKey(stop);
          const isSelected = selectedStopKey === key;
          const style = STATUS_BADGE[stop.status];
          const isFirstLocatedStop = stop.hasCoordinates && !seenFirstLocatedStop;
          if (stop.hasCoordinates) {
            seenFirstLocatedStop = true;
          }
          const stopWeather = findStopWeather(stop, stopForecasts);

          return (
            <div
              key={key}
              className={`rounded-xl border bg-white p-3 transition ${
                isSelected
                  ? 'border-teal-700 ring-2 ring-teal-700/20'
                  : 'border-zinc-200 hover:border-teal-500'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onFocusStop(stop)}
                  title={
                    stop.hasCoordinates
                      ? 'Nhấp để xem vị trí điểm dừng trên bản đồ'
                      : 'Điểm dừng chưa có tọa độ để định vị trên bản đồ'
                  }
                  className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer group"
                >
                  <span
                    className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums ${
                      colorMode === 'day_cluster' ? 'text-white' : style.dotClass
                    }`}
                    style={
                      colorMode === 'day_cluster'
                        ? { backgroundColor: getDayClusterColor(stop.dayIndex) }
                        : undefined
                    }
                  >
                    {stop.order}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-zinc-950 group-hover:text-teal-800 transition truncate">
                        {stop.name}
                      </span>
                      {stop.dayIndex && (
                        <span className="text-[11px] font-medium text-zinc-500">
                          · Ngày {stop.dayIndex}
                        </span>
                      )}
                    </div>
                    {stop.activityTitle && stop.activityTitle !== stop.name && (
                      <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                        {stop.activityTitle}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-500 tabular-nums">
                      {stop.timeLabel && (
                        <span className="flex items-center gap-1 font-medium text-zinc-600">
                          <Clock className="w-3 h-3 text-zinc-400" />
                          {stop.timeLabel}
                        </span>
                      )}
                      {!stop.hasCoordinates ? (
                        <span className="font-semibold text-rose-700">
                          Chưa có tọa độ (không tính chặng)
                        </span>
                      ) : isFirstLocatedStop ? (
                        <span className="flex items-center gap-1 font-semibold text-zinc-600">
                          <Navigation2 className="w-3 h-3 text-teal-700" />
                          Xuất phát (0 km)
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 font-semibold text-teal-800">
                          <ArrowDownRight className="w-3 h-3" />
                          {stop.legSource === 'osrm' ? '' : '~'}
                          {stop.distanceFromPrevKm} km · {formatTravelDuration(stop.travelMinutesFromPrev)}
                        </span>
                      )}
                      {stopWeather && (
                        <span
                          className="flex items-center gap-1 font-medium text-zinc-700"
                          title={`Thời tiết hiện tại (hôm nay) tại điểm: ${stopWeather.description}${stopWeather.rainProbTime ? ` (${stopWeather.rainProbTime})` : ''}`}
                        >
                          <CloudSun className="w-3 h-3 text-teal-700" />
                          {stopWeather.temp}°C{stopWeather.rainProb ? ` · ${stopWeather.rainProb}` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  {onChangeStopStatus ? (
                    <select
                      aria-label={`Tiến độ tại ${stop.name}`}
                      value={stop.status}
                      onChange={(e) => onChangeStopStatus(stop, e.target.value as RouteStopStatus)}
                      className={`text-[10px] font-bold px-2 py-1 rounded-lg border outline-none cursor-pointer ${style.badgeClass}`}
                    >
                      <option value="pending">Sắp tới</option>
                      <option value="current">Đang tham quan</option>
                      <option value="completed">Đã tham quan</option>
                    </select>
                  ) : (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${style.badgeClass}`}>
                      {style.label}
                    </span>
                  )}

                  {onOpenStopActivity && (
                    <button
                      type="button"
                      onClick={() => onOpenStopActivity(stop)}
                      className="text-[10px] font-semibold text-zinc-500 hover:text-teal-800 flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                      title="Xem hoạt động tương ứng trong lịch trình"
                    >
                      {stop.status === 'completed' ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                      ) : (
                        <MapPin className="w-3 h-3 text-teal-700" />
                      )}
                      <span>Chi tiết</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-zinc-500 flex flex-wrap items-center justify-between gap-2">
        <span>{routingFootnote}</span>
        {unlocatedStopsCount > 0 && (
          <span className="font-semibold text-rose-700">
            {unlocatedStopsCount} địa điểm chưa xác định được tọa độ.
          </span>
        )}
      </p>
    </div>
  );
};
