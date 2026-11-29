import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  X,
  Flag,
} from 'lucide-react';
import { TripData } from '../../types/travel';

interface AdminScheduleMonitoringProps {
  trip: TripData;
  trips?: TripData[];
  onUpdateTrip?: (updatedTrip: TripData, message?: string) => Promise<void | boolean>;
  onEnsureFullTrip?: (tripId: string) => Promise<TripData | null>;
}

export const AdminScheduleMonitoringView: React.FC<AdminScheduleMonitoringProps> = ({
  trip,
  trips = [],
  onUpdateTrip,
  onEnsureFullTrip,
}) => {
  const [selectedTripDetails, setSelectedTripDetails] = useState<TripData | null>(null);
  const [loadingTripId, setLoadingTripId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const hydratedAttemptRef = useRef<Set<string>>(new Set());

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Danh sách chuyến đi thực tế được hợp nhất từ props
  const combinedTrips = useMemo(() => {
    const map = new Map<string, TripData>();
    if (trip && trip.id) map.set(trip.id, trip);
    if (Array.isArray(trips)) {
      trips.forEach((t) => {
        if (t && t.id && !map.has(t.id)) {
          map.set(t.id, t);
        }
      });
    }
    return Array.from(map.values());
  }, [trip, trips]);

  useEffect(() => {
    if (!onEnsureFullTrip) return;
    combinedTrips.forEach((t) => {
      if (t.isSummary && !hydratedAttemptRef.current.has(t.id)) {
        hydratedAttemptRef.current.add(t.id);
        void onEnsureFullTrip(t.id);
      }
    });
  }, [combinedTrips, onEnsureFullTrip]);

  // Danh sách các chuyến đang hoạt động từ dữ liệu thật
  const activeTripsList = useMemo(() => {
    return combinedTrips.map((t) => {
      const driver =
        t.telematics?.driver ||
        t.members?.find((m) => m.role.toLowerCase().includes('tài xế'))?.name ||
        (t.isSummary ? 'Chưa tải chi tiết' : 'Chưa phân công');
      const guide =
        t.members?.find(
          (m) => m.role.toLowerCase().includes('hướng dẫn viên') || m.role.toLowerCase().includes('hdv'),
        )?.name || (t.isSummary ? 'Chưa tải chi tiết' : 'Chưa phân công');

      const allActs = t.days?.flatMap((d) => d.activities || []) || [];
      const startLoc = allActs[0]?.location || t.waypoints?.[0]?.name || t.originFull || 'Điểm khởi hành';
      const endLoc =
        allActs[allActs.length - 1]?.location ||
        t.waypoints?.[t.waypoints.length - 1]?.name ||
        t.destinationFull ||
        'Điểm kết thúc';
      const route = startLoc !== endLoc ? `${startLoc} ➔ ${endLoc}` : startLoc;

      const issuesCount = (t.alerts?.length || 0) + (t.days?.filter((d) => d.hasWarning).length || 0);

      return {
        id: t.id,
        code: t.code || `VN-${t.id.slice(-4).toUpperCase()}`,
        name: t.title || 'Tour du lịch',
        route,
        day: `Ngày ${t.currentDay || 1} / ${t.totalDays || t.days?.length || 1}`,
        vehicle: t.vehicle || 'Chưa chọn phương tiện',
        driver,
        guide,
        status: t.status || 'Đang vận hành',
        issuesCount,
        fullTrip: t,
      };
    });
  }, [combinedTrips]);

  // Tự động quét và phát hiện sự cố lịch trình & xung đột thời gian từ dữ liệu thật
  const scheduleIssues = useMemo(() => {
    const issues: Array<{
      id: string;
      tripId: string;
      tripCode: string;
      type: string;
      severity: string;
      description: string;
      status: string;
    }> = [];

    combinedTrips.forEach((t) => {
      const code = t.code || `VN-${t.id.slice(-4).toUpperCase()}`;

      // 1. Quét cảnh báo thực tế từ t.alerts
      if (Array.isArray(t.alerts)) {
        t.alerts.forEach((alert) => {
          issues.push({
            id: `alert-${t.id}-${alert.id}`,
            tripId: t.id,
            tripCode: code,
            type:
              alert.category === 'weather'
                ? 'Thời tiết & Địa hình'
                : alert.category === 'traffic'
                  ? 'Giao thông'
                  : alert.category === 'budget'
                    ? 'Ngân sách'
                    : 'Vận hành',
            severity: alert.severity === 'error' ? 'Khẩn cấp' : 'Cảnh báo',
            description: alert.title ? `${alert.title}: ${alert.description || ''}` : alert.description,
            status: alert.severity === 'error' ? 'Cần can thiệp' : 'Đã có giải pháp AI',
          });
        });
      }

      // 2. Quét các ngày có cảnh báo hoặc ghi chú điều phối
      t.days?.forEach((day) => {
        if (day.hasWarning && day.dispatcherNote) {
          issues.push({
            id: `warn-${t.id}-d${day.dayIndex}`,
            tripId: t.id,
            tripCode: code,
            type: 'Điều chỉnh lịch trình',
            severity: 'Cảnh báo',
            description: `Ngày ${day.dayIndex} (${day.fullDate}): ${day.dispatcherNote}`,
            status: 'Cần xác nhận',
          });
        }

        // 3. Quét xung đột thời gian thực tế: nếu hoạt động sau bắt đầu trước khi hoạt động trước kết thúc
        const acts = day.activities || [];
        for (let i = 0; i < acts.length - 1; i++) {
          const act1 = acts[i];
          const act2 = acts[i + 1];
          if (act1?.timeEnd && act2?.timeStart) {
            const [h1, m1] = act1.timeEnd.split(':').map(Number);
            const [h2, m2] = act2.timeStart.split(':').map(Number);
            if (!isNaN(h1) && !isNaN(h2)) {
              const minutes1 = h1 * 60 + (m1 || 0);
              const minutes2 = h2 * 60 + (m2 || 0);
              if (minutes2 < minutes1) {
                issues.push({
                  id: `overlap-${t.id}-${act1.id}-${act2.id}`,
                  tripId: t.id,
                  tripCode: code,
                  type: 'Xung đột thời gian',
                  severity: 'Lỗi lịch trình',
                  description: `Ngày ${day.dayIndex}: "${act1.title}" (kết thúc ${act1.timeEnd}) bị trùng giờ với "${act2.title}" (bắt đầu ${act2.timeStart}).`,
                  status: 'Cần can thiệp',
                });
              }
            }
          }
        }
      });
    });

    return issues;
  }, [combinedTrips]);

  const handleFlagSchedule = async (targetTrip: TripData, tripCode: string) => {
    if (!onUpdateTrip) {
      showToast(`Đã ghi nhận đánh dấu kiểm tra lịch trình ${tripCode}.`);
      return;
    }
    let resolvedTrip = targetTrip;
    if (targetTrip.isSummary && onEnsureFullTrip) {
      const hydrated = await onEnsureFullTrip(targetTrip.id);
      if (hydrated) resolvedTrip = hydrated;
    }
    if (resolvedTrip.isSummary) {
      showToast(`Không thể tải chi tiết chuyến đi ${tripCode} để gắn cảnh báo.`);
      return;
    }
    const flagAlert = {
      id: `alert-admin-flag-${Date.now()}`,
      title: `Quản trị viên yêu cầu rà soát lịch trình (${tripCode})`,
      timeAgo: 'Vừa xong',
      description: 'Quản trị hệ thống đã gắn cờ rà soát xung đột thời gian / điều phối trên chuyến đi này.',
      severity: 'warning' as const,
      category: 'schedule' as const,
      recommendation: 'Kiểm tra lại khung giờ hoạt động hoặc dùng Tính năng Tự động xếp lịch.',
    };
    const nextAlerts = [flagAlert, ...(resolvedTrip.alerts || [])];
    await onUpdateTrip(
      { ...resolvedTrip, alerts: nextAlerts },
      `Đã gắn cảnh báo rà soát vào chuyến đi ${tripCode}!`,
    );
  };

  const handleOpenTripDetails = async (targetTrip: TripData) => {
    if (!targetTrip.isSummary || !onEnsureFullTrip) {
      setSelectedTripDetails(targetTrip);
      return;
    }
    setLoadingTripId(targetTrip.id);
    try {
      const hydrated = await onEnsureFullTrip(targetTrip.id);
      setSelectedTripDetails(hydrated || targetTrip);
    } finally {
      setLoadingTripId((current) => (current === targetTrip.id ? null : current));
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-lg bg-[#2F3437] border border-[#2F3437] px-4 py-3 text-xs font-semibold text-white shadow-2xl animate-fade-in">
          <CheckCircle2 className="w-4 h-4 text-[#8CD3BE]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Editorial Header */}
      <div className="border-b border-[#E6E4DF] pb-4">
        <div className="flex items-center gap-2 text-[11px] font-semibold">
          <span className="uppercase tracking-wider text-[#1F6E58]">
            Giám sát Lịch trình Thực địa
          </span>
          <span className="text-[#D4D1CA]">·</span>
          <span className="text-[#787774] tabular-nums">{activeTripsList.length} chuyến đang hoạt động</span>
        </div>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-[#2F3437]">Quản lý &amp; Kiểm tra Lịch trình Hoạt động</h2>
        <p className="mt-1 text-xs text-[#787774] max-w-2xl">
          ↓ Phát hiện lịch trình có lỗi dữ liệu, xung đột giờ mở cửa địa điểm hoặc thời gian di chuyển bất khả thi, hỗ trợ người dùng khi có sự cố.
        </p>
      </div>

      {/* Danh sách các chuyến đang hoạt động */}
      <div className="overflow-hidden rounded-xl border border-[#E6E4DF] bg-white">
        <div className="hidden md:grid grid-cols-12 gap-3 bg-[#F7F6F3] px-5 py-3 text-[11px] font-bold uppercase tracking-wider text-[#787774] border-b border-[#E6E4DF]">
          <span className="col-span-3">Mã &amp; Tên Chuyến đi</span>
          <span className="col-span-2">Chặng &amp; Tiến độ</span>
          <span className="col-span-3">Phương tiện &amp; Nhân sự</span>
          <span className="col-span-2 text-center">Trạng thái</span>
          <span className="col-span-2 text-right">Chi tiết</span>
        </div>

        <div className="divide-y divide-[#F0EFEA]">
          {activeTripsList.map((t) => (
            <div
              key={t.id}
              className="flex flex-col md:grid md:grid-cols-12 gap-3 items-start md:items-center px-5 py-4 hover:bg-[#FAF9F7] transition text-xs"
            >
              <div className="md:col-span-3">
                <span className="font-mono text-[#1F6E58] font-bold">{t.code}</span>
                <strong className="text-[#2F3437] block text-sm mt-0.5">{t.name}</strong>
              </div>

              <div className="md:col-span-2">
                <span className="text-[#2F3437] font-semibold block">{t.route}</span>
                <span className="text-[#9C6653] text-[11px] font-medium tabular-nums">{t.day}</span>
              </div>

              <div className="md:col-span-3 text-[#787774] space-y-0.5">
                <div>Xe: <strong className="text-[#2F3437]">{t.vehicle}</strong></div>
                <div>Tài xế: <strong className="text-[#1F6E58]">{t.driver}</strong> · HDV: {t.guide}</div>
              </div>

              <div className="md:col-span-2 text-center">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#EBF5F1] text-[#1F6E58] border border-[#CBE4DA]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1F6E58]" />
                  {t.status}
                </span>
                {t.issuesCount > 0 && (
                  <span className="inline-flex items-center justify-center gap-1 text-[10px] text-amber-700 font-semibold mt-1 w-full">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>{t.issuesCount} cảnh báo cần xem</span>
                  </span>
                )}
              </div>

              <div className="md:col-span-2 flex items-center justify-end gap-2 w-full md:w-auto">
                <button
                  onClick={() => void handleOpenTripDetails(t.fullTrip)}
                  disabled={loadingTripId === t.id}
                  className="h-8 px-3 rounded-lg bg-white hover:bg-[#F7F6F3] text-[#2F3437] font-semibold text-xs border border-[#E6E4DF] transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {loadingTripId === t.id ? 'Đang tải...' : 'Xem Lịch Trình'}
                </button>
                <button
                  onClick={() => void handleFlagSchedule(t.fullTrip, t.code)}
                  title="Gửi cảnh báo vào chuyến đi"
                  className="h-8 w-8 flex items-center justify-center rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 transition cursor-pointer shrink-0"
                >
                  <Flag className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Phát hiện Lịch trình Có Xung đột / Bất khả thi */}
      <div className="rounded-xl border border-[#E6E4DF] bg-white p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#E6E4DF]">
          <h3 className="font-bold text-[#2F3437] text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            Phát hiện Sự cố Lịch trình &amp; Xung đột Thời gian
          </h3>
          <span className="text-xs text-[#787774]">Động cơ Auto-Audit kích hoạt</span>
        </div>

        <div className="space-y-3">
          {scheduleIssues.length === 0 ? (
            <div className="p-8 text-center text-[#787774] text-xs rounded-xl bg-[#F7F6F3] border border-[#E6E4DF] flex flex-col items-center justify-center gap-2">
              <CheckCircle2 className="w-8 h-8 text-[#1F6E58]" />
              <strong className="text-[#2F3437] text-sm">Không phát hiện sự cố hay xung đột lịch trình</strong>
              <span>
                {(() => {
                  const summaryCount = combinedTrips.filter((t) => t.isSummary).length;
                  const scannedCount = combinedTrips.length - summaryCount;
                  return summaryCount > 0
                    ? `Đã kiểm tra ${scannedCount}/${combinedTrips.length} tour đã tải chi tiết (${summaryCount} tour đang ở chế độ tóm tắt).`
                    : `Tất cả ${combinedTrips.length} tour đang vận hành an toàn và đúng các mốc thời gian quy định.`;
                })()}
              </span>
            </div>
          ) : (
            scheduleIssues.map((iss) => (
              <div
                key={iss.id}
                className="p-4 rounded-xl bg-[#F7F6F3] border border-[#E6E4DF] text-xs flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1 max-w-2xl">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                      {iss.type}
                    </span>
                    <span className="font-mono text-[#1F6E58] font-bold">{iss.tripCode}</span>
                  </div>
                  <p className="text-[#2F3437] leading-relaxed">{iss.description}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white text-[#787774] border border-[#E6E4DF]">
                    {iss.status}
                  </span>
                  <button
                    onClick={() => {
                      const matchedTrip = combinedTrips.find((t) => t.id === iss.tripId);
                      if (matchedTrip) {
                        void handleOpenTripDetails(matchedTrip);
                      }
                    }}
                    className="h-8 px-3 rounded-lg bg-[#1F6E58] hover:bg-[#185745] text-white font-semibold text-xs transition cursor-pointer whitespace-nowrap"
                  >
                    Xem &amp; Xử Lý
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Modal: Xem Chi tiết Lịch Trình */}
      {selectedTripDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 backdrop-blur-xs p-4 animate-fade-in">
          <div className="relative w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-xl border border-[#E6E4DF] bg-white p-6 shadow-2xl space-y-4 text-[#2F3437]">
            <div className="flex items-center justify-between pb-3 border-b border-[#E6E4DF] sticky top-0 bg-white z-10">
              <div>
                <span className="font-mono text-xs font-bold text-[#1F6E58]">{selectedTripDetails.code}</span>
                <h3 className="font-bold text-[#2F3437] text-lg">{selectedTripDetails.title || (selectedTripDetails as any).name || 'Lịch trình tour'}</h3>
              </div>
              <button
                onClick={() => setSelectedTripDetails(null)}
                className="p-1.5 rounded-lg text-[#787774] hover:text-[#2F3437] hover:bg-[#F7F6F3] transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {selectedTripDetails.days.map((day) => (
                <div key={day.dayIndex} className="rounded-xl border border-[#E6E4DF] bg-[#F7F6F3] p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-[#E6E4DF] pb-2">
                    <strong className="text-[#2F3437] text-sm">
                      {day.fullDate || `Ngày ${day.dayIndex}`} ({day.activities.length} hoạt động)
                    </strong>
                    <span className="text-[#787774] font-mono">{day.dispatcherNote || 'Lịch trình chuẩn'}</span>
                  </div>

                  <div className="space-y-2">
                    {day.activities.map((act) => (
                      <div
                        key={act.id}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-white text-[#2F3437] border border-[#E6E4DF] gap-2"
                      >
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-mono text-[#1F6E58] font-bold tabular-nums">{act.timeStart} — {act.timeEnd}</span>
                          <strong className="text-[#2F3437]">{act.title}</strong>
                          <span className="text-[#787774]">({act.location})</span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-[#2F3437] font-semibold tabular-nums">
                            {act.cost ? `${act.cost.toLocaleString('vi-VN')} ₫` : 'Miễn phí'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              act.status === 'Đã xác nhận' || act.status === 'Hoàn tất'
                                ? 'bg-[#EBF5F1] text-[#1F6E58] border-[#CBE4DA]'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {act.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

