import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Check, Crosshair, Loader2, MapPin, Search, X } from 'lucide-react';
import {
  DEFAULT_MAP_CENTER,
  parseLocationInput,
  resolveShortMapUrl,
  reverseGeocode,
  searchAddresses,
  splitAddress,
  type AddressSuggestion,
} from '../lib/delivery';

const STYLE_PRIMARY = '/api/ola-style.json';
const MAP_ZOOM = 14.8;

export interface PickedLocation {
  lat: number;
  lng: number;
  address: string;
  landmark?: string;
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
  pinLabel?: string;
  pinSublabel?: string;
  showConfirmButton?: boolean;
  showSearch?: boolean;
  searchPlaceholder?: string;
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
  pinLabel = 'Order will be delivered here',
  pinSublabel = 'Move the pin to adjust',
  showConfirmButton = true,
  showSearch = false,
  searchPlaceholder = 'Search restaurant, landmark, or street in Dibrugarh',
  onConfirm,
  onChange,
  heightClass = 'h-[420px] sm:h-[480px]',
}: LocationPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const onChangeRef = useRef(onChange);
  const geocodeTimerRef = useRef<number | null>(null);
  const geocodeAbortRef = useRef<AbortController | null>(null);
  const geocodeSeqRef = useRef(0);
  const suppressMoveEndRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchTimerRef = useRef<number | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const userCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const hasExactGpsRef = useRef(false);

  const [dragging, setDragging] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [gpsHint, setGpsHint] = useState('');
  const [gpsWarning, setGpsWarning] = useState('');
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
  const [landmark, setLandmark] = useState('');
  const landmarkInputRef = useRef<HTMLInputElement | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const gpsTimerRef = useRef<number | null>(null);
  const gpsRunRef = useRef(0);

  onChangeRef.current = onChange;

  const updateUserLocationDot = (lat: number, lng: number) => {
    const map = mapRef.current;
    if (!map) return;
    if (userMarkerRef.current) {
      userMarkerRef.current.setLngLat([lng, lat]);
      return;
    }
    const dot = document.createElement('div');
    dot.className = 'relative flex h-4 w-4 items-center justify-center';
    dot.innerHTML =
      '<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500/60"></span>' +
      '<span class="relative inline-flex h-3 w-3 rounded-full border-2 border-white bg-blue-600 shadow"></span>';
    userMarkerRef.current = new maplibregl.Marker({ element: dot })
      .setLngLat([lng, lat])
      .addTo(map);
  };

  const commitCoordsAndGeocode = (lat: number, lng: number, presetAddress?: string) => {
    const fixedLat = Number(lat.toFixed(6));
    const fixedLng = Number(lng.toFixed(6));
    setCoords({ lat: fixedLat, lng: fixedLng });

    const geocodeSeq = ++geocodeSeqRef.current;
    if (geocodeTimerRef.current) window.clearTimeout(geocodeTimerRef.current);

    if (presetAddress) {
      setAddressPreview(presetAddress);
      setGeocoding(false);
      onChangeRef.current({ lat: fixedLat, lng: fixedLng, address: presetAddress });
      return;
    }

    setGeocoding(true);
    geocodeTimerRef.current = window.setTimeout(async () => {
      const controller = new AbortController();
      geocodeAbortRef.current = controller;
      const addr = await reverseGeocode(fixedLat, fixedLng, controller.signal);
      if (controller.signal.aborted || geocodeSeq !== geocodeSeqRef.current) return;
      setAddressPreview(addr);
      setGeocoding(false);
      onChangeRef.current({ lat: fixedLat, lng: fixedLng, address: addr });
    }, 200);
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    maplibregl.setWorkerUrl(new URL(maplibreWorkerUrl, window.location.href).href);
    const map = new maplibregl.Map({
      container: el,
      style: `${window.location.origin}${STYLE_PRIMARY}`,
      center: [coords.lng, coords.lat],
      zoom: MAP_ZOOM,
      fadeDuration: 150,
      pitchWithRotate: false,
      dragRotate: false,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    mapRef.current = map;

    map.on('error', (event) => {
      console.warn('MapLibre error:', event?.error);
    });

    map.on('movestart', (event) => {
      if (event?.originalEvent) {
        if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }
        if (gpsTimerRef.current !== null) {
          window.clearTimeout(gpsTimerRef.current);
          gpsTimerRef.current = null;
        }
        gpsRunRef.current += 1;
        setLocating(false);
        setGpsError('');
        setGpsHint('');
        setGpsWarning('');
      }
      setDragging(true);
    });

    map.on('moveend', () => {
      setDragging(false);
      if (suppressMoveEndRef.current > 0) {
        suppressMoveEndRef.current -= 1;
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
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (gpsTimerRef.current !== null) {
        window.clearTimeout(gpsTimerRef.current);
        gpsTimerRef.current = null;
      }
      gpsRunRef.current += 1;
      if (geocodeTimerRef.current) window.clearTimeout(geocodeTimerRef.current);
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
      geocodeSeqRef.current += 1;
      geocodeAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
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
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    const centerRef = mapRef.current?.getCenter();
    const parsed = parseLocationInput(
      trimmed,
      centerRef ? centerRef.lat : coords.lat,
      centerRef ? centerRef.lng : coords.lng
    );
    if (parsed?.kind === 'coords') {
      setSuggestions([]);
      setSearching(false);
      setGpsError('');
      setGpsHint('');
      setGpsWarning('');
      const map = mapRef.current;
      if (map) {
        suppressMoveEndRef.current += 1;
        map.flyTo({
          center: [parsed.lng, parsed.lat],
          zoom: 17,
          speed: 1.5,
          curve: 1.2,
          essential: true,
        });
      }
      commitCoordsAndGeocode(parsed.lat, parsed.lng);
      return;
    }

    if (parsed?.kind === 'short-url') {
      setSuggestions([]);
      setSearching(true);
      const controller = new AbortController();
      searchAbortRef.current = controller;
      void resolveShortMapUrl(parsed.url, controller.signal).then((resolved) => {
        if (controller.signal.aborted) return;
        setSearching(false);
        if (!resolved) {
          setGpsError('Could not read coordinates from that Google Maps link.');
          return;
        }
        setGpsError('');
        setGpsHint('');
        setGpsWarning('');
        const map = mapRef.current;
        if (map) {
          suppressMoveEndRef.current += 1;
          map.flyTo({
            center: [resolved.lng, resolved.lat],
            zoom: 17,
            speed: 1.5,
            curve: 1.2,
            essential: true,
          });
        }
        commitCoordsAndGeocode(resolved.lat, resolved.lng);
      });
      return;
    }

    setSearching(true);
    searchTimerRef.current = window.setTimeout(async () => {
      const controller = new AbortController();
      searchAbortRef.current = controller;
      const center = mapRef.current?.getCenter();
      const anchor =
        hasExactGpsRef.current && userCoordsRef.current
          ? userCoordsRef.current
          : center
            ? { lat: center.lat, lng: center.lng }
            : coords;
      const results = await searchAddresses(trimmed, controller.signal, anchor.lat, anchor.lng);
      if (!controller.signal.aborted) {
        setSuggestions(results);
        setSearching(false);
      }
    }, 150);

    return () => {
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    };
  }, [query]);

  const handleSelectSuggestion = (item: AddressSuggestion) => {
    setSuggestions([]);
    setQuery(item.title);
    setGpsError('');
    setGpsHint('');
    setGpsWarning('');
    const map = mapRef.current;
    if (map) {
      suppressMoveEndRef.current += 1;
      map.flyTo({
        center: [item.lng, item.lat],
        zoom: 17,
        speed: 1.5,
        curve: 1.2,
        essential: true,
      });
    }
    commitCoordsAndGeocode(item.lat, item.lng, item.displayName);
  };

  const applyGpsPosition = (pos: GeolocationPosition, silent = false) => {
    const { latitude, longitude, accuracy } = pos.coords;
    userCoordsRef.current = { lat: latitude, lng: longitude };
    hasExactGpsRef.current = Number.isFinite(accuracy) && accuracy <= 35;
    setGpsError('');
    updateUserLocationDot(latitude, longitude);
    const map = mapRef.current;
    if (map) {
      suppressMoveEndRef.current += 1;
      if (silent) {
        map.jumpTo({ center: [longitude, latitude], zoom: MAP_ZOOM });
      } else {
        map.flyTo({
          center: [longitude, latitude],
          zoom: MAP_ZOOM,
          speed: 1.5,
          curve: 1.2,
          essential: true,
        });
      }
    }
    commitCoordsAndGeocode(latitude, longitude);
  };

  const stopGpsWatch = () => {
    gpsRunRef.current += 1;
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (gpsTimerRef.current !== null) {
      window.clearTimeout(gpsTimerRef.current);
      gpsTimerRef.current = null;
    }
  };

  const handleUseCurrentLocation = () => {
    setGpsError('');
    setGpsHint('');
    setGpsWarning('');
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsError('GPS requires a secure HTTPS connection. Drag the map to place your pin.');
      return;
    }
    if (!navigator.geolocation) {
      setGpsError('Location is not supported by this browser.');
      return;
    }

    stopGpsWatch();
    const runId = gpsRunRef.current;
    setLocating(true);

    let bestPos: GeolocationPosition | null = null;
    let coarsePos: GeolocationPosition | null = null;
    let appliedPos: GeolocationPosition | null = null;
    let firstApplied = false;
    let settled = false;

    const finalize = (errorMsg?: string) => {
      if (settled) return;
      settled = true;
      stopGpsWatch();
      setLocating(false);
      if (bestPos) {
        if (appliedPos !== bestPos) {
          appliedPos = bestPos;
          applyGpsPosition(bestPos, firstApplied);
        }
      } else if (coarsePos && Number.isFinite(coarsePos.coords.accuracy)) {
        const coarseAcc = Math.round(coarsePos.coords.accuracy);
        if (coarsePos.coords.accuracy <= 100) {
          const { latitude, longitude } = coarsePos.coords;
          const map = mapRef.current;
          if (map) {
            suppressMoveEndRef.current += 1;
            map.jumpTo({ center: [longitude, latitude], zoom: 15 });
          }
          commitCoordsAndGeocode(latitude, longitude);
        }
        setGpsError(
          `GPS signal too weak (±${coarseAcc}m) — drag pin to your exact gate/building`
        );
      } else {
        setGpsError(
          errorMsg ||
            'Could not get an exact GPS lock on this device. Please drag the pin to your location or paste a Google Maps link.'
        );
      }
    };

    gpsTimerRef.current = window.setTimeout(() => {
      if (runId !== gpsRunRef.current) return;
      finalize();
    }, 10000);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (settled || runId !== gpsRunRef.current) return;
        const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : Infinity;
        if (acc > 50) {
          const coarseAcc =
            coarsePos && Number.isFinite(coarsePos.coords.accuracy) ? coarsePos.coords.accuracy : Infinity;
          if (!coarsePos || acc < coarseAcc) coarsePos = pos;
          return;
        }
        const bestAcc =
          bestPos && Number.isFinite(bestPos.coords.accuracy) ? bestPos.coords.accuracy : Infinity;
        if (!bestPos || acc + 1 < bestAcc) {
          bestPos = pos;
          appliedPos = pos;
          applyGpsPosition(pos, firstApplied);
        }
        const effectiveAcc =
          bestPos && Number.isFinite(bestPos.coords.accuracy) ? bestPos.coords.accuracy : acc;
        if (Number.isFinite(effectiveAcc)) {
          setGpsHint(`±${Math.round(effectiveAcc)}m`);
          setGpsWarning(
            effectiveAcc > 100 ? 'Rough signal — drag pin to your exact gate/building' : ''
          );
        }
        if (!firstApplied) {
          firstApplied = true;
          setLocating(false);
        }
        if (acc <= 25 || effectiveAcc <= 25) {
          finalize();
        }
      },
      (err) => {
        if (settled || runId !== gpsRunRef.current) return;
        if (err.code === err.PERMISSION_DENIED) {
          bestPos = null;
          coarsePos = null;
          finalize('Location permission denied. Allow location access or drag the map manually.');
        } else if (err.code === err.POSITION_UNAVAILABLE && !bestPos) {
          finalize('GPS position unavailable right now. Please drag the map to place your pin.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  const handleConfirm = () => {
    const cleanLandmark = landmark.trim();
    if (showConfirmButton && cleanLandmark.length < 3) {
      setGpsError('Please enter your House No., Flat, or Landmark (at least 3 characters) so our rider can find you.');
      landmarkInputRef.current?.focus();
      landmarkInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setGpsError('');
    setGpsHint('');
    setGpsWarning('');
    const fullAddress = cleanLandmark
      ? addressPreview
        ? `${cleanLandmark}, ${addressPreview}`
        : cleanLandmark
      : addressPreview;
    onConfirm?.({ lat: coords.lat, lng: coords.lng, address: fullAddress, landmark: cleanLandmark });
    onChangeRef.current({ lat: coords.lat, lng: coords.lng, address: addressPreview });
    setConfirmedFlash(true);
    window.setTimeout(() => setConfirmedFlash(false), 1400);
  };

  const hasFeeInfo = typeof distanceKm === 'number' || (typeof deliveryFee === 'number' && deliveryFee > 0);

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E2D7C8] bg-[#F9F6F1] shadow-sm">
      {/* Search & Google Maps / Plus Code paste bar (Admin only) */}
      {showSearch && (
        <div className="relative border-b border-[#E2D7C8] bg-white px-3 py-2.5">
          <div className="flex items-center gap-2 rounded-full border border-[#E2D7C8] bg-[#F9F6F1] px-3 py-2 transition focus-within:border-[#6E4A3A] focus-within:bg-white">
            <Search className="h-4 w-4 shrink-0 text-[#8C6D58]" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label="Search location or paste Plus Code or Google Maps link"
              className="w-full bg-transparent text-xs text-[#442116] placeholder:text-[#9A8B7E] focus:outline-none"
            />
          {searching && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#8C6D58]" aria-hidden="true" />}
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSuggestions([]);
              }}
              aria-label="Clear search"
              className="rounded-full p-0.5 text-[#8C6D58] transition hover:bg-[#EFE8DE] hover:text-[#442116]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {suggestions.length > 0 && (
          <ul
            role="listbox"
            aria-label="Address suggestions"
            className="absolute left-0 right-0 top-full z-30 max-h-52 overflow-y-auto border-b border-t border-[#E2D7C8] bg-white shadow-lg"
          >
            {suggestions.map((item, idx) => (
              <li key={`${item.lat}-${item.lng}-${idx}`}>
                <button
                  type="button"
                  onClick={() => handleSelectSuggestion(item)}
                  className="flex w-full items-start justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-[#F9F6F1]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-[#442116]">{item.title}</span>
                    {item.subtitle && (
                      <span className="block truncate text-[11px] text-[#6B5E55]">{item.subtitle}</span>
                    )}
                  </span>
                  {typeof item.distanceKm === 'number' && (
                    <span className="shrink-0 text-[10px] font-medium tabular-nums text-[#8C6D58]">
                      {item.distanceKm.toFixed(1)} km
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        </div>
      )}

      <div className={`relative w-full overflow-hidden bg-[#EFE8DE] ${heightClass}`}>
        <div ref={containerRef} className="location-map h-full w-full" />

        {gpsHint && (
          <div
            role="status"
            className="pointer-events-none absolute left-2.5 top-2.5 z-20 inline-flex max-w-[calc(100%-4.75rem)] items-center gap-1.5 rounded-full border border-[#E2D7C8]/90 bg-[#F9F6F1]/95 px-2.5 py-1 text-[10px] font-semibold text-[#5C4A3E] shadow-md backdrop-blur-sm"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#8C6D58]" aria-hidden="true" />
            <span className="truncate">{gpsHint}</span>
          </div>
        )}

        {/* Fixed center Espresso drop pin + speech bubble */}
        <div className="pointer-events-none absolute inset-0 z-10">
          <div className="absolute bottom-1/2 left-1/2 flex -translate-x-1/2 translate-y-[3px] flex-col items-center">
          <div
            className={`relative mb-2 rounded-lg bg-[#442116] px-3 py-1.5 text-center text-[#F9F6F1] shadow-lg transition-opacity duration-150 ${
              dragging ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <p className="whitespace-nowrap text-[11px] font-bold leading-tight">{pinLabel}</p>
            {pinSublabel && (
              <p className="whitespace-nowrap text-[9px] leading-tight text-[#EFE8DE]/85">
                {pinSublabel}
              </p>
            )}
            <span
              className="absolute left-1/2 -bottom-1 h-2 w-2 -translate-x-1/2 rotate-45 bg-[#442116]"
              aria-hidden="true"
            />
          </div>
          <div
            className={`relative transition-transform duration-200 ease-out ${
              dragging ? '-translate-y-2.5 scale-105' : 'translate-y-0 scale-100'
            }`}
          >
            <MapPin
              className="block h-9 w-9 fill-[#442116] text-[#F9F6F1] drop-shadow-md"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div
              className={`absolute bottom-0 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#442116] transition-all duration-200 ease-out ${
                dragging ? 'opacity-90 scale-110' : 'opacity-40 scale-75'
              }`}
            />
          </div>
          </div>
        </div>

        {/* Floating Use current location pill button */}
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locating}
          aria-label="Use current location"
          className="absolute bottom-3 right-3 z-20 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E2D7C8]/90 bg-[#F9F6F1]/95 px-3 py-2 text-[11px] font-bold text-[#442116] shadow-md backdrop-blur-sm transition hover:bg-white disabled:opacity-70"
        >
          {locating ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{locating ? 'Locating...' : 'Use current location'}</span>
        </button>
      </div>

      {/* Attached bottom summary sheet */}
      <div className="space-y-2.5 border-t border-[#E2D7C8] bg-[#F9F6F1] p-3.5">
        {gpsError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-700">
            {gpsError}
          </p>
        )}

        {gpsWarning && (
          <p role="status" className="rounded-lg border border-[#DFD3C3] bg-[#EFE8DE] px-2.5 py-1.5 text-[11px] font-medium text-[#5C4A3E]">
            {gpsWarning}
          </p>
        )}

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {dragging || geocoding ? (
              <div className="space-y-1.5 py-0.5">
                <div className="h-3.5 w-2/3 animate-pulse rounded bg-[#E2D7C8]" />
                <div className="h-2.5 w-full animate-pulse rounded bg-[#EFE8DE]" />
              </div>
            ) : (() => {
              const split = splitAddress(addressPreview);
              return (
                <>
                  <p className="truncate text-sm font-bold leading-snug text-[#442116]">
                    {split.title || `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`}
                  </p>
                  {split.subtitle && (
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#6B5E55]">
                      {split.subtitle}
                    </p>
                  )}
                </>
              );
            })()}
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

        <input
          ref={landmarkInputRef}
          type="text"
          onFocus={() => landmarkInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
          value={landmark}
          onChange={(e) => {
            setLandmark(e.target.value);
            if (gpsError) setGpsError('');
          }}
          placeholder={showConfirmButton ? 'House No. / Flat / Landmark (required)' : 'House No. / Flat / Landmark (optional)'}
          aria-label="House number or landmark"
          className="w-full rounded-lg border border-[#DFD3C3] bg-white px-3 py-2 text-xs text-[#442116] placeholder:text-[#9A8B7E] focus:border-[#6E4A3A] focus:outline-none"
        />

        {showConfirmButton && (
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
        )}
      </div>
    </div>
  );
}
