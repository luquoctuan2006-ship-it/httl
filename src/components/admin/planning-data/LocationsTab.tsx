import React from 'react';
import { AlertTriangle, Search, X, EyeOff, Eye, Edit2, Trash2 } from 'lucide-react';
import type { Waypoint } from './planningDataTypes';

interface LocationsTabProps {
  activeSubTab: string;
  totalInvalidCount: number;
  filterInvalidOnly: boolean;
  setFilterInvalidOnly: React.Dispatch<React.SetStateAction<boolean>>;
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  categoryFilter: string;
  setCategoryFilter: React.Dispatch<React.SetStateAction<string>>;
  filteredLocations: Waypoint[];
  checkDataValidation: (waypoint: Waypoint) => string[];
  handleToggleHide: (id: string) => Promise<void>;
  setEditingWaypoint: React.Dispatch<React.SetStateAction<Waypoint | null>>;
  confirmDeleteId: string | null;
  setConfirmDeleteId: React.Dispatch<React.SetStateAction<string | null>>;
  handleDeleteLocation: (id: string, name: string) => Promise<void>;
}

export const LocationsTab: React.FC<LocationsTabProps> = (props) => {
  const { activeSubTab, totalInvalidCount, filterInvalidOnly, setFilterInvalidOnly, searchQuery, setSearchQuery, categoryFilter, setCategoryFilter, filteredLocations, checkDataValidation, handleToggleHide, setEditingWaypoint, confirmDeleteId, setConfirmDeleteId, handleDeleteLocation } = props;
  return (
    <>
      {activeSubTab === 'locations' && (
        <div className="space-y-4">
          {/* Cảnh báo Dữ liệu Thiếu / Lỗi nếu có */}
          {totalInvalidCount > 0 && (
            <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <strong className="text-amber-950">Phát hiện <span className="tabular-nums">{totalInvalidCount}</span> địa điểm có dữ liệu chưa hoàn thiện!</strong>
                  <p className="text-amber-800 text-[11px] mt-0.5">
                    Tọa độ ngoài phạm vi Việt Nam hoặc thiếu giờ mở cửa / giá vé có thể khiến AI ước lượng lịch trình thiếu chính xác.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setFilterInvalidOnly(!filterInvalidOnly)}
                className={`h-8 px-3 rounded-lg font-semibold text-xs transition whitespace-nowrap shrink-0 cursor-pointer ${
                  filterInvalidOnly
                    ? 'bg-amber-600 text-white hover:bg-amber-700'
                    : 'bg-white hover:bg-amber-100/70 text-amber-900 border border-amber-300'
                }`}
              >
                {filterInvalidOnly ? 'Xem tất cả' : 'Lọc điểm cần sửa'}
              </button>
            </div>
          )}

          {/* Search & Category Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xs">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm địa điểm theo tên hoặc mã..."
                className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl pl-9 pr-8 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-900 cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Phân loại Type Filter */}
            <div className="inline-flex items-center gap-1 bg-zinc-100 p-1 rounded-xl overflow-x-auto">
              {[
                { id: 'all', label: 'Tất cả loại hình' },
                { id: 'nature', label: 'Thiên nhiên' },
                { id: 'food', label: 'Ăn uống' },
                { id: 'entertainment', label: 'Vui chơi' },
                { id: 'culture', label: 'Văn hóa' },
                { id: 'stay', label: 'Lưu trú' },
              ].map((c) => (
                <button
                  key={c.id}
                  onClick={() => setCategoryFilter(c.id)}
                  className={`h-7 px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                    categoryFilter === c.id
                      ? 'bg-[#142423] text-white shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Grid of Locations */}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredLocations.map((wp) => {
              const issues = checkDataValidation(wp);
              const hasIssues = issues.length > 0;
              const catLabels: Record<string, string> = {
                nature: 'Thiên nhiên',
                food: 'Ăn uống',
                entertainment: 'Vui chơi',
                culture: 'Văn hóa',
                stay: 'Lưu trú',
              };

              return (
                <div
                  key={wp.id}
                  className={`rounded-2xl border p-5 shadow-2xs transition space-y-3 bg-white ${
                    wp.isHidden
                      ? 'border-zinc-200 opacity-65'
                      : hasIssues
                      ? 'border-amber-300 bg-amber-50/20'
                      : 'border-zinc-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-teal-700 tabular-nums">{wp.code}</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-100 text-zinc-700 border border-zinc-200">
                          {catLabels[wp.category || 'culture'] || wp.category}
                        </span>
                        {wp.isHidden && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            Đang ẩn
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-zinc-950 text-base mt-1">{wp.name}</h3>
                      <p className="text-xs text-zinc-500 font-mono tabular-nums mt-0.5">
                        Tọa độ: {wp.lat}, {wp.lng}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleToggleHide(wp.id)}
                        title={wp.isHidden ? 'Hiển thị lại địa điểm' : 'Ẩn địa điểm khỏi gợi ý'}
                        className={`p-1.5 rounded-lg border transition cursor-pointer ${
                          wp.isHidden
                            ? 'bg-zinc-100 text-zinc-500 border-zinc-200 hover:text-zinc-900'
                            : 'bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100'
                        }`}
                      >
                        {wp.isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={() => setEditingWaypoint(wp)}
                        title="Chỉnh sửa thông tin"
                        className="p-1.5 rounded-lg bg-white hover:bg-teal-50 text-teal-700 border border-zinc-200 transition cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === wp.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => void handleDeleteLocation(wp.id, wp.name)}
                            className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-semibold transition cursor-pointer"
                          >
                            Xóa
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-[10px] font-semibold transition cursor-pointer"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(wp.id)}
                          title="Xóa địa điểm"
                          className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-zinc-200 hover:border-rose-200 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-zinc-100">
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-2.5">
                      <span className="text-[10px] text-zinc-500 block">Giờ mở cửa</span>
                      <strong className="text-zinc-900 tabular-nums">{wp.openHours || 'Chưa cập nhật'}</strong>
                    </div>
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-2.5">
                      <span className="text-[10px] text-zinc-500 block">Giá vé tham khảo</span>
                      <strong className="text-teal-700 tabular-nums">{wp.ticketPrice || 'Miễn phí'}</strong>
                    </div>
                  </div>

                  {wp.description && (
                    <p className="text-xs text-zinc-600 line-clamp-2">{wp.description}</p>
                  )}

                  {/* Cảnh báo lỗi dữ liệu */}
                  {hasIssues && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900 space-y-0.5">
                      <div className="font-bold flex items-center gap-1 text-[10px] uppercase text-amber-800">
                        <AlertTriangle className="w-3 h-3 text-amber-600" />
                        Cần bổ sung:
                      </div>
                      {issues.map((iss, i) => (
                        <div key={i} className="text-amber-800 text-[10px]">· {iss}</div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
};
