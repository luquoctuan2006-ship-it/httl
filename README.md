# Voyager - Bang dieu phoi du lich thong minh

Voyager la ung dung web giup nguoi dung len lich trinh, quan ly thanh vien va ngan sach, theo doi ban do va dieu phoi hoat dong du lich. Ung dung ho tro lap lich thu cong hoac bang Gemini AI, dong bo du lieu theo thoi gian thuc bang Firebase va tiep tuc luu tam khi mat ket noi.

## Nguoi dung va chuc nang

### Thanh vien chinh

- Tao, sao chep, sua, xoa va tham gia chuyen bang ma moi.
- Quan ly lich tung ngay, them/sua hoat dong va kiem tra xung dot lich.
- Lap lich bang Gemini hoac lap lich thu cong.
- Tu sap xep lich, toi uu tuyen duong va ap dung ket qua vao chuyen.
- Xem ban do truc tiep, tien do tung diem dung, duong di va du bao thoi tiet.
- Quan ly thanh vien, diem danh, ma tham gia, hanh khach va guest companion.
- Quan ly ngan sach, thu chi, hoa don, chung tu va bao cao chi phi.
- Luu du lieu tam ngoai tuyen va dong bo lai sau khi co mang.

### Hanh khach/Guest

- Mo lich trinh bang ma chuyen ma khong can tai khoan.
- Xem lich, ban do va thong tin chuyen trong che do chi xem.
- Tiep tuc xem du lieu da luu neu phien ngoai tuyen con hop le.

### Quan tri vien

- Quan ly nguoi dung va cap hoac thu hoi role admin.
- Xem va quan ly toan bo chuyen trong he thong.
- Quan ly du lieu tham chieu ve dia diem, gia ca va duong di.
- Cau hinh mo hinh AI, prompt, gioi han token va quy tac dieu phoi.
- Giam sat log, cong viec Gemini, hang doi va hoat dong he thong.

## Cong nghe

- React 19, TypeScript 7, Vite 8 va Tailwind CSS 4.
- Express 4, Helmet va express-rate-limit.
- Firebase Authentication, Firebase Admin va Cloud Firestore.
- Leaflet, OpenStreetMap/CARTO, Nominatim va OSRM.
- Google Gen AI SDK cho Gemini.
- Open-Meteo cho du bao thoi tiet.
- Pixabay cho anh bia diem den.
- Node.js test runner thong qua `tsx --test`.

## Yeu cau

- Node.js 20 tro len.
- npm hoac Bun.
- Firebase project da bat Email/Password va tao Cloud Firestore.
- Firebase service account neu server can truy cap du lieu qua Firebase Admin.
- Gemini API key de su dung tinh nang AI.
- Pixabay API key de tim anh bia tu dong.

## Cai dat va chay

1. Cai dependencies:

   ```sh
   npm install
   ```

2. Tao file moi truong tu file mau:

   ```powershell
   Copy-Item .env.example .env
   ```

   macOS/Linux:

   ```sh
   cp .env.example .env
   ```

3. Cau hinh cac bien moi truong:

   | Bien | Pham vi | Mo ta |
   | --- | --- | --- |
   | `VITE_FIREBASE_API_KEY` | Client | Firebase API key |
   | `VITE_FIREBASE_AUTH_DOMAIN` | Client | Firebase Auth domain |
   | `VITE_FIREBASE_PROJECT_ID` | Client | Firebase project ID |
   | `VITE_FIREBASE_APP_ID` | Client | Firebase application ID |
   | `VITE_FIREBASE_DATABASE_ID` | Client | Firestore database ID |
   | `VITE_CARTO_API_KEY` | Client | API key tuy chon cho tile CARTO |
   | `GEMINI_API_KEY` | Server | API key cho Gemini |
   | `GEMINI_MODEL` | Server | Mo hinh AI mac dinh |
   | `GEMINI_FALLBACK_MODEL` | Server | Mo hinh du phong |
   | `GEMINI_CACHE_TTL_MS` | Server | Thoi gian cache Gemini |
   | `GEMINI_TIMEOUT_MS` | Server | Timeout cho yeu cau Gemini |
   | `PIXABAY_API_KEY` | Server | API key tim anh bia |
   | `FIREBASE_SERVICE_ACCOUNT_PATH` | Server | Duong dan service account Firebase Admin |

   Neu cac bien Firebase client chua duoc dat, ung dung doc cau hinh mac dinh trong `firebase-applet-config.json`. Khong dat Gemini, Firebase Admin hoac Pixabay key trong bien bat dau bang `VITE_*`.

4. Bat Email/Password trong Firebase Authentication va tao Cloud Firestore.

5. Chay moi truong phat trien:

   ```sh
   npm run dev
   ```

   Ung dung mac dinh truy cap tai `http://localhost:3000`. Co the doi bang bien `PORT` hoac tham so `--port`, vi du `npm run dev -- --port 3001`.

6. Build va chay production:

   ```sh
   npm run build
   npm start
   ```

   Thu muc `dist/` la dau ra client; Express phuc vu cac file nay trong che do production.

## Cau truc du an

```text
.
├── public/                         # Tai nguyen tinh va PWA
├── scripts/                        # Cap role va migration chu so huu chuyen
├── src/
│   ├── assets/images/              # Hinh anh tinh cua ung dung
│   ├── components/
│   │   ├── admin/                  # Dashboard, nguoi dung, chuyen, AI va du lieu tham chieu
│   │   ├── auth/                   # Dang nhap va dang ky
│   │   ├── common/                 # Thanh phan dung chung
│   │   ├── dashboard/              # Dashboard, lich, workspace va ban do truc tiep
│   │   ├── guest/                  # Giao dien xem lich cho hanh khach
│   │   ├── modals/                 # Lap lich, toi uu lich, edit va dong bo
│   │   └── trips/                  # Danh sach chuyen, thanh vien va ngan sach
│   ├── hooks/                      # Auth, offline, realtime sync, persistence va canh bao
│   ├── server/
│   │   ├── errors/                 # Loi nghiep vu cua server
│   │   ├── middleware/             # Xac thuc va luu gioi han Firestore
│   │   ├── routes/                 # API trip, guest, Gemini, routing va admin
│   │   ├── services/               # Firebase, trip store, Gemini, log va system config
│   │   └── types/                  # Kieu du lieu server
│   ├── services/                   # Service client cho anh bia va realtime member
│   ├── types/                      # Kieu du lieu auth va travel
│   ├── utils/
│   │   ├── client/                 # Guest session, offline va parser Gemini
│   │   ├── route/                  # OSRM, tuyen, tien do, dia ly va thoi tiet
│   │   ├── schedule/               # Sap lich, toi uu, validator va canh bao
│   │   └── trip/                   # Chuan hoa, repository, thanh vien va ngan sach
│   ├── App.tsx                     # Dieu phoi phien va cac dashboard
│   ├── api.ts                      # Wrapper goi API
│   ├── firebase.ts                 # Khoi tao Firebase client
│   └── main.tsx                    # React entry point
├── tests/                          # Unit test va Firestore Emulator test
├── data/                           # Du lieu runtime cục bo, khong commit
├── secrets/                        # Service account cục bo, khong commit
├── dev-dist/                       # Dau ra PWA phat trien
├── server.ts                       # Express server va dang ky routes
├── firebase.json                   # Cau hinh Firebase Emulator
├── firestore.rules                 # Quy tac truy cap Firestore
├── firebase-applet-config.json     # Cau hinh Firebase client mac dinh
├── .env.example                    # Mau bien moi truong
├── package.json                    # Dependencies va scripts
├── vite.config.ts                  # Cau hinh Vite
└── README.md
```

## Kien truc luong hoat dong

1. `main.tsx` khoi tao React va Firebase client.
2. `App.tsx` dieu phoi auth session, guest session, trip persistence va dong bo thanh vien.
3. Giao dien trong `src/components/` goi API qua `src/api.ts`.
4. `server.ts` dang ky middleware va cac route trong `src/server/routes/`.
5. Firebase Admin va Firestore xu ly du lieu server; du lieu runtime client co the duoc luu ngoai tuyen.
6. Gemini, OSRM, Nominatim, Open-Meteo va Pixabay duoc goi qua cac service/tich hop phu hop.

## Scripts

| Lenh | Muc dich |
| --- | --- |
| `npm run dev` | Chay Express + Vite development |
| `npm run build` | Build client production |
| `npm start` | Chay server production va phuc vu `dist/` |
| `npm run preview` | Xem truoc build bang Vite |
| `npm run lint` | Kiem tra TypeScript bang `tsc --noEmit` |
| `npm test` | Chay toan bo unit test |
| `npm run test:emulator` | Chay test Firestore Emulator |
| `npm run set:role -- <uid> <admin\|user>` | Cap hoac thu hoi role admin |
| `npm run migrate:owner -- <uid> --dry-run` | Kiem tra migration chu so huu |

Chay unit test bang:

```sh
npm test
```

Chay test voi Firestore Emulator:

```sh
firebase emulators:exec --project demo-httl-server-tests --only firestore "npm run test:emulator"
```

## Cap quyen va migration

Cap quyen quan tri cho mot Firebase UID:

```sh
npm run set:role -- <firebase-user-uid> admin
```

Thu hoi quyen quan tri:

```sh
npm run set:role -- <firebase-user-uid> user
```

Nguoi dung can dang nhap lai sau khi thay doi role.

Xem truoc migration chu so huu cua cac chuyen cu:

```sh
npm run migrate:owner -- <owner-uid> --dry-run
```

Chi bo `--dry-run` sau khi da xac minh UID va sao luu du lieu.

## Phan cong thanh vien

| Thanh vien | Pham vi phu trach | Ma nguon chinh | Test lien quan |
| --- | --- | --- | --- |
| **TV1 - Tin Phat** | Lap lich thu cong hoac bang AI, chuyen dau ra Gemini thanh du lieu chuyen | `src/components/modals/TripPlannerModal.tsx`, `src/components/modals/trip-planner/`, `src/server/routes/gemini.ts`, `src/server/routes/geminiJobs.ts`, `src/utils/client/geminiJson.ts`, `src/utils/route/vietnamGeo.ts` | `aiGeneratedTrip.test.ts`, `tripCreationConnections.test.ts`, `geminiJson.test.ts`, `destinationPhoto.test.ts` |
| **TV2 - Pham Huy** | Tu sap lich, toi uu lich trinh, kiem tra hop le va ap dung ket qua toi uu | `src/components/modals/ScheduleOptimizeModal.tsx`, `src/components/modals/schedule-optimize/`, `src/utils/schedule/` | `applyOptimizationAndDiff.test.ts`, `scheduleAutoArranger.test.ts`, `scheduleOptimizer.test.ts`, `scheduleValidator.test.ts`, `alertDetector.test.ts` |
| **TV3 - Gia Khanh** | Ban do truc tiep, OSRM, tien do tuyen, thoi tiet va cum diem khong gian | `src/components/dashboard/LiveRouteMap.tsx`, `src/components/dashboard/live-route-map/`, `src/utils/route/`, `src/server/routes/routing.ts` | `routeProgress.test.ts`, `routeTspOptimizer.test.ts`, `weatherParser.test.ts`, `mapClusterSummary.test.ts`, `geocodingAndManualCoords.test.ts` |
| **TV4 - Quoc Tuan** | Thanh vien, ma tham gia, guest, realtime sync va xu ly xung dot dong bo | `src/components/trips/MembersView.tsx`, `src/components/guest/GuestTripView.tsx`, `src/hooks/useMemberRealtimeSync.ts`, `src/hooks/useTripActions.ts`, `src/services/memberRealtimeSync.ts`, `src/utils/trip/tripJoinHelpers.ts`, `src/utils/trip/tripSyncHelpers.ts`, `src/server/routes/tripManagement.ts`, `src/server/routes/guest.ts` | `tripJoinAndGuest.test.ts`, `tripConcurrencyAndValidation.test.ts`, `tripSyncHelpers.test.ts`, `criticalAuditFixes.test.ts` |
| **TV5 - Minh Tuan** | Ngan sach, hoa don, chung tu, giao dich, toi uu chi phi va bao cao | `src/components/trips/BudgetView.tsx`, `src/components/trips/budget/`, `src/utils/trip/budgetAlerts.ts`, `src/utils/trip/budgetOptimizer.ts`, `src/server/routes/trips.ts` | `budgetAndMembersIntegrity.test.ts`, `budgetOptimizer.test.ts`, `newFeatures.test.ts`, `tripData.test.ts` |

## Phan duoc dung chung

- `src/App.tsx`, `src/hooks/useTripPersistence.ts`, `src/hooks/useRealtimeAlertScanner.ts`: khoi tao phien, luu chuyen va theo doi ngoai tuyen.
- `src/types/travel.ts`, `src/utils/trip/normalizeTripData.ts`, `src/utils/trip/tripRepository.ts`: kieu du lieu va quy tac chuan hoa chung.
- `src/components/admin/` va cac route `adminUsers.ts`, `adminMonitoring.ts`, `adminConfig.ts`, `fleet.ts`: quan tri vien.
- `server.ts`, `src/api.ts` va `firestore.rules`: thay doi cung route hoac luong lien quan va can kiem thu lai.

## Bao mat va du lieu

- Khong commit `.env`, Firebase service account, thu muc `secrets/` va du lieu runtime trong `data/`.
- Cac API AI va admin can xac thuc va duoc gioi han request.
- Firestore rules va cac middleware server la hai lop kiem soat quyen truy cap.
- Truoc khi deploy can sao luu du lieu, kiem tra role admin, audit log va cac bien moi truong production.
