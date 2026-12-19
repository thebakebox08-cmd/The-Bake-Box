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

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return '';
    const data = (await res.json()) as { display_name?: string };
    return typeof data?.display_name === 'string' ? data.display_name : '';
  } catch {
    return '';
  }
}

export interface AddressSuggestion {
  display_name: string;
  lat: number;
  lon: number;
}

export async function searchAddresses(
  query: string,
  signal?: AbortSignal
): Promise<AddressSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=in&viewbox=94.75,27.60,95.10,27.30&bounded=0&q=${encodeURIComponent(
      trimmed
    )}`;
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
    return data
      .map((item) => ({
        display_name: typeof item.display_name === 'string' ? item.display_name : '',
        lat: Number(item.lat),
        lon: Number(item.lon),
      }))
      .filter((item) => item.display_name && Number.isFinite(item.lat) && Number.isFinite(item.lon));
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
