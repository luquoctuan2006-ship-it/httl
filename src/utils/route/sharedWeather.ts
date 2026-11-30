import type { TripData } from '../../types/travel';
import type { RouteWeatherTarget } from './weatherParser';

export const SHARED_WEATHER_REFRESH_MS = 30 * 60 * 1000;

export function getWeatherRouteSignature(targets: readonly RouteWeatherTarget[]): string {
  const route = targets
    .map((target) => `${target.stopId}@${target.lat.toFixed(3)},${target.lng.toFixed(3)}`)
    .sort()
    .join('|');
  let hash = 2166136261;
  for (let i = 0; i < route.length; i += 1) {
    hash = Math.imul(hash ^ route.charCodeAt(i), 16777619);
  }
  return `${route.length}:${(hash >>> 0).toString(36)}`;
}

export function isSharedWeatherFresh(
  weather: TripData['weather'] | undefined,
  routeSignature: string,
  now = Date.now(),
): boolean {
  if (!weather?.sharedAt || weather.sharedRouteSignature !== routeSignature) return false;
  const sharedAt = Date.parse(weather.sharedAt);
  const age = now - sharedAt;
  return Number.isFinite(sharedAt) && age >= 0 && age < SHARED_WEATHER_REFRESH_MS;
}
