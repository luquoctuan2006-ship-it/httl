import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  LayoutGrid,
  Receipt,
  Scissors,
  TrendingUp,
} from 'lucide-react';
import { useBudgetCalculations } from './budget/useBudgetCalculations';
import { useBudgetActions } from './budget/useBudgetActions';
import { useBudgetSettings } from './budget/useBudgetSettings';
import { TripData } from '../../types/travel';
import { ReceiptPreviewModal } from './budget/ReceiptImage';
import { BudgetCategoryBreakdown, BudgetSummary } from './budget/BudgetSummary';
import { ExpenseLedger } from './budget/ExpenseLedger';
import { InvoiceEditorModal } from './budget/InvoiceEditorModal';
import { ExpenseReportModal } from './budget/ExpenseReportModal';
import { BudgetEditModals } from './budget/BudgetEditModals';
import { BudgetOptimizationPanel, type OptimizerTab } from './budget/BudgetOptimizationPanel';
import {
  forecastTripSpending,
  solveMinimumLossBudgetCut,
} from '../../utils/trip/budgetOptimizer';

type BudgetWorkspaceSection = 'overview' | 'ledger' | 'forecast';

interface BudgetViewProps {
  trip: TripData;
  onUpdateTripBudget?: (updatedTrip: TripData) => void | boolean | Promise<void | boolean>;
  searchQuery?: string;
  onClearSearch?: () => void;
  isAdmin?: boolean;
}

export const BudgetView: React.FC<BudgetViewProps> = ({
  trip,
  onUpdateTripBudget,
  searchQuery = '',
  onClearSearch,
  isAdmin = false,
}) => {
  const [section, setSection] = useState<BudgetWorkspaceSection>('overview');
  const [requestedOptimizerTab, setRequestedOptimizerTab] = useState<OptimizerTab | null>(null);

  const budgetData = useBudgetCalculations(trip, searchQuery);
  const {
    currentAllocations,
    totalAllocatedSum,
    allActivities,
    linkedActivityIds,
    actualSpentBudget,
    plannedCommittedBudget,
    pendingApprovalBudget,
    pendingApprovalCount,
    invoicesList,
    totalBudget,
    spentBudget,
    remainingBudget,
    overBudgetAmount,
    rawPercentUsed,
    isOverTotalBudget,
    isNearTotalBudget,
    categories,
    expenseActivities,
    filteredInvoices,
    filteredActivities,
  } = budgetData;

  const forecastResult = useMemo(() => forecastTripSpending(trip), [trip]);
  const cutResult = useMemo(() => solveMinimumLossBudgetCut(trip), [trip]);

  const budgetActions = useBudgetActions({
    trip,
    onUpdateTripBudget,
    invoicesList,
  });
  const budgetSettings = useBudgetSettings({
    trip,
    onUpdateTripBudget,
    currentAllocations,
    totalBudget,
  });

  const {
    isInvoiceModalOpen,
    setIsInvoiceModalOpen,
    activeTab,
    setActiveTab,
    editingInvoiceId,
    invTitle,
    setInvTitle,
    invAmount,
    setInvAmount,
    invCategory,
    setInvCategory,
    invVendor,
    setInvVendor,
    invNumber,
    setInvNumber,
    invDate,
    handleDateChange,
    invDayIndex,
    handleDayIndexChange,
    invLinkedActivityId,
    handleLinkedActivityChange,
    invPaidByMemberId,
    setInvPaidByMemberId,
    invSplitBetweenMemberIds,
    setInvSplitBetweenMemberIds,
    invNote,
    setInvNote,
    invReceiptImage,
    setInvReceiptImage,
    invReceiptId,
    setInvReceiptId,
    isUploadingReceipt,
    isSavingInvoice,
    receiptUploadError,
    invoiceError,
    invoiceLimitReached,
    previewReceiptInvoice,
    setPreviewReceiptInvoice,
    isReportPreviewOpen,
    setIsReportPreviewOpen,
    resetInvoiceForm,
    openCreateInvoiceModal,
    openEditInvoiceModal,
    handleReceiptFileChange,
    handleSaveInvoice,
    handleExportCsv,
    handleDeleteInvoice,
  } = budgetActions;

  const {
    isEditBudgetOpen,
    setIsEditBudgetOpen,
    openEditBudgetModal,
    isEditAllocationsOpen,
    setIsEditAllocationsOpen,
    openEditAllocationsModal,
    handleResetAllocationsToDefault,
    editingActivity,
    setEditingActivity,
    editedCost,
    setEditedCost,
    newTotalBudget,
    setNewTotalBudget,
    budgetSaveError,
    allocTransport,
    setAllocTransport,
    allocHotel,
    setAllocHotel,
    allocMeal,
    setAllocMeal,
    allocSightseeing,
    setAllocSightseeing,
    allocContingency,
    setAllocContingency,
    allocValidationError,
    handleEditTotalBudget,
    handleSaveCategoryAllocations,
    handleSaveActivityCost,
  } = budgetSettings;

  // Khi người dùng nhập từ khóa tìm kiếm trên thanh Header, tự chuyển sang Sổ chi tiêu để thấy kết quả ngay
  useEffect(() => {
    if (searchQuery.trim()) {
      setSection('ledger');
    }
  }, [searchQuery]);

  // Đặt lại tab mặc định khi đổi chuyến đi khác
  useEffect(() => {
    setSection('overview');
    setRequestedOptimizerTab(null);
  }, [trip.id]);

  const openCutOptimizer = () => {
    setRequestedOptimizerTab('cut');
    setSection('forecast');
  };

  const openForecastView = () => {
    setRequestedOptimizerTab('forecast');
    setSection('forecast');
  };

  const originalEditingInvoice = editingInvoiceId
    ? invoicesList.find((i) => i.id === editingInvoiceId) || null
    : null;

  const ledgerCount = searchQuery.trim()
    ? filteredInvoices.length + filteredActivities.length
    : invoicesList.length + expenseActivities.length;

  const recentInvoices = invoicesList.slice(0, 3);
  const composite = forecastResult.compositeModel;

  return (
    <div className="space-y-5">
      <BudgetSummary
        trip={trip}
        totalBudget={totalBudget}
        totalAllocatedSum={totalAllocatedSum}
        spentBudget={spentBudget}
        actualSpentBudget={actualSpentBudget}
        plannedCommittedBudget={plannedCommittedBudget}
        pendingApprovalBudget={pendingApprovalBudget}
        pendingApprovalCount={pendingApprovalCount}
        remainingBudget={remainingBudget}
        overBudgetAmount={overBudgetAmount}
        rawPercentUsed={rawPercentUsed}
        isOverTotalBudget={isOverTotalBudget}
        isNearTotalBudget={isNearTotalBudget}
        activityCount={allActivities.length}
        invoiceCount={invoicesList.length}
        invoiceLimitReached={invoiceLimitReached}
        cutCandidateCount={cutResult.optimalPlan.selectedItems.length}
        categories={categories}
        handleExportCsv={handleExportCsv}
        setIsReportPreviewOpen={setIsReportPreviewOpen}
        onOpenEditBudget={openEditBudgetModal}
        openCreateInvoiceModal={openCreateInvoiceModal}
        onOpenCutOptimizer={openCutOptimizer}
      />

      {/* Workspace Section Tabs — tránh chồng nhiều khối dài gây khó nhìn khi cuộn */}
      <div className="border-b border-[#E6E4DF] flex items-center justify-between gap-3 flex-wrap">
        <div
          role="tablist"
          aria-label="Các phần quản lý ngân sách"
          className="flex items-center gap-1 overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={section === 'overview'}
            onClick={() => setSection('overview')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold border-b-2 transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              section === 'overview'
                ? 'border-[#1F6E58] text-[#1F6E58]'
                : 'border-transparent text-zinc-500 hover:text-[#2F3437]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Tổng quan &amp; 5 Hạng mục</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={section === 'ledger'}
            onClick={() => setSection('ledger')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold border-b-2 transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              section === 'ledger'
                ? 'border-[#1F6E58] text-[#1F6E58]'
                : 'border-transparent text-zinc-500 hover:text-[#2F3437]'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>
              Sổ chi tiêu &amp; Hóa đơn ({ledgerCount})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={section === 'forecast'}
            onClick={() => setSection('forecast')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold border-b-2 transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              section === 'forecast'
                ? 'border-[#1F6E58] text-[#1F6E58]'
                : 'border-transparent text-zinc-500 hover:text-[#2F3437]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Dự báo &amp; Tối ưu</span>
            {cutResult.isOverBudget && (
              <span className="text-[11px] font-semibold text-rose-600">
                · Vượt mức
              </span>
            )}
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-[11px] text-zinc-500 pb-1.5 tabular-nums">
          <span>
            Nhịp dự kiến:{' '}
            <strong className="font-mono text-[#2F3437]">
              {composite.dailyBurnRate.toLocaleString('vi-VN')} ₫/ngày
            </strong>
          </span>
        </div>
      </div>

      {/* Section 1: Overview (2-column compact desktop view) */}
      {section === 'overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-8 min-w-0">
            <BudgetCategoryBreakdown
              categories={categories}
              onOpenEditAllocations={openEditAllocationsModal}
            />
          </div>

          <div className="xl:col-span-4 bg-white text-[#2F3437] rounded-xl border border-[#E6E4DF] overflow-hidden divide-y divide-[#E6E4DF]">
            {/* Quick Forecast Summary */}
            <div className="p-4 space-y-2.5 bg-[#F7F6F3]/45">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#2F3437]">Dự báo cuối tour</h3>
                <span
                  className={`text-[11px] font-mono font-bold tabular-nums ${
                    composite.warningLevel === 'critical'
                      ? 'text-rose-600'
                      : composite.warningLevel === 'watch'
                        ? 'text-amber-700'
                        : 'text-[#1F6E58]'
                  }`}
                >
                  {composite.projectedPercentUsed}% dự toán
                </span>
              </div>

              <div className="text-xl font-bold font-mono tabular-nums text-[#2F3437]">
                {composite.projectedTotal.toLocaleString('vi-VN')} ₫
              </div>

              <p className="text-[11px] text-zinc-600 leading-relaxed tabular-nums">
                {composite.projectedDelta > 0 ? (
                  <span className="text-rose-600 font-semibold">
                    Dự kiến vượt +{composite.projectedDelta.toLocaleString('vi-VN')} ₫
                  </span>
                ) : (
                  <span className="text-[#1F6E58] font-semibold">
                    Dự kiến dư {Math.abs(composite.projectedDelta).toLocaleString('vi-VN')} ₫
                  </span>
                )}
                {forecastResult.hotspotCategory && (
                  <span>
                    {' '}· Áp lực nhất: <strong className="text-[#2F3437]">{forecastResult.hotspotCategory.shortName}</strong> ({forecastResult.hotspotCategory.projectedRatioPercent}%)
                  </span>
                )}
              </p>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={openForecastView}
                  className="text-xs font-semibold text-[#1F6E58] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Xem bảng từng ngày</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>

                {cutResult.isOverBudget && cutResult.optimalPlan.selectedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={openCutOptimizer}
                    className="text-xs font-semibold text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Gợi ý cắt ({cutResult.optimalPlan.selectedItems.length})</span>
                  </button>
                )}
              </div>
            </div>

            {/* Recent Invoices Quick Glance */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#2F3437]">Hóa đơn gần đây</h3>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('invoices');
                    setSection('ledger');
                  }}
                  className="text-xs font-semibold text-[#1F6E58] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Mở sổ ({invoicesList.length})
                </button>
              </div>

              {recentInvoices.length === 0 ? (
                <div className="py-3 text-xs text-zinc-500 space-y-2">
                  <p>Chưa có hóa đơn thực tế nào được ghi nhận.</p>
                  <button
                    type="button"
                    onClick={openCreateInvoiceModal}
                    className="text-xs font-semibold text-[#1F6E58] hover:underline cursor-pointer"
                  >
                    + Ghi nhận hóa đơn đầu tiên
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#F0EFEA]">
                  {recentInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#2F3437] truncate">{inv.title}</div>
                        <div className="text-[11px] text-zinc-500 truncate">
                          {inv.dayIndex ? `Ngày ${inv.dayIndex}` : 'Chung'}
                          {inv.vendor ? ` · ${inv.vendor}` : ''}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-rose-600 tabular-nums shrink-0">
                        -{inv.amount.toLocaleString('vi-VN')} ₫
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Section 2: Expense Ledger & Invoices */}
      {section === 'ledger' && (
        <ExpenseLedger
          trip={trip}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          invoices={invoicesList}
          expenseActivities={expenseActivities}
          linkedActivityIds={linkedActivityIds}
          filteredInvoices={filteredInvoices}
          filteredActivities={filteredActivities}
          searchQuery={searchQuery}
          onClearSearch={onClearSearch}
          onCreateInvoice={openCreateInvoiceModal}
          onPreviewReceipt={setPreviewReceiptInvoice}
          onEditInvoice={openEditInvoiceModal}
          onDeleteInvoice={handleDeleteInvoice}
          onEditActivity={(activity) => {
            setEditingActivity(activity);
            setEditedCost(activity.cost || 0);
          }}
        />
      )}

      {/* Section 3: Forecast & Cut Optimizer */}
      {section === 'forecast' && (
        <BudgetOptimizationPanel
          trip={trip}
          onApplyTripUpdate={onUpdateTripBudget}
          isAdmin={isAdmin}
          requestedTab={requestedOptimizerTab}
          onRequestedTabHandled={() => setRequestedOptimizerTab(null)}
          forecastResult={forecastResult}
          cutResult={cutResult}
        />
      )}

      <InvoiceEditorModal
        trip={trip}
        isOpen={isInvoiceModalOpen}
        editingInvoiceId={editingInvoiceId}
        totalBudget={totalBudget}
        spentBudget={spentBudget}
        categories={categories}
        linkedActivityIds={linkedActivityIds}
        originalEditingInvoice={
          originalEditingInvoice
            ? {
                category: originalEditingInvoice.category,
                amount: originalEditingInvoice.amount,
                linkedActivityId: originalEditingInvoice.linkedActivityId,
              }
            : null
        }
        onClose={() => { setIsInvoiceModalOpen(false); resetInvoiceForm(); }}
        onSubmit={handleSaveInvoice}
        title={invTitle} setTitle={setInvTitle}
        amount={invAmount} setAmount={setInvAmount}
        category={invCategory} setCategory={setInvCategory}
        vendor={invVendor} setVendor={setInvVendor}
        invoiceNumber={invNumber} setInvoiceNumber={setInvNumber}
        date={invDate} onDateChange={handleDateChange}
        dayIndex={invDayIndex} onDayIndexChange={handleDayIndexChange}
        linkedActivityId={invLinkedActivityId} onLinkedActivityChange={handleLinkedActivityChange}
        paidByMemberId={invPaidByMemberId} setPaidByMemberId={setInvPaidByMemberId}
        splitBetweenMemberIds={invSplitBetweenMemberIds} setSplitBetweenMemberIds={setInvSplitBetweenMemberIds}
        note={invNote} setNote={setInvNote}
        receiptImage={invReceiptImage} setReceiptImage={setInvReceiptImage}
        receiptId={invReceiptId} setReceiptId={setInvReceiptId}
        isUploadingReceipt={isUploadingReceipt}
        isSavingInvoice={isSavingInvoice}
        receiptUploadError={receiptUploadError}
        invoiceError={invoiceError}
        invoiceLimitReached={invoiceLimitReached}
        onReceiptFileChange={handleReceiptFileChange}
      />

      <ReceiptPreviewModal
        tripId={trip.id}
        invoice={previewReceiptInvoice}
        onClose={() => setPreviewReceiptInvoice(null)}
      />

      <ExpenseReportModal
        isOpen={isReportPreviewOpen}
        trip={trip}
        totalBudget={totalBudget}
        spentBudget={spentBudget}
        actualSpentBudget={actualSpentBudget}
        plannedCommittedBudget={plannedCommittedBudget}
        pendingApprovalBudget={pendingApprovalBudget}
        pendingApprovalCount={pendingApprovalCount}
        remainingBudget={remainingBudget}
        categories={categories}
        forecast={forecastResult}
        invoices={invoicesList}
        expenseActivities={expenseActivities}
        linkedActivityIds={linkedActivityIds}
        onExportCsv={handleExportCsv}
        onPrint={() => window.print()}
        onClose={() => setIsReportPreviewOpen(false)}
      />

      <BudgetEditModals
        totalBudget={totalBudget}
        hasCustomAllocations={Boolean(trip.customCategoryAllocations)}
        isEditBudgetOpen={isEditBudgetOpen} setIsEditBudgetOpen={setIsEditBudgetOpen}
        newTotalBudget={newTotalBudget} setNewTotalBudget={setNewTotalBudget}
        budgetSaveError={budgetSaveError}
        onSaveTotalBudget={handleEditTotalBudget}
        isEditAllocationsOpen={isEditAllocationsOpen} setIsEditAllocationsOpen={setIsEditAllocationsOpen}
        allocTransport={allocTransport} setAllocTransport={setAllocTransport}
        allocHotel={allocHotel} setAllocHotel={setAllocHotel}
        allocMeal={allocMeal} setAllocMeal={setAllocMeal}
        allocSightseeing={allocSightseeing} setAllocSightseeing={setAllocSightseeing}
        allocContingency={allocContingency} setAllocContingency={setAllocContingency}
        allocValidationError={allocValidationError}
        onSaveAllocations={handleSaveCategoryAllocations}
        onResetAllocationsToDefault={handleResetAllocationsToDefault}
        editingActivity={editingActivity} setEditingActivity={setEditingActivity}
        editedCost={editedCost} setEditedCost={setEditedCost}
        onSaveActivityCost={handleSaveActivityCost}
      />
    </div>
  );
};
