import { useCallback, useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import type { RouteStopWeather } from '../../../types/travel';
import { formatTravelDuration, type RouteStopItem } from '../../../utils/route/routeProgress';
import {
  escapeHtml,
  findStopWeather,
  getDayClusterColor,
  STATUS_LABEL,
  type MapColorMode,
} from './mapHelpers';

interface UseLiveRouteMapOptions {
  tripId: string;
  dayFilter: number | 'all';
  stops: RouteStopItem[];
  colorMode?: MapColorMode;
  optimizedOverlayStops?: RouteStopItem[];
  showBeforeAfterCompare?: boolean;
  stopForecasts?: RouteStopWeather[];
  selectedStopKey: string | null;
  onSelectStop?: (stop: RouteStopItem) => void;
  searchQuery: string;
}

type LocatedRouteStop = RouteStopItem & { lat: number; lng: number };

interface MarkerRecord {
  marker: L.Marker;
  iconSignature: string;
  popupSignature: string;
  stopRef: LocatedRouteStop;
}

export function getStopKey(stop: Pick<RouteStopItem, 'id' | 'order'>): string {
  return `${stop.id}:${stop.order}`;
}

function buildStopMarkerIcon(
  stop: LocatedRouteStop,
  isSelected: boolean,
  colorMode: MapColorMode = 'status',
  showStopLabel = false,
): { icon: L.DivIcon; signature: string } {
  const isCurrent = stop.status === 'current';
  const isCompleted = stop.status === 'completed';
  const signature = `${stop.order}|${stop.name}|${stop.status}|${colorMode}|${stop.dayIndex ?? 1}|${isSelected ? 1 : 0}|${showStopLabel ? 1 : 0}`;

  const accentColor =
    colorMode === 'day_cluster'
      ? getDayClusterColor(stop.dayIndex)
      : isCurrent
        ? '#D97706'
        : isCompleted
          ? '#142423'
          : '#0F766E';
  const innerBg = isSelected ? '#F0FDFA' : isCurrent ? '#FFFBEB' : '#FFFFFF';
  const ringShadow = isSelected
    ? '0 0 0 4px rgba(15, 118, 110, 0.32), 0 6px 14px rgba(20, 36, 35, 0.34)'
    : '0 3px 8px rgba(15, 23, 42, 0.28)';

  const pulseRing = isCurrent
    ? `<div style="
        position: absolute;
        width: 40px;
        height: 40px;
        border-radius: 9999px;
        background: rgba(217, 119, 6, 0.25);
        animation: ping 1.6s cubic-bezier(0, 0, 0.2, 1) infinite;
        top: 50%;
        left: 50%;
        margin-top: -20px;
        margin-left: -20px;
        pointer-events: none;
      "></div>`
    : '';

  const circleSize = isSelected ? 32 : 28;
  const shortName = stop.name.length > 18 ? `${stop.name.slice(0, 17).trim()}…` : stop.name;
  const labelHtml =
    showStopLabel || isSelected
      ? `<div style="
          margin-top: 3px;
          background: rgba(255, 255, 255, 0.96);
          color: #09090B;
          border: 1.5px solid ${accentColor};
          border-radius: 6px;
          padding: 1px 6px;
          font-size: 10px;
          font-weight: 700;
          line-height: 1.2;
          white-space: nowrap;
          box-shadow: 0 2px 6px rgba(15, 23, 42, 0.18);
          pointer-events: none;
        ">${escapeHtml(shortName)}</div>`
      : '';

  const icon = L.divIcon({
    className: 'custom-leaflet-marker',
    html: `
      <div style="display: inline-flex; flex-direction: column; align-items: center; transform: translate(-50%, -${Math.round(circleSize / 2)}px);">
        <div style="position: relative; width: ${circleSize}px; height: ${circleSize}px;">
          ${pulseRing}
          <div style="
            position: relative;
            background: ${innerBg};
            color: #09090B;
            font-size: 11px;
            font-weight: 900;
            width: ${circleSize}px;
            height: ${circleSize}px;
            border-radius: 9999px;
            display: flex;
            align-items: center;
            justify-content: center;
            border: 3px solid ${accentColor};
            box-shadow: ${ringShadow};
            cursor: pointer;
          ">
            ${stop.order}
          </div>
        </div>
        ${labelHtml}
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });

  return { icon, signature };
}

function buildStopPopupContent(
  stop: LocatedRouteStop,
  stopWeather?: RouteStopWeather,
): { html: string; signature: string } {
  const isCurrent = stop.status === 'current';
  const isCompleted = stop.status === 'completed';
  const sourceLabel = stop.legSource === 'osrm' ? 'đường bộ OSRM' : 'ước tính';

  const legLine =
    stop.distanceFromPrevKm > 0
      ? `<div style="color:#3F3F46;margin-top:3px;">Di chuyển (${sourceLabel}): <strong>${stop.distanceFromPrevKm} km</strong> (~${escapeHtml(formatTravelDuration(stop.travelMinutesFromPrev))})</div>`
      : `<div style="color:#0F766E;margin-top:3px;font-weight:600;">Điểm khởi đầu tuyến</div>`;

  const dayTimeLine = [
    stop.dayIndex ? `Ngày ${stop.dayIndex}` : '',
    stop.timeLabel || '',
  ]
    .filter(Boolean)
    .join(' • ');

  const weatherLine = stopWeather
    ? `<div style="color:#0F766E;margin-top:3px;font-weight:600;">Thời tiết hôm nay: ${stopWeather.temp}°C • ${escapeHtml(stopWeather.description)}${stopWeather.rainProb ? ` • Mưa ${escapeHtml(stopWeather.rainProb)}` : ''}</div>`
    : '';

  const html = `
    <div style="font-family: sans-serif; font-size: 12px; padding: 2px; min-width: 200px;">
      <strong style="color: #09090B; font-size: 13px;">#${stop.order}. ${escapeHtml(stop.name)}</strong><br/>
      <span style="color: ${isCompleted ? '#142423' : isCurrent ? '#D97706' : '#0F766E'}; font-weight: 700;">
        ${escapeHtml(STATUS_LABEL[stop.status] || '')}
      </span>
      ${dayTimeLine ? `<br/><span style="color: #525252;">${escapeHtml(dayTimeLine)}</span>` : ''}
      ${stop.activityTitle ? `<br/><span style="color: #262626;">Hoạt động: ${escapeHtml(stop.activityTitle)}</span>` : ''}
      ${legLine}
      ${weatherLine}
    </div>
  `;

  const signature = [
    stop.order,
    stop.name,
    stop.status,
    stop.dayIndex ?? '',
    stop.timeLabel ?? '',
    stop.activityTitle ?? '',
    stop.distanceFromPrevKm,
    stop.travelMinutesFromPrev,
    stop.legSource ?? '',
    stopWeather?.temp ?? '',
    stopWeather?.description ?? '',
    stopWeather?.rainProb ?? '',
  ].join('|');

  return { html, signature };
}

export function useLiveRouteMap({
  tripId,
  dayFilter,
  stops,
  colorMode = 'status',
  optimizedOverlayStops,
  showBeforeAfterCompare = false,
  stopForecasts,
  selectedStopKey,
  onSelectStop,
  searchQuery,
}: UseLiveRouteMapOptions) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const segmentLabelLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, MarkerRecord>>(new Map());
  const onSelectStopRef = useRef(onSelectStop);
  onSelectStopRef.current = onSelectStop;
  const lastFittedSignatureRef = useRef<string | null>(null);

  const locatedStops = useMemo(
    () =>
      stops.filter(
        (s): s is LocatedRouteStop =>
          s.hasCoordinates && typeof s.lat === 'number' && typeof s.lng === 'number',
      ),
    [stops],
  );

  const locatedOptimizedStops = useMemo(
    () =>
      (optimizedOverlayStops || []).filter(
        (s): s is LocatedRouteStop =>
          s.hasCoordinates && typeof s.lat === 'number' && typeof s.lng === 'number',
      ),
    [optimizedOverlayStops],
  );

  const compareActive = Boolean(showBeforeAfterCompare && locatedOptimizedStops.length >= 2);

  // 1. Initialize Leaflet map & persistent LayerGroups once; always remove map on unmount
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const map = L.map(container, {
      center: [16.18, 108.12],
      zoom: 10,
      zoomControl: false,
    });
    mapInstanceRef.current = map;
    const cartoApiKey = import.meta.env.VITE_CARTO_API_KEY?.trim();
    const cartoTileUrl =
      'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png' +
      (cartoApiKey ? `?key=${encodeURIComponent(cartoApiKey)}` : '');
    L.tileLayer(
      cartoTileUrl,
      {
        attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
        subdomains: 'abcd',
        maxZoom: 19,
        referrerPolicy: 'strict-origin-when-cross-origin',
      },
    ).addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    segmentLabelLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);

    return () => {
      markersRef.current.clear();
      routeLayerRef.current = null;
      segmentLabelLayerRef.current = null;
      markerLayerRef.current = null;
      mapInstanceRef.current = null;
      lastFittedSignatureRef.current = null;
      map.remove();
    };
  }, []);

  // 2. Draw route segments & distance pills (supports Before/After compare overlay & Day Cluster colors)
  const routeDrawSignature = useMemo(
    () =>
      `${colorMode}|${compareActive ? 1 : 0}|` +
      locatedStops
        .map(
          (s) =>
            `${s.id}:${s.order}:${s.status}:${s.dayIndex ?? 1}:${s.lat.toFixed(5)},${s.lng.toFixed(5)}:${s.distanceFromPrevKm}:${s.travelMinutesFromPrev}:${s.legSource || 'est'}:${s.legCoordinates?.length || 0}`,
        )
        .join('|') +
      (compareActive
        ? '::OPT::' +
          locatedOptimizedStops
            .map((s) => `${s.id}:${s.lat.toFixed(5)},${s.lng.toFixed(5)}:${s.legCoordinates?.length || 0}`)
            .join('|')
        : ''),
    [locatedStops, locatedOptimizedStops, colorMode, compareActive],
  );

  useEffect(() => {
    const routeLayer = routeLayerRef.current;
    const labelLayer = segmentLabelLayerRef.current;
    if (!routeLayer || !labelLayer) return;

    routeLayer.clearLayers();
    labelLayer.clearLayers();

    if (compareActive) {
      // Tuyến gốc (Trước tối ưu): nét đứt đỏ mờ để dễ đối chiếu
      for (let i = 1; i < locatedStops.length; i += 1) {
        const prev = locatedStops[i - 1];
        const curr = locatedStops[i];
        const hasOsrmPath =
          curr.legSource === 'osrm' &&
          Array.isArray(curr.legCoordinates) &&
          curr.legCoordinates.length >= 2;
        const origCoords: [number, number][] = hasOsrmPath
          ? curr.legCoordinates!
          : [
              [prev.lat, prev.lng],
              [curr.lat, curr.lng],
            ];
        L.polyline(origCoords, {
          color: '#E11D48',
          weight: 3.5,
          opacity: 0.65,
          dashArray: '6, 6',
        }).addTo(routeLayer);
      }

      // Tuyến sau tối ưu (OSRM / TTDP): nét liền Coastal Teal phía trên
      for (let i = 1; i < locatedOptimizedStops.length; i += 1) {
        const prev = locatedOptimizedStops[i - 1];
        const curr = locatedOptimizedStops[i];
        const hasOsrmPath =
          curr.legSource === 'osrm' &&
          Array.isArray(curr.legCoordinates) &&
          curr.legCoordinates.length >= 2;
        const optCoords: [number, number][] = hasOsrmPath
          ? curr.legCoordinates!
          : [
              [prev.lat, prev.lng],
              [curr.lat, curr.lng],
            ];
        L.polyline(optCoords, {
          color: '#0F766E',
          weight: 4.5,
          opacity: 0.92,
        }).addTo(routeLayer);
      }
      return;
    }

    for (let i = 1; i < locatedStops.length; i += 1) {
      const prev = locatedStops[i - 1];
      const curr = locatedStops[i];
      const legDone =
        prev.status === 'completed' &&
        (curr.status === 'completed' || curr.status === 'current');

      const hasOsrmPath =
        curr.legSource === 'osrm' &&
        Array.isArray(curr.legCoordinates) &&
        curr.legCoordinates.length >= 2;

      const lineCoords: [number, number][] = hasOsrmPath
        ? curr.legCoordinates!
        : [
            [prev.lat, prev.lng],
            [curr.lat, curr.lng],
          ];

      const clusterColor = getDayClusterColor(curr.dayIndex);
      const segmentLine = L.polyline(
        lineCoords,
        colorMode === 'day_cluster'
          ? {
              color: clusterColor,
              weight: 4.2,
              opacity: 0.9,
              dashArray: hasOsrmPath ? undefined : '6, 6',
            }
          : legDone
            ? { color: '#142423', weight: 4.5, opacity: 0.92 }
            : hasOsrmPath
              ? { color: '#0F766E', weight: 4, opacity: 0.88, dashArray: '8, 6' }
              : { color: '#D97706', weight: 3.5, opacity: 0.78, dashArray: '4, 8' },
      );
      segmentLine.addTo(routeLayer);

      if (curr.distanceFromPrevKm >= 1 && locatedStops.length <= 15) {
        const midPoint = hasOsrmPath
          ? lineCoords[Math.floor(lineCoords.length / 2)]
          : [(prev.lat + curr.lat) / 2, (prev.lng + curr.lng) / 2];

        const prefix = curr.legSource === 'osrm' ? '' : '~';
        const segText = `${prefix}${curr.distanceFromPrevKm} km • ${formatTravelDuration(curr.travelMinutesFromPrev)}`;
        const borderColor =
          colorMode === 'day_cluster'
            ? clusterColor
            : curr.legSource === 'osrm'
              ? '#0F766E'
              : '#D97706';
        const segIcon = L.divIcon({
          className: 'route-segment-pill',
          html: `
            <div style="
              background: #FFFFFF;
              color: #111827;
              border: 1px solid ${borderColor};
              border-radius: 9999px;
              padding: 2px 7px;
              font-size: 10px;
              font-weight: 800;
              white-space: nowrap;
              box-shadow: 0 2px 8px rgba(15,23,42,0.28);
              transform: translate(-50%, -50%);
              pointer-events: none;
            ">
              ${escapeHtml(segText)}
            </div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        L.marker([midPoint[0], midPoint[1]], {
          icon: segIcon,
          interactive: false,
          keyboard: false,
        }).addTo(labelLayer);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeDrawSignature]);

  // 4. Incrementally reconcile markers (selecting a stop only updates the affected marker icons!)
  useEffect(() => {
    const markerLayer = markerLayerRef.current;
    if (!markerLayer) return;

    const coordCount = new Map<string, number>();
    const activeKeys = new Set<string>();

    for (const stop of locatedStops) {
      const coordKey = `${stop.lat.toFixed(4)},${stop.lng.toFixed(4)}`;
      const dupIndex = coordCount.get(coordKey) ?? 0;
      coordCount.set(coordKey, dupIndex + 1);
      const angle = dupIndex * ((2 * Math.PI) / 5);
      const offsetRadius = dupIndex === 0 ? 0 : 0.0018;
      const pinLat = stop.lat + Math.sin(angle) * offsetRadius;
      const pinLng = stop.lng + Math.cos(angle) * offsetRadius;

      const key = getStopKey(stop);
      activeKeys.add(key);

      const isSelected = selectedStopKey === key;
      const stopWeather = findStopWeather(stop, stopForecasts);
      const showStopLabel = locatedStops.length <= 12;
      const { icon, signature: iconSignature } = buildStopMarkerIcon(stop, isSelected, colorMode, showStopLabel);
      const { html: popupHtml, signature: popupSignature } = buildStopPopupContent(stop, stopWeather);

      const existing = markersRef.current.get(key);
      if (existing) {
        existing.stopRef = stop;
        const currentLatLng = existing.marker.getLatLng();
        if (
          Math.abs(currentLatLng.lat - pinLat) > 1e-6 ||
          Math.abs(currentLatLng.lng - pinLng) > 1e-6
        ) {
          existing.marker.setLatLng([pinLat, pinLng]);
        }
        if (existing.iconSignature !== iconSignature) {
          existing.marker.setIcon(icon);
          existing.iconSignature = iconSignature;
        }
        if (existing.popupSignature !== popupSignature) {
          existing.marker.setPopupContent(popupHtml);
          existing.popupSignature = popupSignature;
        }
      } else {
        const marker = L.marker([pinLat, pinLng], { icon });
        marker.bindPopup(popupHtml);
        const record: MarkerRecord = {
          marker,
          iconSignature,
          popupSignature,
          stopRef: stop,
        };
        marker.on('click', () => {
          onSelectStopRef.current?.(record.stopRef);
        });
        marker.addTo(markerLayer);
        markersRef.current.set(key, record);
      }
    }

    for (const [key, record] of markersRef.current.entries()) {
      if (!activeKeys.has(key)) {
        markerLayer.removeLayer(record.marker);
        markersRef.current.delete(key);
      }
    }
  }, [locatedStops, selectedStopKey, stopForecasts, colorMode]);

  const handleFitRoute = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map || locatedStops.length === 0) return;
    map.invalidateSize();
    if (locatedStops.length === 1) {
      map.flyTo([locatedStops[0].lat, locatedStops[0].lng], 12, { duration: 0.7 });
      return;
    }
    map.fitBounds(
      L.latLngBounds(locatedStops.map((s) => [s.lat, s.lng] as [number, number])),
      { padding: [44, 44], maxZoom: 13 },
    );
  }, [locatedStops]);

  // 5. Fit map bounds ONLY when trip/day/stop coordinates change (never reset zoom on status/weather/selection updates)
  const routeGeometrySignature = useMemo(
    () =>
      `${tripId}::${dayFilter}::${locatedStops
        .map((s) => `${s.id}@${s.lat.toFixed(5)},${s.lng.toFixed(5)}`)
        .join('|')}`,
    [tripId, dayFilter, locatedStops],
  );

  useEffect(() => {
    if (locatedStops.length === 0) return;
    if (lastFittedSignatureRef.current === routeGeometrySignature) return;
    lastFittedSignatureRef.current = routeGeometrySignature;
    handleFitRoute();
  }, [routeGeometrySignature, locatedStops.length, handleFitRoute]);

  useEffect(() => {
    if (!searchQuery.trim() || !mapInstanceRef.current) return;
    const q = searchQuery.toLowerCase();
    const matched = locatedStops.find(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.activityTitle && s.activityTitle.toLowerCase().includes(q)),
    );
    if (matched) {
      mapInstanceRef.current.flyTo([matched.lat, matched.lng], 13, { duration: 1.0 });
      markersRef.current.get(getStopKey(matched))?.marker.openPopup();
    }
  }, [searchQuery, locatedStops]);

  const focusStop = useCallback((stop: RouteStopItem) => {
    const map = mapInstanceRef.current;
    if (!map || !stop.hasCoordinates || stop.lat === null || stop.lng === null) return;
    map.flyTo([stop.lat, stop.lng], 13, { duration: 0.8 });
    markersRef.current.get(getStopKey(stop))?.marker.openPopup();
  }, []);

  const handleZoomIn = () => mapInstanceRef.current?.zoomIn();
  const handleZoomOut = () => mapInstanceRef.current?.zoomOut();

  return {
    mapContainerRef,
    mapInstanceRef,
    handleZoomIn,
    handleZoomOut,
    handleFitRoute,
    focusStop,
  };
}
