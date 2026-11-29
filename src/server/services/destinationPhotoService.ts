import { lookupCoordinates, normalizeVietnameseText } from '../../utils/route/vietnamGeo';

export interface ResolveDestinationPhotoInput {
  destination?: string;
  origin?: string;
  title?: string;
  waypoints?: Array<{ name?: string }>;
  variantIndex?: number;
}

export interface DestinationPhotoResult {
  url: string;
  queryUsed: string;
  photographer?: string;
  alt?: string;
}

interface PixabayHitItem {
  id?: number;
  imageWidth?: number;
  imageHeight?: number;
  webformatWidth?: number;
  webformatHeight?: number;
  tags?: string;
  user?: string;
  largeImageURL?: string;
  webformatURL?: string;
}

interface PixabaySearchResponse {
  total?: number;
  totalHits?: number;
  hits?: PixabayHitItem[];
}

const ADMIN_PREFIX_REGEX =
  /^(?:thành phố|thanh pho|tp\.?\s*|tỉnh|tinh|thị xã|thi xa|tx\.?\s*|huyện|huyen|quận|quan|thị trấn|thi tran|tt\.?\s*|phường|phuong|xã|xa|bản|ban|thôn|thon|ấp|ap|làng|lang|khu du lịch|khu du lich|kdl\.?\s*|vườn quốc gia|vuon quoc gia|khu bảo tồn|khu bao ton)\s+/i;

/**
 * Ánh xạ các địa danh nhỏ / thắng cảnh nổi tiếng ở Việt Nam sang tỉnh / thành phố / cụm từ tiếng Anh
 * để tìm ảnh Pixabay chính xác hơn mà không cần dùng AI.
 */
const VIETNAM_LANDMARK_TO_REGION: Record<string, { province: string; englishHint?: string }> = {
  'mang den': { province: 'Kon Tum', englishHint: 'Mang Den pine forest Kon Tum Vietnam' },
  'ta dung': { province: 'Dak Nong', englishHint: 'Ta Dung lake Dak Nong Vietnam' },
  'ta xua': { province: 'Son La', englishHint: 'Ta Xua cloud mountain Vietnam' },
  'ly son': { province: 'Quang Ngai', englishHint: 'Ly Son island Quang Ngai Vietnam' },
  'dao be': { province: 'Quang Ngai', englishHint: 'Ly Son island Vietnam' },
  'vinh hy': { province: 'Ninh Thuan', englishHint: 'Vinh Hy bay Ninh Thuan Vietnam' },
  'hang rai': { province: 'Ninh Thuan', englishHint: 'Ninh Thuan coast Vietnam' },
  'binh tien': { province: 'Ninh Thuan', englishHint: 'Vinh Hy bay Ninh Thuan Vietnam' },
  'binh ba': { province: 'Khanh Hoa', englishHint: 'Cam Ranh bay Nha Trang Vietnam' },
  'binh hung': { province: 'Khanh Hoa', englishHint: 'Cam Ranh bay Nha Trang Vietnam' },
  'binh lap': { province: 'Khanh Hoa', englishHint: 'Cam Ranh Nha Trang Vietnam' },
  'cu lao cham': { province: 'Quang Nam', englishHint: 'Hoi An Cham island Vietnam' },
  'ky co': { province: 'Binh Dinh', englishHint: 'Quy Nhon beach Binh Dinh Vietnam' },
  'eo gio': { province: 'Binh Dinh', englishHint: 'Quy Nhon coast Binh Dinh Vietnam' },
  'cu lao xanh': { province: 'Binh Dinh', englishHint: 'Quy Nhon island Vietnam' },
  'ganh da dia': { province: 'Phu Yen', englishHint: 'Phu Yen coast Vietnam' },
  'bai xep': { province: 'Phu Yen', englishHint: 'Phu Yen beach Vietnam' },
  'mui dien': { province: 'Phu Yen', englishHint: 'Phu Yen sunrise coast Vietnam' },
  'pu luong': { province: 'Thanh Hoa', englishHint: 'Pu Luong rice terraces Vietnam' },
  'mu cang chai': { province: 'Yen Bai', englishHint: 'Mu Cang Chai rice terraces Vietnam' },
  'tram tau': { province: 'Yen Bai', englishHint: 'Yen Bai mountains Vietnam' },
  'dong van': { province: 'Ha Giang', englishHint: 'Ha Giang mountains Vietnam' },
  'meo vac': { province: 'Ha Giang', englishHint: 'Ha Giang pass Vietnam' },
  'ma pi leng': { province: 'Ha Giang', englishHint: 'Ma Pi Leng pass Ha Giang Vietnam' },
  'hoang su phi': { province: 'Ha Giang', englishHint: 'Ha Giang rice terraces Vietnam' },
  'du gia': { province: 'Ha Giang', englishHint: 'Ha Giang valley Vietnam' },
  'ban gioc': { province: 'Cao Bang', englishHint: 'Ban Gioc waterfall Cao Bang Vietnam' },
  'pac bo': { province: 'Cao Bang', englishHint: 'Cao Bang river mountains Vietnam' },
  'ba be': { province: 'Bac Kan', englishHint: 'Ba Be lake mountains Vietnam' },
  'trang an': { province: 'Ninh Binh', englishHint: 'Trang An Ninh Binh Vietnam' },
  'tam coc': { province: 'Ninh Binh', englishHint: 'Tam Coc Ninh Binh Vietnam' },
  'hang mua': { province: 'Ninh Binh', englishHint: 'Ninh Binh limestone mountains Vietnam' },
  'cuc phuong': { province: 'Ninh Binh', englishHint: 'Ninh Binh forest Vietnam' },
  'tam dao': { province: 'Vinh Phuc', englishHint: 'Tam Dao misty mountains Vietnam' },
  'ba vi': { province: 'Ha Noi', englishHint: 'Ba Vi forest mountains Vietnam' },
  'moc chau': { province: 'Son La', englishHint: 'Moc Chau tea hills Vietnam' },
  'mai chau': { province: 'Hoa Binh', englishHint: 'Mai Chau valley Vietnam' },
  'cat ba': { province: 'Hai Phong', englishHint: 'Cat Ba island Ha Long Vietnam' },
  'lan ha': { province: 'Hai Phong', englishHint: 'Lan Ha bay Ha Long Vietnam' },
  'co to': { province: 'Quang Ninh', englishHint: 'Co To island Quang Ninh Vietnam' },
  'quan lan': { province: 'Quang Ninh', englishHint: 'Quang Ninh island beach Vietnam' },
  'binh lieu': { province: 'Quang Ninh', englishHint: 'Quang Ninh mountain ridge Vietnam' },
  'yen tu': { province: 'Quang Ninh', englishHint: 'Yen Tu mountain pagoda Vietnam' },
  'phong nha': { province: 'Quang Binh', englishHint: 'Phong Nha cave river Vietnam' },
  'son doong': { province: 'Quang Binh', englishHint: 'Quang Binh jungle cave Vietnam' },
  'ba na': { province: 'Da Nang', englishHint: 'Ba Na Hills Da Nang Vietnam' },
  'son tra': { province: 'Da Nang', englishHint: 'Son Tra peninsula Da Nang Vietnam' },
  'lang co': { province: 'Hue', englishHint: 'Lang Co bay Hue Vietnam' },
  'bach ma': { province: 'Hue', englishHint: 'Hue forest mountains Vietnam' },
  'mui ne': { province: 'Binh Thuan', englishHint: 'Mui Ne sand dunes Vietnam' },
  'bau trang': { province: 'Binh Thuan', englishHint: 'Mui Ne white sand dunes Vietnam' },
  'phu quy': { province: 'Binh Thuan', englishHint: 'Phu Quy island Vietnam' },
  'tuyen lam': { province: 'Da Lat', englishHint: 'Tuyen Lam lake Da Lat Vietnam' },
  'langbiang': { province: 'Da Lat', englishHint: 'Da Lat pine mountains Vietnam' },
  'cau dat': { province: 'Da Lat', englishHint: 'Da Lat tea hills Vietnam' },
  'bao loc': { province: 'Lam Dong', englishHint: 'Lam Dong tea hills waterfall Vietnam' },
  'hon son': { province: 'Kien Giang', englishHint: 'Kien Giang tropical island Vietnam' },
  'nam du': { province: 'Kien Giang', englishHint: 'Nam Du island Kien Giang Vietnam' },
  'ha tien': { province: 'Kien Giang', englishHint: 'Kien Giang coast Vietnam' },
  'con dao': { province: 'Ba Ria Vung Tau', englishHint: 'Con Dao island beach Vietnam' },
  'ho tram': { province: 'Vung Tau', englishHint: 'Ho Tram Vung Tau beach Vietnam' },
  'ho coc': { province: 'Vung Tau', englishHint: 'Vung Tau beach forest Vietnam' },
  'long hai': { province: 'Vung Tau', englishHint: 'Vung Tau beach Vietnam' },
  'nam cat tien': { province: 'Dong Nai', englishHint: 'Vietnam tropical forest river' },
  'nui ba den': { province: 'Tay Ninh', englishHint: 'Tay Ninh mountain Vietnam' },
  'tra su': { province: 'An Giang', englishHint: 'Mekong Delta forest boat Vietnam' },
  'cai rang': { province: 'Can Tho', englishHint: 'Can Tho floating market Mekong Vietnam' },
  'dat mui': { province: 'Ca Mau', englishHint: 'Mekong Delta mangrove Vietnam' },
  'cat cat': { province: 'Sapa', englishHint: 'Sapa mountain village Vietnam' },
  'fansipan': { province: 'Sapa', englishHint: 'Fansipan Sapa mountains Vietnam' },
};

const VIETNAM_HUB_ENGLISH_QUERIES: Record<string, string> = {
  'ha noi': 'Hanoi Vietnam',
  'hanoi': 'Hanoi Vietnam',
  'ha long': 'Ha Long Bay Vietnam',
  'quang ninh': 'Ha Long Bay Quang Ninh Vietnam',
  'sa pa': 'Sapa Vietnam mountains',
  'sapa': 'Sapa Vietnam mountains',
  'lao cai': 'Sapa Lao Cai Vietnam',
  'ninh binh': 'Ninh Binh Vietnam',
  'hai phong': 'Cat Ba Hai Phong Vietnam',
  'ha giang': 'Ha Giang Vietnam mountains',
  'cao bang': 'Cao Bang waterfall Vietnam',
  'da nang': 'Da Nang Vietnam',
  'hoi an': 'Hoi An ancient town Vietnam',
  'hue': 'Hue Imperial City Vietnam',
  'thua thien hue': 'Hue Vietnam',
  'quang nam': 'Hoi An Quang Nam Vietnam',
  'quang binh': 'Phong Nha Quang Binh Vietnam',
  'dong hoi': 'Quang Binh beach Vietnam',
  'quy nhon': 'Quy Nhon beach Vietnam',
  'binh dinh': 'Quy Nhon Vietnam',
  'phu yen': 'Phu Yen coast Vietnam',
  'tuy hoa': 'Phu Yen Vietnam',
  'nha trang': 'Nha Trang beach Vietnam',
  'khanh hoa': 'Nha Trang Vietnam',
  'phan thiet': 'Mui Ne Phan Thiet Vietnam',
  'bình thuận': 'Mui Ne Vietnam',
  'binh thuan': 'Mui Ne Vietnam',
  'ninh thuan': 'Ninh Thuan bay Vietnam',
  'phan rang': 'Ninh Thuan Vietnam',
  'da lat': 'Da Lat pine forest Vietnam',
  'lam dong': 'Da Lat Lam Dong Vietnam',
  'buon ma thuot': 'Central Highlands waterfall Vietnam',
  'dak lak': 'Central Highlands Vietnam',
  'pleiku': 'Gia Lai Highlands Vietnam',
  'gia lai': 'Central Highlands Vietnam',
  'kon tum': 'Kon Tum Highlands Vietnam',
  'ho chi minh': 'Ho Chi Minh City Vietnam',
  'sai gon': 'Ho Chi Minh City Vietnam',
  'vung tau': 'Vung Tau beach Vietnam',
  'can tho': 'Can Tho Mekong Delta Vietnam',
  'phu quoc': 'Phu Quoc island beach Vietnam',
  'kien giang': 'Phu Quoc Kien Giang Vietnam',
  'an giang': 'Mekong Delta Vietnam',
  'chau doc': 'Mekong Delta Vietnam',
  'ben tre': 'Mekong Delta coconut river Vietnam',
  'my tho': 'Mekong Delta river Vietnam',
  'ca mau': 'Mekong Delta Vietnam',
  'tay ninh': 'Vietnam mountain landscape',
};

const KNOWN_INTERNATIONAL_KEYWORDS = new Set([
  'tokyo',
  'kyoto',
  'osaka',
  'japan',
  'seoul',
  'busan',
  'jeju',
  'korea',
  'bangkok',
  'phuket',
  'chiang mai',
  'thailand',
  'singapore',
  'bali',
  'indonesia',
  'kuala lumpur',
  'malaysia',
  'taipei',
  'taiwan',
  'paris',
  'france',
  'london',
  'swiss',
  'switzerland',
  'rome',
  'italy',
  'sydney',
  'melbourne',
  'australia',
  'new york',
  'usa',
  'dubai',
]);

const CACHE_MAX_ENTRIES = 400;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // Pixabay API yêu cầu cache kết quả tối thiểu 24 giờ
const PIXABAY_TIMEOUT_MS = 6000;
const PIXABAY_TOTAL_BUDGET_MS = 12_000;
const photoCache = new Map<string, { photos: PixabayHitItem[]; cachedAt: number }>();

function stripAdminPrefixes(segment: string): string {
  let current = segment.trim();
  for (let i = 0; i < 3; i += 1) {
    const stripped = current.replace(ADMIN_PREFIX_REGEX, '').trim();
    if (stripped === current) break;
    current = stripped;
  }
  return current;
}

function toAsciiTitleWords(text: string): string {
  return normalizeVietnameseText(text)
    .replace(/[.,/-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLikelyVietnameseInput(raw: string): boolean {
  if (!raw) return false;
  if (lookupCoordinates(raw)) return true;
  if (/[\u00C0-\u1EF9]/.test(raw)) return true;
  const norm = toAsciiTitleWords(raw);
  if (!norm) return false;
  if (norm.includes('vietnam') || norm.includes('viet nam')) return true;
  if (VIETNAM_HUB_ENGLISH_QUERIES[norm]) return true;
  for (const key of Object.keys(VIETNAM_LANDMARK_TO_REGION)) {
    if (norm.includes(key)) return true;
  }
  for (const key of Object.keys(VIETNAM_HUB_ENGLISH_QUERIES)) {
    if (norm.includes(key)) return true;
  }
  return false;
}

function isLikelyInternationalInput(raw: string): boolean {
  const norm = toAsciiTitleWords(raw);
  if (!norm) return false;
  for (const kw of KNOWN_INTERNATIONAL_KEYWORDS) {
    if (norm.includes(kw)) return true;
  }
  return false;
}

function addUniqueQuery(target: string[], rawQuery: string) {
  const cleaned = rawQuery.replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length < 3) return;
  const lower = cleaned.toLowerCase();
  if (!target.some((item) => item.toLowerCase() === lower)) {
    target.push(cleaned);
  }
}

/**
 * Xây dựng danh sách truy vấn Pixabay theo thứ tự ưu tiên từ cụ thể đến tổng quát.
 * Với địa danh nhỏ ở Việt Nam, tự động bổ sung tên tỉnh/thành phố và từ khóa tiếng Anh
 * để tăng xác suất trả về đúng phong cảnh thật.
 */
export function buildDestinationPhotoQueries(input: ResolveDestinationPhotoInput): string[] {
  const queries: string[] = [];
  const rawDestination = (input.destination || '').trim();
  const rawTitle = (input.title || '').trim();
  const waypointNames = (input.waypoints || [])
    .map((wp) => (wp?.name || '').trim())
    .filter(Boolean)
    .slice(0, 6);

  const rawSource = rawDestination || waypointNames[waypointNames.length - 1] || rawTitle || '';
  const combinedHintText = [rawDestination, rawTitle, ...waypointNames].filter(Boolean).join(' ');
  const isInternational = isLikelyInternationalInput(rawSource);
  const isVietnam = !isInternational && (isLikelyVietnameseInput(combinedHintText) || !rawSource);

  const segments = rawDestination
    .split(/[,–—>-]+/)
    .map((part) => stripAdminPrefixes(part))
    .filter((part) => part.length >= 2);

  const asciiSegments = segments
    .map((seg) => toAsciiTitleWords(seg))
    .filter((seg) => seg.length >= 2 && seg !== 'viet nam' && seg !== 'vietnam');

  const fullDestinationAscii = asciiSegments.join(' ') || toAsciiTitleWords(stripAdminPrefixes(rawDestination));

  // 1. Kiểm tra bảng ánh xạ địa danh nhỏ -> tỉnh/thành + gợi ý tiếng Anh
  for (const candidate of [fullDestinationAscii, ...asciiSegments]) {
    for (const [landmarkKey, regionInfo] of Object.entries(VIETNAM_LANDMARK_TO_REGION)) {
      if (candidate.includes(landmarkKey)) {
        if (regionInfo.englishHint) {
          addUniqueQuery(queries, regionInfo.englishHint);
        }
        const provinceAscii = toAsciiTitleWords(regionInfo.province);
        if (!candidate.includes(provinceAscii)) {
          addUniqueQuery(queries, `${candidate} ${provinceAscii} Vietnam`);
        } else {
          addUniqueQuery(queries, `${candidate} Vietnam`);
        }
        addUniqueQuery(
          queries,
          VIETNAM_HUB_ENGLISH_QUERIES[provinceAscii] || `${provinceAscii} Vietnam landscape`,
        );
      }
    }
  }

  // 2. Kiểm tra tên tỉnh / thành phố du lịch nổi tiếng
  for (const candidate of [...asciiSegments].reverse()) {
    for (const [hubKey, englishQuery] of Object.entries(VIETNAM_HUB_ENGLISH_QUERIES)) {
      if (candidate === hubKey || candidate.includes(hubKey)) {
        addUniqueQuery(queries, englishQuery);
      }
    }
  }

  // 3. Nếu người dùng nhập dạng "Địa điểm nhỏ, Tỉnh/Thành phố"
  if (asciiSegments.length >= 2) {
    const primary = asciiSegments[0];
    const provinceOrCity = asciiSegments[asciiSegments.length - 1];
    if (isVietnam) {
      addUniqueQuery(queries, `${primary} ${provinceOrCity} Vietnam`);
      addUniqueQuery(queries, `${provinceOrCity} Vietnam landscape`);
    } else {
      addUniqueQuery(queries, `${primary} ${provinceOrCity} travel`);
      addUniqueQuery(queries, `${provinceOrCity} landscape`);
    }
  } else if (asciiSegments.length === 1) {
    const single = asciiSegments[0];
    if (isVietnam) {
      addUniqueQuery(queries, `${single} Vietnam landscape`);
    } else {
      addUniqueQuery(queries, `${single} travel landscape`);
    }
  }

  // 4. Fallback từ các waypoint / điểm dừng cuối tuyến nếu tên destination quá ngắn/mơ hồ
  for (const wpName of [...waypointNames].reverse()) {
    const wpAscii = toAsciiTitleWords(stripAdminPrefixes(wpName));
    if (!wpAscii || wpAscii.length < 3) continue;
    for (const [landmarkKey, regionInfo] of Object.entries(VIETNAM_LANDMARK_TO_REGION)) {
      if (wpAscii.includes(landmarkKey)) {
        if (regionInfo.englishHint) addUniqueQuery(queries, regionInfo.englishHint);
        addUniqueQuery(
          queries,
          VIETNAM_HUB_ENGLISH_QUERIES[toAsciiTitleWords(regionInfo.province)] || `${regionInfo.province} Vietnam`,
        );
      }
    }
    for (const [hubKey, englishQuery] of Object.entries(VIETNAM_HUB_ENGLISH_QUERIES)) {
      if (wpAscii.includes(hubKey)) {
        addUniqueQuery(queries, englishQuery);
      }
    }
  }

  // 5. Fallback an toàn cuối cùng cho chuyến đi tại Việt Nam hoặc quốc tế
  if (isVietnam) {
    addUniqueQuery(queries, 'Vietnam scenic landscape travel');
  } else if (fullDestinationAscii) {
    addUniqueQuery(queries, `${fullDestinationAscii} skyline landscape`);
  }

  return queries.slice(0, 4);
}

export function isAllowedPixabayImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 500) return false;
  try {
    const parsed = new URL(raw.trim());
    const isPixabayImagePath =
      (parsed.hostname === 'pixabay.com' && parsed.pathname.startsWith('/get/')) ||
      (parsed.hostname === 'cdn.pixabay.com' && parsed.pathname.startsWith('/photo/'));
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      isPixabayImagePath
    );
  } catch {
    return false;
  }
}

function getPixabayCandidateUrl(hit: PixabayHitItem): string | undefined {
  return hit.largeImageURL || hit.webformatURL;
}

function scorePixabayPhoto(photo: PixabayHitItem): number {
  const width =
    typeof photo.imageWidth === 'number' && photo.imageWidth > 0
      ? photo.imageWidth
      : typeof photo.webformatWidth === 'number'
        ? photo.webformatWidth
        : 0;
  const height =
    typeof photo.imageHeight === 'number' && photo.imageHeight > 0
      ? photo.imageHeight
      : typeof photo.webformatHeight === 'number'
        ? photo.webformatHeight
        : 0;
  if (width <= 0 || height <= 0) return -1;
  const ratio = width / height;
  if (ratio < 1.2) return -1; // Ưu tiên ảnh ngang cho ảnh bìa banner

  let score = ratio >= 1.45 ? 10 : 5;
  if (width >= 1200) score += 3;

  const tagsLower = (photo.tags || '').toLowerCase();
  if (/(landscape|mountain|beach|bay|river|valley|city|aerial|sunset|coast|island|temple|lake|nature|vietnam|travel)/.test(tagsLower)) {
    score += 4;
  }
  if (/(portrait|selfie|face|laptop|keyboard|desk|office|food plate|coffee cup|cartoon|vector|illustration)/.test(tagsLower)) {
    score -= 6;
  }
  return score;
}

function setBoundedCache(key: string, photos: PixabayHitItem[]) {
  if (photoCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = photoCache.keys().next().value;
    if (oldestKey) photoCache.delete(oldestKey);
  }
  photoCache.set(key, { photos, cachedAt: Date.now() });
}

async function searchPixabayPhotos(query: string, apiKey: string): Promise<PixabayHitItem[]> {
  const normalizedQuery = query.trim().slice(0, 100);
  if (!normalizedQuery) return [];

  const cacheKey = normalizedQuery.toLowerCase();
  const cached = photoCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return cached.photos;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PIXABAY_TIMEOUT_MS);
  try {
    const url = new URL('https://pixabay.com/api/');
    url.searchParams.set('key', apiKey);
    url.searchParams.set('q', normalizedQuery);
    url.searchParams.set('image_type', 'photo');
    url.searchParams.set('orientation', 'horizontal');
    url.searchParams.set('safesearch', 'true');
    url.searchParams.set('per_page', '8');

    const response = await fetch(url.toString(), {
      method: 'GET',
      signal: controller.signal,
    });

    if (!response.ok) {
      // Không log URL vì Pixabay truyền API key qua query string.
      console.warn(`[Pixabay Photo] Phản hồi HTTP ${response.status} cho truy vấn "${normalizedQuery}"`);
      return [];
    }

    const payload = (await response.json()) as PixabaySearchResponse;
    const rawHits = Array.isArray(payload?.hits) ? payload.hits : [];
    const ranked = rawHits
      .map((photo) => ({ photo, score: scorePixabayPhoto(photo) }))
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.photo);

    const finalList = ranked.length > 0 ? ranked : rawHits;
    if (finalList.length > 0) {
      setBoundedCache(cacheKey, finalList);
    }
    return finalList;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[Pixabay Photo] Không thể tải ảnh cho truy vấn "${normalizedQuery}": ${message}`);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveDestinationCoverPhoto(
  input: ResolveDestinationPhotoInput,
  options?: { apiKey?: string },
): Promise<DestinationPhotoResult | null> {
  const apiKey = (options?.apiKey ?? process.env.PIXABAY_API_KEY ?? '').trim();
  if (!apiKey) {
    console.warn('[Pixabay Photo] Thiếu PIXABAY_API_KEY ở môi trường server.');
    return null;
  }

  const queries = buildDestinationPhotoQueries(input);
  if (queries.length === 0) {
    console.warn('[Pixabay Photo] Không tạo được truy vấn từ tên điểm đến.');
    return null;
  }

  const variantIndex =
    typeof input.variantIndex === 'number' && Number.isFinite(input.variantIndex) && input.variantIndex >= 0
      ? Math.floor(input.variantIndex)
      : 0;

  const deadlineMs = Date.now() + PIXABAY_TOTAL_BUDGET_MS;
  for (const query of queries) {
    if (Date.now() >= deadlineMs) break;
    const photos = await searchPixabayPhotos(query, apiKey);
    const validPhotos = photos.filter((p) => isAllowedPixabayImageUrl(getPixabayCandidateUrl(p)));
    if (validPhotos.length === 0) continue;

    const picked = validPhotos[variantIndex % validPhotos.length];
    const pickedUrl = getPixabayCandidateUrl(picked);
    if (!isAllowedPixabayImageUrl(pickedUrl)) continue;

    return {
      url: pickedUrl,
      queryUsed: query,
      ...(typeof picked.user === 'string' && picked.user.trim()
        ? { photographer: picked.user.trim().slice(0, 100) }
        : {}),
      ...(typeof picked.tags === 'string' && picked.tags.trim()
        ? { alt: picked.tags.trim().slice(0, 200) }
        : {}),
    };
  }

  console.warn(`[Pixabay Photo] Không tìm thấy ảnh phù hợp. Đã thử: ${queries.join(' | ')}`);
  return null;
}

export function clearDestinationPhotoCacheForTests() {
  photoCache.clear();
}
