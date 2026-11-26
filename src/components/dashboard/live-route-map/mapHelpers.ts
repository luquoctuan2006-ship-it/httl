import type { RouteStopWeather } from '../../../types/travel';
import { estimateRoadDistanceKm, type RouteStopItem } from '../../../utils/route/routeProgress';

export { getWeatherDescription } from '../../../utils/route/weatherParser';

export type MapColorMode = 'status' | 'day_cluster';

export const DAY_CLUSTER_PALETTE = [
  '#0F766E', // Ngày 1 - Coastal Teal
  '#047857', // Ngày 2 - Emerald
  '#D97706', // Ngày 3 - Amber
  '#0369A1', // Ngày 4 - Sky Slate
  '#E11D48', // Ngày 5 - Rose
  '#4F46E5', // Ngày 6 - Indigo
  '#142423', // Ngày 7 - Pine Slate
] as const;

export function getDayClusterColor(dayIndex?: number): string {
  const idx = typeof dayIndex === 'number' && dayIndex >= 1 ? dayIndex - 1 : 0;
  return DAY_CLUSTER_PALETTE[idx % DAY_CLUSTER_PALETTE.length];
}

export interface DayClusterSummary {
  dayIndex: number;
  color: string;
  stopCount: number;
  intraClusterSpreadKm: number;
  centroid: { lat: number; lng: number };
}

/**
 * Tóm tắt các cụm điểm tham quan theo ngày: tâm cụm địa lý và bán kính phân tán nội cụm (km)
 * để trực quan hóa mức độ gom cụm theo từng ngày trên bản đồ.
 */
export function summarizeDaySpatialClusters(
  stops: readonly RouteStopItem[],
): DayClusterSummary[] {
  const byDay = new Map<number, Array<RouteStopItem & { lat: number; lng: number }>>();
  for (const s of stops) {
    if (!s.hasCoordinates || s.lat === null || s.lng === null) continue;
    const d = s.dayIndex && s.dayIndex > 0 ? s.dayIndex : 1;
    const list = byDay.get(d) || [];
    list.push(s as RouteStopItem & { lat: number; lng: number });
    byDay.set(d, list);
  }

  return Array.from(byDay.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([dayIndex, items]) => {
      const centroid = {
        lat: items.reduce((sum, x) => sum + x.lat, 0) / items.length,
        lng: items.reduce((sum, x) => sum + x.lng, 0) / items.length,
      };
      let maxSpread = 0;
      for (const item of items) {
        const d = estimateRoadDistanceKm(centroid, { lat: item.lat, lng: item.lng });
        if (d > maxSpread) maxSpread = d;
      }
      return {
        dayIndex,
        color: getDayClusterColor(dayIndex),
        stopCount: items.length,
        intraClusterSpreadKm: Number(maxSpread.toFixed(1)),
        centroid,
      };
    });
}

export const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (character) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[character],
  );

export const STATUS_LABEL: Record<string, string> = {
  completed: 'Đã tham quan',
  current: 'Đang tham quan',
  pending: 'Sắp tới',
};

export function findStopWeather(
  stop: Pick<RouteStopItem, 'id' | 'lat' | 'lng' | 'hasCoordinates'>,
  stopForecasts?: RouteStopWeather[],
): RouteStopWeather | undefined {
  if (!stopForecasts || stopForecasts.length === 0) return undefined;
  const direct = stopForecasts.find((sf) => sf.stopId === stop.id);
  if (direct) return direct;
  if (stop.hasCoordinates && stop.lat !== null && stop.lng !== null) {
    const coordKey = `${stop.lat.toFixed(3)},${stop.lng.toFixed(3)}`;
    return stopForecasts.find((sf) => `${sf.lat.toFixed(3)},${sf.lng.toFixed(3)}` === coordKey);
  }
  return undefined;
}
