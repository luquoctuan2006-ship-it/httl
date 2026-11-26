/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Calendar, MapPin, Plus, Edit2, Trash2, AlertTriangle, Copy, ArrowUpDown, Filter, KeyRound } from 'lucide-react';
import { TripData } from '../../types/travel';
import { isUserTripOwnerOrAdmin } from '../../utils/trip/tripJoinHelpers';

interface TripsListViewProps {
  trips: TripData[];
  currentTrip: TripData | null;
  onSelectTrip: (trip: TripData) => void;
  onOpenCreateModal: () => void;
  onOpenJoinModal?: () => void;
  onEditTrip?: (trip: TripData) => void;
  onDeleteTrip?: (tripId: string) => void;
  onCloneTrip?: (trip: TripData) => void;
  readOnly?: boolean;
  isAdmin?: boolean;
  currentUserUid?: string;
  searchQuery?: string;
  onClearSearch?: () => void;
}

type StatusFilter = 'all' | TripData['status'];
type SortMode = 'recent' | 'title_asc' | 'budget_desc' | 'days_desc';

export const TripsListView: React.FC<TripsListViewProps> = ({
  trips,
  currentTrip,
  onSelectTrip,
  onOpenCreateModal,
  onOpenJoinModal,
  onEditTrip,
  onDeleteTrip,
  onCloneTrip,
  readOnly = false,
  isAdmin = false,
  currentUserUid,
  searchQuery = '',
  onClearSearch,
}) => {
  const [tripToDelete, setTripToDelete] = useState<TripData | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const normalizedQuery = (searchQuery || '').trim().toLowerCase();

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: trips.length,
      'Chuẩn bị': 0,
      'Đang vận hành': 0,
      'Hoàn thành': 0,
    };
    for (const t of trips) {
      if (t.status in counts) {
        counts[t.status] += 1;
      }
    }
    return counts;
  }, [trips]);

  const hasAnyOwnedTrip = useMemo(
    () =>
      trips.some((t) =>
        isUserTripOwnerOrAdmin(t, currentUserUid, isAdmin ? 'admin' : 'user'),
      ),
    [trips, currentUserUid, isAdmin],
  );

  const effectiveSortMode: SortMode =
    sortMode === 'budget_desc' && !hasAnyOwnedTrip ? 'recent' : sortMode;

  const filteredTrips = useMemo(() => {
    const matched = trips.filter((trip) => {
      if (statusFilter !== 'all' && trip.status !== statusFilter) return false;
      if (!normalizedQuery) return true;
      return (
        trip.title.toLowerCase().includes(normalizedQuery) ||
        trip.code.toLowerCase().includes(normalizedQuery) ||
        trip.originFull.toLowerCase().includes(normalizedQuery) ||
        trip.destinationFull.toLowerCase().includes(normalizedQuery) ||
        trip.status.toLowerCase().includes(normalizedQuery)
      );
    });

    if (effectiveSortMode === 'title_asc') {
      return [...matched].sort((a, b) => a.title.localeCompare(b.title, 'vi'));
    }
    if (effectiveSortMode === 'budget_desc') {
      return [...matched].sort((a, b) => (b.budgetTotal || 0) - (a.budgetTotal || 0));
    }
    if (effectiveSortMode === 'days_desc') {
      return [...matched].sort((a, b) => (b.totalDays || 0) - (a.totalDays || 0));
    }
    return matched;
  }, [trips, statusFilter, normalizedQuery, effectiveSortMode]);

  const confirmDelete = () => {
    if (tripToDelete && onDeleteTrip) {
      onDeleteTrip(tripToDelete.id);
      setTripToDelete(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-950">Danh sách Chuyến đi</h2>
          <p className="text-xs font-medium text-zinc-500 mt-0.5 tabular-nums">
            {trips.length} chuyến đi đang lưu trong hệ thống · Quản lý, lọc, nhân bản làm mẫu và sắp xếp lịch trình
          </p>
        </div>
        {!readOnly && (
          <div className="flex items-center gap-2 flex-wrap">
            {onOpenJoinModal && (
              <button
                type="button"
                onClick={onOpenJoinModal}
                className="h-9 flex items-center gap-2 px-3.5 bg-white hover:bg-zinc-50 text-zinc-800 border border-zinc-200 hover:border-teal-600 text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap"
              >
                <KeyRound className="w-4 h-4 text-teal-700" />
                <span>Tham gia bằng mã</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCreateModal}
              className="h-9 flex items-center gap-2 px-4 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{isAdmin ? 'Tạo tour tự động' : 'Tạo tour mới'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Bộ lọc trạng thái & Sắp xếp */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-zinc-200">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1 mr-1">
            <Filter className="w-3.5 h-3.5" />
            Trạng thái:
          </span>
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'Đang vận hành', label: 'Đang vận hành' },
              { id: 'Chuẩn bị', label: 'Chuẩn bị' },
              { id: 'Hoàn thành', label: 'Hoàn thành' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setStatusFilter(item.id)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap tabular-nums ${
                statusFilter === item.id
                  ? item.id === 'Đang vận hành'
                    ? 'bg-amber-600 text-white'
                    : item.id === 'Hoàn thành'
                      ? 'bg-[#142423] text-white'
                      : 'bg-teal-700 text-white'
                  : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
              }`}
            >
              {item.label} ({statusCounts[item.id]})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400" />
          <label className="font-semibold text-zinc-500">Sắp xếp:</label>
          <select
            value={effectiveSortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="h-8 px-2.5 rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-800 font-semibold outline-none focus:border-teal-700 cursor-pointer"
          >
            <option value="recent">Mới cập nhật</option>
            <option value="title_asc">Tên tour (A → Z)</option>
            {hasAnyOwnedTrip && <option value="budget_desc">Ngân sách cao nhất</option>}
            <option value="days_desc">Số ngày dài nhất</option>
          </select>
        </div>
      </div>

      {normalizedQuery && (
        <div className="p-3 bg-teal-50 border border-teal-200 rounded-xl flex items-center justify-between text-xs text-teal-950">
          <span>Tìm kiếm chuyến đi theo: <strong>&quot;{searchQuery}&quot;</strong> ({filteredTrips.length} kết quả)</span>
          {onClearSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="font-semibold text-teal-700 hover:underline cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredTrips.map((trip) => {
          const isCurrent = currentTrip?.id === trip.id;
          const isOwnerOrAdmin = isUserTripOwnerOrAdmin(trip, currentUserUid, isAdmin ? 'admin' : 'user');
          const route = `${trip.originFull} → ${trip.destinationFull}`;
          const budget = `${((trip.budgetTotal || 0) / 1_000_000).toLocaleString('vi-VN')} triệu`;
          return (
            <div
              key={trip.id}
              onClick={() => onSelectTrip(trip)}
              className={`p-5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between group relative ${
                isCurrent
                  ? 'bg-white border-2 border-teal-700 ring-4 ring-teal-700/10'
                  : 'bg-white border-zinc-200 hover:border-teal-500'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-2 gap-2">
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <span className="font-mono font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                      {trip.code}
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        trip.status === 'Đang vận hành'
                          ? 'text-amber-700'
                          : trip.status === 'Hoàn thành'
                            ? 'text-emerald-700'
                            : 'text-teal-700'
                      }`}
                    >
                      · {trip.status}
                    </span>
                    {!isOwnerOrAdmin && (
                      <span className="text-[11px] font-medium text-zinc-500">
                        · Hành khách
                      </span>
                    )}
                  </div>

                  {/* Actions: Clone, Edit & Delete buttons (Edit & Delete only for Owner/Admin) */}
                  {!readOnly && (
                    <div className="flex items-center gap-1 opacity-90 group-hover:opacity-100 transition shrink-0">
                      {onCloneTrip && isOwnerOrAdmin && (
                        <button
                          type="button"
                          title="Nhân bản làm tour mẫu mới"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloneTrip(trip);
                          }}
                          className="p-1.5 text-zinc-500 hover:text-teal-800 hover:bg-teal-50 rounded-lg transition cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onEditTrip && isOwnerOrAdmin && (
                        <button
                          type="button"
                          title="Sửa thông tin chuyến đi"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditTrip(trip);
                          }}
                          className="p-1.5 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-lg transition cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onDeleteTrip && isOwnerOrAdmin && (
                        <button
                          type="button"
                          title="Xóa chuyến đi"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTripToDelete(trip);
                          }}
                          className="p-1.5 text-zinc-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <h3 className="text-base font-bold text-zinc-950 mb-1 group-hover:text-teal-800 transition">
                  {trip.title}
                </h3>
                <div className="text-xs text-zinc-500 font-medium flex items-center gap-1.5 mb-3">
                  <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span className="truncate">{route || 'Chưa cập nhật tuyến đường'}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-500 tabular-nums">
                <span className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-teal-700" />
                  {trip.dates || `${trip.totalDays} ngày`}
                </span>
                <span className="font-semibold text-zinc-900">
                  {isOwnerOrAdmin ? `${budget} · ` : ''}{trip.membersTotal} khách
                </span>
              </div>
            </div>
          );
        })}

        {filteredTrips.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center space-y-3">
            <p className="text-sm text-zinc-500 font-medium">
              {trips.length === 0
                ? 'Bạn chưa có chuyến đi nào. Hãy tạo chuyến đi đầu tiên hoặc nhập mã tham gia để vào đoàn!'
                : 'Không có chuyến đi nào khớp với bộ lọc hiện tại.'}
            </p>
            {trips.length === 0 && !readOnly && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {onOpenJoinModal && (
                  <button
                    type="button"
                    onClick={onOpenJoinModal}
                    className="h-9 inline-flex items-center gap-2 px-4 bg-white border border-zinc-200 hover:border-teal-600 text-zinc-800 text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap"
                  >
                    <KeyRound className="w-4 h-4 text-teal-700" />
                    <span>Tham gia bằng mã</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenCreateModal}
                  className="h-9 inline-flex items-center gap-2 px-4 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tạo chuyến đi đầu tiên</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {tripToDelete && (
        <div className="fixed inset-0 z-50 bg-zinc-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white text-zinc-900 rounded-2xl max-w-md w-full border border-zinc-200 p-6 shadow-2xl">
            <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mb-4">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-zinc-950">Xác nhận xóa chuyến đi?</h3>
            <p className="text-xs text-zinc-600 mt-2 leading-relaxed">
              Bạn có chắc chắn muốn xóa chuyến đi <strong>&quot;{tripToDelete.title}&quot;</strong> (Mã: {tripToDelete.code})? Hành động này sẽ xóa toàn bộ lịch trình, thành viên và cảnh báo của chuyến đi này và không thể hoàn tác.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setTripToDelete(null)}
                className="h-9 px-4 text-xs font-semibold text-zinc-700 hover:text-zinc-950 bg-zinc-100 hover:bg-zinc-200 rounded-xl transition cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="h-9 px-4 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition cursor-pointer"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
