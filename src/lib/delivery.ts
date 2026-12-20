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

const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 100;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | undefined {
  const entry = map.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (map.size >= CACHE_MAX_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

const distanceCache = new Map<string, CacheEntry<RoadDistanceResult>>();

export async function fetchRoadDistanceKm(
  bakerLat: number,
  bakerLng: number,
  custLat: number,
  custLng: number,
  timeoutMs = 5000
): Promise<RoadDistanceResult> {
  const cacheKey = `${bakerLat.toFixed(4)},${bakerLng.toFixed(4)}->${custLat.toFixed(4)},${custLng.toFixed(4)}`;
  const cached = getCached(distanceCache, cacheKey);
  if (cached && !cached.estimated) return cached;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Primary: server-side Ola Maps Directions (shortest route)
    try {
      const apiRes = await fetch(
        `/api/distance?originLat=${encodeURIComponent(bakerLat)}&originLng=${encodeURIComponent(
          bakerLng
        )}&destLat=${encodeURIComponent(custLat)}&destLng=${encodeURIComponent(custLng)}`,
        { headers: { Accept: 'application/json' }, signal: controller.signal }
      );
      if (apiRes.ok) {
        const apiData = (await apiRes.json()) as { distanceKm?: unknown; estimated?: boolean };
        const km = Number(apiData?.distanceKm);
        if (Number.isFinite(km) && km >= 0 && !apiData?.estimated) {
          const result: RoadDistanceResult = {
            distanceKm: Number(km.toFixed(2)),
            estimated: false,
          };
          setCached(distanceCache, cacheKey, result);
          return result;
        }
      }
    } catch {
      // Fall through to OSRM
    }

    const url = `https://router.project-osrm.org/route/v1/driving/${bakerLng},${bakerLat};${custLng},${custLat}?overview=false&alternatives=true`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`OSRM status ${res.status}`);
    const data = (await res.json()) as {
      routes?: Array<{ distance?: number }>;
    };
    const validMeters = (Array.isArray(data?.routes) ? data.routes : [])
      .map((r) => r?.distance)
      .filter((m): m is number => typeof m === 'number' && Number.isFinite(m) && m >= 0);
    if (validMeters.length === 0) {
      throw new Error('OSRM distance missing');
    }
    const shortestMeters = Math.min(...validMeters);
    const result: RoadDistanceResult = {
      distanceKm: Number((shortestMeters / 1000).toFixed(2)),
      estimated: false,
    };
    setCached(distanceCache, cacheKey, result);
    return result;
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

const reverseCache = new Map<string, CacheEntry<string>>();
const searchCache = new Map<string, CacheEntry<AddressSuggestion[]>>();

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

function stripPostcode(text?: string): string {
  return (text || '')
    .replace(/,?\s*\b\d{6}\b/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/,\s*$/, '')
    .trim();
}

function formatNominatimReverse(addr?: Record<string, string>, fallback?: string): string {
  if (!addr || typeof addr !== 'object') return stripPostcode(fallback);
  const title = (
    addr.road ||
    addr.neighbourhood ||
    addr.suburb ||
    addr.residential ||
    addr.village ||
    addr.town ||
    addr.city_district ||
    ''
  ).trim();
  const area = (addr.suburb || addr.neighbourhood || addr.city_district || addr.residential || '').trim();
  const city = (addr.city || addr.town || addr.village || addr.state_district || '').trim();
  const state = (addr.state || '').trim();
  const parts = [title, area, city, state].filter(
    (v): v is string => typeof v === 'string' && v.length > 0
  );
  const formatted = Array.from(new Set(parts)).join(', ');
  return stripPostcode(formatted) || stripPostcode(fallback);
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
  const parts = [p.street, p.locality, p.district, p.city, p.state]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  if (parts.length === 0 && typeof p.name === 'string' && p.name.trim()) {
    return stripPostcode(p.name);
  }
  return stripPostcode(Array.from(new Set(parts)).join(', '));
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<string> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = getCached(reverseCache, key);
  if (cached) return cached;

  // Primary: proxied Nominatim /reverse (Photon fallback on Worker, edge-cached 300s)
  try {
    const res = await fetch(
      `/api/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
      { headers: { Accept: 'application/json' }, signal }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        source?: string;
        address?: Record<string, string>;
        display_name?: string;
        features?: Array<{ properties?: Record<string, string> }>;
      };
      const addr =
        data.source === 'ola' && data.display_name
          ? stripPostcode(data.display_name).replace(/,\s*India$/i, '').trim()
          : data.address || data.source === 'nominatim'
            ? formatNominatimReverse(data.address, data.display_name)
            : data.features?.[0]
              ? formatPhotonReverse(data.features[0])
              : '';
      if (addr) {
        setCached(reverseCache, key, addr);
        return addr;
      }
    }
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') return '';
  }

  // Fallback: direct Nominatim /reverse
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1&accept-language=en`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) return '';
    const data = (await res.json()) as {
      address?: Record<string, string>;
      display_name?: string;
    };
    const addr = formatNominatimReverse(data?.address, data?.display_name);
    if (addr) setCached(reverseCache, key, addr);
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
  distanceKm?: number;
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
    if (!dup) {
      unique.push({
        ...item,
        distanceKm: haversineKm(biasLat, biasLng, item.lat, item.lng),
      });
    }
  }
  unique.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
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
  const cached = getCached(searchCache, cacheKey);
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
      const sorted = dedupeAndSortSuggestions(parsed, biasLat, biasLng);
      setCached(searchCache, cacheKey, sorted);
      return sorted;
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
      const sorted = dedupeAndSortSuggestions(parsed, biasLat, biasLng);
      setCached(searchCache, cacheKey, sorted);
      return sorted;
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
    if (sorted.length > 0) setCached(searchCache, cacheKey, sorted);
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

export type ParsedLocationInput =
  | { kind: 'coords'; lat: number; lng: number }
  | { kind: 'short-url'; url: string }
  | null;

function validLatLng(lat: number, lng: number): { lat: number; lng: number } | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
}

const OLC_ALPHABET = '23456789CFGHJMPQRVWX';
const OLC_PAIR_RESOLUTIONS = [20.0, 1.0, 0.05, 0.0025, 0.000125];

function decodePlusCode(
  raw: string,
  refLat = DEFAULT_MAP_CENTER.lat,
  refLng = DEFAULT_MAP_CENTER.lng
): { lat: number; lng: number } | null {
  const token = raw.trim().split(/\s+/)[0]?.toUpperCase() ?? '';
  if (!token.includes('+')) return null;
  const plusIdx = token.indexOf('+');
  if (plusIdx < 2 || plusIdx > 8 || plusIdx % 2 !== 0) return null;

  let code = token;
  if (plusIdx < 8) {
    // Recover short code relative to (refLat, refLng)
    const padLen = 8 - plusIdx;
    const latVal = Math.min(90, Math.max(-90, refLat)) + 90;
    const lngVal = Math.min(180, Math.max(-180, refLng)) + 180;
    let latRem = latVal;
    let lngRem = lngVal;
    let prefix = '';
    for (let i = 0; i < padLen / 2; i++) {
      const res = OLC_PAIR_RESOLUTIONS[i];
      const latDigit = Math.min(19, Math.floor(latRem / res));
      const lngDigit = Math.min(19, Math.floor(lngRem / res));
      prefix += OLC_ALPHABET[latDigit] + OLC_ALPHABET[lngDigit];
      latRem -= latDigit * res;
      lngRem -= lngDigit * res;
    }
    code = prefix + token;
  }

  const clean = code.replace('+', '');
  if (clean.length < 8 || clean.length > 15) return null;
  for (const ch of clean) {
    if (!OLC_ALPHABET.includes(ch)) return null;
  }

  let latLo = -90;
  let lngLo = -180;
  let latRes = 20;
  let lngRes = 20;

  const pairCount = Math.min(5, Math.floor(clean.length / 2));
  for (let i = 0; i < pairCount; i++) {
    const res = OLC_PAIR_RESOLUTIONS[i];
    latLo += OLC_ALPHABET.indexOf(clean[i * 2]) * res;
    lngLo += OLC_ALPHABET.indexOf(clean[i * 2 + 1]) * res;
    latRes = res;
    lngRes = res;
  }

  for (let i = 10; i < clean.length; i++) {
    const val = OLC_ALPHABET.indexOf(clean[i]);
    latRes /= 5;
    lngRes /= 4;
    latLo += Math.floor(val / 4) * latRes;
    lngLo += (val % 4) * lngRes;
  }

  let lat = latLo + latRes / 2;
  let lng = lngLo + lngRes / 2;

  if (plusIdx < 8) {
    const range = OLC_PAIR_RESOLUTIONS[Math.floor((8 - plusIdx) / 2) - 1] ?? 1;
    if (lat - refLat > range / 2) lat -= range;
    else if (lat - refLat < -range / 2) lat += range;
    if (lng - refLng > range / 2) lng -= range;
    else if (lng - refLng < -range / 2) lng += range;
  }

  return validLatLng(lat, lng);
}

export function parseLocationInput(
  raw: string,
  refLat = DEFAULT_MAP_CENTER.lat,
  refLng = DEFAULT_MAP_CENTER.lng
): ParsedLocationInput {
  const input = raw.trim();
  if (!input) return null;

  // 1. Raw "lat, lng" or "lat lng"
  const rawMatch = input.match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (rawMatch) {
    const coords = validLatLng(Number(rawMatch[1]), Number(rawMatch[2]));
    if (coords) return { kind: 'coords', ...coords };
  }

  // 2. Google Plus Codes (full e.g. 7MVPFW86+4R or short e.g. FW86+4R Dibrugarh)
  const plusCoords = decodePlusCode(input, refLat, refLng);
  if (plusCoords) return { kind: 'coords', ...plusCoords };

  // 2. Short Google Maps share links
  if (/^https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps)\/\S+/i.test(input)) {
    return { kind: 'short-url', url: input };
  }

  // 3. Full Google Maps URLs (@lat,lng | ?q=lat,lng | ?ll=lat,lng | !3dlat!4dlng)
  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|query|center)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
  ];
  for (const re of patterns) {
    const m = input.match(re);
    if (m) {
      const coords = validLatLng(Number(m[1]), Number(m[2]));
      if (coords) return { kind: 'coords', ...coords };
    }
  }

  return null;
}

export async function resolveShortMapUrl(
  url: string,
  signal?: AbortSignal
): Promise<{ lat: number; lng: number } | null> {
  try {
    const res = await fetch(`/api/resolve-map-url?url=${encodeURIComponent(url)}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { lat?: unknown; lng?: unknown };
    return validLatLng(Number(data.lat), Number(data.lng));
  } catch {
    return null;
  }
}

export function googleMapsLink(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}
