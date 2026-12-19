export const DEFAULT_MAP_CENTER: { lat: number; lng: number } = {
  lat: 27.4728,
  lng: 94.912,
};

export interface DeliveryRates {
  delivery_base_fare?: number;
  delivery_per_km_rate?: number;
  delivery_free_km?: number;
  delivery_buffer_fee?: number;
}

export interface RoadDistanceResult {
  distanceKm: number;
  estimated: boolean;
}

export function calculateDeliveryFee(distanceKm: number, rates: DeliveryRates): number {
  const safeDist = Math.max(0, Number(distanceKm) || 0);
  const freeKm = Math.max(0, Number(rates.delivery_free_km) || 0);
  const baseFare = Math.max(0, Number(rates.delivery_base_fare) || 0);
  const perKm = Math.max(0, Number(rates.delivery_per_km_rate) || 0);
  const buffer = Math.max(0, Number(rates.delivery_buffer_fee) || 0);
  const extraKm = Math.max(0, safeDist - freeKm);
  const baseFee = baseFare + extraKm * perKm;
  return Math.round(baseFee) + buffer;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function fetchRoadDistanceKm(
  bakerLat: number,
  bakerLng: number,
  custLat: number,
  custLng: number,
  timeoutMs = 5000
): Promise<RoadDistanceResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${bakerLng},${bakerLat};${custLng},${custLat}?overview=false`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`OSRM status ${res.status}`);
    const data = (await res.json()) as {
      routes?: Array<{ distance?: number }>;
    };
    const meters = data?.routes?.[0]?.distance;
    if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) {
      throw new Error('OSRM distance missing');
    }
    return {
      distanceKm: Number((meters / 1000).toFixed(2)),
      estimated: false,
    };
  } catch {
    const straight = haversineKm(bakerLat, bakerLng, custLat, custLng);
    return {
      distanceKm: Number((straight * 1.3).toFixed(2)),
      estimated: true,
    };
  } finally {
    clearTimeout(timer);
  }
}

const reverseCache = new Map<string, string>();
const searchCache = new Map<string, AddressSuggestion[]>();

export async function fetchEdgeGeo(): Promise<{ lat: number; lng: number; city: string } | null> {
  try {
    const res = await fetch('/api/geo', { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = (await res.json()) as { lat?: number | null; lng?: number | null; city?: string };
    if (typeof data.lat === 'number' && typeof data.lng === 'number' && Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
      return { lat: data.lat, lng: data.lng, city: data.city ?? '' };
    }
    return null;
  } catch {
    return null;
  }
}

function formatPhotonReverse(feature: {
  properties?: {
    name?: string;
    street?: string;
    locality?: string;
    district?: string;
    city?: string;
    state?: string;
    postcode?: string;
  };
}): string {
  const p = feature?.properties ?? {};
  const parts = [p.name, p.street, p.locality, p.district, p.city, p.state, p.postcode]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  return Array.from(new Set(parts)).join(', ');
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<string> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = reverseCache.get(key);
  if (cached) return cached;

  // Primary: proxied Photon /reverse (edge-cached 300s)
  try {
    const res = await fetch(
      `/api/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
      { headers: { Accept: 'application/json' }, signal }
    );
    if (res.ok) {
      const data = (await res.json()) as { features?: Array<{ properties?: Record<string, string> }> };
      const addr = data.features?.[0] ? formatPhotonReverse(data.features[0]) : '';
      if (addr) {
        reverseCache.set(key, addr);
        return addr;
      }
    }
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') return '';
  }

  // Fallback: Nominatim /reverse
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) return '';
    const data = (await res.json()) as { display_name?: string };
    const addr = typeof data?.display_name === 'string' ? data.display_name : '';
    if (addr) reverseCache.set(key, addr);
    return addr;
  } catch {
    return '';
  }
}

export interface AddressSuggestion {
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
  displayName: string;
}

function parsePhotonFeatures(
  features: Array<{
    geometry?: { coordinates?: [number, number] };
    properties?: {
      name?: string;
      street?: string;
      locality?: string;
      district?: string;
      city?: string;
      state?: string;
    };
  }>
): AddressSuggestion[] {
  return features
    .map((f) => {
      const coords = f.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return null;
      const [lng, lat] = coords;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const p = f.properties ?? {};
      const title = (p.name || p.street || p.locality || p.city || '').trim();
      const subParts = [p.street, p.locality, p.district, p.city, p.state].filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0 && v.trim() !== title
      );
      const subtitle = Array.from(new Set(subParts)).join(', ');
      if (!title) return null;
      return {
        lat,
        lng,
        title,
        subtitle,
        displayName: subtitle ? `${title}, ${subtitle}` : title,
      };
    })
    .filter((x): x is AddressSuggestion => Boolean(x));
}

function dedupeAndSortSuggestions(
  items: AddressSuggestion[],
  biasLat: number,
  biasLng: number
): AddressSuggestion[] {
  const unique: AddressSuggestion[] = [];
  for (const item of items) {
    const dup = unique.some((u) => haversineKm(u.lat, u.lng, item.lat, item.lng) < 0.05);
    if (!dup) unique.push(item);
  }
  unique.sort(
    (a, b) =>
      haversineKm(biasLat, biasLng, a.lat, a.lng) -
      haversineKm(biasLat, biasLng, b.lat, b.lng)
  );
  return unique.slice(0, 6);
}

export async function searchAddresses(
  query: string,
  signal?: AbortSignal,
  biasLat: number = DEFAULT_MAP_CENTER.lat,
  biasLng: number = DEFAULT_MAP_CENTER.lng
): Promise<AddressSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const cacheKey = `${trimmed.toLowerCase()}|${biasLat.toFixed(2)},${biasLng.toFixed(2)}`;
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  // Primary: proxied Photon (zoom=14, location_bias_scale=0.1, edge-cached 300s)
  try {
    const proxyUrl = `/api/search?q=${encodeURIComponent(trimmed)}&lat=${encodeURIComponent(
      biasLat
    )}&lon=${encodeURIComponent(biasLng)}`;
    const res = await fetch(proxyUrl, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (res.ok) {
      const data = (await res.json()) as { features?: Parameters<typeof parsePhotonFeatures>[0] };
      const parsed = parsePhotonFeatures(data.features ?? []);
      if (parsed.length > 0) {
        const sorted = dedupeAndSortSuggestions(parsed, biasLat, biasLng);
        searchCache.set(cacheKey, sorted);
        return sorted;
      }
    }
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') return [];
  }

  // Fallback: direct Photon with zoom=14&location_bias_scale=0.1
  try {
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      trimmed
    )}&lat=${encodeURIComponent(biasLat)}&lon=${encodeURIComponent(
      biasLng
    )}&zoom=14&location_bias_scale=0.1&limit=8&lang=en`;
    const res = await fetch(photonUrl, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (res.ok) {
      const data = (await res.json()) as { features?: Parameters<typeof parsePhotonFeatures>[0] };
      const parsed = parsePhotonFeatures(data.features ?? []);
      if (parsed.length > 0) {
        const sorted = dedupeAndSortSuggestions(parsed, biasLat, biasLng);
        searchCache.set(cacheKey, sorted);
        return sorted;
      }
    }
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') return [];
  }

  // Final fallback: Nominatim biased around biasLat/biasLng
  try {
    const viewbox = `${biasLng - 0.25},${biasLat + 0.25},${biasLng + 0.25},${biasLat - 0.25}`;
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=in&viewbox=${encodeURIComponent(
      viewbox
    )}&bounded=0&q=${encodeURIComponent(trimmed)}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      display_name?: string;
      lat?: string;
      lon?: string;
    }>;
    if (!Array.isArray(data)) return [];
    const parsed: AddressSuggestion[] = data
      .map((item) => {
        const displayName = typeof item.display_name === 'string' ? item.display_name.trim() : '';
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (!displayName || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const { title, subtitle } = splitAddress(displayName);
        return { lat, lng, title, subtitle, displayName };
      })
      .filter((x): x is AddressSuggestion => Boolean(x));
    const sorted = dedupeAndSortSuggestions(parsed, biasLat, biasLng);
    if (sorted.length > 0) searchCache.set(cacheKey, sorted);
    return sorted;
  } catch {
    return [];
  }
}

export function splitAddress(raw: string): { title: string; subtitle: string } {
  const cleaned = raw.trim();
  if (!cleaned) return { title: '', subtitle: '' };
  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) return { title: parts[0] || cleaned, subtitle: '' };
  return { title: parts[0], subtitle: parts.slice(1).join(', ') };
}

export function googleMapsLink(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}
