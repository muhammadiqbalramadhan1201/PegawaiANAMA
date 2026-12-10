import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface GeofenceMapProps {
  latitude: number;
  longitude: number;
  radiusMeter: number;
  interactive?: boolean;
  onLocationChange?: (lat: number, lng: number) => void;
  heightClass?: string;
}

export const GeofenceMap: React.FC<GeofenceMapProps> = ({
  latitude,
  longitude,
  radiusMeter,
  interactive = true,
  onLocationChange,
  heightClass = 'h-64',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const validLat = Number.isFinite(latitude) && latitude !== 0 ? latitude : -6.2;
    const validLng = Number.isFinite(longitude) && longitude !== 0 ? longitude : 106.816666;

    const map = L.map(containerRef.current, {
      center: [validLat, validLng],
      zoom: 16,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'custom-geofence-pin',
      html: `<div style="width:24px;height:24px;border-radius:9999px;background:#093275;border:3px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });

    const marker = L.marker([validLat, validLng], {
      draggable: interactive,
      icon: pinIcon,
    }).addTo(map);

    const circle = L.circle([validLat, validLng], {
      radius: Math.max(10, radiusMeter || 100),
      color: '#093275',
      fillColor: '#093275',
      fillOpacity: 0.16,
      weight: 2,
    }).addTo(map);

    if (interactive && onLocationChange) {
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onLocationChange(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });
      map.on('click', (e: L.LeafletMouseEvent) => {
        onLocationChange(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      });
    }

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    setTimeout(() => map.invalidateSize(), 200);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    const circle = circleRef.current;
    if (!map || !marker || !circle) return;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

    const latLng: [number, number] = [latitude, longitude];
    marker.setLatLng(latLng);
    circle.setLatLng(latLng);
    circle.setRadius(Math.max(10, radiusMeter || 100));
    map.panTo(latLng, { animate: true });
  }, [latitude, longitude, radiusMeter]);

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      {interactive && (
        <div className="bg-slate-50 px-3 py-1.5 text-[11px] text-[#6B7280] border-t border-slate-200">
          Geser pin biru atau klik pada peta untuk menyesuaikan titik koordinat lokasi absensi.
        </div>
      )}
    </div>
  );
};
