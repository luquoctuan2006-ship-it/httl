import React from 'react';
import type { TripData } from '../../../types/travel';
import type { MapColorMode } from './mapHelpers';

interface LiveMapHeaderProps {
  trip: TripData;
  dayFilter: number | 'all';
  setDayFilter: React.Dispatch<React.SetStateAction<number | 'all'>>;
  colorMode: MapColorMode;
  setColorMode: React.Dispatch<React.SetStateAction<MapColorMode>>;
}

export const LiveMapHeader: React.FC<LiveMapHeaderProps> = (props) => {
  const {
    trip,
    dayFilter,
    setDayFilter,
    colorMode,
    setColorMode,
  } = props;

  return (
    <div className="px-4 py-2 sm:px-5 border-b border-[#E6E4DF] bg-white z-10">
      {/* Day Filter & Color Mode Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {trip.days && trip.days.length > 0 ? (
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setDayFilter('all')}
              className={`h-7 px-2.5 rounded-md text-xs font-semibold transition shrink-0 cursor-pointer whitespace-nowrap ${
                dayFilter === 'all'
                  ? 'bg-[#1F6E58] text-white'
                  : 'bg-[#F7F6F3] text-zinc-600 hover:bg-[#EFECE6] hover:text-[#2F3437]'
              }`}
            >
              Toàn hành trình
            </button>
            {trip.days.map((day) => (
              <button
                key={day.dayIndex}
                type="button"
                onClick={() => setDayFilter(day.dayIndex)}
                className={`h-7 px-2.5 rounded-md text-xs font-semibold transition shrink-0 cursor-pointer whitespace-nowrap ${
                  dayFilter === day.dayIndex
                    ? 'bg-[#1F6E58] text-white'
                    : 'bg-[#F7F6F3] text-zinc-600 hover:bg-[#EFECE6] hover:text-[#2F3437]'
                }`}
              >
                Ngày {day.dayIndex}
              </button>
            ))}
          </div>
        ) : (
          <div />
        )}

        <div className="inline-flex items-center rounded-lg border border-[#E6E4DF] bg-[#F7F6F3] p-0.5 gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setColorMode('status')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
              colorMode === 'status'
                ? 'bg-white text-[#2F3437] shadow-2xs'
                : 'text-zinc-600 hover:text-[#2F3437]'
            }`}
          >
            Màu tiến độ
          </button>
          <button
            type="button"
            onClick={() => setColorMode('day_cluster')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
              colorMode === 'day_cluster'
                ? 'bg-[#1F6E58] text-white shadow-2xs'
                : 'text-zinc-600 hover:text-[#2F3437]'
            }`}
          >
            Màu theo ngày &amp; cụm
          </button>
        </div>
      </div>
    </div>
  );
};
