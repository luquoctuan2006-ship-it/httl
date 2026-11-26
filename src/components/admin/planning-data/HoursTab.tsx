import React from 'react';
import { Edit2 } from 'lucide-react';
import type { Waypoint, OperatingHoursItem } from './planningDataTypes';

interface HoursTabProps {
  activeSubTab: string;
  locations: Waypoint[];
  dynamicOperatingHours: OperatingHoursItem[];
  setEditingWaypoint: React.Dispatch<React.SetStateAction<Waypoint | null>>;
}

export const HoursTab: React.FC<HoursTabProps> = (props) => {
  const { activeSubTab, locations, dynamicOperatingHours, setEditingWaypoint } = props;
  return (
    <>
      {activeSubTab === 'hours' && (
        <div className="space-y-4">
          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 block">Tổng điểm tham quan</span>
              <span className="text-xl font-bold text-zinc-950 tabular-nums mt-1 block">{locations.length} điểm</span>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700 block">Mở cửa sớm (≤ 07:30)</span>
              <span className="text-xl font-bold text-teal-700 tabular-nums mt-1 block">
                {dynamicOperatingHours.filter((h) => h.open <= '07:30').length} điểm
              </span>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 block">Mở tối muộn / 24h</span>
              <span className="text-xl font-bold text-amber-700 tabular-nums mt-1 block">
                {dynamicOperatingHours.filter((h) => h.close >= '20:00' || h.openHours.includes('24')).length} điểm
              </span>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 block">Miễn phí vé</span>
              <span className="text-xl font-bold text-emerald-700 tabular-nums mt-1 block">
                {dynamicOperatingHours.filter((h) => h.ticketPrice === 'Miễn phí' || h.ticketPrice.includes('0')).length} điểm
              </span>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xs">
            <div className="grid grid-cols-12 gap-3 bg-zinc-50 px-6 py-3 text-[11px] font-bold uppercase tracking-wider text-zinc-500 border-b border-zinc-200">
              <span className="col-span-4">Điểm tham quan &amp; Danh mục</span>
              <span className="col-span-3">Giờ mở / Đóng cửa</span>
              <span className="col-span-2">Thời lượng khuyến nghị</span>
              <span className="col-span-2">Ghi chú điều phối</span>
              <span className="col-span-1 text-right">Thao tác</span>
            </div>
            <div className="divide-y divide-zinc-100">
              {dynamicOperatingHours.length === 0 ? (
                <div className="p-8 text-center text-zinc-500 text-xs">
                  Chưa có địa điểm nào trong cơ sở dữ liệu. Vui lòng thêm điểm ở Tab 1.
                </div>
              ) : (
                dynamicOperatingHours.map((item) => (
                  <div key={item.id} className="grid grid-cols-12 gap-3 items-center px-6 py-4 text-xs hover:bg-zinc-50/80 transition">
                    <div className="col-span-4 flex items-center gap-2.5">
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200 shrink-0 tabular-nums">
                        {item.code}
                      </span>
                      <div>
                        <strong className="font-bold text-zinc-950 text-sm block">{item.place}</strong>
                        <span className="text-[10px] text-teal-700 uppercase font-semibold tracking-wider">
                          {item.category === 'nature' ? 'Thiên nhiên' : item.category === 'culture' ? 'Văn hóa' : item.category === 'entertainment' ? 'Vui chơi' : item.category === 'food' ? 'Ăn uống' : 'Lưu trú'}
                        </span>
                      </div>
                    </div>
                    <span className="col-span-3 text-teal-700 font-mono font-bold tabular-nums">
                      {item.openHours}
                    </span>
                    <span className="col-span-2 text-amber-700 font-semibold tabular-nums">{item.duration}</span>
                    <span className="col-span-2 text-zinc-500 truncate" title={item.note}>{item.note}</span>
                    <div className="col-span-1 flex justify-end">
                      <button
                        onClick={() => setEditingWaypoint(item.rawWaypoint)}
                        className="p-1.5 rounded-lg bg-white hover:bg-teal-50 text-teal-700 border border-zinc-200 transition cursor-pointer"
                        title="Chỉnh sửa giờ & thông tin"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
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
