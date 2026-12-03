import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  ChevronUp,
  Compass,
  Maximize2,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import {
  fetchDestinationCoverPhoto,
  getDestinationCoverImageSrc,
} from '../../services/destinationPhotoClient';
import type { DaySchedule } from '../../types/travel';
import coastalRouteImg from '../../assets/images/voyager_coastal_route_1795948113235.jpg';

export interface CoverShowcaseTripInfo {
  id: string;
  code: string;
  title: string;
  status: string;
  dates: string;
  origin: string;
  originFull: string;
  destination: string;
  destinationFull: string;
  coverImageUrl?: string;
  totalKm: number;
  vehicle: string;
  totalDays: number;
  totalActivities: number;
  membersTotal: number;
  days: DaySchedule[];
}

interface CoverShowcaseBannerProps {
  trip: CoverShowcaseTripInfo | null;
  isTripContextTab?: boolean;
  onRefreshCoverPhoto?: () => Promise<void>;
  onSelectDay?: (dayIndex: number) => void;
  variantLabel?: string;
}

export const CoverShowcaseBanner: React.FC<CoverShowcaseBannerProps> = ({
  trip,
  isTripContextTab = true,
  onRefreshCoverPhoto,
  onSelectDay,
  variantLabel = 'VOYAGER WORKSPACE',
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [coverLoadError, setCoverLoadError] = useState(false);
  const [isRefreshingCover, setIsRefreshingCover] = useState(false);
  const [resolvedCoverImageUrl, setResolvedCoverImageUrl] = useState<string | null>(trip?.coverImageUrl || null);

  const bannerRef = useRef<HTMLDivElement>(null);
  const lastToggleAtRef = useRef(0);
  const dragStateRef = useRef<{ active: boolean; button: number; startY: number } | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const coverRetryRef = useRef(false);

  const canExpand = Boolean(isTripContextTab && trip);

  useEffect(() => {
    setCoverLoadError(false);
    setResolvedCoverImageUrl(trip?.coverImageUrl || null);
    coverRetryRef.current = false;
  }, [trip?.id, trip?.coverImageUrl]);

  useEffect(() => {
    if (!isTripContextTab || !trip || trip.coverImageUrl) return;

    let cancelled = false;
    void fetchDestinationCoverPhoto({
      destination: trip.destinationFull,
      origin: trip.originFull,
      title: trip.title,
    }).then((photo) => {
      if (!cancelled && photo?.url) setResolvedCoverImageUrl(photo.url);
    });

    return () => {
      cancelled = true;
    };
  }, [isTripContextTab, trip?.id, trip?.coverImageUrl, trip?.destinationFull, trip?.originFull, trip?.title]);

  useEffect(() => {
    setIsExpanded(false);
  }, [trip?.id, isTripContextTab]);

  const setExpandedSafe = (next: boolean) => {
    lastToggleAtRef.current = Date.now();
    setIsExpanded(next);
    if (next && typeof window !== 'undefined' && window.scrollY > 12) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (!canExpand) return;

    const handleWheel = (e: WheelEvent) => {
      const now = Date.now();
      const target = e.target as HTMLElement | null;

      // Không can thiệp khi người dùng đang cuộn trong modal hoặc vùng danh sách cuộn riêng
      if (target?.closest('[role="dialog"]')) return;

      if (!isExpanded) {
        if (window.scrollY <= 16 && e.deltaY < -6 && now - lastToggleAtRef.current > 240) {
          setExpandedSafe(true);
        }
        return;
      }

      if (now - lastToggleAtRef.current < 260) return;

      // Nếu đang cuộn bên trong thẻ ngày có thanh cuộn dọc riêng thì ưu tiên cuộn nội dung thẻ trước
      const scrollableDayList = target?.closest('[data-hero-day-scroll="true"]') as HTMLElement | null;
      if (scrollableDayList && scrollableDayList.scrollHeight > scrollableDayList.clientHeight) {
        const atBottom =
          scrollableDayList.scrollTop + scrollableDayList.clientHeight >= scrollableDayList.scrollHeight - 2;
        if (e.deltaY > 0 && !atBottom) return;
        if (e.deltaY < 0 && scrollableDayList.scrollTop > 2) return;
      }

      if (e.deltaY > 14 && window.scrollY <= 36) {
        e.preventDefault();
        setExpandedSafe(false);
      }
    };

    const handleScroll = () => {
      if (isExpanded && window.scrollY > 140 && Date.now() - lastToggleAtRef.current > 320) {
        setIsExpanded(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isExpanded) {
        setExpandedSafe(false);
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        touchStartYRef.current = e.touches[0].clientY;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (touchStartYRef.current === null || e.touches.length !== 1) return;
      const deltaY = e.touches[0].clientY - touchStartYRef.current;
      if (!isExpanded && window.scrollY <= 8 && deltaY > 38) {
        touchStartYRef.current = null;
        setExpandedSafe(true);
      } else if (isExpanded && deltaY < -38) {
        touchStartYRef.current = null;
        setExpandedSafe(false);
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });

    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
    };
  }, [canExpand, isExpanded]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canExpand) return;
    if ((e.target as HTMLElement).closest('button, a')) return;
    // Hỗ trợ giữ/kéo chuột giữa (button === 1) hoặc kéo dọc trên banner
    if (e.button === 1) {
      e.preventDefault();
    }
    if (e.button === 1 || e.button === 0) {
      dragStateRef.current = { active: true, button: e.button, startY: e.clientY };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !drag.active) return;
    const moveUpDistance = drag.startY - e.clientY;
    const moveDownDistance = e.clientY - drag.startY;
    if (!isExpanded && (moveUpDistance > 18 || moveDownDistance > 26)) {
      dragStateRef.current = null;
      setExpandedSafe(true);
    } else if (isExpanded && moveDownDistance > 22) {
      dragStateRef.current = null;
      setExpandedSafe(false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    if (!drag || !canExpand) return;
    if (drag.button === 1 && Math.abs(e.clientY - drag.startY) <= 8) {
      setExpandedSafe(!isExpanded);
    }
  };

  const imageSrc = isTripContextTab && trip
    ? (coverLoadError ? null : resolvedCoverImageUrl || trip.coverImageUrl)
    : coastalRouteImg;

  return (
    <div
      ref={bannerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragStateRef.current = null;
      }}
      onAuxClick={(e) => {
        if (e.button === 1 && canExpand) {
          e.preventDefault();
        }
      }}
      className={`relative w-full overflow-hidden border-b border-[#E4E2DC] bg-[#ECEAE3] transition-[height,min-height] duration-300 ease-out ${
        isExpanded && canExpand
          ? 'min-h-[430px] sm:min-h-[490px] max-h-[82vh]'
          : 'h-24 sm:h-32'
      }`}
    >
      {imageSrc ? (
        <img
          src={getDestinationCoverImageSrc(imageSrc) || undefined}
          alt={
            isTripContextTab && trip?.destinationFull
              ? `Cảnh quan ${trip.destinationFull}`
              : 'Cảnh quan hành trình Voyager'
          }
          referrerPolicy="strict-origin-when-cross-origin"
          onError={() => {
            setCoverLoadError(true);
            if (!trip || coverRetryRef.current) return;
            coverRetryRef.current = true;
            void fetchDestinationCoverPhoto({
              destination: trip.destinationFull,
              origin: trip.originFull,
              title: trip.title,
              variant: 1,
            }).then((photo) => {
              if (photo?.url && photo.url !== imageSrc) {
                setResolvedCoverImageUrl(photo.url);
                setCoverLoadError(false);
              }
            });
          }}
          className={`absolute inset-0 w-full h-full object-cover object-center transition-all duration-500 ${
            isExpanded && canExpand ? 'scale-[1.01] opacity-100' : 'opacity-90'
          }`}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#DCEBE5] via-[#ECEAE3] to-[#D5E3DE]" />
      )}

      {/* Scrim overlay: dịu xuống nền ấm khi thu gọn, tối sâu có kiểm soát khi mở full ảnh + lịch trình */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 transition-opacity duration-300 ${
          isExpanded && canExpand
            ? 'bg-gradient-to-t from-[#0D1D1C]/92 via-[#0D1D1C]/58 to-[#0D1D1C]/25'
            : 'bg-gradient-to-b from-transparent via-[#F5F4EF]/15 to-[#F5F4EF]/80'
        }`}
      />

      {/* Nội dung Compact Banner */}
      {(!isExpanded || !canExpand) && (
        <div className="absolute inset-0 max-w-[1360px] mx-auto px-4 sm:px-8 py-2.5 flex items-start justify-between pointer-events-none">
          <div className="flex items-center gap-2">
            {isTripContextTab && trip && onRefreshCoverPhoto && (
              <button
                type="button"
                disabled={isRefreshingCover}
                onClick={async () => {
                  if (isRefreshingCover) return;
                  setIsRefreshingCover(true);
                  try {
                    await onRefreshCoverPhoto();
                  } finally {
                    setIsRefreshingCover(false);
                  }
                }}
                title="Tìm ảnh bìa mới theo nơi đến qua Pixabay"
                className="pointer-events-auto h-7 px-2.5 rounded-md bg-white/90 hover:bg-white text-[#2F3437] border border-[#E6E4DF] shadow-2xs text-[11px] font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 text-[#1F6E58] ${isRefreshingCover ? 'animate-spin' : ''}`} />
                <span>{isRefreshingCover ? 'Đang tìm ảnh...' : 'Đổi ảnh bìa'}</span>
              </button>
            )}

            {canExpand && (
              <button
                type="button"
                onClick={() => setExpandedSafe(true)}
                title="Lăn chuột lên hoặc bấm để xem toàn ảnh và tóm tắt lịch trình"
                className="pointer-events-auto h-7 px-2.5 rounded-md bg-white/80 hover:bg-white text-[#2F3437] border border-[#E6E4DF] shadow-2xs text-[11px] font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <Maximize2 className="w-3 h-3 text-[#1F6E58]" />
                <span className="hidden sm:inline">Xem full ảnh &amp; lịch</span>
                <span className="sm:hidden">Mở rộng</span>
              </button>
            )}
          </div>

          <div className="text-right hidden sm:block self-end">
            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold tracking-[0.14em] uppercase bg-[#1F6E58] text-white shadow-2xs">
              {variantLabel}
            </span>
            <div className="text-xs font-bold tracking-wider uppercase text-[#2F3437] mt-1 drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]">
              {trip ? `${trip.origin} — ${trip.destination}` : 'TRAVEL PLANNER OS'}
            </div>
          </div>
        </div>
      )}

      {/* Nội dung Full Ảnh + Full Lịch Trình khi mở rộng */}
      {isExpanded && canExpand && trip && (
        <div className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-8 py-4 sm:py-6 min-h-[430px] sm:min-h-[490px] flex flex-col justify-between gap-5 animate-fade-in">
          {/* Top action strip */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {onRefreshCoverPhoto && (
                <button
                  type="button"
                  disabled={isRefreshingCover}
                  onClick={async () => {
                    if (isRefreshingCover) return;
                    setIsRefreshingCover(true);
                    try {
                      await onRefreshCoverPhoto();
                    } finally {
                      setIsRefreshingCover(false);
                    }
                  }}
                  title="Tìm ảnh bìa mới theo nơi đến qua Pixabay"
                  className="h-8 px-3 rounded-md bg-white/15 hover:bg-white/25 backdrop-blur-md text-white border border-white/25 text-xs font-medium inline-flex items-center gap-1.5 transition disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingCover ? 'animate-spin' : ''}`} />
                  <span>{isRefreshingCover ? 'Đang tìm ảnh...' : 'Đổi ảnh bìa'}</span>
                </button>
              )}
              <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-white/75 px-2">
                <Compass className="w-3.5 h-3.5 text-[#7DE2C4]" />
                Cuộn xuống để quay lại bảng làm việc
              </span>
            </div>

            <button
              type="button"
              onClick={() => setExpandedSafe(false)}
              className="h-8 px-3 rounded-md bg-white/15 hover:bg-white/25 backdrop-blur-md text-white border border-white/25 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <ChevronUp className="w-4 h-4" />
              <span>Thu gọn</span>
            </button>
          </div>

          {/* Bottom Showcase: Trip Identity + Full Day-by-Day Schedule Strip */}
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#A6F0D8] tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    {trip.originFull} → {trip.destinationFull}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-white/90">{trip.code}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-white/90">{trip.status}</span>
                </div>

                <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
                  {trip.title}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-white/85 tabular-nums shrink-0">
                {trip.dates && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#7DE2C4]" />
                    {trip.dates}
                  </span>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  {trip.totalDays} ngày · {trip.totalActivities} hoạt động
                </span>
                {trip.totalKm > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>~{trip.totalKm} km</span>
                  </>
                )}
                {trip.vehicle && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{trip.vehicle}</span>
                  </>
                )}
                {trip.membersTotal > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{trip.membersTotal} thành viên</span>
                  </>
                )}
              </div>
            </div>

            {/* Full Day-by-Day Itinerary Cards */}
            {trip.days.length > 0 && (
              <div className="flex gap-3 overflow-x-auto pb-1">
                {trip.days.map((day) => {
                  const acts = day.activities || [];
                  return (
                    <div
                      key={day.dayIndex}
                      onClick={() => {
                        onSelectDay?.(day.dayIndex);
                        setExpandedSafe(false);
                      }}
                      className="w-[240px] sm:w-[265px] shrink-0 rounded-xl bg-white/12 hover:bg-white/18 backdrop-blur-md border border-white/20 hover:border-white/40 p-3 text-white transition cursor-pointer flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/15">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#9AE6CE] truncate">
                            Ngày {day.dayIndex}
                            {day.dayName ? ` · ${day.dayName}` : ''}
                            {day.dateNum ? ` ${day.dateNum}` : ''}
                          </div>
                          {day.fullDate && (
                            <div className="text-[11px] text-white/70 truncate mt-0.5">
                              {day.fullDate}
                            </div>
                          )}
                        </div>
                        <span className="text-[11px] font-mono text-white/80 tabular-nums shrink-0">
                          {acts.length} mục
                        </span>
                      </div>

                      {acts.length === 0 ? (
                        <div className="text-[11px] text-white/60 py-2">
                          Chưa có hoạt động
                        </div>
                      ) : (
                        <ul
                          data-hero-day-scroll="true"
                          className="space-y-1.5 max-h-[150px] overflow-y-auto pr-1"
                        >
                          {acts.map((act) => (
                            <li
                              key={act.id}
                              className="flex items-start gap-2 text-[11px] leading-snug"
                            >
                              <span className="font-mono text-[#9AE6CE] shrink-0 tabular-nums">
                                {act.timeStart}
                              </span>
                              <span className="text-white/95 line-clamp-1 flex-1" title={act.title}>
                                {act.title}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
