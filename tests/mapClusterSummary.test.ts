import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RouteStopItem } from '../src/utils/route/routeProgress';
import {
  DAY_CLUSTER_PALETTE,
  getDayClusterColor,
  summarizeDaySpatialClusters,
} from '../src/components/dashboard/live-route-map/mapHelpers';

function makeStop(id: string, order: number, dayIndex: number, lat: number, lng: number): RouteStopItem {
  return {
    id,
    order,
    code: `S${order}`,
    name: `Stop ${order}`,
    lat,
    lng,
    hasCoordinates: true,
    status: 'pending',
    dayIndex,
    distanceFromPrevKm: 0,
    travelMinutesFromPrev: 0,
    cumulativeKm: 0,
    cumulativeTravelMinutes: 0,
  };
}

test('getDayClusterColor assigns distinct deterministic colors per day and cycles cleanly', () => {
  assert.equal(getDayClusterColor(1), DAY_CLUSTER_PALETTE[0]);
  assert.equal(getDayClusterColor(2), DAY_CLUSTER_PALETTE[1]);
  assert.notEqual(getDayClusterColor(1), getDayClusterColor(2));
  assert.equal(getDayClusterColor(DAY_CLUSTER_PALETTE.length + 1), DAY_CLUSTER_PALETTE[0]);
});

test('summarizeDaySpatialClusters computes centroid and intra-cluster spread per day', () => {
  const stops: RouteStopItem[] = [
    makeStop('a', 1, 1, 16.05, 108.20),
    makeStop('b', 2, 1, 16.07, 108.22),
    makeStop('c', 3, 2, 15.88, 108.33),
  ];

  const clusters = summarizeDaySpatialClusters(stops);
  assert.equal(clusters.length, 2);
  assert.equal(clusters[0].dayIndex, 1);
  assert.equal(clusters[0].stopCount, 2);
  assert.ok(clusters[0].intraClusterSpreadKm > 0);
  assert.equal(clusters[1].dayIndex, 2);
  assert.equal(clusters[1].stopCount, 1);
  assert.equal(clusters[1].intraClusterSpreadKm, 0);
});
