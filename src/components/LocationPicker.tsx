import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Check, Crosshair, Loader2, MapPin, Search, X } from 'lucide-react';
import {
  DEFAULT_MAP_CENTER,
  reverseGeocode,
  searchAddresses,
  type AddressSuggestion,
} from '../lib/delivery';

const STYLE_PRIMARY = 'https://tiles.openfreemap.org/styles/positron';
const STYLE_FALLBACK = 'https://tiles.openfreemap.org/styles/liberty';

export interface PickedLocation {
  lat: number;
  lng: number;
  address: string;
}

interface LocationPickerProps {
  initialLat?: number | null;
  initialLng?: number | null;
  fallbackLat?: number | null;
  fallbackLng?: number | null;
  distanceKm?: number | null;
  deliveryFee?: number;
  calculating?: boolean;
  estimated?: boolean;
  confirmLabel?: string;
  onConfirm?: (loc: PickedLocation) => void;
  onChange: (loc: PickedLocation) => void;
  heightClass?: string;
}

export function LocationPicker({
  initialLat,
  initialLng,
  fallbackLat,
  fallbackLng,
  distanceKm,
  deliveryFee,
  calculating = false,
  estimated = false,
  confirmLabel = 'Confirm Location',
  onConfirm,
  onChange,
  heightClass = 'h-[420px] sm:h-[480px]',
}: LocationPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const onChangeRef = useRef(onChange);
  const geocodeTimerRef = useRef<number | null>(null);
  const suppressMoveEndRef = useRef(false);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchTimerRef = useRef<number | null>(null);
  const usedFallbackStyleRef = useRef(false);

  const [dragging, setDragging] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [addressPreview, setAddressPreview] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat:
      typeof initialLat === 'number' && Number.isFinite(initialLat)
        ? initialLat
        : typeof fallbackLat === 'number' && Number.isFinite(fallbackLat)
        ? fallbackLat
        : DEFAULT_MAP_CENTER.lat,
    lng:
      typeof initialLng === 'number' && Number.isFinite(initialLng)
        ? initialLng
        : typeof fallbackLng === 'number' && Number.isFinite(fallbackLng)
        ? fallbackLng
        : DEFAULT_MAP_CENTER.lng,
  });

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [confirmedFlash, setConfirmedFlash] = useState(false);

  onChangeRef.current = onChange;

  const commitCoordsAndGeocode = (lat: number, lng: number, presetAddress?: string) => {
    const fixedLat = Number(lat.toFixed(6));
    const fixedLng = Number(lng.toFixed(6));
    setCoords({ lat: fixedLat, lng: fixedLng });

    if (geocodeTimerRef.current) window.clearTimeout(geocodeTimerRef.current);

    if (presetAddress) {
      setAddressPreview(presetAddress);
      setGeocoding(false);
      onChangeRef.current({ lat: fixedLat, lng: fixedLng, address: presetAddress });
      return;
    }

    setGeocoding(true);
    geocodeTimerRef.current = window.setTimeout(async () => {
      const addr = await reverseGeocode(fixedLat, fixedLng);
      setAddressPreview(addr);
      setGeocoding(false);
      onChangeRef.current({ lat: fixedLat, lng: fixedLng, address: addr });
    }, 300);
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = new maplibregl.Map({
      container: el,
      style: STYLE_PRIMARY,
      center: [coords.lng, coords.lat],
      zoom: 15,
      attributionControl: { compact: true },
    });
    mapRef.current = map;

    map.on('error', () => {
      if (!usedFallbackStyleRef.current) {
        usedFallbackStyleRef.current = true;
        map.setStyle(STYLE_FALLBACK);
      }
    });

    map.on('movestart', () => {
      setDragging(true);
    });

    map.on('moveend', () => {
      setDragging(false);
      if (suppressMoveEndRef.current) {
        suppressMoveEndRef.current = false;
        return;
      }
      const center = map.getCenter();
      commitCoordsAndGeocode(center.lat, center.lng);
    });

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(el);
    const t1 = window.setTimeout(() => map.resize(), 120);
    const t2 = window.setTimeout(() => map.resize(), 380);

    return () => {
      if (geocodeTimerRef.current) window.clearTimeout(geocodeTimerRef.current);
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
      searchAbortRef.current?.abort();
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    searchAbortRef.current?.abort();

    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    searchTimerRef.current = window.setTimeout(async () => {
      const controller = new AbortController();
      searchAbortRef.current = controller;
      const results = await searchAddresses(trimmed, controller.signal);
      if (!controller.signal.aborted) {
        setSuggestions(results);
        setSearching(false);
      }
    }, 500);

    return () => {
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    };
  }, [query]);

  const handleSelectSuggestion = (item: AddressSuggestion) => {
    setSuggestions([]);
    setQuery(item.display_name);
    setGpsError('');
    const map = mapRef.current;
    if (map) {
      suppressMoveEndRef.current = true;
      map.flyTo({ center: [item.lon, item.lat], zoom: 17, speed: 1.4, essential: true });
    }
    commitCoordsAndGeocode(item.lat, item.lon, item.display_name);
  };

  const applyGpsPosition = (pos: GeolocationPosition) => {
    const { latitude, longitude } = pos.coords;
    setLocating(false);
    setGpsError('');
    const map = mapRef.current;
    if (map) {
      suppressMoveEndRef.current = true;
      map.flyTo({ center: [longitude, latitude], zoom: 17, speed: 1.4, essential: true });
    }
    commitCoordsAndGeocode(latitude, longitude);
  };

  const handleUseCurrentLocation = () => {
    setGpsError('');
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsError('GPS requires a secure HTTPS connection. Drag the map to place your pin.');
      return;
    }
    if (!navigator.geolocation) {
      setGpsError('Location is not supported by this browser.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      applyGpsPosition,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setLocating(false);
          setGpsError('Location permission denied. Allow location access or drag the map manually.');
          return;
        }
        // Stage 2 fallback for TIMEOUT (3) or POSITION_UNAVAILABLE (2)
        navigator.geolocation.getCurrentPosition(
          applyGpsPosition,
          (fallbackErr) => {
            setLocating(false);
            if (fallbackErr.code === fallbackErr.PERMISSION_DENIED) {
              setGpsError('Location permission denied. Allow location access or drag the map manually.');
            } else if (fallbackErr.code === fallbackErr.POSITION_UNAVAILABLE) {
              setGpsError('GPS position unavailable right now. Please drag the map to place your pin.');
            } else {
              setGpsError('Location request timed out. Please try again or drag the map manually.');
            }
          },
          { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 }
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  };

  const handleConfirm = () => {
    onConfirm?.({ lat: coords.lat, lng: coords.lng, address: addressPreview });
    onChangeRef.current({ lat: coords.lat, lng: coords.lng, address: addressPreview });
    setConfirmedFlash(true);
    window.setTimeout(() => setConfirmedFlash(false), 1400);
  };

  const hasFeeInfo = typeof distanceKm === 'number' || (typeof deliveryFee === 'number' && deliveryFee > 0);

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E2D7C8] bg-[#F9F6F1] shadow-sm">
      <div className={`relative w-full overflow-hidden bg-[#EFE8DE] ${heightClass}`}>
        <div ref={containerRef} className="h-full w-full" />

        {/* Floating frosted-glass search bar */}
        <div className="absolute inset-x-3 top-3 z-20">
          <div className="relative flex items-center rounded-xl bg-white/90 px-3 py-2 shadow-lg backdrop-blur-md">
            <Search className="mr-2 h-4 w-4 shrink-0 text-[#442116]/70" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search area, street, or landmark..."
              className="w-full bg-transparent text-xs text-[#442116] placeholder:text-[#8C6D58] focus:outline-none"
              aria-label="Search delivery location"
            />
            {searching ? (
              <Loader2 className="ml-2 h-3.5 w-3.5 shrink-0 animate-spin text-[#442116]" aria-hidden="true" />
            ) : query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSuggestions([]);
                }}
                aria-label="Clear search"
                className="ml-1 rounded-full p-0.5 text-[#8C6D58] hover:text-[#442116]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {suggestions.length > 0 && (
            <ul className="mt-1.5 max-h-48 overflow-y-auto rounded-xl bg-white/95 shadow-lg backdrop-blur-md divide-y divide-[#EFE8DE]">
              {suggestions.map((item, idx) => (
                <li key={`${item.lat}-${item.lon}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => handleSelectSuggestion(item)}
                    className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs text-[#442116] hover:bg-[#EFE8DE]/70"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6E4A3A]" aria-hidden="true" />
                    <span className="line-clamp-2">{item.display_name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Fixed center Espresso drop pin */}
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
          <div className="mb-1.5 rounded-full bg-[#442116]/90 px-2.5 py-0.5 text-[10px] font-medium tracking-wide text-[#F9F6F1] shadow">
            Drag map to place pin
          </div>
          <div
            className={`transition-transform duration-200 ease-out ${
              dragging ? '-translate-y-4 scale-105' : '-translate-y-1.5 scale-100'
            }`}
          >
            <MapPin
              className="h-9 w-9 fill-[#442116] text-[#F9F6F1] drop-shadow-md"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </div>
          <div
            className={`h-1.5 rounded-full bg-[#442116]/35 transition-all duration-200 ease-out ${
              dragging ? 'w-5 opacity-40 blur-[1px]' : 'w-3 opacity-80'
            }`}
          />
        </div>

        {/* Floating circular Use Current Location button */}
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locating}
          aria-label="Use current location"
          title="Use current location"
          className="absolute bottom-4 right-4 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#442116] shadow-lg ring-1 ring-[#442116]/10 transition hover:bg-[#EFE8DE] disabled:opacity-70"
        >
          {locating ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Attached bottom summary sheet */}
      <div className="space-y-2.5 border-t border-[#E2D7C8] bg-[#F9F6F1] p-3.5">
        {gpsError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-700">
            {gpsError}
          </p>
        )}

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8C6D58]">
              Pinned Location
            </p>
            {geocoding ? (
              <div className="mt-1 space-y-1.5">
                <div className="h-3 w-3/4 animate-pulse rounded bg-[#E2D7C8]" />
                <div className="h-2.5 w-1/2 animate-pulse rounded bg-[#EFE8DE]" />
              </div>
            ) : (
              <p className="mt-0.5 line-clamp-2 text-xs font-medium leading-snug text-[#442116]">
                {addressPreview || `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`}
              </p>
            )}
          </div>

          {hasFeeInfo && (
            <div className="shrink-0 text-right">
              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#8C6D58]">
                {typeof distanceKm === 'number'
                  ? `${distanceKm.toFixed(1)} km${estimated ? ' est.' : ''}`
                  : 'Delivery'}
              </p>
              <p className="text-sm font-extrabold tabular-nums text-[#442116]">
                {calculating ? '…' : `₹${Math.round(deliveryFee ?? 0)}`}
              </p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleConfirm}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#442116] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.1em] text-[#F9F6F1] transition hover:bg-[#5A2D1E]"
        >
          {confirmedFlash ? (
            <>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Location Confirmed</span>
            </>
          ) : (
            <span>{confirmLabel}</span>
          )}
        </button>
      </div>
    </div>
  );
}
