# Voyager — Bảng điều phối du lịch thông minh

Voyager là ứng dụng web hỗ trợ lập kế hoạch và điều phối chuyến du lịch. Người dùng có thể tạo chuyến thủ công hoặc bằng Gemini, sắp lịch, tối ưu tuyến đường, theo dõi bản đồ và thời tiết, đồng thời quản lý thành viên, hóa đơn và ngân sách.

Dữ liệu chính được đồng bộ bằng Firebase Authentication và Cloud Firestore. Ứng dụng lưu tạm dữ liệu để hành khách xem ngoại tuyến và hỗ trợ đồng bộ lại sau khi có kết nối.

## Chức năng chính

### Người dùng

- Tạo, sao chép, sửa, xóa và tham gia chuyến bằng mã mời.
- Lập lịch theo từng ngày, thêm hoặc sửa hoạt động và kiểm tra xung đột.
- Tạo lịch bằng Gemini hoặc nhập thủ công.
- Tự sắp xếp lịch, tối ưu đường đi và áp dụng kết quả vào chuyến.
- Xem bản đồ trực tiếp, trạng thái từng điểm dừng, tiến độ và dự báo thời tiết.
- Quản lý thành viên, điểm danh, mã mời, hành khách và quyền tham gia.
- Quản lý ngân sách, thu chi, hóa đơn, chứng từ và báo cáo chi phí.
- Lưu dữ liệu tạm khi ngoại tuyến và đồng bộ lại khi có mạng.

### Hành khách

- Mở lịch trình bằng mã chuyến khi không cần tài khoản.
- Xem lịch, bản đồ và thông tin chuyến trong giao diện chỉ xem.
- Tiếp tục xem dữ liệu đã lưu nếu phiên ngoại tuyến còn hợp lệ.

### Quản trị viên

- Quản lý tài khoản người dùng và cấp hoặc thu hồi quyền quản trị.
- Xem và quản lý toàn bộ chuyến đi trong hệ thống.
- Quản lý địa điểm, giờ mở cửa, chi phí tham khảo và đường đi tham khảo.
- Cấu hình mô hình AI, prompt, giới hạn token và quy tắc điều phối.
- Giám sát log, công việc Gemini, hàng đợi và hoạt động hệ thống.

## Công nghệ

- React 19, TypeScript, Vite 8 và Tailwind CSS 4.
- Express 4, tsx và Helmet.
- Firebase Authentication, Firebase Admin và Cloud Firestore.
- Leaflet, OpenStreetMap/CARTO và OSRM.
- Google Gen AI SDK cho Gemini.
- Open-Meteo cho dự báo thời tiết.
- Pixabay cho ảnh bìa nơi đến.
- Node.js test runner thông qua `tsx --test`.

## Yêu cầu

- Node.js 20 trở lên.
- npm.
- Firebase project đã bật Email/Password và tạo Cloud Firestore.
- Firebase service account nếu server cần truy cập dữ liệu bằng Firebase Admin.
- Gemini API key nếu sử dụng tính năng AI.
- Pixabay API key nếu muốn tìm ảnh bìa tự động.

## Cài đặt và chạy

1. Cài dependencies:

   ```sh
   npm install
   ```

2. Tạo file môi trường:

   ```powershell
   Copy-Item .env.example .env
   ```

   Trên macOS/Linux:

   ```sh
   cp .env.example .env
   ```

3. Cấu hình các biến trong `.env`:

   | Biến | Phạm vi | Mô tả |
   | --- | --- | --- |
   | `VITE_FIREBASE_API_KEY` | Trình duyệt | Firebase API key |
   | `VITE_FIREBASE_AUTH_DOMAIN` | Trình duyệt | Firebase Auth domain |
   | `VITE_FIREBASE_PROJECT_ID` | Trình duyệt | Firebase project ID |
   | `VITE_FIREBASE_APP_ID` | Trình duyệt | Firebase app ID |
   | `VITE_FIREBASE_DATABASE_ID` | Trình duyệt | Firestore database ID |
   | `VITE_CARTO_API_KEY` | Trình duyệt | API key tùy chọn cho tile CARTO |
   | `GEMINI_API_KEY` | Server | API key cho Gemini |
   | `GEMINI_MODEL` | Server | Mô hình AI mặc định trong danh sách cho phép |
   | `GEMINI_FALLBACK_MODEL` | Server | Mô hình dự phòng |
   | `GEMINI_CACHE_TTL_MS` | Server | Thời gian lưu cache Gemini, mặc định `300000` ms |
   | `GEMINI_TIMEOUT_MS` | Server | Timeout Gemini, tối thiểu `30000` ms |
   | `PIXABAY_API_KEY` | Server | API key tìm ảnh bìa |
   | `FIREBASE_SERVICE_ACCOUNT_PATH` | Server | Đường dẫn service account nếu không dùng vị trí mặc định |

   Nếu các biến Firebase phía client chưa được đặt, code đọc cấu hình trong `firebase-applet-config.json`. Không đặt Gemini, Firebase Admin hoặc Pixabay key vào biến bắt đầu bằng `VITE_*`. Không commit `.env`, service account và dữ liệu runtime trong `data/`.

4. Bật Email/Password trong Firebase Authentication và tạo Cloud Firestore.

5. Chạy môi trường phát triển:

   ```sh
   npm run dev
   ```

   Express và Vite middleware chạy cùng một server. Mặc định truy cập `http://localhost:3000`; có thể đổi bằng biến `PORT` hoặc tham số `--port`.

6. Build và chạy production:

   ```sh
   npm run build
   npm start
   ```

   `dist/` là đầu ra client và server phục vụ các file trong thư mục này.

## Cấp quyền và migration

Cấp quyền quản trị cho một Firebase UID:

```sh
npm run set:role -- <firebase-user-uid> admin
```

Thu hồi quyền quản trị:

```sh
npm run set:role -- <firebase-user-uid> user
```

Người dùng cần đăng nhập lại sau khi thay đổi role.

Xem trước migration chủ sở hữu của các chuyến cũ:

```sh
npm run migrate:owner -- <owner-uid> --dry-run
```

Chỉ bỏ `--dry-run` sau khi đã xác minh UID và sao lưu dữ liệu. Lệnh migration sẽ thay đổi Firestore.

## Cấu trúc dự án

```text
.
├── public/                         # Tài nguyên tĩnh
├── scripts/                        # Cấp role và migration chủ sở hữu
├── src/
│   ├── components/
│   │   ├── admin/                  # Quản trị người dùng, chuyến, AI và dữ liệu tham khảo
│   │   ├── auth/                   # Đăng nhập và đăng ký
│   │   ├── common/                 # Modal, field và autocomplete dùng chung
│   │   ├── dashboard/              # Dashboard, shell, lịch và bản đồ trực tiếp
│   │   ├── guest/                  # Giao diện hành khách
│   │   ├── modals/                 # Lịch trình, lập lịch AI và popup thao tác
│   │   └── trips/                  # Danh sách, thành viên và ngân sách
│   ├── hooks/                      # Auth, offline, realtime sync và cảnh báo
│   ├── server/
│   │   ├── errors/                 # Lỗi nghiệp vụ server
│   │   ├── middleware/             # Auth và rate limit
│   │   ├── routes/                 # API chuyến, guest, Gemini và quản trị
│   │   ├── services/               # Firebase, Gemini, trip store, log và config
│   │   └── types/                  # Kiểu dữ liệu server
│   ├── services/                   # Client service cho ảnh bìa và đồng bộ thành viên
│   ├── types/                      # Kiểu dữ liệu auth và chuyến đi
│   ├── utils/
│   │   ├── client/                 # Guest session, offline và parser Gemini
│   │   ├── route/                  # Tuyến, OSRM, tiến độ và thời tiết
│   │   ├── schedule/               # Sắp lịch, tối ưu, cảnh báo và validator
│   │   └── trip/                   # Chuẩn hóa, repository, thành viên và ngân sách
│   ├── App.tsx                     # Điều phối ứng dụng và các phiên
│   ├── api.ts                      # Wrapper gọi API
│   ├── firebase.ts                 # Khởi tạo Firebase client
│   └── main.tsx                    # Entry point React
├── tests/                          # Unit test và Firestore Emulator test
├── data/                           # Dữ liệu runtime cục bộ, không commit
├── secrets/                        # Service account cục bộ, không commit
├── server.ts                       # Express server, middleware và routes
├── firebase.json                   # Cấu hình Firebase Emulator
├── firestore.rules                 # Quy tắc truy cập Firestore
├── firebase-applet-config.json     # Cấu hình Firebase client mặc định
├── .env.example                    # Mẫu biến môi trường
├── package.json                    # Dependencies và scripts
├── vite.config.ts                  # Cấu hình Vite
└── README.md
```

## Các module quan trọng

- `src/components/dashboard/`: shell, lịch, danh sách chuyến và `LiveRouteMap`.
- `src/components/dashboard/live-route-map/`: canvas Leaflet, header, panel điểm dừng, routing và thời tiết.
- `src/components/modals/trip-planner/`: lập lịch thủ công, bản đồ tuyến ứng viên và luồng Gemini.
- `src/components/modals/schedule-optimize/`: tự sắp lịch và tối ưu bằng AI.
- `src/components/trips/budget/`: ngân sách, giao dịch, hóa đơn, chứng từ và báo cáo.
- `src/components/admin/`: dashboard quản trị, người dùng, chuyến, dữ liệu tham khảo và giám sát AI.
- `src/hooks/`: xác thực, offline, realtime member sync, trip persistence và cảnh báo.
- `src/server/routes/`: API theo miền chuyến, guest, Gemini, routing và quản trị.
- `src/utils/schedule/` và `src/utils/route/`: logic lịch trình, cảnh báo, OSRM và thời tiết.
- `src/utils/trip/`: chuẩn hóa, repository, đồng bộ, thành viên, mã tham gia và ngân sách.

## Scripts

| Lệnh | Mục đích |
| --- | --- |
| `npm run dev` | Chạy Express + Vite development |
| `npm run build` | Build client production |
| `npm start` | Chạy server production, phục vụ `dist/` |
| `npm run preview` | Xem trước build bằng Vite |
| `npm run lint` | Kiểm tra TypeScript bằng `tsc --noEmit` |
| `npm test` | Chạy unit test |
| `npm run test:emulator` | Chạy test Firestore Emulator |
| `npm run set:role -- <uid> <admin\|user>` | Cấp hoặc thu hồi role admin |
| `npm run migrate:owner -- <uid> --dry-run` | Kiểm tra migration chủ sở hữu |

Chạy test với Firestore Emulator:

```sh
firebase emulators:exec --project demo-httl-server-tests --only firestore "npm run test:emulator"
```

## Phân công nhiệm vụ

Bảng dưới là phân công theo module và test hiện có trong project. Tất cả đường dẫn bắt đầu từ thư mục gốc; thành viên phụ trách module chung cần phối hợp khi thay đổi.

| Thành viên | Phạm vi phụ trách | Mã nguồn chính | Test liên quan |
| --- | --- | --- | --- |
| **TV1 — Tín Phát** | Lập lịch thủ công hoặc bằng AI, chuyển đầu ra Gemini thành dữ liệu chuyến | `src/components/modals/TripPlannerModal.tsx`, `src/components/modals/trip-planner/`, `src/server/routes/gemini.ts`, `src/server/routes/geminiJobs.ts`, `src/utils/client/geminiJson.ts`, `src/utils/route/vietnamGeo.ts` | `tests/aiGeneratedTrip.test.ts`, `tests/tripCreationConnections.test.ts`, `tests/geminiJson.test.ts`, `tests/destinationPhoto.test.ts` |
| **TV2 — Phạm Huy** | Tự sắp lịch, tối ưu lịch trình, kiểm tra hợp lệ và áp dụng kết quả tối ưu | `src/components/modals/ScheduleOptimizeModal.tsx`, `src/components/modals/schedule-optimize/`, `src/utils/schedule/` | `tests/applyOptimizationAndDiff.test.ts`, `tests/scheduleAutoArranger.test.ts`, `tests/scheduleOptimizer.test.ts`, `tests/scheduleValidator.test.ts`, `tests/alertDetector.test.ts` |
| **TV3 — Gia Khánh** | Bản đồ trực tiếp, OSRM, tiến độ tuyến, thời tiết và cụm điểm không gian | `src/components/dashboard/LiveRouteMap.tsx`, `src/components/dashboard/live-route-map/`, `src/utils/route/` | `tests/routeProgress.test.ts`, `tests/routeTspOptimizer.test.ts`, `tests/weatherParser.test.ts`, `tests/mapClusterSummary.test.ts`, `tests/geocodingAndManualCoords.test.ts` |
| **TV4 — Quốc Tuấn** | Thành viên, mã tham gia, guest, realtime sync và xử lý đồng bộ xung đột | `src/components/trips/MembersView.tsx`, `src/components/guest/GuestTripView.tsx`, `src/hooks/useMemberRealtimeSync.ts`, `src/hooks/useTripActions.ts`, `src/services/memberRealtimeSync.ts`, `src/utils/trip/tripJoinHelpers.ts`, `src/utils/trip/tripSyncHelpers.ts`, `src/server/routes/tripManagement.ts`, `src/server/routes/guest.ts` | `tests/tripJoinAndGuest.test.ts`, `tests/tripConcurrencyAndValidation.test.ts`, `tests/tripSyncHelpers.test.ts`, `tests/criticalAuditFixes.test.ts` |
| **TV5 — Minh Tuấn** | Ngân sách, hóa đơn, chứng từ, giao dịch, tối ưu chi phí và báo cáo | `src/components/trips/BudgetView.tsx`, `src/components/trips/budget/`, `src/utils/trip/budgetAlerts.ts`, `src/utils/trip/budgetOptimizer.ts`, `src/server/routes/trips.ts` | `tests/budgetAndMembersIntegrity.test.ts`, `tests/budgetOptimizer.test.ts`, `tests/newFeatures.test.ts`, `tests/tripData.test.ts` |

### Phần nguồn dùng chung

- `src/App.tsx`, `src/hooks/useTripPersistence.ts`, `src/hooks/useRealtimeAlertScanner.ts`: khởi tạo phiên, lưu chuyến và theo dõi ngoại tuyến.
- `src/types/travel.ts`, `src/utils/trip/normalizeTripData.ts`, `src/utils/trip/tripRepository.ts`: kiểu dữ liệu và quy tắc chuẩn hóa dùng chung.
- `src/components/admin/`: quản trị viên và các route trong `src/server/routes/adminUsers.ts`, `adminMonitoring.ts`, `adminConfig.ts`, `fleet.ts`.
- `src/server.ts`, `src/api.ts` và `firestore.rules`: thay đổi cùng route hoặc luồng liên quan và kiểm thử lại.

## Hướng phát triển tiếp

1. Bổ sung test end-to-end cho đăng nhập, tạo chuyến, tham gia bằng mã, thay đổi thành viên và cập nhật ngân sách.
2. Thêm CI chạy `npm run lint`, `npm test` và emulator test trên mỗi pull request.
3. Hoàn thiện loading, error và empty state cho các màn hình dữ liệu thực và trang quản trị.
4. Chuẩn hóa timeout, retry và fallback cho Gemini, OSRM, Open-Meteo, CARTO và Pixabay.
5. Hoàn thiện cơ chế backup và restore dữ liệu để tránh mất phiên đồng bộ.
6. Rà soát Firestore rules, role admin, rate limit, audit log và dữ liệu nhạy cảm trước khi triển khai.
