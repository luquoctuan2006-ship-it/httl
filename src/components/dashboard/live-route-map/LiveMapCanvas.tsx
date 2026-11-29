import React from 'react';
import { Clock, CloudSun, Droplets, Maximize2, Minus, Plus, Route, Wind } from 'lucide-react';
import type { TripData } from '../../../types/travel';
import { formatTravelDuration, type RouteProgressSummary } from '../../../utils/route/routeProgress';
import { findStopWeather, type DayClusterSummary, type MapColorMode } from './mapHelpers';

interface LiveMapCanvasProps {
  weather: TripData['weather'];
  isRefreshingWeather: boolean;
  progress: RouteProgressSummary;
  colorMode: MapColorMode;
  dayClusters: DayClusterSummary[];
  mapContainerRef: React.RefObject<HTMLDivElement | null>;
  weatherNotice: string | null;
  setWeatherNotice: React.Dispatch<React.SetStateAction<string | null>>;
  handleZoomIn: () => void;
  handleZoomOut: () => void;
  handleFitRoute: () => void;
}

export const LiveMapCanvas: React.FC<LiveMapCanvasProps> = (props) => {
  const {
    weather,
    isRefreshingWeather,
    progress,
    colorMode,
    dayClusters,
    mapContainerRef,
    weatherNotice,
    setWeatherNotice,
    handleZoomIn,
    handleZoomOut,
    handleFitRoute,
  } = props;

  const {
    totalStops,
    locatedStopsCount,
    unlocatedStopsCount,
    completedStops,
    currentStop,
    nextStop,
    nextLegDistanceKm,
    nextLegMinutes,
    totalRouteKm,
    totalTravelMinutes,
    remainingKm,
    remainingMinutes,
    stopProgressPercent,
    activityProgressPercent,
    completedActivitiesCount,
    confirmedActivitiesCount,
    totalActivitiesCount,
  } = progress;

  const stopForecasts = weather?.stopForecasts || [];
  const currentStopWeather = currentStop ? findStopWeather(currentStop, stopForecasts) : undefined;
  const nextStopWeather = nextStop ? findStopWeather(nextStop, stopForecasts) : undefined;

  const hasWeatherData = Boolean(
    currentStopWeather || weather.isLive || weather.description || weather.rainProb || weather.temp !== 0,
  );
  const displayTemp = currentStopWeather?.temp ?? weather.temp;
  const displayDesc =
    currentStopWeather?.description ||
    weather.description ||
    (isRefreshingWeather ? 'Đang tải dự báo...' : 'Chưa có dữ liệu');
  const displayRain = currentStopWeather?.rainProb || weather.rainProb || 'Không có dữ liệu';
  const displayRainTime = currentStopWeather?.rainProbTime || weather.rainProbTime;
  const displayHumidity = currentStopWeather?.humidity ?? weather.humidity;

  return (
    <>
      {weatherNotice && (
        <div className="bg-[#1F6E58] text-white text-xs px-4 py-2 flex items-center justify-between z-20">
          <span>{weatherNotice}</span>
          <button type="button" onClick={() => setWeatherNotice(null)} className="font-bold cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Interactive Map Canvas Container */}
      <div className="relative w-full h-[380px] md:h-[440px] bg-[#F7F6F3] overflow-hidden">
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        {locatedStopsCount === 0 && (
          <div className="absolute inset-0 z-[5] flex items-center justify-center bg-white/85 pointer-events-none">
            <p className="px-4 py-2 rounded-lg bg-white border border-[#E6E4DF] text-xs font-semibold text-zinc-600 shadow-xs">
              Chưa có địa điểm tham quan có tọa độ trong phạm vi đang chọn.
            </p>
          </div>
        )}

        {/* Top-Left Compact Legend for Day Spatial Clusters */}
        {colorMode === 'day_cluster' && dayClusters.length > 0 && (
          <div className="absolute top-4 left-4 z-10 bg-white/95 border border-[#E6E4DF] rounded-xl px-3 py-2 text-[11px] shadow-md max-w-[260px] space-y-1">
            <div className="font-bold text-[#2F3437]">Cụm địa lý theo ngày</div>
            <div className="space-y-0.5">
              {dayClusters.map((c) => (
                <div key={c.dayIndex} className="flex items-center justify-between gap-2 text-zinc-700 tabular-nums">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                    <span className="font-semibold">Ngày {c.dayIndex}</span>
                    <span className="text-zinc-400">({c.stopCount})</span>
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">R {c.intraClusterSpreadKm} km</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Floating Live Weather Widget (Top Right) */}
        <div className="absolute top-4 right-4 bg-white/95 rounded-xl p-3 shadow-md border border-[#E6E4DF] z-10 max-w-xs space-y-1.5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#EBF5F1] text-[#1F6E58] flex items-center justify-center shrink-0 border border-[#CBE4DA]">
              <CloudSun className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-base font-bold text-[#2F3437] leading-tight tabular-nums">
                  {hasWeatherData ? `${displayTemp}°C` : '—'}
                </span>
                <span className="text-xs font-semibold text-zinc-700 truncate">
                  · {displayDesc}
                </span>
              </div>
              <div className="text-[11px] text-zinc-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                <span className="flex items-center gap-0.5">
                  <Droplets className="w-3 h-3 text-[#1F6E58]" />
                  Mưa: {displayRain}
                  {displayRainTime ? ` (${displayRainTime})` : ''}
                </span>
                {typeof displayHumidity === 'number' && displayHumidity > 0 && (
                  <span className="flex items-center gap-0.5">
                    <Wind className="w-3 h-3 text-zinc-500" /> {displayHumidity}%
                  </span>
                )}
              </div>
            </div>
          </div>

          {(currentStopWeather || nextStopWeather || stopForecasts.length > 1 || weather.lastFetched) && (
            <div className="pt-1.5 border-t border-[#E6E4DF] text-[10px] text-zinc-600 space-y-0.5">
              {currentStopWeather && (
                <div className="truncate font-semibold text-[#2F3437]">
                  Hiện tại ở #{currentStop?.order} {currentStopWeather.stopName}
                </div>
              )}
              {nextStopWeather && nextStop && nextStopWeather.stopId !== currentStopWeather?.stopId && (
                <div className="truncate text-[#1F6E58] font-semibold">
                  Kế tiếp ở #{nextStop.order} {nextStop.name}: {nextStopWeather.temp}°C · {nextStopWeather.description}
                  {nextStopWeather.rainProb ? ` (Mưa ${nextStopWeather.rainProb})` : ''}
                </div>
              )}
              {(stopForecasts.length > 1 || weather.lastFetched) && (
                <div className="text-zinc-400">
                  {stopForecasts.length > 1
                    ? `Thời tiết hôm nay tại ${stopForecasts.length} điểm dọc tuyến`
                    : 'Thời tiết thực tế hôm nay'}
                  {weather.lastFetched ? ` · Cập nhật lúc ${weather.lastFetched}` : ''}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Floating Route & Schedule Progress Card (Bottom Left) */}
        {totalStops > 0 && (
          <div className="absolute bottom-4 left-4 max-w-sm sm:max-w-md bg-white/95 text-[#2F3437] rounded-xl p-3.5 shadow-md border border-[#E6E4DF] z-10 space-y-2">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#EBF5F1] text-[#1F6E58] border border-[#CBE4DA] flex items-center justify-center shrink-0">
                  <Route className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#2F3437] truncate">
                    Tiến độ tuyến: {completedStops}/{totalStops} điểm ({stopProgressPercent}%)
                  </div>
                  <div className="text-[11px] text-zinc-500 truncate">
                    {totalActivitiesCount > 0
                      ? `${completedActivitiesCount}/${totalActivitiesCount} hoàn tất (${activityProgressPercent}%) · ${confirmedActivitiesCount}/${totalActivitiesCount} sẵn sàng`
                      : `Tổng ${totalRouteKm} km · ~${formatTravelDuration(totalTravelMinutes)}`}
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-[#EBF5F1] text-[#1F6E58] border border-[#CBE4DA] shrink-0 tabular-nums">
                {totalRouteKm} km
              </span>
            </div>

            <div className="w-full h-1.5 rounded-full bg-[#EFECE6] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1F6E58] transition-all duration-300"
                style={{ width: `${stopProgressPercent}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600 pt-0.5">
              {nextStop && currentStop ? (
                <span className="truncate">
                  Chặng kế: <strong className="text-[#2F3437]">#{currentStop.order} → #{nextStop.order} {nextStop.name}</strong>{' '}
                  {nextStop.hasCoordinates && nextLegDistanceKm > 0
                    ? `(${nextLegDistanceKm} km · ~${formatTravelDuration(nextLegMinutes)})`
                    : !nextStop.hasCoordinates
                      ? '(chưa có tọa độ)'
                      : ''}
                </span>
              ) : currentStop ? (
                <span className="truncate">
                  Đang tham quan: <strong className="text-[#2F3437]">#{currentStop.order} {currentStop.name}</strong>
                </span>
              ) : null}
              <span className="flex items-center gap-1 text-[#9C6653] font-semibold shrink-0 tabular-nums">
                <Clock className="w-3 h-3" />
                Còn {remainingKm} km (~{formatTravelDuration(remainingMinutes)})
              </span>
            </div>

            {unlocatedStopsCount > 0 && (
              <div className="text-[10px] text-rose-700 font-medium">
                {unlocatedStopsCount} điểm chưa có tọa độ nên chưa hiển thị trên bản đồ và chưa tính quãng đường.
              </div>
            )}
          </div>
        )}

        {/* Map Controls (Bottom Right) */}
        <div className="absolute bottom-4 right-4 flex flex-col bg-white rounded-lg shadow-md border border-[#E6E4DF] overflow-hidden z-10">
          <button
            type="button"
            onClick={handleZoomIn}
            title="Phóng to"
            className="p-2 text-[#2F3437] hover:bg-[#F7F6F3] border-b border-[#E6E4DF] transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            title="Thu nhỏ"
            className="p-2 text-[#2F3437] hover:bg-[#F7F6F3] border-b border-[#E6E4DF] transition cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleFitRoute}
            title="Xem toàn bộ tuyến đường"
            className="p-2 text-[#1F6E58] hover:bg-[#EBF5F1] transition cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </>
  );
};
