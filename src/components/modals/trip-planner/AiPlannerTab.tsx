import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Route,
  SlidersHorizontal,
  Trash2,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';
import { PlaceAutocompleteInput, type PlaceCoordinates } from '../../common/PlaceAutocompleteInput';
import {
  BUDGET_PRESETS,
  PLANNING_METHODS,
  TRANSPORT_MODES,
  findMatchingCandidateActivity,
  type BudgetAssessmentSummary,
  type CandidateCategoryGroup,
  type CandidatePlaceItem,
  type EditableAiPlanState,
  type PlanningMethodId,
  type RouteCorridorStop,
  type TransportModeId,
} from './aiPlannerHelpers';
import { getActivityTypeLabel } from './activityTypeDisplay';
import { normalizeVietnameseText } from '../../../utils/route/vietnamGeo';
import type { DayValidationReport } from '../../../utils/schedule/scheduleValidator';
import type { TtdpCandidateSolveResult } from '../../../utils/route/ttdpSolver';
import type { BudgetCutOptimizationResult } from '../../../utils/trip/budgetOptimizer';

type StateSetter<T> = React.Dispatch<React.SetStateAction<T>>;

interface AiPlannerTabProps {
  isActive: boolean;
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
  aiGeneratedPlan: any;
  editablePlan: EditableAiPlanState | null;
  budgetEvaluation: BudgetAssessmentSummary | null;
  minLossBudgetCut?: BudgetCutOptimizationResult | null;
  planValidation: {
    byDay: Record<number, DayValidationReport>;
    totalErrors: number;
    totalWarnings: number;
  } | null;
  matrixSource: 'osrm-table' | 'road-estimate';
  ttdpSolveMeta: Pick<
    TtdpCandidateSolveResult,
    'utilityScore' | 'runtimeMs' | 'solverMethod' | 'totalHardViolations' | 'selectedCandidateIds' | 'modelAssumptions'
  > | null;
  onToggleActivitySelected: (dayIndex: number, activityId: string) => void;
  onToggleCandidateOption: (candidate: CandidatePlaceItem, targetDayIndex: number) => void;
  onChangeCandidateDay: (candidate: CandidatePlaceItem, targetDayIndex: number) => void;
  onOptimizePreviewWithTsp: () => void;
  onRunTtdpCandidateSolver: () => void;
  onApplyMinLossBudgetCut?: () => void;
  onRaiseBudgetToRecommended: () => void;
  isSaving: boolean;
  onGenerateAI: () => Promise<void>;
  onApplyAIPlan: () => Promise<void>;
}

const CANDIDATE_GROUP_LABELS: Record<CandidateCategoryGroup, string> = {
  hotel: 'Khách sạn / Lưu trú',
  meal: 'Quán ăn / Ẩm thực',
  sightseeing: 'Tham quan & Vui chơi',
  transport: 'Di chuyển / Trên tuyến',
};

const CANDIDATE_GROUP_ICON: Record<CandidateCategoryGroup, React.ReactNode> = {
  hotel: <BedDouble className="w-3.5 h-3.5 text-blue-600 shrink-0" />,
  meal: <Utensils className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
  sightseeing: <Camera className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
  transport: <Navigation className="w-3.5 h-3.5 text-neutral-600 shrink-0" />,
};

export function AiPlannerTab(props: AiPlannerTabProps) {
  const {
    isActive,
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
    aiGeneratedPlan,
    editablePlan,
    budgetEvaluation,
    minLossBudgetCut,
    planValidation,
    matrixSource,
    ttdpSolveMeta,
    onToggleActivitySelected,
    onToggleCandidateOption,
    onChangeCandidateDay,
    onOptimizePreviewWithTsp,
    onRunTtdpCandidateSolver,
    onApplyMinLossBudgetCut,
    onRaiseBudgetToRecommended,
    isSaving,
    onGenerateAI,
    onApplyAIPlan,
  } = props;

  const [previewSection, setPreviewSection] = useState<'places' | 'itinerary' | 'risks'>('places');
  const [placeCategoryFilter, setPlaceCategoryFilter] = useState<'all' | CandidateCategoryGroup>('all');
  const [previewDayFilter, setPreviewDayFilter] = useState<number>(0); // 0 = tất cả ngày
  const [candidateTargetDay, setCandidateTargetDay] = useState<Record<string, number>>({});

  useEffect(() => {
    if (aiGeneratedPlan) {
      setPreviewSection('places');
      setPlaceCategoryFilter('all');
      setPreviewDayFilter(0);
    }
  }, [aiGeneratedPlan]);

  const selectedActivitiesCount = useMemo(() => {
    if (!editablePlan) return 0;
    return editablePlan.days.reduce(
      (sum, d) => sum + d.activities.filter((a) => a.selected).length,
      0,
    );
  }, [editablePlan]);

  const totalActivitiesCount = useMemo(() => {
    if (!editablePlan) return 0;
    return editablePlan.days.reduce((sum, d) => sum + d.activities.length, 0);
  }, [editablePlan]);

  const candidateSelectionEntries = useMemo(() => {
    if (!editablePlan) return [];
    return editablePlan.candidatePlaces.map((place) => {
      const matched = findMatchingCandidateActivity(editablePlan.days, place);
      const isSelected = Boolean(matched?.activity.selected);
      const assignedDay = matched?.dayIndex ?? candidateTargetDay[place.id] ?? place.suggestedDay;
      return { place, isSelected, assignedDay };
    });
  }, [editablePlan, candidateTargetDay]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CandidateCategoryGroup, { total: number; selected: number }> = {
      hotel: { total: 0, selected: 0 },
      meal: { total: 0, selected: 0 },
      sightseeing: { total: 0, selected: 0 },
      transport: { total: 0, selected: 0 },
    };
    for (const entry of candidateSelectionEntries) {
      const g = entry.place.categoryGroup;
      counts[g].total += 1;
      if (entry.isSelected) counts[g].selected += 1;
    }
    return counts;
  }, [candidateSelectionEntries]);

  const filteredCandidateEntries = useMemo(() => {
    if (placeCategoryFilter === 'all') return candidateSelectionEntries;
    return candidateSelectionEntries.filter((e) => e.place.categoryGroup === placeCategoryFilter);
  }, [candidateSelectionEntries, placeCategoryFilter]);

  const perPersonBudget = memberCount > 0 && aiBudgetAmount > 0 ? Math.round(aiBudgetAmount / memberCount) : 0;

  if (!isActive) return null;

  return (
    <div className="space-y-5 text-xs">
      {/* Banner mô tả quy trình */}
      <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex items-start gap-2.5 text-neutral-200">
        <Route className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <p className="text-xs text-neutral-200 font-medium leading-relaxed">
          Nhập tuyến đường, phương pháp lập lịch và ngân sách ban đầu. Khi bấm tạo, hệ thống sẽ đưa ra danh sách gợi ý Khách sạn, Quán ăn, Điểm tham quan để bạn xem qua, tick chọn các option phù hợp và cảnh báo ngay xem có vừa ngân sách ban đầu hay không.
        </p>
      </div>

      {/* Khối 1: Tuyến đường & Điểm dừng trên chuyến */}
      <div className="p-4 rounded-2xl border border-neutral-200 bg-neutral-50/70 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-200">
          <h4 className="text-xs font-bold text-neutral-900 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-red-600" />
            <span>1. Tuyến hành trình & Địa điểm trên chuyến có thể chọn</span>
          </h4>
          <span className="text-[11px] text-neutral-500">
            Đã chọn <strong className="font-mono tabular-nums text-neutral-900">{selectedStopNames.length}</strong> điểm ghé
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-4">
            <label className="block font-bold text-neutral-800 mb-1.5">Điểm xuất phát</label>
            <PlaceAutocompleteInput
              value={aiOrigin}
              onChangeText={setAiOrigin}
              coordinates={aiOriginCoordinates}
              onChangeCoordinates={setAiOriginCoordinates}
              placeholder="VD: TP. Hồ Chí Minh, Hà Nội, Đà Nẵng..."
              inputClassName="w-full pl-8 pr-8 py-2 rounded-xl border border-neutral-200 bg-white text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 outline-none"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block font-bold text-neutral-800 mb-1.5">
              Điểm đến chính <span className="text-red-600">*</span>
            </label>
            <PlaceAutocompleteInput
              value={aiDestination}
              onChangeText={setAiDestination}
              coordinates={aiDestinationCoordinates}
              onChangeCoordinates={setAiDestinationCoordinates}
              placeholder="VD: Đà Lạt, Nha Trang, Huế, Phú Quốc..."
              inputClassName="w-full pl-8 pr-8 py-2 rounded-xl border border-neutral-200 bg-white text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-neutral-800 mb-1.5 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              <span>Số ngày</span>
            </label>
            <select
              value={aiDays}
              onChange={(e) => setAiDays(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-bold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 outline-none bg-white"
            >
              <option value={2}>2 ngày 1 đêm</option>
              <option value={3}>3 ngày 2 đêm</option>
              <option value={4}>4 ngày 3 đêm</option>
              <option value={5}>5 ngày 4 đêm</option>
              <option value={6}>6 ngày 5 đêm</option>
              <option value={7}>7 ngày 6 đêm</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-neutral-800 mb-1.5 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-blue-600" />
              <span>Khởi hành</span>
            </label>
            <input
              type="date"
              value={aiStartDate}
              onChange={(e) => setAiStartDate(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-neutral-200 text-xs font-mono font-bold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 outline-none bg-white"
            />
          </div>
        </div>

        {/* Các điểm gợi ý trên tuyến để chọn */}
        <div className="pt-2 border-t border-neutral-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-neutral-700">
              Địa điểm gợi ý dọc tuyến đường & vùng lân cận (tùy chọn ghé qua):
            </span>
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
                placeholder="Thêm điểm ghé (VD: Thác Datanla)..."
                className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white text-xs outline-none focus:border-blue-600 w-52"
              />
              <button
                type="button"
                onClick={onAddCustomStop}
                className="px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Thêm</span>
              </button>
            </div>
          </div>

          {corridorStops.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {corridorStops.map((stop) => {
                const isSelected = selectedStopNames.some(
                  (n) => normalizeVietnameseText(n) === normalizeVietnameseText(stop.name),
                );
                return (
                  <button
                    key={stop.id}
                    type="button"
                    onClick={() => onToggleRouteStop(stop.name)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-neutral-700 border-neutral-200 hover:border-blue-400'
                    }`}
                  >
                    {isSelected ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5 text-neutral-400" />}
                    <span>{stop.name}</span>
                    <span className={`text-[11px] font-mono tabular-nums ${isSelected ? 'text-blue-100' : 'text-neutral-400'}`}>
                      · {stop.relation === 'on_route' ? `cách ${stop.distanceFromOriginKm} km` : `lân cận ${stop.detourKm} km`}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-neutral-500">
              Nhập Điểm xuất phát & Điểm đến để hệ thống gợi ý các tỉnh/địa điểm dọc tuyến đường, hoặc tự thêm điểm ghé bằng ô bên trên.
            </p>
          )}

          {selectedStopNames.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-neutral-600">
              <span className="font-semibold text-neutral-800">Điểm ưu tiên đã chọn:</span>
              {selectedStopNames.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => onToggleRouteStop(name)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-semibold hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition cursor-pointer"
                  title="Bấm để bỏ chọn điểm này"
                >
                  <span>{name}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Khối 2: Các loại phương pháp lập lịch & Phương thức di chuyển */}
      <div className="p-4 rounded-2xl border border-neutral-200 bg-neutral-50/70 space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-neutral-200">
          <h4 className="text-xs font-bold text-neutral-900 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
            <span>2. Phương pháp lập lịch & Phương thức di chuyển</span>
          </h4>
        </div>

        <div className="space-y-2">
          <label className="block font-bold text-neutral-800">Chọn phương pháp tạo & tối ưu lịch trình:</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {PLANNING_METHODS.map((method) => {
              const active = aiPlanningMethod === method.id;
              return (
                <button
                  key={method.id}
                  type="button"
                  onClick={() => setAiPlanningMethod(method.id)}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white text-neutral-800 border-neutral-200 hover:border-blue-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs">{method.label}</span>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </div>
                  <p className={`text-[11px] mt-0.5 leading-snug ${active ? 'text-blue-100' : 'text-neutral-500'}`}>
                    {method.shortDesc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-neutral-200">
          <label className="block font-bold text-neutral-800">Chọn phương thức di chuyển:</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {TRANSPORT_MODES.map((mode) => {
              const active = aiTransportMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setAiTransportMode(mode.id)}
                  className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? 'bg-neutral-950 text-white border-neutral-950'
                      : 'bg-white text-neutral-800 border-neutral-200 hover:border-neutral-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-bold text-xs truncate">{mode.label}</span>
                    {active && <Check className="w-3.5 h-3.5 shrink-0 text-blue-400" />}
                  </div>
                  <p className={`text-[11px] mt-0.5 truncate ${active ? 'text-neutral-300' : 'text-neutral-500'}`}>
                    {mode.shortDesc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Khối 3: Ngân sách, Đoàn & Yêu cầu */}
      <div className="p-4 rounded-2xl border border-neutral-200 bg-neutral-50/70 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-neutral-200">
          <h4 className="text-xs font-bold text-neutral-900 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-blue-600" />
            <span>3. Ngân sách mục tiêu & Thông tin đoàn</span>
          </h4>
          {perPersonBudget > 0 && (
            <span className="text-[11px] text-neutral-600 font-mono tabular-nums">
              Bình quân ~{perPersonBudget.toLocaleString('vi-VN')} ₫ / người
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-4">
            <label className="block font-bold text-neutral-800 mb-1.5">Mức ngân sách tham chiếu</label>
            <select
              value={aiBudget}
              onChange={(e) => onSelectBudgetPreset(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 outline-none bg-white"
            >
              {BUDGET_PRESETS.map((preset) => (
                <option key={preset.label} value={preset.label}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-4">
            <label className="block font-bold text-neutral-800 mb-1.5">
              Ngân sách ban đầu dự kiến (VNĐ)
            </label>
            <input
              type="number"
              min={0}
              step={500000}
              value={aiBudgetAmount || ''}
              onChange={(e) => setAiBudgetAmount(Math.max(0, Number(e.target.value) || 0))}
              placeholder="VD: 35000000"
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-white text-xs font-mono font-bold tabular-nums focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 outline-none"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block font-bold text-neutral-800 mb-1.5 flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-blue-600" />
              <span>Đối tượng & Số lượng đoàn</span>
            </label>
            <input
              type="text"
              value={aiGroupType}
              onChange={(e) => setAiGroupType(e.target.value)}
              placeholder="VD: Đoàn gia đình 15 người"
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-white text-xs font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-neutral-800 mb-1.5 flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-blue-600" />
              <span>Phong cách du lịch</span>
            </label>
            <input
              type="text"
              value={aiTravelStyle}
              onChange={(e) => setAiTravelStyle(e.target.value)}
              placeholder="VD: Văn hóa, Di sản, Sinh thái, Biển đảo"
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-white text-xs font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-neutral-800 mb-1.5">Lưu ý & Sở thích bổ sung</label>
            <input
              type="text"
              value={aiPreferences}
              onChange={(e) => setAiPreferences(e.target.value)}
              placeholder="Tránh nắng gắt trưa, hải sản tươi sống, khách sạn trung tâm..."
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-white text-xs font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 outline-none"
            />
          </div>
        </div>
      </div>

      {/* Nút sinh lịch trình */}
      <div>
        <button
          type="button"
          onClick={onGenerateAI}
          disabled={aiIsLoading}
          className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-md shadow-blue-900/20 transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          {aiIsLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{aiJobStatus || 'Đang tìm gợi ý quán ăn, khách sạn, điểm tham quan & đối chiếu ngân sách...'}</span>
            </>
          ) : (
            <>
              <Calendar className="w-4 h-4 text-blue-100" />
              <span>
                {editablePlan
                  ? 'Gợi ý lại địa điểm, quán ăn, khách sạn & kiểm tra ngân sách'
                  : 'Gợi ý địa điểm, quán ăn, khách sạn & kiểm tra ngân sách'}
              </span>
            </>
          )}
        </button>
      </div>

      {/* Khu vực Xem trước, Chọn địa điểm & Đánh giá ngân sách */}
      {aiGeneratedPlan && editablePlan && budgetEvaluation && (
        <div className="mt-4 rounded-2xl border border-neutral-200 bg-white shadow-sm overflow-hidden animate-in fade-in slide-in-from-bottom-2">
          {/* Header kết quả */}
          <div className="p-4 bg-neutral-950 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-400">
                <span className="font-mono font-bold text-blue-400">{editablePlan.tripCode}</span>
                <span aria-hidden="true">·</span>
                <span>{editablePlan.origin} → {editablePlan.destination}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">~{editablePlan.totalKm} km</span>
                <span aria-hidden="true">·</span>
                <span>{editablePlan.vehicle}</span>
              </div>
              <h4 className="text-sm font-extrabold text-white mt-0.5 truncate">
                {editablePlan.title}
              </h4>
            </div>

            <div className="text-right font-mono tabular-nums">
              <span className="text-[11px] text-neutral-400 block">Đã chọn địa điểm/hoạt động</span>
              <strong className="text-sm text-white">
                {selectedActivitiesCount}/{totalActivitiesCount} mục
              </strong>
            </div>
          </div>

          {/* Khối Đánh giá Ngân sách: Quá hay Đủ */}
          <div
            className={`p-4 border-b ${
              budgetEvaluation.status === 'exceeded'
                ? 'bg-red-50/70 border-red-200'
                : budgetEvaluation.status === 'tight'
                  ? 'bg-amber-50/70 border-amber-200'
                  : 'bg-emerald-50/60 border-emerald-200'
            }`}
          >
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
              <div className="space-y-1 flex-1">
                <div className="flex items-center gap-2">
                  {budgetEvaluation.status === 'exceeded' ? (
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  ) : budgetEvaluation.status === 'tight' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <span
                    className={`text-xs font-extrabold ${
                      budgetEvaluation.status === 'exceeded'
                        ? 'text-red-800'
                        : budgetEvaluation.status === 'tight'
                          ? 'text-amber-800'
                          : 'text-emerald-800'
                    }`}
                  >
                    Cảnh báo ngân sách ban đầu: {budgetEvaluation.label}
                  </span>
                </div>
                <p className="text-xs text-neutral-800 font-medium">{budgetEvaluation.summary}</p>
                <p className="text-[11px] text-neutral-600">{budgetEvaluation.advice}</p>
                {budgetEvaluation.unitemizedBaseCostVnd > 0 && (
                  <p className="text-[11px] text-neutral-600 font-mono tabular-nums">
                    Chi tiết: {budgetEvaluation.selectedActivitiesCostVnd.toLocaleString('vi-VN')} ₫ hoạt động đã chọn +{' '}
                    {budgetEvaluation.unitemizedBaseCostVnd.toLocaleString('vi-VN')} ₫ chi nền xe/lưu trú ước tính
                  </p>
                )}
                {editablePlan.aiBudgetAssessment?.summary && (
                  <p className="text-[11px] text-neutral-600 pt-0.5">
                    Nhận định AI: {editablePlan.aiBudgetAssessment.summary}
                  </p>
                )}
              </div>

              {/* 3 số liệu ngân sách đối chiếu */}
              <div className="grid grid-cols-3 gap-3 shrink-0 font-mono tabular-nums text-xs bg-white/80 px-3.5 py-2.5 rounded-xl border border-neutral-200/80">
                <div>
                  <span className="text-[10px] text-neutral-500 block font-sans">Ngân sách ban đầu</span>
                  <strong className="text-neutral-900">
                    {budgetEvaluation.targetBudgetVnd > 0
                      ? `${budgetEvaluation.targetBudgetVnd.toLocaleString('vi-VN')} ₫`
                      : 'Chưa đặt'}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-500 block font-sans">Các option đang chọn</span>
                  <strong className="text-blue-700">
                    {budgetEvaluation.estimatedTotalVnd.toLocaleString('vi-VN')} ₫
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-500 block font-sans">
                    {budgetEvaluation.diffVnd < 0 ? 'Vượt ngân sách' : 'Còn dư'}
                  </span>
                  <strong
                    className={
                      budgetEvaluation.diffVnd < 0 ? 'text-red-700' : 'text-emerald-700'
                    }
                  >
                    {budgetEvaluation.targetBudgetVnd > 0
                      ? `${budgetEvaluation.diffVnd < 0 ? '+' : ''}${Math.abs(budgetEvaluation.diffVnd).toLocaleString('vi-VN')} ₫`
                      : '—'}
                  </strong>
                </div>
              </div>
            </div>

            {/* Phân bổ 5 hạng mục & thao tác xử lý nếu quá ngân sách */}
            <div className="mt-3 pt-3 border-t border-neutral-200/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-700 font-mono tabular-nums">
                <span>Vận chuyển: <strong>{budgetEvaluation.categoryBreakdown.transport.toLocaleString('vi-VN')} ₫</strong></span>
                <span aria-hidden="true">·</span>
                <span>Lưu trú: <strong>{budgetEvaluation.categoryBreakdown.hotel.toLocaleString('vi-VN')} ₫</strong></span>
                <span aria-hidden="true">·</span>
                <span>Ăn uống: <strong>{budgetEvaluation.categoryBreakdown.meal.toLocaleString('vi-VN')} ₫</strong></span>
                <span aria-hidden="true">·</span>
                <span>Tham quan: <strong>{budgetEvaluation.categoryBreakdown.sightseeing.toLocaleString('vi-VN')} ₫</strong></span>
                <span aria-hidden="true">·</span>
                <span>Dự phòng: <strong>{budgetEvaluation.categoryBreakdown.contingency.toLocaleString('vi-VN')} ₫</strong></span>
              </div>

              {budgetEvaluation.status === 'exceeded' && (
                <div className="flex flex-wrap items-center gap-2">
                  {minLossBudgetCut && minLossBudgetCut.optimalPlan.selectedItems.length > 0 && onApplyMinLossBudgetCut ? (
                    <button
                      type="button"
                      onClick={onApplyMinLossBudgetCut}
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-red-100 text-red-700 border border-red-300 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer font-mono tabular-nums"
                      title={minLossBudgetCut.optimalPlan.selectedItems.map((i) => i.title).join(', ')}
                    >
                      <Trash2 className="w-3 h-3 shrink-0" />
                      <span className="font-sans">
                        Cắt tối ưu {minLossBudgetCut.optimalPlan.selectedItems.length} mục (-
                        {minLossBudgetCut.optimalPlan.totalSavedVnd.toLocaleString('vi-VN')} ₫ · giữ{' '}
                        {minLossBudgetCut.optimalPlan.preservedUtilityPercent}%)
                      </span>
                    </button>
                  ) : (
                    budgetEvaluation.topCostDrivers[0] && (
                      <button
                        type="button"
                        onClick={() =>
                          onToggleActivitySelected(
                            budgetEvaluation.topCostDrivers[0].dayIndex,
                            budgetEvaluation.topCostDrivers[0].id,
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-red-100 text-red-700 border border-red-300 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Bỏ "{budgetEvaluation.topCostDrivers[0].title}"</span>
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={onRaiseBudgetToRecommended}
                    className="px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Nâng hạn mức lên {budgetEvaluation.recommendedBudgetVnd.toLocaleString('vi-VN')} ₫
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Thanh điều hướng xem qua kết quả */}
          <div className="px-4 py-2.5 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 bg-neutral-200/70 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setPreviewSection('places')}
                className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  previewSection === 'places'
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Chọn Khách sạn, Quán ăn & Điểm chơi ({editablePlan.candidatePlaces.length})
              </button>
              <button
                type="button"
                onClick={() => setPreviewSection('itinerary')}
                className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  previewSection === 'itinerary'
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Lịch trình theo ngày ({selectedActivitiesCount} mục đã chọn)
              </button>
              <button
                type="button"
                onClick={() => setPreviewSection('risks')}
                className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  previewSection === 'risks'
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Gợi ý & Rủi ro ({(aiGeneratedPlan.potentialRisks?.length || 0) + (aiGeneratedPlan.aiOperationalSuggestions?.length || 0)})
              </button>
            </div>

            {previewSection === 'itinerary' ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onRunTtdpCandidateSolver}
                  className="px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 text-blue-400" />
                  <span>Chọn điểm &amp; xếp lịch (Knapsack + TSPTW)</span>
                </button>
                <button
                  type="button"
                  onClick={onOptimizePreviewWithTsp}
                  className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Route className="w-3.5 h-3.5" />
                  <span>Sắp lại tuyến (TSPTW Exact DP)</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onRunTtdpCandidateSolver}
                className="px-3 py-1.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-blue-400" />
                <span>Chọn điểm theo ngân sách &amp; giờ (Knapsack + TSPTW)</span>
              </button>
            )}
          </div>

          {/* Thanh kiểm tra khả thi từ scheduleValidator & TSPTW Solver */}
          {planValidation && (
            <div className="px-4 py-2 bg-neutral-50/70 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                {planValidation.totalErrors > 0 ? (
                  <span className="inline-flex items-center gap-1.5 font-bold text-red-700">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Phát hiện {planValidation.totalErrors} vi phạm ràng buộc giờ/di chuyển
                      {planValidation.totalWarnings > 0 ? ` · ${planValidation.totalWarnings} lưu ý` : ''}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Khả thi 100% (0 vi phạm giờ mở cửa / thời gian di chuyển / khung ngày
                      {planValidation.totalWarnings > 0 ? ` · ${planValidation.totalWarnings} lưu ý` : ''})
                    </span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-neutral-600 font-mono tabular-nums">
                <span>
                  Ma trận: {matrixSource === 'osrm-table' ? 'OSRM Table' : 'ROAD_FACTOR 1.3'}
                </span>
                {ttdpSolveMeta && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className="text-blue-700 font-bold"
                      title={ttdpSolveMeta.modelAssumptions}
                    >
                      Điểm ưu tiên (Knapsack + TSPTW): {ttdpSolveMeta.utilityScore} ({ttdpSolveMeta.runtimeMs} ms)
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Nội dung Tab 1: Lịch trình chi tiết & Checkbox chọn/bỏ từng địa điểm */}
          {previewSection === 'itinerary' && (
            <div className="p-4 space-y-3">
              {/* Filter ngày */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setPreviewDayFilter(0)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                    previewDayFilter === 0
                      ? 'bg-neutral-900 text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  Tất cả ({editablePlan.days.length} ngày)
                </button>
                {editablePlan.days.map((d) => {
                  const activeCount = d.activities.filter((a) => a.selected).length;
                  return (
                    <button
                      key={d.dayIndex}
                      type="button"
                      onClick={() => setPreviewDayFilter(d.dayIndex)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                        previewDayFilter === d.dayIndex
                          ? 'bg-blue-600 text-white'
                          : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                      }`}
                    >
                      Ngày {d.dayIndex} ({activeCount}/{d.activities.length})
                    </button>
                  );
                })}
              </div>

              <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
                {editablePlan.days
                  .filter((d) => previewDayFilter === 0 || d.dayIndex === previewDayFilter)
                  .map((day) => (
                    <div key={day.dayIndex} className="border border-neutral-200 rounded-xl overflow-hidden">
                      <div className="px-3.5 py-2 bg-neutral-50 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-neutral-900">{day.fullDate}</span>
                        <div className="flex items-center gap-2 text-[11px]">
                          {planValidation?.byDay[day.dayIndex]?.errorCount ? (
                            <span className="font-bold text-red-700">
                              {planValidation.byDay[day.dayIndex].errors[0]?.message}
                            </span>
                          ) : (
                            <span className="text-neutral-500 truncate">{day.dispatcherNote}</span>
                          )}
                        </div>
                      </div>

                      <div className="divide-y divide-neutral-100">
                        {day.activities.map((act) => (
                          <label
                            key={act.id}
                            className={`px-3.5 py-2.5 flex items-start gap-3 cursor-pointer transition ${
                              act.selected ? 'bg-white hover:bg-neutral-50' : 'bg-neutral-50/80 opacity-60'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={act.selected}
                              onChange={() => onToggleActivitySelected(day.dayIndex, act.id)}
                              className="mt-1 h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span
                                  className={`font-bold text-xs ${
                                    act.selected ? 'text-neutral-950' : 'line-through text-neutral-500'
                                  }`}
                                >
                                  {act.title}
                                </span>
                                <span className="font-mono tabular-nums text-xs font-bold text-neutral-900">
                                  {(act.cost || 0).toLocaleString('vi-VN')} ₫
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-500 mt-0.5">
                                <span className="font-mono tabular-nums text-blue-700 font-semibold">
                                  {act.timeStart}–{act.timeEnd}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{act.location}</span>
                                <span aria-hidden="true">·</span>
                                <span>{getActivityTypeLabel(act.type)}</span>
                                {act.openHours && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">Mở cửa {act.openHours}</span>
                                  </>
                                )}
                              </div>
                              <p className="text-[11px] text-neutral-600 mt-1">{act.details}</p>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Nội dung Tab mặc định: Xem qua và tick chọn Option Khách sạn, Quán ăn, Điểm tham quan */}
          {previewSection === 'places' && (
            <div className="p-4 space-y-3">
              {/* Bộ lọc nhóm địa điểm */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-100">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlaceCategoryFilter('all')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                      placeCategoryFilter === 'all'
                        ? 'bg-neutral-900 text-white'
                        : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                    }`}
                  >
                    Tất cả ({candidateSelectionEntries.length})
                  </button>
                  {(['hotel', 'meal', 'sightseeing', 'transport'] as CandidateCategoryGroup[]).map((group) => {
                    const stats = categoryCounts[group];
                    if (stats.total === 0) return null;
                    return (
                      <button
                        key={group}
                        type="button"
                        onClick={() => setPlaceCategoryFilter(group)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                          placeCategoryFilter === group
                            ? 'bg-blue-600 text-white'
                            : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                        }`}
                      >
                        <span>{CANDIDATE_GROUP_LABELS[group]}</span>
                        <span className="font-mono tabular-nums text-[11px] opacity-85">
                          ({stats.selected}/{stats.total})
                        </span>
                      </button>
                    );
                  })}
                </div>

                <span className="text-[11px] text-neutral-500">
                  Tick chọn hoặc bỏ chọn từng option — ngân sách tự động tính lại ngay bên trên
                </span>
              </div>

              <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                {filteredCandidateEntries.map(({ place, isSelected, assignedDay }) => (
                  <div
                    key={place.id}
                    className={`p-3 rounded-xl border transition flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/40'
                        : 'border-neutral-200 bg-white hover:border-neutral-300'
                    }`}
                  >
                    <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleCandidateOption(place, assignedDay)}
                        className="mt-1 h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {CANDIDATE_GROUP_ICON[place.categoryGroup]}
                          <strong className="text-xs text-neutral-950">{place.name}</strong>
                          <span className="text-[11px] text-neutral-500">
                            {CANDIDATE_GROUP_LABELS[place.categoryGroup]}
                            {place.priceTier ? ` · Mức ${place.priceTier}` : ''}
                            {' · '}
                            {place.onRoute ? 'Trên tuyến đi' : 'Tại điểm đến'}
                          </span>
                        </div>

                        <p className="text-[11px] text-neutral-700 leading-relaxed">{place.description}</p>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-500">
                          <span>Khu vực: {place.location}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Mở cửa <span className="font-mono tabular-nums">{place.openHours}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Gợi ý: {place.reason}</span>
                        </div>
                      </div>
                    </label>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pl-7 sm:pl-0">
                      <div className="text-right font-mono tabular-nums">
                        <span className="text-[10px] text-neutral-500 block font-sans">Chi phí dự kiến</span>
                        <strong className={`text-xs ${isSelected ? 'text-blue-700' : 'text-neutral-900'}`}>
                          {place.estimatedCost.toLocaleString('vi-VN')} ₫
                        </strong>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <select
                          value={assignedDay}
                          onChange={(e) => {
                            const nextDay = Number(e.target.value);
                            setCandidateTargetDay((prev) => ({
                              ...prev,
                              [place.id]: nextDay,
                            }));
                            if (isSelected) {
                              onChangeCandidateDay(place, nextDay);
                            }
                          }}
                          className="px-2 py-1 rounded-lg border border-neutral-200 bg-white text-[11px] font-semibold outline-none"
                        >
                          {editablePlan.days.map((d) => (
                            <option key={d.dayIndex} value={d.dayIndex}>
                              Ngày {d.dayIndex}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => onToggleCandidateOption(place, assignedDay)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition ${
                            isSelected
                              ? 'bg-blue-600 hover:bg-blue-700 text-white'
                              : 'bg-neutral-900 hover:bg-neutral-800 text-white'
                          }`}
                        >
                          {isSelected ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                          <span>{isSelected ? 'Đã chọn' : 'Chọn'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Nội dung Tab 3: Gợi ý vận hành & Rủi ro */}
          {previewSection === 'risks' && (
            <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
              {Array.isArray(aiGeneratedPlan.potentialRisks) && aiGeneratedPlan.potentialRisks.length > 0 && (
                <div className="space-y-2">
                  <h5 className="text-xs font-bold text-neutral-900">Rủi ro dự báo cần lưu ý</h5>
                  <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl">
                    {aiGeneratedPlan.potentialRisks.map((risk: any, idx: number) => (
                      <div key={idx} className="p-3 text-xs space-y-0.5">
                        <div className="font-bold text-neutral-900 flex items-center gap-1.5">
                          <AlertTriangle
                            className={`w-3.5 h-3.5 shrink-0 ${
                              risk.level === 'error' || risk.level === 'high'
                                ? 'text-red-600'
                                : 'text-amber-600'
                            }`}
                          />
                          <span>{risk.title}</span>
                        </div>
                        <p className="text-[11px] text-neutral-600">{risk.advice}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {Array.isArray(aiGeneratedPlan.aiOperationalSuggestions) &&
                aiGeneratedPlan.aiOperationalSuggestions.length > 0 && (
                  <div className="space-y-2">
                    <h5 className="text-xs font-bold text-neutral-900">Gợi ý điều phối từ AI</h5>
                    <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl">
                      {aiGeneratedPlan.aiOperationalSuggestions.map((sug: any, idx: number) => (
                        <div key={idx} className="p-3 text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-neutral-900">{sug.title}</strong>
                            {sug.savingEstimate && (
                              <span className="font-mono tabular-nums text-[11px] text-emerald-700 font-bold">
                                {sug.savingEstimate}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-neutral-600">{sug.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {(!aiGeneratedPlan.potentialRisks || aiGeneratedPlan.potentialRisks.length === 0) &&
                (!aiGeneratedPlan.aiOperationalSuggestions ||
                  aiGeneratedPlan.aiOperationalSuggestions.length === 0) && (
                  <p className="text-xs text-neutral-500">Không ghi nhận rủi ro vận hành đáng kể nào cho lộ trình này.</p>
                )}
            </div>
          )}

          {/* Thanh lưu cuối */}
          <div className="p-4 bg-neutral-50 border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-xs text-neutral-600">
              <span>Xác nhận khởi tạo tour với </span>
              <strong className="text-neutral-950 font-mono tabular-nums">{selectedActivitiesCount}</strong>
              <span> địa điểm / hoạt động đang chọn · Dự toán </span>
              <strong className="text-blue-700 font-mono tabular-nums">
                {budgetEvaluation.estimatedTotalVnd.toLocaleString('vi-VN')} ₫
              </strong>
            </div>

            <button
              type="button"
              onClick={onApplyAIPlan}
              disabled={isSaving || selectedActivitiesCount === 0}
              className="px-5 py-2.5 bg-neutral-950 hover:bg-neutral-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>
                {isSaving
                  ? 'Đang lưu chuyến đi...'
                  : `Lưu chuyến đi (${selectedActivitiesCount} địa điểm đã chọn)`}
              </span>
              {!isSaving && <ArrowRight className="w-3.5 h-3.5 text-red-400" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
