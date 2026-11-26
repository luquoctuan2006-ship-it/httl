import React from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { ReferenceCostItem } from './planningDataTypes';

interface CostsTabProps {
  activeSubTab: string;
  costCategoryFilter: string;
  setCostCategoryFilter: React.Dispatch<React.SetStateAction<string>>;
  setIsAddCostOpen: React.Dispatch<React.SetStateAction<boolean>>;
  allCombinedCosts: ReferenceCostItem[];
  isLoadingCosts: boolean;
  confirmDeleteCostId: string | null;
  setConfirmDeleteCostId: React.Dispatch<React.SetStateAction<string | null>>;
  handleDeleteCost: (id: string, name: string) => Promise<void>;
}

export const CostsTab: React.FC<CostsTabProps> = (props) => {
  const { activeSubTab, costCategoryFilter, setCostCategoryFilter, setIsAddCostOpen, allCombinedCosts, isLoadingCosts, confirmDeleteCostId, setConfirmDeleteCostId, handleDeleteCost } = props;
  return (
    <>
      {activeSubTab === 'costs' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Category Filter Tabs */}
            <div className="inline-flex items-center gap-1 bg-zinc-100 p-1 rounded-xl border border-zinc-200/80 overflow-x-auto">
              {['all', 'Vé tham quan', 'Ăn uống', 'Lưu trú', 'Phương tiện', 'Hướng dẫn viên', 'Dự phòng'].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCostCategoryFilter(cat)}
                  className={`h-7 px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                    costCategoryFilter === cat
                      ? 'bg-[#142423] text-white shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {cat === 'all' ? 'Tất cả định mức' : cat}
                </button>
              ))}
            </div>

            <button
              onClick={() => setIsAddCostOpen(true)}
              className="h-9 flex items-center gap-1.5 px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs shadow-xs transition shrink-0 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm Định Mức Chi Phí</span>
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xs">
            <div className="grid grid-cols-12 gap-3 bg-zinc-50 px-6 py-3 text-[11px] font-bold uppercase tracking-wider text-zinc-500 border-b border-zinc-200">
              <span className="col-span-2">Hạng mục</span>
              <span className="col-span-4">Khoản mục chi tiêu</span>
              <span className="col-span-3">Đơn giá tham khảo</span>
              <span className="col-span-2">Ghi chú định mức</span>
              <span className="col-span-1 text-right">Thao tác</span>
            </div>
            <div className="divide-y divide-zinc-100">
              {isLoadingCosts ? (
                <div className="p-12 text-center">
                  <RefreshCw className="w-6 h-6 text-teal-700 animate-spin mx-auto" />
                  <p className="text-xs text-zinc-500 mt-2">Đang tải định mức chi phí...</p>
                </div>
              ) : allCombinedCosts.length === 0 ? (
                <div className="p-8 text-center text-zinc-500 text-xs">
                  Không tìm thấy định mức chi phí phù hợp với bộ lọc.
                </div>
              ) : (
                allCombinedCosts.map((item) => (
                  <div key={item.id} className="grid grid-cols-12 gap-3 items-center px-6 py-4 text-xs hover:bg-zinc-50/80 transition">
                    <span className="col-span-2 font-semibold text-teal-700">{item.category}</span>
                    <span className="col-span-4 font-bold text-zinc-950">{item.item}</span>
                    <span className="col-span-3 font-mono font-bold text-amber-700 tabular-nums">{item.price}</span>
                    <span className="col-span-2 text-zinc-500 text-[11px] truncate" title={item.note}>{item.note}</span>
                    <div className="col-span-1 flex justify-end">
                      {item.id.startsWith('wp-cost-') ? (
                        <span className="text-[10px] text-zinc-400 font-mono italic">Auto-sync</span>
                      ) : confirmDeleteCostId === item.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => void handleDeleteCost(item.id, item.item)}
                            className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-semibold transition cursor-pointer"
                          >
                            Xóa
                          </button>
                          <button
                            onClick={() => setConfirmDeleteCostId(null)}
                            className="px-2 py-0.5 rounded bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-[10px] font-semibold transition cursor-pointer"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteCostId(item.id)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          title="Xóa định mức"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
