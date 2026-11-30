# Voyager - Bảng điều phối du lịch thông minh

Voyager là ứng dụng web hỗ trợ lập và điều phối chuyến du lịch. Ứng dụng kết hợp lập lịch thủ công, đề xuất lịch bằng Gemini AI, tối ưu tuyến đường, theo dõi bản đồ thời gian thực, quản lý thành viên và ngân sách, đồng bộ chuyến đi qua Firebase/Firestore và cung cấp chế độ xem cho khách.

## Tính năng chính

### Thành viên

- Tạo, chỉnh sửa, sao chép, xóa và tham gia chuyến đi bằng mã.
- Lập lịch thủ công hoặc tạo hành trình bằng Gemini AI.
- Tự động sắp xếp lịch, tối ưu tuyến đường và kiểm tra lịch trình.
- Quản lý ngày đi, hoạt động, khoảng thời gian, xung đột lịch và cảnh báo.
- Theo dõi tuyến đường, điểm dừng, tiến độ chuyến đi và thời tiết.
- Quản lý thành viên, tình trạng tham gia, khách đi cùng và mã tham gia.
- Theo dõi ngân sách, chi phí, hóa đơn, biên nhận và báo cáo.
- Tiếp tục làm việc ngoại tuyến và xử lý xung đột khi dữ liệu đồng bộ trở lại.

### Khách

- Mở chuyến đi bằng mã tham gia mà không cần tài khoản.
- Xem lịch trình, tuyến đường và thông tin chuyến đi ở chế độ chỉ đọc.
- Truy cập dữ liệu phiên khách hợp lệ đã lưu trong trình duyệt.

### Quản trị viên

- Quản lý tài khoản, cấp hoặc thu hồi quyền quản trị.
- Quản lý toàn bộ chuyến đi trong hệ thống.
- Quản lý dữ liệu tham chiếu: địa điểm, chi phí và khoảng cách.
- Cấu hình mô hình, prompt, giới hạn token và chế độ vận hành AI.
- Theo dõi nhật ký kiểm toán, yêu cầu AI, công việc Gemini và dữ liệu hệ thống.

## Công nghệ

| Nhóm | Công nghệ |
| --- | --- |
| Giao diện | React 19, TypeScript, Tailwind CSS 4, Lucide React |
| Build và phát triển | Vite 8, `tsx` |
| Server | Node.js, Express 4, Helmet, express-rate-limit |
| Xác thực và dữ liệu | Firebase Authentication, Firebase Admin SDK, Cloud Firestore |
| Bản đồ và định vị | Leaflet, OpenStreetMap/CARTO, Nominatim, OSRM |
| AI | Google Gen AI SDK cho Gemini |
| Dữ liệu ngoài | Open-Meteo, Pixabay |
| Kiểm thử | Node.js Test Runner, `tsx --test`, Firebase Emulator |

## Yêu cầu môi trường

- Node.js 20 trở lên.
- npm hoặc Bun.
- Một Firebase project có:
  - Firebase Authentication bật phương thức Email/Password.
  - Cloud Firestore đã được tạo.
- Firebase service account dạng JSON nếu dùng đầy đủ chức năng server và Firestore Admin.
- Gemini API key để dùng lập lịch và tối ưu AI.
- Pixabay API key nếu dùng tìm ảnh bìa tự động.
- CORS, CSP và các domain ngoài phải phù hợp môi trường triển khai.

## Cài đặt

1. Cài dependencies:

   ```powershell
   npm install
   ```

   Hoặc dùng Bun:

   ```powershell
   bun install
   ```

2. Tạo file `.env` ở thư mục gốc:

   ```dotenv
   PORT=3000

   # Firebase client
   VITE_FIREBASE_API_KEY=
   VITE_FIREBASE_AUTH_DOMAIN=
   VITE_FIREBASE_PROJECT_ID=
   VITE_FIREBASE_APP_ID=
   VITE_FIREBASE_DATABASE_ID=(default)

   # Firebase Admin và Gemini
   FIREBASE_SERVICE_ACCOUNT_PATH=secrets/firebase-service-account.json
   GEMINI_API_KEY=
   GEMINI_MODEL=
   GEMINI_FALLBACK_MODEL=
   GEMINI_CACHE_TTL_MS=300000
   GEMINI_TIMEOUT_MS=60000

   # API ảnh và bản đồ
   PIXABAY_API_KEY=
   VITE_CARTO_API_KEY=
   ```

   Repository hiện có cấu hình Firebase mặc định trong `firebase-applet-config.json`. Có thể bỏ trống các biến `VITE_FIREBASE_*` khi cấu hình trong file đó đã phù hợp.

   Không đặt Gemini API key, Firebase Admin credentials hoặc Pixabay key trong biến bắt đầu bằng `VITE_*`.

3. Đặt Firebase service account tại `secrets/firebase-service-account.json` hoặc khai báo đường dẫn khác qua `FIREBASE_SERVICE_ACCOUNT_PATH`.

4. Bật Email/Password trong Firebase Authentication và kiểm tra `firestore.rules`.

5. Chạy môi trường phát triển:

   ```powershell
   npm run dev
   ```

   Mở `http://localhost:3000`. Có thể đổi cổng bằng `PORT` hoặc `npm run dev -- --port 3001`.

## Build và chạy production

```powershell
npm run build
npm start
```

- `npm run build` tạo thư mục `dist/`.
- `npm start` chạy Express với `NODE_ENV=production`.
- Express sẽ phục vụ `dist/` và fallback SPA về `index.html`.

## Cấu trúc thư mục

```text
.
├── public/                         # Tài nguyên tĩnh và PWA
├── scripts/
│   ├── set-role.ts                 # Cấp hoặc thu hồi quyền admin
│   └── assign-trip-owner.ts        # Kiểm tra/migration chủ sở hữu chuyến
├── src/
│   ├── assets/images/              # Hình ảnh tĩnh
│   ├── components/
│   │   ├── admin/                  # Dashboard, người dùng, chuyến, AI và dữ liệu tham chiếu
│   │   ├── auth/                   # Đăng nhập và đăng ký
│   │   ├── common/                 # Thành phần dùng chung
│   │   ├── dashboard/              # Timeline, workspace và bản đồ trực tiếp
│   │   ├── guest/                  # Giao diện xem chuyến cho khách
│   │   ├── modals/                 # Lập lịch, tối ưu, chỉnh sửa và đồng bộ
│   │   └── trips/                  # Danh sách chuyến, thành viên và ngân sách
│   ├── hooks/                      # Auth, offline, đồng bộ, persistence và cảnh báo
│   ├── server/
│   │   ├── middleware/             # Xác thực và giới hạn Firestore
│   │   ├── routes/                 # API chuyến, guest, Gemini, routing và admin
│   │   ├── services/               # Firebase, trip, Gemini, log và cấu hình hệ thống
│   │   └── types/                  # Kiểu dữ liệu phía server
│   ├── services/                   # Service client cho ảnh và realtime
│   ├── types/                      # Kiểu dữ liệu auth và travel
│   ├── utils/
│   │   ├── client/                 # Phiên khách, offline và parser dữ liệu
│   │   ├── route/                  # OSRM, tuyến, tiến độ, địa lý và thời tiết
│   │   ├── schedule/               # Sắp lịch, tối ưu và kiểm tra xung đột
│   │   └── trip/                   # Chuẩn hóa, repository, thành viên và ngân sách
│   ├── App.tsx                     # Điều phối session và dashboard
│   ├── api.ts                      # Wrapper gọi API
│   ├── firebase.ts                 # Khởi tạo Firebase client
│   └── main.tsx                    # Entry point React
├── tests/                          # Unit test và Firestore Emulator test
├── data/                           # Dữ liệu runtime local, không commit
├── secrets/                        # Service account local, không commit
├── dev-dist/                       # Đầu ra PWA phát triển
├── server.ts                       # Express server và đăng ký route
├── firebase.json                   # Cấu hình Firebase Emulator
├── firestore.rules                 # Quy tắc truy cập Firestore
├── firebase-applet-config.json     # Cấu hình Firebase client mặc định
├── package.json
├── vite.config.ts
└── README.md
```

## Luồng hoạt động

1. `src/main.tsx` khởi tạo React và Firebase client.
2. `src/App.tsx` điều phối tài khoản, phiên khách, chuyến hiện tại, offline và đồng bộ thành viên.
3. Giao diện component gọi API hoặc Firestore realtime channel qua `src/api.ts`, hooks và service.
4. `server.ts` áp dụng Helmet, giới hạn request, xác thực Firebase và đăng ký các route.
5. Server gọi Firebase Admin/Firestore để truy cập dữ liệu backend; client chỉ dùng realtime sync channel được phép.
6. Gemini xử lý lập lịch và tối ưu; OSRM/Nominatim phục vụ tuyến đường và geocoding; Open-Meteo trả dữ liệu thời tiết.

## Các script

| Lệnh | Mục đích |
| --- | --- |
| `npm run dev` | Chạy Express kết hợp middleware Vite ở môi trường phát triển |
| `npm run build` | Build client vào `dist/` |
| `npm start` | Chạy server production |
| `npm run preview` | Chạy preview build của Vite |
| `npm run lint` | Kiểm tra TypeScript bằng `tsc --noEmit` |
| `npm test` | Chạy toàn bộ test trong `tests/**/*.test.ts` |
| `npm run test:emulator` | Chạy test Firestore Emulator |
| `npm run set:role -- <uid> <admin\|user>` | Cấp hoặc thu hồi role admin |
| `npm run migrate:owner -- <uid> --dry-run` | Kiểm tra migration chủ sở hữu chuyến |

Chạy unit test:

```powershell
npm test
```

Chạy test với Firestore Emulator:

```powershell
firebase emulators:exec --project demo-httl-server-tests --only firestore "npm run test:emulator"
```

## Phân quyền và migration

Cấp quyền quản trị cho Firebase UID:

```powershell
npm run set:role -- <firebase-user-uid> admin
```

Thu hồi quyền quản trị:

```powershell
npm run set:role -- <firebase-user-uid> user
```

Người dùng cần đăng nhập lại sau khi role thay đổi.

Xem trước migration chủ sở hữu:

```powershell
npm run migrate:owner -- <firebase-user-uid> --dry-run
```

Chỉ bỏ `--dry-run` sau khi xác minh UID và sao lưu dữ liệu.

## Phân công thành viên TV

| Thành viên | Phạm vi phụ trách | Mã nguồn chính | Test liên quan |
| --- | --- | --- | --- |
| **TV1 - Tín Phát** | Lập lịch thủ công hoặc bằng AI; chuyển kết quả Gemini thành dữ liệu chuyến | `src/components/modals/TripPlannerModal.tsx`, `src/components/modals/trip-planner/`, `src/server/routes/gemini.ts`, `src/utils/client/geminiJson.ts`, `src/utils/route/vietnamGeo.ts` | `aiGeneratedTrip.test.ts`, `tripCreationConnections.test.ts`, `geminiJson.test.ts`, `destinationPhoto.test.ts` |
| **TV2 - Phạm Huy** | Tự động sắp lịch, tối ưu lịch trình, kiểm tra hợp lệ và áp dụng kết quả tối ưu | `src/components/modals/ScheduleOptimizeModal.tsx`, `src/components/modals/schedule-optimize/`, `src/utils/schedule/` | `applyOptimizationAndDiff.test.ts`, `scheduleAutoArranger.test.ts`, `scheduleOptimizer.test.ts`, `scheduleValidator.test.ts`, `alertDetector.test.ts` |
| **TV3 - Gia Khánh** | Bản đồ trực tiếp, OSRM, tiến độ tuyến, thời tiết và gom cụm điểm không gian | `src/components/dashboard/LiveRouteMap.tsx`, `src/components/dashboard/live-route-map/`, `src/utils/route/`, `src/server/routes/routing.ts` | `routeProgress.test.ts`, `routeTspOptimizer.test.ts`, `weatherParser.test.ts`, `mapClusterSummary.test.ts`, `geocodingAndManualCoords.test.ts` |
| **TV4 - Quốc Tuấn** | Thành viên, mã tham gia, guest, realtime sync và xung đột đồng bộ | `src/components/trips/MembersView.tsx`, `src/components/guest/GuestTripView.tsx`, `src/hooks/useMemberRealtimeSync.ts`, `src/hooks/useTripActions.ts`, `src/services/memberRealtimeSync.ts`, `src/utils/trip/tripJoinHelpers.ts`, `src/utils/trip/tripSyncHelpers.ts`, `src/server/routes/tripManagement.ts`, `src/server/routes/guest.ts` | `tripJoinAndGuest.test.ts`, `tripConcurrencyAndValidation.test.ts`, `tripSyncHelpers.test.ts`, `criticalAuditFixes.test.ts` |
| **TV5 - Minh Tuấn** | Ngân sách, hóa đơn, biên nhận, giao dịch, tối ưu chi phí và báo cáo | `src/components/trips/BudgetView.tsx`, `src/components/trips/budget/`, `src/utils/trip/budgetAlerts.ts`, `src/utils/trip/budgetOptimizer.ts`, `src/server/routes/trips.ts` | `budgetAndMembersIntegrity.test.ts`, `budgetOptimizer.test.ts`, `newFeatures.test.ts`, `tripData.test.ts` |

## Phần dùng chung

- `src/App.tsx`, `src/hooks/useTripPersistence.ts`, `src/hooks/useRealtimeAlertScanner.ts`: phiên người dùng, lưu chuyến và theo dõi ngoại tuyến.
- `src/types/travel.ts`, `src/utils/trip/normalizeTripData.ts`, `src/utils/trip/tripRepository.ts`: kiểu dữ liệu và quy tắc chuẩn hóa chung.
- `src/components/admin/` và các route `adminUsers`, `adminMonitoring`, `adminConfig`, `fleet`: phân hệ quản trị.
- `server.ts`, `src/api.ts`, `src/server/routes/` và `firestore.rules`: API và kiểm soát truy cập dùng chung.
- Khi thay đổi route hoặc luồng dữ liệu, cần chạy test liên quan trước và sau cùng.

## Bảo mật dữ liệu

- Không commit `.env`, Firebase service account, thư mục `secrets/` và dữ liệu runtime trong `data/`.
- API AI và route quản trị phải xác thực; các route nhạy cảm áp dụng giới hạn request.
- Firebase Admin SDK và Firestore rules là hai lớp kiểm soát truy cập.
- Kênh realtime `trip_member_sync` không chứa PII và không cho phép liệt kê toàn bộ collection.
- Trước khi triển khai production: sao lưu dữ liệu, kiểm tra role admin, audit log, CSP/CORS và toàn bộ biến môi trường.
