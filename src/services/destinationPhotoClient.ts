import { authenticatedFetch, safeJsonResponse } from '../api';

export function getDestinationCoverImageSrc(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const isPixabayImage =
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      ((parsed.hostname === 'pixabay.com' && parsed.pathname.startsWith('/get/')) ||
        (parsed.hostname === 'cdn.pixabay.com' && parsed.pathname.startsWith('/photo/')));
    return isPixabayImage
      ? `/api/trips/cover-image?url=${encodeURIComponent(parsed.toString())}`
      : url;
  } catch {
    return url;
  }
}

export interface DestinationCoverPhotoResponse {
  url: string;
  queryUsed: string;
  photographer?: string;
  alt?: string;
}

export async function fetchDestinationCoverPhoto(params: {
  destination?: string;
  origin?: string;
  title?: string;
  variant?: number;
}): Promise<DestinationCoverPhotoResponse | null> {
  const destination = (params.destination || '').trim();
  const title = (params.title || '').trim();
  if (!destination && !title) return null;

  const query = new URLSearchParams();
  if (destination) query.set('destination', destination);
  if (params.origin?.trim()) query.set('origin', params.origin.trim());
  if (title) query.set('title', title);
  if (typeof params.variant === 'number' && Number.isFinite(params.variant) && params.variant >= 0) {
    query.set('variant', String(Math.floor(params.variant)));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  try {
    const response = await authenticatedFetch(`/api/trips/destination-photo?${query.toString()}`, {
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const payload = await safeJsonResponse(response);
    if (!payload?.success || !payload?.photo?.url) return null;
    return payload.photo as DestinationCoverPhotoResponse;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
