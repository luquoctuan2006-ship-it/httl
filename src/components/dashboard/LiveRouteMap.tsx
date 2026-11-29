import React, { useCallback, useEffect, useMemo, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import type { Waypoint, TripData } from '../../types/travel';
import {
  applyStopStatusUpdate,
  buildRouteProgress,
  type RouteStopItem,
  type RouteStopStatus,
} from '../../utils/route/routeProgress';
import { LiveMapHeader } from './live-route-map/LiveMapHeader';
import { LiveMapCanvas } from './live-route-map/LiveMapCanvas';
import { RouteStopsPanel } from './live-route-map/RouteStopsPanel';
import { getStopKey, useLiveRouteMap } from './live-route-map/useLiveRouteMap';
import { useLiveRouteControls } from './live-route-map/useLiveRouteControls';
import { useRoadRouting } from './live-route-map/useRoadRouting';
import {
  STATUS_LABEL,
  summarizeDaySpatialClusters,
  type MapColorMode,
} from './live-route-map/mapHelpers';

interface LiveRouteMapProps {
  trip: TripData;
  onSelectWaypoint?: (wp: Waypoint) => void;
  onUpdateTrip?: (updatedTrip: TripData, message?: string) => void;
  searchQuery?: string;
  onClearSearch?: () => void;
  readOnly?: boolean;
  guestJoinCode?: string;
}

export const LiveRouteMap: React.FC<LiveRouteMapProps> = ({
  trip,
  onSelectWaypoint,
  onUpdateTrip,
  searchQuery = '',
  readOnly = false,
  guestJoinCode,
}) => {
  const [dayFilter, setDayFilter] = useState<number | 'all'>('all');
  const [colorMode, setColorMode] = useState<MapColorMode>('status');
  const [selectedStopKey, setSelectedStopKey] = useState<string | null>(null);

  useEffect(() => {
    setDayFilter('all');
    setSelectedStopKey(null);
  }, [trip.id]);

  const hasFilteredDay = useMemo(
    () => dayFilter === 'all' || (trip.days || []).some((d) => d.dayIndex === dayFilter),
    [dayFilter, trip.days],
  );

  useEffect(() => {
    if (!hasFilteredDay) {
      setDayFilter('all');
      setSelectedStopKey(null);
    }
  }, [hasFilteredDay]);

  const effectiveDayFilter: number | 'all' = hasFilteredDay ? dayFilter : 'all';

  const baseProgress = useMemo(
    () => buildRouteProgress(trip, effectiveDayFilter),
    [trip, effectiveDayFilter],
  );

  const { roadLegsMap, isRoutingLoading } = useRoadRouting(baseProgress.stops, guestJoinCode);

  const progress = useMemo(
    () => buildRouteProgress(trip, effectiveDayFilter, roadLegsMap),
    [trip, effectiveDayFilter, roadLegsMap],
  );

  const dayClusters = useMemo(
    () => summarizeDaySpatialClusters(progress.stops),
    [progress.stops],
  );

  const canSyncOsrmKm = Boolean(
    !readOnly &&
      onUpdateTrip &&
      effectiveDayFilter === 'all' &&
      progress.routingSource === 'osrm' &&
      progress.totalRouteKm > 0 &&
      Math.abs(Math.round(progress.totalRouteKm) - Math.round(trip.totalKm || 0)) >= 2,
  );

  const handleSyncOsrmKm = useCallback(() => {
    if (!onUpdateTrip || !canSyncOsrmKm) return;
    const roundedOsrmKm = Math.round(progress.totalRouteKm);
    onUpdateTrip(
      {
        ...trip,
        totalKm: roundedOsrmKm,
      },
      `Đã đồng bộ tổng quãng đường thực tế theo OSRM: ${roundedOsrmKm} km!`,
    );
  }, [onUpdateTrip, canSyncOsrmKm, progress.totalRouteKm, trip]);

  const handleSelectStopOnMap = useCallback((stop: RouteStopItem) => {
    setSelectedStopKey(getStopKey(stop));
  }, []);

  const controls = useLiveRouteControls({
    trip,
    onUpdateTrip: readOnly ? undefined : onUpdateTrip,
    stops: progress.stops,
    currentStop: progress.currentStop,
  });

  const map = useLiveRouteMap({
    tripId: trip.id,
    dayFilter: effectiveDayFilter,
    stops: progress.stops,
    colorMode,
    stopForecasts: controls.weather?.stopForecasts,
    selectedStopKey,
    onSelectStop: handleSelectStopOnMap,
    searchQuery,
  });

  const handleFocusStop = useCallback(
    (stop: RouteStopItem) => {
      setSelectedStopKey(getStopKey(stop));
      if (stop.hasCoordinates && stop.lat !== null && stop.lng !== null) {
        map.focusStop(stop);
      }
    },
    [map],
  );

  const handleChangeStopStatus = useCallback(
    (stop: RouteStopItem, nextStatus: RouteStopStatus) => {
      if (!onUpdateTrip) return;
      const updatedTrip = applyStopStatusUpdate(trip, stop, nextStatus);
      onUpdateTrip(
        updatedTrip,
        `Đã cập nhật "${stop.name}" sang "${STATUS_LABEL[nextStatus] || nextStatus}"!`,
      );
    },
    [trip, onUpdateTrip],
  );

  const handleOpenStopActivity = useCallback(
    (stop: RouteStopItem) => {
      if (!onSelectWaypoint) return;
      const wp: Waypoint = stop.waypointRef || {
        id: stop.id,
        code: stop.code,
        name: stop.name,
        status: stop.status,
        lat: stop.lat ?? 0,
        lng: stop.lng ?? 0,
        xPercent: 50,
        yPercent: 50,
      };
      onSelectWaypoint(wp);
    },
    [onSelectWaypoint],
  );

  return (
    <section className="space-y-4 w-full min-w-0">
      <div className="pb-3 border-b border-[#E6E4DF] flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[#1F6E58] tracking-tight">
            2. Bản đồ tuyến &amp; Điểm dừng
          </h2>
          <p className="text-xs text-[#9C6653] mt-0.5">
            ↓ Theo dõi điểm dừng dọc tuyến, khoảng cách đường bộ và cập nhật thời tiết từng chặng
          </p>
        </div>
        <span className="text-xs text-zinc-500 tabular-nums shrink-0 truncate">
          {trip.originFull} → {trip.destinationFull} · {progress.totalStops} điểm dừng
        </span>
      </div>

      <div className="bg-white text-[#2F3437] rounded-xl border border-[#E6E4DF] overflow-hidden flex flex-col relative">
        <LiveMapHeader
          trip={trip}
          stopCount={progress.totalStops}
          totalRouteKm={progress.totalRouteKm}
          totalTravelMinutes={progress.totalTravelMinutes}
          routingSource={progress.routingSource}
          isRoutingLoading={isRoutingLoading}
          dayFilter={effectiveDayFilter}
          setDayFilter={setDayFilter}
          colorMode={colorMode}
          setColorMode={setColorMode}
          isRefreshingWeather={controls.isRefreshingWeather}
          handleFetchLiveWeather={controls.handleFetchLiveWeather}
        />
        <LiveMapCanvas
          weather={controls.weather}
          isRefreshingWeather={controls.isRefreshingWeather}
          progress={progress}
          colorMode={colorMode}
          dayClusters={dayClusters}
          mapContainerRef={map.mapContainerRef}
          weatherNotice={controls.weatherNotice}
          setWeatherNotice={controls.setWeatherNotice}
          handleZoomIn={map.handleZoomIn}
          handleZoomOut={map.handleZoomOut}
          handleFitRoute={map.handleFitRoute}
        />
        <RouteStopsPanel
          progress={progress}
          colorMode={colorMode}
          stopForecasts={controls.weather?.stopForecasts}
          selectedStopKey={selectedStopKey}
          onFocusStop={handleFocusStop}
          onChangeStopStatus={!readOnly && onUpdateTrip ? handleChangeStopStatus : undefined}
          onOpenStopActivity={!readOnly && onSelectWaypoint ? handleOpenStopActivity : undefined}
          osrmSyncAction={
            canSyncOsrmKm
              ? {
                  osrmKm: Math.round(progress.totalRouteKm),
                  currentTripKm: Math.round(trip.totalKm || 0),
                  onSync: handleSyncOsrmKm,
                }
              : undefined
          }
        />
      </div>
    </section>
  );
};

