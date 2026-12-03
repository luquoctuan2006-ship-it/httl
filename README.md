# Voyager - Bảng điều phối du lịch thông minh

Voyager là ứng dụng web lập kế hoạch và điều phối chuyến du lịch. Dự án kết hợp React, Express, Firebase và các dịch vụ Gemini, OSRM, bản đồ và thời tiết để hỗ trợ tạo chuyến đi, sắp xếp lịch, theo dõi tuyến đường, quản lý thành viên và ngân sách.

## Tính năng chính

- Tạo và quản lý chuyến đi bằng lịch trình thủ công hoặc Gemini AI.
- Chọn địa điểm, tạo lịch theo ngày, kiểm tra xung đột và tối ưu thứ tự điểm dừng.
- Tối ưu tuyến đường bằng TSP/TTDP kết hợp khoảng cách OSRM và ràng buộc thời gian.
- Theo dõi bản đồ, thời tiết, cảnh báo vận hành và tiến độ chuyến đi.
- Quản lý thành viên, khách tham gia và mã tham gia chuyến đi.
- Quản lý ngân sách, chi phí, hóa đơn và đề xuất tối ưu chi tiêu.
- Đồng bộ dữ liệu realtime, hoạt động ngoại tuyến và xử lý xung đột dữ liệu.

## Công nghệ

| Nhóm | Công nghệ |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4 |
| Backend | Node.js, Express 4, Helmet, express-rate-limit |
| Xác thực và dữ liệu | Firebase Authentication, Firebase Admin SDK, Cloud Firestore |
| Bản đồ | Leaflet, OpenStreetMap/CARTO, Nominatim, OSRM |
| AI | Google Gen AI SDK cho Gemini |
| Dữ liệu ngoài | Open-Meteo, Pixabay |
| Kiểm thử | Node.js Test Runner, `tsx --test`, Firebase Emulator |

## Yêu cầu

- Node.js 20 trở lên.
- npm hoặc Bun.
- Firebase project có Authentication và Cloud Firestore.
- Service account Firebase để chạy đầy đủ API backend.
- Gemini API key để dùng chức năng AI.
- Pixabay API key để tìm ảnh bìa tự động.

## Cài đặt

```powershell
bun install
Copy-Item .env.example .env
```

Điền các biến môi trường trong `.env`:

```text
# Firebase client
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_APP_ID
VITE_FIREBASE_DATABASE_ID

# Firebase server
FIREBASE_SERVICE_ACCOUNT_PATH
VITE_FIREBASE_PROJECT_ID

# API server
GEMINI_API_KEY
GEMINI_MODEL
GEMINI_FALLBACK_MODEL
PIXABAY_API_KEY

# Bản đồ
VITE_CARTO_API_KEY
```

Các biến `VITE_*` được nhúng vào mã client. Không đặt Gemini API key, Firebase service account hoặc khóa bí mật khác trong các biến `VITE_*`.

## Chạy dự án

```powershell
bun run dev
```

Ứng dụng mở tại `http://localhost:3000`. Mặc định server dùng cổng `3000`; có thể đổi bằng `PORT`.

Chạy production:

```powershell
bun run build
bun run start
```

`bun run build` tạo thư mục `dist/`. Server production chạy Express và phục vụ cả thư mục build lẫn các API `/api/*`.

## Cấu trúc thư mục

```text
.
├── src/
│   ├── assets/
│   │   └── images/                 # Favicon và hình ảnh được import từ TypeScript
│   ├── components/
│   │   ├── auth/
│   │   ├── common/
│   │   ├── dashboard/
│   │   ├── guest/
│   │   ├── modals/
│   │   └── trips/
│   ├── hooks/
│   ├── server/
│   │   ├── middleware/
│   │   ├── routes/
│   │   ├── services/
│   │   └── types/
│   ├── services/
│   ├── types/
│   ├── utils/
│   │   ├── client/
│   │   ├── route/
│   │   ├── schedule/
│   │   └── trip/
│   ├── App.tsx
│   ├── api.ts
│   ├── firebase.ts
│   └── main.tsx
├── scripts/
├── tests/
├── data/                            # Dữ liệu runtime; không commit
├── secrets/                         # Firebase service account; không commit
├── .env.example
├── server.ts
├── firebase.json
├── firestore.rules
├── package.json
├── vite.config.ts
└── README.md
```

Các tài nguyên tĩnh của ứng dụng được lưu trong `src/assets/`. Không có thư mục `public/`; hình ảnh được Vite import trực tiếp hoặc xử lý qua entry HTML.

## Luồng hoạt động

1. `src/main.tsx` khởi tạo ứng dụng React.
2. `src/App.tsx` điều phối phiên đăng nhập, dữ liệu chuyến, trạng thái offline và realtime.
3. Component gọi API qua `src/api.ts`, Firebase hoặc các hook trong `src/hooks/`.
4. `server.ts` khởi tạo Express, xác thực Firebase, middleware bảo mật và đăng ký route API.
5. Các route trong `src/server/routes/` truy cập chuyến đi, Gemini, routing và dữ liệu guest.
6. Các solver trong `src/utils/route/` và `src/utils/schedule/` tối ưu lịch trình và kiểm tra ràng buộc.

## Script

| Lệnh | Mục đích |
| --- | --- |
| `bun run dev` | Chạy Express kết hợp Vite middleware |
| `bun run build` | Build frontend vào `dist/` |
| `bun run preview` | Chạy preview build Vite |
| `bun run start` | Chạy server production |
| `bun run lint` | Kiểm tra TypeScript bằng `tsc --noEmit` |
| `bun test` | Chạy toàn bộ test trong `tests/**/*.test.ts` |
| `bun run test:emulator` | Chạy test emulator server |
| `bun run remove:admin-roles` | Gỡ claim vai trò cũ và xóa collection `admins` sau khi bỏ chức năng quản trị |
| `bun run migrate:owner -- <uid> --dry-run` | Kiểm tra migration chủ sở hữu |

Chạy test:

```powershell
bun test
```

Chạy test với Firestore Emulator:

```powershell
firebase emulators:exec --project demo-httl-server-tests --only firestore "bun run test:emulator"
```

## Hướng dẫn đọc mã nguồn

- Bắt đầu tại [src/main.tsx](src/main.tsx), [src/App.tsx](src/App.tsx) và [src/types/travel.ts](src/types/travel.ts).
- Luồng tạo chuyến đi: `src/components/modals/trip-planner/` và `src/utils/route/ttdpSolver.ts`.
- Luồng tối ưu lịch: `src/components/modals/schedule-optimize/` và `src/utils/schedule/scheduleValidator.ts`.
- Luồng tuyến đường: `src/components/dashboard/live-route-map/` và `src/utils/route/`.
- Luồng AI: `src/server/routes/gemini.ts`, `src/server/services/geminiService.ts` và `src/utils/schedule/scheduleOptimizer.ts`.
- Luồng ngân sách: `src/components/trips/budget/` và `src/utils/trip/budgetOptimizer.ts`.

Đọc theo thứ tự: giao diện → hook/component gọi hàm → utility hoặc server route → test tương ứng.

## Deploy

Dự án cần server Node.js; static hosting chỉ mới chạy được giao diện React.

### Render/Railway/VPS

Cách ổn định nhất: deploy toàn bộ dự án, build bằng `bun run build`, sau đó chạy `bun run start`. Server sẽ phục vụ `dist/` và toàn bộ `/api/*`.

### Netlify

Netlify có thể host frontend, nhưng không tự chạy Express trong [server.ts](server.ts). Cần chọn một trong hai:

- Deploy backend Express riêng trên Render/Railway và cấu hình frontend gọi domain backend.
- Chuyển các API Express thành Netlify Functions.

Nếu tách frontend/backend, cập nhật các gọi `/api/*` trong frontend hoặc đặt proxy redirect phù hợp.

Các biến server-only như `GEMINI_API_KEY`, `PIXABAY_API_KEY` và Firebase Admin credential phải đặt ở backend, không nhúng trong React.

## Bảo mật

- Không commit `.env`, service account, dữ liệu trong `data/` hoặc thư mục `secrets/`.
- Gemini API key và Pixabay API key chỉ được dùng ở server.
- Firebase Admin SDK và `firestore.rules` là hai lớp kiểm soát truy cập.
- API AI yêu cầu xác thực; các route nhạy cảm có giới hạn request.
- Trước production cần gỡ các claim quản trị cũ, kiểm tra quyền truy cập theo UID chủ chuyến/thành viên, CSP/CORS, biến môi trường và backup Firestore.
