import { Download, FileText, Printer, X } from 'lucide-react';
import type { Activity, ExpenseInvoice, TripData } from '../../../types/travel';
import type { BudgetCategory } from './types';
import type { TripSpendingForecastResult } from '../../../utils/trip/budgetOptimizer';

interface ExpenseReportModalProps {
  isOpen: boolean;
  trip: TripData;
  totalBudget: number;
  spentBudget: number;
  actualSpentBudget?: number;
  plannedCommittedBudget?: number;
  pendingApprovalBudget?: number;
  pendingApprovalCount?: number;
  remainingBudget: number;
  categories: BudgetCategory[];
  forecast: TripSpendingForecastResult;
  invoices: ExpenseInvoice[];
  expenseActivities: Activity[];
  linkedActivityIds?: Set<string>;
  onExportCsv: () => void;
  onPrint: () => void;
  onClose: () => void;
}

export function ExpenseReportModal(props: ExpenseReportModalProps) {
  const {
    isOpen,
    trip,
    totalBudget,
    spentBudget,
    actualSpentBudget = 0,
    plannedCommittedBudget = 0,
    pendingApprovalBudget = 0,
    pendingApprovalCount = 0,
    remainingBudget,
    categories,
    forecast,
    invoices,
    expenseActivities,
    linkedActivityIds = new Set<string>(),
    onExportCsv,
    onPrint,
    onClose,
  } = props;

  return (
    <>
      {/* Modal: Báo cáo chi tiêu & In quyết toán */}
      {isOpen && (
        <div className="fixed inset-0 z-50 bg-zinc-950/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-zinc-900 rounded-2xl max-w-3xl w-full border border-zinc-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 bg-white text-zinc-950 border-b border-zinc-200 flex items-center justify-between print:hidden shrink-0">
              <div className="flex items-center gap-2.5">
                <FileText className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm font-bold">Báo cáo Quyết toán Chi tiêu — {trip.code}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onExportCsv}
                  className="h-9 px-3 rounded-xl bg-white hover:bg-zinc-50 border border-zinc-200 text-zinc-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPrint()}
                  className="h-9 px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>In báo cáo</span>
                </button>
                <button
                  type="button"
                  onClick={() => onClose()}
                  className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 cursor-pointer transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs text-zinc-800">
              <div className="border-b border-zinc-200 pb-4 flex flex-wrap justify-between gap-4">
                <div>
                  <h4 className="text-base font-bold text-zinc-950">{trip.title}</h4>
                  <p className="text-zinc-500 mt-0.5">Mã tour: {trip.code} · Thời gian: {trip.dates}</p>
                </div>
                <div className="text-right font-mono space-y-0.5 tabular-nums">
                  <div>Hạn mức: <strong>{totalBudget.toLocaleString('vi-VN')} ₫</strong></div>
                  <div className="text-zinc-950">Tổng chi hợp lệ: <strong>{spentBudget.toLocaleString('vi-VN')} ₫</strong></div>
                  <div className="text-[11px] text-zinc-500">
                    (Thực chi: {actualSpentBudget.toLocaleString('vi-VN')} ₫ · Dự kiến: {plannedCommittedBudget.toLocaleString('vi-VN')} ₫)
                  </div>
                  {pendingApprovalCount > 0 && (
                    <div className="text-[11px] text-amber-700">
                      Chờ duyệt: {pendingApprovalCount} khoản · {pendingApprovalBudget.toLocaleString('vi-VN')} ₫ (chưa tính vào tổng chi)
                    </div>
                  )}
                  {totalBudget > 0 && spentBudget > totalBudget ? (
                    <div className="text-rose-600">
                      Vượt hạn mức: <strong>+{(spentBudget - totalBudget).toLocaleString('vi-VN')} ₫</strong>
                    </div>
                  ) : (
                    <div className="text-emerald-700">Còn lại: <strong>{remainingBudget.toLocaleString('vi-VN')} ₫</strong></div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 print:grid-cols-2">
                <section className="rounded-lg border border-zinc-200 p-3">
                  <h5 className="font-bold text-zinc-900 mb-2">Đối chiếu theo hạng mục</h5>
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-zinc-200 text-[10px] text-zinc-500">
                        <th className="py-1.5 pr-2">Hạng mục</th>
                        <th className="py-1.5 px-1 text-right">Hạn mức</th>
                        <th className="py-1.5 px-1 text-right">Chi phí</th>
                        <th className="py-1.5 pl-1 text-right">Còn / vượt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {categories.map((category) => (
                        <tr key={category.id} className="border-b border-zinc-100 last:border-0">
                          <td className="py-1.5 pr-2">{category.shortName}</td>
                          <td className="py-1.5 px-1 text-right font-mono tabular-nums">
                            {category.allocated.toLocaleString('vi-VN')} ₫
                          </td>
                          <td className={`py-1.5 pl-1 text-right font-mono tabular-nums ${category.level === 'over' ? 'text-rose-700 font-bold' : ''}`}>
                            {category.spent.toLocaleString('vi-VN')} ₫
                          </td>
                          <td className={`py-1.5 pl-1 text-right font-mono tabular-nums ${category.overAmount > 0 ? 'text-rose-700 font-bold' : 'text-zinc-600'}`}>
                            {category.overAmount > 0
                              ? `-${category.overAmount.toLocaleString('vi-VN')} ₫`
                              : `${category.remaining.toLocaleString('vi-VN')} ₫`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>

                <section className="rounded-lg border border-zinc-200 p-3">
                  <h5 className="font-bold text-zinc-900 mb-1">Dự báo cuối chuyến</h5>
                  <p className="text-zinc-500 leading-relaxed">
                    Mô hình tổng hợp · Nhịp chi {forecast.paceMultiplier}x
                  </p>
                  <p className="mt-2 text-base font-bold font-mono tabular-nums text-zinc-950">
                    {forecast.compositeModel.projectedTotal.toLocaleString('vi-VN')} ₫
                  </p>
                  <p className={`mt-1 font-semibold tabular-nums ${forecast.compositeModel.projectedDelta > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {forecast.compositeModel.projectedDelta > 0
                      ? `Dự kiến vượt +${forecast.compositeModel.projectedDelta.toLocaleString('vi-VN')} ₫`
                      : `Dự kiến dư ${Math.abs(forecast.compositeModel.projectedDelta).toLocaleString('vi-VN')} ₫`}
                  </p>
                  <p className="mt-1 text-[10px] text-zinc-500">{forecast.earlyWarningHeadline}</p>
                </section>
              </div>

              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-zinc-300 text-[11px] uppercase text-zinc-500">
                    <th className="py-2 pr-2">Loại</th>
                    <th className="py-2 pr-2">Nội dung</th>
                    <th className="py-2 pr-2">Ngày / NCC</th>
                    <th className="py-2 pr-2">Chứng từ / Trạng thái</th>
                    <th className="py-2 text-right">Số tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-2 pr-2 font-semibold text-teal-700">Hóa đơn</td>
                      <td className="py-2 pr-2 font-bold">{inv.title}</td>
                      <td className="py-2 pr-2 text-zinc-500">
                        {inv.date}{inv.vendor ? ` · ${inv.vendor}` : ''}
                      </td>
                      <td className="py-2 pr-2 font-mono">{inv.invoiceNumber || (inv.receiptImage || inv.receiptId ? 'Có ảnh' : 'Thực chi')}</td>
                      <td className="py-2 text-right font-mono font-bold tabular-nums">{inv.amount.toLocaleString('vi-VN')} ₫</td>
                    </tr>
                  ))}
                  {expenseActivities.map((act) => {
                    const isLinked = linkedActivityIds.has(act.id);
                    const isPending = act.status === 'Chờ duyệt';
                    const isBriefing = act.type === 'briefing';
                    const isExcluded = isLinked || isPending || isBriefing;
                    const noteLabel = isLinked
                      ? 'Đã thay bằng hóa đơn'
                      : isPending
                        ? 'Chờ duyệt (chưa tính)'
                        : isBriefing
                          ? 'Điều hành (ngoài 5 mục)'
                          : act.status;
                    return (
                      <tr key={act.id} className={isExcluded ? 'text-zinc-400' : undefined}>
                        <td className="py-2 pr-2 font-semibold">Lịch trình</td>
                        <td className="py-2 pr-2 font-bold">{act.title}</td>
                        <td className="py-2 pr-2">{act.location}</td>
                        <td className="py-2 pr-2 text-[11px]">{noteLabel}</td>
                        <td className={`py-2 text-right font-mono font-bold tabular-nums ${isExcluded ? 'line-through' : ''}`}>
                          {(act.cost || 0).toLocaleString('vi-VN')} ₫
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
