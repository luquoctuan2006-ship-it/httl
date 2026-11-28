import React, { useEffect, useState } from 'react';
import { Route, ShieldAlert, SlidersHorizontal, X } from 'lucide-react';
import type { DaySchedule, TripData } from '../../types/travel';
import { ArrangeSchedulePanel } from './schedule-optimize/ArrangeSchedulePanel';
import { AiOptimizePanel } from './schedule-optimize/AiOptimizePanel';

export type ScheduleOptimizeTab = 'arrange' | 'ai';

interface ScheduleOptimizeModalProps {
  isOpen: boolean;
  initialTab?: ScheduleOptimizeTab;
  onClose: () => void;
  currentDay: DaySchedule;
  trip: TripData;
  onApplyDay: (updatedDay: DaySchedule, message: string) => Promise<void>;
  onApplyTrip: (updatedTrip: TripData, message: string) => Promise<void>;
  onApplyChanges: (actionTitle?: string, actionReason?: string, costSaved?: string, recommendationData?: any) => void;
  isApplied: boolean;
  onUndo?: () => void;
  canUndo?: boolean;
}

export const ScheduleOptimizeModal: React.FC<ScheduleOptimizeModalProps> = ({
  isOpen,
  initialTab = 'arrange',
  onClose,
  currentDay,
  trip,
  onApplyDay,
  onApplyTrip,
  onApplyChanges,
  isApplied,
  onUndo,
  canUndo,
}) => {
  const [activeTab, setActiveTab] = useState<ScheduleOptimizeTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const alertsCount = trip.alerts?.length || 0;

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white text-zinc-900 rounded-2xl max-w-3xl w-full border border-zinc-200 shadow-2xl overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-white border-b border-zinc-200 text-zinc-950 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#142423] border border-[#26403E] flex items-center justify-center text-teal-300 shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight text-zinc-950">
                Tối ưu Lịch trình Chuyến đi
              </h3>
              <p className="text-xs text-zinc-500 font-medium">
                Gộp sắp xếp giờ/lộ trình TSPTW và đề xuất điều chỉnh theo cảnh báo AI tại một nơi
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white hover:bg-zinc-100 border border-zinc-200 text-zinc-500 hover:text-zinc-900 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 py-2.5 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center bg-zinc-200/70 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('arrange')}
              className={`h-8 flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                activeTab === 'arrange'
                  ? 'bg-[#142423] text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <Route className={`w-3.5 h-3.5 ${activeTab === 'arrange' ? 'text-teal-300' : 'text-teal-700'}`} />
              <span>Sắp xếp giờ &amp; Lộ trình (Thuật toán)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('ai')}
              className={`h-8 flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                activeTab === 'ai'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <ShieldAlert className={`w-3.5 h-3.5 ${activeTab === 'ai' ? 'text-white' : 'text-amber-600'}`} />
              <span>Đề xuất theo Cảnh báo (AI)</span>
              {alertsCount > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-bold tabular-nums ${
                    activeTab === 'ai' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {alertsCount}
                </span>
              )}
            </button>
          </div>

          <span className="text-[11px] text-zinc-500 font-medium hidden sm:inline">
            {activeTab === 'arrange'
              ? 'Chạy tức thì trên máy · Hết trùng giờ & rút ngắn km'
              : 'Phân tích thời tiết, rủi ro & chi phí phát sinh'}
          </span>
        </div>

        {/* Active Tab Body & Footer */}
        <ArrangeSchedulePanel
          isActive={isOpen && activeTab === 'arrange'}
          onClose={onClose}
          currentDay={currentDay}
          trip={trip}
          onApplyDay={onApplyDay}
          onApplyTrip={onApplyTrip}
          onUndo={onUndo}
          canUndo={canUndo}
        />

        <AiOptimizePanel
          isActive={isOpen && activeTab === 'ai'}
          onClose={onClose}
          trip={trip}
          onApplyChanges={onApplyChanges}
          isApplied={isApplied}
          onUndo={onUndo}
          canUndo={canUndo}
        />
      </div>
    </div>
  );
};
