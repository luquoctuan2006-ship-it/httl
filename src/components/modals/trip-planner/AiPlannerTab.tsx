import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Camera,
  Check,
  CheckCircle2,
  Compass,
  Loader2,
  MapPin,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Route,
  Utensils,
  Wallet,
} from 'lucide-react';
import type { PlaceCoordinates } from '../../common/PlaceAutocompleteInput';
import {
  PLANNING_METHODS,
  TRANSPORT_MODES,
  computeCandidateSpatialProximity,
  findMatchingCandidateActivity,
  type BudgetAssessmentSummary,
  type CandidateCategoryGroup,
  type CandidatePlaceItem,
  type CandidateSpatialStatus,
  type EditableAiPlanState,
  type PlanningMethodId,
  type RouteCorridorStop,
  type TransportModeId,
} from './aiPlannerHelpers';
import { getActivityTypeLabel } from './activityTypeDisplay';
import { lookupCoordinates } from '../../../utils/route/vietnamGeo';
import type { DayValidationReport } from '../../../utils/schedule/scheduleValidator';
import type { TtdpCandidateSolveResult } from '../../../utils/route/ttdpSolver';
import type { BudgetCutOptimizationResult } from '../../../utils/trip/budgetOptimizer';
import { AiBudgetFitPanel } from './AiBudgetFitPanel';
import { AiPlannerSetupSidebar } from './AiPlannerSetupSidebar';
import { CandidateRouteMap, type RouteActivityPoint } from './CandidateRouteMap';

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
  hotel: 'Khách sạn',
  meal: 'Quán ăn',
  sightseeing: 'Tham quan',
  transport: 'Trên tuyến',
};

const CANDIDATE_GROUP_ICON: Record<CandidateCategoryGroup, React.ReactNode> = {
  hotel: <BedDouble className="w-3.5 h-3.5 text-teal-700 shrink-0" />,
  meal: <Utensils className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
  sightseeing: <Camera className="w-3.5 h-3.5 text-emerald-700 shrink-0" />,
  transport: <Navigation className="w-3.5 h-3.5 text-zinc-600 shrink-0" />,
};

function getSpatialTextClass(status: CandidateSpatialStatus): string {
  switch (status) {
    case 'on_route':
      return 'text-teal-700 font-bold';
    case 'central':
      return 'text-emerald-700 font-bold';
    case 'nearby':
      return 'text-zinc-700 font-semibold';
    default:
      return 'text-zinc-500';
  }
}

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
  const [spatialFilter, setSpatialFilter] = useState<'all' | 'on_route' | 'central'>('all');
  const [previewDayFilter, setPreviewDayFilter] = useState<number>(0);
  const [candidateTargetDay, setCandidateTargetDay] = useState<Record<string, number>>({});
  const [hoveredCandidateId, setHoveredCandidateId] = useState<string | null>(null);
  const [focusedCandidateId, setFocusedCandidateId] = useState<string | null>(null);
  const [isSetupCollapsed, setIsSetupCollapsed] = useState(false);

  const candidateRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (aiGeneratedPlan) {
      setPreviewSection('places');
      setPlaceCategoryFilter('all');
      setSpatialFilter('all');
      setPreviewDayFilter(0);
      setCandidateTargetDay({});
      setHoveredCandidateId(null);
      setFocusedCandidateId(null);
      setIsSetupCollapsed(false);
    }
  }, [aiGeneratedPlan]);

  const resolvedOriginCoords = useMemo(
    () => aiOriginCoordinates ?? lookupCoordinates(editablePlan?.origin || aiOrigin),
    [aiOriginCoordinates, editablePlan?.origin, aiOrigin],
  );

  const resolvedDestCoords = useMemo(
    () => aiDestinationCoordinates ?? lookupCoordinates(editablePlan?.destination || aiDestination),
    [aiDestinationCoordinates, editablePlan?.destination, aiDestination],
  );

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

  // Các điểm tuyến đường đang chọn (từ Origin -> hoạt động đã chọn -> Destination) dùng để phân loại "Tiện đường"
  const routeActivityPoints = useMemo<RouteActivityPoint[]>(() => {
    if (!editablePlan) return [];
    const points: RouteActivityPoint[] = [];
    const orderedDays = [...editablePlan.days].sort((a, b) => a.dayIndex - b.dayIndex);
    for (const day of orderedDays) {
      const sortedActs = day.activities
        .filter((a) => a.selected)
        .sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || ''));
      for (const act of sortedActs) {
        if (
          act.coordinates &&
          Number.isFinite(act.coordinates.lat) &&
          Number.isFinite(act.coordinates.lng) &&
          (Math.abs(act.coordinates.lat) > 0.0001 || Math.abs(act.coordinates.lng) > 0.0001)
        ) {
          points.push({
            id: act.id,
            name: act.title,
            lat: act.coordinates.lat,
            lng: act.coordinates.lng,
            dayIndex: day.dayIndex,
            type: act.type,
          });
        }
      }
    }
    return points;
  }, [editablePlan]);

  const routeCorridorPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    if (resolvedOriginCoords) pts.push(resolvedOriginCoords);
    for (const act of routeActivityPoints) pts.push({ lat: act.lat, lng: act.lng });
    if (resolvedDestCoords) pts.push(resolvedDestCoords);
    return pts;
  }, [resolvedOriginCoords, routeActivityPoints, resolvedDestCoords]);

  const candidateSelectionEntries = useMemo(() => {
    if (!editablePlan) return [];
    return editablePlan.candidatePlaces.map((place) => {
      const matched = findMatchingCandidateActivity(editablePlan.days, place);
      const isSelected = Boolean(matched?.activity.selected);
      const assignedDay = matched?.activity.selected
        ? matched.dayIndex
        : candidateTargetDay[place.id] ?? matched?.dayIndex ?? place.suggestedDay;
      const spatial = computeCandidateSpatialProximity({
        candidate: place,
        routePoints: routeCorridorPoints,
        centerPoint: resolvedDestCoords,
      });
      return { place, isSelected, assignedDay, spatial };
    });
  }, [editablePlan, candidateTargetDay, routeCorridorPoints, resolvedDestCoords]);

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

  const spatialCounts = useMemo(() => {
    let onRoute = 0;
    let central = 0;
    for (const entry of candidateSelectionEntries) {
      if (entry.spatial.status === 'on_route') onRoute += 1;
      else if (entry.spatial.status === 'central') central += 1;
    }
    return { onRoute, central };
  }, [candidateSelectionEntries]);

  const filteredCandidateEntries = useMemo(() => {
    return candidateSelectionEntries.filter((entry) => {
      if (placeCategoryFilter !== 'all' && entry.place.categoryGroup !== placeCategoryFilter) {
        return false;
      }
      if (spatialFilter === 'on_route' && entry.spatial.status !== 'on_route') {
        return false;
      }
      if (spatialFilter === 'central' && entry.spatial.status !== 'central') {
        return false;
      }
      return true;
    });
  }, [candidateSelectionEntries, placeCategoryFilter, spatialFilter]);

  const mapCandidateEntries = useMemo(
    () =>
      filteredCandidateEntries.map((entry) => ({
        candidate: entry.place,
        isSelected: entry.isSelected,
        assignedDay: entry.assignedDay,
        spatial: entry.spatial,
      })),
    [filteredCandidateEntries],
  );

  const handleFocusCandidateFromMap = (candidateId: string) => {
    setFocusedCandidateId(candidateId);
    setPreviewSection('places');
    window.setTimeout(() => {
      const row = candidateRowRefs.current.get(candidateId);
      row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 60);
  };

  const selectedMethodLabel =
    PLANNING_METHODS.find((m) => m.id === aiPlanningMethod)?.label ?? 'Cân bằng tổng thể';
  const selectedTransportLabel =
    TRANSPORT_MODES.find((t) => t.id === aiTransportMode)?.label ?? 'Tự động';
  const hasGeneratedResult = Boolean(aiGeneratedPlan && editablePlan && budgetEvaluation);

  if (!isActive) return null;

  return (
    <div className="text-xs">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* CỘT TRÁI: Các bảng cấu hình tạo chuyến đi (luôn đứng bên trái) */}
        {(!hasGeneratedResult || !isSetupCollapsed) && (
          <div
            className={`${
              hasGeneratedResult ? 'lg:col-span-4' : 'lg:col-span-5'
            } lg:max-h-[calc(94vh-170px)] lg:overflow-y-auto lg:pr-1`}
          >
            <AiPlannerSetupSidebar
              aiOrigin={aiOrigin}
              setAiOrigin={setAiOrigin}
              aiOriginCoordinates={aiOriginCoordinates}
              setAiOriginCoordinates={setAiOriginCoordinates}
              aiDestination={aiDestination}
              setAiDestination={setAiDestination}
              aiDestinationCoordinates={aiDestinationCoordinates}
              setAiDestinationCoordinates={setAiDestinationCoordinates}
              aiDays={aiDays}
              setAiDays={setAiDays}
              aiStartDate={aiStartDate}
              setAiStartDate={setAiStartDate}
              aiBudget={aiBudget}
              onSelectBudgetPreset={onSelectBudgetPreset}
              aiBudgetAmount={aiBudgetAmount}
              setAiBudgetAmount={setAiBudgetAmount}
              aiPlanningMethod={aiPlanningMethod}
              setAiPlanningMethod={setAiPlanningMethod}
              aiTransportMode={aiTransportMode}
              setAiTransportMode={setAiTransportMode}
              corridorStops={corridorStops}
              selectedStopNames={selectedStopNames}
              customStopInput={customStopInput}
              setCustomStopInput={setCustomStopInput}
              onToggleRouteStop={onToggleRouteStop}
              onAddCustomStop={onAddCustomStop}
              aiTravelStyle={aiTravelStyle}
              setAiTravelStyle={setAiTravelStyle}
              aiGroupType={aiGroupType}
              setAiGroupType={setAiGroupType}
              memberCount={memberCount}
              aiPreferences={aiPreferences}
              setAiPreferences={setAiPreferences}
              aiIsLoading={aiIsLoading}
              aiJobStatus={aiJobStatus}
              hasGeneratedPlan={Boolean(editablePlan)}
              onGenerateAI={onGenerateAI}
            />
          </div>
        )}

        {/* CỘT PHẢI: Xem trước hành lang tuyến (trước khi tạo) HOẶC Map-First Split gợi ý (sau khi bấm gợi ý) */}
        <div
          className={
            hasGeneratedResult
              ? isSetupCollapsed
                ? 'lg:col-span-12'
                : 'lg:col-span-8'
              : 'lg:col-span-7'
          }
        >
          {!hasGeneratedResult ? (
            <div className="space-y-3">
              {/* Bản đồ hành lang tuyến trực quan ngay bên phải bảng cấu hình */}
              <CandidateRouteMap
                originName={aiOrigin || 'Điểm xuất phát'}
                originCoords={resolvedOriginCoords}
                destinationName={aiDestination || 'Điểm đến'}
                destinationCoords={resolvedDestCoords}
                corridorStops={corridorStops}
                selectedStopNames={selectedStopNames}
                onToggleCorridorStop={onToggleRouteStop}
                heightClassName="h-[300px] sm:h-[340px]"
              />

              {/* Trạng thái đang sinh gợi ý hoặc Tóm tắt ngân sách & phương pháp chuẩn bị */}
              {aiIsLoading ? (
                <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/70 space-y-2">
                  <div className="flex items-center gap-2 text-teal-950 font-bold">
                    <Loader2 className="w-4 h-4 animate-spin text-teal-700 shrink-0" />
                    <span>{aiJobStatus || 'Đang tổng hợp quán ăn, khách sạn, điểm tham quan...'}</span>
                  </div>
                  <p className="text-[11px] text-teal-800/90 leading-relaxed pl-6">
                    Hệ thống đang đối chiếu vị trí dọc tuyến, giờ mở cửa thực tế và hạn mức ngân sách bạn đã chọn.
                  </p>
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/80 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-200">
                    <div className="flex items-center gap-1.5 font-bold text-zinc-900">
                      <Wallet className="w-4 h-4 text-teal-700" />
                      <span>Tóm tắt ngân sách &amp; phương án chuẩn bị</span>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-zinc-600">
                      {aiDays} ngày · {memberCount} khách
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-white p-3 rounded-lg border border-zinc-200 font-mono tabular-nums">
                    <div>
                      <span className="text-[10px] text-zinc-500 block font-sans">Ngân sách ban đầu</span>
                      <strong className="text-zinc-950">
                        {aiBudgetAmount > 0 ? `${aiBudgetAmount.toLocaleString('vi-VN')} ₫` : 'Chưa đặt'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block font-sans">Phương pháp</span>
                      <strong className="text-teal-800 font-sans truncate block">{selectedMethodLabel}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block font-sans">Phương tiện</span>
                      <strong className="text-zinc-900 font-sans truncate block">{selectedTransportLabel}</strong>
                    </div>
                  </div>

                  <p className="text-[11px] text-zinc-600 leading-relaxed">
                    Khi bấm <strong className="text-zinc-900">Gợi ý quán ăn, khách sạn, điểm chơi</strong> ở bảng bên trái, toàn bộ địa điểm gợi ý sẽ hiển thị dạng{' '}
                    <strong className="text-zinc-900">danh sách gọn bên cạnh bản đồ vị trí xung quanh</strong> để bạn thấy ngay điểm nào{' '}
                    <strong className="text-teal-700">tiện đường</strong>, điểm nào ở <strong className="text-emerald-700">trung tâm</strong> và kiểm tra tức thì xem có vượt ngân sách ban đầu hay không.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
              {/* Header kết quả + nút bật/tắt cột cấu hình bên trái */}
              <div className="px-4 py-3 bg-[#142423] text-white flex flex-wrap items-center justify-between gap-2.5 border-b border-[#26403E]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setIsSetupCollapsed((v) => !v)}
                    className="h-8 px-2.5 rounded-lg bg-[#192B29] hover:bg-[#223937] border border-[#26403E] text-zinc-100 text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    title={isSetupCollapsed ? 'Mở lại bảng cấu hình bên trái' : 'Thu gọn bảng cấu hình bên trái'}
                  >
                    {isSetupCollapsed ? (
                      <>
                        <PanelLeftOpen className="w-3.5 h-3.5 text-teal-300" />
                        <span>Mở bảng tạo</span>
                      </>
                    ) : (
                      <>
                        <PanelLeftClose className="w-3.5 h-3.5 text-teal-300" />
                        <span>Thu gọn bảng trái</span>
                      </>
                    )}
                  </button>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-300">
                      <span className="font-mono font-bold text-teal-300">{editablePlan!.tripCode}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">
                        {editablePlan!.origin} → {editablePlan!.destination}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">~{editablePlan!.totalKm} km</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{editablePlan!.vehicle}</span>
                    </div>
                    <h4 className="text-xs sm:text-sm font-bold text-white truncate">
                      {editablePlan!.title}
                    </h4>
                  </div>
                </div>

                <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                  <div className="text-right">
                    <span className="text-[10px] text-zinc-300 block font-sans">Đang chọn</span>
                    <strong className="text-xs text-white">
                      {selectedActivitiesCount}/{totalActivitiesCount} mục
                    </strong>
                  </div>
                </div>
              </div>

              {/* Thanh trạng thái kiểm tra khả thi + nút tối ưu nhanh */}
              <div className="px-3.5 py-2 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  {planValidation &&
                    (planValidation.totalErrors > 0 ? (
                      <span className="inline-flex items-center gap-1 font-bold text-rose-700">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {planValidation.totalErrors} vấn đề về giờ giấc/di chuyển
                          {planValidation.totalWarnings > 0 ? ` · ${planValidation.totalWarnings} lưu ý` : ''}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Không có vấn đề về giờ giấc
                          {planValidation.totalWarnings > 0 ? ` · ${planValidation.totalWarnings} lưu ý` : ''}
                        </span>
                      </span>
                    ))}
                  <span aria-hidden="true" className="text-zinc-300">
                    |
                  </span>
                  <span className="text-zinc-600 font-medium">
                    {matrixSource === 'osrm-table' ? 'Đường bộ thực tế' : 'Ước tính theo tuyến'}
                  </span>
                  {ttdpSolveMeta && (
                    <>
                      <span aria-hidden="true" className="text-zinc-300">
                        ·
                      </span>
                      <span
                        className="font-mono tabular-nums text-teal-800 font-bold"
                        title={ttdpSolveMeta.modelAssumptions}
                      >
                        Điểm phù hợp: {ttdpSolveMeta.utilityScore}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onRunTtdpCandidateSolver}
                    title="Tự chọn địa điểm phù hợp ngân sách và sắp xếp lịch trình theo giờ, quãng đường"
                    className="h-8 px-2.5 rounded-lg bg-[#142423] hover:bg-[#192B29] text-white text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Compass className="w-3 h-3 text-teal-300" />
                    <span>Tự chọn điểm &amp; xếp lịch</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOptimizePreviewWithTsp}
                    title="Giữ nguyên các điểm bạn đã chọn và chỉ sắp lại thứ tự đi ngắn nhất"
                    className="h-8 px-2.5 rounded-lg bg-white hover:bg-teal-50 text-teal-800 border border-teal-200 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Route className="w-3 h-3" />
                    <span>Chỉ sắp lại thứ tự</span>
                  </button>
                </div>
              </div>

              {/* MAP-FIRST SPLIT: BÊN TRÁI LÀ DANH SÁCH GỌN — BÊN PHẢI LÀ BẢN ĐỒ TUYẾN + NGÂN SÁCH */}
              <div className="p-3.5 grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
                {/* NỬA TRÁI CỦA KHU GỢI Ý: Danh sách gọn địa điểm / lịch trình / rủi ro */}
                <div className="xl:col-span-6 space-y-2.5 min-w-0">
                  {/* Tab chuyển xem Gợi ý / Lịch trình / Lưu ý */}
                  <div className="flex flex-wrap items-center gap-1 bg-zinc-100 p-1 rounded-xl border border-zinc-200/70">
                    <button
                      type="button"
                      onClick={() => setPreviewSection('places')}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                        previewSection === 'places'
                          ? 'bg-white text-zinc-950 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      Địa điểm ({editablePlan!.candidatePlaces.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewSection('itinerary')}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                        previewSection === 'itinerary'
                          ? 'bg-white text-zinc-950 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      Lịch trình ({selectedActivitiesCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewSection('risks')}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                        previewSection === 'risks'
                          ? 'bg-white text-zinc-950 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      Lưu ý (
                      {(aiGeneratedPlan.potentialRisks?.length || 0) +
                        (aiGeneratedPlan.aiOperationalSuggestions?.length || 0)}
                      )
                    </button>
                  </div>

                  {/* TAB 1: DANH SÁCH GỌN QUÁN ĂN, KHÁCH SẠN, ĐIỂM THAM QUAN */}
                  {previewSection === 'places' && (
                    <div className="space-y-2">
                      {/* Bộ lọc nhóm & bộ lọc vị trí (Tiện đường / Trung tâm) */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPlaceCategoryFilter('all')}
                            className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                              placeCategoryFilter === 'all'
                                ? 'bg-[#142423] text-white'
                                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                            }`}
                          >
                            Tất cả ({candidateSelectionEntries.length})
                          </button>
                          {(['hotel', 'meal', 'sightseeing', 'transport'] as CandidateCategoryGroup[]).map(
                            (group) => {
                              const stats = categoryCounts[group];
                              if (stats.total === 0) return null;
                              return (
                                <button
                                  key={group}
                                  type="button"
                                  onClick={() => setPlaceCategoryFilter(group)}
                                  className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                                    placeCategoryFilter === group
                                      ? 'bg-teal-700 text-white'
                                      : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                                  }`}
                                >
                                  <span>{CANDIDATE_GROUP_LABELS[group]}</span>
                                  <span className="font-mono tabular-nums text-[10px] opacity-85">
                                    {stats.selected}/{stats.total}
                                  </span>
                                </button>
                              );
                            },
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1 text-[10px]">
                          <span className="text-zinc-500 font-semibold mr-0.5">Vị trí:</span>
                          <button
                            type="button"
                            onClick={() => setSpatialFilter('all')}
                            className={`px-2 py-0.5 rounded border font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                              spatialFilter === 'all'
                                ? 'bg-[#142423] text-white border-[#142423]'
                                : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-300'
                            }`}
                          >
                            Tất cả
                          </button>
                          <button
                            type="button"
                            onClick={() => setSpatialFilter('on_route')}
                            className={`px-2 py-0.5 rounded border font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                              spatialFilter === 'on_route'
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white text-teal-800 border-zinc-200 hover:border-teal-300'
                            }`}
                          >
                            Tiện đường ({spatialCounts.onRoute})
                          </button>
                          <button
                            type="button"
                            onClick={() => setSpatialFilter('central')}
                            className={`px-2 py-0.5 rounded border font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                              spatialFilter === 'central'
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'bg-white text-emerald-700 border-zinc-200 hover:border-emerald-300'
                            }`}
                          >
                            Trung tâm ({spatialCounts.central})
                          </button>
                        </div>
                      </div>

                      {/* Danh sách gọn từng điểm */}
                      <div className="rounded-xl border border-zinc-200 divide-y divide-zinc-100 max-h-[430px] overflow-y-auto bg-white">
                        {filteredCandidateEntries.length === 0 ? (
                          <div className="p-4 text-center text-zinc-500 text-xs">
                            Không có điểm gợi ý phù hợp bộ lọc hiện tại.
                          </div>
                        ) : (
                          filteredCandidateEntries.map(({ place, isSelected, assignedDay, spatial }) => {
                            const isFocused = focusedCandidateId === place.id;
                            return (
                              <div
                                key={place.id}
                                ref={(el) => {
                                  if (el) candidateRowRefs.current.set(place.id, el);
                                  else candidateRowRefs.current.delete(place.id);
                                }}
                                onMouseEnter={() => setHoveredCandidateId(place.id)}
                                onMouseLeave={() =>
                                  setHoveredCandidateId((cur) => (cur === place.id ? null : cur))
                                }
                                className={`px-3 py-2.5 transition ${
                                  isFocused
                                    ? 'bg-teal-50/70'
                                    : isSelected
                                      ? 'bg-teal-50/35 hover:bg-teal-50/55'
                                      : 'bg-white hover:bg-zinc-50'
                                }`}
                              >
                                <div className="flex items-start gap-2.5">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => onToggleCandidateOption(place, assignedDay)}
                                    className="mt-0.5 h-4 w-4 rounded border-zinc-300 text-teal-700 accent-teal-700 focus:ring-teal-700 cursor-pointer shrink-0"
                                    aria-label={`Chọn ${place.name}`}
                                  />

                                  <div className="min-w-0 flex-1 space-y-1">
                                    {/* Dòng 1: Tên + Chi phí */}
                                    <div className="flex items-start justify-between gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setFocusedCandidateId(place.id)}
                                        className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer group"
                                        title="Xem vị trí trên bản đồ bên phải"
                                      >
                                        {CANDIDATE_GROUP_ICON[place.categoryGroup]}
                                        <span className="font-bold text-xs text-zinc-950 group-hover:text-teal-700 truncate">
                                          {place.name}
                                        </span>
                                      </button>

                                      <span
                                        className={`font-mono tabular-nums text-xs font-bold shrink-0 ${
                                          isSelected ? 'text-teal-800' : 'text-zinc-900'
                                        }`}
                                      >
                                        {place.estimatedCost.toLocaleString('vi-VN')} ₫
                                      </span>
                                    </div>

                                    {/* Dòng 2: Vị trí (Tiện đường / Trung tâm) · Loại · Giờ mở cửa */}
                                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-zinc-500">
                                      <span className={getSpatialTextClass(spatial.status)}>
                                        {spatial.label}
                                      </span>
                                      <span className="font-mono tabular-nums text-zinc-500">
                                        ({spatial.detailLabel})
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span>{CANDIDATE_GROUP_LABELS[place.categoryGroup]}</span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums">
                                        Mở {place.openHours}
                                      </span>
                                    </div>

                                    {/* Dòng 3: Mô tả ngắn + Chọn ngày + Xem ghim */}
                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                      <span
                                        className="text-[11px] text-zinc-600 truncate max-w-[230px]"
                                        title={place.description}
                                      >
                                        {place.location} · {place.reason}
                                      </span>

                                      <div className="flex items-center gap-1.5 shrink-0">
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
                                          className="px-1.5 py-0.5 rounded border border-zinc-200 bg-white text-[10px] font-semibold outline-none focus:border-teal-700"
                                        >
                                          {editablePlan!.days.map((d) => (
                                            <option key={d.dayIndex} value={d.dayIndex}>
                                              Ngày {d.dayIndex}
                                            </option>
                                          ))}
                                        </select>

                                        <button
                                          type="button"
                                          onClick={() => setFocusedCandidateId(place.id)}
                                          className="px-1.5 py-0.5 rounded border border-zinc-200 hover:border-teal-400 text-[10px] font-semibold text-zinc-700 hover:text-teal-700 flex items-center gap-0.5 whitespace-nowrap shrink-0 cursor-pointer"
                                          title="Định vị trên bản đồ bên phải"
                                        >
                                          <MapPin className="w-2.5 h-2.5" />
                                          <span>Vị trí</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => onToggleCandidateOption(place, assignedDay)}
                                          className={`px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-0.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                                            isSelected
                                              ? 'bg-teal-700 hover:bg-teal-800 text-white'
                                              : 'bg-[#142423] hover:bg-[#192B29] text-white'
                                          }`}
                                        >
                                          {isSelected ? (
                                            <Check className="w-2.5 h-2.5" />
                                          ) : (
                                            <Plus className="w-2.5 h-2.5" />
                                          )}
                                          <span>{isSelected ? 'Đã chọn' : 'Chọn'}</span>
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 2: LỊCH TRÌNH THEO NGÀY */}
                  {previewSection === 'itinerary' && (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-1 overflow-x-auto pb-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDayFilter(0)}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                            previewDayFilter === 0
                              ? 'bg-[#142423] text-white'
                              : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                          }`}
                        >
                          Tất cả ({editablePlan!.days.length} ngày)
                        </button>
                        {editablePlan!.days.map((d) => {
                          const activeCount = d.activities.filter((a) => a.selected).length;
                          return (
                            <button
                              key={d.dayIndex}
                              type="button"
                              onClick={() => setPreviewDayFilter(d.dayIndex)}
                              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                                previewDayFilter === d.dayIndex
                                  ? 'bg-teal-700 text-white'
                                  : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                              }`}
                            >
                              Ngày {d.dayIndex} ({activeCount}/{d.activities.length})
                            </button>
                          );
                        })}
                      </div>

                      <div className="space-y-2.5 max-h-[430px] overflow-y-auto pr-0.5">
                        {editablePlan!.days
                          .filter((d) => previewDayFilter === 0 || d.dayIndex === previewDayFilter)
                          .map((day) => (
                            <div
                              key={day.dayIndex}
                              className="border border-zinc-200 rounded-xl overflow-hidden"
                            >
                              <div className="px-3 py-1.5 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between gap-2">
                                <span className="font-bold text-[11px] text-zinc-900">
                                  {day.fullDate}
                                </span>
                                {planValidation?.byDay[day.dayIndex]?.errorCount ? (
                                  <span className="text-[10px] font-bold text-rose-700">
                                    {planValidation.byDay[day.dayIndex].errors[0]?.message}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-zinc-500 truncate max-w-[160px]">
                                    {day.dispatcherNote}
                                  </span>
                                )}
                              </div>

                              <div className="divide-y divide-zinc-100">
                                {day.activities.map((act) => (
                                  <label
                                    key={act.id}
                                    className={`px-3 py-2 flex items-start gap-2.5 transition ${
                                      act.selected
                                        ? 'bg-white'
                                        : 'bg-zinc-50/80 opacity-60'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={act.selected}
                                      disabled={Boolean(act.routeLeg)}
                                      onChange={() => onToggleActivitySelected(day.dayIndex, act.id)}
                                      aria-label={act.routeLeg ? 'Chặng di chuyển bắt buộc' : `Chọn ${act.title}`}
                                      title={act.routeLeg ? 'Chặng đi/về chính luôn được giữ trong lịch trình' : undefined}
                                      className="mt-0.5 h-3.5 w-3.5 rounded border-zinc-300 text-teal-700 accent-teal-700 cursor-pointer disabled:cursor-not-allowed shrink-0"
                                    />
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center justify-between gap-2">
                                        <span
                                          className={`font-bold text-[11px] truncate ${
                                            act.selected
                                              ? 'text-zinc-950'
                                              : 'line-through text-zinc-500'
                                          }`}
                                        >
                                          {act.title}
                                        </span>
                                        <span className="font-mono tabular-nums text-[11px] font-bold text-zinc-900 shrink-0">
                                          {(act.cost || 0).toLocaleString('vi-VN')} ₫
                                        </span>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-x-1.5 text-[10px] text-zinc-500 mt-0.5">
                                        <span className="font-mono tabular-nums text-teal-800 font-semibold">
                                          {act.timeStart}–{act.timeEnd}
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <span>{act.location}</span>
                                        <span aria-hidden="true">·</span>
                                        <span>{getActivityTypeLabel(act.type)}</span>
                                        {act.routeLeg && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="font-semibold text-teal-800">
                                              {act.routeLeg === 'outbound' ? 'Chặng đi' : 'Chặng về'}
                                            </span>
                                          </>
                                        )}
                                      </div>
                                    </div>
                                  </label>
                                ))}
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* TAB 3: GỢI Ý VẬN HÀNH & RỦI RO */}
                  {previewSection === 'risks' && (
                    <div className="space-y-2.5 max-h-[430px] overflow-y-auto pr-0.5">
                      {Array.isArray(aiGeneratedPlan.potentialRisks) &&
                        aiGeneratedPlan.potentialRisks.length > 0 && (
                          <div className="rounded-xl border border-zinc-200 divide-y divide-zinc-100">
                            {aiGeneratedPlan.potentialRisks.map((risk: any, idx: number) => (
                              <div key={idx} className="p-2.5 text-xs space-y-0.5">
                                <div className="font-bold text-zinc-900 flex items-center gap-1.5">
                                  <AlertTriangle
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      risk.level === 'error' || risk.level === 'high'
                                        ? 'text-rose-600'
                                        : 'text-amber-600'
                                    }`}
                                  />
                                  <span>{risk.title}</span>
                                </div>
                                <p className="text-[11px] text-zinc-600">{risk.advice}</p>
                              </div>
                            ))}
                          </div>
                        )}

                      {Array.isArray(aiGeneratedPlan.aiOperationalSuggestions) &&
                        aiGeneratedPlan.aiOperationalSuggestions.length > 0 && (
                          <div className="rounded-xl border border-zinc-200 divide-y divide-zinc-100">
                            {aiGeneratedPlan.aiOperationalSuggestions.map((sug: any, idx: number) => (
                              <div key={idx} className="p-2.5 text-xs space-y-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <strong className="text-zinc-900">{sug.title}</strong>
                                  {sug.savingEstimate && (
                                    <span className="font-mono tabular-nums text-[10px] text-emerald-700 font-bold">
                                      {sug.savingEstimate}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-zinc-600">{sug.description}</p>
                              </div>
                            ))}
                          </div>
                        )}

                      {(!aiGeneratedPlan.potentialRisks || aiGeneratedPlan.potentialRisks.length === 0) &&
                        (!aiGeneratedPlan.aiOperationalSuggestions ||
                          aiGeneratedPlan.aiOperationalSuggestions.length === 0) && (
                          <p className="text-xs text-zinc-500 p-3 rounded-xl border border-zinc-200">
                            Không ghi nhận rủi ro vận hành đáng kể nào cho lộ trình này.
                          </p>
                        )}
                    </div>
                  )}
                </div>

                {/* NỬA PHẢI CỦA KHU GỢI Ý: Bản đồ nhỏ vừa nhìn thấy xung quanh + Kiểm tra Vượt/Đủ ngân sách */}
                <div className="xl:col-span-6 space-y-3 min-w-0">
                  <CandidateRouteMap
                    originName={editablePlan!.origin}
                    originCoords={resolvedOriginCoords}
                    destinationName={editablePlan!.destination}
                    destinationCoords={resolvedDestCoords}
                    routeActivityPoints={routeActivityPoints}
                    candidates={mapCandidateEntries}
                    focusedCandidateId={focusedCandidateId}
                    hoveredCandidateId={hoveredCandidateId}
                    onFocusCandidate={handleFocusCandidateFromMap}
                    heightClassName="h-[255px] sm:h-[275px]"
                  />

                  <AiBudgetFitPanel
                    budgetEvaluation={budgetEvaluation!}
                    minLossBudgetCut={minLossBudgetCut}
                    aiBudgetSummary={editablePlan!.aiBudgetAssessment?.summary}
                    onToggleActivitySelected={onToggleActivitySelected}
                    onApplyMinLossBudgetCut={onApplyMinLossBudgetCut}
                    onRaiseBudgetToRecommended={onRaiseBudgetToRecommended}
                  />
                </div>
              </div>

              {/* Thanh xác nhận lưu cuối */}
              <div className="px-4 py-3 bg-zinc-50 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="text-xs text-zinc-600">
                  <span>Khởi tạo tour với </span>
                  <strong className="text-zinc-950 font-mono tabular-nums">
                    {selectedActivitiesCount}
                  </strong>
                  <span> điểm đang chọn · Dự toán </span>
                  <strong className="text-teal-800 font-mono tabular-nums">
                    {budgetEvaluation!.estimatedTotalVnd.toLocaleString('vi-VN')} ₫
                  </strong>
                </div>

                <button
                  type="button"
                  onClick={onApplyAIPlan}
                  disabled={isSaving || selectedActivitiesCount === 0}
                  className="h-9 px-4 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>
                    {isSaving
                      ? 'Đang lưu chuyến đi...'
                      : `Lưu chuyến đi (${selectedActivitiesCount} địa điểm đã chọn)`}
                  </span>
                  {!isSaving && <ArrowRight className="w-3.5 h-3.5 text-teal-100" />}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
