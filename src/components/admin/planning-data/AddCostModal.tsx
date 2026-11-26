import React from 'react';
import { DollarSign, X, Plus } from 'lucide-react';
import type { NewCostForm } from './planningDataTypes';

interface AddCostModalProps {
  isAddCostOpen: boolean;
  setIsAddCostOpen: React.Dispatch<React.SetStateAction<boolean>>;
  newCostForm: NewCostForm;
  setNewCostForm: React.Dispatch<React.SetStateAction<NewCostForm>>;
  handleCreateCost: (event: React.FormEvent) => Promise<void>;
}

export const AddCostModal: React.FC<AddCostModalProps> = (props) => {
  const { isAddCostOpen, setIsAddCostOpen, newCostForm, setNewCostForm, handleCreateCost } = props;
  return (
    <>
      {isAddCostOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 backdrop-blur-xs p-4 animate-fade-in">
          <div className="relative w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl space-y-4 text-zinc-900">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200">
              <div className="flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-teal-700" />
                <h3 className="font-bold text-zinc-950 text-base">Thêm Định Mức Chi Phí</h3>
              </div>
              <button
                onClick={() => setIsAddCostOpen(false)}
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCost} className="space-y-3.5 text-xs">
              <div>
                <label className="text-zinc-700 font-semibold block mb-1">Hạng mục chi tiêu</label>
                <select
                  value={newCostForm.category}
                  onChange={(e) => setNewCostForm({ ...newCostForm, category: e.target.value })}
                  className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-zinc-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                >
                  <option value="Vé tham quan">Vé tham quan</option>
                  <option value="Ăn uống">Ăn uống</option>
                  <option value="Lưu trú">Lưu trú</option>
                  <option value="Phương tiện">Phương tiện</option>
                  <option value="Hướng dẫn viên">Hướng dẫn viên</option>
                  <option value="Dự phòng">Dự phòng</option>
                </select>
              </div>

              <div>
                <label className="text-zinc-700 font-semibold block mb-1">Tên dịch vụ / Khoản mục *</label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Buffet trưa nhà hàng 4 sao"
                  value={newCostForm.item}
                  onChange={(e) => setNewCostForm({ ...newCostForm, item: e.target.value })}
                  className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                />
              </div>

              <div>
                <label className="text-zinc-700 font-semibold block mb-1">Đơn giá tham khảo *</label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: 250.000 ₫ / suất"
                  value={newCostForm.price}
                  onChange={(e) => setNewCostForm({ ...newCostForm, price: e.target.value })}
                  className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-zinc-900 placeholder-zinc-400 font-mono focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                />
              </div>

              <div>
                <label className="text-zinc-700 font-semibold block mb-1">Ghi chú định mức</label>
                <input
                  type="text"
                  placeholder="Áp dụng cho đoàn từ 10 khách trở lên..."
                  value={newCostForm.note}
                  onChange={(e) => setNewCostForm({ ...newCostForm, note: e.target.value })}
                  className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddCostOpen(false)}
                  className="h-9 px-4 rounded-xl bg-white hover:bg-zinc-50 border border-zinc-200 text-zinc-700 font-semibold transition cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="h-9 flex items-center gap-1.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold shadow-xs transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Lưu Định Mức</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
