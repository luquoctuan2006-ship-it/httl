import React, { useMemo, useState } from 'react';
import { Calendar, Edit3, Eye, Link2, Receipt, Tag, Trash2 } from 'lucide-react';
import { MAX_INVOICES_PER_TRIP } from '../../../utils/trip/normalizeTripData';
import type { Activity, ExpenseInvoice, TripData } from '../../../types/travel';
import { Modal, ModalFooter } from '../../common/Modal';
import { ReceiptImage } from './ReceiptImage';

const INVOICE_CATEGORY_LABELS: Record<ExpenseInvoice['category'], string> = {
  transport: 'Vận chuyển & Xe',
  hotel: 'Khách sạn & Lưu trú',
  meal: 'Ẩm thực & Nhà hàng',
  sightseeing: 'Vé tham quan & Trải nghiệm',
  contingency: 'Dự phòng & Khác',
};

const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  sightseeing: 'Tham quan',
  meal: 'Ăn uống',
  transport: 'Di chuyển xe',
  hotel: 'Khách sạn / Lưu trú',
  checkin: 'Check-in / Lưu trú',
  briefing: 'Điều hành / Tập trung',
};

interface ExpenseLedgerProps {
  trip: TripData;
  activeTab: 'invoices' | 'activities';
  setActiveTab: React.Dispatch<React.SetStateAction<'invoices' | 'activities'>>;
  invoices: ExpenseInvoice[];
  expenseActivities: Activity[];
  linkedActivityIds: Set<string>;
  filteredInvoices: ExpenseInvoice[];
  filteredActivities: Activity[];
  searchQuery?: string;
  onClearSearch?: () => void;
  onCreateInvoice: () => void;
  onPreviewReceipt: (invoice: ExpenseInvoice) => void;
  onEditInvoice: (invoice: ExpenseInvoice) => void;
  onDeleteInvoice: (invoiceId: string) => void;
  onEditActivity: (activity: Activity) => void;
}

export function ExpenseLedger(props: ExpenseLedgerProps) {
  const {
    trip,
    activeTab,
    setActiveTab,
    invoices,
    expenseActivities,
    linkedActivityIds,
    filteredInvoices,
    filteredActivities,
    searchQuery = '',
    onClearSearch,
    onCreateInvoice,
    onPreviewReceipt,
    onEditInvoice,
    onDeleteInvoice,
    onEditActivity,
  } = props;

  const [invoiceToDelete, setInvoiceToDelete] = useState<ExpenseInvoice | null>(null);
  const hasQuery = Boolean(searchQuery.trim());
  const invoiceLimitReached = invoices.length >= MAX_INVOICES_PER_TRIP;

  const { activityTitleById, activityDayById } = useMemo(() => {
    const titleMap = new Map<string, string>();
    const dayMap = new Map<string, number>();
    for (const day of trip.days || []) {
      for (const act of day.activities || []) {
        titleMap.set(act.id, act.title);
        dayMap.set(act.id, day.dayIndex);
      }
    }
    return { activityTitleById: titleMap, activityDayById: dayMap };
  }, [trip.days]);

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of trip.members || []) {
      map.set(member.id, member.name);
    }
    return map;
  }, [trip.members]);

  return (
    <>
      <div className="bg-white text-[#2F3437] rounded-xl border border-[#E6E4DF] overflow-hidden">
        {/* Toolbar */}
        <div className="px-4 py-3 border-b border-[#E6E4DF] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center bg-[#F7F6F3] p-0.5 rounded-lg border border-[#E6E4DF] text-xs font-semibold gap-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('invoices')}
              className={`h-8 px-3 rounded-md transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'invoices' ? 'bg-[#1F6E58] text-white' : 'text-zinc-600 hover:text-[#2F3437]'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>
                Hóa đơn &amp; Chứng từ ({hasQuery ? `${filteredInvoices.length}/` : ''}
                {invoices.length}/{MAX_INVOICES_PER_TRIP})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('activities')}
              className={`h-8 px-3 rounded-md transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'activities' ? 'bg-[#1F6E58] text-white' : 'text-zinc-600 hover:text-[#2F3437]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>
                Chi phí theo lịch trình ({hasQuery ? `${filteredActivities.length}/` : ''}
                {expenseActivities.length})
              </span>
            </button>
          </div>

          {hasQuery && onClearSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer whitespace-nowrap"
            >
              Xóa lọc &quot;{searchQuery}&quot;
            </button>
          )}
        </div>

        {/* Tab 1: Real Invoices & Receipts */}
        {activeTab === 'invoices' && (
          <div className="text-xs">
            {invoiceLimitReached && (
              <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-[11px] font-semibold text-rose-800">
                Chuyến đi đã đạt tối đa {MAX_INVOICES_PER_TRIP} hóa đơn. Hãy chỉnh sửa hoặc xóa bớt hóa đơn cũ nếu cần ghi nhận thêm.
              </div>
            )}

            {filteredInvoices.length > 0 && (
              <div className="hidden md:grid md:grid-cols-12 md:gap-4 px-5 py-2 bg-[#F7F6F3] border-b border-[#E6E4DF] text-[11px] font-semibold text-zinc-500">
                <div className="col-span-6">Nội dung &amp; Chứng từ</div>
                <div className="col-span-3">Hạng mục / Ngày</div>
                <div className="col-span-2 text-right">Thực chi</div>
                <div className="col-span-1 text-right">Thao tác</div>
              </div>
            )}

            {filteredInvoices.length === 0 ? (
              <div className="p-10 text-center text-xs text-zinc-400 space-y-2">
                <Receipt className="w-8 h-8 text-zinc-300 mx-auto" />
                <p>
                  {hasQuery
                    ? `Không tìm thấy hóa đơn nào khớp với "${searchQuery}".`
                    : 'Chưa có hóa đơn hoặc chứng từ chi tiêu nào được ghi nhận.'}
                </p>
                {hasQuery && onClearSearch ? (
                  <button
                    type="button"
                    onClick={onClearSearch}
                    className="text-[#1F6E58] font-semibold hover:underline cursor-pointer"
                  >
                    Xem tất cả hóa đơn
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onCreateInvoice}
                    className="text-[#1F6E58] font-semibold hover:underline cursor-pointer"
                  >
                    + Ghi nhận hóa đơn / phiếu chi đầu tiên
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#F0EFEA]">
                {filteredInvoices.map((inv) => {
                  const linkedActTitle = inv.linkedActivityId
                    ? activityTitleById.get(inv.linkedActivityId)
                    : undefined;
                  const payerName = inv.paidByMemberId
                    ? memberNameById.get(inv.paidByMemberId)
                    : undefined;
                  const hasReceipt = Boolean(inv.receiptImage || inv.receiptId);

                  return (
                    <div
                      key={inv.id}
                      className="px-5 py-3 grid grid-cols-1 md:grid-cols-12 md:items-center gap-2.5 md:gap-4 hover:bg-[#FAF9F7] transition"
                    >
                      <div className="md:col-span-6 flex items-start gap-3 min-w-0">
                        {hasReceipt ? (
                          <button
                            type="button"
                            onClick={() => onPreviewReceipt(inv)}
                            title="Xem ảnh chứng từ đính kèm"
                            className="w-9 h-9 rounded-lg overflow-hidden border border-[#CBE4DA] shrink-0 relative group cursor-pointer"
                          >
                            <ReceiptImage
                              tripId={trip.id}
                              receiptId={inv.receiptId}
                              receiptImage={inv.receiptImage}
                              alt={inv.title}
                              className="w-full h-full object-cover"
                            />
                            <span className="inset-0 absolute bg-zinc-950/45 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition">
                              <Eye className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-[#F7F6F3] text-[#1F6E58] flex items-center justify-center shrink-0 border border-[#E6E4DF]">
                            <Receipt className="w-4 h-4" />
                          </div>
                        )}

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h5 className="font-semibold text-[#2F3437] text-[13px] truncate">
                              {inv.title}
                            </h5>
                            {hasReceipt && (
                              <button
                                type="button"
                                onClick={() => onPreviewReceipt(inv)}
                                className="text-[11px] font-semibold text-[#1F6E58] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Xem ảnh</span>
                              </button>
                            )}
                          </div>

                          <div className="text-[11px] text-zinc-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            {inv.invoiceNumber && (
                              <span className="font-mono text-zinc-700">#{inv.invoiceNumber}</span>
                            )}
                            {inv.vendor && <span>{inv.vendor}</span>}
                            {linkedActTitle && (
                              <span className="text-[#1F6E58] font-medium inline-flex items-center gap-1">
                                <Link2 className="w-3 h-3 shrink-0" />
                                <span>Thay dự toán: {linkedActTitle}</span>
                              </span>
                            )}
                            {payerName && <span>Ứng tiền: {payerName}</span>}
                            {inv.note && <span className="italic text-zinc-400">{inv.note}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="md:col-span-3 text-[11px] text-zinc-600 flex flex-wrap md:flex-col gap-x-2 gap-y-0.5 pl-12 md:pl-0">
                        <span className="font-medium text-[#2F3437]">
                          {INVOICE_CATEGORY_LABELS[inv.category] || inv.category}
                        </span>
                        <span className="text-zinc-500 tabular-nums">
                          {inv.dayIndex ? `Ngày ${inv.dayIndex}` : 'Chứng từ chung'}
                          {inv.date ? ` · ${inv.date}` : ''}
                        </span>
                      </div>

                      <div className="flex items-center justify-between md:contents pl-12 md:pl-0">
                        <div className="md:col-span-2 md:text-right">
                          <span className="font-mono font-bold text-rose-600 text-sm tabular-nums">
                            -{inv.amount.toLocaleString('vi-VN')} ₫
                          </span>
                        </div>

                        <div className="md:col-span-1 flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onEditInvoice(inv)}
                            className="p-1.5 rounded-md hover:bg-[#EBF5F1] text-zinc-400 hover:text-[#1F6E58] transition cursor-pointer"
                            title="Chỉnh sửa hóa đơn"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setInvoiceToDelete(inv)}
                            className="p-1.5 rounded-md hover:bg-rose-50 text-zinc-400 hover:text-rose-600 transition cursor-pointer"
                            title="Xóa hóa đơn"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Activity Expenses */}
        {activeTab === 'activities' && (
          <div className="text-xs">
            {filteredActivities.length > 0 && (
              <div className="hidden md:grid md:grid-cols-12 md:gap-4 px-5 py-2 bg-[#F7F6F3] border-b border-[#E6E4DF] text-[11px] font-semibold text-zinc-500">
                <div className="col-span-6">Hoạt động &amp; Địa điểm</div>
                <div className="col-span-3">Loại &amp; Trạng thái tính chi</div>
                <div className="col-span-2 text-right">Dự kiến</div>
                <div className="col-span-1 text-right">Sửa</div>
              </div>
            )}

            {filteredActivities.length === 0 ? (
              <div className="p-10 text-center text-xs text-zinc-400 space-y-2">
                <Calendar className="w-8 h-8 text-zinc-300 mx-auto" />
                <p>
                  {hasQuery
                    ? `Không có hoạt động phát sinh chi phí nào khớp với "${searchQuery}".`
                    : 'Chưa có hoạt động nào trong lịch trình có chi phí dự toán (> 0 ₫).'}
                </p>
                {hasQuery && onClearSearch && (
                  <button
                    type="button"
                    onClick={onClearSearch}
                    className="text-[#1F6E58] font-semibold hover:underline cursor-pointer"
                  >
                    Xem tất cả hoạt động có chi phí
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#F0EFEA]">
                {filteredActivities.map((act) => {
                  const isLinkedToInvoice = linkedActivityIds.has(act.id);
                  const isPendingApproval = act.status === 'Chờ duyệt';
                  const isBriefing = act.type === 'briefing';
                  const isExcludedFromTotal = isLinkedToInvoice || isPendingApproval || isBriefing;
                  const actDayIndex = activityDayById.get(act.id);

                  const statusLabel = isLinkedToInvoice
                    ? 'Đã có hóa đơn (không cộng trùng)'
                    : isPendingApproval
                      ? 'Chờ duyệt (chưa tính tổng)'
                      : isBriefing
                        ? 'Điều hành (ngoài 5 hạng mục)'
                        : act.status === 'Hoàn tất'
                          ? 'Hoàn tất'
                          : 'Dự kiến lịch trình';

                  const statusTone = isLinkedToInvoice
                    ? 'text-[#1F6E58]'
                    : isPendingApproval
                      ? 'text-amber-700'
                      : isBriefing
                        ? 'text-zinc-500'
                        : act.status === 'Hoàn tất'
                          ? 'text-[#1F6E58]'
                          : 'text-zinc-700';

                  return (
                    <div
                      key={act.id}
                      className="px-5 py-3 grid grid-cols-1 md:grid-cols-12 md:items-center gap-2 md:gap-4 hover:bg-[#FAF9F7] transition"
                    >
                      <div className="md:col-span-6 flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#F7F6F3] border border-[#E6E4DF] text-zinc-600 flex items-center justify-center shrink-0">
                          <Tag className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <h5 className="font-semibold text-[#2F3437] text-[13px] truncate">
                            {act.title}
                          </h5>
                          <div className="text-[11px] text-zinc-500 truncate mt-0.5 tabular-nums">
                            {actDayIndex ? `Ngày ${actDayIndex} · ` : ''}
                            {act.timeStart} · {act.location}
                          </div>
                        </div>
                      </div>

                      <div className="md:col-span-3 text-[11px] flex flex-wrap md:flex-col gap-x-2 gap-y-0.5 pl-11 md:pl-0">
                        <span className="text-zinc-600 font-medium">
                          {ACTIVITY_TYPE_LABELS[act.type] || act.type}
                        </span>
                        <span className={`font-semibold ${statusTone}`}>{statusLabel}</span>
                      </div>

                      <div className="flex items-center justify-between md:contents pl-11 md:pl-0">
                        <div className="md:col-span-2 md:text-right">
                          <span
                            className={`font-mono font-bold text-sm tabular-nums ${
                              isExcludedFromTotal ? 'line-through text-zinc-400' : 'text-[#2F3437]'
                            }`}
                          >
                            {(act.cost || 0).toLocaleString('vi-VN')} ₫
                          </span>
                        </div>

                        <div className="md:col-span-1 flex items-center justify-end">
                          <button
                            type="button"
                            onClick={() => onEditActivity(act)}
                            className="p-1.5 rounded-md hover:bg-[#F7F6F3] text-zinc-500 hover:text-[#2F3437] transition cursor-pointer"
                            title="Chỉnh sửa chi phí hoạt động"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal xác nhận xóa hóa đơn */}
      <Modal
        isOpen={Boolean(invoiceToDelete)}
        onClose={() => setInvoiceToDelete(null)}
        maxWidth="sm"
        hideHeader
      >
        <div className="p-6 text-xs text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
            <Trash2 className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-zinc-950">Xóa hóa đơn này?</h3>
            <p className="text-zinc-500 mt-1 leading-relaxed">
              Hóa đơn <strong>&quot;{invoiceToDelete?.title}&quot;</strong> (
              <span className="font-mono font-bold text-zinc-800">
                {(invoiceToDelete?.amount || 0).toLocaleString('vi-VN')} ₫
              </span>
              ) cùng ảnh chứng từ đính kèm sẽ bị xóa khỏi ngân sách chuyến đi.
            </p>
          </div>
          <ModalFooter
            cancelLabel="Hủy bỏ"
            onCancel={() => setInvoiceToDelete(null)}
            submitLabel="Xác nhận xóa"
            submitType="button"
            onSubmitClick={() => {
              if (invoiceToDelete) {
                onDeleteInvoice(invoiceToDelete.id);
              }
              setInvoiceToDelete(null);
            }}
            submitVariant="rose"
            bordered={false}
            align="center"
          />
        </div>
      </Modal>
    </>
  );
}
