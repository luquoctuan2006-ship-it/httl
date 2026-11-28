/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Layers,
  Sliders,
  Route,
  BarChart3,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { DaySchedule, TripData } from '../../types/travel';
import {
  autoArrangeDay,
  autoArrangeEntireTrip,
  detectDayScheduleConflicts,
} from '../../utils/schedule/scheduleAutoArranger';
import { parseRules } from '../../utils/schedule/scheduleValidator';
import { type TravelMatrix } from '../../utils/route/travelMatrix';
import {
  benchmarkDayRoutingAlgorithms,
  resolveSolverActivityCoords,
  type RoutingAlgorithmId,
} from '../../utils/route/ttdpSolver';
import { syncTripRouteMetadata } from '../../utils/route/tripRouteSync';
import { isLegacyHashedCoordinate } from '../../utils/route/vietnamGeo';
import {
  fetchRealOsrmRouteSummary,
  fetchTravelMatrixClient,
} from '../dashboard/live-route-map/useRoadRouting';

interface AutoArrangeModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentDay: DaySchedule;
  trip: TripData;
  onApplyDay: (updatedDay: DaySchedule, message: string) => Promise<void>;
  onApplyTrip: (updatedTrip: TripData, message: string) => Promise<void>;
}

export const AutoArrangeModal: React.FC<AutoArrangeModalProps> = ({
  isOpen,
  onClose,
  currentDay,
  trip,
  onApplyDay,
  onApplyTrip,
}) => {
  const [scope, setScope] = useState<'day' | 'trip'>('day');
  const [bufferMinutes, setBufferMinutes] = useState<number>(20);
  const [optimizeRouteOrder, setOptimizeRouteOrder] = useState<boolean>(true);
  const [algorithm, setAlgorithm] = useState<Exclude<RoutingAlgorithmId, 'original'>>('exact_dp');
  const [showBenchmark, setShowBenchmark] = useState<boolean>(false);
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
    if (!isOpen) return;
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
  }, [isOpen, scope, safeCurrentDay, trip.days, trip.waypoints, activeRules]);

  const dayResult = useMemo(
    () =>
      autoArrangeDay(safeCurrentDay, bufferMinutes, {
        optimizeRouteOrder,
        algorithm,
        rules: activeRules,
        matrix: travelMatrix,
        waypoints: trip.waypoints,
      }),
    [safeCurrentDay, bufferMinutes, optimizeRouteOrder, algorithm, activeRules, travelMatrix, trip.waypoints],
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
        algorithm,
        rules: activeRules,
        matrix: travelMatrix,
      }),
    [trip, bufferMinutes, optimizeRouteOrder, algorithm, activeRules, travelMatrix],
  );

  const benchmarkRows = useMemo(() => {
    if (!showBenchmark || !isOpen) return [];
    return benchmarkDayRoutingAlgorithms(safeCurrentDay, {
      waypoints: trip.waypoints,
      rules: activeRules,
      matrix: travelMatrix,
      keepCompletedAnchored: true,
    });
  }, [showBenchmark, isOpen, safeCurrentDay, trip.waypoints, activeRules, travelMatrix]);

  if (!isOpen) return null;

  const activeRouteOpt = scope === 'day' ? dayResult.routeOptimization : tripResult.routeOptimization;
  const activeValidationErrors =
    scope === 'day' ? dayResult.validation?.errorCount ?? 0 : tripResult.totalViolationsCount;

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
    <div className="fixed inset-0 z-50 bg-zinc-950/45 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white text-zinc-900 rounded-2xl max-w-3xl w-full border border-zinc-200 shadow-2xl overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-4 bg-white border-b border-zinc-200 text-zinc-950 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#142423] border border-[#26403E] flex items-center justify-center text-teal-300 shrink-0">
              <Route className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight text-zinc-950">
                Tự động Xếp lịch &amp; Giải tối ưu Lộ trình (TSPTW / Exact DP)
              </h3>
              <p className="text-xs text-zinc-500 font-medium">
                Kiểm tra khả thi thống nhất (khung ngày, giờ mở cửa, thời gian di chuyển OSRM / ROAD_FACTOR 1.3)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white hover:bg-zinc-100 border border-zinc-200 text-zinc-500 hover:text-zinc-900 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 max-h-[72vh] overflow-y-auto text-xs">
          {/* Controls: Scope & Buffer & Solver */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-zinc-50 rounded-2xl border border-zinc-200">
            <div>
              <label className="block font-semibold text-zinc-700 mb-1 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-teal-700" />
                <span>Phạm vi tự động xếp lịch</span>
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
                  Toàn tour ({trip.totalDays} ngày)
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-zinc-700 mb-1 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-teal-700" />
                <span>Thời gian đệm tối thiểu giữa 2 điểm</span>
              </label>
              <select
                value={bufferMinutes}
                onChange={(e) => setBufferMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white font-semibold text-zinc-900 outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
              >
                <option value={15}>15 phút (Đường nội đô thông thoáng)</option>
                <option value={20}>20 phút (Tiêu chuẩn an toàn)</option>
                <option value={30}>30 phút (Đoàn đông / Người lớn tuổi)</option>
              </select>
            </div>

            {/* Solver Toggle & Algorithm Selection */}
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
                    <span>Tối ưu thứ tự điểm đến theo Ma trận khoảng cách &amp; Ràng buộc thời gian</span>
                  </span>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Giữ nguyên điểm xuất phát / đã hoàn tất, tự động tính thời gian chạy xe từng chặng và kiểm tra giờ mở cửa / check-in thực sự.
                  </p>
                </div>
              </label>

              {optimizeRouteOrder && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-zinc-600 mr-1">Thuật toán giải:</span>
                    {[
                      { id: 'exact_dp' as const, label: 'TSPTW Exact DP (≤10 điểm)' },
                      { id: 'ils' as const, label: 'ILS + Or-opt' },
                      { id: 'nn_2opt' as const, label: 'NN + 2-opt' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAlgorithm(opt.id)}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                          algorithm === opt.id
                            ? 'bg-teal-700 text-white'
                            : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowBenchmark((prev) => !prev)}
                    className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-800 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-teal-700" />
                    <span>So sánh thuật toán (Benchmark)</span>
                    {showBenchmark ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Empirical Benchmark Comparison Table */}
          {showBenchmark && benchmarkRows.length > 0 && (
            <div className="rounded-2xl border border-zinc-200 overflow-hidden bg-white">
              <div className="px-3.5 py-2.5 bg-[#142423] text-white flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <BarChart3 className="w-4 h-4 text-teal-300" />
                  <span>Đánh giá thực nghiệm trên Ngày {safeCurrentDay.dayIndex}</span>
                </div>
                <span className="text-[11px] text-zinc-300 font-mono">
                  Nguồn ma trận: {travelMatrix?.source === 'osrm-table' ? 'OSRM Table API' : 'ROAD_FACTOR 1.3'}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-bold">
                      <th className="py-2 px-3">Thuật toán</th>
                      <th className="py-2 px-3 text-right">Quãng đường</th>
                      <th className="py-2 px-3 text-right">Di chuyển</th>
                      <th className="py-2 px-3 text-right">Vi phạm cứng / Lưu ý</th>
                      <th className="py-2 px-3 text-right">Kết thúc</th>
                      <th className="py-2 px-3 text-right">Thời gian chạy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 font-mono tabular-nums">
                    {benchmarkRows.map((row) => (
                      <tr
                        key={row.algorithm}
                        className={row.algorithm === algorithm ? 'bg-teal-50/60 font-bold' : 'hover:bg-zinc-50'}
                      >
                        <td className="py-2 px-3 font-sans font-semibold text-zinc-900">
                          {row.label}
                          {row.isExactOptimal && (
                            <span className="ml-1.5 text-[10px] text-teal-700 font-bold">(Tối ưu toàn cục)</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right text-zinc-900">{row.totalKm} km</td>
                        <td className="py-2 px-3 text-right text-zinc-700">{row.travelMinutes} phút</td>
                        <td className="py-2 px-3 text-right">
                          <span className={row.hardViolations > 0 ? 'text-rose-600 font-bold' : 'text-emerald-700'}>
                            {row.hardViolations}
                          </span>
                          {' / '}
                          <span className="text-amber-700">{row.softWarnings}</span>
                        </td>
                        <td className="py-2 px-3 text-right text-zinc-800">{row.makespanEndClock}</td>
                        <td className="py-2 px-3 text-right text-zinc-600">{row.runtimeMs.toFixed(2)} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Distance Savings & Feasibility Card */}
          {optimizeRouteOrder && activeRouteOpt && activeRouteOpt.originalKm > 0 && (
            <div
              className={`p-3.5 rounded-2xl border flex flex-col gap-2 ${
                activeRouteOpt.savedKm > 0
                  ? 'bg-teal-50/70 border-teal-200 text-teal-950'
                  : 'bg-zinc-50 border-zinc-200 text-zinc-700'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Route className={`w-4 h-4 ${activeRouteOpt.savedKm > 0 ? 'text-teal-700' : 'text-zinc-700'}`} />
                  <span className="font-bold text-xs">
                    {activeRouteOpt.savedKm > 0
                      ? `Tìm thấy lộ trình ngắn hơn (${activeRouteOpt.algorithmUsed === 'exact_dp' ? 'Exact DP' : activeRouteOpt.algorithmUsed?.toUpperCase() || 'SOLVER'})`
                      : 'Thứ tự điểm đến hiện tại đã là tuyến ngắn nhất'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md font-bold text-[11px] tabular-nums ${
                      activeValidationErrors === 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {activeValidationErrors} vi phạm sau sắp xếp
                  </span>
                  {activeRouteOpt.savedKm > 0 && (
                    <span className="px-2.5 py-0.5 rounded-md bg-teal-700 text-white font-bold text-[11px] tabular-nums">
                      Tiết kiệm {activeRouteOpt.savedKm} km ({activeRouteOpt.savedPercent}%)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold tabular-nums">
                <span>
                  Quãng đường ban đầu:{' '}
                  <strong className={activeRouteOpt.savedKm > 0 ? 'line-through text-zinc-500' : 'text-zinc-950'}>
                    {activeRouteOpt.originalKm} km
                  </strong>
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-teal-700" />
                <span>
                  Sau tối ưu:{' '}
                  <strong className="text-teal-800">{activeRouteOpt.optimizedKm} km</strong>
                </span>
                {typeof activeRouteOpt.runtimeMs === 'number' && (
                  <span className="text-zinc-500 font-mono">({activeRouteOpt.runtimeMs} ms)</span>
                )}
              </div>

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
                      Phát hiện {conflicts.length} xung đột thời gian trong Ngày {safeCurrentDay.dayIndex}:
                    </strong>
                    <ul className="list-disc list-inside space-y-1 mt-1 text-[11px] text-rose-900">
                      {conflicts.map((c, idx) => (
                        <li key={idx}>{c.message}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 text-emerald-900 flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    Ngày {safeCurrentDay.dayIndex} đã vượt qua kiểm tra đệm {bufferMinutes} phút &amp; khung giờ di chuyển thực tế.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="p-3.5 bg-[#142423] rounded-2xl border border-[#26403E] text-white flex items-start gap-2.5">
              <Calendar className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-white font-bold">
                  Phân tích tự động toàn bộ {trip.totalDays} ngày:
                </strong>
                <p className="mt-0.5 text-[11px] text-zinc-300">
                  Tìm thấy {tripResult.totalAdjustmentsCount} hoạt động có thể tối ưu thứ tự di chuyển và cân chỉnh lại khung giờ hợp lý ({tripResult.totalViolationsCount} vi phạm còn lại sau sắp xếp).
                </p>
              </div>
            </div>
          )}

          {/* Adjustments Preview List */}
          <div>
            <h4 className="font-bold text-zinc-800 uppercase tracking-wider text-[11px] mb-2 flex items-center justify-between">
              <span>Các hoạt động được thuật toán tự động điều chỉnh:</span>
              <span className="text-teal-800 font-bold font-mono tabular-nums">
                {scope === 'day' ? dayResult.adjustments.length : tripResult.totalAdjustmentsCount} mục
              </span>
            </h4>

            {scope === 'day' ? (
              dayResult.adjustments.length === 0 ? (
                <div className="p-4 text-center rounded-xl bg-zinc-50 border border-zinc-200 text-zinc-500 italic">
                  Các mốc giờ và thứ tự điểm hiện tại đã rất chuẩn, không cần điều chỉnh thêm.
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
                          {adj.reason}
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
                Toàn bộ hành trình hiện tại đã được sắp xếp hợp lý.
              </div>
            ) : (
              <div className="space-y-3">
                {tripResult.dayAdjustments.map((dayAdj) => (
                  <div key={dayAdj.dayIndex} className="p-3 rounded-xl bg-zinc-50 border border-zinc-200">
                    <span className="font-bold text-teal-800 text-xs block mb-1.5">
                      Ngày {dayAdj.dayIndex} ({dayAdj.adjustments.length} hoạt động điều chỉnh · {dayAdj.validation.errorCount} vi phạm):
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
        <div className="px-6 py-4 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-semibold text-zinc-600 hover:bg-zinc-200 rounded-xl transition cursor-pointer"
          >
            Đóng
          </button>

          <button
            type="button"
            onClick={handleApply}
            disabled={isApplying}
            className="h-9 px-5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Route className="w-4 h-4 text-white" />
            <span>
              {isApplying
                ? 'Đang tối ưu & tính cự ly...'
                : scope === 'day'
                  ? `Áp dụng cho Ngày ${safeCurrentDay.dayIndex}`
                  : 'Áp dụng cho Toàn Tour'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
