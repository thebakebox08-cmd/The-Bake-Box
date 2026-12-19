import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Loader2, MapPin } from 'lucide-react';
import { DEFAULT_MAP_CENTER, reverseGeocode } from '../lib/delivery';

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
  onChange: (loc: PickedLocation) => void;
  heightClass?: string;
}

export function LocationPicker({
  initialLat,
  initialLng,
  fallbackLat,
  fallbackLng,
  onChange,
  heightClass = 'h-56',
}: LocationPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const onChangeRef = useRef(onChange);
  const geocodeTimerRef = useRef<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [addressPreview, setAddressPreview] = useState('');

  onChangeRef.current = onChange;

  const startLat =
    typeof initialLat === 'number' && Number.isFinite(initialLat)
      ? initialLat
      : typeof fallbackLat === 'number' && Number.isFinite(fallbackLat)
      ? fallbackLat
      : DEFAULT_MAP_CENTER.lat;
  const startLng =
    typeof initialLng === 'number' && Number.isFinite(initialLng)
      ? initialLng
      : typeof fallbackLng === 'number' && Number.isFinite(fallbackLng)
      ? fallbackLng
      : DEFAULT_MAP_CENTER.lng;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [startLat, startLng],
      zoom: 15,
      zoomControl: true,
      attributionControl: true,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const scheduleGeocode = (lat: number, lng: number) => {
      if (geocodeTimerRef.current) window.clearTimeout(geocodeTimerRef.current);
      setGeocoding(true);
      geocodeTimerRef.current = window.setTimeout(async () => {
        const addr = await reverseGeocode(lat, lng);
        setAddressPreview(addr);
        setGeocoding(false);
        onChangeRef.current({ lat, lng, address: addr });
      }, 350);
    };

    map.on('moveend', () => {
      const center = map.getCenter();
      scheduleGeocode(Number(center.lat.toFixed(6)), Number(center.lng.toFixed(6)));
    });

    // ResizeObserver + short post-mount delay so tiles render cleanly inside drawers/modals
    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(el);
    const t1 = window.setTimeout(() => map.invalidateSize(), 120);
    const t2 = window.setTimeout(() => map.invalidateSize(), 380);

    return () => {
      if (geocodeTimerRef.current) window.clearTimeout(geocodeTimerRef.current);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [startLat, startLng]);

  const handleUseCurrentLocation = () => {
    setGpsError('');
    if (!navigator.geolocation) {
      setGpsError('Location is not supported by this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setLocating(false);
        const map = mapRef.current;
        if (map) {
          map.setView([latitude, longitude], 17, { animate: true });
        } else {
          onChangeRef.current({
            lat: Number(latitude.toFixed(6)),
            lng: Number(longitude.toFixed(6)),
            address: '',
          });
        }
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Location permission denied. Drag the map to place your pin.');
        } else {
          setGpsError('Could not get your GPS location. Drag the map manually.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="space-y-2">
      <div className={`relative w-full overflow-hidden border border-[#120D0B] bg-[#EFE7DC] ${heightClass}`}>
        <div ref={containerRef} className="h-full w-full z-0" />
        {/* Fixed centered red pin */}
        <div className="pointer-events-none absolute inset-0 z-[400] flex items-center justify-center">
          <div className="-translate-y-4 drop-shadow-md">
            <MapPin className="h-8 w-8 fill-red-600 text-white" strokeWidth={1.75} aria-hidden="true" />
          </div>
        </div>
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locating}
          className="absolute bottom-2.5 right-2.5 z-[400] inline-flex items-center gap-1.5 border border-[#120D0B] bg-[#F9F6F1] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#120D0B] shadow-sm hover:bg-[#E7DDD0] disabled:opacity-60"
        >
          {locating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{locating ? 'Locating…' : 'Use Current Location'}</span>
        </button>
      </div>

      {gpsError && (
        <p className="text-[11px] font-medium text-red-700">{gpsError}</p>
      )}
      <p className="text-[11px] text-[#6B5E55] leading-snug">
        {geocoding
          ? 'Finding address for pinned location…'
          : addressPreview || 'Drag the map to place the red pin on your gate or building.'}
      </p>
    </div>
  );
}
