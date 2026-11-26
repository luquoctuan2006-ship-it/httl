import React, { useState } from 'react';
import { X, Clock, MapPin, Tag, Edit3, Trash2, DollarSign, FileText } from 'lucide-react';
import { Activity } from '../../types/travel';
import { validateActivityTimeRange } from '../../utils/trip/tripSyncHelpers';
import { lookupCoordinates } from '../../utils/route/vietnamGeo';
import { PlaceAutocompleteInput, type PlaceCoordinates } from '../common/PlaceAutocompleteInput';

const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  sightseeing: 'Tham quan',
  meal: 'Ăn uống',
  transport: 'Di chuyển xe',
  hotel: 'Khách sạn / Lưu trú',
  checkin: 'Check-in / Lưu trú',
  briefing: 'Điều hành / Tập trung',
};

interface ActivityDetailModalProps {
  activity: Activity | null;
  onClose: () => void;
  onUpdateStatus?: (id: string, newStatus: Activity['status']) => void;
  onEditActivity?: (updatedActivity: Activity) => void;
  onDeleteActivity?: (id: string) => void;
  canEdit?: boolean;
}

export const ActivityDetailModal: React.FC<ActivityDetailModalProps> = ({
  activity,
  onClose,
  onUpdateStatus,
  onEditActivity,
  onDeleteActivity,
  canEdit = true,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState(activity?.title || '');
  const [timeStart, setTimeStart] = useState(activity?.timeStart || '08:00');
  const [timeEnd, setTimeEnd] = useState(activity?.timeEnd || '09:30');
  const [location, setLocation] = useState(activity?.location || '');
  const [coordinates, setCoordinates] = useState<PlaceCoordinates | undefined>(activity?.coordinates);
  const [cost, setCost] = useState(activity?.cost || 0);
  const [type, setType] = useState<Activity['type']>(activity?.type || 'sightseeing');
  const [details, setDetails] = useState(activity?.details || '');
  const [timeError, setTimeError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  React.useEffect(() => {
    if (activity) {
      setTitle(activity.title);
      setTimeStart(activity.timeStart);
      setTimeEnd(activity.timeEnd);
      setLocation(activity.location);
      setCoordinates(activity.coordinates);
      setCost(activity.cost || 0);
      setType(activity.type);
      setDetails(activity.details);
      setIsEditing(false);
      setTimeError(null);
      setConfirmingDelete(false);
    }
  }, [activity]);

  if (!activity) return null;

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !onEditActivity) return;
    const rangeErr = validateActivityTimeRange(timeStart, timeEnd);
    if (rangeErr) {
      setTimeError(rangeErr);
      return;
    }
    setTimeError(null);
    const cleanLocation = location.trim();
    const resolvedCoords = coordinates || lookupCoordinates(cleanLocation) || lookupCoordinates(title.trim());
    const nextCoords = resolvedCoords || undefined;
    const { coordinates: _oldCoords, ...baseActivity } = activity;

    const updated: Activity = {
      ...baseActivity,
      title: title.trim(),
      timeStart,
      timeEnd,
      location: cleanLocation,
      cost: Number(cost) || 0,
      type,
      details: details.trim(),
      ...(nextCoords ? { coordinates: nextCoords } : {}),
    };
    onEditActivity(updated);
    setIsEditing(false);
    onClose();
  };

  const handleDelete = () => {
    if (!onDeleteActivity) return;
    onDeleteActivity(activity.id);
    setConfirmingDelete(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white text-zinc-900 rounded-2xl max-w-md w-full border border-zinc-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="px-6 py-4 bg-white border-b border-zinc-200 text-zinc-950 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
              <Tag className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-zinc-950">
              {isEditing ? 'Chỉnh sửa hoạt động' : 'Chi tiết hoạt động lịch trình'}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            {canEdit && onEditActivity && !isEditing && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="w-8 h-8 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 transition text-zinc-600 hover:text-zinc-950 flex items-center justify-center cursor-pointer"
                title="Sửa thông tin"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 transition text-zinc-500 hover:text-zinc-900 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isEditing ? (
          <form onSubmit={handleSaveEdit} className="p-6 space-y-3.5 max-h-[75vh] overflow-y-auto">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Tên hoạt động</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-teal-700" /> Giờ bắt đầu
                </label>
                <input
                  type="time"
                  required
                  value={timeStart}
                  onChange={(e) => {
                    setTimeStart(e.target.value);
                    setTimeError(null);
                  }}
                  className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 text-xs font-mono focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-teal-700" /> Giờ kết thúc
                </label>
                <input
                  type="time"
                  required
                  value={timeEnd}
                  onChange={(e) => {
                    setTimeEnd(e.target.value);
                    setTimeError(null);
                  }}
                  className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 text-xs font-mono focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 outline-none"
                />
              </div>
            </div>

            {timeError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                {timeError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1 flex items-center gap-1">
                <MapPin className="w-3 h-3 text-teal-700" /> Địa điểm
              </label>
              <PlaceAutocompleteInput
                value={location}
                onChangeText={setLocation}
                coordinates={coordinates}
                onChangeCoordinates={setCoordinates}
                placeholder="Tìm địa điểm trên bản đồ hoặc nhập địa chỉ..."
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1 flex items-center gap-1">
                  <DollarSign className="w-3 h-3 text-teal-700" /> Chi phí (VNĐ)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={cost}
                  onChange={(e) => setCost(e.target.value === '' ? 0 : Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 text-xs font-mono font-bold focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Loại hoạt động</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as any)}
                  className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 text-xs focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 outline-none bg-white"
                >
                  <option value="sightseeing">Tham quan</option>
                  <option value="meal">Ăn uống</option>
                  <option value="transport">Di chuyển xe</option>
                  <option value="hotel">Khách sạn / Nghỉ ngơi</option>
                  <option value="checkin">Check-in / Nhận phòng</option>
                  <option value="briefing">Điều hành / Tập trung</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1 flex items-center gap-1">
                <FileText className="w-3 h-3 text-teal-700" /> Ghi chú điều hành
              </label>
              <textarea
                rows={2}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 outline-none resize-none"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="h-9 px-4 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 rounded-xl cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="h-9 px-5 text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white rounded-xl shadow-xs cursor-pointer"
              >
                Lưu thay đổi
              </button>
            </div>
          </form>
        ) : (
          <div className="p-6 space-y-4">
            <div>
              <div className="text-xs font-mono font-bold text-teal-800 bg-teal-50 px-2.5 py-0.5 rounded-md inline-block mb-1.5 border border-teal-200 tabular-nums">
                {activity.timeStart} — {activity.timeEnd}
              </div>
              <h4 className="text-base font-bold text-zinc-950 leading-snug">
                {activity.title}
              </h4>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 font-medium mt-1">
                <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span>{activity.location}</span>
                {activity.coordinates ? (
                  <span className="text-[10px] font-mono bg-teal-50 text-teal-800 border border-teal-200 px-1.5 py-0.5 rounded tabular-nums">
                    {activity.coordinates.lat.toFixed(4)}, {activity.coordinates.lng.toFixed(4)}
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded">
                    Chưa có tọa độ
                  </span>
                )}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-zinc-500 font-medium">Trạng thái hiện tại:</span>
                <span className="font-semibold text-zinc-950 bg-white px-2 py-0.5 rounded border border-zinc-200">
                  {activity.status}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500 font-medium">Phân loại:</span>
                <span className="font-semibold text-zinc-800 text-xs">
                  {ACTIVITY_TYPE_LABELS[activity.type] || activity.type}
                </span>
              </div>
              {canEdit && activity.cost !== undefined && activity.cost > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500 font-medium">Chi phí dự toán/thực tế:</span>
                  <span className="font-mono font-bold text-zinc-950 bg-white px-2 py-0.5 rounded border border-zinc-200 tabular-nums">
                    {activity.cost.toLocaleString('vi-VN')} ₫
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-zinc-200">
                <span className="text-zinc-500 font-medium block mb-1">Ghi chú điều hành:</span>
                <p className="text-zinc-700 leading-relaxed font-normal">{activity.details}</p>
              </div>
            </div>

            {canEdit && onUpdateStatus && (
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Cập nhật nhanh tiến độ:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { onUpdateStatus(activity.id, 'Hoàn tất'); onClose(); }}
                    className="h-9 px-3 rounded-xl text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white transition cursor-pointer"
                  >
                    Đánh dấu Hoàn tất
                  </button>
                  <button
                    type="button"
                    onClick={() => { onUpdateStatus(activity.id, 'Đang diễn ra'); onClose(); }}
                    className="h-9 px-3 rounded-xl text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition cursor-pointer"
                  >
                    Đang diễn ra
                  </button>
                  <button
                    type="button"
                    onClick={() => { onUpdateStatus(activity.id, 'Cần xử lý'); onClose(); }}
                    className="h-9 px-3 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer"
                  >
                    Báo động Cần xử lý
                  </button>
                  <button
                    type="button"
                    onClick={() => { onUpdateStatus(activity.id, 'Đã xác nhận'); onClose(); }}
                    className="h-9 px-3 rounded-xl text-xs font-semibold bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 transition cursor-pointer"
                  >
                    Đã xác nhận
                  </button>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-2 flex-wrap">
              {canEdit && onDeleteActivity ? (
                confirmingDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-rose-700">Xóa hoạt động này?</span>
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="h-8 px-2.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition cursor-pointer"
                    >
                      Xác nhận xóa
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(false)}
                      className="h-8 px-2.5 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 rounded-lg cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    className="h-8 flex items-center gap-1 px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa hoạt động</span>
                  </button>
                )
              ) : <span />}

              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 text-xs font-semibold bg-[#142423] text-white rounded-xl hover:bg-[#192B29] transition cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

