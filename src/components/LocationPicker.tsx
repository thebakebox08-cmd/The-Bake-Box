import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Check, Crosshair, Loader2, MapPin, Search, X } from 'lucide-react';
import {
  DEFAULT_MAP_CENTER,
  fetchEdgeGeo,
  reverseGeocode,
  searchAddresses,
  splitAddress,
  type AddressSuggestion,
} from '../lib/delivery';

const STYLE_PRIMARY = 'https://tiles.openfreemap.org/styles/liberty';
const STYLE_OSM_RASTER: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '&copy; OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm-raster', type: 'raster', source: 'osm' }],
};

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
  pinLabel?: string;
  pinSublabel?: string;
  showConfirmButton?: boolean;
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
  onConfirm,
  onChange,
  heightClass = 'h-[420px] sm:h-[480px]',
}: LocationPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const onChangeRef = useRef(onChange);
  const geocodeTimerRef = useRef<number | null>(null);
  const geocodeAbortRef = useRef<AbortController | null>(null);
  const suppressMoveEndRef = useRef(false);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchTimerRef = useRef<number | null>(null);
  const usedFallbackStyleRef = useRef(false);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const userCoordsRef = useRef<{ lat: number; lng: number } | null>(null);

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

    if (geocodeTimerRef.current) window.clearTimeout(geocodeTimerRef.current);
    geocodeAbortRef.current?.abort();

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
      if (controller.signal.aborted) return;
      setAddressPreview(addr);
      setGeocoding(false);
      onChangeRef.current({ lat: fixedLat, lng: fixedLng, address: addr });
    }, 200);
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = new maplibregl.Map({
      container: el,
      style: STYLE_PRIMARY,
      center: [coords.lng, coords.lat],
      zoom: 15,
      fadeDuration: 150,
      pitchWithRotate: false,
      dragRotate: false,
      attributionControl: { compact: true },
    });
    mapRef.current = map;

    const hasInitialPin =
      typeof initialLat === 'number' &&
      Number.isFinite(initialLat) &&
      typeof initialLng === 'number' &&
      Number.isFinite(initialLng);
    if (!hasInitialPin) {
      void fetchEdgeGeo().then((geo) => {
        if (!geo || userCoordsRef.current) return;
        userCoordsRef.current = { lat: geo.lat, lng: geo.lng };
        if (!mapRef.current) return;
        suppressMoveEndRef.current = true;
        mapRef.current.flyTo({
          center: [geo.lng, geo.lat],
          zoom: 14,
          speed: 1.5,
          curve: 1.2,
          essential: true,
        });
        commitCoordsAndGeocode(geo.lat, geo.lng);
      });
    }
    if (!hasInitialPin && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          userCoordsRef.current = { lat: latitude, lng: longitude };
          if (!mapRef.current) return;
          updateUserLocationDot(latitude, longitude);
          suppressMoveEndRef.current = true;
          mapRef.current.flyTo({
            center: [longitude, latitude],
            zoom: 16,
            speed: 1.5,
            curve: 1.2,
            essential: true,
          });
          commitCoordsAndGeocode(latitude, longitude);
        },
        () => {
          // Silently keep fallback center if permission isn't already granted
        },
        { enableHighAccuracy: false, timeout: 3000, maximumAge: 120000 }
      );
    }

    let styleReady = false;
    const switchToRasterFallback = () => {
      if (usedFallbackStyleRef.current) return;
      usedFallbackStyleRef.current = true;
      map.setStyle(STYLE_OSM_RASTER);
    };

    map.on('load', () => {
      styleReady = true;
    });

    map.on('error', (event) => {
      console.warn('MapLibre error:', event?.error);
      if (!styleReady) switchToRasterFallback();
    });

    const fallbackTimer = window.setTimeout(() => {
      if (!styleReady && !map.isStyleLoaded()) {
        switchToRasterFallback();
      }
    }, 5000);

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
      geocodeAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      window.clearTimeout(fallbackTimer);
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

    setSearching(true);
    searchTimerRef.current = window.setTimeout(async () => {
      const controller = new AbortController();
      searchAbortRef.current = controller;
      const center = mapRef.current?.getCenter();
      const biasLat = userCoordsRef.current?.lat ?? (center ? center.lat : coords.lat);
      const biasLng = userCoordsRef.current?.lng ?? (center ? center.lng : coords.lng);
      const results = await searchAddresses(trimmed, controller.signal, biasLat, biasLng);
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
    const map = mapRef.current;
    if (map) {
      suppressMoveEndRef.current = true;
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

  const applyGpsPosition = (pos: GeolocationPosition) => {
    const { latitude, longitude } = pos.coords;
    userCoordsRef.current = { lat: latitude, lng: longitude };
    setLocating(false);
    setGpsError('');
    updateUserLocationDot(latitude, longitude);
    const map = mapRef.current;
    if (map) {
      suppressMoveEndRef.current = true;
      map.flyTo({
        center: [longitude, latitude],
        zoom: 17,
        speed: 1.5,
        curve: 1.2,
        essential: true,
      });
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
    let settled = false;
    const hardTimeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      setLocating(false);
      setGpsError('Could not detect your location in time. Drag the map to place your pin.');
    }, 11000);

    const finishSuccess = (pos: GeolocationPosition) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(hardTimeout);
      applyGpsPosition(pos);
    };

    const finishError = (msg: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(hardTimeout);
      setLocating(false);
      setGpsError(msg);
    };

    navigator.geolocation.getCurrentPosition(
      finishSuccess,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          finishError('Location permission denied. Allow location access or drag the map manually.');
          return;
        }
        // Stage 2 fallback for TIMEOUT (3) or POSITION_UNAVAILABLE (2)
        navigator.geolocation.getCurrentPosition(
          finishSuccess,
          (fallbackErr) => {
            if (fallbackErr.code === fallbackErr.PERMISSION_DENIED) {
              finishError('Location permission denied. Allow location access or drag the map manually.');
            } else if (fallbackErr.code === fallbackErr.POSITION_UNAVAILABLE) {
              finishError('GPS position unavailable right now. Please drag the map to place your pin.');
            } else {
              finishError('Location request timed out. Please try again or drag the map manually.');
            }
          },
          { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 }
        );
      },
      { enableHighAccuracy: true, timeout: 4000, maximumAge: 60000 }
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
                <li key={`${item.lat}-${item.lng}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => handleSelectSuggestion(item)}
                    className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs text-[#442116] hover:bg-[#EFE8DE]/70"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6E4A3A]" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold text-[#442116]">{item.title}</span>
                      {item.subtitle && (
                        <span className="block truncate text-[11px] text-[#6B5E55]">{item.subtitle}</span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Fixed center Espresso drop pin + speech bubble */}
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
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
            className={`transition-transform duration-200 ease-out ${
              dragging ? '-translate-y-2.5 scale-105' : 'translate-y-0 scale-100'
            }`}
          >
            <MapPin
              className="h-9 w-9 fill-[#442116] text-[#F9F6F1] drop-shadow-md"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </div>
          <div
            className={`h-1.5 w-1.5 rounded-full bg-[#442116] transition-all duration-200 ease-out ${
              dragging ? 'opacity-90 scale-110' : 'opacity-40 scale-75'
            }`}
          />
        </div>

        {/* Centered floating Use current location pill button */}
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locating}
          aria-label="Use current location"
          className="absolute bottom-8 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3.5 py-2 text-[11px] font-bold text-[#442116] shadow-lg ring-1 ring-[#442116]/10 transition hover:bg-[#EFE8DE] disabled:opacity-70"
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
                    {split.title || `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`}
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
