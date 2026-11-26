import type { Express, RequestHandler } from 'express';
import type { TripData } from '../../types/travel';
import {
  isJoinCodeExpired,
  isValidJoinCodeFormat,
  normalizeJoinCode,
  sanitizeTripForGuest,
} from '../../utils/trip/tripJoinHelpers';
import { computeRoadRouteLegs } from './routing';

interface GuestRouteDependencies {
  findTripByJoinCode: (joinCode: string) => Promise<TripData | null>;
  autoLockExpiredJoinCode?: (trip: TripData) => Promise<TripData>;
  rateLimiter: RequestHandler;
}

export function registerGuestRoutes(app: Express, dependencies: GuestRouteDependencies) {
  const { findTripByJoinCode, autoLockExpiredJoinCode, rateLimiter } = dependencies;

  async function validateGuestCodeTrip(joinCode: string) {
    const trip = await findTripByJoinCode(joinCode);
    if (!trip) {
      return {
        ok: false as const,
        status: 404,
        code: 'JOIN_CODE_NOT_FOUND',
        error: 'Không tìm thấy chuyến đi với mã này. Vui lòng kiểm tra lại với trưởng đoàn hoặc người thân.',
      };
    }
    if (isJoinCodeExpired(trip)) {
      if (autoLockExpiredJoinCode) {
        await autoLockExpiredJoinCode(trip);
      }
      return {
        ok: false as const,
        status: 403,
        code: 'JOIN_CODE_EXPIRED',
        error: 'Mã tham gia chuyến đi đã hết thời hạn sử dụng và đã tự động khóa.',
      };
    }
    if (trip.joinCodeEnabled === false) {
      return {
        ok: false as const,
        status: 403,
        code: 'JOIN_CODE_DISABLED',
        error: 'Chủ chuyến đi đã tạm khóa quyền vào bằng mã cho chuyến này.',
      };
    }
    return { ok: true as const, trip };
  }

  app.post('/api/guest/access', rateLimiter, async (req, res) => {
    const rawCode = (req.body as { joinCode?: unknown })?.joinCode;
    const rawGuestName = (req.body as { guestName?: unknown })?.guestName;
    const joinCode = normalizeJoinCode(rawCode);

    if (!isValidJoinCodeFormat(joinCode)) {
      return res.status(400).json({
        success: false,
        error: 'Mã tham gia chuyến đi phải gồm 5–12 ký tự chữ hoặc số.',
      });
    }

    try {
      const check = await validateGuestCodeTrip(joinCode);
      if (!check.ok) {
        return res.status(check.status).json({
          success: false,
          code: check.code,
          error: check.error,
        });
      }
      const { trip } = check;

      const guestName =
        typeof rawGuestName === 'string' && rawGuestName.trim()
          ? rawGuestName.trim().slice(0, 80)
          : 'Hành khách';

      return res.json({
        success: true,
        joinCode: trip.joinCode || joinCode,
        guestName,
        trip: sanitizeTripForGuest(trip),
      });
    } catch (error) {
      console.error('[Guest Access] Error looking up trip by code:', error);
      return res.status(503).json({
        success: false,
        error: 'Không thể kết nối máy chủ để tra cứu chuyến đi.',
      });
    }
  });

  app.get('/api/guest/trip', rateLimiter, async (req, res) => {
    const joinCode = normalizeJoinCode(req.query.code);
    if (!isValidJoinCodeFormat(joinCode)) {
      return res.status(400).json({ success: false, error: 'Mã chuyến đi không hợp lệ.' });
    }

    try {
      const check = await validateGuestCodeTrip(joinCode);
      if (!check.ok) {
        return res.status(check.status).json({
          success: false,
          code: check.code,
          error: check.error,
        });
      }
      const { trip } = check;
      return res.json({
        success: true,
        joinCode: trip.joinCode || joinCode,
        trip: sanitizeTripForGuest(trip),
      });
    } catch (error) {
      console.error('[Guest Trip Refresh] Error:', error);
      return res.status(503).json({ success: false, error: 'Không thể làm mới dữ liệu chuyến đi.' });
    }
  });

  app.post('/api/guest/routing/road', rateLimiter, async (req, res) => {
    const body = (req.body || {}) as { joinCode?: unknown; points?: unknown };
    const joinCode = normalizeJoinCode(body.joinCode);
    if (!isValidJoinCodeFormat(joinCode)) {
      return res.status(400).json({ success: false, error: 'Thiếu mã tham gia chuyến đi hợp lệ.' });
    }

    try {
      const check = await validateGuestCodeTrip(joinCode);
      if (!check.ok) {
        return res.status(403).json({ success: false, code: check.code, error: check.error });
      }
      const result = await computeRoadRouteLegs(body.points);
      if (result.status === 400) {
        return res.status(400).json({ success: false, error: result.error });
      }
      return res.json({
        success: true,
        source: result.source,
        cached: Boolean(result.cached),
        legs: result.legs,
      });
    } catch (error) {
      console.error('[Guest Routing] Error:', error);
      return res.status(503).json({ success: false, error: 'Không thể tính tuyến đường bộ.' });
    }
  });
}
