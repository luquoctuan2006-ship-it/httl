import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Download,
  Plus,
  Printer,
  Scissors,
  Sliders,
} from 'lucide-react';
import type { TripData } from '../../../types/travel';
import type { BudgetCategory } from './types';

interface BudgetSummaryProps {
  trip: TripData;
  totalBudget: number;
  totalAllocatedSum: number;
  spentBudget: number;
  actualSpentBudget?: number;
  plannedCommittedBudget?: number;
  pendingApprovalBudget?: number;
  pendingApprovalCount?: number;
  remainingBudget: number;
  overBudgetAmount: number;
  rawPercentUsed: number;
  isOverTotalBudget: boolean;
  isNearTotalBudget: boolean;
  activityCount: number;
  invoiceCount: number;
  invoiceLimitReached?: boolean;
  cutCandidateCount?: number;
  handleExportCsv: () => void;
  setIsReportPreviewOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenEditBudget: () => void;
  openCreateInvoiceModal: () => void;
  onOpenCutOptimizer?: () => void;
  categories: BudgetCategory[];
}

export function BudgetSummary(props: BudgetSummaryProps) {
  const {
    trip,
    totalBudget,
    totalAllocatedSum,
    spentBudget,
    actualSpentBudget = 0,
    plannedCommittedBudget = 0,
    pendingApprovalBudget = 0,
    pendingApprovalCount = 0,
    remainingBudget,
    overBudgetAmount,
    rawPercentUsed,
    isOverTotalBudget,
    isNearTotalBudget,
    activityCount,
    invoiceCount,
    invoiceLimitReached = false,
    cutCandidateCount = 0,
    categories,
    handleExportCsv,
    setIsReportPreviewOpen,
    onOpenEditBudget,
    openCreateInvoiceModal,
    onOpenCutOptimizer,
  } = props;

  const overCategories = categories.filter((c) => c.level === 'over');
  const nearCategories = categories.filter((c) => c.level === 'near');
  const hasAnyOver = isOverTotalBudget || overCategories.length > 0;
  const hasAnyNear = !hasAnyOver && (isNearTotalBudget || nearCategories.length > 0);
  const allocationExceedsTotal = totalBudget > 0 && totalAllocatedSum > totalBudget;

  return (
    <div className="space-y-4">
      {/* Editorial Section Heading */}
      <div className="pb-3 border-b border-[#E6E4DF] flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-[#1F6E58] tracking-tight">
            4. Ngân sách &amp; Dự toán
          </h2>
          <p className="text-xs mt-0.5 text-[#9C6653] truncate">
            ↓ Tour {trip.code} · {activityCount} hoạt động · {invoiceCount} hóa đơn thực tế (tự khử trùng khi liên kết)
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md border border-[#E6E4DF] bg-white hover:bg-[#F7F6F3] text-[#2F3437] text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
            title="Tải xuống báo cáo chi tiêu định dạng CSV/Excel"
          >
            <Download className="w-3.5 h-3.5 text-[#1F6E58]" />
            <span>Xuất CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setIsReportPreviewOpen(true)}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md border border-[#E6E4DF] bg-white hover:bg-[#F7F6F3] text-[#2F3437] text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
            title="Xem trước & in báo cáo quyết toán chi tiêu"
          >
            <Printer className="w-3.5 h-3.5 text-zinc-500" />
            <span>Báo cáo / In</span>
          </button>

          <span aria-hidden="true" className="hidden sm:block w-px h-5 mx-0.5 bg-[#E6E4DF]" />

          <button
            type="button"
            onClick={openCreateInvoiceModal}
            title={invoiceLimitReached ? 'Chuyến đi đã đạt giới hạn 100 hóa đơn' : 'Ghi nhận hóa đơn mới'}
            className={`h-8 inline-flex items-center gap-1.5 px-3.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              invoiceLimitReached
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-[#1F6E58] hover:bg-[#185745] text-white'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{invoiceLimitReached ? 'Đã đủ 100 hóa đơn' : 'Ghi nhận hóa đơn'}</span>
          </button>
        </div>
      </div>

      {/* Overrun / Near-limit Alert Banner */}
      {(hasAnyOver || hasAnyNear || allocationExceedsTotal) && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
            hasAnyOver
              ? 'bg-rose-50/85 border-rose-200 text-rose-950'
              : 'bg-amber-50/85 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                hasAnyOver ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-700'
              }`}
            >
              {hasAnyOver ? <AlertCircle className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            </div>
            <div className="space-y-0.5 text-xs min-w-0">
              <div className="font-bold text-[13px]">
                {hasAnyOver
                  ? 'Cảnh báo vượt hạn mức ngân sách'
                  : hasAnyNear
                    ? 'Chi tiêu sắp chạm hạn mức (≥85%)'
                    : 'Phân bổ hạng mục vượt tổng dự toán'}
              </div>

              <p className="font-medium leading-relaxed text-xs opacity-90 tabular-nums">
                {isOverTotalBudget && (
                  <span>
                    Tổng chi vượt{' '}
                    <strong className="font-mono">+{overBudgetAmount.toLocaleString('vi-VN')} ₫</strong> ({rawPercentUsed}% dự toán).{' '}
                  </span>
                )}
                {!isOverTotalBudget && isNearTotalBudget && (
                  <span>
                    Tổng chi đã đạt <strong className="font-mono">{rawPercentUsed}%</strong> (còn{' '}
                    <strong className="font-mono">{remainingBudget.toLocaleString('vi-VN')} ₫</strong>).{' '}
                  </span>
                )}
                {overCategories.length > 0 && (
                  <span>
                    Mục vượt:{' '}
                    {overCategories.map((c, idx) => (
                      <span key={c.id} className="font-semibold">
                        {idx > 0 ? ', ' : ''}
                        {c.shortName} (+{c.overAmount.toLocaleString('vi-VN')} ₫)
                      </span>
                    ))}
                    .{' '}
                  </span>
                )}
                {nearCategories.length > 0 && (
                  <span>
                    Mục sắp chạm:{' '}
                    {nearCategories.map((c, idx) => (
                      <span key={c.id} className="font-semibold">
                        {idx > 0 ? ', ' : ''}
                        {c.shortName} ({c.rawPercent}%)
                      </span>
                    ))}
                    .{' '}
                  </span>
                )}
                {allocationExceedsTotal && (
                  <span>
                    Tổng 5 mục vượt ngân sách tour +{(totalAllocatedSum - totalBudget).toLocaleString('vi-VN')} ₫.
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {isOverTotalBudget && onOpenCutOptimizer && (
              <button
                type="button"
                onClick={onOpenCutOptimizer}
                className="h-8 px-3 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>
                  {cutCandidateCount > 0 ? `Gợi ý cắt (${cutCandidateCount} mục)` : 'Xem cắt giảm'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenEditBudget}
              className={`h-8 px-3 rounded-lg text-xs font-semibold border transition cursor-pointer whitespace-nowrap ${
                hasAnyOver
                  ? 'bg-white border-rose-300 text-rose-700 hover:bg-rose-100'
                  : 'bg-amber-600 border-amber-600 text-white hover:bg-amber-700'
              }`}
            >
              Điều chỉnh hạn mức
            </button>
          </div>
        </div>
      )}

      {/* Top 3 KPI stats - Compact & Aligned */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="px-4 py-3.5 rounded-xl bg-[#F7F6F3] text-[#2F3437] border border-[#E6E4DF] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-500">Tổng hạn mức ngân sách</span>
            <button
              type="button"
              onClick={onOpenEditBudget}
              className="text-xs text-[#1F6E58] hover:underline font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Chỉnh sửa
            </button>
          </div>
          <div className="text-xl sm:text-2xl font-bold text-[#2F3437] tracking-tight font-mono tabular-nums mt-1">
            {totalBudget.toLocaleString('vi-VN')} ₫
          </div>
          <span className="text-[11px] text-zinc-500 mt-1">
            {totalBudget > 0 ? `100% dự toán tour ${trip.code}` : `Chưa đặt dự toán cho tour ${trip.code}`}
          </span>
        </div>

        <div className="px-4 py-3.5 rounded-xl bg-white text-[#2F3437] border border-[#E6E4DF] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-500">Tổng chi dự kiến &amp; thực tế</span>
            <span
              className={`text-xs font-mono font-bold tabular-nums ${
                isOverTotalBudget ? 'text-rose-600' : isNearTotalBudget ? 'text-amber-700' : 'text-[#1F6E58]'
              }`}
            >
              {rawPercentUsed}%
            </span>
          </div>
          <div
            className={`text-xl sm:text-2xl font-bold tracking-tight font-mono tabular-nums mt-1 ${
              isOverTotalBudget
                ? 'text-rose-600'
                : isNearTotalBudget
                  ? 'text-amber-700'
                  : 'text-[#1F6E58]'
            }`}
          >
            {spentBudget.toLocaleString('vi-VN')} ₫
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 tabular-nums flex flex-wrap items-center gap-x-2">
            <span>
              Thực chi <strong className="font-mono text-[#2F3437]">{actualSpentBudget.toLocaleString('vi-VN')} ₫</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Dự kiến <strong className="font-mono text-[#2F3437]">{plannedCommittedBudget.toLocaleString('vi-VN')} ₫</strong>
            </span>
            {pendingApprovalCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 font-medium">
                  {pendingApprovalCount} Chờ duyệt ({pendingApprovalBudget.toLocaleString('vi-VN')} ₫)
                </span>
              </>
            )}
          </div>
        </div>

        <div
          className={`px-4 py-3.5 rounded-xl border flex flex-col justify-between ${
            isOverTotalBudget
              ? 'bg-rose-50/70 border-rose-200'
              : isNearTotalBudget
                ? 'bg-amber-50/70 border-amber-200'
                : 'bg-[#F7F6F3] text-[#2F3437] border-[#E6E4DF]'
          }`}
        >
          <span className="text-xs font-medium text-zinc-500">
            {isOverTotalBudget ? 'Vượt hạn mức ngân sách' : 'Dự toán còn lại'}
          </span>
          <div
            className={`text-xl sm:text-2xl font-bold tracking-tight font-mono tabular-nums mt-1 ${
              isOverTotalBudget
                ? 'text-rose-600'
                : isNearTotalBudget
                  ? 'text-amber-800'
                  : 'text-[#2F3437]'
            }`}
          >
            {isOverTotalBudget
              ? `+${overBudgetAmount.toLocaleString('vi-VN')} ₫`
              : `${remainingBudget.toLocaleString('vi-VN')} ₫`}
          </div>
          <span
            className={`text-[11px] font-medium mt-1 tabular-nums ${
              isOverTotalBudget
                ? 'text-rose-600'
                : isNearTotalBudget
                  ? 'text-amber-700'
                  : 'text-[#1F6E58]'
            }`}
          >
            {isOverTotalBudget
              ? `Vượt ${Math.max(1, rawPercentUsed - 100)}% so với hạn mức`
              : totalBudget <= 0
                ? 'Bấm Chỉnh sửa để đặt tổng ngân sách'
                : remainingBudget > 0
                  ? `Khả dụng: ${Math.round((remainingBudget / totalBudget) * 100)}% kế hoạch`
                  : 'Đã dùng đủ 100% hạn mức ngân sách'}
          </span>
        </div>
      </div>
    </div>
  );
}

interface BudgetCategoryBreakdownProps {
  categories: BudgetCategory[];
  onOpenEditAllocations: () => void;
}

export function BudgetCategoryBreakdown({
  categories,
  onOpenEditAllocations,
}: BudgetCategoryBreakdownProps) {
  return (
    <div className="bg-white text-[#2F3437] rounded-xl border border-[#E6E4DF] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[#E6E4DF] flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-sm font-bold text-[#2F3437]">Phân bổ 5 hạng mục dịch vụ</h3>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Từ hoạt động đã duyệt (chưa gán hóa đơn) &amp; hóa đơn thực tế · Mục Điều hành không trừ vào Dự phòng 5%
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenEditAllocations}
          className="text-xs font-semibold text-[#1F6E58] hover:underline inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Điều chỉnh tỷ lệ</span>
        </button>
      </div>

      {/* Desktop Column Headers */}
      <div className="hidden md:grid md:grid-cols-12 md:gap-4 px-5 py-2 bg-[#F7F6F3] border-b border-[#E6E4DF] text-[11px] font-semibold text-zinc-500">
        <div className="col-span-5">Hạng mục &amp; Tiến độ</div>
        <div className="col-span-2 text-right">Đã chi</div>
        <div className="col-span-2 text-right">Hạn mức</div>
        <div className="col-span-3 text-right">Trạng thái</div>
      </div>

      <div className="divide-y divide-[#F0EFEA] text-xs">
        {categories.map((cat) => (
          <div
            key={cat.id}
            className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 md:items-center gap-2.5 md:gap-4 hover:bg-[#FAF9F7] transition"
          >
            <div className="md:col-span-5 min-w-0">
              <div className="flex items-baseline justify-between md:justify-start gap-2">
                <h4 className="font-semibold text-[#2F3437] text-[13px] truncate">{cat.name}</h4>
                <span className="text-[11px] text-zinc-400 tabular-nums shrink-0">
                  {cat.count} mục
                </span>
              </div>
              <div className="w-full bg-[#EFECE6] h-1.5 rounded-full overflow-hidden mt-1.5">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    cat.level === 'over'
                      ? 'bg-rose-600'
                      : cat.level === 'near'
                        ? 'bg-amber-600'
                        : 'bg-[#1F6E58]'
                  }`}
                  style={{ width: `${cat.percent}%` }}
                />
              </div>
              <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                {cat.level === 'over' ? (
                  <span className="text-rose-600 font-semibold">
                    {cat.allocated > 0 ? `Dùng ${cat.rawPercent}% · ` : ''}
                    Vượt +{cat.overAmount.toLocaleString('vi-VN')} ₫
                  </span>
                ) : cat.level === 'near' ? (
                  <span className="text-amber-700 font-semibold">
                    Dùng {cat.rawPercent}% · Còn {cat.remaining.toLocaleString('vi-VN')} ₫
                  </span>
                ) : cat.spent > 0 && cat.allocated > 0 ? (
                  <span>
                    Dùng {cat.rawPercent}% · Còn {cat.remaining.toLocaleString('vi-VN')} ₫
                  </span>
                ) : (
                  <span>Chưa phát sinh chi phí</span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between md:contents gap-4">
              <div className="md:col-span-2 md:text-right">
                <span className="md:hidden text-[11px] text-zinc-400 mr-1.5">Đã chi:</span>
                <span
                  className={`font-bold font-mono text-xs tabular-nums ${
                    cat.level === 'over' ? 'text-rose-600' : 'text-[#2F3437]'
                  }`}
                >
                  {cat.spent.toLocaleString('vi-VN')} ₫
                </span>
              </div>

              <div className="md:col-span-2 md:text-right">
                <span className="md:hidden text-[11px] text-zinc-400 mr-1.5">Hạn mức:</span>
                <span className="font-semibold text-zinc-500 font-mono text-xs tabular-nums">
                  {cat.allocated.toLocaleString('vi-VN')} ₫
                </span>
              </div>

              <div className="md:col-span-3 md:text-right">
                <span
                  className={`text-xs font-semibold ${
                    cat.level === 'over'
                      ? 'text-rose-600'
                      : cat.level === 'near'
                        ? 'text-amber-700'
                        : cat.level === 'normal'
                          ? 'text-[#1F6E58]'
                          : 'text-zinc-400'
                  }`}
                >
                  {cat.status === 'Sắp chạm mức' ? 'Sắp chạm (≥85%)' : cat.status}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
