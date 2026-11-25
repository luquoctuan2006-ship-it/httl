import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  Check,
  Scissors,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import type { TripData } from '../../../types/travel';
import { computeTripBudgetSummaryFields, type BudgetCategoryId } from '../../../utils/trip/budgetAlerts';
import {
  DEFAULT_CATEGORY_PRIORITY_WEIGHTS,
  forecastTripSpending,
  optimizeCategoryAllocations,
  solveMinimumLossBudgetCut,
  type CategoryPriorityWeights,
} from '../../../utils/trip/budgetOptimizer';

interface BudgetOptimizationPanelProps {
  trip: TripData;
  onApplyTripUpdate?: (updatedTrip: TripData) => void | boolean | Promise<void | boolean>;
  isAdmin?: boolean;
}

type OptimizerTab = 'allocate' | 'cut' | 'forecast';

export const BudgetOptimizationPanel: React.FC<BudgetOptimizationPanelProps> = ({
  trip,
  onApplyTripUpdate,
}) => {
  const [activeTab, setActiveTab] = useState<OptimizerTab>('allocate');
  const [weights, setWeights] = useState<CategoryPriorityWeights>(() => ({
    ...DEFAULT_CATEGORY_PRIORITY_WEIGHTS,
  }));
  const [isApplyingAlloc, setIsApplyingAlloc] = useState(false);
  const [isApplyingCut, setIsApplyingCut] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const allocResult = useMemo(
    () => optimizeCategoryAllocations(trip, weights),
    [trip, weights],
  );
  const cutResult = useMemo(
    () => solveMinimumLossBudgetCut(trip),
    [trip],
  );
  const forecastResult = useMemo(
    () => forecastTripSpending(trip),
    [trip],
  );

  const handleWeightChange = (id: BudgetCategoryId, value: number) => {
    setWeights((prev) => ({
      ...prev,
      [id]: Math.max(1, Math.min(5, Math.round(value))),
    }));
  };

  const handleApplyOptimalAllocations = async () => {
    if (!onApplyTripUpdate || isApplyingAlloc || allocResult.totalBudget <= 0) return;
    setIsApplyingAlloc(true);
    setActionNotice(null);
    try {
      const updatedTrip: TripData = {
        ...trip,
        customCategoryAllocations: { ...allocResult.optimalAllocations },
      };
      await onApplyTripUpdate(updatedTrip);
      setActionNotice('Đã áp dụng phân bổ ngân sách tối ưu vào 5 hạng mục.');
    } finally {
      setIsApplyingAlloc(false);
    }
  };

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
        `Đã chuyển ${cutIds.size} hoạt động sang Chờ duyệt, cắt giảm ${cutResult.optimalPlan.totalSavedVnd.toLocaleString('vi-VN')} ₫ với mức thiệt hại trải nghiệm tối thiểu.`,
      );
    } finally {
      setIsApplyingCut(false);
    }
  };

  return (
    <div className="bg-white text-neutral-900 rounded-xl border border-neutral-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-neutral-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-neutral-950">
            Tối ưu hóa &amp; Dự báo Ngân sách
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            Phân bổ KKT theo độ ưu tiên · Cắt giảm 0-1 Knapsack tối thiểu thiệt hại · Dự báo tốc độ tiêu 2 mô hình
          </p>
        </div>

        <div className="inline-flex items-center rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 gap-0.5 self-start lg:self-auto">
          {(
            [
              { id: 'allocate', label: 'Phân bổ tối ưu', icon: Sliders },
              {
                id: 'cut',
                label: cutResult.isOverBudget
                  ? `Cắt giảm (${cutResult.optimalPlan.selectedItems.length})`
                  : 'Cắt giảm chi phí',
                icon: Scissors,
              },
              { id: 'forecast', label: 'Dự báo & Cảnh báo', icon: TrendingUp },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setActionNotice(null);
                }}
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

      {actionNotice && (
        <div className="mx-5 mt-4 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-900 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Check className="w-4 h-4 text-blue-600 shrink-0" />
            <span>{actionNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-blue-700 hover:underline cursor-pointer shrink-0"
          >
            Đóng
          </button>
        </div>
      )}

      <div className="p-5 text-xs">
        {activeTab === 'allocate' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-lg border border-neutral-200 bg-neutral-50/70">
                <div className="text-[11px] text-neutral-500">Hài lòng tỷ lệ cố định (28/35/22/10/5)</div>
                <div className="text-lg font-bold font-mono tabular-nums text-neutral-800 mt-0.5">
                  {allocResult.fixedSatisfactionScore.toFixed(2)} đ
                </div>
                <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                  {allocResult.fixedDeficitCategories} hạng mục thiếu hụt so với thực chi
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-blue-200 bg-blue-50/50">
                <div className="text-[11px] text-blue-800 font-medium">Hài lòng phân bổ tối ưu (KKT)</div>
                <div className="text-lg font-bold font-mono tabular-nums text-blue-700 mt-0.5">
                  {allocResult.optimalSatisfactionScore.toFixed(2)} đ
                </div>
                <div className="text-[11px] text-blue-800 mt-0.5 tabular-nums">
                  {allocResult.satisfactionGainPercent >= 0 ? '+' : ''}
                  {allocResult.satisfactionGainPercent}% hiệu dụng · {allocResult.optimalDeficitCategories} mục thiếu hụt
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-neutral-200 bg-white flex flex-col justify-between gap-2">
                <div className="text-[11px] text-neutral-500">
                  Khớp sàn chi đã cam kết ({allocResult.totalCommittedSpent.toLocaleString('vi-VN')} ₫) · {allocResult.runtimeMs} ms
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!onApplyTripUpdate || isApplyingAlloc || allocResult.totalBudget <= 0}
                    onClick={() => void handleApplyOptimalAllocations()}
                    className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-xs transition cursor-pointer whitespace-nowrap"
                  >
                    {isApplyingAlloc ? 'Đang áp dụng...' : 'Áp dụng phân bổ tối ưu'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeights({ ...DEFAULT_CATEGORY_PRIORITY_WEIGHTS })}
                    className="h-8 px-2.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-semibold text-xs transition cursor-pointer whitespace-nowrap"
                  >
                    Đặt lại
                  </button>
                </div>
              </div>
            </div>

            {allocResult.floorInfeasibleOverBudget && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-[11px] font-semibold text-red-800">
                Tổng chi cam kết ({allocResult.totalCommittedSpent.toLocaleString('vi-VN')} ₫) đang vượt tổng ngân sách ({allocResult.totalBudget.toLocaleString('vi-VN')} ₫); bộ giải tự động co giãn sàn theo tỷ lệ khả dụng.
              </div>
            )}

            <div className="overflow-x-auto border border-neutral-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] text-neutral-500">
                    <th className="py-2.5 px-3 font-semibold">Hạng mục</th>
                    <th className="py-2.5 px-3 font-semibold">Ưu tiên (1–5)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Đã chi / Cam kết</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Cố định (%)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Đề xuất tối ưu</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Chênh lệch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {allocResult.rows.map((row) => (
                    <tr key={row.id} className="hover:bg-neutral-50/70">
                      <td className="py-2.5 px-3 font-semibold text-neutral-900">
                        {row.shortName}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            min={1}
                            max={5}
                            step={1}
                            aria-label={`Ưu tiên ${row.shortName}`}
                            value={row.priorityWeight}
                            onChange={(e) => handleWeightChange(row.id, Number(e.target.value))}
                            className="w-20 accent-blue-600 cursor-pointer"
                          />
                          <span className="font-mono font-bold text-neutral-800 w-4 tabular-nums">
                            {row.priorityWeight}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-700">
                        {row.spent.toLocaleString('vi-VN')} ₫
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-500">
                        {row.fixedAllocated.toLocaleString('vi-VN')} ₫
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-blue-700">
                        {row.optimalAllocated.toLocaleString('vi-VN')} ₫
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                          row.deltaFromFixed > 0
                            ? 'text-blue-700'
                            : row.deltaFromFixed < 0
                              ? 'text-red-600'
                              : 'text-neutral-400'
                        }`}
                      >
                        {row.deltaFromFixed > 0 ? '+' : ''}
                        {row.deltaFromFixed.toLocaleString('vi-VN')} ₫
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'cut' && (
          <div className="space-y-4">
            {!cutResult.isOverBudget ? (
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-neutral-700">
                <div className="font-bold text-neutral-950">Ngân sách hiện đang nằm trong hạn mức</div>
                <p className="mt-1 text-neutral-500 tabular-nums">
                  Tổng chi hiện tại {cutResult.currentSpentBudget.toLocaleString('vi-VN')} ₫ / {cutResult.totalBudget.toLocaleString('vi-VN')} ₫. Bộ giải cắt giảm 0-1 Knapsack sẽ tự động kích hoạt đề xuất ngay khi chi phí dự kiến hoặc hóa đơn vượt hạn mức.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-lg border border-blue-200 bg-blue-50/50 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-blue-950">
                        Phương án Tối ưu (0-1 Knapsack / B&amp;B)
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-blue-700 tabular-nums">
                        {cutResult.runtimeMs} ms
                      </span>
                    </div>
                    <div className="text-neutral-700 tabular-nums">
                      Cắt giảm <strong className="font-mono text-blue-700">{cutResult.optimalPlan.totalSavedVnd.toLocaleString('vi-VN')} ₫</strong> ({cutResult.optimalPlan.selectedItems.length} hoạt động) · Bảo toàn <strong className="font-mono">{cutResult.optimalPlan.preservedUtilityPercent}%</strong> giá trị trải nghiệm
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg border border-neutral-200 bg-neutral-50 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-neutral-800">
                        Đối chiếu Tham lam (Bỏ đắt nhất trước)
                      </span>
                      <span className="font-mono text-[11px] text-neutral-500 tabular-nums">
                        Mất {cutResult.greedyBaseline.totalUtilityLost} đ
                      </span>
                    </div>
                    <div className="text-neutral-600 tabular-nums">
                      Cắt giảm <strong className="font-mono">{cutResult.greedyBaseline.totalSavedVnd.toLocaleString('vi-VN')} ₫</strong> ({cutResult.greedyBaseline.selectedItems.length} hoạt động) · Bảo toàn <strong className="font-mono">{cutResult.greedyBaseline.preservedUtilityPercent}%</strong> giá trị
                      {cutResult.utilitySavedVsGreedy > 0 && (
                        <span className="text-blue-700 font-semibold">
                          {' '}· Tối ưu giữ lại +{cutResult.utilitySavedVsGreedy} điểm (+{cutResult.preservedGainPercentPoints}%)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {cutResult.optimalPlan.selectedItems.length === 0 ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-red-800 font-medium">
                    Không còn hoạt động chưa hoàn tất nào có chi phí dương để tạm hoãn (chi phí vượt chủ yếu đến từ hóa đơn thực tế hoặc mục đã hoàn tất).
                  </div>
                ) : (
                  <div className="border border-neutral-200 rounded-lg overflow-hidden">
                    <div className="px-4 py-2.5 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-neutral-800 tabular-nums">
                        Đề xuất chuyển {cutResult.optimalPlan.selectedItems.length} mục sang Chờ duyệt (cần giảm {cutResult.overBudgetAmount.toLocaleString('vi-VN')} ₫)
                      </span>
                      <button
                        type="button"
                        disabled={!onApplyTripUpdate || isApplyingCut}
                        onClick={() => void handleApplyMinimumLossCut()}
                        className="h-8 px-3 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold text-xs transition cursor-pointer whitespace-nowrap"
                      >
                        {isApplyingCut ? 'Đang áp dụng...' : 'Áp dụng cắt giảm đề xuất'}
                      </button>
                    </div>
                    <div className="divide-y divide-neutral-100">
                      {cutResult.optimalPlan.selectedItems.map((item) => (
                        <div key={item.activityId} className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-neutral-900 truncate">
                              Ngày {item.dayIndex} · {item.title}
                            </div>
                            <div className="text-[11px] text-neutral-500 truncate">
                              {item.location} · Điểm giá trị: {item.utilityScore}
                              {item.highlight ? ' · Điểm nhấn' : ''}
                            </div>
                          </div>
                          <div className="font-mono font-bold text-red-600 shrink-0 tabular-nums flex items-center gap-1">
                            <ArrowDownRight className="w-3.5 h-3.5" />
                            -{item.cost.toLocaleString('vi-VN')} ₫
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'forecast' && (
          <div className="space-y-4">
            <div
              className={`rounded-lg border px-4 py-3 flex items-start gap-2.5 ${
                forecastResult.earlyWarningLevel === 'critical'
                  ? 'border-red-300 bg-red-50 text-red-950'
                  : forecastResult.earlyWarningLevel === 'watch'
                    ? 'border-neutral-900 bg-neutral-950 text-neutral-100'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-900'
              }`}
            >
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  forecastResult.earlyWarningLevel === 'critical'
                    ? 'text-red-600'
                    : forecastResult.earlyWarningLevel === 'watch'
                      ? 'text-red-400'
                      : 'text-blue-600'
                }`}
              />
              <div>
                <div className="font-bold">{forecastResult.earlyWarningHeadline}</div>
                <p className="text-[11px] mt-0.5 opacity-90">{forecastResult.earlyWarningDetails}</p>
                {forecastResult.hotspotCategory && (
                  <p className="text-[11px] mt-1 font-semibold tabular-nums">
                    Hạng mục áp lực cao nhất: {forecastResult.hotspotCategory.shortName} (dự báo {forecastResult.hotspotCategory.projectedRatioPercent}% hạn mức mục).
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[forecastResult.linearModel, forecastResult.compositeModel].map((m) => (
                <div
                  key={m.id}
                  className={`p-3.5 rounded-lg border space-y-1.5 ${
                    m.id === 'composite' ? 'border-blue-200 bg-blue-50/40' : 'border-neutral-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-neutral-950">{m.label}</span>
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        m.warningLevel === 'critical'
                          ? 'text-red-600'
                          : m.warningLevel === 'watch'
                            ? 'text-neutral-900'
                            : 'text-blue-700'
                      }`}
                    >
                      {m.projectedPercentUsed}% dự toán
                    </span>
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-neutral-950">
                    {m.projectedTotal.toLocaleString('vi-VN')} ₫
                  </div>
                  <div className="text-[11px] text-neutral-600 tabular-nums">
                    Nhịp chi/ngày: <strong className="font-mono">{m.dailyBurnRate.toLocaleString('vi-VN')} ₫</strong>
                    {' · '}
                    {m.projectedDelta > 0 ? (
                      <span className="text-red-600 font-semibold">
                        Dự kiến vượt +{m.projectedDelta.toLocaleString('vi-VN')} ₫
                      </span>
                    ) : (
                      <span className="text-blue-700 font-semibold">
                        Dự kiến dư {Math.abs(m.projectedDelta).toLocaleString('vi-VN')} ₫
                      </span>
                    )}
                    {m.projectedOverrunDay ? ` · Vượt từ Ngày ${m.projectedOverrunDay}` : ''}
                  </div>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto border border-neutral-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] text-neutral-500">
                    <th className="py-2 px-3 font-semibold">Ngày</th>
                    <th className="py-2 px-3 font-semibold text-right">Ngoại suy tuyến tính</th>
                    <th className="py-2 px-3 font-semibold text-right">Tổng hợp nhịp độ ({forecastResult.paceMultiplier}x)</th>
                    <th className="py-2 px-3 font-semibold text-right">So với hạn mức tổng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {forecastResult.daySeries.map((pt) => {
                    const overComposite = pt.budgetLimit > 0 && pt.compositeCumulative > pt.budgetLimit;
                    const ratio = pt.budgetLimit > 0 ? Math.round((pt.compositeCumulative / pt.budgetLimit) * 100) : 0;
                    return (
                      <tr key={pt.dayIndex} className={pt.dayIndex === forecastResult.elapsedDays ? 'bg-blue-50/50' : ''}>
                        <td className="py-2 px-3 font-semibold text-neutral-900 tabular-nums">
                          Ngày {pt.dayIndex}
                          {pt.dayIndex === forecastResult.elapsedDays ? ' · Hiện tại' : ''}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-neutral-600">
                          {pt.linearCumulative.toLocaleString('vi-VN')} ₫
                        </td>
                        <td className={`py-2 px-3 text-right font-mono tabular-nums font-bold ${overComposite ? 'text-red-600' : 'text-blue-700'}`}>
                          {pt.compositeCumulative.toLocaleString('vi-VN')} ₫
                        </td>
                        <td className={`py-2 px-3 text-right font-mono tabular-nums ${overComposite ? 'text-red-600 font-bold' : 'text-neutral-500'}`}>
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
    </div>
  );
};
