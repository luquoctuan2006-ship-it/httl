export interface Activity {
  id: string;
  timeStart: string;
  timeEnd: string;
  title: string;
  location: string;
  status: 'Hoàn tất' | 'Đang diễn ra' | 'Cần xử lý' | 'Đã xác nhận' | 'Chờ duyệt';
  previousStatus?: 'Đã xác nhận' | 'Cần xử lý' | 'Chờ duyệt';
  type: 'transport' | 'meal' | 'sightseeing' | 'hotel' | 'checkin' | 'briefing';
  details: string;
  cost?: number;
  highlight?: boolean;
  notes?: string;
  coordinates?: { lat: number; lng: number };
}

export interface DaySchedule {
  dayIndex: number;
  dateLabel: string; // e.g. "T4 14"
  dayName: string; // e.g. "T4"
  dateNum: number; // e.g. 14
  fullDate: string; // e.g. "Thứ Tư, 14 tháng 10"
  hasWarning?: boolean;
  activities: Activity[];
  dispatcherNote?: string;
  confirmedCount: number;
  pendingCount: number;
}

export interface Waypoint {
  id: string;
  code: string;
  name: string;
  status: 'completed' | 'current' | 'pending';
  lat: number;
  lng: number;
  xPercent: number; // For responsive SVG placement
  yPercent: number;
  arrivalTime?: string;
  departureTime?: string;
  category?: 'nature' | 'food' | 'entertainment' | 'culture' | 'stay' | string;
  categoryLabel?: string;
  openHours?: string;
  ticketPrice?: string;
  description?: string;
  isHidden?: boolean;
  isCustom?: boolean;
}

export interface OperationalAlert {
  id: string;
  title: string;
  timeAgo: string;
  description: string;
  severity: 'warning' | 'error' | 'info';
  category: 'weather' | 'schedule' | 'traffic' | 'hotel' | 'budget';
}

export interface AISuggestion {
  id: string;
  title: string;
  badge: string;
  badgeColor?: string;
  description: string;
  timeSaved?: string;
  costSaved?: string;
  confidence?: string;
  applied?: boolean;
}

export interface ExpenseInvoice {
  id: string;
  title: string;
  category: 'transport' | 'hotel' | 'meal' | 'sightseeing' | 'contingency';
  amount: number;
  date: string;
  linkedActivityId?: string;
  paidByMemberId?: string;
  splitBetweenMemberIds?: string[];
  vendor?: string;
  invoiceNumber?: string;
  dayIndex?: number;
  note?: string;
  receiptId?: string;
  receiptImage?: string;
  updatedAt?: string;
}

export interface TripMember {
  id: string;
  name: string;
  avatar: string;
  role: 'Trưởng đoàn' | 'Hướng dẫn viên' | 'Tài xế' | 'Khách du lịch' | 'Khách VIP' | string;
  phone: string;
  status: 'online' | 'busy' | 'offline';
  attendanceStatus?: 'Chưa điểm danh' | 'Có mặt' | 'Vắng mặt';
  specialPreference?: string;
  uid?: string;
  memberType?: 'manual' | 'account' | 'guest';
  invitedByUid?: string;
  invitedByName?: string;
}

export interface RouteStopWeather {
  stopId: string;
  stopName: string;
  lat: number;
  lng: number;
  temp: number;
  description: string;
  rainProb: string;
  rainProbTime: string;
  humidity?: number;
  windSpeed?: string;
  weatherCode?: number;
}

export interface TripData {
  id: string;
  ownerId?: string; // uid của người tạo chuyến (do server gán, client không được đổi)
  joinCode?: string; // Mã mời tham gia chuyến đi (chủ chuyến quản lý)
  joinCodeEnabled?: boolean; // Cho phép dùng mã để tham gia hay tạm khóa
  joinCodeExpiresAt?: string | null; // Thời điểm hết hạn mã mời (ISO timestamp, null = không giới hạn)
  participantUids?: string[]; // Danh sách uid tài khoản HK đã tham gia qua mã
  isSummary?: boolean; // true khi chỉ tải dữ liệu tóm tắt cho danh sách chuyến đi
  code: string; // "VN-1024"
  title: string; // "Khám phá miền Trung 7 ngày"
  status: 'Đang vận hành' | 'Chuẩn bị' | 'Hoàn thành';
  dates: string; // "12–18 THG 10, 2026"
  origin: string; // "ĐN"
  originFull: string; // "Đà Nẵng"
  destination: string; // "HUE"
  destinationFull: string; // "Huế"
  coverImageUrl?: string; // URL ảnh bìa nơi đến (Pixabay CDN)
  destinationsCount: number; // 5
  totalKm: number; // 428
  vehicle: string; // "Xe 29 chỗ"
  currentDay: number; // 3
  totalDays: number; // 7
  totalActivities: number; // 18
  confirmedActivities: number; // 16
  pendingActivities: number; // 2
  budgetTotal: number; // 48600000 (48.6 triệu)
  budgetUsed: number; // 18800000 (đã dùng 62%)
  budgetRemaining: number; // 29800000
  budgetUsedPercent: number; // 62
  membersOnline: number; // 8
  membersTotal: number; // 8
  membersStatus: string; // "Tất cả đã tập trung"
  members: TripMember[];
  weather: {
    temp: number;
    description: string;
    rainProb: string;
    rainProbTime: string;
    humidity?: number;
    windSpeed?: string;
    isLive?: boolean;
    lastFetched?: string;
    sharedAt?: string;
    sharedRouteSignature?: string;
    stopForecasts?: RouteStopWeather[];
  };
  telematics: {
    from: string; // "Sơn Trà"
    to: string; // "Bà Nà Hills"
    vehicleType: string; // "Xe 29 chỗ"
    vehicleId?: string;
    licensePlate?: string;
    driver: string; // "Trần Bình"
    driverPhone?: string; // "0905 123 456"
    driverMemberId?: string; // id thành viên (vai trò "Tài xế") đang phụ trách xe
    passengerCount: number; // 18
    currentLat?: number;
    currentLng?: number;
    gpsUpdatedAt?: string;
    gpsSource?: 'gps' | 'manual' | 'route';
    speedKmh?: number;
  };
  waypoints: Waypoint[];
  alerts: OperationalAlert[];
  aiSuggestions: AISuggestion[];
  aiSavingsEstimate: string; // "640.000đ"
  aiConfidence: string; // "94%"
  days: DaySchedule[];
  version?: number;
  invoices?: ExpenseInvoice[];
  customCategoryAllocations?: {
    transport?: number;
    hotel?: number;
    meal?: number;
    sightseeing?: number;
    contingency?: number;
  };
}

export interface GuestTripData {
  id: string;
  joinCode: string;
  joinCodeExpiresAt?: string | null;
  code: string;
  title: string;
  status: TripData['status'];
  dates: string;
  origin: string;
  originFull: string;
  destination: string;
  destinationFull: string;
  coverImageUrl?: string;
  destinationsCount: number;
  totalKm: number;
  vehicle: string;
  currentDay: number;
  totalDays: number;
  totalActivities: number;
  confirmedActivities: number;
  pendingActivities: number;
  membersTotal: number;
  membersStatus: string;
  members: Array<
    Pick<
      TripMember,
      'id' | 'name' | 'avatar' | 'role' | 'status' | 'attendanceStatus' | 'specialPreference' | 'memberType' | 'invitedByName' | 'phone'
    >
  >;
  weather: TripData['weather'];
  telematics: Pick<TripData['telematics'], 'from' | 'to' | 'vehicleType' | 'licensePlate' | 'driver' | 'driverPhone' | 'passengerCount'>;
  waypoints: Waypoint[];
  alerts: OperationalAlert[];
  days: DaySchedule[];
}