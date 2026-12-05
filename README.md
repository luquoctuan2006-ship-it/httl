# Voyager - Bảng điều phối du lịch thông minh

Voyager là ứng dụng web giúp lập kế hoạch, điều phối và theo dõi chuyến du lịch theo thời gian thực. Hệ thống hỗ trợ tạo lịch thủ công hoặc bằng Gemini AI, tối ưu thứ tự điểm dừng, kiểm tra ràng buộc lịch trình, theo dõi bản đồ, thành viên, cảnh báo và ngân sách.

## Chức năng chính

### Tài khoản và chuyến đi

- Đăng ký, đăng nhập và đăng xuất bằng Firebase Authentication.
- Tạo chuyến đi theo tuyến thủ công hoặc bằng AI.
- Quản lý nhiều chuyến đi và chọn chuyến đang thao tác.
- Mời thành viên bằng mã tham gia chuyến đi.
- Mở chuyến ở chế độ hành khách bằng liên kết hoặc mã tham gia.
- Phân quyền thao tác theo chủ sở hữu và người tham gia.
- Bảo vệ dữ liệu chuyến đi bằng server API và Firestore Security Rules.

### Lịch trình và hoạt động

- Thêm, sửa, xóa và di chuyển hoạt động giữa các ngày.
- Chọn ngày, giờ bắt đầu, giờ kết thúc, địa điểm, loại hoạt động và chi phí.
- Tự động phát hiện chồng giờ, giờ kết thúc không hợp lệ và thiếu thời gian đệm.
- Tự động xếp lại giờ trong ngày theo:
  - Khung giờ hoạt động.
  - Giờ mở cửa.
  - Thời gian di chuyển.
  - Khoảng đệm.
- Gắn hoạt động quan trọng như nhận phòng, gửi hành lý, di chuyển và check-in.
- Hỗ trợ hoàn tác sau khi tự động tối ưu.

### Chọn điểm và tối ưu tuyến đường

- Tự động tạo danh sách điểm gợi ý theo điểm xuất phát, điểm đến và khu vực chuyến đi.
- Cho phép người dùng tick/bỏ tick điểm tham quan, khách sạn và ăn uống.
- Đổi địa điểm sang ngày khác trong lịch xem trước.
- Tính toán quãng đường, thời gian di chuyển và thứ tự điểm dừng.
- Kết hợp bản đồ Leaflet, OSRM, OpenStreetMap/CARTO và dữ liệu tọa độ Việt Nam.

### Ngân sách

- Thiết lập tổng ngân sách và hạn mức từng hạng mục.
- Theo dõi chi phí hoạt động, hóa đơn, chi phí thực tế và chi phí dự kiến.
- Phân loại chi tiêu cho vận chuyển, lưu trú, ăn uống, tham quan và dự phòng.
- Cảnh báo sắp chạm hoặc vượt hạn mức.
- Dự báo xu hướng chi tiêu theo tiến độ chuyến đi.
- Tìm phương án cắt chi phí với tổn thất trải nghiệm nhỏ nhất.
- Cập nhật nhanh khi người dùng thay đổi điểm đã chọn.

### Bản đồ, thành viên và cảnh báo

- Hiển thị tuyến đường, waypoint và tiến độ theo từng ngày.
- Theo dõi thời tiết và xác suất mưa.
- Tạo cảnh báo thời tiết, giao thông, giờ giấc, tuyến đường và ngân sách.
- Quản lý vai trò thành viên trong đoàn: trưởng đoàn, hướng dẫn viên, tài xế, khách du lịch và khách VIP.
- Theo dõi trạng thái online, điểm danh và thành viên tham gia.
- Đồng bộ thay đổi thành viên theo thời gian thực.
- Hỗ trợ hoạt động ngoại tuyến và đồng bộ lại dữ liệu khi trở lại mạng.

## Cách các engine xử lý dữ liệu

### Gemini AI

Gemini được dùng để:

- Tạo đề xuất lịch trình ban đầu.
- Đề xuất hoạt động, địa điểm, khung giờ và chi phí.
- Tạo phương án điều phối lịch khi có cảnh báo vận hành.

Các route AI nằm trong:

- `POST /api/gemini/generate-itinerary`
- `POST /api/gemini/optimize-schedule`
- `GET hoặc POST /api/gemini/jobs/*`

Gemini không giữ quyền tự ghi dữ liệu chuyến đi. Các kết quả sinh ra được phân tích ở client/server rồi kiểm tra trước khi lưu.

Khi không có API key hoặc Gemini lỗi:

- Tạo lịch có thể dùng dữ liệu dự phòng tùy luồng xử lý.
- Tối ưu lịch có bộ dự phòng theo quy tắc.
- Mọi đề xuất vẫn đi qua validator lịch trình.

### TTDP và Knapsack

Nút **Tự chọn điểm & xếp lịch** chạy local ở client, chủ yếu trong `src/utils/route/ttdpSolver.ts`.

Chuỗi xử lý:

1. Loại ứng viên trùng với điểm đã chọn.
2. Trừ chi phí các hoạt động đã chọn khỏi ngân sách còn lại.
3. Chấm utility cho từng ứng viên.
4. Chọn tổ hợp điểm trong giới hạn ngân sách và quỹ thời gian.
5. Giới hạn số khách sạn và tránh trùng cụm địa điểm.
6. Phân điểm vào từng ngày.
7. Chạy TSPTW Exact DP để tìm thứ tự phù hợp giờ mở cửa.
8. Gửi kết quả qua `scheduleValidator`.

Với tối đa 14 ứng viên:

- Dùng Branch-and-Bound 0-1 Knapsack/TTDP exact để tối đa utility.
- Dùng Exact DP cho thứ tự điểm dừng.

Với danh sách lớn:

- Dùng xếp hạng utility/chi phí.
- Dùng heuristic insertion/swap hoặc cải tiến lân cận.

TTDP và Knapsack không thay dữ liệu bằng Gemini. Đây là các thuật toán xác định chạy trong ứng dụng.

### TSP và lịch trình

Các module trong `src/utils/route/` và `src/utils/schedule/` thực hiện:

- Tìm thứ tự điểm dừng ngắn hoặc nhanh hơn.
- Ước lượng quãng đường bằng ma trận OSRM hoặc khoảng cách dự phòng.
- Cân chỉnh giờ bắt đầu/kết thúc.
- Kiểm tra chồng giờ.
- Kiểm tra thiếu thời gian đệm.
- Kiểm tra hoạt động nằm ngoài khung giờ ngày.
- Kiểm tra giờ mở cửa.
- Duy trì hoạt động đã hoàn tất khi cần neo lịch.

Các thuật toán chính gồm TSPTW, Held-Karp Exact DP, Nearest Neighbor, 2-opt và Or-opt.

### Tối ưu ngân sách

`src/utils/trip/budgetOptimizer.ts` xử lý trường hợp tổng chi vượt ngân sách.

Solver thực hiện:

- Tính tổng chi thực tế và chi phí dự kiến.
- Loại các hoạt động không thể cắt, gồm hoạt động đã hoàn tất, chờ duyệt hoặc đã liên kết hóa đơn.
- Gán điểm utility theo loại hoạt động, trạng thái và điểm nổi bật.
- Tìm tổ hợp bỏ điểm tiết kiệm đủ số tiền vượt hạn mức.
- Ưu tiên tổ hợp mất ít utility nhất.

Với tối đa 24 mục, dùng Branch-and-Bound 0-1 Knapsack chính xác. Với danh sách lớn, dùng heuristic tỷ lệ utility/chi phí và loại bỏ mục thừa.

Ngân sách không được Gemini quyết định độc lập. Giới hạn ngân sách được đưa vào TTDP để chọn điểm, sau đó bộ tối ưu riêng đưa ra phương án cắt giảm nếu tổng chi vẫn vượt.

## Công nghệ

| Nhóm | Công nghệ |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4 |
| Backend | Node.js, Express, Helmet, express-rate-limit |
| Xác thực | Firebase Authentication |
| Dữ liệu | Firebase Admin SDK, Cloud Firestore (in-memory fallback nếu thiếu service account) |
| AI | Google Gemini qua `@google/genai` |
| Bản đồ | Leaflet, OpenStreetMap/CARTO, Nominatim, OSRM |
| Dữ liệu ngoài | Open-Meteo, Pixabay |
| Kiểm thử | Node.js Test Runner, `tsx --test`, Firebase Emulator |

## Yêu cầu môi trường

- Node.js `^20.19.0` hoặc `>=22.12.0` (theo yêu cầu của Vite 8), hoặc Bun.
- Firebase project với Authentication và Cloud Firestore.
- Firebase service account cho API server và dữ liệu Firestore production.
- Gemini API key để bật tạo lịch và tối ưu lịch bằng AI.
- Pixabay API key để tìm ảnh bìa khi tính năng được sử dụng.

## Cài đặt

```powershell
bun install
Copy-Item .env.example .env
```

Điền các biến môi trường trong `.env` khi chạy local. Trên Render, khai báo chúng trong **Environment** của service; các biến `VITE_*` được dùng lúc build frontend.

```text
# Firebase client
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_DATABASE_ID=(default)

# Firebase server
FIREBASE_SERVICE_ACCOUNT_PATH=secrets/firebase-service-account.json

# Gemini
GEMINI_API_KEY=
GEMINI_MODEL=
GEMINI_FALLBACK_MODEL=
GEMINI_CACHE_TTL_MS=300000
GEMINI_TIMEOUT_MS=60000

# Ảnh bìa
PIXABAY_API_KEY=

# Bản đồ
VITE_CARTO_API_KEY=
```

Không đặt khóa server hoặc Firebase service account vào biến bắt đầu bằng `VITE_`.

## Chạy dự án

Môi trường phát triển:

```powershell
bun run dev
```

Ứng dụng mở tại `http://localhost:3000` theo mặc định.

Build và chạy production:

```powershell
bun run build
bun run start
```

Port có thể thay bằng biến `PORT`.

## Cấu trúc thư mục

```text
.
├── src/
│   ├── assets/
│   │   └── images/
│   ├── components/
│   │   ├── auth/
│   │   ├── common/
│   │   ├── dashboard/
│   │   ├── guest/
│   │   ├── modals/
│   │   └── trips/
│   ├── hooks/
│   ├── services/
│   ├── server/
│   │   ├── middleware/
│   │   ├── routes/
│   │   ├── services/
│   │   └── types/
│   ├── types/
│   ├── utils/
│   │   ├── client/
│   │   ├── route/
│   │   ├── schedule/
│   │   └── trip/
│   ├── App.tsx
│   ├── api.ts
│   ├── firebase.ts
│   ├── index.css
│   └── main.tsx
├── scripts/
├── tests/
├── data/
├── secrets/
├── firebase.json
├── firestore.rules
├── server.ts
├── vite.config.ts
├── package.json
└── README.md
```

## Luồng dữ liệu tổng quát

1. `src/main.tsx` khởi tạo React.
2. `src/App.tsx` điều phối phiên đăng nhập, guest mode, chuyến và tab giao diện.
3. Các hook trong `src/hooks/` tải, lưu và đồng bộ dữ liệu.
4. Client gọi API server bằng `src/api.ts` hoặc Firestore realtime channel.
5. `server.ts` xác thực Firebase, giới hạn request và đăng ký các route API.
6. Route Gemini tạo job bất đồng bộ cho tác vụ AI.
7. Solver nội bộ thực hiện chọn điểm, xếp lịch và tối ưu ngân sách.
8. Kết quả được validate và lưu lại qua trip store/API.

## Script

| Lệnh | Mục đích |
| --- | --- |
| `bun run dev` | Chạy Express và Vite development |
| `bun run build` | Build frontend vào `dist/` |
| `bun run preview` | Chạy preview bản build |
| `bun run start` | Chạy server production |
| `bun run lint` | Kiểm tra TypeScript bằng `tsc --noEmit` |
| `bun test` | Chạy toàn bộ test |
| `bun run test:emulator` | Chạy test với emulator |
| `bun run remove:admin-roles` | Gỡ claim quản trị cũ còn sót trong Firebase |
| `bun run migrate:owner -- <uid> --dry-run` | Kiểm tra migration chủ sở hữu |

Chạy test:

```powershell
bun run test
```

Chạy test bằng Firestore Emulator:

```powershell
firebase emulators:exec --project demo-httl-server-tests --only firestore "bun run test:emulator"
```

## Hướng dẫn đọc mã nguồn

- Giao diện chính: `src/App.tsx`, `src/components/dashboard/`.
- Xác thực: `src/components/auth/`, `src/hooks/useAuthSession.ts`.
- Chuyến đi và guest: `src/hooks/useTripPersistence.ts`, `src/components/guest/`.
- Lập lịch AI/thủ công: `src/components/modals/trip-planner/`.
- Chọn điểm và TTDP: `src/utils/route/ttdpSolver.ts`.
- TSP và tuyến đường: `src/utils/route/routeTspOptimizer.ts`.
- Validator lịch: `src/utils/schedule/scheduleValidator.ts`.
- Tối ưu lịch bằng Gemini/dự phòng: `src/utils/schedule/scheduleOptimizer.ts`.
- Ngân sách: `src/utils/trip/budgetOptimizer.ts`, `src/components/trips/budget/`.
- API AI: `src/server/routes/gemini.ts`, `src/server/services/geminiService.ts`.

## Deploy trên Render

Deploy ứng dụng dưới dạng **Web Service**, không phải Static Site: cùng một Express server phục vụ frontend đã build và các API `/api/*`.

Cấu hình service:

| Thiết lập | Giá trị |
| --- | --- |
| Build Command | `bun install --frozen-lockfile && bun run build` |
| Start Command | `bun run start` |

Server đọc `PORT` do Render cấp và lắng nghe trên `0.0.0.0`. Không cần đặt port cố định. Khai báo các biến Firebase client (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, và tùy chọn `VITE_FIREBASE_DATABASE_ID`) trong Environment của Render để chúng có mặt khi build. Nếu dùng CARTO, thêm `VITE_CARTO_API_KEY`.

Để server truy cập Firebase Admin trên Render:

1. Thêm service account JSON vào **Secret Files**, ví dụ đặt tên `firebase-service-account.json`.
2. Đặt `FIREBASE_SERVICE_ACCOUNT_PATH=/etc/secrets/firebase-service-account.json` trong Environment.
3. Thêm `GEMINI_API_KEY` và `PIXABAY_API_KEY` nếu cần các tính năng tương ứng. Các biến `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_CACHE_TTL_MS` và `GEMINI_TIMEOUT_MS` là tùy chọn.
4. Thêm hostname Render của ứng dụng vào danh sách **Authorized domains** trong Firebase Authentication.

Service account là cần thiết để backend dùng Cloud Firestore. Nếu không tìm thấy file này, server chuyển sang Firestore in-memory: dữ liệu không bền vững qua lần khởi động lại và không được dùng cho production. Không đưa service account hoặc các khóa server vào biến `VITE_*`; các biến có tiền tố này được đóng gói vào frontend.

Nếu chủ động tách frontend và backend sang hai service, frontend phải được cấu hình gọi đúng backend cho mọi đường dẫn `/api/*`; cách deploy một Web Service ở trên không cần cấu hình riêng này.

## Bảo mật

- Không commit `.env`, Firebase service account hoặc thư mục `secrets/`.
- Không nhúng Gemini API key hoặc Pixabay API key vào frontend.
- Tất cả API nhạy cảm yêu cầu Firebase ID token.
- API AI có giới hạn request theo tài khoản.
- Firestore tách dữ liệu backend và realtime sync theo các quy tắc riêng.
- Chuyến đi phải kiểm tra chủ sở hữu hoặc thành viên trước thao tác nhạy cảm.
- Các rule trong `firestore.rules` là lớp chặn truy cập client trực tiếp vào dữ liệu backend.
- Nên lưu backup Firestore và kiểm tra biến môi trường trước production.
