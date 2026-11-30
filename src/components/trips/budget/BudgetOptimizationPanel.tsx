import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  Check,
  PieChart,
  Scissors,
  TrendingUp,
} from 'lucide-react';
import type { TripData } from '../../../types/travel';
import { computeTripBudgetSummaryFields, resolveCategoryAllocations } from '../../../utils/trip/budgetAlerts';
import {
  forecastTripSpending,
  optimizeCategoryAllocations,
  solveMinimumLossBudgetCut,
  type BudgetCutOptimizationResult,
  type TripSpendingForecastResult,
} from '../../../utils/trip/budgetOptimizer';

export type OptimizerTab = 'forecast' | 'allocation' | 'cut';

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
  const [isApplyingAllocation, setIsApplyingAllocation] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const cutResult = useMemo(
    () => cutProp ?? solveMinimumLossBudgetCut(trip),
    [cutProp, trip],
  );
  const forecastResult = useMemo(
    () => forecastProp ?? forecastTripSpending(trip),
    [forecastProp, trip],
  );
  const allocationResult = useMemo(() => optimizeCategoryAllocations(trip), [trip]);
  const currentAllocations = useMemo(() => resolveCategoryAllocations(trip), [trip]);

  useEffect(() => {
    if (requestedTab) {
      setActiveTab(requestedTab);
      setActionNotice(null);
      setActionError(null);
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
    setActionError(null);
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
      const saved = await onApplyTripUpdate(updatedTrip);
      if (saved === false) {
        setActionError('Chưa xác nhận được việc đồng bộ phương án cắt giảm. Hãy kiểm tra thông báo lưu chuyến đi trước khi thử lại.');
        return;
      }
      setActionNotice(
        `Đã chuyển ${cutIds.size} hoạt động sang Chờ duyệt, cắt giảm ${cutResult.optimalPlan.totalSavedVnd.toLocaleString('vi-VN')} ₫ với mức ảnh hưởng trải nghiệm tối thiểu.`,
      );
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Không thể áp dụng phương án cắt giảm.');
    } finally {
      setIsApplyingCut(false);
    }
  };

  const handleApplyOptimalAllocation = async () => {
    if (
      !onApplyTripUpdate ||
      isApplyingAllocation ||
      allocationResult.totalBudget <= 0 ||
      allocationResult.floorInfeasibleOverBudget
    ) {
      return;
    }

    setIsApplyingAllocation(true);
    setActionNotice(null);
    setActionError(null);
    try {
      const draftTrip: TripData = {
        ...trip,
        customCategoryAllocations: allocationResult.optimalAllocations,
      };
      const updatedTrip: TripData = {
        ...draftTrip,
        ...computeTripBudgetSummaryFields(draftTrip),
      };
      const saved = await onApplyTripUpdate(updatedTrip);
      if (saved === false) {
        setActionError('Chưa xác nhận được việc đồng bộ phân bổ mới. Hãy kiểm tra thông báo lưu chuyến đi trước khi thử lại.');
        return;
      }
      setActionNotice('Đã áp dụng phân bổ tối ưu cho 5 hạng mục.');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Không thể lưu phân bổ tối ưu.');
    } finally {
      setIsApplyingAllocation(false);
    }
  };

  const optimizerTabs: Array<{ id: OptimizerTab; label: string; icon: typeof TrendingUp }> = [
    { id: 'forecast', label: 'Dự báo & Cảnh báo', icon: TrendingUp },
    { id: 'allocation', label: 'Tối ưu phân bổ', icon: PieChart },
    ...(cutResult.isOverBudget
      ? [{ id: 'cut' as const, label: `Gợi ý cắt giảm (${cutResult.optimalPlan.selectedItems.length})`, icon: Scissors }]
      : []),
  ];

  return (
    <div className="bg-white text-[#2F3437] rounded-xl border border-[#E6E4DF] overflow-hidden">
      {/* Header + Sub-tabs */}
      <div className="px-5 py-3.5 border-b border-[#E6E4DF] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#2F3437]">
            Dự báo &amp; Tối ưu ngân sách
          </h3>
          <p className="text-xs text-zinc-500 mt-0.5">
            {effectiveTab === 'allocation'
              ? 'So sánh phân bổ hiện tại với phương án đề xuất dựa trên chi phí và mức ưu tiên'
              : effectiveTab === 'cut'
                ? 'Chọn phương án giảm mức vượt ngân sách với ảnh hưởng trải nghiệm thấp nhất'
                : 'Theo dõi tốc độ chi tiêu theo ngày và phát hiện sớm nguy cơ vượt hạn mức'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Công cụ tối ưu ngân sách"
          className="inline-flex items-center rounded-lg border border-[#E6E4DF] bg-[#F7F6F3] p-0.5 gap-0.5 self-start lg:self-auto flex-wrap"
        >
          {optimizerTabs.map((tab) => {
            const Icon = tab.icon;
            const active = effectiveTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(tab.id);
                  setActionNotice(null);
                  setActionError(null);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1F6E58] text-white'
                    : 'text-zinc-600 hover:text-[#2F3437] hover:bg-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {actionError && (
        <div role="alert" className="px-5 py-2.5 border-b border-rose-200 bg-rose-50 text-xs font-semibold text-rose-800">
          {actionError}
        </div>
      )}
      {actionNotice && (
        <div role="status" className="px-5 py-2.5 border-b border-[#CBE4DA] bg-[#EBF5F1] text-xs font-semibold text-[#1F6E58] flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Check className="w-4 h-4 text-[#1F6E58] shrink-0" />
            <span>{actionNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-[#1F6E58] hover:underline cursor-pointer shrink-0"
          >
            Đóng
          </button>
        </div>
      )}

      {effectiveTab === 'allocation' && (
        <div className="text-xs">
          <div className="px-5 py-4 border-b border-[#E6E4DF] bg-[#F7F6F3]/60">
            <h4 className="font-bold text-sm text-[#2F3437]">Đề xuất phân bổ theo chi phí và mức ưu tiên</h4>
            <p className="mt-1 text-zinc-600 leading-relaxed">
              Giữ tổng phân bổ bằng ngân sách tour, ưu tiên đủ hạn mức cho chi phí hiện có và duy trì quỹ dự phòng khi còn ngân sách.
              Đây là đề xuất; chưa thay đổi dữ liệu cho đến khi bạn áp dụng.
            </p>
          </div>

          {allocationResult.floorInfeasibleOverBudget && (
            <div role="alert" className="px-5 py-3 border-b border-rose-200 bg-rose-50 text-rose-800 font-semibold">
              Chi phí đã ghi nhận và dự kiến đang vượt tổng ngân sách. Không thể phân bổ đủ cho mọi hạng mục; hãy giảm chi phí hoặc tăng ngân sách trước.
            </div>
          )}
          {allocationResult.totalBudget <= 0 && (
            <div className="px-5 py-3 border-b border-amber-200 bg-amber-50 text-amber-900 font-semibold">
              Cần đặt tổng ngân sách lớn hơn 0 trước khi tối ưu phân bổ.
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F6F3] border-b border-[#E6E4DF] text-[11px] text-zinc-500">
                  <th className="py-2.5 px-5 font-semibold">Hạng mục</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Chi phí</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Đang phân bổ</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Đề xuất</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Điều chỉnh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EFEA]">
                {allocationResult.rows.map((row) => {
                  const current = currentAllocations[row.id];
                  const delta = row.optimalAllocated - current;
                  return (
                    <tr key={row.id} className="hover:bg-[#FAF9F7]">
                      <td className="py-3 px-5 font-semibold text-[#2F3437]">
                        {row.shortName}
                        <div className="mt-0.5 text-[10px] font-normal text-zinc-500">
                          Ưu tiên {row.priorityWeight}/5
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-600">
                        {row.spent.toLocaleString('vi-VN')} ₫
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-600">
                        {current.toLocaleString('vi-VN')} ₫
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#1F6E58]">
                        {row.optimalAllocated.toLocaleString('vi-VN')} ₫
                      </td>
                      <td className={`py-3 px-5 text-right font-mono tabular-nums font-semibold ${delta > 0 ? 'text-emerald-700' : delta < 0 ? 'text-amber-700' : 'text-zinc-500'}`}>
                        {delta > 0 ? '+' : ''}{delta.toLocaleString('vi-VN')} ₫
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-[#E6E4DF] bg-[#F7F6F3] font-bold">
                  <td className="py-3 px-5">Tổng</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {allocationResult.totalCommittedSpent.toLocaleString('vi-VN')} ₫
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {Object.values(currentAllocations).reduce((sum, value) => sum + value, 0).toLocaleString('vi-VN')} ₫
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1F6E58]">
                    {Object.values(allocationResult.optimalAllocations).reduce((sum, value) => sum + value, 0).toLocaleString('vi-VN')} ₫
                  </td>
                  <td className="py-3 px-5 text-right text-zinc-500">Tổng ngân sách</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="px-5 py-3 border-t border-[#E6E4DF] flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-zinc-500">
              Mức ưu tiên mặc định theo hạng mục; chênh lệch âm nghĩa là giảm hạn mức so với hiện tại.
            </p>
            <button
              type="button"
              disabled={
                !onApplyTripUpdate ||
                isApplyingAllocation ||
                allocationResult.totalBudget <= 0 ||
                allocationResult.floorInfeasibleOverBudget
              }
              onClick={() => void handleApplyOptimalAllocation()}
              className="h-8 px-3.5 rounded-md bg-[#1F6E58] hover:bg-[#185745] disabled:opacity-50 text-white font-semibold text-xs transition cursor-pointer"
            >
              {isApplyingAllocation ? 'Đang áp dụng...' : 'Áp dụng phân bổ đề xuất'}
            </button>
          </div>
        </div>
      )}

      {/* Tab: Minimum-Loss Budget Cut */}
      {effectiveTab === 'cut' && cutResult.isOverBudget && (
        <div className="text-xs">
          {/* Flat 2-column comparison strip separated by hairline divider */}
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#E6E4DF] border-b border-[#E6E4DF]">
            <div className="px-5 py-4 bg-[#EBF5F1]/60 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#1F6E58]">Phương án tối ưu</span>
                <span className="font-mono text-[11px] font-semibold text-[#1F6E58] tabular-nums">
                  Mất {cutResult.optimalPlan.totalUtilityLost} điểm
                </span>
              </div>
              <div className="text-zinc-700 tabular-nums">
                Cắt giảm{' '}
                <strong className="font-mono text-[#1F6E58]">
                  {cutResult.optimalPlan.totalSavedVnd.toLocaleString('vi-VN')} ₫
                </strong>{' '}
                ({cutResult.optimalPlan.selectedItems.length} hoạt động) · Bảo toàn{' '}
                <strong className="font-mono">{cutResult.optimalPlan.preservedUtilityPercent}%</strong> giá trị trải nghiệm
              </div>
            </div>

            <div className="px-5 py-4 bg-[#F7F6F3] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#2F3437]">So với cách bỏ mục đắt nhất</span>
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
                  <span className="text-[#1F6E58] font-semibold">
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
              <div className="px-5 py-3 bg-[#F7F6F3] border-b border-[#E6E4DF] flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#2F3437] tabular-nums">
                  Đề xuất chuyển {cutResult.optimalPlan.selectedItems.length} mục sang Chờ duyệt (cần giảm{' '}
                  <strong className="font-mono">{cutResult.overBudgetAmount.toLocaleString('vi-VN')} ₫</strong>)
                </span>
                <button
                  type="button"
                  disabled={!onApplyTripUpdate || isApplyingCut}
                  onClick={() => void handleApplyMinimumLossCut()}
                  className="h-8 px-3.5 rounded-md bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold text-xs transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isApplyingCut ? 'Đang áp dụng...' : 'Áp dụng cắt giảm đề xuất'}
                </button>
              </div>
              <div className="divide-y divide-[#F0EFEA]">
                {cutResult.optimalPlan.selectedItems.map((item) => (
                  <div key={item.activityId} className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-[#FAF9F7] transition">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#2F3437] truncate">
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
                  : 'border-[#E6E4DF] bg-[#F7F6F3] text-[#2F3437]'
            }`}
          >
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                forecastResult.earlyWarningLevel === 'critical'
                  ? 'text-rose-600'
                  : forecastResult.earlyWarningLevel === 'watch'
                    ? 'text-amber-600'
                    : 'text-[#1F6E58]'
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
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#E6E4DF] border-b border-[#E6E4DF]">
            {[forecastResult.linearModel, forecastResult.compositeModel].map((m) => (
              <div
                key={m.id}
                className={`px-5 py-4 space-y-1.5 ${
                  m.id === 'composite' ? 'bg-[#EBF5F1]/45' : 'bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#2F3437]">{m.label}</span>
                  <span
                    className={`text-[11px] font-semibold font-mono tabular-nums ${
                      m.warningLevel === 'critical'
                        ? 'text-rose-600'
                        : m.warningLevel === 'watch'
                          ? 'text-amber-700'
                          : 'text-[#1F6E58]'
                    }`}
                  >
                    {m.projectedPercentUsed}% dự toán
                  </span>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#2F3437]">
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
                    <span className="text-[#1F6E58] font-semibold">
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
                <tr className="bg-[#F7F6F3] border-b border-[#E6E4DF] text-[11px] text-zinc-500">
                  <th className="py-2.5 px-5 font-semibold">Ngày</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Ngoại suy tuyến tính</th>
                  <th className="py-2.5 px-4 font-semibold text-right">
                    Tổng hợp nhịp độ ({forecastResult.paceMultiplier}x)
                  </th>
                  <th className="py-2.5 px-5 font-semibold text-right">So với hạn mức tổng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EFEA]">
                {forecastResult.daySeries.map((pt) => {
                  const overComposite = pt.budgetLimit > 0 && pt.compositeCumulative > pt.budgetLimit;
                  const ratio =
                    pt.budgetLimit > 0 ? Math.round((pt.compositeCumulative / pt.budgetLimit) * 100) : 0;
                  return (
                    <tr
                      key={pt.dayIndex}
                      className={`hover:bg-[#FAF9F7] transition ${
                        pt.dayIndex === forecastResult.elapsedDays ? 'bg-[#EBF5F1]/60' : ''
                      }`}
                    >
                      <td className="py-2.5 px-5 font-semibold text-[#2F3437] tabular-nums">
                        Ngày {pt.dayIndex}
                        {pt.dayIndex === forecastResult.elapsedDays ? ' · Hiện tại' : ''}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-600">
                        {pt.linearCumulative.toLocaleString('vi-VN')} ₫
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                          overComposite ? 'text-rose-600' : 'text-[#1F6E58]'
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
