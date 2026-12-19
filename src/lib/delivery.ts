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

export async function reverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<string> {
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
    return typeof data?.display_name === 'string' ? data.display_name : '';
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

  // Primary: Photon (fast, global with soft bias toward current map center)
  try {
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      trimmed
    )}&lat=${encodeURIComponent(biasLat)}&lon=${encodeURIComponent(
      biasLng
    )}&location_bias_scale=0.5&limit=8&lang=en`;
    const res = await fetch(photonUrl, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (res.ok) {
      const data = (await res.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            name?: string;
            street?: string;
            locality?: string;
            district?: string;
            city?: string;
            state?: string;
            country?: string;
          };
        }>;
      };
      const parsed: AddressSuggestion[] = (data.features ?? [])
        .map((f) => {
          const coords = f.geometry?.coordinates;
          if (!Array.isArray(coords) || coords.length < 2) return null;
          const [lng, lat] = coords;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          const p = f.properties ?? {};
          const title = (p.name || p.street || p.locality || p.city || '').trim();
          const subParts = [p.street, p.locality, p.district, p.city, p.state]
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0 && v.trim() !== title);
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
      if (parsed.length > 0) {
        return dedupeAndSortSuggestions(parsed, biasLat, biasLng);
      }
    }
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') return [];
  }

  // Fallback: Nominatim biased around current map center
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
    return dedupeAndSortSuggestions(parsed, biasLat, biasLng);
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
