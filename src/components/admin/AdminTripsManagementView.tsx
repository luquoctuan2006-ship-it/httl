import React, { useState } from 'react';
import type { TripData } from '../../types/travel';
import { AdminPlanningDataView } from './AdminPlanningDataView';
import { AdminScheduleMonitoringView } from './AdminScheduleMonitoringView';
import { TripsListView } from '../trips/TripsListView';

type TripsSection = 'list' | 'monitoring' | 'planning';

interface AdminTripsManagementProps {
  trip: TripData | null;
  trips: TripData[];
  onSelectTrip: (trip: TripData) => void;
  onOpenCreateModal: () => void;
  onEditTrip?: (trip: TripData) => void;
  onDeleteTrip?: (tripId: string) => void;
  onCloneTrip?: (trip: TripData) => void;
  currentUserUid: string;
  searchQuery: string;
  onClearSearch: () => void;
  onUpdateTrip: (trip: TripData, message?: string) => Promise<void | boolean>;
  onEnsureFullTrip?: (tripId: string) => Promise<TripData | null>;
}

const sections: Array<{ id: TripsSection; label: string }> = [
  { id: 'list', label: 'Danh sách chuyến' },
  { id: 'monitoring', label: 'Giám sát lịch trình' },
  { id: 'planning', label: 'Dữ liệu hoạch định' },
];

export const AdminTripsManagementView: React.FC<AdminTripsManagementProps> = (props) => {
  const [activeSection, setActiveSection] = useState<TripsSection>('list');

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[#F7F6F3] p-0.5 border border-[#E6E4DF]">
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            onClick={() => setActiveSection(section.id)}
            className={`h-8 rounded-md px-3.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeSection === section.id
                ? 'bg-[#1F6E58] text-white'
                : 'text-zinc-600 hover:text-[#2F3437]'
            }`}
          >
            {section.label}
          </button>
        ))}
      </div>

      {activeSection === 'list' && (
        <TripsListView
          trips={props.trips}
          currentTrip={props.trip}
          onSelectTrip={props.onSelectTrip}
          onOpenCreateModal={props.onOpenCreateModal}
          onEditTrip={props.onEditTrip}
          onDeleteTrip={props.onDeleteTrip}
          onCloneTrip={props.onCloneTrip}
          isAdmin
          currentUserUid={props.currentUserUid}
          searchQuery={props.searchQuery}
          onClearSearch={props.onClearSearch}
        />
      )}

      {activeSection === 'monitoring' &&
        (props.trip ? (
          <AdminScheduleMonitoringView
            trip={props.trip}
            trips={props.trips}
            onUpdateTrip={props.onUpdateTrip}
            onEnsureFullTrip={props.onEnsureFullTrip}
          />
        ) : (
          <p className="rounded-xl border border-[#E6E4DF] bg-[#F7F6F3] p-6 text-sm text-zinc-600">
            Chọn một chuyến đi để xem giám sát lịch trình.
          </p>
        ))}

      {activeSection === 'planning' &&
        (props.trip ? (
          <AdminPlanningDataView trip={props.trip} onUpdateTrip={props.onUpdateTrip} />
        ) : (
          <p className="rounded-xl border border-[#E6E4DF] bg-[#F7F6F3] p-6 text-sm text-zinc-600">
            Chọn một chuyến đi để quản lý dữ liệu hoạch định.
          </p>
        ))}
    </div>
  );
};
