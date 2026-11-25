import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BedDouble,
  Bus,
  MapPin,
  Wallet,
} from 'lucide-react';
import type { ExpenseInvoice, TripData, TripMember } from '../../../types/travel';
import type { TravelMatrix } from '../../../utils/route/travelMatrix';
import {
  extractMeetingCandidateNodes,
  optimizeMemberVehicleAndRoomAssignment,
  parseVehicleSeatCapacity,
  solveMinimumTransactionSettlement,
  solveOptimalMeetingPoint,
} from '../../../utils/trip/memberOptimizer';
import { fetchTravelMatrixClient } from '../../dashboard/live-route-map/useRoadRouting';

interface MemberOptimizationPanelProps {
  trip?: TripData;
  members: TripMember[];
  invoices?: ExpenseInvoice[];
  vehicleLabel?: string;
}

type MemberOptTab = 'settlement' | 'assignment' | 'meeting';

export const MemberOptimizationPanel: React.FC<MemberOptimizationPanelProps> = ({
  trip,
  members,
  invoices,
  vehicleLabel,
}) => {
  const [activeTab, setActiveTab] = useState<MemberOptTab>('settlement');
  const resolvedInvoices = invoices ?? trip?.invoices ?? [];
  const resolvedVehicleLabel = vehicleLabel ?? trip?.vehicle ?? trip?.telematics?.vehicleType ?? '';

  const defaultSeats = useMemo(
    () => parseVehicleSeatCapacity(resolvedVehicleLabel, members.length),
    [resolvedVehicleLabel, members.length],
  );

  const [seatsPerVehicle, setSeatsPerVehicle] = useState<number>(defaultSeats);
  const [bedsPerRoom, setBedsPerRoom] = useState<number>(2);
  const [meetingK, setMeetingK] = useState<number>(2);
  const [osrmMatrix, setOsrmMatrix] = useState<TravelMatrix | null>(null);

  useEffect(() => {
    setSeatsPerVehicle(defaultSeats);
  }, [defaultSeats]);

  const meetingNodesSignature = useMemo(() => {
    if (!trip) return '';
    return extractMeetingCandidateNodes(trip)
      .map((n) => `${n.lat.toFixed(4)},${n.lng.toFixed(4)}`)
      .join('|');
  }, [trip]);

  useEffect(() => {
    if (!trip || activeTab !== 'meeting') return;
    const nodes = extractMeetingCandidateNodes(trip);
    if (nodes.length < 2) {
      setOsrmMatrix(null);
      return;
    }
    let cancelled = false;
    void fetchTravelMatrixClient(nodes).then((matrix) => {
      if (!cancelled) setOsrmMatrix(matrix);
    });
    return () => {
      cancelled = true;
    };
  }, [trip, activeTab, meetingNodesSignature]);

  const settlementResult = useMemo(
    () => solveMinimumTransactionSettlement(members, resolvedInvoices),
    [members, resolvedInvoices],
  );

  const assignmentResult = useMemo(
    () =>
      optimizeMemberVehicleAndRoomAssignment(members, {
        vehicleLabel: resolvedVehicleLabel,
        seatsPerVehicle,
        bedsPerRoom,
      }),
    [members, resolvedVehicleLabel, seatsPerVehicle, bedsPerRoom],
  );

  const meetingResult = useMemo(
    () =>
      trip
        ? solveOptimalMeetingPoint(trip, meetingK, osrmMatrix)
        : null,
    [trip, meetingK, osrmMatrix],
  );

  if (members.length === 0) return null;

  return (
    <div className="bg-white text-neutral-900 rounded-xl border border-neutral-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-neutral-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-neutral-950">
            Tối ưu Điều phối Đoàn &amp; Chia chi phí
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            Thanh toán bù trừ ít giao dịch nhất · Xếp xe/phòng theo nhóm &amp; sức chứa · Điểm hẹn k-Median
          </p>
        </div>

        <div className="inline-flex items-center rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 gap-0.5 self-start lg:self-auto flex-wrap">
          {(
            [
              { id: 'settlement', label: 'Chia chi phí tối ưu', icon: Wallet },
              { id: 'assignment', label: 'Phân xe & phòng', icon: Bus },
              { id: 'meeting', label: 'Điểm hẹn tối ưu', icon: MapPin },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-neutral-950 text-white'
                    : 'text-neutral-600 hover:text-neutral-950 hover:bg-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-5 text-xs">
        {activeTab === 'settlement' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-lg border border-neutral-200 bg-neutral-50/70">
                <div className="text-[11px] text-neutral-500">Tổng chi phí hóa đơn</div>
                <div className="text-lg font-bold font-mono tabular-nums text-neutral-950 mt-0.5">
                  {settlementResult.totalExpensesVnd.toLocaleString('vi-VN')} ₫
                </div>
                <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                  {settlementResult.invoiceCount} hóa đơn · {members.length} thành viên
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-blue-200 bg-blue-50/50">
                <div className="text-[11px] text-blue-800 font-medium">
                  Giao dịch bù trừ tối ưu ({settlementResult.solverMethod === 'exact_zero_sum_dp' ? 'Exact DP' : 'Netting'})
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-blue-700 mt-0.5">
                  {settlementResult.optimalTxCount} giao dịch
                </div>
                <div className="text-[11px] text-blue-800 mt-0.5 tabular-nums">
                  Giảm {settlementResult.savedTxVsNaive} giao dịch so với trả lẻ ({settlementResult.naivePairwiseTxCount} lượt)
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-neutral-200 bg-white">
                <div className="text-[11px] text-neutral-500">So sánh Benchmark thuật toán</div>
                <div className="text-sm font-bold font-mono tabular-nums text-neutral-900 mt-1">
                  Thô: {settlementResult.naivePairwiseTxCount} · Tham lam: {settlementResult.greedyTxCount} · Tối ưu: {settlementResult.optimalTxCount}
                </div>
                <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                  {settlementResult.savedTxVsGreedy > 0
                    ? `Exact DP tiết kiệm thêm ${settlementResult.savedTxVsGreedy} giao dịch so với Tham lam`
                    : 'Đạt ngưỡng giao dịch tối thiểu lý thuyết'} · {settlementResult.runtimeMs} ms
                </div>
              </div>
            </div>

            {settlementResult.invoiceCount === 0 ? (
              <div className="rounded-lg border border-dashed border-neutral-200 bg-neutral-50 p-4 text-neutral-500">
                Chưa có hóa đơn chi tiêu nào để đối soát bù trừ. Hãy ghi nhận hóa đơn trong tab Ngân sách (có thể chọn người ứng tiền và nhóm chia chi phí).
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-6 border border-neutral-200 rounded-lg overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-neutral-50 border-b border-neutral-200 font-bold text-neutral-900">
                    Bảng cân đối từng thành viên
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-neutral-100 text-[11px] text-neutral-500">
                          <th className="py-2 px-3 font-semibold">Thành viên</th>
                          <th className="py-2 px-3 font-semibold text-right">Đã ứng</th>
                          <th className="py-2 px-3 font-semibold text-right">Phải chia</th>
                          <th className="py-2 px-3 font-semibold text-right">Ròng (+/-)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {settlementResult.memberBalances.map((b) => (
                          <tr key={b.memberId}>
                            <td className="py-2 px-3 font-medium text-neutral-900">
                              {b.memberName}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-neutral-600">
                              {b.paidTotal.toLocaleString('vi-VN')} ₫
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-neutral-600">
                              {b.owedTotal.toLocaleString('vi-VN')} ₫
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-mono tabular-nums font-bold ${
                                b.netBalance > 0
                                  ? 'text-blue-700'
                                  : b.netBalance < 0
                                    ? 'text-red-600'
                                    : 'text-neutral-400'
                              }`}
                            >
                              {b.netBalance > 0 ? '+' : ''}
                              {b.netBalance.toLocaleString('vi-VN')} ₫
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="lg:col-span-6 border border-neutral-200 rounded-lg overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-neutral-50 border-b border-neutral-200 font-bold text-neutral-900">
                    Lệnh chuyển khoản tối ưu ({settlementResult.optimalTransfers.length} lệnh)
                  </div>
                  {settlementResult.optimalTransfers.length === 0 ? (
                    <div className="p-4 text-neutral-500">
                      Các thành viên đã tự cân bằng chi phí (không cần chuyển bù trừ).
                    </div>
                  ) : (
                    <div className="divide-y divide-neutral-100">
                      {settlementResult.optimalTransfers.map((tx, idx) => (
                        <div key={`${tx.fromMemberId}-${tx.toMemberId}-${idx}`} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-red-700 truncate">{tx.fromMemberName}</span>
                            <ArrowRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                            <span className="font-semibold text-blue-700 truncate">{tx.toMemberName}</span>
                          </div>
                          <span className="font-mono font-bold text-neutral-950 shrink-0 tabular-nums">
                            {tx.amount.toLocaleString('vi-VN')} ₫
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'assignment' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-neutral-200 bg-neutral-50/70">
              <div className="text-neutral-600 tabular-nums">
                Phương tiện hiện tại: <strong className="text-neutral-950">{resolvedVehicleLabel || `${defaultSeats} chỗ`}</strong> · {assignmentResult.companionGroupsCount} nhóm người thân đi cùng · {assignmentResult.priorityPassengersCount} hành khách ưu tiên ghế đầu
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <label className="flex items-center gap-1.5 font-semibold text-neutral-700">
                  <span>Số ghế/xe:</span>
                  <select
                    value={seatsPerVehicle}
                    onChange={(e) => setSeatsPerVehicle(Number(e.target.value))}
                    className="h-8 rounded-md border border-neutral-200 bg-white px-2 text-xs font-mono font-bold text-neutral-900 cursor-pointer"
                  >
                    {[4, 7, 9, 16, 29, 35, 45].map((n) => (
                      <option key={n} value={n}>{n} chỗ</option>
                    ))}
                    {![4, 7, 9, 16, 29, 35, 45].includes(defaultSeats) && (
                      <option value={defaultSeats}>{defaultSeats} chỗ</option>
                    )}
                  </select>
                </label>

                <label className="flex items-center gap-1.5 font-semibold text-neutral-700">
                  <span>Giường/phòng:</span>
                  <select
                    value={bedsPerRoom}
                    onChange={(e) => setBedsPerRoom(Number(e.target.value))}
                    className="h-8 rounded-md border border-neutral-200 bg-white px-2 text-xs font-mono font-bold text-neutral-900 cursor-pointer"
                  >
                    {[2, 3, 4].map((n) => (
                      <option key={n} value={n}>{n} người/phòng</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Vehicle assignment */}
              <div className="border border-neutral-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2.5 bg-neutral-50 border-b border-neutral-200 flex items-center justify-between">
                  <span className="font-bold text-neutral-900 flex items-center gap-1.5">
                    <Bus className="w-3.5 h-3.5 text-blue-600" />
                    <span>Sắp xếp chỗ ngồi trên xe ({assignmentResult.vehicles.length} xe)</span>
                  </span>
                  <span className="text-[11px] text-blue-700 font-semibold tabular-nums">
                    {assignmentResult.frontRowSatisfiedCount}/{assignmentResult.priorityPassengersCount} ưu tiên hàng đầu
                  </span>
                </div>
                <div className="divide-y divide-neutral-100">
                  {assignmentResult.vehicles.map((v) => (
                    <div key={v.vehicleIndex} className="p-3.5 space-y-2">
                      <div className="flex items-center justify-between font-bold text-neutral-900 tabular-nums">
                        <span>{v.label}</span>
                        <span className="font-mono text-blue-700">{v.usedSeats}/{v.capacity} ghế</span>
                      </div>
                      {v.frontRowMembers.length > 0 && (
                        <div className="text-[11px] text-neutral-700">
                          <span className="font-semibold text-red-700">Hàng đầu (Ưu tiên): </span>
                          {v.frontRowMembers.map((m, i) => (
                            <span key={m.memberId}>
                              {i > 0 ? ', ' : ''}
                              {m.memberName}
                              {m.priorityReason ? ` (${m.priorityReason})` : ''}
                            </span>
                          ))}
                        </div>
                      )}
                      {v.standardMembers.length > 0 && (
                        <div className="text-[11px] text-neutral-600">
                          <span className="font-semibold text-neutral-800">Hàng tiêu chuẩn: </span>
                          {v.standardMembers.map((m, i) => (
                            <span key={m.memberId}>
                              {i > 0 ? ', ' : ''}
                              {m.memberName}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Room assignment */}
              <div className="border border-neutral-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2.5 bg-neutral-50 border-b border-neutral-200 flex items-center justify-between">
                  <span className="font-bold text-neutral-900 flex items-center gap-1.5">
                    <BedDouble className="w-3.5 h-3.5 text-neutral-700" />
                    <span>Phân phòng lưu trú ({assignmentResult.rooms.length} phòng)</span>
                  </span>
                  <span className="text-[11px] text-neutral-600 font-semibold tabular-nums">
                    Lấp đầy {assignmentResult.occupancyRatePercent}% · Tách nhóm: {assignmentResult.splitCompanionGroupsCount}
                  </span>
                </div>
                <div className="divide-y divide-neutral-100">
                  {assignmentResult.rooms.map((room) => (
                    <div key={room.roomIndex} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-neutral-900">{room.label}</div>
                        <div className="text-[11px] text-neutral-600 truncate">
                          {room.occupants.map((o) => o.memberName).join(', ')}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-neutral-700 shrink-0 tabular-nums">
                        {room.usedBeds}/{room.capacity}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'meeting' && (
          <div className="space-y-4">
            {!meetingResult || meetingResult.candidateCount === 0 ? (
              <div className="rounded-lg border border-dashed border-neutral-200 bg-neutral-50 p-4 text-neutral-500">
                Cần tối thiểu 1 địa điểm có tọa độ trên tuyến để tính bài toán điểm hẹn tối ưu (1-Median / k-Median).
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-lg border border-blue-200 bg-blue-50/50">
                    <div className="text-[11px] text-blue-800 font-medium">Điểm hẹn đơn tối ưu (1-Median)</div>
                    <div className="text-sm font-bold text-neutral-950 mt-0.5 truncate">
                      {meetingResult.oneMedian?.hubs[0]?.hub.name}
                    </div>
                    <div className="text-[11px] text-blue-800 mt-0.5 font-mono tabular-nums">
                      TB {meetingResult.oneMedian?.avgTravelKm} km (~{meetingResult.oneMedian?.avgTravelMinutes} phút) · Bán kính tối đa {meetingResult.oneMedian?.maxRadiusKm} km
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg border border-neutral-200 bg-neutral-50/70">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-neutral-500">Đa điểm hẹn ({meetingK}-Median)</span>
                      <select
                        value={meetingK}
                        onChange={(e) => setMeetingK(Number(e.target.value))}
                        className="h-6 rounded border border-neutral-200 bg-white px-1.5 text-[11px] font-mono font-bold cursor-pointer"
                      >
                        <option value={2}>k = 2 điểm</option>
                        <option value={3}>k = 3 điểm</option>
                      </select>
                    </div>
                    <div className="text-sm font-bold text-neutral-950 mt-0.5 truncate">
                      {meetingResult.kMedian
                        ? meetingResult.kMedian.hubs.map((h) => h.hub.name).join(' · ')
                        : 'Cần thêm điểm có tọa độ'}
                    </div>
                    {meetingResult.kMedian && (
                      <div className="text-[11px] text-neutral-600 mt-0.5 font-mono tabular-nums">
                        TB {meetingResult.kMedian.avgTravelKm} km · Giảm {meetingResult.distanceReductionPercent}% quãng đường tập trung
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 rounded-lg border border-neutral-200 bg-white">
                    <div className="text-[11px] text-neutral-500">Nguồn ma trận &amp; Quy mô</div>
                    <div className="text-sm font-bold text-neutral-900 mt-0.5">
                      {meetingResult.distanceSource === 'osrm-table' ? 'Đường bộ OSRM thực tế' : 'Ước tính tọa độ (×1.3)'}
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                      {meetingResult.candidateCount} điểm ứng viên · {meetingResult.runtimeMs} ms
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto border border-neutral-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] text-neutral-500">
                        <th className="py-2 px-3 font-semibold">Xếp hạng điểm hẹn (1-Median)</th>
                        <th className="py-2 px-3 font-semibold text-right">Tổng km có trọng số</th>
                        <th className="py-2 px-3 font-semibold text-right">Trung bình/nhóm</th>
                        <th className="py-2 px-3 font-semibold text-right">Bán kính xa nhất</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {meetingResult.rankedSingleCandidates.map((cand, idx) => (
                        <tr key={cand.node.id} className={idx === 0 ? 'bg-blue-50/40' : ''}>
                          <td className="py-2 px-3 font-semibold text-neutral-900">
                            #{idx + 1} · {cand.node.name}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-neutral-700">
                            {cand.totalWeightedKm} km
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-blue-700 font-bold">
                            {cand.avgTravelKm} km (~{cand.avgTravelMinutes}p)
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-neutral-500">
                            {cand.maxRadiusKm} km
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
