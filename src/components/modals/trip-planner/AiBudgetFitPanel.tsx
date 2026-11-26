import React from 'react';
import { AlertTriangle, CheckCircle2, Trash2 } from 'lucide-react';
import type { BudgetAssessmentSummary } from './aiPlannerHelpers';
import type { BudgetCutOptimizationResult } from '../../../utils/trip/budgetOptimizer';

interface AiBudgetFitPanelProps {
  budgetEvaluation: BudgetAssessmentSummary;
  minLossBudgetCut?: BudgetCutOptimizationResult | null;
  aiBudgetSummary?: string;
  onToggleActivitySelected: (dayIndex: number, activityId: string) => void;
  onApplyMinLossBudgetCut?: () => void;
  onRaiseBudgetToRecommended: () => void;
}

export const AiBudgetFitPanel: React.FC<AiBudgetFitPanelProps> = ({
  budgetEvaluation,
  minLossBudgetCut,
  aiBudgetSummary,
  onToggleActivitySelected,
  onApplyMinLossBudgetCut,
  onRaiseBudgetToRecommended,
}) => {
  const isExceeded = budgetEvaluation.status === 'exceeded';
  const isTight = budgetEvaluation.status === 'tight';
  const isUnknown = budgetEvaluation.status === 'unknown';

  const containerStyle = isExceeded
    ? 'bg-rose-50/70 border-rose-200'
    : isTight
      ? 'bg-amber-50/70 border-amber-200'
      : isUnknown
        ? 'bg-zinc-50 border-zinc-200'
        : 'bg-emerald-50/60 border-emerald-200';

  const barPercent =
    budgetEvaluation.targetBudgetVnd > 0
      ? Math.min(100, Math.max(4, budgetEvaluation.percentUsed))
      : 0;

  const barColor = isExceeded
    ? 'bg-rose-600'
    : isTight
      ? 'bg-amber-500'
      : 'bg-emerald-600';

  return (
    <div className={`p-3.5 rounded-xl border ${containerStyle} space-y-2.5`}>
      {/* Trạng thái vượt / đủ ngân sách */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isExceeded ? (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          ) : isTight ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          )}
          <span
            className={`text-xs font-bold ${
              isExceeded
                ? 'text-rose-800'
                : isTight
                  ? 'text-amber-800'
                  : isUnknown
                    ? 'text-zinc-800'
                    : 'text-emerald-800'
            }`}
          >
            Ngân sách ban đầu: {budgetEvaluation.label}
          </span>
        </div>

        {budgetEvaluation.targetBudgetVnd > 0 && (
          <span
            className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
              isExceeded ? 'text-rose-700' : isTight ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {budgetEvaluation.percentUsed}%
          </span>
        )}
      </div>

      {/* Thanh tiến độ sử dụng ngân sách */}
      {budgetEvaluation.targetBudgetVnd > 0 && (
        <div className="w-full h-1.5 rounded-full bg-white/90 border border-zinc-200/70 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
            style={{ width: `${barPercent}%` }}
          />
        </div>
      )}

      {/* 3 số liệu đối chiếu thẳng hàng */}
      <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-xs bg-white px-3 py-2 rounded-lg border border-zinc-200/80">
        <div>
          <span className="text-[10px] text-zinc-500 block font-sans">Ban đầu</span>
          <strong className="text-zinc-900">
            {budgetEvaluation.targetBudgetVnd > 0
              ? `${budgetEvaluation.targetBudgetVnd.toLocaleString('vi-VN')} ₫`
              : 'Chưa đặt'}
          </strong>
        </div>
        <div>
          <span className="text-[10px] text-zinc-500 block font-sans">Đang chọn</span>
          <strong className="text-teal-800">
            {budgetEvaluation.estimatedTotalVnd.toLocaleString('vi-VN')} ₫
          </strong>
        </div>
        <div>
          <span className="text-[10px] text-zinc-500 block font-sans">
            {budgetEvaluation.diffVnd < 0 ? 'Đang vượt' : 'Còn dư'}
          </span>
          <strong className={budgetEvaluation.diffVnd < 0 ? 'text-rose-700' : 'text-emerald-700'}>
            {budgetEvaluation.targetBudgetVnd > 0
              ? `${budgetEvaluation.diffVnd < 0 ? '+' : ''}${Math.abs(budgetEvaluation.diffVnd).toLocaleString('vi-VN')} ₫`
              : '—'}
          </strong>
        </div>
      </div>

      {/* Diễn giải & 5 hạng mục chi */}
      <div className="space-y-1">
        <p className="text-[11px] font-medium text-zinc-800 leading-snug">
          {budgetEvaluation.summary}
        </p>
        <p className="text-[11px] text-zinc-600 leading-snug">{budgetEvaluation.advice}</p>
        {aiBudgetSummary && (
          <p className="text-[10px] text-zinc-500 leading-snug">Nhận định thêm: {aiBudgetSummary}</p>
        )}
      </div>

      <div className="pt-1.5 border-t border-zinc-200/70 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-zinc-700 font-mono tabular-nums">
        <span>
          Xe: <strong>{budgetEvaluation.categoryBreakdown.transport.toLocaleString('vi-VN')} ₫</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Lưu trú: <strong>{budgetEvaluation.categoryBreakdown.hotel.toLocaleString('vi-VN')} ₫</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Ăn: <strong>{budgetEvaluation.categoryBreakdown.meal.toLocaleString('vi-VN')} ₫</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Chơi:{' '}
          <strong>{budgetEvaluation.categoryBreakdown.sightseeing.toLocaleString('vi-VN')} ₫</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Dự phòng:{' '}
          <strong>{budgetEvaluation.categoryBreakdown.contingency.toLocaleString('vi-VN')} ₫</strong>
        </span>
      </div>

      {/* Thao tác cắt giảm / nâng hạn mức khi vượt ngân sách */}
      {isExceeded && (
        <div className="pt-1 flex flex-wrap items-center gap-1.5">
          {minLossBudgetCut &&
          minLossBudgetCut.optimalPlan.selectedItems.length > 0 &&
          onApplyMinLossBudgetCut ? (
            <button
              type="button"
              onClick={onApplyMinLossBudgetCut}
              className="h-8 px-2.5 rounded-lg bg-white hover:bg-rose-100 text-rose-700 border border-rose-300 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer font-mono tabular-nums"
              title={minLossBudgetCut.optimalPlan.selectedItems.map((i) => i.title).join(', ')}
            >
              <Trash2 className="w-3 h-3 shrink-0" />
              <span className="font-sans">
                Cắt tối ưu {minLossBudgetCut.optimalPlan.selectedItems.length} mục (-
                {minLossBudgetCut.optimalPlan.totalSavedVnd.toLocaleString('vi-VN')} ₫ · giữ{' '}
                {minLossBudgetCut.optimalPlan.preservedUtilityPercent}%)
              </span>
            </button>
          ) : (
            budgetEvaluation.topCostDrivers[0] && (
              <button
                type="button"
                onClick={() =>
                  onToggleActivitySelected(
                    budgetEvaluation.topCostDrivers[0].dayIndex,
                    budgetEvaluation.topCostDrivers[0].id,
                  )
                }
                className="h-8 px-2.5 rounded-lg bg-white hover:bg-rose-100 text-rose-700 border border-rose-300 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Bỏ &ldquo;{budgetEvaluation.topCostDrivers[0].title}&rdquo;</span>
              </button>
            )
          )}

          <button
            type="button"
            onClick={onRaiseBudgetToRecommended}
            className="h-8 px-2.5 rounded-lg bg-[#142423] hover:bg-[#192B29] text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer font-mono tabular-nums"
          >
            Nâng lên {budgetEvaluation.recommendedBudgetVnd.toLocaleString('vi-VN')} ₫
          </button>
        </div>
      )}
    </div>
  );
};
