import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Layers,
  Sliders,
  Route,
  RotateCcw,
} from 'lucide-react';
import type { DaySchedule, TripData } from '../../../types/travel';
import {
  autoArrangeDay,
  autoArrangeEntireTrip,
  detectDayScheduleConflicts,
} from '../../../utils/schedule/scheduleAutoArranger';
import { parseRules } from '../../../utils/schedule/scheduleValidator';
import type { TravelMatrix } from '../../../utils/route/travelMatrix';
import { resolveSolverActivityCoords } from '../../../utils/route/ttdpSolver';
import { syncTripRouteMetadata } from '../../../utils/route/tripRouteSync';
import { isLegacyHashedCoordinate } from '../../../utils/route/vietnamGeo';
import {
  fetchRealOsrmRouteSummary,
  fetchTravelMatrixClient,
} from '../../dashboard/live-route-map/useRoadRouting';

const getAdjustmentLabel = (reason: string): string =>
  reason.includes('thứ tự') ? 'Đổi thứ tự điểm đến' : 'Điều chỉnh giờ hoạt động';

interface ArrangeSchedulePanelProps {
  isActive: boolean;
  onClose: () => void;
  currentDay: DaySchedule;
  trip: TripData;
  onApplyDay: (updatedDay: DaySchedule, message: string) => Promise<void>;
  onApplyTrip: (updatedTrip: TripData, message: string) => Promise<void>;
  onUndo?: () => void;
  canUndo?: boolean;
}

export const ArrangeSchedulePanel: React.FC<ArrangeSchedulePanelProps> = ({
  isActive,
  onClose,
  currentDay,
  trip,
  onApplyDay,
  onApplyTrip,
  onUndo,
  canUndo,
}) => {
  const [scope, setScope] = useState<'day' | 'trip'>('day');
  const [bufferMinutes, setBufferMinutes] = useState<number>(20);
  const [optimizeRouteOrder, setOptimizeRouteOrder] = useState<boolean>(true);
  const [travelMatrix, setTravelMatrix] = useState<TravelMatrix | null>(null);
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const safeCurrentDay: DaySchedule = useMemo(
    () =>
      currentDay ||
      trip.days?.[0] || {
        dayIndex: 1,
        dateLabel: 'N1',
        dayName: 'N1',
        dateNum: 1,
        fullDate: 'Ngày 1',
        activities: [],
        confirmedCount: 0,
        pendingCount: 0,
      },
    [currentDay, trip.days],
  );

  const activeRules = useMemo(
    () =>
      parseRules({
        bufferMinutes,
        optimizationPriorities: {
          costSaving: true,
          transitTimeMinimization: true,
          avoidHotNoonSun: true,
          elderlyPacing: bufferMinutes >= 30,
        },
      }),
    [bufferMinutes],
  );

  useEffect(() => {
    if (!isActive) return;
    const coordMap = new Map<string, { lat: number; lng: number }>();
    const sourceDays = scope === 'day' ? [safeCurrentDay] : trip.days || [];
    for (const d of sourceDays) {
      for (const act of d.activities || []) {
        const coords = resolveSolverActivityCoords(act, trip.waypoints || []);
        if (coords) {
          coordMap.set(`${coords.lat.toFixed(5)},${coords.lng.toFixed(5)}`, coords);
        }
      }
    }
    const pts = [...coordMap.values()];
    if (pts.length < 2) {
      setTravelMatrix(null);
      return;
    }
    let cancelled = false;
    void fetchTravelMatrixClient(pts, activeRules).then((matrix) => {
      if (!cancelled) setTravelMatrix(matrix);
    });
    return () => {
      cancelled = true;
    };
  }, [isActive, scope, safeCurrentDay, trip.days, trip.waypoints, activeRules]);

  const dayResult = useMemo(
    () =>
      autoArrangeDay(safeCurrentDay, bufferMinutes, {
        optimizeRouteOrder,
        algorithm: 'exact_dp',
        rules: activeRules,
        matrix: travelMatrix,
        waypoints: trip.waypoints,
      }),
    [safeCurrentDay, bufferMinutes, optimizeRouteOrder, activeRules, travelMatrix, trip.waypoints],
  );

  const conflicts = useMemo(
    () => detectDayScheduleConflicts(safeCurrentDay.activities, bufferMinutes, activeRules),
    [safeCurrentDay.activities, bufferMinutes, activeRules],
  );

  const tripResult = useMemo(
    () =>
      autoArrangeEntireTrip(trip, {
        defaultBuffer: bufferMinutes,
        optimizeRouteOrder,
        algorithm: 'exact_dp',
        rules: activeRules,
        matrix: travelMatrix,
      }),
    [trip, bufferMinutes, optimizeRouteOrder, activeRules, travelMatrix],
  );

  if (!isActive) return null;

  const activeRouteOpt = scope === 'day' ? dayResult.routeOptimization : tripResult.routeOptimization;

  const handleApply = async () => {
    setApplyError(null);
    setIsApplying(true);
    try {
      if (scope === 'day') {
        if (optimizeRouteOrder && dayResult.routeOptimization?.changedOrder) {
          const updatedDays = trip.days.map((d) =>
            d.dayIndex === dayResult.updatedDay.dayIndex ? dayResult.updatedDay : d,
          );
          let updatedTrip = syncTripRouteMetadata({ ...trip, days: updatedDays });
          const locatedCoords = (updatedTrip.waypoints || []).filter(
            (wp) =>
              (Math.abs(wp.lat) > 0.0001 || Math.abs(wp.lng) > 0.0001) &&
              !isLegacyHashedCoordinate(wp.name || '', wp.lat, wp.lng),
          );
          const osrmSummary = await fetchRealOsrmRouteSummary(locatedCoords);
          if (osrmSummary) {
            updatedTrip = { ...updatedTrip, totalKm: osrmSummary.totalKm };
          }
          const savedLabel =
            dayResult.routeOptimization.savedKm > 0
              ? ` (tiết kiệm ${dayResult.routeOptimization.savedKm} km)`
              : '';
          await onApplyTrip(
            updatedTrip,
            `Đã tối ưu lộ trình Ngày ${safeCurrentDay.dayIndex}${savedLabel}!`,
          );
        } else {
          await onApplyDay(
            dayResult.updatedDay,
            `Đã tự động sắp xếp lại lịch trình Ngày ${safeCurrentDay.dayIndex} (${dayResult.adjustments.length} điều chỉnh)!`,
          );
        }
      } else {
        let finalTrip = tripResult.updatedTrip;
        const locatedCoords = (finalTrip.waypoints || []).filter(
          (wp) =>
            (Math.abs(wp.lat) > 0.0001 || Math.abs(wp.lng) > 0.0001) &&
            !isLegacyHashedCoordinate(wp.name || '', wp.lat, wp.lng),
        );
        const osrmSummary = await fetchRealOsrmRouteSummary(locatedCoords);
        if (osrmSummary) {
          finalTrip = { ...finalTrip, totalKm: osrmSummary.totalKm };
        }
        const savedLabel =
          tripResult.routeOptimization && tripResult.routeOptimization.savedKm > 0
            ? ` · Tiết kiệm ${tripResult.routeOptimization.savedKm} km (${tripResult.routeOptimization.savedPercent}%)`
            : '';
        await onApplyTrip(
          finalTrip,
          `Đã tối ưu & xếp lịch toàn bộ ${trip.totalDays} ngày (${tripResult.totalAdjustmentsCount} điều chỉnh${savedLabel})!`,
        );
      }
      onClose();
    } catch (error) {
      console.error('Lỗi áp dụng sắp xếp tự động:', error);
      setApplyError(error instanceof Error ? error.message : 'Không thể lưu lịch trình mới. Vui lòng thử lại.');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <>
      <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 text-xs">
        {/* Schedule preferences */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-zinc-50 rounded-2xl border border-zinc-200">
          <div>
            <label className="block font-semibold text-zinc-700 mb-1 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-teal-700" />
              <span>Áp dụng cho</span>
            </label>
            <div className="grid grid-cols-2 gap-1 bg-zinc-200/70 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setScope('day')}
                className={`h-8 px-2 rounded-lg font-semibold text-center transition cursor-pointer ${
                  scope === 'day'
                    ? 'bg-[#142423] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                Ngày {safeCurrentDay.dayIndex} ({safeCurrentDay.dayName})
              </button>
              <button
                type="button"
                onClick={() => setScope('trip')}
                className={`h-8 px-2 rounded-lg font-semibold text-center transition cursor-pointer ${
                  scope === 'trip'
                    ? 'bg-[#142423] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                Cả chuyến ({trip.totalDays} ngày)
              </button>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-zinc-700 mb-1 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-teal-700" />
              <span>Thời gian dự phòng giữa các điểm</span>
            </label>
            <select
              value={bufferMinutes}
              onChange={(e) => setBufferMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white font-semibold text-zinc-900 outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
            >
              <option value={15}>15 phút</option>
              <option value={20}>20 phút · Mặc định</option>
              <option value={30}>30 phút</option>
            </select>
          </div>

          <div className="sm:col-span-2 p-2.5 rounded-xl bg-white border border-zinc-200 space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={optimizeRouteOrder}
                onChange={(e) => setOptimizeRouteOrder(e.target.checked)}
                className="mt-0.5 rounded accent-teal-700"
              />
              <div className="flex-1">
                <span className="font-bold text-zinc-950 flex items-center gap-1.5">
                  <Route className="w-3.5 h-3.5 text-teal-700" />
                  <span>Sắp xếp lại thứ tự điểm đến</span>
                </span>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Tìm tuyến thuận tiện hơn và cân nhắc giờ hoạt động. Các điểm đã hoàn tất sẽ được giữ nguyên.
                </p>
              </div>
            </label>
          </div>
        </div>

        {optimizeRouteOrder && activeRouteOpt && activeRouteOpt.originalKm > 0 && activeRouteOpt.savedKm > 0 && (
          <div className="p-3.5 rounded-2xl border border-teal-200 bg-teal-50/70 text-teal-950 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Route className="w-4 h-4 text-teal-700" />
                <span className="font-bold text-xs">Có thể rút ngắn quãng đường</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-md bg-teal-700 text-white font-bold text-[11px] tabular-nums">
                Tiết kiệm {activeRouteOpt.savedKm} km ({activeRouteOpt.savedPercent}%)
              </span>
            </div>

            <p className="text-[11px] font-semibold tabular-nums">
              Quãng đường dự kiến: {activeRouteOpt.originalKm} km → {activeRouteOpt.optimizedKm} km
            </p>

            {scope === 'day' &&
              activeRouteOpt.changedOrder &&
              activeRouteOpt.orderedStopNames &&
              activeRouteOpt.orderedStopNames.length >= 2 && (
                <p className="text-[11px] text-teal-950 bg-white/80 rounded-xl px-3 py-2 border border-teal-200/70">
                  <strong className="font-bold">Thứ tự gợi ý: </strong>
                  {activeRouteOpt.orderedStopNames.join(' → ')}
                </p>
              )}
          </div>
        )}

        {/* Diagnostic overview */}
        {scope === 'day' ? (
          <div>
            {conflicts.length > 0 ? (
              <div className="p-3.5 bg-rose-50 rounded-2xl border border-rose-200 text-rose-900 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-rose-950 font-bold">
                    Lịch hiện tại có {conflicts.length} vấn đề cần điều chỉnh trong Ngày {safeCurrentDay.dayIndex}:
                  </strong>
                  <ul className="list-disc list-inside space-y-1 mt-1 text-[11px] text-rose-900">
                    {conflicts.map((c, idx) => (
                      <li key={idx}>{c.message}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] font-semibold">
                    Sau khi áp dụng dự kiến:{' '}
                    {dayResult.validation?.errorCount
                      ? `còn ${dayResult.validation.errorCount} vấn đề cần xem lại.`
                      : 'không còn xung đột thời gian.'}
                  </p>
                </div>
              </div>
            ) : dayResult.validation?.errorCount ? (
              <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-amber-950 flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Lịch trình sau khi sắp xếp vẫn còn {dayResult.validation.errorCount} vấn đề cần xem lại.
                </span>
              </div>
            ) : (
              <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 text-emerald-900 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Lịch trình Ngày {safeCurrentDay.dayIndex} sau khi sắp xếp không còn xung đột thời gian.
                </span>
              </div>
            )}
          </div>
        ) : (
          <div
            className={`p-3.5 rounded-2xl border flex items-start gap-2.5 ${
              tripResult.totalViolationsCount > 0
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-emerald-50 border-emerald-200 text-emerald-950'
            }`}
          >
            {tripResult.totalViolationsCount > 0 ? (
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            )}
            <div>
              <strong className="block font-bold">
                {tripResult.totalViolationsCount > 0
                  ? `Còn ${tripResult.totalViolationsCount} xung đột cần xem lại`
                  : `Lịch trình ${trip.totalDays} ngày không có xung đột thời gian`}
              </strong>
              <p className="mt-0.5 text-[11px]">
                {tripResult.totalAdjustmentsCount > 0
                  ? `${tripResult.totalAdjustmentsCount} hoạt động sẽ được điều chỉnh.`
                  : 'Chưa cần thay đổi giờ hoặc thứ tự điểm đến.'}
              </p>
            </div>
          </div>
        )}

        {/* Adjustments Preview List */}
        <div>
          <h4 className="font-bold text-zinc-800 uppercase tracking-wider text-[11px] mb-2 flex items-center justify-between">
            <span>Thay đổi dự kiến</span>
            <span className="text-teal-800 font-bold font-mono tabular-nums">
              {scope === 'day' ? dayResult.adjustments.length : tripResult.totalAdjustmentsCount} hoạt động
            </span>
          </h4>

          {scope === 'day' ? (
            dayResult.adjustments.length === 0 ? (
              <div className="p-4 text-center rounded-xl bg-zinc-50 border border-zinc-200 text-zinc-500 italic">
                {conflicts.length > 0
                  ? 'Chưa có thay đổi phù hợp được đề xuất. Vui lòng xem lại các xung đột bên trên.'
                  : `Lịch trình ngày ${safeCurrentDay.dayIndex} đã phù hợp, chưa cần thay đổi.`}
              </div>
            ) : (
              <div className="space-y-2">
                {dayResult.adjustments.map((adj, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-white border border-zinc-200 shadow-2xs hover:border-teal-300 transition"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <strong className="text-zinc-950 font-bold line-clamp-1">
                        {adj.activityTitle}
                      </strong>
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 font-semibold shrink-0">
                        {getAdjustmentLabel(adj.reason)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-mono font-bold tabular-nums">
                      <span className="text-zinc-400 line-through">
                        {adj.originalTimeStart} — {adj.originalTimeEnd}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-teal-700" />
                      <span className="text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                        {adj.newTimeStart} — {adj.newTimeEnd}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : tripResult.dayAdjustments.length === 0 ? (
            <div className="p-4 text-center rounded-xl bg-zinc-50 border border-zinc-200 text-zinc-500 italic">
              {tripResult.totalViolationsCount > 0
                ? 'Một số xung đột chưa thể tự điều chỉnh. Vui lòng xem lại lịch trình.'
                : 'Toàn bộ hành trình đã phù hợp, chưa cần thay đổi.'}
            </div>
          ) : (
            <div className="space-y-3">
              {tripResult.dayAdjustments.map((dayAdj) => (
                <div key={dayAdj.dayIndex} className="p-3 rounded-xl bg-zinc-50 border border-zinc-200">
                  <span className="font-bold text-teal-800 text-xs block mb-1.5">
                    Ngày {dayAdj.dayIndex} · {dayAdj.adjustments.length} thay đổi
                    {dayAdj.validation.errorCount > 0 && ` · còn ${dayAdj.validation.errorCount} xung đột`}
                  </span>
                  <div className="space-y-1.5">
                    {dayAdj.adjustments.map((adj, idx) => (
                      <div key={idx} className="bg-white p-2 rounded-lg border border-zinc-200 flex items-center justify-between text-[11px] gap-2">
                        <span className="font-semibold text-zinc-800 truncate max-w-[240px]">
                          {adj.activityTitle}
                        </span>
                        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold shrink-0 tabular-nums">
                          <span className="text-zinc-400 line-through">{adj.originalTimeStart}</span>
                          <span>→</span>
                          <span className="text-teal-800 font-bold">{adj.newTimeStart}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {applyError && (
        <div role="alert" className="mx-6 mb-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
          {applyError}
        </div>
      )}

      {/* Footer */}
      <div className="px-6 py-4 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-semibold text-zinc-600 hover:bg-zinc-200 rounded-xl transition cursor-pointer"
          >
            Đóng
          </button>
          {canUndo && onUndo && (
            <button
              type="button"
              onClick={() => {
                onUndo();
                onClose();
              }}
              className="h-9 px-3.5 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-800 transition flex items-center gap-1.5 cursor-pointer border border-rose-200 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Hoàn tác</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleApply}
          disabled={isApplying}
          className="h-9 px-5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          <Route className="w-4 h-4 text-white" />
          <span>
            {isApplying
              ? 'Đang cập nhật lịch trình...'
              : scope === 'day'
                ? `Áp dụng cho Ngày ${safeCurrentDay.dayIndex}`
                : 'Áp dụng cho cả chuyến'}
          </span>
        </button>
      </div>
    </>
  );
};
