import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Compass,
  Edit3,
  ExternalLink,
  Eye,
  Globe,
  Image as ImageIcon,
  Layers,
  MapPin,
  Maximize2,
  Navigation,
  Route,
  Signpost,
  Sun,
  Wrench,
  X
} from 'lucide-react';
import { Project, ProjectArchiveAttachment, RepairRequest } from '../types/project';
import { formatCurrency } from '../utils/thaiDate';
import {
  RAI_TAI_DEFAULT_CENTER,
  calculatePolylineDistanceMeters,
  formatDistanceThai,
  getProjectRouteCoords,
  getStatusMapVisual,
  parseCoordPoint,
  parseNumericLatLng
} from '../utils/mapGeometry';
import { REPAIR_STATUS_META } from '../utils/repairHelpers';

type BaseLayerMode = 'satellite' | 'clarity' | 'google_hybrid' | 'street';

interface ProjectLeafletMapProps {
  projects: Project[];
  repairRequests?: RepairRequest[];
  isAdmin: boolean;
  onEditProjectRecord: (project: Project) => void;
  onOpenProjectDetail?: (project: Project) => void;
  getRouteUrl: (project: Project) => string;
  getPointUrl: (lat?: string, lng?: string) => string;
  getImageUrl: (file?: ProjectArchiveAttachment) => string;
}

type MapSelection =
  | { kind: 'project'; id: string }
  | { kind: 'repair'; id: string }
  | null;

function escapeHtml(raw?: string | null): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPinIcon(colorHex: string, labelText: string, size: number = 14): L.DivIcon {
  return L.divIcon({
    className: 'custom-leaflet-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:${colorHex};border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.45);color:#fff;font-size:9px;font-weight:700;font-family:Prompt,sans-serif;">${labelText}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
}

function createSingleSpotIcon(
  colorHex: string,
  labelText: string,
  size: number = 24,
  isBuilding: boolean = false
): L.DivIcon {
  const radius = isBuilding ? '7px' : '9999px';
  return L.divIcon({
    className: 'custom-leaflet-spot-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:${radius};background:${colorHex};border:2.5px solid #ffffff;box-shadow:0 3px 8px rgba(15,23,42,0.45),0 0 0 2px rgba(255,255,255,0.45);color:#fff;font-size:10px;font-weight:800;font-family:Prompt,sans-serif;">${labelText}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
}

function buildProjectTooltipHtml(
  project: Project,
  visual: ReturnType<typeof getStatusMapVisual>,
  roleLabel: string,
  distanceMeters: number = 0
): string {
  const locationLine = project.location
    ? `<div style="font-size:11px;color:#475569;margin-top:2px;">สถานที่: ${escapeHtml(project.location)}</div>`
    : '';
  const distanceLine =
    distanceMeters > 0
      ? ` · ความยาว <b>${escapeHtml(formatDistanceThai(distanceMeters))}</b>`
      : '';

  return `
    <div style="font-family:Sarabun,sans-serif;min-width:190px;max-width:270px;white-space:normal;">
      <div style="font-weight:700;font-size:12px;color:#065f46;display:flex;align-items:center;gap:5px;">
        <span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${visual.stroke};flex-shrink:0;"></span>
        <span>${escapeHtml(project.projectCode)} (${escapeHtml(visual.label)})</span>
      </div>
      <div style="font-size:12px;font-weight:600;color:#0f172a;margin-top:2px;line-height:1.35;">${escapeHtml(
        project.name
      )}</div>
      ${locationLine}
      <div style="font-size:11px;color:#0369a1;margin-top:3px;font-weight:600;">${escapeHtml(
        roleLabel
      )}${distanceLine}</div>
    </div>
  `;
}

function createRepairPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'custom-repair-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:9999px;background:#f59e0b;border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(15,23,42,0.4);color:#ffffff;font-size:11px;font-weight:800;">!</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });
}

export const ProjectLeafletMap: React.FC<ProjectLeafletMapProps> = ({
  projects,
  repairRequests = [],
  isAdmin,
  onEditProjectRecord,
  onOpenProjectDetail,
  getRouteUrl,
  getPointUrl,
  getImageUrl
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const baseLayersRef = useRef<{
    satellite: L.LayerGroup;
    clarity: L.LayerGroup;
    googleHybrid: L.TileLayer;
    street: L.TileLayer;
  } | null>(null);
  const featureGroupRef = useRef<L.FeatureGroup | null>(null);

  const [baseLayer, setBaseLayer] = useState<BaseLayerMode>('satellite');
  const [showSignboards, setShowSignboards] = useState<boolean>(true);
  const [showRepairs, setShowRepairs] = useState<boolean>(true);
  const [selection, setSelection] = useState<MapSelection>(null);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; title: string } | null>(null);

  const mappedProjects = useMemo(() => {
    return projects
      .map(p => {
        const rec = p.projectRecord;
        const start = parseCoordPoint(rec?.startPoint);
        const end = parseCoordPoint(rec?.endPoint);
        const signboard = parseCoordPoint(rec?.signboardPoint);
        const routeCoords = getProjectRouteCoords(rec);
        const hasAny = Boolean(start || end || signboard || routeCoords.length >= 2);
        return {
          project: p,
          start,
          end,
          signboard,
          routeCoords,
          distanceMeters: calculatePolylineDistanceMeters(routeCoords),
          hasAny
        };
      })
      .filter(item => item.hasAny);
  }, [projects]);

  const mappedRepairs = useMemo(() => {
    return repairRequests
      .map(r => {
        const coord = parseNumericLatLng(r.locationLat, r.locationLng);
        return coord ? { request: r, coord } : null;
      })
      .filter((x): x is { request: RepairRequest; coord: [number, number] } => Boolean(x));
  }, [repairRequests]);

  const selectedProjectEntry = useMemo(() => {
    if (selection?.kind !== 'project') return null;
    return mappedProjects.find(m => m.project.id === selection.id) || null;
  }, [selection, mappedProjects]);

  const selectedRepairEntry = useMemo(() => {
    if (selection?.kind !== 'repair') return null;
    return mappedRepairs.find(m => m.request.id === selection.id) || null;
  }, [selection, mappedRepairs]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: RAI_TAI_DEFAULT_CENTER,
      zoom: 13,
      zoomControl: true
    });

    const esriSatellite = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'ภาพถ่ายดาวเทียม © Esri'
      }
    );

    const esriLabels = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        opacity: 0.9
      }
    );

    const satelliteGroup = L.layerGroup([esriSatellite, esriLabels]);

    const esriClarity = L.tileLayer(
      'https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'ภาพถ่ายดาวเทียมไร้เมฆ © Esri Clarity'
      }
    );

    const esriClarityLabels = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        opacity: 0.9
      }
    );

    const clarityGroup = L.layerGroup([esriClarity, esriClarityLabels]);

    const googleHybrid = L.tileLayer(
      'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}&hl=th',
      {
        subdomains: ['0', '1', '2', '3'],
        maxZoom: 20,
        attribution: 'ภาพถ่ายดาวเทียม © Google Hybrid'
      }
    );

    const osmStreet = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    });

    satelliteGroup.addTo(map);

    const featureGroup = L.featureGroup().addTo(map);

    mapInstanceRef.current = map;
    baseLayersRef.current = {
      satellite: satelliteGroup,
      clarity: clarityGroup,
      googleHybrid,
      street: osmStreet
    };
    featureGroupRef.current = featureGroup;

    // Ensure proper tile sizing after lazy mount
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapInstanceRef.current = null;
      baseLayersRef.current = null;
      featureGroupRef.current = null;
    };
  }, []);

  // Switch Base Layer (Satellite / Esri Clarity / Google Hybrid / Street)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layers = baseLayersRef.current;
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

  const fitMapToAll = () => {
    const map = mapInstanceRef.current;
    const group = featureGroupRef.current;
    if (!map || !group) return;
    const bounds = group.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    } else {
      map.setView(RAI_TAI_DEFAULT_CENTER, 13);
    }
  };

  // Draw projects, roads, signboards, and repair markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = featureGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    mappedProjects.forEach(item => {
      const { project, start, end, signboard, routeCoords, distanceMeters } = item;
      const visual = getStatusMapVisual(project.status);
      const isSelected = selection?.kind === 'project' && selection.id === project.id;

      const isLinearRoute = routeCoords.length >= 2;
      const isBuilding = (project.projectCode || '').trim().startsWith('อ.');

      if (isLinearRoute) {
        // White casing outline so roads stand out clearly over satellite imagery
        const casing = L.polyline(routeCoords, {
          color: isSelected ? '#fef08a' : '#ffffff',
          weight: isSelected ? 10 : 7,
          opacity: 0.92,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(group);

        const roadLine = L.polyline(routeCoords, {
          color: visual.stroke,
          weight: isSelected ? 6 : 4.5,
          opacity: 1,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(group);

        roadLine.bindTooltip(
          buildProjectTooltipHtml(project, visual, 'แนวสายทางโครงการ', distanceMeters),
          { sticky: true, direction: 'top', opacity: 0.97 }
        );

        const onSelect = () => setSelection({ kind: 'project', id: project.id });
        casing.on('click', onSelect);
        roadLine.on('click', onSelect);
      }

      if (start) {
        const singleSpotLabel = isBuilding
          ? 'ที่ตั้งโครงการก่อสร้างอาคาร/สิ่งปลูกสร้าง (พิกัดจุดเดียว)'
          : 'จุดดำเนินการ / ซ่อมแซมเฉพาะจุด (พิกัดจุดเดียว)';
        const startMarker = L.marker(start, {
          icon: !isLinearRoute
            ? createSingleSpotIcon(visual.stroke, isBuilding ? 'อ' : 'จุด', isSelected ? 28 : 24, isBuilding)
            : createPinIcon('#10b981', 'เร', isSelected ? 22 : 18)
        }).addTo(group);
        startMarker.bindTooltip(
          buildProjectTooltipHtml(
            project,
            visual,
            !isLinearRoute ? singleSpotLabel : 'จุดเริ่มต้นโครงการ',
            isLinearRoute ? distanceMeters : 0
          ),
          { direction: 'top', opacity: 0.97 }
        );
        startMarker.on('click', () => setSelection({ kind: 'project', id: project.id }));
      }

      if (end) {
        const singleEndLabel = isBuilding
          ? 'ที่ตั้งโครงการก่อสร้างอาคาร/สิ่งปลูกสร้าง (พิกัดจุดเดียว)'
          : 'จุดดำเนินการ / ซ่อมแซมเฉพาะจุด (พิกัดจุดเดียว)';
        const endMarker = L.marker(end, {
          icon: !isLinearRoute
            ? createSingleSpotIcon(visual.stroke, isBuilding ? 'อ' : 'จุด', isSelected ? 28 : 24, isBuilding)
            : createPinIcon('#f43f5e', 'สุ', isSelected ? 22 : 18)
        }).addTo(group);
        endMarker.bindTooltip(
          buildProjectTooltipHtml(
            project,
            visual,
            !isLinearRoute ? singleEndLabel : 'จุดสิ้นสุดโครงการ',
            isLinearRoute ? distanceMeters : 0
          ),
          { direction: 'top', opacity: 0.97 }
        );
        endMarker.on('click', () => setSelection({ kind: 'project', id: project.id }));
      }

      if (showSignboards && signboard) {
        const signMarker = L.marker(signboard, {
          icon: createPinIcon('#9333ea', 'ป', isSelected ? 22 : 18)
        }).addTo(group);
        signMarker.bindTooltip(
          buildProjectTooltipHtml(project, visual, 'จุดติดตั้งป้ายแสดงโครงการ', 0),
          { direction: 'top', opacity: 0.97 }
        );
        signMarker.on('click', () => setSelection({ kind: 'project', id: project.id }));
      }
    });

    if (showRepairs) {
      mappedRepairs.forEach(({ request, coord }) => {
        const marker = L.marker(coord, { icon: createRepairPinIcon() }).addTo(group);
        const statusMeta = REPAIR_STATUS_META[request.status] || REPAIR_STATUS_META.received;
        marker.bindTooltip(
          `<div style="font-family:Sarabun,sans-serif;">
            <div style="font-weight:700;font-size:12px;color:#b45309;">แจ้งซ่อม ${request.requestCode} (${statusMeta.label})</div>
            <div style="font-size:12px;color:#0f172a;">${request.roadName || request.subject}</div>
          </div>`,
          { direction: 'top' }
        );
        marker.on('click', () => setSelection({ kind: 'repair', id: request.id }));
      });
    }
  }, [mappedProjects, mappedRepairs, showSignboards, showRepairs, selection]);

  // Fit bounds when dataset changes
  useEffect(() => {
    fitMapToAll();
  }, [mappedProjects.length, mappedRepairs.length, showRepairs]);

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
      {/* Map Toolbar */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Layer Switcher */}
          <div className="inline-flex flex-wrap items-center p-1 bg-slate-200/80 rounded-xl gap-0.5">
            <button
              type="button"
              onClick={() => setBaseLayer('satellite')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
                baseLayer === 'satellite'
                  ? 'bg-white text-emerald-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="ภาพถ่ายดาวเทียมชุดล่าสุด (Esri World Imagery)"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>ดาวเทียม</span>
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('clarity')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
                baseLayer === 'clarity'
                  ? 'bg-white text-sky-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="ภาพถ่ายดาวเทียมคัดชุดฟ้าใสไร้เมฆบัง (Esri Clarity)"
            >
              <Sun className="w-3.5 h-3.5" />
              <span>ดาวเทียมไร้เมฆ (Clarity)</span>
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('google_hybrid')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
                baseLayer === 'google_hybrid'
                  ? 'bg-white text-indigo-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="ภาพถ่ายดาวเทียมพร้อมชื่อถนนและสถานที่จาก Google (Hybrid)"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Google ดาวเทียม (Hybrid)</span>
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('street')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
                baseLayer === 'street'
                  ? 'bg-white text-emerald-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="แผนที่ลายเส้นถนน (OpenStreetMap)"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>แผนที่ถนน</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowSignboards(prev => !prev)}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1.5 ${
              showSignboards
                ? 'bg-purple-50 text-purple-800 border-purple-300'
                : 'bg-white text-slate-500 border-slate-300'
            }`}
          >
            <Signpost className="w-3.5 h-3.5" />
            <span>จุดป้ายโครงการ</span>
          </button>

          {mappedRepairs.length > 0 && (
            <button
              type="button"
              onClick={() => setShowRepairs(prev => !prev)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                showRepairs
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : 'bg-white text-slate-500 border-slate-300'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>จุดแจ้งซ่อม ({mappedRepairs.length})</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span>
            แสดงสายทางที่มีพิกัด <strong className="text-emerald-800 tabular-nums">{mappedProjects.length}</strong> / {projects.length} โครงการ
          </span>
          <button
            type="button"
            onClick={fitMapToAll}
            className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold inline-flex items-center gap-1 transition cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>ซูมดูทั้งหมด</span>
          </button>
        </div>
      </div>

      {/* Map + Inspector Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Map Canvas */}
        <div className={`${selection ? 'lg:col-span-8' : 'lg:col-span-12'} relative`}>
          <div
            ref={mapContainerRef}
            className="w-full h-[460px] sm:h-[540px] bg-slate-100 relative z-0"
          />

          {/* Compact Status Legend Overlay */}
          <div className="px-4 py-2.5 bg-white/95 border-t border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-700">
            <span className="font-bold text-slate-800">คำอธิบายสี/สัญลักษณ์:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-1.5 rounded-full bg-emerald-500 inline-block" />
              <span>แล้วเสร็จ/ตรวจรับแล้ว</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-1.5 rounded-full bg-sky-500 inline-block" />
              <span>กำลังดำเนินงาน/ส่งมอบแล้ว</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-1.5 rounded-full bg-amber-500 inline-block" />
              <span>เตรียมการ/รอเข้าทำงาน</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-1.5 rounded-full bg-rose-500 inline-block" />
              <span>เกินกำหนดสัญญา</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1 py-0.2 rounded bg-emerald-600 text-white text-[9px] font-bold">อ / จุด</span>
              <span>งานอาคาร/ซ่อมเฉพาะจุด</span>
            </span>
            <span className="text-slate-400">· ชี้เมาส์หรือคลิกเพื่อดูข้อมูลและนำทาง Google Maps</span>
          </div>
        </div>

        {/* Selected Project / Repair Inspector Drawer */}
        {selectedProjectEntry && (
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white p-4 sm:p-5 flex flex-col justify-between space-y-4 max-h-[590px] overflow-y-auto">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="text-xs font-mono font-bold text-emerald-800">
                    {selectedProjectEntry.project.projectCode} · ปีงบ {selectedProjectEntry.project.fiscalYear}
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                    {selectedProjectEntry.project.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelection(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                  title="ปิดรายละเอียด"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`px-2 py-0.5 rounded-md font-bold border ${
                    getStatusMapVisual(selectedProjectEntry.project.status).badgeClass
                  }`}
                >
                  {getStatusMapVisual(selectedProjectEntry.project.status).label}
                </span>
                {selectedProjectEntry.routeCoords.length < 2 && (
                  <span className="px-2 py-0.5 rounded-md font-semibold bg-teal-50 text-teal-800 border border-teal-200">
                    {(selectedProjectEntry.project.projectCode || '').trim().startsWith('อ.')
                      ? 'งานอาคาร/สิ่งปลูกสร้าง'
                      : 'พิกัดจุดเดียว / ซ่อมเฉพาะจุด'}
                  </span>
                )}
                <span className="text-slate-600">{selectedProjectEntry.project.budgetCategory}</span>
              </div>

              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/80 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">สถานที่:</span>
                  <span className="font-semibold text-slate-800 text-right">
                    {selectedProjectEntry.project.location || '-'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">งบประมาณ:</span>
                  <span className="font-bold text-emerald-800 tabular-nums">
                    {formatCurrency(
                      selectedProjectEntry.project.contractAmount ||
                        selectedProjectEntry.project.approvedBudget
                    )}{' '}
                    บ.
                  </span>
                </div>
                {selectedProjectEntry.distanceMeters > 0 && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">ความยาวแนวเส้นทาง:</span>
                    <span className="font-bold text-sky-700 tabular-nums inline-flex items-center gap-1">
                      <Route className="w-3.5 h-3.5" />
                      {formatDistanceThai(selectedProjectEntry.distanceMeters)}
                    </span>
                  </div>
                )}
              </div>

              {/* Coordinates summary */}
              <div className="space-y-2 text-xs">
                {selectedProjectEntry.project.projectRecord?.startPoint?.lat && (
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-emerald-900">
                        {selectedProjectEntry.routeCoords.length < 2
                          ? (selectedProjectEntry.project.projectCode || '').trim().startsWith('อ.')
                            ? 'ที่ตั้งโครงการก่อสร้างอาคาร'
                            : 'พิกัดจุดดำเนินการ (เฉพาะจุด)'
                          : 'จุดเริ่มต้น'}
                      </div>
                      <div className="font-mono text-[11px] text-emerald-800">
                        {selectedProjectEntry.project.projectRecord.startPoint.lat},{' '}
                        {selectedProjectEntry.project.projectRecord.startPoint.lng}
                      </div>
                      {selectedProjectEntry.project.projectRecord.startPoint.note && (
                        <div className="text-[11px] text-slate-600 truncate">
                          {selectedProjectEntry.project.projectRecord.startPoint.note}
                        </div>
                      )}
                    </div>
                    <a
                      href={getPointUrl(
                        selectedProjectEntry.project.projectRecord.startPoint.lat,
                        selectedProjectEntry.project.projectRecord.startPoint.lng
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>นำทาง</span>
                    </a>
                  </div>
                )}

                {selectedProjectEntry.project.projectRecord?.endPoint?.lat && (
                  <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-rose-900">
                        {selectedProjectEntry.routeCoords.length < 2
                          ? 'พิกัดจุดดำเนินการ (เฉพาะจุด)'
                          : 'จุดสิ้นสุด'}
                      </div>
                      <div className="font-mono text-[11px] text-rose-800">
                        {selectedProjectEntry.project.projectRecord.endPoint.lat},{' '}
                        {selectedProjectEntry.project.projectRecord.endPoint.lng}
                      </div>
                      {selectedProjectEntry.project.projectRecord.endPoint.note && (
                        <div className="text-[11px] text-slate-600 truncate">
                          {selectedProjectEntry.project.projectRecord.endPoint.note}
                        </div>
                      )}
                    </div>
                    <a
                      href={getPointUrl(
                        selectedProjectEntry.project.projectRecord.endPoint.lat,
                        selectedProjectEntry.project.projectRecord.endPoint.lng
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>นำทาง</span>
                    </a>
                  </div>
                )}

                {selectedProjectEntry.project.projectRecord?.signboardPoint?.lat && (
                  <div className="p-2.5 rounded-xl bg-purple-50/70 border border-purple-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-purple-900">จุดติดตั้งป้ายโครงการ</div>
                      <div className="font-mono text-[11px] text-purple-800">
                        {selectedProjectEntry.project.projectRecord.signboardPoint.lat},{' '}
                        {selectedProjectEntry.project.projectRecord.signboardPoint.lng}
                      </div>
                    </div>
                    <a
                      href={getPointUrl(
                        selectedProjectEntry.project.projectRecord.signboardPoint.lat,
                        selectedProjectEntry.project.projectRecord.signboardPoint.lng
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>ดูป้าย</span>
                    </a>
                  </div>
                )}
              </div>

              {/* On-demand photos for clicked project only */}
              {(selectedProjectEntry.project.projectRecord?.files || []).length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-sky-600" />
                    <span>
                      ภาพถ่ายโครงการ ({selectedProjectEntry.project.projectRecord!.files!.length})
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {selectedProjectEntry.project.projectRecord!.files!.slice(0, 6).map(file => {
                      const src = getImageUrl(file);
                      if (!src) return null;
                      return (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() =>
                            setLightboxUrl({ url: src, title: file.caption || file.name })
                          }
                          className="h-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 hover:opacity-90 transition cursor-pointer"
                        >
                          <img
                            src={src}
                            alt={file.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Actions */}
            <div className="pt-3 border-t border-slate-200 flex flex-col gap-2">
              {getRouteUrl(selectedProjectEntry.project) ? (
                <a
                  href={getRouteUrl(selectedProjectEntry.project)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition"
                >
                  <Compass className="w-4 h-4" />
                  <span>เปิดนำทางเส้นทางใน Google Maps</span>
                </a>
              ) : (() => {
                const singlePt =
                  selectedProjectEntry.project.projectRecord?.startPoint?.lat
                    ? selectedProjectEntry.project.projectRecord.startPoint
                    : selectedProjectEntry.project.projectRecord?.endPoint?.lat
                    ? selectedProjectEntry.project.projectRecord.endPoint
                    : selectedProjectEntry.project.projectRecord?.signboardPoint;
                const url = singlePt?.lat && singlePt?.lng ? getPointUrl(singlePt.lat, singlePt.lng) : '';
                if (!url) return null;
                return (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition"
                  >
                    <Navigation className="w-4 h-4" />
                    <span>เปิดนำทางไปยังจุดโครงการใน Google Maps</span>
                  </a>
                );
              })()}

              <div className="flex items-center gap-2">
                {onOpenProjectDetail && (
                  <button
                    type="button"
                    onClick={() => onOpenProjectDetail(selectedProjectEntry.project)}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>รายละเอียดโครงการ</span>
                  </button>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => onEditProjectRecord(selectedProjectEntry.project)}
                    className="flex-1 py-2 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>แก้ไขพิกัด/วาดแนวถนน</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {selectedRepairEntry && (
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white p-4 sm:p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-mono font-bold text-amber-700">
                    คำร้องซ่อมแซม · {selectedRepairEntry.request.requestCode}
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-1">
                    {selectedRepairEntry.request.subject}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelection(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-amber-50/70 rounded-xl p-3 border border-amber-200 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">สายถนน/สถานที่:</span>
                  <span className="font-semibold text-slate-800 text-right">
                    {selectedRepairEntry.request.roadName || '-'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">พิกัด:</span>
                  <span className="font-mono text-amber-900">
                    {selectedRepairEntry.coord[0].toFixed(6)}, {selectedRepairEntry.coord[1].toFixed(6)}
                  </span>
                </div>
              </div>
            </div>

            <a
              href={getPointUrl(
                String(selectedRepairEntry.coord[0]),
                String(selectedRepairEntry.coord[1])
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition"
            >
              <Navigation className="w-4 h-4" />
              <span>เปิดนำทางจุดแจ้งซ่อมใน Google Maps</span>
            </a>
          </div>
        )}
      </div>

      {/* Empty Coordinates Notice */}
      {mappedProjects.length === 0 && (
        <div className="px-4 py-3 bg-amber-50 border-t border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
          <span>
            ยังไม่มีโครงการในตัวกรองปัจจุบันที่มีพิกัด (เลือก <strong>บันทึก/แก้ไขพิกัดโครงการ</strong> เพื่อปักหมุดหรือวาดแนวถนนบนแผนที่)
          </span>
        </div>
      )}

      {/* Simple image lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/85 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between text-sm font-bold">
              <span className="truncate">{lightboxUrl.title}</span>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-950 p-3 flex items-center justify-center max-h-[75vh]">
              <img
                src={lightboxUrl.url}
                alt={lightboxUrl.title}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
