import { Compass } from 'lucide-react';
import { PlaceAutocompleteInput } from '../../common/PlaceAutocompleteInput';
import type { ManualPlannerTabProps } from './ManualPlannerTab';

type ManualTripBasicsProps = Pick<
  ManualPlannerTabProps,
  | 'tripTitle'
  | 'setTripTitle'
  | 'tripCode'
  | 'setTripCode'
  | 'origin'
  | 'setOrigin'
  | 'originCoordinates'
  | 'setOriginCoordinates'
  | 'destination'
  | 'setDestination'
  | 'destinationCoordinates'
  | 'setDestinationCoordinates'
  | 'startDate'
  | 'setStartDate'
  | 'totalDays'
  | 'onUpdateTotalDays'
  | 'vehicle'
  | 'setVehicle'
  | 'membersCount'
  | 'setMembersCount'
  | 'budgetEstimated'
  | 'setBudgetEstimated'
>;

export function ManualTripBasics(props: ManualTripBasicsProps) {
  const {
    tripTitle,
    setTripTitle,
    tripCode,
    setTripCode,
    origin,
    setOrigin,
    originCoordinates,
    setOriginCoordinates,
    destination,
    setDestination,
    destinationCoordinates,
    setDestinationCoordinates,
    startDate,
    setStartDate,
    totalDays,
    onUpdateTotalDays,
    vehicle,
    setVehicle,
    membersCount,
    setMembersCount,
    budgetEstimated,
    setBudgetEstimated,
  } = props;

  return (
    <>
              {/* Card 1: Thông tin cơ bản chuyến đi */}
              <div className="bg-zinc-50/90 p-4 rounded-2xl border border-zinc-200 space-y-3">
                <div className="flex items-center justify-between border-b border-zinc-200/80 pb-2">
                  <h4 className="text-xs font-black uppercase text-zinc-800 tracking-wider flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-teal-700" />
                    <span>1. Thông tin chung của chuyến đi</span>
                  </h4>
                  <span className="text-[10px] text-zinc-400 font-mono">Nhập thông tin thực tế</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
                  <div className="sm:col-span-8">
                    <label className="block font-bold text-zinc-800 mb-1">
                      Tên hành trình chuyến đi <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={tripTitle}
                      onChange={(e) => setTripTitle(e.target.value)}
                      placeholder="VD: Tour Nha Trang - Đà Lạt 4N3Đ (hoặc tên theo tour thực tế của bạn)"
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-bold outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block font-bold text-zinc-800 mb-1">Mã tour / Chuyến đi</label>
                    <input
                      type="text"
                      value={tripCode}
                      onChange={(e) => setTripCode(e.target.value)}
                      placeholder="VD: NT-DL-01"
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-mono font-bold uppercase outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block font-bold text-zinc-800 mb-1">
                      Điểm xuất phát (Origin)
                    </label>
                    <PlaceAutocompleteInput
                      value={origin}
                      onChangeText={setOrigin}
                      coordinates={originCoordinates}
                      onChangeCoordinates={setOriginCoordinates}
                      placeholder="VD: TP. Hồ Chí Minh / Hà Nội"
                      inputClassName="w-full pl-8 pr-8 py-2 rounded-xl border border-zinc-200 bg-white text-xs outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block font-bold text-zinc-800 mb-1">
                      Điểm đến chính (Destination)
                    </label>
                    <PlaceAutocompleteInput
                      value={destination}
                      onChangeText={setDestination}
                      coordinates={destinationCoordinates}
                      onChangeCoordinates={setDestinationCoordinates}
                      placeholder="VD: Nha Trang / Đà Lạt / Phú Quốc"
                      inputClassName="w-full pl-8 pr-8 py-2 rounded-xl border border-zinc-200 bg-white text-xs outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block font-bold text-zinc-800 mb-1">Ngày khởi hành</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-mono outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block font-bold text-zinc-800 mb-1">Số ngày hành trình</label>
                    <div className="flex items-center gap-1">
                      <select
                        value={totalDays}
                        onChange={(e) => onUpdateTotalDays(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-bold outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                      >
                        {Array.from(
                          { length: Math.max(15, Math.min(30, totalDays || 1)) },
                          (_, idx) => idx + 1,
                        ).map((d) => (
                          <option key={d} value={d}>
                            {d} ngày ({d > 1 ? `${d - 1} đêm` : 'trong ngày'})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block font-bold text-zinc-800 mb-1">Phương tiện di chuyển</label>
                    <select
                      value={vehicle}
                      onChange={(e) => setVehicle(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700"
                    >
                      <option value="Xe 7 chỗ">Xe 7 chỗ</option>
                      <option value="Xe 16 chỗ Ford Transit">Xe 16 chỗ</option>
                      <option value="Xe 29 chỗ tiêu chuẩn">Xe 29 chỗ</option>
                      <option value="Xe 45 chỗ Universe">Xe 45 chỗ</option>
                      <option value="Máy bay + Xe đưa đón">Máy bay + Xe đưa đón</option>
                      <option value="Tàu hỏa du lịch">Tàu hỏa du lịch</option>
                      <option value="Tàu cao tốc / Du thuyền">Tàu cao tốc / Du thuyền</option>
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block font-bold text-zinc-800 mb-1">Số khách / thành viên</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={membersCount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setMembersCount(
                          Number.isFinite(val) ? Math.min(100, Math.max(1, Math.round(val))) : 1,
                        );
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 tabular-nums"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block font-bold text-zinc-800 mb-1">
                      Tổng ngân sách dự kiến (VNĐ)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={budgetEstimated}
                      onChange={(e) => {
                        if (e.target.value === '') {
                          setBudgetEstimated('');
                          return;
                        }
                        const val = Number(e.target.value);
                        setBudgetEstimated(Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0);
                      }}
                      placeholder="VD: 30000000"
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 tabular-nums"
                    />
                  </div>
                </div>
              </div>


    </>
  );
}
