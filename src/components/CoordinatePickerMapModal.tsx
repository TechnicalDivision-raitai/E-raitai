import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Swal from 'sweetalert2';
import {
  Check,
  Crosshair,
  Globe,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  Route,
  Signpost,
  Sun,
  Trash2,
  Undo2,
  X
} from 'lucide-react';
import { ProjectCoordinatePoint } from '../types/project';
import {
  RAI_TAI_DEFAULT_CENTER,
  calculatePolylineDistanceMeters,
  fetchOsrmRoadRoute,
  formatDistanceThai,
  parseCoordPoint,
  roundCoord
} from '../utils/mapGeometry';

export type PickerToolMode = 'startPoint' | 'endPoint' | 'signboardPoint' | 'routePath';

interface CoordinatePickerMapModalProps {
  isOpen: boolean;
  projectTitle?: string;
  initialStartPoint?: ProjectCoordinatePoint;
  initialEndPoint?: ProjectCoordinatePoint;
  initialSignboardPoint?: ProjectCoordinatePoint;
  initialRoutePath?: [number, number][];
  initialMode?: PickerToolMode;
  onClose: () => void;
  onApply: (result: {
    startPoint?: ProjectCoordinatePoint;
    endPoint?: ProjectCoordinatePoint;
    signboardPoint?: ProjectCoordinatePoint;
    routePath?: [number, number][];
  }) => void;
}

function makeEditorPin(color: string, label: string): L.DivIcon {
  return L.divIcon({
    className: 'picker-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.45);color:#fff;font-size:10px;font-weight:700;font-family:Prompt,sans-serif;">${label}</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });
}

export const CoordinatePickerMapModal: React.FC<CoordinatePickerMapModalProps> = ({
  isOpen,
  projectTitle,
  initialStartPoint,
  initialEndPoint,
  initialSignboardPoint,
  initialRoutePath,
  initialMode = 'startPoint',
  onClose,
  onApply
}) => {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<{
    satellite: L.LayerGroup;
    clarity: L.LayerGroup;
    googleHybrid: L.TileLayer;
    street: L.TileLayer;
  } | null>(null);
  const drawGroupRef = useRef<L.FeatureGroup | null>(null);

  const [mode, setMode] = useState<PickerToolMode>(initialMode);
  const modeRef = useRef<PickerToolMode>(initialMode);
  const [baseLayer, setBaseLayer] = useState<'satellite' | 'clarity' | 'google_hybrid' | 'street'>('satellite');
  const [isSnappingRoad, setIsSnappingRoad] = useState(false);

  const [startPt, setStartPt] = useState<ProjectCoordinatePoint | undefined>(initialStartPoint);
  const [endPt, setEndPt] = useState<ProjectCoordinatePoint | undefined>(initialEndPoint);
  const [signPt, setSignPt] = useState<ProjectCoordinatePoint | undefined>(initialSignboardPoint);
  const [routePts, setRoutePts] = useState<[number, number][]>(initialRoutePath || []);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setStartPt(initialStartPoint);
    setEndPt(initialEndPoint);
    setSignPt(initialSignboardPoint);
    setRoutePts(initialRoutePath || []);
  }, [isOpen, initialMode, initialStartPoint, initialEndPoint, initialSignboardPoint, initialRoutePath]);

  // Init picker Leaflet map
  useEffect(() => {
    if (!isOpen || !mapElRef.current || mapRef.current) return;

    const sCoord = parseCoordPoint(initialStartPoint);
    const eCoord = parseCoordPoint(initialEndPoint);
    const gCoord = parseCoordPoint(initialSignboardPoint);
    const center = sCoord || eCoord || gCoord || RAI_TAI_DEFAULT_CENTER;

    const map = L.map(mapElRef.current, {
      center,
      zoom: sCoord || eCoord || gCoord ? 16 : 13
    });

    const esriSat = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, attribution: '© Esri' }
    );
    const esriLabels = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, opacity: 0.9 }
    );
    const satGroup = L.layerGroup([esriSat, esriLabels]);

    const esriClarity = L.tileLayer(
      'https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, attribution: '© Esri Clarity' }
    );
    const esriClarityLabels = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, opacity: 0.9 }
    );
    const clarityGroup = L.layerGroup([esriClarity, esriClarityLabels]);

    const googleHybrid = L.tileLayer(
      'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}&hl=th',
      {
        subdomains: ['0', '1', '2', '3'],
        maxZoom: 20,
        attribution: '© Google Hybrid'
      }
    );

    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    });

    satGroup.addTo(map);
    const drawGroup = L.featureGroup().addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const lat = roundCoord(ev.latlng.lat);
      const lng = roundCoord(ev.latlng.lng);
      const activeMode = modeRef.current;

      if (activeMode === 'startPoint') {
        setStartPt(prev => ({
          lat: String(lat),
          lng: String(lng),
          note: prev?.note || ''
        }));
      } else if (activeMode === 'endPoint') {
        setEndPt(prev => ({
          lat: String(lat),
          lng: String(lng),
          note: prev?.note || ''
        }));
      } else if (activeMode === 'signboardPoint') {
        setSignPt(prev => ({
          lat: String(lat),
          lng: String(lng),
          note: prev?.note || ''
        }));
      } else if (activeMode === 'routePath') {
        setRoutePts(prev => [...prev, [lat, lng]]);
      }
    });

    mapRef.current = map;
    layersRef.current = { satellite: satGroup, clarity: clarityGroup, googleHybrid, street: osm };
    drawGroupRef.current = drawGroup;

    const t = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
      drawGroupRef.current = null;
    };
  }, [isOpen]);

  // Switch tile layer
  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers) return;

    if (baseLayer !== 'satellite' && map.hasLayer(layers.satellite)) {
      map.removeLayer(layers.satellite);
    }
    if (baseLayer !== 'clarity' && map.hasLayer(layers.clarity)) {
      map.removeLayer(layers.clarity);
    }
    if (baseLayer !== 'google_hybrid' && map.hasLayer(layers.googleHybrid)) {
      map.removeLayer(layers.googleHybrid);
    }
    if (baseLayer !== 'street' && map.hasLayer(layers.street)) {
      map.removeLayer(layers.street);
    }

    if (baseLayer === 'satellite' && !map.hasLayer(layers.satellite)) {
      layers.satellite.addTo(map);
    } else if (baseLayer === 'clarity' && !map.hasLayer(layers.clarity)) {
      layers.clarity.addTo(map);
    } else if (baseLayer === 'google_hybrid' && !map.hasLayer(layers.googleHybrid)) {
      layers.googleHybrid.addTo(map);
    } else if (baseLayer === 'street' && !map.hasLayer(layers.street)) {
      layers.street.addTo(map);
    }
  }, [baseLayer]);

  // Redraw points & polyline
  useEffect(() => {
    const group = drawGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const sCoord = parseCoordPoint(startPt);
    const eCoord = parseCoordPoint(endPt);
    const gCoord = parseCoordPoint(signPt);

    const effectiveLine =
      routePts.length >= 2
        ? routePts
        : sCoord && eCoord
        ? [sCoord, eCoord]
        : [];

    if (effectiveLine.length >= 2) {
      L.polyline(effectiveLine, {
        color: '#ffffff',
        weight: 8,
        opacity: 0.9
      }).addTo(group);
      L.polyline(effectiveLine, {
        color: '#0284c7',
        weight: 5,
        opacity: 1
      }).addTo(group);
    }

    if (routePts.length > 0) {
      routePts.forEach((pt, idx) => {
        L.circleMarker(pt, {
          radius: 4.5,
          color: '#ffffff',
          weight: 2,
          fillColor: '#0284c7',
          fillOpacity: 1
        })
          .bindTooltip(`จุดที่ ${idx + 1}`)
          .addTo(group);
      });
    }

    if (sCoord) {
      const startTooltip =
        !eCoord && routePts.length < 2
          ? 'จุดเริ่มต้น / จุดดำเนินการหลัก'
          : 'จุดเริ่มต้น';
      L.marker(sCoord, { icon: makeEditorPin('#10b981', 'เร') })
        .bindTooltip(startTooltip)
        .addTo(group);
    }
    if (eCoord) {
      L.marker(eCoord, { icon: makeEditorPin('#f43f5e', 'สุ') })
        .bindTooltip('จุดสิ้นสุด')
        .addTo(group);
    }
    if (gCoord) {
      L.marker(gCoord, { icon: makeEditorPin('#9333ea', 'ป') })
        .bindTooltip('ป้ายโครงการ')
        .addTo(group);
    }
  }, [startPt, endPt, signPt, routePts]);

  if (!isOpen) return null;

  const handleAutoSnapOsrm = async () => {
    const sCoord = parseCoordPoint(startPt);
    const eCoord = parseCoordPoint(endPt);
    if (!sCoord || !eCoord) {
      Swal.fire({
        icon: 'warning',
        title: 'กรุณาปักจุดเริ่มต้นและจุดสิ้นสุดก่อน',
        text: 'คลิกเลือก "ปักจุดเริ่มต้น" และ "ปักจุดสิ้นสุด" บนแผนที่ แล้วกดปุ่มดึงแนวถนนอีกครั้ง',
        confirmButtonColor: '#047857'
      });
      return;
    }

    setIsSnappingRoad(true);
    const res = await fetchOsrmRoadRoute(sCoord, eCoord);
    setIsSnappingRoad(false);

    if (!res) {
      Swal.fire({
        icon: 'info',
        title: 'ไม่พบแนวถนนในฐานข้อมูลอัตโนมัติ',
        text: 'เส้นทางนี้เป็นถนนซอยหรือทางลูกรัง สามารถเลือกโหมด "วาดแนวถนน" แล้วคลิกตามแนวถนนบนภาพดาวเทียมได้เลยครับ',
        confirmButtonColor: '#047857'
      });
      return;
    }

    setRoutePts(res.coords);
    if (mapRef.current && res.coords.length >= 2) {
      mapRef.current.fitBounds(L.latLngBounds(res.coords), { padding: [40, 40] });
    }
  };

  const handleCenterGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      pos => {
        const lat = roundCoord(pos.coords.latitude);
        const lng = roundCoord(pos.coords.longitude);
        mapRef.current?.setView([lat, lng], 17);
      },
      () => {
        Swal.fire({
          icon: 'info',
          title: 'ไม่สามารถเข้าถึง GPS ได้',
          text: 'กรุณาอนุญาตการเข้าถึงตำแหน่งบนเบราว์เซอร์'
        });
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const distanceMeters = calculatePolylineDistanceMeters(
    routePts.length >= 2
      ? routePts
      : parseCoordPoint(startPt) && parseCoordPoint(endPt)
      ? [parseCoordPoint(startPt)!, parseCoordPoint(endPt)!]
      : []
  );

  return (
    <div className="fixed inset-0 z-[65] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-800 to-teal-800 text-white flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold font-heading flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-300" />
              <span>ปักหมุดพิกัด & วาดแนวเส้นถนนบนแผนที่</span>
            </h3>
            {projectTitle && (
              <p className="text-xs text-emerald-100 truncate max-w-2xl">{projectTitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-emerald-200 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Toolbar */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMode('startPoint')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                mode === 'startPoint'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
              }`}
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>1. จุดเริ่มต้น / จุดดำเนินการ</span>
            </button>

            <button
              type="button"
              onClick={() => setMode('endPoint')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                mode === 'endPoint'
                  ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-rose-50'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>2. ปักจุดสิ้นสุด</span>
            </button>

            <button
              type="button"
              onClick={() => setMode('signboardPoint')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                mode === 'signboardPoint'
                  ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-purple-50'
              }`}
            >
              <Signpost className="w-3.5 h-3.5" />
              <span>3. ปักป้ายโครงการ</span>
            </button>

            <button
              type="button"
              onClick={() => setMode('routePath')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                mode === 'routePath'
                  ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-sky-50'
              }`}
            >
              <Route className="w-3.5 h-3.5" />
              <span>4. วาดแนวถนนเอง ({routePts.length} จุด)</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleAutoSnapOsrm}
              disabled={isSnappingRoad}
              className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              title="ดึงแนวโค้งตามถนนจริงอัตโนมัติระหว่างจุดเริ่มต้นและจุดสิ้นสุด (ฟรี)"
            >
              {isSnappingRoad ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Route className="w-3.5 h-3.5" />
              )}
              <span>ดึงแนวถนนอัตโนมัติ</span>
            </button>

            {routePts.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setRoutePts(prev => prev.slice(0, -1))}
                  className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  title="ลบจุดล่าสุดบนเส้นถนน"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>ย้อน 1 จุด</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRoutePts([])}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  title="ล้างเส้นแนวถนนที่วาดไว้"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>ล้างเส้น</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleCenterGps}
              className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>ตำแหน่งฉัน</span>
            </button>

            <div className="inline-flex items-center p-0.5 bg-slate-200/80 rounded-xl">
              <button
                type="button"
                onClick={() => setBaseLayer('satellite')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                  baseLayer === 'satellite'
                    ? 'bg-white text-emerald-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>ดาวเทียม</span>
              </button>
              <button
                type="button"
                onClick={() => setBaseLayer('clarity')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                  baseLayer === 'clarity'
                    ? 'bg-white text-sky-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="ภาพถ่ายดาวเทียมคัดชุดฟ้าใสไร้เมฆบัง (Esri Clarity)"
              >
                <Sun className="w-3.5 h-3.5" />
                <span>ไร้เมฆ (Clarity)</span>
              </button>
              <button
                type="button"
                onClick={() => setBaseLayer('google_hybrid')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                  baseLayer === 'google_hybrid'
                    ? 'bg-white text-indigo-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="ภาพถ่ายดาวเทียมพร้อมชื่อถนนและสถานที่จาก Google (Hybrid)"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Google (Hybrid)</span>
              </button>
              <button
                type="button"
                onClick={() => setBaseLayer('street')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                  baseLayer === 'street'
                    ? 'bg-white text-emerald-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>แผนที่ถนน</span>
              </button>
            </div>
          </div>
        </div>

        {/* Helper tip for single-point vs linear projects */}
        <div className="px-4 py-1.5 bg-emerald-50/70 border-b border-emerald-100 text-[11px] text-emerald-900">
          <span>
            <strong>คำแนะนำ:</strong> โครงการถนนปักจุด <strong>1 → 2</strong> (และกดดึง/วาดแนวถนน) · กรณี <strong>งานอาคาร หรือ ซ่อมแซมเฉพาะจุด</strong> ปักเฉพาะปุ่ม <strong>1. จุดเริ่มต้น / จุดดำเนินการ</strong> จุดเดียวได้เลย
          </span>
        </div>

        {/* Map Body */}
        <div className="relative flex-1 min-h-[380px]">
          <div ref={mapElRef} className="w-full h-[430px] sm:h-[470px] bg-slate-100" />
        </div>

        {/* Bottom Coordinates Status & Apply */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span>
              เริ่มต้น/จุดตั้ง:{' '}
              <strong className="font-mono text-emerald-700">
                {startPt?.lat ? `${startPt.lat}, ${startPt.lng}` : '-'}
              </strong>
            </span>
            <span>
              สิ้นสุด:{' '}
              <strong className="font-mono text-rose-700">
                {endPt?.lat ? `${endPt.lat}, ${endPt.lng}` : '-'}
              </strong>
            </span>
            <span>
              ป้าย:{' '}
              <strong className="font-mono text-purple-700">
                {signPt?.lat ? `${signPt.lat}, ${signPt.lng}` : '-'}
              </strong>
            </span>
            {distanceMeters > 0 && (
              <span>
                ความยาวเส้น:{' '}
                <strong className="text-sky-700 tabular-nums">
                  {formatDistanceThai(distanceMeters)}
                </strong>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={() => {
                onApply({
                  startPoint: startPt,
                  endPoint: endPt,
                  signboardPoint: signPt,
                  routePath: routePts.length >= 2 ? routePts : undefined
                });
                onClose();
              }}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>ใช้พิกัดและแนวถนนนี้</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
