import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  Check,
  Scissors,
  TrendingUp,
} from 'lucide-react';
import type { TripData } from '../../../types/travel';
import { computeTripBudgetSummaryFields } from '../../../utils/trip/budgetAlerts';
import {
  forecastTripSpending,
  solveMinimumLossBudgetCut,
  type BudgetCutOptimizationResult,
  type TripSpendingForecastResult,
} from '../../../utils/trip/budgetOptimizer';

export type OptimizerTab = 'forecast' | 'cut';

interface BudgetOptimizationPanelProps {
  trip: TripData;
  onApplyTripUpdate?: (updatedTrip: TripData) => void | boolean | Promise<void | boolean>;
  isAdmin?: boolean;
  requestedTab?: OptimizerTab | null;
  onRequestedTabHandled?: () => void;
  forecastResult?: TripSpendingForecastResult;
  cutResult?: BudgetCutOptimizationResult;
}

export const BudgetOptimizationPanel: React.FC<BudgetOptimizationPanelProps> = ({
  trip,
  onApplyTripUpdate,
  requestedTab,
  onRequestedTabHandled,
  forecastResult: forecastProp,
  cutResult: cutProp,
}) => {
  const [activeTab, setActiveTab] = useState<OptimizerTab>('forecast');
  const [isApplyingCut, setIsApplyingCut] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const cutResult = useMemo(
    () => cutProp ?? solveMinimumLossBudgetCut(trip),
    [cutProp, trip],
  );
  const forecastResult = useMemo(
    () => forecastProp ?? forecastTripSpending(trip),
    [forecastProp, trip],
  );

  useEffect(() => {
    if (requestedTab) {
      setActiveTab(requestedTab);
      setActionNotice(null);
      onRequestedTabHandled?.();
    }
  }, [requestedTab, onRequestedTabHandled]);

  const effectiveTab: OptimizerTab =
    activeTab === 'cut' && !cutResult.isOverBudget ? 'forecast' : activeTab;

  const handleApplyMinimumLossCut = async () => {
    if (!onApplyTripUpdate || isApplyingCut || cutResult.optimalPlan.selectedItems.length === 0) {
      return;
    }
    setIsApplyingCut(true);
    setActionNotice(null);
    try {
      const cutIds = new Set(cutResult.optimalPlan.selectedItems.map((i) => i.activityId));
      const updatedDays = (trip.days || []).map((day) => ({
        ...day,
        activities: (day.activities || []).map((act) => {
          if (!cutIds.has(act.id)) return act;
          const prevStatus =
            act.status === 'Đã xác nhận' || act.status === 'Cần xử lý' || act.status === 'Chờ duyệt'
              ? act.status
              : act.previousStatus || 'Đã xác nhận';
          return {
            ...act,
            previousStatus: prevStatus,
            status: 'Chờ duyệt' as const,
          };
        }),
      }));

      const draftTrip: TripData = {
        ...trip,
        days: updatedDays,
      };
      const updatedTrip: TripData = {
        ...draftTrip,
        ...computeTripBudgetSummaryFields(draftTrip),
      };
      await onApplyTripUpdate(updatedTrip);
      setActionNotice(
        `Đã chuyển ${cutIds.size} hoạt động sang Chờ duyệt, cắt giảm ${cutResult.optimalPlan.totalSavedVnd.toLocaleString('vi-VN')} ₫ với mức ảnh hưởng trải nghiệm tối thiểu.`,
      );
    } finally {
      setIsApplyingCut(false);
    }
  };

  return (
    <div className="bg-white text-zinc-900 rounded-2xl border border-zinc-200 overflow-hidden">
      {/* Header + Sub-tabs */}
      <div className="px-5 py-3.5 border-b border-zinc-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-zinc-950">
            Dự báo Chi tiêu &amp; Tối ưu Cắt giảm
          </h3>
          <p className="text-xs text-zinc-500 mt-0.5">
            {cutResult.isOverBudget
              ? 'Theo dõi tốc độ chi tiêu theo ngày và chọn phương án cắt giảm ít ảnh hưởng nhất'
              : 'Ước lượng tốc độ chi tiêu theo ngày và phát hiện sớm hạng mục có nguy cơ vượt hạn mức'}
          </p>
        </div>

        {cutResult.isOverBudget && (
          <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 gap-0.5 self-start lg:self-auto">
            {(
              [
                { id: 'forecast', label: 'Dự báo & Cảnh báo', icon: TrendingUp },
                {
                  id: 'cut',
                  label: `Gợi ý cắt giảm (${cutResult.optimalPlan.selectedItems.length})`,
                  icon: Scissors,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = effectiveTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setActionNotice(null);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#142423] text-white'
                      : 'text-zinc-600 hover:text-zinc-950 hover:bg-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {actionNotice && (
        <div className="px-5 py-2.5 border-b border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{actionNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-emerald-700 hover:underline cursor-pointer shrink-0"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Tab: Minimum-Loss Budget Cut */}
      {effectiveTab === 'cut' && cutResult.isOverBudget && (
        <div className="text-xs">
          {/* Flat 2-column comparison strip separated by hairline divider */}
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-zinc-200 border-b border-zinc-200">
            <div className="px-5 py-4 bg-teal-50/40 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-teal-950">Phương án tối ưu</span>
                <span className="font-mono text-[11px] font-semibold text-teal-800 tabular-nums">
                  Mất {cutResult.optimalPlan.totalUtilityLost} điểm
                </span>
              </div>
              <div className="text-zinc-700 tabular-nums">
                Cắt giảm{' '}
                <strong className="font-mono text-teal-800">
                  {cutResult.optimalPlan.totalSavedVnd.toLocaleString('vi-VN')} ₫
                </strong>{' '}
                ({cutResult.optimalPlan.selectedItems.length} hoạt động) · Bảo toàn{' '}
                <strong className="font-mono">{cutResult.optimalPlan.preservedUtilityPercent}%</strong> giá trị trải nghiệm
              </div>
            </div>

            <div className="px-5 py-4 bg-zinc-50/60 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-800">So với cách bỏ mục đắt nhất</span>
                <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                  Mất {cutResult.greedyBaseline.totalUtilityLost} điểm
                </span>
              </div>
              <div className="text-zinc-600 tabular-nums">
                Cắt giảm{' '}
                <strong className="font-mono">
                  {cutResult.greedyBaseline.totalSavedVnd.toLocaleString('vi-VN')} ₫
                </strong>{' '}
                ({cutResult.greedyBaseline.selectedItems.length} hoạt động) · Bảo toàn{' '}
                <strong className="font-mono">{cutResult.greedyBaseline.preservedUtilityPercent}%</strong> giá trị
                {cutResult.utilitySavedVsGreedy > 0 && (
                  <span className="text-teal-700 font-semibold">
                    {' '}· Giữ thêm +{cutResult.utilitySavedVsGreedy} điểm (+{cutResult.preservedGainPercentPoints}%)
                  </span>
                )}
              </div>
            </div>
          </div>

          {cutResult.optimalPlan.selectedItems.length === 0 ? (
            <div className="px-5 py-6 text-rose-800 font-medium bg-rose-50/50">
              Không còn hoạt động chưa hoàn tất nào có chi phí dương để tạm hoãn (chi phí vượt chủ yếu đến từ hóa đơn thực tế hoặc mục đã hoàn tất).
            </div>
          ) : (
            <div>
              <div className="px-5 py-3 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-zinc-800 tabular-nums">
                  Đề xuất chuyển {cutResult.optimalPlan.selectedItems.length} mục sang Chờ duyệt (cần giảm{' '}
                  <strong className="font-mono">{cutResult.overBudgetAmount.toLocaleString('vi-VN')} ₫</strong>)
                </span>
                <button
                  type="button"
                  disabled={!onApplyTripUpdate || isApplyingCut}
                  onClick={() => void handleApplyMinimumLossCut()}
                  className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold text-xs transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isApplyingCut ? 'Đang áp dụng...' : 'Áp dụng cắt giảm đề xuất'}
                </button>
              </div>
              <div className="divide-y divide-zinc-100">
                {cutResult.optimalPlan.selectedItems.map((item) => (
                  <div key={item.activityId} className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-zinc-50/70 transition">
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-900 truncate">
                        Ngày {item.dayIndex} · {item.title}
                      </div>
                      <div className="text-[11px] text-zinc-500 truncate mt-0.5">
                        {item.location} · Điểm giá trị: {item.utilityScore}
                        {item.highlight ? ' · Điểm nhấn' : ''}
                      </div>
                    </div>
                    <div className="font-mono font-bold text-rose-600 shrink-0 tabular-nums flex items-center gap-1">
                      <ArrowDownRight className="w-3.5 h-3.5" />
                      -{item.cost.toLocaleString('vi-VN')} ₫
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Forecast & Early Warning */}
      {effectiveTab === 'forecast' && (
        <div className="text-xs">
          {/* Early Warning Banner Flush */}
          <div
            className={`px-5 py-3.5 border-b flex items-start gap-2.5 ${
              forecastResult.earlyWarningLevel === 'critical'
                ? 'border-rose-200 bg-rose-50/70 text-rose-950'
                : forecastResult.earlyWarningLevel === 'watch'
                  ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                  : 'border-zinc-200 bg-zinc-50/70 text-zinc-900'
            }`}
          >
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                forecastResult.earlyWarningLevel === 'critical'
                  ? 'text-rose-600'
                  : forecastResult.earlyWarningLevel === 'watch'
                    ? 'text-amber-600'
                    : 'text-teal-700'
              }`}
            />
            <div className="min-w-0">
              <div className="font-bold">{forecastResult.earlyWarningHeadline}</div>
              <p className="text-[11px] mt-0.5 opacity-90">{forecastResult.earlyWarningDetails}</p>
              {forecastResult.hotspotCategory && (
                <p className="text-[11px] mt-1 font-semibold tabular-nums">
                  Hạng mục áp lực cao nhất: {forecastResult.hotspotCategory.shortName} (dự báo{' '}
                  {forecastResult.hotspotCategory.projectedRatioPercent}% hạn mức mục).
                </p>
              )}
            </div>
          </div>

          {/* 2 Forecast Models Split with Hairline Divider */}
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-zinc-200 border-b border-zinc-200">
            {[forecastResult.linearModel, forecastResult.compositeModel].map((m) => (
              <div
                key={m.id}
                className={`px-5 py-4 space-y-1.5 ${
                  m.id === 'composite' ? 'bg-teal-50/30' : 'bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-zinc-950">{m.label}</span>
                  <span
                    className={`text-[11px] font-semibold font-mono tabular-nums ${
                      m.warningLevel === 'critical'
                        ? 'text-rose-600'
                        : m.warningLevel === 'watch'
                          ? 'text-amber-700'
                          : 'text-teal-700'
                    }`}
                  >
                    {m.projectedPercentUsed}% dự toán
                  </span>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-zinc-950">
                  {m.projectedTotal.toLocaleString('vi-VN')} ₫
                </div>
                <div className="text-[11px] text-zinc-600 tabular-nums">
                  Nhịp chi/ngày: <strong className="font-mono">{m.dailyBurnRate.toLocaleString('vi-VN')} ₫</strong>
                  {' · '}
                  {m.projectedDelta > 0 ? (
                    <span className="text-rose-600 font-semibold">
                      Dự kiến vượt +{m.projectedDelta.toLocaleString('vi-VN')} ₫
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-semibold">
                      Dự kiến dư {Math.abs(m.projectedDelta).toLocaleString('vi-VN')} ₫
                    </span>
                  )}
                  {m.projectedOverrunDay ? ` · Vượt từ Ngày ${m.projectedOverrunDay}` : ''}
                </div>
              </div>
            ))}
          </div>

          {/* Day-by-Day Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] text-zinc-500">
                  <th className="py-2.5 px-5 font-semibold">Ngày</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Ngoại suy tuyến tính</th>
                  <th className="py-2.5 px-4 font-semibold text-right">
                    Tổng hợp nhịp độ ({forecastResult.paceMultiplier}x)
                  </th>
                  <th className="py-2.5 px-5 font-semibold text-right">So với hạn mức tổng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {forecastResult.daySeries.map((pt) => {
                  const overComposite = pt.budgetLimit > 0 && pt.compositeCumulative > pt.budgetLimit;
                  const ratio =
                    pt.budgetLimit > 0 ? Math.round((pt.compositeCumulative / pt.budgetLimit) * 100) : 0;
                  return (
                    <tr
                      key={pt.dayIndex}
                      className={`hover:bg-zinc-50/70 transition ${
                        pt.dayIndex === forecastResult.elapsedDays ? 'bg-teal-50/45' : ''
                      }`}
                    >
                      <td className="py-2.5 px-5 font-semibold text-zinc-900 tabular-nums">
                        Ngày {pt.dayIndex}
                        {pt.dayIndex === forecastResult.elapsedDays ? ' · Hiện tại' : ''}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-600">
                        {pt.linearCumulative.toLocaleString('vi-VN')} ₫
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                          overComposite ? 'text-rose-600' : 'text-teal-800'
                        }`}
                      >
                        {pt.compositeCumulative.toLocaleString('vi-VN')} ₫
                      </td>
                      <td
                        className={`py-2.5 px-5 text-right font-mono tabular-nums ${
                          overComposite ? 'text-rose-600 font-bold' : 'text-zinc-500'
                        }`}
                      >
                        {pt.budgetLimit > 0 ? `${ratio}%` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
