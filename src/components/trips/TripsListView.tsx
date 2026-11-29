/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Copy,
  Edit2,
  KeyRound,
  MapPin,
  MoreHorizontal,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  fetchDestinationCoverPhoto,
  getDestinationCoverImageSrc,
} from '../../services/destinationPhotoClient';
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

const TripCoverPhoto: React.FC<{ trip: Pick<TripData, 'coverImageUrl' | 'destinationFull' | 'originFull' | 'title'> }> = ({ trip }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const coverRetryRef = useRef(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(trip.coverImageUrl || null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    coverRetryRef.current = false;
    setPhotoUrl(trip.coverImageUrl || null);
    setLoadError(false);
    if (trip.coverImageUrl) return;

    let cancelled = false;
    const loadPhoto = () => {
      void fetchDestinationCoverPhoto({
        destination: trip.destinationFull,
        origin: trip.originFull,
        title: trip.title,
      }).then((photo) => {
        if (!cancelled) setPhotoUrl(photo?.url || null);
      });
    };

    const element = containerRef.current;
    if (!element || typeof IntersectionObserver === 'undefined') {
      loadPhoto();
      return () => {
        cancelled = true;
      };
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        loadPhoto();
      }
    }, { rootMargin: '200px' });
    observer.observe(element);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [trip.coverImageUrl, trip.destinationFull, trip.originFull, trip.title]);

  return (
    <div
      ref={containerRef}
      className="h-24 w-full overflow-hidden rounded-lg mb-3 border border-[#E6E4DF] bg-gradient-to-br from-[#DCEBE5] to-[#F7F6F3]"
    >
      {photoUrl && !loadError ? (
        <img
          src={getDestinationCoverImageSrc(photoUrl) || undefined}
          alt={trip.destinationFull ? `Cảnh quan ${trip.destinationFull}` : trip.title}
          referrerPolicy="strict-origin-when-cross-origin"
          onError={() => {
            setLoadError(true);
            if (!trip.coverImageUrl || coverRetryRef.current) return;
            coverRetryRef.current = true;
            void fetchDestinationCoverPhoto({
              destination: trip.destinationFull,
              origin: trip.originFull,
              title: trip.title,
              variant: 1,
            }).then((photo) => {
              if (photo?.url && photo.url !== trip.coverImageUrl) {
                setPhotoUrl(photo.url);
                setLoadError(false);
              }
            });
          }}
          className="w-full h-full object-cover object-center group-hover:scale-[1.02] transition-transform duration-300"
          loading="lazy"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center px-4 text-center text-xs font-medium text-[#1F6E58]">
          <MapPin className="w-3.5 h-3.5 mr-1.5 shrink-0" />
          <span className="line-clamp-1">{trip.destinationFull || 'Đang tìm ảnh điểm đến...'}</span>
        </div>
      )}
    </div>
  );
};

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
  const [openMenuTripId, setOpenMenuTripId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const normalizedQuery = (searchQuery || '').trim().toLowerCase();

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setOpenMenuTripId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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
    <section className="space-y-4 w-full min-w-0">
      <div className="pb-3 border-b border-[#E6E4DF] flex items-end justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1F6E58] tracking-tight">
            Danh sách chuyến đi
          </h2>
          <p className="text-xs text-[#9C6653] mt-0.5 tabular-nums">
            ↓ {trips.length} chuyến đi đang lưu · Chọn chuyến để mở lịch trình, bản đồ và ngân sách
          </p>
        </div>
        {!readOnly && (
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {onOpenJoinModal && (
              <button
                type="button"
                onClick={onOpenJoinModal}
                className="h-8 flex items-center gap-1.5 px-3 bg-white hover:bg-[#F7F6F3] text-[#2F3437] border border-[#E6E4DF] text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#1F6E58]" />
                <span>Tham gia bằng mã</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCreateModal}
              className="h-8 flex items-center gap-1.5 px-3.5 bg-[#1F6E58] hover:bg-[#185745] text-white text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAdmin ? 'Tạo tour mới' : 'Tạo chuyến đi'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Underline Status Filter & Sort Bar */}
      <div className="border-b border-[#E6E4DF] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto">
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
              className={`px-3 py-2.5 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap tabular-nums shrink-0 ${
                statusFilter === item.id
                  ? 'border-[#1F6E58] text-[#1F6E58]'
                  : 'border-transparent text-zinc-500 hover:text-[#2F3437]'
              }`}
            >
              {item.label} ({statusCounts[item.id]})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs pb-1.5">
          <label htmlFor="trips-sort-select" className="text-zinc-500 font-medium">
            Sắp xếp:
          </label>
          <select
            id="trips-sort-select"
            value={effectiveSortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="h-8 px-2.5 rounded-md border border-[#E6E4DF] bg-white text-[#2F3437] font-semibold outline-none focus:border-[#1F6E58] cursor-pointer"
          >
            <option value="recent">Mới cập nhật</option>
            <option value="title_asc">Tên tour (A → Z)</option>
            {hasAnyOwnedTrip && <option value="budget_desc">Ngân sách cao nhất</option>}
            <option value="days_desc">Số ngày dài nhất</option>
          </select>
        </div>
      </div>

      {normalizedQuery && (
        <div className="px-4 py-2.5 bg-[#EBF5F1] border border-[#CBE4DA] rounded-lg flex items-center justify-between text-xs text-[#1F6E58]">
          <span>Tìm kiếm chuyến đi theo: <strong>&quot;{searchQuery}&quot;</strong> ({filteredTrips.length} kết quả)</span>
          {onClearSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="font-semibold text-[#1F6E58] hover:underline cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}

      <div ref={menuContainerRef} className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {filteredTrips.map((trip) => {
          const isCurrent = currentTrip?.id === trip.id;
          const isOwnerOrAdmin = isUserTripOwnerOrAdmin(trip, currentUserUid, isAdmin ? 'admin' : 'user');
          const route = `${trip.originFull} → ${trip.destinationFull}`;
          const budget = `${((trip.budgetTotal || 0) / 1_000_000).toLocaleString('vi-VN')} triệu`;
          const hasOverflowActions = !readOnly && isOwnerOrAdmin && Boolean(onCloneTrip || onEditTrip || onDeleteTrip);
          const menuOpen = openMenuTripId === trip.id;

          return (
            <div
              key={trip.id}
              onClick={() => onSelectTrip(trip)}
              className={`p-4 rounded-xl border transition cursor-pointer flex flex-col justify-between group relative ${
                isCurrent
                  ? 'bg-[#EBF5F1]/45 border-[#1F6E58]'
                  : 'bg-[#F7F6F3]/60 border-[#E6E4DF] hover:bg-white hover:border-[#C5C2B9]'
              }`}
            >
              <div>
                <TripCoverPhoto trip={trip} />
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    <span className="font-mono font-bold text-[#1F6E58]">{trip.code}</span>
                    <span aria-hidden="true" className="text-zinc-300">·</span>
                    <span
                      className={`font-semibold ${
                        trip.status === 'Đang vận hành'
                          ? 'text-amber-700'
                          : trip.status === 'Hoàn thành'
                            ? 'text-[#1F6E58]'
                            : 'text-zinc-600'
                      }`}
                    >
                      {trip.status}
                    </span>
                    {!isOwnerOrAdmin && (
                      <>
                        <span aria-hidden="true" className="text-zinc-300">·</span>
                        <span className="text-zinc-500">Hành khách</span>
                      </>
                    )}
                    {isCurrent && (
                      <>
                        <span aria-hidden="true" className="text-zinc-300">·</span>
                        <span className="font-semibold text-[#1F6E58]">Đang mở</span>
                      </>
                    )}
                  </div>

                  {hasOverflowActions && (
                    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        aria-label={`Tùy chọn cho ${trip.title}`}
                        onClick={() => setOpenMenuTripId((prev) => (prev === trip.id ? null : trip.id))}
                        className="p-1.5 text-zinc-400 hover:text-[#2F3437] hover:bg-white rounded-md transition cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      {menuOpen && (
                        <div className="absolute right-0 mt-1 w-44 rounded-lg bg-white border border-[#E6E4DF] shadow-lg py-1 z-20 text-xs">
                          {onEditTrip && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuTripId(null);
                                onEditTrip(trip);
                              }}
                              className="w-full px-3 py-2 text-left text-[#2F3437] hover:bg-[#F7F6F3] font-medium flex items-center gap-2 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5 text-zinc-500" />
                              <span>Chỉnh sửa thông tin</span>
                            </button>
                          )}
                          {onCloneTrip && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuTripId(null);
                                onCloneTrip(trip);
                              }}
                              className="w-full px-3 py-2 text-left text-[#2F3437] hover:bg-[#F7F6F3] font-medium flex items-center gap-2 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5 text-zinc-500" />
                              <span>Nhân bản tour mới</span>
                            </button>
                          )}
                          {onDeleteTrip && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuTripId(null);
                                setTripToDelete(trip);
                              }}
                              className="w-full px-3 py-2 text-left text-rose-600 hover:bg-rose-50 font-medium flex items-center gap-2 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Xóa chuyến đi</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <h3 className="text-[15px] font-bold text-[#2F3437] mb-1 group-hover:text-[#1F6E58] transition truncate">
                  {trip.title}
                </h3>
                <div className="text-xs text-zinc-500 flex items-center gap-1.5 mb-3">
                  <MapPin className="w-3.5 h-3.5 text-[#1F6E58] shrink-0" />
                  <span className="truncate">{route || 'Chưa cập nhật tuyến đường'}</span>
                </div>
              </div>

              <div className="pt-2.5 border-t border-[#E6E4DF] flex items-center justify-between text-xs text-zinc-500 tabular-nums">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{trip.dates || `${trip.totalDays} ngày`}</span>
                </span>
                <span className="font-semibold text-[#2F3437]">
                  {isOwnerOrAdmin ? `${budget} · ` : ''}{trip.membersTotal} khách
                </span>
              </div>
            </div>
          );
        })}

        {filteredTrips.length === 0 && (
          <div className="col-span-full rounded-xl border border-dashed border-[#D6D3CB] bg-[#F7F6F3]/60 p-8 text-center space-y-3">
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
                    className="h-9 inline-flex items-center gap-2 px-4 bg-white border border-[#E6E4DF] hover:border-[#1F6E58] text-[#2F3437] text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap"
                  >
                    <KeyRound className="w-4 h-4 text-[#1F6E58]" />
                    <span>Tham gia bằng mã</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenCreateModal}
                  className="h-9 inline-flex items-center gap-2 px-4 bg-[#1F6E58] hover:bg-[#185745] text-white text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap"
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
          <div className="bg-white text-[#2F3437] rounded-xl max-w-md w-full border border-[#E6E4DF] p-6 shadow-2xl">
            <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mb-4">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-[#2F3437]">Xác nhận xóa chuyến đi?</h3>
            <p className="text-xs text-zinc-600 mt-2 leading-relaxed">
              Bạn có chắc chắn muốn xóa chuyến đi <strong>&quot;{tripToDelete.title}&quot;</strong> (Mã: {tripToDelete.code})? Hành động này sẽ xóa toàn bộ lịch trình, thành viên và cảnh báo của chuyến đi này và không thể hoàn tác.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setTripToDelete(null)}
                className="h-9 px-4 text-xs font-semibold text-[#2F3437] bg-[#F7F6F3] hover:bg-[#EFECE6] border border-[#E6E4DF] rounded-md transition cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="h-9 px-4 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition cursor-pointer"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
