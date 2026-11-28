import React, { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { Activity, DaySchedule, TripData } from '../../../types/travel';
import { autoArrangeDayActivities } from '../../../utils/schedule/scheduleAutoArranger';
import { formatClock, parseClock, parseRules } from '../../../utils/schedule/scheduleValidator';
import { countDayActivities } from '../../../utils/trip/tripHelpers';
import { syncDaysWithStartDate } from '../../../utils/route/tripRouteSync';
import { buildAIPlanWaypoints, lookupCoordinates } from '../../../utils/route/vietnamGeo';
import type { PlaceCoordinates } from '../../common/PlaceAutocompleteInput';
import { buildDayCalendarMetadata, getTodayISODate, resolveActivityCoordinatesWithFallback, type TripCreatorOwner } from './helpers';
import { buildManualTrip } from './buildManualTrip';

type StateSetter<T> = Dispatch<SetStateAction<T>>;

interface UseManualTripPlannerOptions {
  owner?: TripCreatorOwner;
  onApplyPlan: (trip: TripData) => Promise<void>;
  onClose: () => void;
  setErrorMsg: StateSetter<string | null>;
  setSuccessMsg: StateSetter<string | null>;
  setIsSaving: StateSetter<boolean>;
}

function createInitialManualDays(startDateIso: string): DaySchedule[] {
  const themes = ['Khởi hành & Tham quan', 'Trải nghiệm thực tế', 'Mua sắm & Kết thúc'];
  return themes.map((theme, idx) => {
    const dayIndex = idx + 1;
    return {
      dayIndex,
      ...buildDayCalendarMetadata(startDateIso, dayIndex, theme),
      confirmedCount: 0,
      pendingCount: 0,
      dispatcherNote: '',
      activities: [],
    };
  });
}

function generateRandomTripCode(): string {
  return `VN-${Math.floor(100 + Math.random() * 900)}`;
}

export function useManualTripPlanner({ owner, onApplyPlan, onClose, setErrorMsg, setSuccessMsg, setIsSaving }: UseManualTripPlannerOptions) {
  // ==========================================
  // STATE CHO LẬP LỊCH TRUYỀN THỐNG (THỦ CÔNG)
  // Không có bất kỳ dữ liệu mẫu hay dữ liệu tĩnh nào
  // ==========================================
  const [tripTitle, setTripTitle] = useState('');
  const [tripCode, setTripCode] = useState(generateRandomTripCode);
  const [origin, setOrigin] = useState('');
  const [originCoordinates, setOriginCoordinates] = useState<PlaceCoordinates | undefined>(undefined);
  const [destination, setDestination] = useState('');
  const [destinationCoordinates, setDestinationCoordinates] = useState<PlaceCoordinates | undefined>(undefined);
  const [startDate, setStartDateState] = useState(getTodayISODate);
  const [totalDays, setTotalDays] = useState(3);
  const [vehicle, setVehicle] = useState('Xe 29 chỗ tiêu chuẩn');
  const [membersCount, setMembersCount] = useState(15);
  const [budgetEstimated, setBudgetEstimated] = useState<number | ''>('');

  // Danh sách các ngày trong lịch trình thủ công
  const [manualDays, setManualDays] = useState<DaySchedule[]>(() => createInitialManualDays(getTodayISODate()));
  const [activeDayIndex, setActiveDayIndex] = useState(1);
  const startDateRef = useRef(startDate);
  startDateRef.current = startDate;
  const isSubmittingRef = useRef(false);

  const setStartDate: StateSetter<string> = (nextVal) => {
    const resolved = typeof nextVal === 'function' ? nextVal(startDateRef.current) : nextVal;
    startDateRef.current = resolved;
    setStartDateState(resolved);
    setManualDays((prevDays) => syncDaysWithStartDate(prevDays, resolved));
  };

  // State thêm / sửa hoạt động trong ngày
  const [isActivityFormOpen, setIsActivityFormOpen] = useState(false);
  const [editingActivityId, setEditingActivityId] = useState<string | null>(null);
  const [actTitle, setActTitle] = useState('');
  const [actTimeStart, setActTimeStart] = useState('08:00');
  const [actTimeEnd, setActTimeEnd] = useState('09:30');
  const [actLocation, setActLocation] = useState('');
  const [actCoordinates, setActCoordinates] = useState<PlaceCoordinates | undefined>(undefined);
  const [actType, setActType] = useState<Activity['type']>('sightseeing');
  const [actCost, setActCost] = useState<number | ''>('');
  const [actDetails, setActDetails] = useState('');
  const [actFormError, setActFormError] = useState<string | null>(null);

  // Đồng bộ số ngày khi người dùng đổi số ngày ở chế độ truyền thống
  const handleUpdateTotalDays = (newDaysCount: number) => {
    const validCount = Number.isFinite(newDaysCount) ? Math.max(1, Math.min(30, Math.round(newDaysCount))) : 1;
    setTotalDays(validCount);
    setManualDays((prev) => {
      if (prev.length === validCount) return prev;
      if (prev.length < validCount) {
        const added: DaySchedule[] = [];
        for (let i = prev.length + 1; i <= validCount; i++) {
          added.push({
            dayIndex: i,
            ...buildDayCalendarMetadata(startDate, i, 'Lịch trình chi tiết'),
            confirmedCount: 0,
            pendingCount: 0,
            dispatcherNote: '',
            activities: [],
          });
        }
        return [...prev, ...added];
      }
      return prev.slice(0, validCount);
    });
    if (activeDayIndex > validCount) {
      setActiveDayIndex(validCount);
    }
  };

  const currentDay = manualDays.find((d) => d.dayIndex === activeDayIndex) || manualDays[0];

  // Mở form thêm hoạt động mới vào ngày hiện tại
  const handleOpenAddActivity = () => {
    setEditingActivityId(null);
    setActTitle('');
    // Đề xuất giờ tiếp theo dựa trên hoạt động muộn nhất trong ngày
    const acts = currentDay.activities || [];
    if (acts.length > 0) {
      const latestEndMins = acts.reduce<number | null>((maxEnd, act) => {
        const parsedEnd = parseClock(act.timeEnd);
        if (parsedEnd === null) return maxEnd;
        return maxEnd === null || parsedEnd > maxEnd ? parsedEnd : maxEnd;
      }, null);
      const startMins = Math.min(23 * 60 + 29, latestEndMins !== null ? latestEndMins : 10 * 60);
      const endMins = Math.min(23 * 60 + 59, startMins + 90);
      setActTimeStart(formatClock(startMins));
      setActTimeEnd(formatClock(endMins));
    } else {
      setActTimeStart('08:00');
      setActTimeEnd('09:30');
    }
    const defaultLoc = destination || '';
    setActLocation(defaultLoc);
    setActCoordinates(
      destinationCoordinates ?? (defaultLoc ? lookupCoordinates(defaultLoc) ?? undefined : undefined),
    );
    setActType('sightseeing');
    setActCost('');
    setActDetails('');
    setActFormError(null);
    setIsActivityFormOpen(true);
  };

  // Mở form chỉnh sửa hoạt động có sẵn
  const handleOpenEditActivity = (act: Activity) => {
    setEditingActivityId(act.id);
    setActTitle(act.title);
    setActTimeStart(act.timeStart);
    setActTimeEnd(act.timeEnd);
    setActLocation(act.location);
    setActCoordinates(act.coordinates);
    setActType(act.type || 'sightseeing');
    setActCost(act.cost || '');
    setActDetails(act.details || '');
    setActFormError(null);
    setIsActivityFormOpen(true);
  };

  // Lưu hoạt động (thêm mới hoặc cập nhật)
  const handleSaveActivity = (e: React.FormEvent) => {
    e.preventDefault();
    setActFormError(null);

    const cleanTitle = actTitle.trim();
    if (!cleanTitle) {
      setActFormError('Vui lòng nhập tên hoạt động / địa điểm.');
      return;
    }

    const startMins = parseClock(actTimeStart);
    const endMins = parseClock(actTimeEnd);

    if (startMins === null || endMins === null) {
      setActFormError('Vui lòng nhập giờ hợp lệ theo định dạng HH:mm (00:00–23:59).');
      return;
    }

    if (endMins <= startMins) {
      setActFormError('Giờ kết thúc phải muộn hơn giờ bắt đầu.');
      return;
    }

    const normalizedStart = formatClock(startMins);
    const normalizedEnd = formatClock(endMins);
    const rawCost = typeof actCost === 'number' ? actCost : Number(actCost);
    const costNum = Number.isFinite(rawCost) && rawCost >= 0 ? Math.round(rawCost) : 0;
    const cleanActLocation = actLocation.trim() || destination || 'Điểm tham quan';
    const resolvedCoords = resolveActivityCoordinatesWithFallback(cleanActLocation, cleanTitle, actCoordinates);

    setManualDays((prevDays) =>
      prevDays.map((day) => {
        if (day.dayIndex !== activeDayIndex) return day;

        let updatedActivities: Activity[];
        if (editingActivityId) {
          // Cập nhật
          updatedActivities = day.activities.map((a) => {
            if (a.id !== editingActivityId) return a;
            const { coordinates: _oldCoords, ...restAct } = a;
            return {
              ...restAct,
              title: cleanTitle,
              timeStart: normalizedStart,
              timeEnd: normalizedEnd,
              location: cleanActLocation,
              type: actType,
              cost: costNum,
              details: actDetails.trim(),
              ...(resolvedCoords ? { coordinates: resolvedCoords } : {}),
            };
          });
        } else {
          // Thêm mới
          const newAct: Activity = {
            id: `act-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            title: cleanTitle,
            timeStart: normalizedStart,
            timeEnd: normalizedEnd,
            location: cleanActLocation,
            status: 'Đã xác nhận',
            type: actType,
            cost: costNum,
            details: actDetails.trim(),
            ...(resolvedCoords ? { coordinates: resolvedCoords } : {}),
          };
          updatedActivities = [...day.activities, newAct];
        }

        // Sắp xếp lại theo giờ bắt đầu
        updatedActivities.sort((a, b) => a.timeStart.localeCompare(b.timeStart));

        return {
          ...day,
          activities: updatedActivities,
          ...countDayActivities(updatedActivities),
        };
      })
    );

    setIsActivityFormOpen(false);
  };

  // Xóa hoạt động khỏi ngày hiện tại
  const handleDeleteActivity = (actId: string) => {
    setManualDays((prevDays) =>
      prevDays.map((day) => {
        if (day.dayIndex !== activeDayIndex) return day;
        const filtered = day.activities.filter((a) => a.id !== actId);
        return {
          ...day,
          activities: filtered,
          ...countDayActivities(filtered),
        };
      })
    );
  };

  // Tự động xếp lịch nhanh cho ngày hiện tại (Auto-Arrange Day) theo cùng validator & ma trận di chuyển thống nhất
  const handleAutoArrangeCurrentDay = () => {
    if (!currentDay.activities || currentDay.activities.length < 2) {
      setSuccessMsg('Ngày này chưa có đủ 2 hoạt động để cần xếp lại.');
      setTimeout(() => setSuccessMsg(null), 3000);
      return;
    }

    const dayWaypoints = buildAIPlanWaypoints(
      origin.trim() || 'Điểm khởi hành',
      destination.trim() || 'Điểm đến',
      currentDay.activities,
      {
        origin: originCoordinates ?? null,
        destination: destinationCoordinates ?? null,
      },
    );
    const rules = parseRules(null);
    const arrangeRes = autoArrangeDayActivities(currentDay.activities, {
      defaultBufferMinutes: 20,
      waypoints: dayWaypoints,
      rules,
    });

    setManualDays((prevDays) =>
      prevDays.map((day) => {
        if (day.dayIndex !== activeDayIndex) return day;
        return {
          ...day,
          activities: arrangeRes.reorderedActivities,
          hasWarning: !arrangeRes.validation.valid,
          ...countDayActivities(arrangeRes.reorderedActivities),
        };
      }),
    );

    if (arrangeRes.validation.errorCount > 0) {
      const firstErr = arrangeRes.validation.errors[0]?.message || 'Vui lòng kiểm tra lại giờ đóng cửa/kết thúc ngày.';
      setSuccessMsg(
        arrangeRes.adjustments.length > 0
          ? `Đã điều chỉnh ${arrangeRes.adjustments.length} mốc giờ, còn ${arrangeRes.validation.errorCount} lưu ý: ${firstErr}`
          : `Phát hiện ${arrangeRes.validation.errorCount} vi phạm ràng buộc: ${firstErr}`,
      );
    } else {
      setSuccessMsg(
        arrangeRes.adjustments.length > 0
          ? `Đã tự động điều chỉnh ${arrangeRes.adjustments.length} mốc giờ hợp lệ (0 vi phạm giờ mở cửa & di chuyển)!`
          : 'Lịch trình ngày này đã hoàn toàn hợp lý, không có xung đột thời gian.',
      );
    }
    setTimeout(() => setSuccessMsg(null), 4500);
  };

  // Thêm ngày mới
  const handleAddNewDay = () => {
    if (manualDays.length >= 30) {
      setErrorMsg('Hành trình thủ công hỗ trợ tối đa 30 ngày.');
      return;
    }
    const nextIdx = manualDays.length + 1;
    setManualDays((prev) => [
      ...prev,
      {
        dayIndex: nextIdx,
        ...buildDayCalendarMetadata(startDate, nextIdx, 'Lịch trình bổ sung'),
        confirmedCount: 0,
        pendingCount: 0,
        dispatcherNote: '',
        activities: [],
      },
    ]);
    setTotalDays(nextIdx);
    setActiveDayIndex(nextIdx);
  };

  // Xóa ngày đang chọn
  const handleDeleteActiveDay = (idxToDelete: number) => {
    if (manualDays.length <= 1) {
      setErrorMsg('Hành trình phải có ít nhất 1 ngày.');
      return;
    }
    const filtered = manualDays.filter((d) => d.dayIndex !== idxToDelete);
    const reindexed = filtered.map((d, i) => {
      const nextIdx = i + 1;
      return {
        ...d,
        dayIndex: nextIdx,
        ...buildDayCalendarMetadata(startDate, nextIdx, d.fullDate),
      };
    });
    setManualDays(reindexed);
    setTotalDays(reindexed.length);
    setActiveDayIndex((prev) => (prev > reindexed.length ? reindexed.length : prev));
  };

  // Tính tổng chi phí các hoạt động
  const totalCalculatedCost = manualDays
    .flatMap((d) => d.activities)
    .reduce((sum, a) => sum + (a.cost || 0), 0);

  const totalActivitiesCount = manualDays.reduce((sum, d) => sum + d.activities.length, 0);

  const resetManualForm = () => {
    const freshToday = getTodayISODate();
    setTripTitle('');
    setTripCode(generateRandomTripCode());
    setOrigin('');
    setOriginCoordinates(undefined);
    setDestination('');
    setDestinationCoordinates(undefined);
    setStartDateState(freshToday);
    setTotalDays(3);
    setVehicle('Xe 29 chỗ tiêu chuẩn');
    setMembersCount(15);
    setBudgetEstimated('');
    setManualDays(createInitialManualDays(freshToday));
    setActiveDayIndex(1);
    setIsActivityFormOpen(false);
    setEditingActivityId(null);
    setActLocation('');
    setActCoordinates(undefined);
    setActFormError(null);
  };

  // Xử lý nạp lịch trình truyền thống vào hệ thống
  const handleApplyTraditionalSchedule = async () => {
    if (isSubmittingRef.current) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!tripTitle.trim()) {
      setErrorMsg('Vui lòng nhập Tên hành trình chuyến đi.');
      return;
    }

    isSubmittingRef.current = true;
    setIsSaving(true);
    try {
      const newTrip = buildManualTrip({
        tripTitle,
        tripCode,
        origin,
        originCoordinates,
        destination,
        destinationCoordinates,
        startDate,
        totalDays,
        vehicle,
        membersCount,
        budgetEstimated,
        totalCalculatedCost,
        totalActivitiesCount,
        manualDays,
        owner,
      });
      await onApplyPlan(newTrip);
      resetManualForm();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu chuyến đi truyền thống.');
    } finally {
      isSubmittingRef.current = false;
      setIsSaving(false);
    }
  };

  return {
    tripTitle, setTripTitle, tripCode, setTripCode,
    origin, setOrigin, originCoordinates, setOriginCoordinates,
    destination, setDestination, destinationCoordinates, setDestinationCoordinates,
    startDate, setStartDate, totalDays, onUpdateTotalDays: handleUpdateTotalDays, vehicle, setVehicle,
    membersCount, setMembersCount, budgetEstimated, setBudgetEstimated, manualDays, activeDayIndex,
    setActiveDayIndex, currentDay, onAddNewDay: handleAddNewDay, onDeleteActiveDay: handleDeleteActiveDay,
    onAutoArrangeCurrentDay: handleAutoArrangeCurrentDay, onOpenAddActivity: handleOpenAddActivity,
    isActivityFormOpen, setIsActivityFormOpen, onSaveActivity: handleSaveActivity, actFormError,
    editingActivityId, actTitle, setActTitle, actType, setActType, actTimeStart, setActTimeStart,
    actTimeEnd, setActTimeEnd, actLocation, setActLocation, actCoordinates, setActCoordinates,
    actCost, setActCost, actDetails, setActDetails,
    setManualDays, onEditActivity: handleOpenEditActivity, onDeleteActivity: handleDeleteActivity,
    totalActivitiesCount, totalCalculatedCost, onApplyTraditionalSchedule: handleApplyTraditionalSchedule,
  };
}
