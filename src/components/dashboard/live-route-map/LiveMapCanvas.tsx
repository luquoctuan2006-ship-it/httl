import React, { useState } from 'react';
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

  const [expandedPanel, setExpandedPanel] = useState<'weather' | 'route' | null>(null);
  const togglePanel = (panel: 'weather' | 'route') => {
    setExpandedPanel((current) => (current === panel ? null : panel));
  };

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
        {expandedPanel === 'weather' ? (
          <div className="absolute top-4 right-4 z-10 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-white/95 p-3.5 shadow-md border border-[#E6E4DF] space-y-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => togglePanel('weather')}
                aria-label="Thu gọn bảng thời tiết"
                aria-expanded={true}
                title="Thu gọn bảng thời tiết"
                className="w-10 h-10 rounded-lg bg-[#EBF5F1] text-[#1F6E58] flex items-center justify-center shrink-0 border border-[#CBE4DA] hover:bg-[#DFF0E9] transition cursor-pointer"
              >
                <CloudSun className="w-5 h-5" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-xl font-semibold text-[#2F3437] leading-tight tabular-nums">
                    {hasWeatherData ? `${displayTemp}°C` : '—'}
                  </span>
                  <span className="text-sm text-zinc-700 break-words">{displayDesc}</span>
                </div>
                <div className="text-[10px] text-zinc-500">Thời tiết hiện tại</div>
              </div>
            </div>

          <div
            className={`grid gap-2 ${
              typeof displayHumidity === 'number' && displayHumidity > 0 ? 'grid-cols-2' : 'grid-cols-1'
            }`}
          >
            <div className="min-w-0 rounded-lg bg-[#F7F6F3] px-2.5 py-2 flex items-center gap-2">
              <Droplets className="w-4 h-4 text-[#1F6E58] shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] text-zinc-500">Mưa</div>
                <div className="text-xs font-medium text-zinc-700 break-words">
                  {displayRain}{displayRainTime ? ` · ${displayRainTime}` : ''}
                </div>
              </div>
            </div>
            {typeof displayHumidity === 'number' && displayHumidity > 0 && (
              <div className="min-w-0 rounded-lg bg-[#F7F6F3] px-2.5 py-2 flex items-center gap-2">
                <Wind className="w-4 h-4 text-zinc-500 shrink-0" />
                <div>
                  <div className="text-[10px] text-zinc-500">Độ ẩm</div>
                  <div className="text-xs font-medium text-zinc-700">{displayHumidity}%</div>
                </div>
              </div>
            )}
          </div>

          {(currentStopWeather || nextStopWeather || stopForecasts.length > 1 || weather.lastFetched) && (
            <div className="border-t border-[#E6E4DF] pt-2 space-y-2">
              {(currentStopWeather || (nextStopWeather && nextStop)) && (
                <div className="rounded-lg bg-[#F7F6F3] p-2.5 space-y-2">
                  {currentStopWeather && (
                    <div className="flex items-start gap-2">
                      <span className="w-16 shrink-0 text-[10px] text-zinc-500 pt-0.5">Hiện tại</span>
                      <span className="text-xs font-medium text-[#2F3437] break-words">
                        #{currentStop?.order} {currentStopWeather.stopName}
                      </span>
                    </div>
                  )}
                  {nextStopWeather && nextStop && nextStopWeather.stopId !== currentStopWeather?.stopId && (
                    <div className={`${currentStopWeather ? 'border-t border-[#E6E4DF] pt-2' : ''}`}>
                      <div className="flex items-start gap-2">
                        <span className="w-16 shrink-0 text-[10px] text-zinc-500 pt-0.5">Tiếp theo</span>
                        <span className="text-xs font-medium text-[#1F6E58] break-words">
                          #{nextStop.order} {nextStop.name}
                        </span>
                      </div>
                      <div className="ml-[4.5rem] mt-0.5 text-[11px] text-zinc-600 break-words">
                        {nextStopWeather.temp}°C · {nextStopWeather.description}
                        {nextStopWeather.rainProb ? ` · Mưa ${nextStopWeather.rainProb}` : ''}
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-400">
                {stopForecasts.length > 1 && <span>Dự báo tại {stopForecasts.length} điểm dọc tuyến</span>}
                {weather.lastFetched && <span>Cập nhật lúc {weather.lastFetched}</span>}
                {stopForecasts.length <= 1 && !weather.lastFetched && <span>Thời tiết thực tế hôm nay</span>}
              </div>
            </div>
          )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => togglePanel('weather')}
            aria-label="Mở bảng thời tiết"
            aria-expanded={false}
            title="Mở bảng thời tiết"
            className="absolute top-4 right-4 z-10 w-11 h-11 rounded-xl bg-white/95 text-[#1F6E58] border border-[#E6E4DF] shadow-md flex items-center justify-center hover:bg-white transition cursor-pointer"
          >
            <CloudSun className="w-5 h-5" />
          </button>
        )}

        {/* Floating Route & Schedule Progress Card (Bottom Left) */}
        {totalStops > 0 && (expandedPanel === 'route' ? (
          <div className="absolute bottom-4 left-4 z-10 w-72 sm:w-96 max-w-[calc(100vw-2rem)] rounded-xl bg-white/95 p-3.5 text-[#2F3437] shadow-md border border-[#E6E4DF] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => togglePanel('route')}
                  aria-label="Thu gọn bảng tiến độ tuyến"
                  aria-expanded={true}
                  title="Thu gọn bảng tiến độ tuyến"
                  className="w-8 h-8 rounded-lg bg-[#EBF5F1] text-[#1F6E58] border border-[#CBE4DA] flex items-center justify-center shrink-0 hover:bg-[#DFF0E9] transition cursor-pointer"
                >
                  <Route className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#2F3437]">Tiến độ tuyến</div>
                  <div className="text-xs text-zinc-500">
                    {completedStops}/{totalStops} điểm đã ghé · {stopProgressPercent}%
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-mono font-medium px-2.5 py-1 rounded-lg bg-[#EBF5F1] text-[#1F6E58] border border-[#CBE4DA] shrink-0 tabular-nums">
                {totalRouteKm} km tổng
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {totalActivitiesCount > 0 ? (
                <>
                  <span className="rounded-md bg-[#F7F6F3] px-2 py-1 text-[10px] text-zinc-600 tabular-nums">
                    {completedActivitiesCount}/{totalActivitiesCount} hoạt động hoàn tất ({activityProgressPercent}%)
                  </span>
                  <span className="rounded-md bg-[#F7F6F3] px-2 py-1 text-[10px] text-zinc-600 tabular-nums">
                    {confirmedActivitiesCount}/{totalActivitiesCount} sẵn sàng
                  </span>
                </>
              ) : (
                <span className="rounded-md bg-[#F7F6F3] px-2 py-1 text-[10px] text-zinc-600">
                  Thời gian dự kiến · ~{formatTravelDuration(totalTravelMinutes)}
                </span>
              )}
            </div>

            <div className="w-full h-1.5 rounded-full bg-[#EFECE6] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1F6E58] transition-all duration-300"
                style={{ width: `${stopProgressPercent}%` }}
              />
            </div>

            <div className="border-t border-[#E6E4DF] pt-2 space-y-2">
              {nextStop && currentStop ? (
                <div className="min-w-0">
                  <div className="text-[10px] text-zinc-500 mb-0.5">Chặng kế tiếp</div>
                  <div className="text-xs leading-relaxed text-zinc-700 break-words">
                    #{currentStop.order} → #{nextStop.order}{' '}
                    <strong className="font-semibold text-[#2F3437]">{nextStop.name}</strong>
                  </div>
                  {nextStop.hasCoordinates && nextLegDistanceKm > 0 ? (
                    <div className="mt-0.5 text-[11px] text-zinc-500">
                      {nextLegDistanceKm} km · ~{formatTravelDuration(nextLegMinutes)}
                    </div>
                  ) : !nextStop.hasCoordinates ? (
                    <div className="mt-0.5 text-[11px] text-zinc-500">Chưa có tọa độ</div>
                  ) : null}
                </div>
              ) : currentStop ? (
                <div className="min-w-0">
                  <div className="text-[10px] text-zinc-500 mb-0.5">Đang tham quan</div>
                  <div className="text-xs leading-relaxed text-zinc-700 break-words">
                    #{currentStop.order}{' '}
                    <strong className="font-semibold text-[#2F3437]">{currentStop.name}</strong>
                  </div>
                </div>
              ) : null}
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FBF4F1] px-2.5 py-1.5 text-xs font-medium text-[#9C6653] tabular-nums">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                Còn {remainingKm} km · ~{formatTravelDuration(remainingMinutes)}
              </div>
            </div>

            {unlocatedStopsCount > 0 && (
              <div className="border-t border-rose-100 pt-2 text-[10px] text-rose-700">
                {unlocatedStopsCount} điểm chưa có tọa độ nên chưa hiển thị trên bản đồ và chưa tính quãng đường.
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => togglePanel('route')}
            aria-label="Mở bảng tiến độ tuyến"
            aria-expanded={false}
            title="Mở bảng tiến độ tuyến"
            className="absolute bottom-4 left-4 z-10 w-11 h-11 rounded-xl bg-white/95 text-[#1F6E58] border border-[#E6E4DF] shadow-md flex items-center justify-center hover:bg-white transition cursor-pointer"
          >
            <Route className="w-5 h-5" />
          </button>
        ))}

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
