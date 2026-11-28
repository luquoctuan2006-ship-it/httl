import { Edit2, Plus, X } from 'lucide-react';
import { PlaceAutocompleteInput } from '../../common/PlaceAutocompleteInput';
import type { ManualPlannerTabProps } from './ManualPlannerTab';

type ManualActivityFormProps = Pick<
  ManualPlannerTabProps,
  | 'isActivityFormOpen'
  | 'setIsActivityFormOpen'
  | 'onSaveActivity'
  | 'actFormError'
  | 'editingActivityId'
  | 'actTitle'
  | 'setActTitle'
  | 'actType'
  | 'setActType'
  | 'actTimeStart'
  | 'setActTimeStart'
  | 'actTimeEnd'
  | 'setActTimeEnd'
  | 'actLocation'
  | 'setActLocation'
  | 'actCoordinates'
  | 'setActCoordinates'
  | 'actCost'
  | 'setActCost'
  | 'actDetails'
  | 'setActDetails'
  | 'activeDayIndex'
>;

export function ManualActivityForm(props: ManualActivityFormProps) {
  const {
    isActivityFormOpen,
    setIsActivityFormOpen,
    onSaveActivity,
    actFormError,
    editingActivityId,
    actTitle,
    setActTitle,
    actType,
    setActType,
    actTimeStart,
    setActTimeStart,
    actTimeEnd,
    setActTimeEnd,
    actLocation,
    setActLocation,
    actCoordinates,
    setActCoordinates,
    actCost,
    setActCost,
    actDetails,
    setActDetails,
    activeDayIndex,
  } = props;

  return (
    <>
                {/* Form Thêm / Chỉnh sửa hoạt động (Inline Form) */}
                {isActivityFormOpen && (
                  <form
                    onSubmit={onSaveActivity}
                    className="p-4 bg-teal-50/50 rounded-2xl border border-teal-200 space-y-3 animate-in fade-in slide-in-from-top-2"
                  >
                    <div className="flex items-center justify-between border-b border-teal-200 pb-2">
                      <h5 className="text-xs font-black text-zinc-950 flex items-center gap-1.5">
                        {editingActivityId ? (
                          <>
                            <Edit2 className="w-3.5 h-3.5 text-teal-700" />
                            <span>Chỉnh sửa hoạt động</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5 text-teal-700" />
                            <span>Thêm hoạt động mới vào Ngày {activeDayIndex}</span>
                          </>
                        )}
                      </h5>
                      <button
                        type="button"
                        onClick={() => setIsActivityFormOpen(false)}
                        className="text-zinc-400 hover:text-zinc-700 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {actFormError && (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold rounded-lg">
                        {actFormError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
                      <div className="sm:col-span-8">
                        <label className="block font-bold text-zinc-800 mb-1">
                          Tên hoạt động / Điểm tham quan <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={actTitle}
                          onChange={(e) => setActTitle(e.target.value)}
                          placeholder="VD: Tham quan Tháp Bà Ponagar / Dùng cơm trưa nem nướng"
                          className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 bg-white font-medium outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block font-bold text-zinc-800 mb-1">Phân loại</label>
                        <select
                          value={actType}
                          onChange={(e) => setActType(e.target.value as any)}
                          className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 bg-white font-medium outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                        >
                          <option value="sightseeing">Tham quan</option>
                          <option value="meal">Ăn uống</option>
                          <option value="transport">Di chuyển</option>
                          <option value="hotel">Khách sạn / Lưu trú</option>
                          <option value="checkin">Check-in / Nhận phòng</option>
                          <option value="briefing">Điều hành / Tập trung</option>
                        </select>
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block font-bold text-zinc-800 mb-1">Giờ bắt đầu</label>
                        <input
                          type="time"
                          value={actTimeStart}
                          onChange={(e) => setActTimeStart(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 bg-white font-mono outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block font-bold text-zinc-800 mb-1">Giờ kết thúc</label>
                        <input
                          type="time"
                          value={actTimeEnd}
                          onChange={(e) => setActTimeEnd(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 bg-white font-mono outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block font-bold text-zinc-800 mb-1">Chi phí dự kiến (VNĐ)</label>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={actCost}
                          onChange={(e) => {
                            if (e.target.value === '') {
                              setActCost('');
                              return;
                            }
                            const val = Number(e.target.value);
                            setActCost(Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0);
                          }}
                          placeholder="VD: 500000"
                          className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 bg-white font-mono outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 tabular-nums"
                        />
                      </div>

                      <div className="sm:col-span-12">
                        <label className="block font-bold text-zinc-800 mb-1">Địa điểm cụ thể</label>
                        <PlaceAutocompleteInput
                          value={actLocation}
                          onChangeText={setActLocation}
                          coordinates={actCoordinates}
                          onChangeCoordinates={setActCoordinates}
                          placeholder="VD: Tháp Bà Ponagar, Nha Trang hoặc tìm địa điểm trên bản đồ"
                          inputClassName="w-full pl-8 pr-8 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                        />
                      </div>

                      <div className="sm:col-span-12">
                        <label className="block font-bold text-zinc-800 mb-1">
                          Chi tiết / Yêu cầu vận hành
                        </label>
                        <input
                          type="text"
                          value={actDetails}
                          onChange={(e) => setActDetails(e.target.value)}
                          placeholder="VD: Vé tham quan đã đặt trước, HDV liên hệ ban quản lý trước 15 phút"
                          className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 bg-white outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-teal-200">
                      <button
                        type="button"
                        onClick={() => setIsActivityFormOpen(false)}
                        className="h-9 px-3 rounded-xl text-zinc-600 hover:bg-zinc-200/70 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        className="h-9 px-4 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {editingActivityId ? 'Cập nhật hoạt động' : 'Lưu hoạt động vào Ngày ' + activeDayIndex}
                      </button>
                    </div>
                  </form>
                )}


    </>
  );
}
