import React, { useCallback, useEffect, useMemo, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import type { Waypoint, TripData } from '../../types/travel';
import {
  applyStopStatusUpdate,
  buildRouteProgress,
  type RouteStopItem,
  type RouteStopStatus,
} from '../../utils/route/routeProgress';
import {
  optimizeDayActivitiesByRoute,
  optimizeTripByRouteTSP,
} from '../../utils/route/routeTspOptimizer';
import type { TravelMatrix } from '../../utils/route/travelMatrix';
import { solveDayScheduleOptimal } from '../../utils/route/ttdpSolver';
import { syncTripRouteMetadata } from '../../utils/route/tripRouteSync';
import { isLegacyHashedCoordinate } from '../../utils/route/vietnamGeo';
import { LiveMapHeader } from './live-route-map/LiveMapHeader';
import { LiveMapCanvas } from './live-route-map/LiveMapCanvas';
import { RouteStopsPanel } from './live-route-map/RouteStopsPanel';
import { getStopKey, useLiveRouteMap } from './live-route-map/useLiveRouteMap';
import { useLiveRouteControls } from './live-route-map/useLiveRouteControls';
import {
  fetchRealOsrmRouteSummary,
  fetchTravelMatrixClient,
  useRoadRouting,
} from './live-route-map/useRoadRouting';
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
  const [showBeforeAfterCompare, setShowBeforeAfterCompare] = useState<boolean>(true);
  const [selectedStopKey, setSelectedStopKey] = useState<string | null>(null);
  const [isApplyingTsp, setIsApplyingTsp] = useState(false);
  const [osrmMatrix, setOsrmMatrix] = useState<TravelMatrix | null>(null);

  const baseProgress = useMemo(
    () => buildRouteProgress(trip, dayFilter),
    [trip, dayFilter],
  );

  const matrixPointsSignature = useMemo(
    () =>
      baseProgress.stops
        .filter((s) => s.hasCoordinates && s.lat !== null && s.lng !== null)
        .map((s) => `${s.lat!.toFixed(5)},${s.lng!.toFixed(5)}`)
        .join('|'),
    [baseProgress.stops],
  );

  useEffect(() => {
    if (readOnly || guestJoinCode) {
      setOsrmMatrix(null);
      return;
    }
    const pts = baseProgress.stops
      .filter(
        (s): s is RouteStopItem & { lat: number; lng: number } =>
          s.hasCoordinates && typeof s.lat === 'number' && typeof s.lng === 'number',
      )
      .map((s) => ({ lat: s.lat, lng: s.lng }));
    if (pts.length < 2) {
      setOsrmMatrix(null);
      return;
    }
    let cancelled = false;
    void fetchTravelMatrixClient(pts).then((matrix) => {
      if (!cancelled) setOsrmMatrix(matrix);
    });
    return () => {
      cancelled = true;
    };
  }, [matrixPointsSignature, readOnly, guestJoinCode]);

  const { roadLegsMap, isRoutingLoading } = useRoadRouting(baseProgress.stops, guestJoinCode);

  const progress = useMemo(
    () => buildRouteProgress(trip, dayFilter, roadLegsMap),
    [trip, dayFilter, roadLegsMap],
  );

  const dayClusters = useMemo(
    () => summarizeDaySpatialClusters(progress.stops),
    [progress.stops],
  );

  const tspPreview = useMemo(() => {
    if (readOnly || !onUpdateTrip || !trip.days?.length) return null;
    if (typeof dayFilter === 'number') {
      const targetDay = trip.days.find((d) => d.dayIndex === dayFilter);
      if (!targetDay) return null;
      const origRes = solveDayScheduleOptimal(targetDay, {
        algorithm: 'original',
        matrix: osrmMatrix,
        waypoints: trip.waypoints,
      });
      const res = optimizeDayActivitiesByRoute(targetDay, {
        matrix: osrmMatrix,
        waypoints: trip.waypoints,
      });
      if (!res.changedOrder || res.savedKm < 0.5) return null;
      const savedMinutes = Math.max(0, origRes.travelMinutes - res.travelMinutes);
      return {
        scope: 'day' as const,
        dayIndex: dayFilter,
        originalKm: res.originalKm,
        optimizedKm: res.optimizedKm,
        savedKm: res.savedKm,
        savedPercent: res.savedPercent,
        savedMinutes,
        orderedStopNames: res.orderedStopNames,
        dayResult: res,
      };
    }
    const tripRes = optimizeTripByRouteTSP(trip, { matrix: osrmMatrix });
    if (tripRes.changedDaysCount === 0 || tripRes.savedKm < 0.5) return null;
    const origMinutes = trip.days.reduce(
      (sum, d) =>
        sum +
        solveDayScheduleOptimal(d, {
          algorithm: 'original',
          matrix: osrmMatrix,
          waypoints: trip.waypoints,
        }).travelMinutes,
      0,
    );
    const optMinutes = tripRes.dayResults.reduce(
      (sum, r) =>
        sum +
        (tripRes.updatedTrip.days.find((d) => d.dayIndex === r.dayIndex)
          ? solveDayScheduleOptimal(
              tripRes.updatedTrip.days.find((d) => d.dayIndex === r.dayIndex)!,
              {
                algorithm: 'original',
                matrix: osrmMatrix,
                waypoints: tripRes.updatedTrip.waypoints,
              },
            ).travelMinutes
          : 0),
      0,
    );
    const savedMinutes = Math.max(0, origMinutes - optMinutes);
    return {
      scope: 'trip' as const,
      originalKm: tripRes.originalKm,
      optimizedKm: tripRes.optimizedKm,
      savedKm: tripRes.savedKm,
      savedPercent: tripRes.savedPercent,
      savedMinutes,
      tripResult: tripRes,
    };
  }, [trip, dayFilter, readOnly, onUpdateTrip, osrmMatrix]);

  const comparisonOptimizedStops = useMemo(() => {
    if (!tspPreview || !showBeforeAfterCompare) return undefined;
    const optimizedTrip =
      tspPreview.scope === 'day'
        ? syncTripRouteMetadata({
            ...trip,
            days: trip.days.map((d) =>
              d.dayIndex === tspPreview.dayIndex ? tspPreview.dayResult.updatedDay : d,
            ),
          })
        : tspPreview.tripResult.updatedTrip;
    return buildRouteProgress(optimizedTrip, dayFilter, roadLegsMap).stops;
  }, [tspPreview, showBeforeAfterCompare, trip, dayFilter, roadLegsMap]);

  const handleApplyTspRoute = useCallback(async () => {
    if (!onUpdateTrip || !tspPreview || isApplyingTsp) return;
    setIsApplyingTsp(true);
    try {
      let nextTrip: TripData;
      if (tspPreview.scope === 'day') {
        const updatedDays = trip.days.map((d) =>
          d.dayIndex === tspPreview.dayIndex ? tspPreview.dayResult.updatedDay : d,
        );
        nextTrip = syncTripRouteMetadata({ ...trip, days: updatedDays });
      } else {
        nextTrip = tspPreview.tripResult.updatedTrip;
      }

      const locatedPoints = (nextTrip.waypoints || []).filter(
        (wp) =>
          (Math.abs(wp.lat) > 0.0001 || Math.abs(wp.lng) > 0.0001) &&
          !isLegacyHashedCoordinate(wp.name || '', wp.lat, wp.lng),
      );
      const osrmSummary = await fetchRealOsrmRouteSummary(locatedPoints, guestJoinCode);
      if (osrmSummary) {
        nextTrip = { ...nextTrip, totalKm: osrmSummary.totalKm };
      }

      await Promise.resolve(
        onUpdateTrip(
          nextTrip,
          `Đã tối ưu lộ trình TSP${tspPreview.scope === 'day' ? ` Ngày ${tspPreview.dayIndex}` : ''}: tiết kiệm ${tspPreview.savedKm} km (${tspPreview.savedPercent}%)!`,
        ),
      );
    } finally {
      setIsApplyingTsp(false);
    }
  }, [onUpdateTrip, tspPreview, isApplyingTsp, trip, guestJoinCode]);

  const canSyncOsrmKm = Boolean(
    !readOnly &&
      onUpdateTrip &&
      dayFilter === 'all' &&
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
    dayFilter,
    stops: progress.stops,
    colorMode,
    optimizedOverlayStops: comparisonOptimizedStops,
    showBeforeAfterCompare: Boolean(tspPreview && showBeforeAfterCompare),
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
    <div className="bg-white text-neutral-900 rounded-2xl border border-neutral-200 shadow-xs overflow-hidden flex flex-col relative">
      <LiveMapHeader
        trip={trip}
        stopCount={progress.totalStops}
        totalRouteKm={progress.totalRouteKm}
        totalTravelMinutes={progress.totalTravelMinutes}
        routingSource={progress.routingSource}
        matrixSource={osrmMatrix?.source}
        isRoutingLoading={isRoutingLoading}
        dayFilter={dayFilter}
        setDayFilter={setDayFilter}
        colorMode={colorMode}
        setColorMode={setColorMode}
        isRefreshingWeather={controls.isRefreshingWeather}
        handleFetchLiveWeather={controls.handleFetchLiveWeather}
        handleFitRoute={map.handleFitRoute}
      />
      <LiveMapCanvas
        weather={controls.weather}
        isRefreshingWeather={controls.isRefreshingWeather}
        progress={progress}
        colorMode={colorMode}
        dayClusters={dayClusters}
        compareOverlaySummary={
          tspPreview && showBeforeAfterCompare
            ? {
                active: true,
                originalKm: tspPreview.originalKm,
                optimizedKm: tspPreview.optimizedKm,
                savedKm: tspPreview.savedKm,
                savedMinutes: tspPreview.savedMinutes,
              }
            : undefined
        }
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
        tspPreview={
          tspPreview
            ? {
                originalKm: tspPreview.originalKm,
                optimizedKm: tspPreview.optimizedKm,
                savedKm: tspPreview.savedKm,
                savedPercent: tspPreview.savedPercent,
                savedMinutes: tspPreview.savedMinutes,
                matrixSource: osrmMatrix?.source,
                showBeforeAfterCompare,
                onToggleBeforeAfterCompare: () => setShowBeforeAfterCompare((v) => !v),
                isApplying: isApplyingTsp,
                onApply: handleApplyTspRoute,
              }
            : undefined
        }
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
  );
};

