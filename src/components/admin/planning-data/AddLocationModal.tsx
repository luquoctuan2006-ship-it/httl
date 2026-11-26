import React from 'react';
import { MapPin, X, Plus } from 'lucide-react';
import type { NewLocationForm } from './planningDataTypes';

interface AddLocationModalProps {
  isAddModalOpen: boolean;
  setIsAddModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  newLocationForm: NewLocationForm;
  setNewLocationForm: React.Dispatch<React.SetStateAction<NewLocationForm>>;
  handleCreateLocation: (event: React.FormEvent) => Promise<void>;
}

export const AddLocationModal: React.FC<AddLocationModalProps> = (props) => {
  const { isAddModalOpen, setIsAddModalOpen, newLocationForm, setNewLocationForm, handleCreateLocation } = props;
  return (
    <>
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 backdrop-blur-xs p-4 animate-fade-in">
          <div className="relative w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl space-y-4 text-zinc-900">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-teal-700" />
                <h3 className="font-bold text-zinc-950 text-base">Thêm Địa Điểm Du Lịch Mới</h3>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateLocation} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-1">
                  <label className="text-zinc-700 font-semibold block mb-1">Mã Code *</label>
                  <input
                    type="text"
                    required
                    value={newLocationForm.code}
                    onChange={(e) => setNewLocationForm({ ...newLocationForm, code: e.target.value })}
                    className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-zinc-900 font-mono focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-zinc-700 font-semibold block mb-1">Tên Địa Điểm *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ví dụ: Lăng Tự Đức"
                    value={newLocationForm.name}
                    onChange={(e) => setNewLocationForm({ ...newLocationForm, name: e.target.value })}
                    className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-zinc-700 font-semibold block mb-1">Vĩ độ (Lat) *</label>
                  <input
                    type="text"
                    required
                    placeholder="16.4698"
                    value={newLocationForm.lat}
                    onChange={(e) => setNewLocationForm({ ...newLocationForm, lat: e.target.value })}
                    className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-zinc-900 font-mono placeholder-zinc-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                </div>
                <div>
                  <label className="text-zinc-700 font-semibold block mb-1">Kinh độ (Lng) *</label>
                  <input
                    type="text"
                    required
                    placeholder="107.578"
                    value={newLocationForm.lng}
                    onChange={(e) => setNewLocationForm({ ...newLocationForm, lng: e.target.value })}
                    className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-zinc-900 font-mono placeholder-zinc-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-zinc-700 font-semibold block mb-1">Loại hình</label>
                  <select
                    value={newLocationForm.category}
                    onChange={(e) => setNewLocationForm({ ...newLocationForm, category: e.target.value })}
                    className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-2.5 text-zinc-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  >
                    <option value="culture">Văn hóa</option>
                    <option value="nature">Thiên nhiên</option>
                    <option value="entertainment">Vui chơi</option>
                    <option value="food">Ăn uống</option>
                    <option value="stay">Lưu trú</option>
                  </select>
                </div>
                <div>
                  <label className="text-zinc-700 font-semibold block mb-1">Giờ mở cửa</label>
                  <input
                    type="text"
                    placeholder="07:30 - 17:30"
                    value={newLocationForm.openHours}
                    onChange={(e) => setNewLocationForm({ ...newLocationForm, openHours: e.target.value })}
                    className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                </div>
                <div>
                  <label className="text-zinc-700 font-semibold block mb-1">Giá vé tham khảo</label>
                  <input
                    type="text"
                    placeholder="150.000 ₫"
                    value={newLocationForm.ticketPrice}
                    onChange={(e) => setNewLocationForm({ ...newLocationForm, ticketPrice: e.target.value })}
                    className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                </div>
              </div>

              <div>
                <label className="text-zinc-700 font-semibold block mb-1">Mô tả / Lưu ý điều phối</label>
                <textarea
                  rows={2}
                  placeholder="Thông tin đặc điểm, thời lượng khuyến nghị cho AI..."
                  value={newLocationForm.description}
                  onChange={(e) => setNewLocationForm({ ...newLocationForm, description: e.target.value })}
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2.5 text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="h-9 px-4 rounded-xl bg-white hover:bg-zinc-50 border border-zinc-200 text-zinc-700 font-semibold transition cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="h-9 flex items-center gap-1.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold shadow-xs transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Lưu Địa Điểm</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
