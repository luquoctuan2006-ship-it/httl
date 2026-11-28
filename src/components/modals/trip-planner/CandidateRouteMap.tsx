import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Maximize2, Minus, Plus, Route, Target } from 'lucide-react';
import { escapeHtml } from '../../dashboard/live-route-map/mapHelpers';
import { haversineDistanceKm } from '../../../utils/route/routeProgress';
import { normalizeVietnameseText } from '../../../utils/route/vietnamGeo';
import type {
  CandidateCategoryGroup,
  CandidatePlaceItem,
  CandidateSpatialInfo,
  RouteCorridorStop,
} from './aiPlannerHelpers';

export interface CandidateMapEntry {
  candidate: CandidatePlaceItem;
  isSelected: boolean;
  assignedDay: number;
  spatial: CandidateSpatialInfo;
}

export interface RouteActivityPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  dayIndex: number;
  type: string;
}

interface CandidateRouteMapProps {
  originName: string;
  originCoords?: { lat: number; lng: number } | null;
  destinationName: string;
  destinationCoords?: { lat: number; lng: number } | null;
  corridorStops?: RouteCorridorStop[];
  selectedStopNames?: string[];
  onToggleCorridorStop?: (stopName: string) => void;
  routeActivityPoints?: RouteActivityPoint[];
  candidates?: CandidateMapEntry[];
  focusedCandidateId?: string | null;
  hoveredCandidateId?: string | null;
  onFocusCandidate?: (candidateId: string) => void;
  heightClassName?: string;
}

type MapZoomScope = 'destination' | 'full_route';

const CATEGORY_COLORS: Record<
  CandidateCategoryGroup,
  { fill: string; border: string; softBg: string; short: string; label: string }
> = {
  hotel: { fill: '#0F766E', border: '#0F766E', softBg: '#CCFBF1', short: 'KS', label: 'Khách sạn' },
  meal: { fill: '#B45309', border: '#D97706', softBg: '#FEF3C7', short: 'Ăn', label: 'Quán ăn' },
  sightseeing: { fill: '#047857', border: '#059669', softBg: '#D1FAE5', short: 'Chơi', label: 'Tham quan' },
  transport: { fill: '#142423', border: '#142423', softBg: '#E4E4E7', short: 'Xe', label: 'Di chuyển' },
};

function shortenMapPlaceLabel(name: string, maxLen = 16): string {
  const clean = String(name || '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trim()}…`;
}

function isFiniteCoord(pt?: { lat: number; lng: number } | null): pt is { lat: number; lng: number } {
  return Boolean(
    pt &&
      Number.isFinite(pt.lat) &&
      Number.isFinite(pt.lng) &&
      (Math.abs(pt.lat) > 0.0001 || Math.abs(pt.lng) > 0.0001),
  );
}

export const CandidateRouteMap: React.FC<CandidateRouteMapProps> = ({
  originName,
  originCoords,
  destinationName,
  destinationCoords,
  corridorStops = [],
  selectedStopNames = [],
  onToggleCorridorStop,
  routeActivityPoints = [],
  candidates = [],
  focusedCandidateId,
  hoveredCandidateId,
  onFocusCandidate,
  heightClassName = 'h-[260px] sm:h-[290px]',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const candidateMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const onFocusRef = useRef(onFocusCandidate);
  onFocusRef.current = onFocusCandidate;
  const onToggleCorridorRef = useRef(onToggleCorridorStop);
  onToggleCorridorRef.current = onToggleCorridorStop;

  const hasCandidates = candidates.length > 0;
  const [zoomScope, setZoomScope] = useState<MapZoomScope>(hasCandidates ? 'destination' : 'full_route');
  const prevHasCandidatesRef = useRef(hasCandidates);
  const lastFitSigRef = useRef<string | null>(null);

  useEffect(() => {
    if (prevHasCandidatesRef.current !== hasCandidates) {
      prevHasCandidatesRef.current = hasCandidates;
      setZoomScope(hasCandidates ? 'destination' : 'full_route');
      lastFitSigRef.current = null;
    }
  }, [hasCandidates]);

  // Khởi tạo Leaflet Map + ResizeObserver để không bị lệch tile trong modal
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [15.8, 108.1],
      zoom: 6,
      zoomControl: false,
      attributionControl: false,
    });
    mapRef.current = map;

    const cartoApiKey = import.meta.env.VITE_CARTO_API_KEY?.trim();
    const tileUrl =
      'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png' +
      (cartoApiKey ? `?key=${encodeURIComponent(cartoApiKey)}` : '');

    L.tileLayer(tileUrl, {
      subdomains: 'abcd',
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin',
    }).addTo(map);

    baseLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
          })
        : null;
    resizeObserver?.observe(el);

    const timer = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 120);

    return () => {
      window.clearTimeout(timer);
      resizeObserver?.disconnect();
      candidateMarkersRef.current.clear();
      baseLayerRef.current = null;
      markerLayerRef.current = null;
      mapRef.current = null;
      lastFitSigRef.current = null;
      map.remove();
    };
  }, []);

  const validOrigin = isFiniteCoord(originCoords) ? originCoords : null;
  const validDest = isFiniteCoord(destinationCoords) ? destinationCoords : null;

  // Xây dựng đường tuyến hiển thị
  const routePolylineCoords = useMemo((): [number, number][] => {
    const pts: [number, number][] = [];
    if (validOrigin) pts.push([validOrigin.lat, validOrigin.lng]);

    if (routeActivityPoints.length > 0) {
      for (const act of routeActivityPoints) {
        if (Number.isFinite(act.lat) && Number.isFinite(act.lng)) {
          pts.push([act.lat, act.lng]);
        }
      }
    } else if (corridorStops.length > 0 && selectedStopNames.length > 0) {
      const selectedNorms = new Set(selectedStopNames.map((n) => normalizeVietnameseText(n)));
      for (const stop of corridorStops) {
        if (selectedNorms.has(normalizeVietnameseText(stop.name))) {
          pts.push([stop.lat, stop.lng]);
        }
      }
    }

    if (validDest) pts.push([validDest.lat, validDest.lng]);
    return pts;
  }, [validOrigin, validDest, routeActivityPoints, corridorStops, selectedStopNames]);

  const locatedCandidates = useMemo(
    () =>
      candidates.filter((entry) => isFiniteCoord(entry.candidate.coordinates)).map((entry) => ({
        ...entry,
        coords: entry.candidate.coordinates!,
      })),
    [candidates],
  );

  // Vẽ tuyến đường, vòng trung tâm & điểm xuất phát/đích
  useEffect(() => {
    const baseLayer = baseLayerRef.current;
    if (!baseLayer) return;
    baseLayer.clearLayers();

    // Vòng bán kính trung tâm (~4 km quanh điểm đến) khi có điểm đến
    if (validDest) {
      L.circle([validDest.lat, validDest.lng], {
        radius: 4000,
        color: '#0D9488',
        weight: 1.5,
        dashArray: '4, 4',
        fillColor: '#14B8A6',
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(baseLayer);
    }

    // Tuyến đường nối các điểm
    if (routePolylineCoords.length >= 2) {
      L.polyline(routePolylineCoords, {
        color: '#0F766E',
        weight: hasCandidates ? 3 : 3.5,
        opacity: 0.88,
        dashArray: hasCandidates ? undefined : '7, 6',
      }).addTo(baseLayer);
    }

    // Điểm xuất phát (XP) — chữ tối rõ nét trên nền trắng viền đậm
    if (validOrigin) {
      const originIcon = L.divIcon({
        className: 'cand-map-pin',
        html: `<div style="display:inline-flex;align-items:center;gap:4px;background:#FFFFFF;color:#142423;font-size:10px;font-weight:800;padding:3px 7px;border-radius:7px;border:2px solid #142423;box-shadow:0 2px 8px rgba(20,36,35,0.28);white-space:nowrap;transform:translate(-50%,-50%);"><span style="width:7px;height:7px;border-radius:9999px;background:#142423;display:inline-block;"></span><span>Xuất phát</span></div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker([validOrigin.lat, validOrigin.lng], { icon: originIcon })
        .bindPopup(`<div style="font-size:12px;color:#09090B;"><strong>Điểm xuất phát</strong><br/>${escapeHtml(originName)}</div>`)
        .addTo(baseLayer);
    }

    // Tâm điểm đến (Đích) — chữ tối đậm dễ đọc trên nền hồng nhạt viền đỏ
    if (validDest) {
      const destIcon = L.divIcon({
        className: 'cand-map-pin',
        html: `<div style="display:inline-flex;align-items:center;gap:4px;background:#FFF1F2;color:#881337;font-size:10px;font-weight:800;padding:3px 7px;border-radius:7px;border:2px solid #E11D48;box-shadow:0 2px 8px rgba(136,19,55,0.24);white-space:nowrap;transform:translate(-50%,-50%);"><span style="width:7px;height:7px;border-radius:9999px;background:#E11D48;display:inline-block;"></span><span>Tâm điểm đến</span></div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker([validDest.lat, validDest.lng], { icon: destIcon })
        .bindPopup(
          `<div style="font-size:12px;color:#09090B;"><strong>Điểm đến chính (Trung tâm)</strong><br/>${escapeHtml(destinationName)}</div>`,
        )
        .addTo(baseLayer);
    }

    // Trước khi sinh gợi ý: hiển thị thêm các điểm dừng dọc hành lang tuyến để người dùng bấm chọn ngay trên bản đồ
    if (!hasCandidates && corridorStops.length > 0) {
      const selectedNorms = new Set(selectedStopNames.map((n) => normalizeVietnameseText(n)));
      for (const stop of corridorStops) {
        const isPicked = selectedNorms.has(normalizeVietnameseText(stop.name));
        const icon = L.divIcon({
          className: 'cand-corridor-pin',
          html: `<div style="display:inline-flex;align-items:center;gap:4px;background:${isPicked ? '#CCFBF1' : '#FFFFFF'};color:#09090B;border:${isPicked ? '2px solid #0F766E' : '1.5px solid #52525B'};font-size:10px;font-weight:800;padding:2px 7px;border-radius:7px;box-shadow:0 2px 6px rgba(20,36,35,0.2);white-space:nowrap;transform:translate(-50%,-50%);cursor:pointer;"><span style="width:6px;height:6px;border-radius:9999px;background:${isPicked ? '#0F766E' : '#71717A'};display:inline-block;"></span><span>${escapeHtml(stop.name)}</span></div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        const m = L.marker([stop.lat, stop.lng], { icon });
        m.bindTooltip(
          `${stop.name} · ${stop.relation === 'on_route' ? `Trên tuyến (~${stop.distanceFromOriginKm} km)` : `Lân cận ~${stop.detourKm} km`}`,
          { direction: 'top', offset: [0, -10] },
        );
        m.on('click', () => {
          onToggleCorridorRef.current?.(stop.name);
        });
        m.addTo(baseLayer);
      }
    }
  }, [
    validOrigin,
    validDest,
    originName,
    destinationName,
    routePolylineCoords,
    hasCandidates,
    corridorStops,
    selectedStopNames,
  ]);

  // Vẽ các marker ứng viên (Khách sạn, Quán ăn, Tham quan, Di chuyển) có chống chồng lặp tọa độ
  useEffect(() => {
    const markerLayer = markerLayerRef.current;
    if (!markerLayer) return;

    markerLayer.clearLayers();
    candidateMarkersRef.current.clear();

    if (locatedCandidates.length === 0) return;

    const coordCounts = new Map<string, number>();

    for (const entry of locatedCandidates) {
      const { candidate, isSelected, assignedDay, spatial, coords } = entry;
      const coordKey = `${coords.lat.toFixed(4)},${coords.lng.toFixed(4)}`;
      const dupIdx = coordCounts.get(coordKey) ?? 0;
      coordCounts.set(coordKey, dupIdx + 1);

      const angle = dupIdx * ((2 * Math.PI) / 6);
      const radius = dupIdx === 0 ? 0 : 0.0022 + Math.floor(dupIdx / 6) * 0.0014;
      const pinLat = coords.lat + Math.sin(angle) * radius;
      const pinLng = coords.lng + Math.cos(angle) * radius;

      const meta = CATEGORY_COLORS[candidate.categoryGroup];
      const isFocused = focusedCandidateId === candidate.id;
      const isHovered = hoveredCandidateId === candidate.id;
      const isHighlighted = isFocused || isHovered;

      const bg = isSelected ? meta.softBg : '#FFFFFF';
      const borderColor = isSelected ? meta.border : '#52525B';
      const borderWidth = isSelected || isHighlighted ? '2px' : '1.5px';
      const ring = isHighlighted
        ? '0 0 0 4px rgba(15, 118, 110, 0.32), 0 6px 14px rgba(20, 36, 35, 0.34)'
        : '0 2px 7px rgba(20, 36, 35, 0.22)';
      const showShortName = isSelected || isHighlighted || locatedCandidates.length <= 12;
      const shortName = shortenMapPlaceLabel(candidate.name, isHighlighted ? 20 : 14);

      const icon = L.divIcon({
        className: 'cand-place-marker',
        html: `<div style="
          display:inline-flex;
          align-items:center;
          gap:4px;
          background:${bg};
          color:#09090B;
          border:${borderWidth} solid ${borderColor};
          border-radius:8px;
          padding:${isHighlighted ? '3px 7px' : '2px 6px'};
          font-size:10px;
          font-weight:800;
          line-height:1.15;
          white-space:nowrap;
          box-shadow:${ring};
          opacity:${isSelected || isHighlighted ? 1 : 0.95};
          transform:translate(-50%,-50%) scale(${isHighlighted ? 1.08 : 1});
          transition:transform 0.12s ease;
          cursor:pointer;
        ">
          <span style="width:7px;height:7px;border-radius:9999px;background:${meta.border};display:inline-block;flex-shrink:0;"></span>
          <span style="color:${meta.fill};font-weight:900;">${escapeHtml(meta.short)}</span>
          ${showShortName ? `<span style="color:#09090B;font-weight:700;">${escapeHtml(shortName)}</span>` : ''}
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([pinLat, pinLng], {
        icon,
        zIndexOffset: isHighlighted ? 900 : isSelected ? 400 : 100,
      });

      const popupHtml = `
        <div style="font-family:sans-serif;font-size:12px;min-width:190px;line-height:1.4;">
          <strong style="color:#0F172A;display:block;">${escapeHtml(candidate.name)}</strong>
          <div style="color:${meta.fill};font-weight:700;font-size:11px;margin-top:2px;">
            ${escapeHtml(meta.label)} · ${isSelected ? `Đã chọn (Ngày ${assignedDay})` : 'Chưa chọn'}
          </div>
          <div style="color:#334155;font-size:11px;margin-top:3px;">
            Vị trí: <strong>${escapeHtml(spatial.label)}</strong> (${escapeHtml(spatial.detailLabel)})
          </div>
          <div style="color:#0F172A;font-size:11px;margin-top:2px;font-family:monospace;">
            Chi phí: <strong>${candidate.estimatedCost.toLocaleString('vi-VN')} ₫</strong>
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.bindTooltip(`${candidate.name} · ${spatial.label}`, {
        direction: 'top',
        offset: [0, -10],
      });
      marker.on('click', () => {
        onFocusRef.current?.(candidate.id);
      });
      marker.addTo(markerLayer);
      candidateMarkersRef.current.set(candidate.id, marker);
    }
  }, [locatedCandidates, focusedCandidateId, hoveredCandidateId]);

  // Mở popup khi focus vào ứng viên từ danh sách
  useEffect(() => {
    if (!focusedCandidateId) return;
    const marker = candidateMarkersRef.current.get(focusedCandidateId);
    const map = mapRef.current;
    if (marker && map) {
      const latLng = marker.getLatLng();
      map.panTo(latLng, { animate: true, duration: 0.35 });
      marker.openPopup();
    }
  }, [focusedCandidateId]);

  const fitBoundsToScope = useCallback(
    (scope: MapZoomScope) => {
      const map = mapRef.current;
      if (!map) return;
      map.invalidateSize({ animate: false });

      const destGroupPts: [number, number][] = [];
      if (validDest) destGroupPts.push([validDest.lat, validDest.lng]);
      for (const c of locatedCandidates) {
        if (!validDest || haversineDistanceKm(validDest, c.coords) <= 85) {
          destGroupPts.push([c.coords.lat, c.coords.lng]);
        }
      }
      for (const a of routeActivityPoints) {
        if (!validDest || haversineDistanceKm(validDest, a) <= 85) {
          destGroupPts.push([a.lat, a.lng]);
        }
      }
      if (destGroupPts.length <= 1) {
        for (const c of locatedCandidates) destGroupPts.push([c.coords.lat, c.coords.lng]);
        for (const a of routeActivityPoints) destGroupPts.push([a.lat, a.lng]);
      }

      const fullPts: [number, number][] = [...routePolylineCoords, ...destGroupPts];
      if (!hasCandidates) {
        for (const stop of corridorStops) fullPts.push([stop.lat, stop.lng]);
      }

      const targetPts =
        scope === 'destination' && destGroupPts.length > 0 ? destGroupPts : fullPts;

      if (targetPts.length === 0) {
        map.setView([15.8, 108.1], 5);
        return;
      }

      if (targetPts.length === 1) {
        map.setView(targetPts[0], scope === 'destination' ? 13 : 11);
        return;
      }

      map.fitBounds(L.latLngBounds(targetPts), {
        padding: [28, 28],
        maxZoom: scope === 'destination' ? 14 : 12,
      });
    },
    [validDest, locatedCandidates, routeActivityPoints, routePolylineCoords, hasCandidates, corridorStops],
  );

  const fitSignature = useMemo(() => {
    const destKey = validDest ? `${validDest.lat.toFixed(3)},${validDest.lng.toFixed(3)}` : '';
    const origKey = validOrigin ? `${validOrigin.lat.toFixed(3)},${validOrigin.lng.toFixed(3)}` : '';
    const candKey = locatedCandidates.map((c) => c.candidate.id).join(',');
    const corrKey = !hasCandidates ? corridorStops.map((c) => c.id).join(',') : '';
    return `${zoomScope}|${origKey}|${destKey}|${candKey}|${corrKey}`;
  }, [zoomScope, validOrigin, validDest, locatedCandidates, hasCandidates, corridorStops]);

  useEffect(() => {
    if (lastFitSigRef.current === fitSignature) return;
    lastFitSigRef.current = fitSignature;
    fitBoundsToScope(zoomScope);
  }, [fitSignature, zoomScope, fitBoundsToScope]);

  const showEmptyOverlay = !validOrigin && !validDest && locatedCandidates.length === 0;

  return (
    <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
      {/* Thanh tiêu đề nhỏ gọn của bản đồ */}
      <div className="px-3 py-2 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Route className="w-3.5 h-3.5 text-teal-700 shrink-0" />
          <span className="text-[11px] font-bold text-zinc-900 truncate">
            {hasCandidates
              ? `Bản đồ vị trí xung quanh & tuyến đường (${locatedCandidates.length} điểm)`
              : 'Xem trước hành lang tuyến đường'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {hasCandidates && validDest && (
            <>
              <button
                type="button"
                onClick={() => setZoomScope('destination')}
                className={`px-2 py-1 rounded-md text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition ${
                  zoomScope === 'destination'
                    ? 'bg-[#142423] text-white'
                    : 'bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-100'
                }`}
              >
                <Target className="w-3 h-3" />
                <span>Quanh điểm đến</span>
              </button>
              <button
                type="button"
                onClick={() => setZoomScope('full_route')}
                className={`px-2 py-1 rounded-md text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition ${
                  zoomScope === 'full_route'
                    ? 'bg-[#142423] text-white'
                    : 'bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-100'
                }`}
              >
                <Route className="w-3 h-3" />
                <span>Toàn tuyến</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Khung bản đồ Leaflet */}
      <div className={`relative w-full ${heightClassName} bg-zinc-100`}>
        <div ref={containerRef} className="w-full h-full z-0" />

        {showEmptyOverlay && (
          <div className="absolute inset-0 z-10 bg-white/85 flex items-center justify-center p-4 text-center pointer-events-none">
            <p className="text-xs font-medium text-zinc-600 max-w-xs">
              Chọn điểm xuất phát và điểm đến ở bảng bên trái để hiển thị bản đồ tuyến đường và khu vực xung quanh.
            </p>
          </div>
        )}

        {/* Bộ nút Zoom +/- & Fit */}
        <div className="absolute bottom-2.5 right-2.5 z-10 flex flex-col bg-[#142423]/95 rounded-lg border border-[#26403E] overflow-hidden shadow-sm">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            title="Phóng to"
            className="p-1.5 text-zinc-200 hover:bg-[#192B29] border-b border-[#26403E] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            title="Thu nhỏ"
            className="p-1.5 text-zinc-200 hover:bg-[#192B29] border-b border-[#26403E] cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitBoundsToScope(zoomScope)}
            title="Căn vừa bản đồ"
            className="p-1.5 text-teal-300 hover:bg-[#192B29] cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Chú giải ngắn gọn */}
      <div className="px-3 py-2 bg-zinc-50 border-t border-zinc-200 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-zinc-600">
        {hasCandidates ? (
          <>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-teal-700 inline-block" />
              <span>Khách sạn (KS)</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-amber-600 inline-block" />
              <span>Quán ăn (Ăn)</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-emerald-600 inline-block" />
              <span>Tham quan (Chơi)</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-teal-700 inline-block" />
              <span>Tuyến đi</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full border border-dashed border-teal-600 bg-teal-100/60 inline-block" />
              <span>Vùng trung tâm (~4 km)</span>
            </span>
          </>
        ) : (
          <span>
            Nền tô nhạt viền đậm: đã chọn · Nền trắng viền mảnh: chưa chọn · Bấm trực tiếp vào ghim trên bản đồ để xem hoặc bật/tắt điểm dừng.
          </span>
        )}
      </div>
    </div>
  );
};
