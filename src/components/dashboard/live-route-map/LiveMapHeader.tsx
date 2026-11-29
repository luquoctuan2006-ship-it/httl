import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { TripData } from '../../../types/travel';
import { formatTravelDuration, type RouteProgressSummary } from '../../../utils/route/routeProgress';

import type { MapColorMode } from './mapHelpers';

interface LiveMapHeaderProps {
  trip: TripData;
  stopCount: number;
  totalRouteKm: number;
  totalTravelMinutes: number;
  routingSource: RouteProgressSummary['routingSource'];
  matrixSource?: 'osrm-table' | 'road-estimate';
  isRoutingLoading: boolean;
  dayFilter: number | 'all';
  setDayFilter: React.Dispatch<React.SetStateAction<number | 'all'>>;
  colorMode: MapColorMode;
  setColorMode: React.Dispatch<React.SetStateAction<MapColorMode>>;
  isRefreshingWeather: boolean;
  handleFetchLiveWeather: () => Promise<void>;
}

export const LiveMapHeader: React.FC<LiveMapHeaderProps> = (props) => {
  const {
    trip,
    stopCount,
    totalRouteKm,
    totalTravelMinutes,
    routingSource,
    matrixSource,
    isRoutingLoading,
    dayFilter,
    setDayFilter,
    colorMode,
    setColorMode,
    isRefreshingWeather,
    handleFetchLiveWeather,
  } = props;

  const routeSourceLabel = isRoutingLoading
    ? 'Đang tính đường bộ...'
    : routingSource === 'osrm' || matrixSource === 'osrm-table'
      ? 'Đường bộ thực tế'
      : routingSource === 'mixed'
        ? 'Đường bộ kết hợp ước tính'
        : 'Ước tính theo tuyến';

  return (
    <div className="px-4 py-3 sm:px-5 border-b border-[#E6E4DF] bg-white z-10 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-zinc-600 tabular-nums truncate min-w-0">
          <span className="font-semibold text-[#2F3437]">{stopCount} điểm dừng</span>
          <span className="mx-1.5 text-zinc-300">·</span>
          <span className="font-mono font-semibold text-[#2F3437]">{totalRouteKm} km</span>
          <span className="mx-1.5 text-zinc-300">·</span>
          <span>~{formatTravelDuration(totalTravelMinutes)}</span>
          <span className="mx-1.5 text-zinc-300">·</span>
          <span>{routeSourceLabel}</span>
        </p>

        <button
          type="button"
          onClick={handleFetchLiveWeather}
          disabled={isRefreshingWeather}
          className="h-8 flex items-center gap-1.5 px-3 rounded-md border border-[#E6E4DF] bg-white hover:bg-[#F7F6F3] text-[#1F6E58] text-xs font-semibold transition disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          title="Cập nhật thời tiết tại các điểm dọc tuyến"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingWeather ? 'animate-spin' : ''}`} />
          <span>{isRefreshingWeather ? 'Đang cập nhật...' : 'Cập nhật thời tiết'}</span>
        </button>
      </div>

      {/* Day Filter & Color Mode Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {trip.days && trip.days.length > 0 ? (
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setDayFilter('all')}
              className={`h-7 px-2.5 rounded-md text-xs font-semibold transition shrink-0 cursor-pointer whitespace-nowrap ${
                dayFilter === 'all'
                  ? 'bg-[#1F6E58] text-white'
                  : 'bg-[#F7F6F3] text-zinc-600 hover:bg-[#EFECE6] hover:text-[#2F3437]'
              }`}
            >
              Toàn hành trình
            </button>
            {trip.days.map((day) => (
              <button
                key={day.dayIndex}
                type="button"
                onClick={() => setDayFilter(day.dayIndex)}
                className={`h-7 px-2.5 rounded-md text-xs font-semibold transition shrink-0 cursor-pointer whitespace-nowrap ${
                  dayFilter === day.dayIndex
                    ? 'bg-[#1F6E58] text-white'
                    : 'bg-[#F7F6F3] text-zinc-600 hover:bg-[#EFECE6] hover:text-[#2F3437]'
                }`}
              >
                Ngày {day.dayIndex}
              </button>
            ))}
          </div>
        ) : (
          <div />
        )}

        <div className="inline-flex items-center rounded-lg border border-[#E6E4DF] bg-[#F7F6F3] p-0.5 gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setColorMode('status')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
              colorMode === 'status'
                ? 'bg-white text-[#2F3437] shadow-2xs'
                : 'text-zinc-600 hover:text-[#2F3437]'
            }`}
          >
            Màu tiến độ
          </button>
          <button
            type="button"
            onClick={() => setColorMode('day_cluster')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
              colorMode === 'day_cluster'
                ? 'bg-[#1F6E58] text-white shadow-2xs'
                : 'text-zinc-600 hover:text-[#2F3437]'
            }`}
          >
            Màu theo ngày &amp; cụm
          </button>
        </div>
      </div>
    </div>
  );
};
