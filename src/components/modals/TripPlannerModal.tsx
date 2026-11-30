/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { ManualPlannerTab } from './trip-planner/ManualPlannerTab';
import { AiPlannerTab } from './trip-planner/AiPlannerTab';
import { useManualTripPlanner } from './trip-planner/useManualTripPlanner';
import { useAiTripPlanner } from './trip-planner/useAiTripPlanner';
import {
  X,
  Route,
  Calendar,
  Compass,
  Check,
  AlertCircle,
} from 'lucide-react';
import type { TripData } from '../../types/travel';

interface TripPlannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyPlan: (newTrip: TripData) => Promise<void>;
  initialTab?: 'traditional' | 'ai';
  owner?: { uid?: string; name?: string };
}

export const TripPlannerModal: React.FC<TripPlannerModalProps> = ({
  isOpen,
  onClose,
  onApplyPlan,
  initialTab = 'traditional',
  owner,
}) => {
  // Tab chính: 'traditional' (Lập lịch truyền thống / thủ công) | 'ai' (Lập lịch tự động bằng AI)
  const [activeTab, setActiveTab] = useState<'traditional' | 'ai'>(initialTab);

  // Trạng thái chung
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const manualPlanner = useManualTripPlanner({ owner, onApplyPlan, onClose, setErrorMsg, setSuccessMsg, setIsSaving });
  const aiPlanner = useAiTripPlanner({ owner, isOpen, initialTab, onApplyPlan, onClose, setErrorMsg, setSuccessMsg, setIsSaving });

  useEffect(() => {
    setActiveTab(initialTab);
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [initialTab, isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/45 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div
        className={`bg-white text-zinc-900 rounded-2xl w-full border border-zinc-200 shadow-2xl overflow-hidden my-2 sm:my-4 animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[94vh] transition-[max-width] duration-200 ${
          activeTab === 'ai' ? 'max-w-[1380px]' : 'max-w-5xl'
        }`}
      >
        {/* Top Header */}
        <div className="px-5 py-3.5 bg-white text-zinc-950 border-b border-zinc-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#142423] border border-[#26403E] flex items-center justify-center text-white shrink-0">
              <Compass className="w-4 h-4 text-teal-300" strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight text-zinc-950">Hoạch định Lịch trình Chuyến đi</h3>
              <p className="text-xs text-zinc-500 font-medium">
                Tạo chuyến đi thủ công hoặc lập kế hoạch tự động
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

        {/* Tab Switcher */}
        <div className="px-5 sm:px-6 py-2.5 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center bg-zinc-200/70 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('traditional');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`h-8 flex items-center gap-2 px-3.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'traditional'
                  ? 'bg-[#142423] text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <Calendar className={`w-3.5 h-3.5 ${activeTab === 'traditional' ? 'text-teal-300' : 'text-zinc-500'}`} />
              <span>Lập lịch truyền thống (Thủ công)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('ai');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`h-8 flex items-center gap-2 px-3.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'ai'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <Route className={`w-3.5 h-3.5 ${activeTab === 'ai' ? 'text-white' : 'text-teal-700'}`} />
              <span>Lập lịch tự động</span>
            </button>
          </div>

          <span className="text-[11px] text-zinc-500 font-medium hidden sm:inline">
            {activeTab === 'traditional'
              ? 'Tự thiết lập từng ngày · hoạt động'
              : 'Gợi ý địa điểm, kiểm tra ngân sách · bản đồ lộ trình'}
          </span>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* TAB 1: LẬP LỊCH TRUYỀN THỐNG */}
          <ManualPlannerTab {...manualPlanner} isActive={activeTab === 'traditional'} isSaving={isSaving} />

          {/* TAB 2: LẬP LỊCH TỰ ĐỘNG */}
          <AiPlannerTab {...aiPlanner} isActive={activeTab === 'ai'} isSaving={isSaving} />
        </div>
      </div>
    </div>
  );
};
