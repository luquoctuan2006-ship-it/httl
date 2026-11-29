import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import {
  buildDestinationPhotoQueries,
  clearDestinationPhotoCacheForTests,
  isAllowedPixabayImageUrl,
  resolveDestinationCoverPhoto,
} from '../src/server/services/destinationPhotoService';
import { normalizeTripData, normalizeTripSummary } from '../src/utils/trip/normalizeTripData';
import { sanitizeTripForGuest } from '../src/utils/trip/tripJoinHelpers';
import { registerTripManagementRoutes } from '../src/server/routes/tripManagement';
import type { TripData } from '../src/types/travel';

test('buildDestinationPhotoQueries enriches small Vietnamese landmarks with province and English cues', () => {
  const mangDenQueries = buildDestinationPhotoQueries({ destination: 'Măng Đen' });
  assert.ok(mangDenQueries.length >= 2);
  assert.ok(mangDenQueries.some((q) => /Kon Tum/i.test(q) && /Vietnam/i.test(q)));

  const taXuaQueries = buildDestinationPhotoQueries({
    destination: 'Xã Tà Xùa, Huyện Bắc Yên, Sơn La',
  });
  assert.ok(taXuaQueries.some((q) => /Ta Xua/i.test(q) && /Vietnam/i.test(q)));
  assert.ok(taXuaQueries.some((q) => /Son La/i.test(q) && /Vietnam/i.test(q)));
  assert.ok(!taXuaQueries.some((q) => /\bxa\b|\bhuyen\b/i.test(q)));
});

test('buildDestinationPhotoQueries handles small place + province input and international destinations', () => {
  const cuLaoQueries = buildDestinationPhotoQueries({ destination: 'Cù Lao Xanh, Bình Định' });
  assert.ok(cuLaoQueries.some((q) => /Binh Dinh|Quy Nhon/i.test(q) && /Vietnam/i.test(q)));

  const tokyoQueries = buildDestinationPhotoQueries({ destination: 'Tokyo' });
  assert.ok(tokyoQueries.some((q) => /Tokyo/i.test(q)));
  assert.ok(!tokyoQueries.some((q) => /Vietnam/i.test(q)));
});

test('resolveDestinationCoverPhoto returns null when API key is missing', async () => {
  clearDestinationPhotoCacheForTests();
  const prevKey = process.env.PIXABAY_API_KEY;
  delete process.env.PIXABAY_API_KEY;
  try {
    const res = await resolveDestinationCoverPhoto({ destination: 'Đà Lạt' }, { apiKey: '' });
    assert.equal(res, null);
  } finally {
    if (prevKey !== undefined) process.env.PIXABAY_API_KEY = prevKey;
  }
});

test('resolveDestinationCoverPhoto falls back across queries, prefers landscape photos, and supports variant rotation', async () => {
  clearDestinationPhotoCacheForTests();
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  globalThis.fetch = (async (input: URL | RequestInfo) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calledUrls.push(urlStr);
    const parsed = new URL(urlStr);
    assert.equal(parsed.origin, 'https://pixabay.com');
    assert.equal(parsed.pathname, '/api/');
    assert.equal(parsed.searchParams.get('key'), 'test-pixabay-key');
    assert.equal(parsed.searchParams.get('image_type'), 'photo');
    assert.equal(parsed.searchParams.get('orientation'), 'horizontal');
    assert.equal(parsed.searchParams.get('safesearch'), 'true');
    const query = parsed.searchParams.get('q') || '';

    // Giả lập query đầu tiên quá chi tiết không có ảnh, query thứ 2 (tỉnh/khu vực) trả về 3 ảnh
    if (calledUrls.length === 1 && /Mang Den/i.test(query)) {
      return new Response(JSON.stringify({ total: 0, totalHits: 0, hits: [] }), { status: 200 });
    }

    return new Response(
      JSON.stringify({
        total: 3,
        totalHits: 3,
        hits: [
          {
            id: 101,
            imageWidth: 800,
            imageHeight: 1200,
            tags: 'portrait, selfie',
            largeImageURL: 'https://pixabay.com/get/g-101.jpg',
          },
          {
            id: 202,
            imageWidth: 2400,
            imageHeight: 1400,
            tags: 'pine mountain, valley, landscape, vietnam',
            user: 'Minh Nguyen',
            largeImageURL: 'https://pixabay.com/get/g-202_1280.jpg',
          },
          {
            id: 303,
            imageWidth: 2000,
            imageHeight: 1300,
            tags: 'misty lake, mountains, landscape',
            user: 'Lan Tran',
            largeImageURL: 'https://cdn.pixabay.com/photo/2024/01/01/303_1280.jpg',
          },
        ],
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  try {
    const first = await resolveDestinationCoverPhoto(
      { destination: 'Măng Đen', variantIndex: 0 },
      { apiKey: 'test-pixabay-key' },
    );
    assert.ok(first);
    assert.equal(first.url, 'https://pixabay.com/get/g-202_1280.jpg');
    assert.equal(first.photographer, 'Minh Nguyen');
    assert.ok(calledUrls.length >= 2);

    const second = await resolveDestinationCoverPhoto(
      { destination: 'Măng Đen', variantIndex: 1 },
      { apiKey: 'test-pixabay-key' },
    );
    assert.ok(second);
    assert.equal(second.url, 'https://cdn.pixabay.com/photo/2024/01/01/303_1280.jpg');
  } finally {
    globalThis.fetch = originalFetch;
    clearDestinationPhotoCacheForTests();
  }
});

test('isAllowedPixabayImageUrl and trip normalizers validate coverImageUrl strictly', () => {
  assert.equal(isAllowedPixabayImageUrl('https://pixabay.com/get/abc_1280.jpg'), true);
  assert.equal(isAllowedPixabayImageUrl('https://cdn.pixabay.com/photo/2024/01/01/abc_1280.jpg'), true);
  assert.equal(isAllowedPixabayImageUrl('http://cdn.pixabay.com/photo/2024/01/01/abc_1280.jpg'), false);
  assert.equal(isAllowedPixabayImageUrl('https://evil-pixabay.com/abc.jpg'), false);
  assert.equal(isAllowedPixabayImageUrl('https://images.pixabay.com/photo/2024/01/01/abc.jpg'), false);
  assert.equal(isAllowedPixabayImageUrl('https://cdn.pixabay.com/other/abc.jpg'), false);
  assert.equal(isAllowedPixabayImageUrl('javascript:alert(1)'), false);

  const validUrl = 'https://cdn.pixabay.com/photo/2024/01/01/202_1280.jpg';
  const normalized = normalizeTripData({
    id: 'trip-cover-1',
    title: 'Đà Lạt 3 ngày',
    destinationFull: 'Đà Lạt',
    coverImageUrl: validUrl,
    days: [],
  });
  assert.equal(normalized.coverImageUrl, validUrl);

  const normalizedSummary = normalizeTripSummary({
    id: 'trip-cover-1',
    title: 'Đà Lạt 3 ngày',
    destinationFull: 'Đà Lạt',
    coverImageUrl: validUrl,
  });
  assert.equal(normalizedSummary.coverImageUrl, validUrl);

  const unsafe = normalizeTripData({
    id: 'trip-cover-unsafe',
    coverImageUrl: 'javascript:alert(1)',
    days: [],
  });
  assert.equal(unsafe.coverImageUrl, undefined);

  const guest = sanitizeTripForGuest(normalized);
  assert.equal(guest.coverImageUrl, validUrl);
});

test('POST /api/trips and GET /api/trips/destination-photo resolve Pixabay cover photo without blocking trip creation', async () => {
  const app = express();
  app.use(express.json());
  const storedTrips = new Map<string, TripData>();

  registerTripManagementRoutes(app, {
    requireAuth: (req, _res, next) => {
      (req as unknown as { authUser: { uid: string; role: string } }).authUser = {
        uid: 'owner-1',
        role: 'user',
      };
      next();
    },
    requireFirestore: () => ({}) as never,
    listTripsForUser: async () => ({ trips: Array.from(storedTrips.values()), hasMore: false, nextCursor: null }),
    loadUserTrips: async () => Array.from(storedTrips.values()),
    getTripById: async (id) => storedTrips.get(id) ?? null,
    findTripByJoinCode: async () => null,
    generateUniqueJoinCode: async () => 'ABC123',
    createTripDoc: async (trip) => {
      storedTrips.set(trip.id, trip);
    },
    deleteTripDoc: async (id) => {
      storedTrips.delete(id);
    },
    recordAuditLog: async () => {},
    resolveCoverPhoto: async ({ destination, variantIndex }) => ({
      url: `https://cdn.pixabay.com/photo/2024/01/01/999_1280.jpg?v=${variantIndex ?? 0}&q=${encodeURIComponent(destination || '')}`,
      queryUsed: `${destination || ''} Vietnam`,
    }),
  });

  const server = app.listen(0);
  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const createRes = await fetch(`${baseUrl}/api/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'trip-pixabay-test-1',
        title: 'Khám phá Măng Đen',
        originFull: 'TP. Hồ Chí Minh',
        destinationFull: 'Măng Đen, Kon Tum',
        days: [{ dayIndex: 1, dateLabel: 'T2 1', dayName: 'T2', dateNum: 1, fullDate: 'Ngày 1', activities: [], confirmedCount: 0, pendingCount: 0 }],
      }),
    });
    assert.equal(createRes.status, 201);
    const createdJson = (await createRes.json()) as { success: boolean; trip: TripData };
    assert.equal(createdJson.success, true);
    assert.ok(createdJson.trip.coverImageUrl?.startsWith('https://cdn.pixabay.com/photo/2024/01/01/999_1280.jpg'));

    const lookupRes = await fetch(`${baseUrl}/api/trips/destination-photo?destination=${encodeURIComponent('Vĩnh Hy')}&variant=2`);
    assert.equal(lookupRes.status, 200);
    const lookupJson = (await lookupRes.json()) as { success: boolean; photo: { url: string } | null };
    assert.equal(lookupJson.success, true);
    assert.ok(lookupJson.photo?.url.includes('v=2'));

    const originalFetch = globalThis.fetch;
    let upstreamRequest: Request | string | URL | undefined;
    globalThis.fetch = async (input) => {
      upstreamRequest = input;
      return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
        headers: { 'Content-Type': 'image/jpeg' },
      });
    };
    try {
      const imageUrl = 'https://cdn.pixabay.com/photo/2024/01/01/cover_1280.jpg';
      const proxyRes = await originalFetch(
        `${baseUrl}/api/trips/cover-image?url=${encodeURIComponent(imageUrl)}`,
      );
      assert.equal(proxyRes.status, 200);
      assert.equal(proxyRes.headers.get('content-type'), 'image/jpeg');
      assert.equal(proxyRes.headers.get('cache-control'), 'public, max-age=86400, stale-while-revalidate=604800');
      assert.deepEqual(new Uint8Array(await proxyRes.arrayBuffer()), new Uint8Array([0xff, 0xd8, 0xff]));
      assert.equal(
        upstreamRequest instanceof Request ? upstreamRequest.url : String(upstreamRequest),
        imageUrl,
      );

      const rejectedProxyRes = await originalFetch(
        `${baseUrl}/api/trips/cover-image?url=${encodeURIComponent('https://example.com/image.jpg')}`,
      );
      assert.equal(rejectedProxyRes.status, 400);
    } finally {
      globalThis.fetch = originalFetch;
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
