import React from 'react';
import { Navigation, Compass, ArrowRight } from 'lucide-react';
import type { Waypoint, CalculatedLeg, DistanceLeg } from './planningDataTypes';

interface DistanceTabProps {
  activeSubTab: string;
  totalCalculatedKm: number;
  totalCalculatedHours: string;
  calcOrigin: string;
  setCalcOrigin: React.Dispatch<React.SetStateAction<string>>;
  calcDest: string;
  setCalcDest: React.Dispatch<React.SetStateAction<string>>;
  locations: Waypoint[];
  calculatedLeg: CalculatedLeg | null;
  dynamicDistanceMatrix: DistanceLeg[];
}

export const DistanceTab: React.FC<DistanceTabProps> = (props) => {
  const { activeSubTab, totalCalculatedKm, totalCalculatedHours, calcOrigin, setCalcOrigin, calcDest, setCalcDest, locations, calculatedLeg, dynamicDistanceMatrix } = props;
  return (
    <>
      {activeSubTab === 'distance' && (
        <div className="space-y-4">
          {/* Trip Route Overview Card */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-[#142423] border border-[#26403E] flex items-center justify-center text-teal-300 shrink-0">
                <Navigation className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-950">Tổng quan Tuyến đường Tour Hiện tại</h3>
                <p className="text-xs text-zinc-500">
                  Cự ly và thời gian được tính toán chuẩn xác theo tọa độ GPS và hệ số uốn lượn đường sá Việt Nam (1.35x).
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="rounded-xl bg-zinc-50 px-4 py-2 text-center border border-zinc-200">
                <span className="text-[10px] text-zinc-500 block font-semibold">Tổng cự ly</span>
                <span className="text-sm font-bold text-teal-700 tabular-nums">{totalCalculatedKm} km</span>
              </div>
              <div className="rounded-xl bg-zinc-50 px-4 py-2 text-center border border-zinc-200">
                <span className="text-[10px] text-zinc-500 block font-semibold">Thời gian chạy xe</span>
                <span className="text-sm font-bold text-amber-700 tabular-nums">{totalCalculatedHours}</span>
              </div>
            </div>
          </div>

          {/* Interactive Point-to-Point Distance Calculator */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xs">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-700 mb-3 flex items-center gap-2">
              <Compass className="w-4 h-4 text-teal-700" />
              Tra cứu Ma trận Cự ly &amp; Thời gian Tức thì Giữa 2 Điểm
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              <div className="sm:col-span-5">
                <label className="text-[11px] text-zinc-600 font-semibold block mb-1">Điểm xuất phát (A)</label>
                <select
                  value={calcOrigin}
                  onChange={(e) => setCalcOrigin(e.target.value)}
                  className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-xs text-zinc-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                >
                  <option value="">-- Chọn điểm xuất phát --</option>
                  {locations.map((wp) => (
                    <option key={wp.id} value={wp.id}>
                      {wp.code} - {wp.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 flex justify-center pt-3 sm:pt-4">
                <ArrowRight className="w-5 h-5 text-teal-700" />
              </div>

              <div className="sm:col-span-5">
                <label className="text-[11px] text-zinc-600 font-semibold block mb-1">Điểm đến (B)</label>
                <select
                  value={calcDest}
                  onChange={(e) => setCalcDest(e.target.value)}
                  className="w-full h-9 bg-zinc-50 border border-zinc-200 rounded-xl px-3 text-xs text-zinc-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                >
                  <option value="">-- Chọn điểm đến --</option>
                  {locations.map((wp) => (
                    <option key={wp.id} value={wp.id}>
                      {wp.code} - {wp.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {calculatedLeg && (
              <div className="mt-3 p-3 rounded-xl bg-teal-50/70 border border-teal-200 flex items-center justify-between text-xs animate-fade-in">
                <div className="text-zinc-700">
                  <strong className="text-zinc-950">{calculatedLeg.from}</strong> <span className="text-teal-700">→</span> <strong className="text-zinc-950">{calculatedLeg.to}</strong>
                </div>
                <div className="flex items-center gap-4 font-bold">
                  <span className="text-teal-700 font-mono tabular-nums">Cự ly: {calculatedLeg.distance}</span>
                  <span className="text-amber-700 font-mono tabular-nums">Dự kiến: {calculatedLeg.estTime}</span>
                </div>
              </div>
            )}
          </div>

          {/* Consecutive Leg Table */}
          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xs">
            <div className="grid grid-cols-12 gap-3 bg-zinc-50 px-6 py-3 text-[11px] font-bold uppercase tracking-wider text-zinc-500 border-b border-zinc-200">
              <span className="col-span-4">Chặng xuất phát → Điểm đến</span>
              <span className="col-span-2">Cự ly chuẩn</span>
              <span className="col-span-2">Thời gian ước tính</span>
              <span className="col-span-4">Tuyến đường huyết mạch</span>
            </div>
            <div className="divide-y divide-zinc-100">
              {dynamicDistanceMatrix.length === 0 ? (
                <div className="p-8 text-center text-zinc-500 text-xs">
                  Cần ít nhất 2 địa điểm trong cơ sở dữ liệu để tự động sinh ma trận khoảng cách chặng.
                </div>
              ) : (
                dynamicDistanceMatrix.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-3 items-center px-6 py-4 text-xs hover:bg-zinc-50/80 transition">
                    <span className="col-span-4 font-bold text-zinc-950">
                      {item.from} <span className="text-teal-700 font-normal">→</span> {item.to}
                    </span>
                    <span className="col-span-2 font-mono font-bold text-teal-700 tabular-nums">{item.distance}</span>
                    <span className="col-span-2 font-semibold text-amber-700 tabular-nums">{item.estTime}</span>
                    <span className="col-span-4 text-zinc-500">{item.road}</span>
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
