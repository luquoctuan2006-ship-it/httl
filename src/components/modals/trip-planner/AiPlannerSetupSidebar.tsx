import React, { useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Compass,
  Loader2,
  MapPin,
  Plus,
  SlidersHorizontal,
  Users,
  Wallet,
} from 'lucide-react';
import { PlaceAutocompleteInput, type PlaceCoordinates } from '../../common/PlaceAutocompleteInput';
import { normalizeVietnameseText } from '../../../utils/route/vietnamGeo';
import {
  BUDGET_PRESETS,
  PLANNING_METHODS,
  TRANSPORT_MODES,
  type PlanningMethodId,
  type RouteCorridorStop,
  type TransportModeId,
} from './aiPlannerHelpers';

type StateSetter<T> = React.Dispatch<React.SetStateAction<T>>;

interface AiPlannerSetupSidebarProps {
  aiOrigin: string;
  setAiOrigin: StateSetter<string>;
  aiOriginCoordinates?: PlaceCoordinates;
  setAiOriginCoordinates: StateSetter<PlaceCoordinates | undefined>;
  aiDestination: string;
  setAiDestination: StateSetter<string>;
  aiDestinationCoordinates?: PlaceCoordinates;
  setAiDestinationCoordinates: StateSetter<PlaceCoordinates | undefined>;
  aiDays: number;
  setAiDays: StateSetter<number>;
  aiStartDate: string;
  setAiStartDate: StateSetter<string>;
  aiBudget: string;
  onSelectBudgetPreset: (presetLabel: string) => void;
  aiBudgetAmount: number;
  setAiBudgetAmount: StateSetter<number>;
  aiPlanningMethod: PlanningMethodId;
  setAiPlanningMethod: StateSetter<PlanningMethodId>;
  aiTransportMode: TransportModeId;
  setAiTransportMode: StateSetter<TransportModeId>;
  corridorStops: RouteCorridorStop[];
  selectedStopNames: string[];
  customStopInput: string;
  setCustomStopInput: StateSetter<string>;
  onToggleRouteStop: (stopName: string) => void;
  onAddCustomStop: () => void;
  aiTravelStyle: string;
  setAiTravelStyle: StateSetter<string>;
  aiGroupType: string;
  setAiGroupType: StateSetter<string>;
  memberCount: number;
  aiPreferences: string;
  setAiPreferences: StateSetter<string>;
  aiIsLoading: boolean;
  aiJobStatus: string | null;
  hasGeneratedPlan: boolean;
  onGenerateAI: () => Promise<void>;
}

export const AiPlannerSetupSidebar: React.FC<AiPlannerSetupSidebarProps> = ({
  aiOrigin,
  setAiOrigin,
  aiOriginCoordinates,
  setAiOriginCoordinates,
  aiDestination,
  setAiDestination,
  aiDestinationCoordinates,
  setAiDestinationCoordinates,
  aiDays,
  setAiDays,
  aiStartDate,
  setAiStartDate,
  aiBudget,
  onSelectBudgetPreset,
  aiBudgetAmount,
  setAiBudgetAmount,
  aiPlanningMethod,
  setAiPlanningMethod,
  aiTransportMode,
  setAiTransportMode,
  corridorStops,
  selectedStopNames,
  customStopInput,
  setCustomStopInput,
  onToggleRouteStop,
  onAddCustomStop,
  aiTravelStyle,
  setAiTravelStyle,
  aiGroupType,
  setAiGroupType,
  memberCount,
  aiPreferences,
  setAiPreferences,
  aiIsLoading,
  aiJobStatus,
  hasGeneratedPlan,
  onGenerateAI,
}) => {
  const [showAdvancedMethod, setShowAdvancedMethod] = useState(false);

  const perPersonBudget =
    memberCount > 0 && aiBudgetAmount > 0 ? Math.round(aiBudgetAmount / memberCount) : 0;

  const matchedPreset = BUDGET_PRESETS.find((p) => p.amountVnd === aiBudgetAmount);
  const selectedPresetValue = matchedPreset ? matchedPreset.label : 'custom';
  const activeMethodLabel =
    PLANNING_METHODS.find((m) => m.id === aiPlanningMethod)?.label ?? 'Cân bằng tổng thể';
  const activeTransportLabel =
    TRANSPORT_MODES.find((t) => t.id === aiTransportMode)?.label ?? 'Tự động theo số khách';

  return (
    <div className="space-y-3 text-xs">
      {/* Khối 1: Tuyến đường & Điểm dừng trên tuyến */}
      <div className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/70 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200">
          <h4 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <span>1. Tuyến hành trình &amp; Điểm ghé</span>
          </h4>
          <span className="text-[11px] text-zinc-500 font-mono tabular-nums">
            {selectedStopNames.length} điểm ghé
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Điểm xuất phát</label>
            <PlaceAutocompleteInput
              value={aiOrigin}
              onChangeText={setAiOrigin}
              coordinates={aiOriginCoordinates}
              onChangeCoordinates={setAiOriginCoordinates}
              placeholder="VD: TP. Hồ Chí Minh, Hà Nội..."
              inputClassName="w-full pl-8 pr-8 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-semibold focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
              Điểm đến chính <span className="text-rose-600">*</span>
            </label>
            <PlaceAutocompleteInput
              value={aiDestination}
              onChangeText={setAiDestination}
              coordinates={aiDestinationCoordinates}
              onChangeCoordinates={setAiDestinationCoordinates}
              placeholder="VD: Đà Lạt, Nha Trang, Huế, Phú Quốc..."
              inputClassName="w-full pl-8 pr-8 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-semibold focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-700 mb-1 flex items-center gap-1">
              <Calendar className="w-3 h-3 text-teal-700" />
              <span>Số ngày</span>
            </label>
            <select
              value={aiDays}
              onChange={(e) => setAiDays(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 text-xs font-semibold focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 outline-none bg-white"
            >
              <option value={2}>2 ngày 1 đêm</option>
              <option value={3}>3 ngày 2 đêm</option>
              <option value={4}>4 ngày 3 đêm</option>
              <option value={5}>5 ngày 4 đêm</option>
              <option value={6}>6 ngày 5 đêm</option>
              <option value={7}>7 ngày 6 đêm</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-700 mb-1 flex items-center gap-1">
              <Clock className="w-3 h-3 text-teal-700" />
              <span>Khởi hành</span>
            </label>
            <input
              type="date"
              value={aiStartDate}
              onChange={(e) => setAiStartDate(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg border border-zinc-200 text-xs font-mono font-semibold tabular-nums focus:ring-2 focus:ring-teal-700/15 focus:border-teal-700 outline-none bg-white"
            />
          </div>
        </div>

        {/* Điểm dừng dọc tuyến & thêm điểm tùy chọn */}
        <div className="pt-2 border-t border-zinc-200 space-y-2">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={customStopInput}
              onChange={(e) => setCustomStopInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onAddCustomStop();
                }
              }}
              placeholder="Thêm điểm ghé dọc tuyến..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs outline-none focus:border-teal-700"
            />
            <button
              type="button"
              onClick={onAddCustomStop}
              className="h-8 px-2.5 rounded-lg bg-[#142423] hover:bg-[#192B29] text-white text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Thêm</span>
            </button>
          </div>

          {corridorStops.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {corridorStops.map((stop) => {
                const isSelected = selectedStopNames.some(
                  (n) => normalizeVietnameseText(n) === normalizeVietnameseText(stop.name),
                );
                return (
                  <button
                    key={stop.id}
                    type="button"
                    onClick={() => onToggleRouteStop(stop.name)}
                    className={`px-2 py-1 rounded-md border text-[11px] font-semibold transition flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-zinc-700 border-zinc-200 hover:border-teal-400'
                    }`}
                    title={
                      stop.relation === 'on_route'
                        ? `Nằm trên tuyến (~${stop.distanceFromOriginKm} km từ điểm xuất phát)`
                        : `Lân cận điểm đến (~${stop.detourKm} km)`
                    }
                  >
                    {isSelected ? (
                      <Check className="w-3 h-3 shrink-0" />
                    ) : (
                      <Plus className="w-3 h-3 text-zinc-400 shrink-0" />
                    )}
                    <span>{stop.name}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-zinc-500">
              Nhập điểm đến để hệ thống gợi ý các chặng ghé dọc hành lang tuyến.
            </p>
          )}
        </div>
      </div>

      {/* Khối 2: Tùy chọn nâng cao (Phương pháp & Di chuyển) */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvancedMethod((v) => !v)}
          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-zinc-100/70 transition cursor-pointer"
          aria-expanded={showAdvancedMethod}
        >
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-teal-700 shrink-0" />
              <span>2. Phương pháp &amp; Di chuyển</span>
            </h4>
            {!showAdvancedMethod && (
              <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
                {activeMethodLabel} · {activeTransportLabel}
              </p>
            )}
          </div>
          <ChevronDown
            className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform ${
              showAdvancedMethod ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showAdvancedMethod && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-zinc-200 space-y-2.5">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-zinc-700">Phương pháp tối ưu lịch trình:</label>
              <div className="grid grid-cols-1 gap-1.5">
                {PLANNING_METHODS.map((method) => {
                  const active = aiPlanningMethod === method.id;
                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => setAiPlanningMethod(method.id)}
                      className={`px-2.5 py-2 rounded-lg border text-left transition cursor-pointer ${
                        active
                          ? 'bg-[#142423] text-white border-[#142423]'
                          : 'bg-white text-zinc-800 border-zinc-200 hover:border-teal-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[11px]">{method.label}</span>
                        {active && <Check className="w-3.5 h-3.5 text-teal-300 shrink-0" />}
                      </div>
                      <p
                        className={`text-[10px] mt-0.5 leading-snug ${
                          active ? 'text-zinc-300' : 'text-zinc-500'
                        }`}
                      >
                        {method.shortDesc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-1.5 border-t border-zinc-200">
              <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                Phương thức di chuyển:
              </label>
              <select
                value={aiTransportMode}
                onChange={(e) => setAiTransportMode(e.target.value as TransportModeId)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-semibold outline-none focus:border-teal-700"
              >
                {TRANSPORT_MODES.map((mode) => (
                  <option key={mode.id} value={mode.id}>
                    {mode.label} · {mode.shortDesc}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Khối 3: Ngân sách ban đầu & Đoàn */}
      <div className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200">
          <h4 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <span>3. Ngân sách ban đầu &amp; Đoàn</span>
          </h4>
          {perPersonBudget > 0 && (
            <span className="text-[10px] text-zinc-600 font-mono tabular-nums">
              ~{perPersonBudget.toLocaleString('vi-VN')} ₫/người
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Mức gợi ý nhanh</label>
            <select
              value={selectedPresetValue}
              onChange={(e) => {
                if (e.target.value !== 'custom') {
                  onSelectBudgetPreset(e.target.value);
                }
              }}
              className="w-full px-2 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium focus:border-teal-700 outline-none bg-white"
            >
              {BUDGET_PRESETS.map((preset) => (
                <option key={preset.label} value={preset.label}>
                  {preset.label}
                </option>
              ))}
              {!matchedPreset && (
                <option value="custom">Tùy chỉnh ({aiBudget || 'Theo số nhập'})</option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
              Ngân sách dự kiến (₫)
            </label>
            <input
              type="number"
              min={0}
              step={500000}
              value={aiBudgetAmount || ''}
              onChange={(e) => setAiBudgetAmount(Math.max(0, Number(e.target.value) || 0))}
              placeholder="VD: 35000000"
              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-mono font-bold tabular-nums focus:border-teal-700 outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-zinc-700 mb-1 flex items-center gap-1">
            <Users className="w-3 h-3 text-teal-700" />
            <span>Đối tượng &amp; Số lượng đoàn</span>
          </label>
          <input
            type="text"
            value={aiGroupType}
            onChange={(e) => setAiGroupType(e.target.value)}
            placeholder="VD: Đoàn gia đình 15 người"
            className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-medium focus:border-teal-700 outline-none"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-zinc-700 mb-1 flex items-center gap-1">
            <Compass className="w-3 h-3 text-teal-700" />
            <span>Phong cách du lịch</span>
          </label>
          <input
            type="text"
            value={aiTravelStyle}
            onChange={(e) => setAiTravelStyle(e.target.value)}
            placeholder="VD: Văn hóa, Ẩm thực, Nghỉ dưỡng..."
            className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-medium focus:border-teal-700 outline-none"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Ưu tiên bổ sung</label>
          <input
            type="text"
            value={aiPreferences}
            onChange={(e) => setAiPreferences(e.target.value)}
            placeholder="Khách sạn trung tâm, quán ăn tiện đường..."
            className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-medium focus:border-teal-700 outline-none"
          />
        </div>
      </div>

      {/* Nút gợi ý chính */}
      <button
        type="button"
        onClick={onGenerateAI}
        disabled={aiIsLoading}
        className="w-full h-10 px-4 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
      >
        {aiIsLoading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span className="truncate">{aiJobStatus || 'Đang tìm gợi ý & đối chiếu ngân sách...'}</span>
          </>
        ) : (
          <>
            <Calendar className="w-4 h-4 text-teal-100 shrink-0" />
            <span>
              {hasGeneratedPlan
                ? 'Gợi ý lại quán ăn, khách sạn & kiểm tra ngân sách'
                : 'Gợi ý quán ăn, khách sạn, điểm chơi & xét ngân sách'}
            </span>
          </>
        )}
      </button>
    </div>
  );
};
