import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Swal from 'sweetalert2';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Compass,
  Edit3,
  ExternalLink,
  Eye,
  GitCompareArrows,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Maximize2,
  Move,
  Navigation,
  RotateCcw,
  Route,
  ShieldCheck,
  Signpost,
  Sparkles,
  Wrench,
  X
} from 'lucide-react';
import {
  FocusedMapTarget,
  LocalRoadRecord,
  Project,
  ProjectArchiveAttachment,
  RepairRequest
} from '../types/project';
import { formatCurrency } from '../utils/thaiDate';
import {
  RAI_TAI_DEFAULT_CENTER,
  calculatePolylineDistanceMeters,
  fetchOsrmRoadRoute,
  formatDistanceThai,
  getLocalRoadRouteCoords,
  getProjectRouteCoords,
  getStatusMapVisual,
  parseCoordPoint,
  parseNumericLatLng
} from '../utils/mapGeometry';
import { REPAIR_STATUS_META } from '../utils/repairHelpers';
import { formatRoadMeters, getRoadSurfaceTags } from '../utils/localRoadCsvParser';
import {
  analyzeLocalRoadOverlaps,
  buildUpdatedRoadsForClearance,
  buildUpdatedRoadsForRevokeClearance,
  DEFAULT_PARALLEL_CLEARANCE_REASONS
} from '../utils/roadOverlapAnalyzer';
import { RoadOverlapModal } from './RoadOverlapModal';

const LazyCoordinatePickerMapModal = lazy(() =>
  import('./CoordinatePickerMapModal').then(m => ({ default: m.CoordinatePickerMapModal }))
);

type BaseLayerMode = 'satellite' | 'google_hybrid' | 'street';

interface ProjectLeafletMapProps {
  projects: Project[];
  repairRequests?: RepairRequest[];
  localRoads?: LocalRoadRecord[];
  focusedLocalRoadId?: string | null;
  onClearFocusedLocalRoad?: () => void;
  focusedMapTarget?: FocusedMapTarget | null;
  onClearFocusedMapTarget?: () => void;
  compareLocalRoadPair?: [string, string] | null;
  onClearCompareLocalRoadPair?: () => void;
  onReturnToDetail?: () => void;
  returnToDetailLabel?: string;
  onExitFocusMode?: () => void;
  isAdmin: boolean;
  currentUserName?: string;
  onEditProjectRecord: (project: Project) => void;
  onUpdateLocalRoad?: (road: LocalRoadRecord) => void;
  onBatchUpdateLocalRoads?: (roads: LocalRoadRecord[], message?: string) => void;
  onOpenProjectDetail?: (project: Project) => void;
  getRouteUrl: (project: Project) => string;
  getPointUrl: (lat?: string, lng?: string) => string;
  getImageUrl: (file?: ProjectArchiveAttachment) => string;
}

type MapSelection =
  | { kind: 'project'; id: string }
  | { kind: 'repair'; id: string }
  | { kind: 'local_road'; id: string }
  | null;

function escapeHtml(raw?: string | null): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPinIcon(
  colorHex: string,
  labelText: string,
  size: number = 20,
  highlighted: boolean = false
): L.DivIcon {
  const height = Math.round(size * 1.3);
  const shadow = highlighted
    ? 'drop-shadow(0 0 6px rgba(250,204,21,0.95)) drop-shadow(0 2px 4px rgba(15,23,42,0.5))'
    : 'drop-shadow(0 1.5px 3px rgba(15,23,42,0.38))';
  const strokeWidth = highlighted ? '2.3' : '1.7';
  return L.divIcon({
    className: 'custom-leaflet-pin',
    html: `<svg width="${size}" height="${height}" viewBox="0 0 28 36" style="display:block;overflow:visible;filter:${shadow};"><path d="M14 1.5C7.1 1.5 1.5 7.1 1.5 14c0 9.1 12.5 20.5 12.5 20.5S26.5 23.1 26.5 14C26.5 7.1 20.9 1.5 14 1.5z" fill="${colorHex}" stroke="#ffffff" stroke-width="${strokeWidth}" /><text x="14" y="14" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="Sarabun,sans-serif" font-size="12" font-weight="600">${labelText}</text></svg>`,
    iconSize: [size, height],
    iconAnchor: [size / 2, height],
    tooltipAnchor: [0, -Math.round(height * 0.88)]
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
    html: `<div style="display:flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:9999px;background:#f59e0b;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.38);color:#ffffff;font-family:Sarabun,sans-serif;font-size:11px;font-weight:500;">!</div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });
}

export const ProjectLeafletMap: React.FC<ProjectLeafletMapProps> = ({
  projects,
  repairRequests = [],
  localRoads = [],
  focusedLocalRoadId = null,
  onClearFocusedLocalRoad,
  focusedMapTarget = null,
  onClearFocusedMapTarget,
  compareLocalRoadPair = null,
  onClearCompareLocalRoadPair,
  onReturnToDetail,
  returnToDetailLabel = 'กลับหน้ารายละเอียด',
  onExitFocusMode,
  isAdmin,
  currentUserName,
  onEditProjectRecord,
  onUpdateLocalRoad,
  onBatchUpdateLocalRoads,
  onOpenProjectDetail,
  getRouteUrl,
  getPointUrl,
  getImageUrl
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const baseLayersRef = useRef<{
    satellite: L.LayerGroup;
    googleHybrid: L.TileLayer;
    street: L.TileLayer;
  } | null>(null);
  const featureGroupRef = useRef<L.FeatureGroup | null>(null);

  const [baseLayer, setBaseLayer] = useState<BaseLayerMode>('street');
  const [showProjects, setShowProjects] = useState<boolean>(true);
  const [showSignboards, setShowSignboards] = useState<boolean>(false);
  const [showRepairs, setShowRepairs] = useState<boolean>(true);
  const [showLocalRoads, setShowLocalRoads] = useState<boolean>(false);
  const [showOverlapHighlights, setShowOverlapHighlights] = useState<boolean>(false);
  const [isOverlapModalOpen, setIsOverlapModalOpen] = useState<boolean>(false);
  const [comparePairIds, setComparePairIds] = useState<[string, string] | null>(null);
  const [singleFocusTarget, setSingleFocusTarget] = useState<FocusedMapTarget | null>(null);
  const [selection, setSelection] = useState<MapSelection>(null);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; title: string } | null>(null);
  const [isSnappingLocalRoadId, setIsSnappingLocalRoadId] = useState<string | null>(null);
  const [editingLocalRoad, setEditingLocalRoad] = useState<LocalRoadRecord | null>(null);
  const [localRoadSnapFeedback, setLocalRoadSnapFeedback] = useState<{
    roadId: string;
    type: 'success' | 'error';
    message: string;
  } | null>(null);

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

  const mappedLocalRoads = useMemo(() => {
    return localRoads
      .filter(r => r.hasRegistry)
      .map(r => {
        const start = parseNumericLatLng(r.startLat, r.startLng);
        const end = parseNumericLatLng(r.endLat, r.endLng);
        const routeCoords = getLocalRoadRouteCoords(r);
        if (!start && !end && routeCoords.length < 2) return null;
        return {
          road: r,
          start,
          end,
          routeCoords,
          routeDistanceMeters: calculatePolylineDistanceMeters(routeCoords)
        };
      })
      .filter(
        (
          x
        ): x is {
          road: LocalRoadRecord;
          start: [number, number] | null;
          end: [number, number] | null;
          routeCoords: [number, number][];
          routeDistanceMeters: number;
        } => Boolean(x)
      );
  }, [localRoads]);

  const overlapAnalysis = useMemo(() => {
    const registeredRoads = localRoads.filter(r => r.hasRegistry);
    return analyzeLocalRoadOverlaps(registeredRoads, {
      toleranceMeters: 20,
      minOverlapMeters: 50
    });
  }, [localRoads]);

  const comparedRoadsPair = useMemo(() => {
    if (!comparePairIds) return null;
    const roadA = localRoads.find(r => r.id === comparePairIds[0]);
    const roadB = localRoads.find(r => r.id === comparePairIds[1]);
    if (!roadA || !roadB) return null;

    const coordsA = getLocalRoadRouteCoords(roadA);
    const coordsB = getLocalRoadRouteCoords(roadB);
    const startA = parseNumericLatLng(roadA.startLat, roadA.startLng);
    const endA = parseNumericLatLng(roadA.endLat, roadA.endLng);
    const startB = parseNumericLatLng(roadB.startLat, roadB.startLng);
    const endB = parseNumericLatLng(roadB.endLat, roadB.endLng);
    const pairResult = analyzeLocalRoadOverlaps([roadA, roadB], {
      toleranceMeters: 20,
      minOverlapMeters: 30
    });

    return {
      roadA,
      roadB,
      coordsA,
      coordsB,
      startA,
      endA,
      startB,
      endB,
      overlapPair: pairResult.pairs[0] || null
    };
  }, [comparePairIds, localRoads]);

  const selectedProjectEntry = useMemo(() => {
    if (selection?.kind !== 'project') return null;
    return mappedProjects.find(m => m.project.id === selection.id) || null;
  }, [selection, mappedProjects]);

  const selectedRepairEntry = useMemo(() => {
    if (selection?.kind !== 'repair') return null;
    return mappedRepairs.find(m => m.request.id === selection.id) || null;
  }, [selection, mappedRepairs]);

  const selectedLocalRoadEntry = useMemo(() => {
    if (selection?.kind !== 'local_road') return null;
    const found = mappedLocalRoads.find(m => m.road.id === selection.id);
    if (found) return found;
    const rawRoad = localRoads.find(r => r.id === selection.id);
    if (!rawRoad) return null;
    const start = parseNumericLatLng(rawRoad.startLat, rawRoad.startLng);
    const end = parseNumericLatLng(rawRoad.endLat, rawRoad.endLng);
    const routeCoords = getLocalRoadRouteCoords(rawRoad);
    if (!start && !end && routeCoords.length < 2) return null;
    return {
      road: rawRoad,
      start,
      end,
      routeCoords,
      routeDistanceMeters: calculatePolylineDistanceMeters(routeCoords)
    };
  }, [selection, mappedLocalRoads, localRoads]);

  const singleFocusSummary = useMemo(() => {
    if (!singleFocusTarget) return null;
    if (singleFocusTarget.kind === 'local_road') {
      const road = localRoads.find(r => r.id === singleFocusTarget.id);
      if (!road) return null;
      return {
        kindLabel: 'ทางหลวงท้องถิ่น',
        code: road.highwayCode || `ลำดับที่ ${road.sequenceNo}`,
        title: road.roadName || 'ไม่ระบุชื่อถนน'
      };
    }
    if (singleFocusTarget.kind === 'project') {
      const proj = projects.find(p => p.id === singleFocusTarget.id);
      if (!proj) return null;
      return {
        kindLabel: 'โครงการ',
        code: proj.projectCode,
        title: proj.name
      };
    }
    const req = repairRequests.find(r => r.id === singleFocusTarget.id);
    if (!req) return null;
    return {
      kindLabel: 'คำร้องแจ้งซ่อม',
      code: req.requestCode,
      title: req.roadName || req.subject
    };
  }, [singleFocusTarget, localRoads, projects, repairRequests]);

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

    osmStreet.addTo(map);

    const featureGroup = L.featureGroup().addTo(map);

    // Foreground panes so clicked/selected route and its pins always sit cleanly above all other routes
    const selectedRoutePane = map.createPane('selectedRoutePane');
    selectedRoutePane.style.zIndex = '465';
    const selectedMarkerPane = map.createPane('selectedMarkerPane');
    selectedMarkerPane.style.zIndex = '660';

    map.on('click', () => {
      setSelection(null);
    });

    mapInstanceRef.current = map;
    baseLayersRef.current = {
      satellite: satelliteGroup,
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

  // Recalculate Leaflet container dimensions when inspector drawer opens/closes (col-span-12 <-> col-span-8)
  const hasSelectionDrawer = Boolean(selection);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const t = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 50);
    return () => window.clearTimeout(t);
  }, [hasSelectionDrawer]);

  // Switch Base Layer (Satellite / Google Hybrid / Street)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layers = baseLayersRef.current;
    if (!map || !layers) return;

    if (baseLayer !== 'satellite' && map.hasLayer(layers.satellite)) {
      map.removeLayer(layers.satellite);
    }
    if (baseLayer !== 'google_hybrid' && map.hasLayer(layers.googleHybrid)) {
      map.removeLayer(layers.googleHybrid);
    }
    if (baseLayer !== 'street' && map.hasLayer(layers.street)) {
      map.removeLayer(layers.street);
    }

    if (baseLayer === 'satellite' && !map.hasLayer(layers.satellite)) {
      layers.satellite.addTo(map);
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

  const fitSelectedEntryBounds = () => {
    const map = mapInstanceRef.current;
    if (!map || !selection) return;
    const pts: [number, number][] = [];
    if (selection.kind === 'local_road' && selectedLocalRoadEntry) {
      pts.push(...selectedLocalRoadEntry.routeCoords);
      if (selectedLocalRoadEntry.start) pts.push(selectedLocalRoadEntry.start);
      if (selectedLocalRoadEntry.end) pts.push(selectedLocalRoadEntry.end);
    } else if (selection.kind === 'project' && selectedProjectEntry) {
      pts.push(...selectedProjectEntry.routeCoords);
      if (selectedProjectEntry.start) pts.push(selectedProjectEntry.start);
      if (selectedProjectEntry.end) pts.push(selectedProjectEntry.end);
      if (selectedProjectEntry.signboard) pts.push(selectedProjectEntry.signboard);
    } else if (selection.kind === 'repair' && selectedRepairEntry) {
      pts.push(selectedRepairEntry.coord);
    }
    if (pts.length >= 2) {
      map.invalidateSize({ animate: false });
      map.fitBounds(L.latLngBounds(pts), { padding: [52, 52], maxZoom: 16 });
    } else if (pts.length === 1) {
      map.invalidateSize({ animate: false });
      map.setView(pts[0], 17);
    }
  };

  const focusSingleTarget = (target: FocusedMapTarget) => {
    setComparePairIds(null);
    setSingleFocusTarget(target);
    setSelection(target);

    if (target.kind === 'local_road') {
      setShowLocalRoads(true);
    } else if (target.kind === 'project') {
      setShowProjects(true);
      const pEntry = mappedProjects.find(m => m.project.id === target.id);
      if (pEntry?.signboard) {
        setShowSignboards(true);
      }
    } else if (target.kind === 'repair') {
      setShowRepairs(true);
    }

    const map = mapInstanceRef.current;
    if (!map) return;

    const pts: [number, number][] = [];
    if (target.kind === 'local_road') {
      const road = localRoads.find(r => r.id === target.id);
      if (road) {
        pts.push(...getLocalRoadRouteCoords(road));
        const s = parseNumericLatLng(road.startLat, road.startLng);
        const e = parseNumericLatLng(road.endLat, road.endLng);
        if (s) pts.push(s);
        if (e) pts.push(e);
      }
    } else if (target.kind === 'project') {
      const item = mappedProjects.find(m => m.project.id === target.id);
      if (item) {
        pts.push(...item.routeCoords);
        if (item.start) pts.push(item.start);
        if (item.end) pts.push(item.end);
        if (item.signboard) pts.push(item.signboard);
      }
    } else if (target.kind === 'repair') {
      const item = mappedRepairs.find(m => m.request.id === target.id);
      if (item) {
        pts.push(item.coord);
      }
    }

    if (pts.length >= 2) {
      window.setTimeout(() => {
        map.invalidateSize();
        map.fitBounds(L.latLngBounds(pts), { padding: [52, 52], maxZoom: 16 });
      }, 160);
    } else if (pts.length === 1) {
      window.setTimeout(() => {
        map.invalidateSize();
        map.setView(pts[0], 17);
      }, 160);
    }
  };

  const exitSingleFocusMode = () => {
    setSingleFocusTarget(null);
    onExitFocusMode?.();
    window.setTimeout(() => {
      fitMapToAll();
    }, 60);
  };

  const focusComparePair = (pairIds: [string, string]) => {
    setSingleFocusTarget(null);
    setComparePairIds(pairIds);
    setShowLocalRoads(true);
    setShowOverlapHighlights(true);
    setSelection(null);

    const map = mapInstanceRef.current;
    if (map) {
      const roadA = localRoads.find(r => r.id === pairIds[0]);
      const roadB = localRoads.find(r => r.id === pairIds[1]);
      const pts: [number, number][] = [];
      if (roadA) {
        pts.push(...getLocalRoadRouteCoords(roadA));
        const s = parseNumericLatLng(roadA.startLat, roadA.startLng);
        const e = parseNumericLatLng(roadA.endLat, roadA.endLng);
        if (s) pts.push(s);
        if (e) pts.push(e);
      }
      if (roadB) {
        pts.push(...getLocalRoadRouteCoords(roadB));
        const s = parseNumericLatLng(roadB.startLat, roadB.startLng);
        const e = parseNumericLatLng(roadB.endLat, roadB.endLng);
        if (s) pts.push(s);
        if (e) pts.push(e);
      }
      if (pts.length >= 2) {
        window.setTimeout(() => {
          map.fitBounds(L.latLngBounds(pts), { padding: [56, 56], maxZoom: 17 });
        }, 60);
      } else if (pts.length === 1) {
        map.setView(pts[0], 16);
      }
    }
  };

  // Draw projects, roads, signboards, repair markers, and overlap highlights
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = featureGroupRef.current;
    if (!map || !group) return;

    if (!map.getPane('selectedRoutePane')) {
      const p = map.createPane('selectedRoutePane');
      p.style.zIndex = '465';
    }
    if (!map.getPane('selectedMarkerPane')) {
      const p = map.createPane('selectedMarkerPane');
      p.style.zIndex = '660';
    }

    group.clearLayers();

    if (comparedRoadsPair) {
      const drawComparedRoad = (
        road: LocalRoadRecord,
        coords: [number, number][],
        start: [number, number] | null,
        end: [number, number] | null,
        lineColor: string,
        endColor: string,
        prefix: 'A' | 'B'
      ) => {
        const tooltipHtml = `
          <div style="font-family:Sarabun,sans-serif;min-width:190px;max-width:270px;white-space:normal;">
            <div style="font-weight:700;font-size:12px;color:${lineColor};display:flex;align-items:center;gap:5px;">
              <span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${lineColor};flex-shrink:0;"></span>
              <span>สายทาง ${prefix} · ${escapeHtml(road.highwayCode || `#${road.sequenceNo}`)}</span>
            </div>
            <div style="font-size:12px;font-weight:600;color:#0f172a;margin-top:2px;line-height:1.35;">${escapeHtml(
              road.roadName || 'ไม่ระบุชื่อถนน'
            )}</div>
          </div>
        `;

        if (coords.length >= 2) {
          L.polyline(coords, {
            color: '#ffffff',
            weight: 8.5,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(group);

          const line = L.polyline(coords, {
            color: lineColor,
            weight: 5,
            opacity: 0.95,
            dashArray: road.routePath && road.routePath.length >= 2 ? undefined : '8 6',
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(group);
          line.bindTooltip(tooltipHtml, { sticky: true, direction: 'top', opacity: 0.97 });
        }

        if (start) {
          const mStart = L.marker(start, {
            icon: createPinIcon(lineColor, `${prefix}1`, 23)
          }).addTo(group);
          mStart.bindTooltip(`${tooltipHtml}<div style="font-size:10px;color:#475569;margin-top:2px;">จุดเริ่มต้นสาย ${prefix}</div>`, {
            direction: 'top',
            opacity: 0.97
          });
        }

        if (end) {
          const mEnd = L.marker(end, {
            icon: createPinIcon(endColor, `${prefix}2`, 21)
          }).addTo(group);
          mEnd.bindTooltip(`${tooltipHtml}<div style="font-size:10px;color:#475569;margin-top:2px;">จุดสิ้นสุดสาย ${prefix}</div>`, {
            direction: 'top',
            opacity: 0.97
          });
        }
      };

      drawComparedRoad(
        comparedRoadsPair.roadA,
        comparedRoadsPair.coordsA,
        comparedRoadsPair.startA,
        comparedRoadsPair.endA,
        '#4338ca',
        '#6366f1',
        'A'
      );
      drawComparedRoad(
        comparedRoadsPair.roadB,
        comparedRoadsPair.coordsB,
        comparedRoadsPair.startB,
        comparedRoadsPair.endB,
        '#ea580c',
        '#f97316',
        'B'
      );

      if (comparedRoadsPair.overlapPair) {
        const pair = comparedRoadsPair.overlapPair;
        const isCleared = pair.isCleared;
        pair.sharedSegments.forEach(seg => {
          if (seg.length < 2) return;
          L.polyline(seg, {
            color: isCleared ? '#d1fae5' : '#fef08a',
            weight: 14,
            opacity: 0.92,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(group);
          const overlapLine = L.polyline(seg, {
            color: isCleared ? '#10b981' : '#dc2626',
            weight: 7,
            opacity: 0.98,
            dashArray: isCleared ? '8 6' : undefined,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(group);
          overlapLine.bindTooltip(
            `<div style="font-family:Sarabun,sans-serif;font-size:12px;">
              <div style="font-weight:700;color:${isCleared ? '#047857' : '#b91c1c'};">
                ${
                  isCleared
                    ? `ยืนยันแล้วว่าเลียบเคียงกัน (~${pair.overlapMeters.toLocaleString('th-TH')} ม.)`
                    : `ช่วงถนนวิ่งทับซ้อน (~${pair.overlapMeters.toLocaleString('th-TH')} ม.)`
                }
              </div>
              <div style="font-size:11px;color:#334155;">A: ${pair.overlapPercentA}% · B: ${pair.overlapPercentB}%</div>
            </div>`,
            { sticky: true, direction: 'top', opacity: 0.97 }
          );
        });
      }
      return;
    }

    if (singleFocusTarget) {
      if (singleFocusTarget.kind === 'local_road') {
        const road = localRoads.find(r => r.id === singleFocusTarget.id);
        if (road) {
          const start = parseNumericLatLng(road.startLat, road.startLng);
          const end = parseNumericLatLng(road.endLat, road.endLng);
          const routeCoords = getLocalRoadRouteCoords(road);
          const routeDistanceMeters = calculatePolylineDistanceMeters(routeCoords);
          const isPrimary = road.roadClass === 'หลัก';
          const lineColor = isPrimary ? '#4338ca' : '#2563eb';
          const hasSavedRoute = Boolean(road.routePath && road.routePath.length >= 2);
          const routeNote =
            hasSavedRoute && routeDistanceMeters > 0
              ? `<div style="font-size:10px;color:#4338ca;margin-top:2px;">แนวถนนบนแผนที่: ${escapeHtml(
                  formatDistanceThai(routeDistanceMeters)
                )}</div>`
              : '';
          const tooltipHtml = `
            <div style="font-family:Sarabun,sans-serif;min-width:190px;max-width:270px;white-space:normal;">
              <div style="font-weight:700;font-size:12px;color:#1e3a8a;display:flex;align-items:center;gap:5px;">
                <span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${lineColor};flex-shrink:0;"></span>
                <span>ทางหลวงท้องถิ่น ${escapeHtml(road.highwayCode || `#${road.sequenceNo}`)}</span>
              </div>
              <div style="font-size:12px;font-weight:600;color:#0f172a;margin-top:2px;line-height:1.35;">${escapeHtml(
                road.roadName || 'ไม่ระบุชื่อถนน'
              )}</div>
              <div style="font-size:11px;color:#1d4ed8;margin-top:3px;font-weight:600;">
                ${road.roadClass ? `สาย${escapeHtml(road.roadClass)} · ` : ''}ความยาว ${escapeHtml(
                  formatRoadMeters(road.totalLengthMeters, true)
                )}
              </div>
              ${routeNote}
            </div>
          `;
          const onSelectRoad = (e: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(e);
            setSelection({ kind: 'local_road', id: road.id });
          };

          if (routeCoords.length >= 2) {
            const glow = L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: '#facc15',
              weight: 16,
              opacity: 0.55,
              lineCap: 'round',
              lineJoin: 'round'
            }).addTo(group);
            const casing = L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: '#ffffff',
              weight: 10.5,
              opacity: 1,
              lineCap: 'round',
              lineJoin: 'round'
            }).addTo(group);
            const roadLine = L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: lineColor,
              weight: 6,
              opacity: 1,
              dashArray: hasSavedRoute || isPrimary ? undefined : '8 6',
              lineCap: 'round',
              lineJoin: 'round'
            }).addTo(group);
            L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: '#fef08a',
              weight: 2.2,
              opacity: 0.92,
              dashArray: '10 14',
              lineCap: 'round',
              lineJoin: 'round',
              interactive: false,
              className: 'selected-route-flow-dash'
            }).addTo(group);
            roadLine.bindTooltip(tooltipHtml, { sticky: true, direction: 'top', opacity: 0.97 });
            glow.on('click', onSelectRoad);
            casing.on('click', onSelectRoad);
            roadLine.on('click', onSelectRoad);
          }

          if (start) {
            const mStart = L.marker(start, {
              pane: 'selectedMarkerPane',
              zIndexOffset: 1000,
              icon: createPinIcon(lineColor, 'ท', 27, true)
            }).addTo(group);
            mStart.bindTooltip(tooltipHtml, { direction: 'top', opacity: 0.97 });
            mStart.on('click', onSelectRoad);
          }

          if (end) {
            const mEnd = L.marker(end, {
              pane: 'selectedMarkerPane',
              zIndexOffset: 1000,
              icon: createPinIcon('#0ea5e9', 'ส', 25, true)
            }).addTo(group);
            mEnd.bindTooltip(tooltipHtml, { direction: 'top', opacity: 0.97 });
            mEnd.on('click', onSelectRoad);
          }
        }
      } else if (singleFocusTarget.kind === 'project') {
        const item = mappedProjects.find(m => m.project.id === singleFocusTarget.id);
        if (item) {
          const { project, start, end, signboard, routeCoords, distanceMeters } = item;
          const visual = getStatusMapVisual(project.status);
          const isLinearRoute = routeCoords.length >= 2;
          const isBuilding = (project.projectCode || '').trim().startsWith('อ.');
          const onSelect = (e: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(e);
            setSelection({ kind: 'project', id: project.id });
          };

          if (isLinearRoute) {
            const glow = L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: '#facc15',
              weight: 16,
              opacity: 0.52,
              lineCap: 'round',
              lineJoin: 'round'
            }).addTo(group);
            const casing = L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: '#ffffff',
              weight: 10.5,
              opacity: 1,
              lineCap: 'round',
              lineJoin: 'round'
            }).addTo(group);
            const roadLine = L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: visual.stroke,
              weight: 6.2,
              opacity: 1,
              lineCap: 'round',
              lineJoin: 'round'
            }).addTo(group);
            L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: '#ffffff',
              weight: 2.2,
              opacity: 0.88,
              dashArray: '10 14',
              lineCap: 'round',
              lineJoin: 'round',
              interactive: false,
              className: 'selected-route-flow-dash'
            }).addTo(group);
            roadLine.bindTooltip(
              buildProjectTooltipHtml(project, visual, 'แนวสายทางโครงการ', distanceMeters),
              { sticky: true, direction: 'top', opacity: 0.97 }
            );
            glow.on('click', onSelect);
            casing.on('click', onSelect);
            roadLine.on('click', onSelect);
          }

          if (start) {
            const singleSpotLabel = isBuilding
              ? 'ที่ตั้งโครงการก่อสร้างอาคาร/สิ่งปลูกสร้าง (พิกัดจุดเดียว)'
              : 'จุดดำเนินการ / ซ่อมแซมเฉพาะจุด (พิกัดจุดเดียว)';
            const startMarker = L.marker(start, {
              pane: 'selectedMarkerPane',
              zIndexOffset: 1000,
              icon: !isLinearRoute
                ? createPinIcon(visual.stroke, isBuilding ? 'อ' : 'จ', 27, true)
                : createPinIcon('#10b981', 'ร', 26, true)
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
            startMarker.on('click', onSelect);
          }

          if (end) {
            const singleEndLabel = isBuilding
              ? 'ที่ตั้งโครงการก่อสร้างอาคาร/สิ่งปลูกสร้าง (พิกัดจุดเดียว)'
              : 'จุดดำเนินการ / ซ่อมแซมเฉพาะจุด (พิกัดจุดเดียว)';
            const endMarker = L.marker(end, {
              pane: 'selectedMarkerPane',
              zIndexOffset: 1000,
              icon: !isLinearRoute
                ? createPinIcon(visual.stroke, isBuilding ? 'อ' : 'จ', 27, true)
                : createPinIcon('#f43f5e', 'ส', 26, true)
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
            endMarker.on('click', onSelect);
          }

          if (signboard) {
            const signMarker = L.marker(signboard, {
              pane: 'selectedMarkerPane',
              zIndexOffset: 1000,
              icon: createPinIcon('#9333ea', 'ป', 23, true)
            }).addTo(group);
            signMarker.bindTooltip(
              buildProjectTooltipHtml(project, visual, 'จุดติดตั้งป้ายแสดงโครงการ', 0),
              { direction: 'top', opacity: 0.97 }
            );
            signMarker.on('click', onSelect);
          }
        }
      } else if (singleFocusTarget.kind === 'repair') {
        const item = mappedRepairs.find(m => m.request.id === singleFocusTarget.id);
        if (item) {
          const { request, coord } = item;
          const marker = L.marker(coord, {
            pane: 'selectedMarkerPane',
            zIndexOffset: 1000,
            icon: createRepairPinIcon()
          }).addTo(group);
          const statusMeta = REPAIR_STATUS_META[request.status] || REPAIR_STATUS_META.received;
          marker.bindTooltip(
            `<div style="font-family:Sarabun,sans-serif;">
              <div style="font-weight:700;font-size:12px;color:#b45309;">แจ้งซ่อม ${escapeHtml(
                request.requestCode
              )} (${escapeHtml(statusMeta.label)})</div>
              <div style="font-size:12px;color:#0f172a;">${escapeHtml(
                request.roadName || request.subject
              )}</div>
            </div>`,
            { direction: 'top' }
          );
          marker.on('click', e => {
            L.DomEvent.stopPropagation(e);
            setSelection({ kind: 'repair', id: request.id });
          });
        }
      }
      return;
    }

    const hasActiveSelection = Boolean(selection);

    if (showProjects) {
      // Draw unselected projects first (dimmed when another item is selected), then selected project on foreground pane
      const orderedProjects = [...mappedProjects].sort((a, b) => {
        const aSel = selection?.kind === 'project' && selection.id === a.project.id ? 1 : 0;
        const bSel = selection?.kind === 'project' && selection.id === b.project.id ? 1 : 0;
        return aSel - bSel;
      });

      orderedProjects.forEach(item => {
        const { project, start, end, signboard, routeCoords, distanceMeters } = item;
        const visual = getStatusMapVisual(project.status);
        const isSelected = selection?.kind === 'project' && selection.id === project.id;
        const isDimmed = hasActiveSelection && !isSelected;

        const isLinearRoute = routeCoords.length >= 2;
        const isBuilding = (project.projectCode || '').trim().startsWith('อ.');

        const onSelect = (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          setSelection({ kind: 'project', id: project.id });
        };

        if (isLinearRoute) {
          if (isSelected) {
            const glow = L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: '#facc15',
              weight: 18,
              opacity: 0.6,
              lineCap: 'round',
              lineJoin: 'round'
            }).addTo(group);
            glow.on('click', onSelect);
          }

          // White casing outline so roads stand out clearly over satellite imagery
          const casing = L.polyline(routeCoords, {
            pane: isSelected ? 'selectedRoutePane' : 'overlayPane',
            color: '#ffffff',
            weight: isSelected ? 11.5 : isDimmed ? 5 : 7,
            opacity: isSelected ? 1 : isDimmed ? 0.24 : 0.92,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(group);

          const roadLine = L.polyline(routeCoords, {
            pane: isSelected ? 'selectedRoutePane' : 'overlayPane',
            color: visual.stroke,
            weight: isSelected ? 6.5 : isDimmed ? 2.8 : 4.5,
            opacity: isSelected ? 1 : isDimmed ? 0.28 : 1,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(group);

          if (isSelected) {
            L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: '#ffffff',
              weight: 2.2,
              opacity: 0.9,
              dashArray: '10 14',
              lineCap: 'round',
              lineJoin: 'round',
              interactive: false,
              className: 'selected-route-flow-dash'
            }).addTo(group);
          }

          roadLine.bindTooltip(
            buildProjectTooltipHtml(project, visual, 'แนวสายทางโครงการ', distanceMeters),
            { sticky: true, direction: 'top', opacity: 0.97 }
          );

          const onSelectLine = (e: L.LeafletMouseEvent) => {
            roadLine.closeTooltip();
            onSelect(e);
          };
          casing.on('click', onSelectLine);
          roadLine.on('click', onSelectLine);
        }

        if (start) {
          const singleSpotLabel = isBuilding
            ? 'ที่ตั้งโครงการก่อสร้างอาคาร/สิ่งปลูกสร้าง (พิกัดจุดเดียว)'
            : 'จุดดำเนินการ / ซ่อมแซมเฉพาะจุด (พิกัดจุดเดียว)';
          const startMarker = L.marker(start, {
            pane: isSelected ? 'selectedMarkerPane' : 'markerPane',
            zIndexOffset: isSelected ? 1000 : 0,
            opacity: isDimmed ? 0.4 : 1,
            icon: !isLinearRoute
              ? createPinIcon(
                  visual.stroke,
                  isBuilding ? 'อ' : 'จ',
                  isSelected ? 28 : isDimmed ? 17 : 21,
                  isSelected
                )
              : createPinIcon('#10b981', 'ร', isSelected ? 27 : isDimmed ? 16 : 20, isSelected)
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
          startMarker.on('click', onSelect);
        }

        if (end) {
          const singleEndLabel = isBuilding
            ? 'ที่ตั้งโครงการก่อสร้างอาคาร/สิ่งปลูกสร้าง (พิกัดจุดเดียว)'
            : 'จุดดำเนินการ / ซ่อมแซมเฉพาะจุด (พิกัดจุดเดียว)';
          const endMarker = L.marker(end, {
            pane: isSelected ? 'selectedMarkerPane' : 'markerPane',
            zIndexOffset: isSelected ? 1000 : 0,
            opacity: isDimmed ? 0.4 : 1,
            icon: !isLinearRoute
              ? createPinIcon(
                  visual.stroke,
                  isBuilding ? 'อ' : 'จ',
                  isSelected ? 28 : isDimmed ? 17 : 21,
                  isSelected
                )
              : createPinIcon('#f43f5e', 'ส', isSelected ? 27 : isDimmed ? 16 : 20, isSelected)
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
          endMarker.on('click', onSelect);
        }

        if (showSignboards && signboard) {
          const signMarker = L.marker(signboard, {
            pane: isSelected ? 'selectedMarkerPane' : 'markerPane',
            zIndexOffset: isSelected ? 1000 : 0,
            opacity: isDimmed ? 0.4 : 1,
            icon: createPinIcon('#9333ea', 'ป', isSelected ? 24 : isDimmed ? 15 : 18, isSelected)
          }).addTo(group);
          signMarker.bindTooltip(
            buildProjectTooltipHtml(project, visual, 'จุดติดตั้งป้ายแสดงโครงการ', 0),
            { direction: 'top', opacity: 0.97 }
          );
          signMarker.on('click', onSelect);
        }
      });
    }

    if (showRepairs) {
      mappedRepairs.forEach(({ request, coord }) => {
        const isSelected = selection?.kind === 'repair' && selection.id === request.id;
        const isDimmed = hasActiveSelection && !isSelected;
        const marker = L.marker(coord, {
          pane: isSelected ? 'selectedMarkerPane' : 'markerPane',
          zIndexOffset: isSelected ? 1000 : 0,
          opacity: isDimmed ? 0.45 : 1,
          icon: createRepairPinIcon()
        }).addTo(group);
        const statusMeta = REPAIR_STATUS_META[request.status] || REPAIR_STATUS_META.received;
        marker.bindTooltip(
          `<div style="font-family:Sarabun,sans-serif;">
            <div style="font-weight:700;font-size:12px;color:#b45309;">แจ้งซ่อม ${escapeHtml(request.requestCode)} (${escapeHtml(statusMeta.label)})</div>
            <div style="font-size:12px;color:#0f172a;">${escapeHtml(request.roadName || request.subject)}</div>
          </div>`,
          { direction: 'top' }
        );
        marker.on('click', e => {
          L.DomEvent.stopPropagation(e);
          setSelection({ kind: 'repair', id: request.id });
        });
      });
    }

    if (showLocalRoads) {
      // Draw unselected local roads first (dimmed when a road/project is clicked), then selected road on foreground pane
      const orderedLocalRoads = [...mappedLocalRoads].sort((a, b) => {
        const aSel = selection?.kind === 'local_road' && selection.id === a.road.id ? 1 : 0;
        const bSel = selection?.kind === 'local_road' && selection.id === b.road.id ? 1 : 0;
        return aSel - bSel;
      });

      orderedLocalRoads.forEach(({ road, start, end, routeCoords, routeDistanceMeters }) => {
        const isSelected = selection?.kind === 'local_road' && selection.id === road.id;
        const isDimmed = hasActiveSelection && !isSelected;
        const isPrimary = road.roadClass === 'หลัก';
        const lineColor = isPrimary ? '#4338ca' : '#2563eb';
        const hasSavedRoute = Boolean(road.routePath && road.routePath.length >= 2);
        const routeNote = hasSavedRoute && routeDistanceMeters > 0
          ? `<div style="font-size:10px;color:#4338ca;margin-top:2px;">แนวถนนบนแผนที่: ${escapeHtml(formatDistanceThai(routeDistanceMeters))}</div>`
          : '';
        const tooltipHtml = `
          <div style="font-family:Sarabun,sans-serif;min-width:190px;max-width:270px;white-space:normal;">
            <div style="font-weight:700;font-size:12px;color:#1e3a8a;display:flex;align-items:center;gap:5px;">
              <span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${lineColor};flex-shrink:0;"></span>
              <span>ทางหลวงท้องถิ่น ${escapeHtml(road.highwayCode || `#${road.sequenceNo}`)}</span>
            </div>
            <div style="font-size:12px;font-weight:600;color:#0f172a;margin-top:2px;line-height:1.35;">${escapeHtml(
              road.roadName || 'ไม่ระบุชื่อถนน'
            )}</div>
            <div style="font-size:11px;color:#1d4ed8;margin-top:3px;font-weight:600;">
              ${road.roadClass ? `สาย${escapeHtml(road.roadClass)} · ` : ''}ความยาว ${escapeHtml(
          formatRoadMeters(road.totalLengthMeters, true)
        )}
            </div>
            ${routeNote}
          </div>
        `;
        const onSelectRoad = (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          setSelection({ kind: 'local_road', id: road.id });
        };

        if (routeCoords.length >= 2) {
          if (isSelected) {
            const glow = L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: '#facc15',
              weight: 18,
              opacity: 0.65,
              lineCap: 'round',
              lineJoin: 'round'
            }).addTo(group);
            glow.on('click', onSelectRoad);
          }

          const casing = L.polyline(routeCoords, {
            pane: isSelected ? 'selectedRoutePane' : 'overlayPane',
            color: '#ffffff',
            weight: isSelected ? 11.5 : isDimmed ? 4.2 : 5.5,
            opacity: isSelected ? 1 : isDimmed ? 0.24 : 0.85,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(group);
          const roadLine = L.polyline(routeCoords, {
            pane: isSelected ? 'selectedRoutePane' : 'overlayPane',
            color: isSelected ? (isPrimary ? '#4f46e5' : '#1d4ed8') : lineColor,
            weight: isSelected ? 6.5 : isDimmed ? 2.4 : 3.4,
            opacity: isSelected ? 1 : isDimmed ? 0.25 : 0.92,
            dashArray: hasSavedRoute || isPrimary ? undefined : '7 5',
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(group);

          if (isSelected) {
            L.polyline(routeCoords, {
              pane: 'selectedRoutePane',
              color: '#fef08a',
              weight: 2.3,
              opacity: 0.95,
              dashArray: '10 14',
              lineCap: 'round',
              lineJoin: 'round',
              interactive: false,
              className: 'selected-route-flow-dash'
            }).addTo(group);
          }

          roadLine.bindTooltip(tooltipHtml, { sticky: true, direction: 'top', opacity: 0.97 });
          const onSelectLine = (e: L.LeafletMouseEvent) => {
            roadLine.closeTooltip();
            onSelectRoad(e);
          };
          casing.on('click', onSelectLine);
          roadLine.on('click', onSelectLine);
        }

        if (start) {
          const mStart = L.marker(start, {
            pane: isSelected ? 'selectedMarkerPane' : 'markerPane',
            zIndexOffset: isSelected ? 1000 : 0,
            opacity: isDimmed ? 0.38 : 1,
            icon: createPinIcon(lineColor, 'ท', isSelected ? 28 : isDimmed ? 14 : 17, isSelected)
          }).addTo(group);
          mStart.bindTooltip(tooltipHtml, { direction: 'top', opacity: 0.97 });
          mStart.on('click', onSelectRoad);
        }

        if (end) {
          const mEnd = L.marker(end, {
            pane: isSelected ? 'selectedMarkerPane' : 'markerPane',
            zIndexOffset: isSelected ? 1000 : 0,
            opacity: isDimmed ? 0.38 : 1,
            icon: createPinIcon('#0ea5e9', 'ส', isSelected ? 26 : isDimmed ? 13 : 15, isSelected)
          }).addTo(group);
          mEnd.bindTooltip(tooltipHtml, { direction: 'top', opacity: 0.97 });
          mEnd.on('click', onSelectRoad);
        }
      });
    }

    if (showOverlapHighlights && overlapAnalysis.unresolvedPairs.length > 0) {
      overlapAnalysis.unresolvedPairs.forEach(pair => {
        const overlapTooltip = `
          <div style="font-family:Sarabun,sans-serif;min-width:210px;max-width:290px;white-space:normal;">
            <div style="font-weight:700;font-size:12px;color:#b91c1c;">
              สายทางวิ่งทับซ้อน (~${pair.overlapMeters.toLocaleString('th-TH')} ม.)
            </div>
            <div style="font-size:11px;color:#1e293b;margin-top:3px;line-height:1.4;">
              <div><b style="color:#4338ca;">A:</b> ${escapeHtml(pair.roadA.highwayCode || `#${pair.roadA.sequenceNo}`)} · ${escapeHtml(pair.roadA.roadName || '-')}</div>
              <div><b style="color:#ea580c;">B:</b> ${escapeHtml(pair.roadB.highwayCode || `#${pair.roadB.sequenceNo}`)} · ${escapeHtml(pair.roadB.roadName || '-')}</div>
            </div>
            <div style="font-size:10px;color:#0369a1;margin-top:4px;font-weight:600;">
              คลิกเพื่อเทียบ 2 เส้นนี้บนแผนที่ หรือยืนยันว่าไม่ทับซ้อน
            </div>
          </div>
        `;
        pair.sharedSegments.forEach(seg => {
          if (seg.length < 2) return;
          const halo = L.polyline(seg, {
            color: '#fef08a',
            weight: 11,
            opacity: hasActiveSelection ? 0.28 : 0.9,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(group);
          const crimson = L.polyline(seg, {
            color: '#dc2626',
            weight: 5.5,
            opacity: hasActiveSelection ? 0.34 : 0.95,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(group);
          crimson.bindTooltip(overlapTooltip, { sticky: true, direction: 'top', opacity: 0.97 });
          halo.on('click', e => {
            L.DomEvent.stopPropagation(e);
            focusComparePair([pair.roadA.id, pair.roadB.id]);
          });
          crimson.on('click', e => {
            L.DomEvent.stopPropagation(e);
            focusComparePair([pair.roadA.id, pair.roadB.id]);
          });
        });
      });
    }
  }, [
    mappedProjects,
    mappedRepairs,
    mappedLocalRoads,
    showProjects,
    showSignboards,
    showRepairs,
    showLocalRoads,
    showOverlapHighlights,
    overlapAnalysis,
    comparedRoadsPair,
    singleFocusTarget,
    localRoads,
    selection
  ]);

  const mappedProjectIdsKey = useMemo(
    () => mappedProjects.map(m => m.project.id).join(','),
    [mappedProjects]
  );

  // Fit bounds when dataset changes (unless focusing on a specific item or compare mode)
  useEffect(() => {
    if (
      focusedLocalRoadId ||
      focusedMapTarget ||
      singleFocusTarget ||
      compareLocalRoadPair ||
      comparePairIds
    ) {
      return;
    }
    fitMapToAll();
  }, [
    mappedProjectIdsKey,
    mappedRepairs.length,
    showRepairs,
    focusedLocalRoadId,
    focusedMapTarget,
    singleFocusTarget,
    compareLocalRoadPair,
    comparePairIds
  ]);

  // If jumped directly from another registry with a focused target (or legacy focusedLocalRoadId), isolate & zoom to it
  useEffect(() => {
    const incoming: FocusedMapTarget | null =
      focusedMapTarget || (focusedLocalRoadId ? { kind: 'local_road', id: focusedLocalRoadId } : null);
    if (!incoming) return;

    focusSingleTarget(incoming);
    if (focusedMapTarget) onClearFocusedMapTarget?.();
    if (focusedLocalRoadId) onClearFocusedLocalRoad?.();
  }, [
    focusedMapTarget,
    focusedLocalRoadId,
    localRoads,
    mappedProjects,
    mappedRepairs,
    onClearFocusedMapTarget,
    onClearFocusedLocalRoad
  ]);

  // If jumped from LocalRoadsView to compare two overlapping roads on the map
  useEffect(() => {
    if (!compareLocalRoadPair) return;
    focusComparePair(compareLocalRoadPair);
    onClearCompareLocalRoadPair?.();
  }, [compareLocalRoadPair, onClearCompareLocalRoadPair]);

  const handleConfirmNonOverlap = (roadAId: string, roadBId: string, reason: string) => {
    const updated = buildUpdatedRoadsForClearance(
      localRoads,
      roadAId,
      roadBId,
      reason,
      currentUserName
    );
    if (updated.length === 0) return;
    if (onBatchUpdateLocalRoads) {
      onBatchUpdateLocalRoads(
        updated,
        'ยืนยันว่าสายทางไม่ได้ทับซ้อนจริง (วิ่งเลียบเคียงกัน) เรียบร้อยแล้ว'
      );
    } else if (onUpdateLocalRoad) {
      updated.forEach(r => onUpdateLocalRoad(r));
    }
  };

  const handleRevokeOverlapClearance = (roadAId: string, roadBId: string) => {
    const updated = buildUpdatedRoadsForRevokeClearance(localRoads, roadAId, roadBId);
    if (updated.length === 0) return;
    if (onBatchUpdateLocalRoads) {
      onBatchUpdateLocalRoads(updated, 'ยกเลิกการยืนยันสายทางเรียบร้อยแล้ว');
    } else if (onUpdateLocalRoad) {
      updated.forEach(r => onUpdateLocalRoad(r));
    }
  };

  const promptConfirmComparedPair = async () => {
    if (!comparedRoadsPair || !isAdmin) return;
    const { roadA, roadB } = comparedRoadsPair;
    const res = await Swal.fire({
      title: 'ยืนยันสายทางไม่ทับซ้อนจริง',
      html: `<div class="text-xs text-slate-600 text-left space-y-2">
        <p>คู่สายทาง: <b>${escapeHtml(roadA.highwayCode || `#${roadA.sequenceNo}`)}</b> และ <b>${escapeHtml(
        roadB.highwayCode || `#${roadB.sequenceNo}`
      )}</b></p>
        <p>หากตรวจสอบแล้วพบว่าถนนเพียงวิ่งเลียบเคียงกันในช่วงระยะหนึ่ง ระบบจะเก็บประวัติการยืนยันและซ่อนจุดเตือนสีแดงของคู่นี้</p>
      </div>`,
      input: 'text',
      inputValue: DEFAULT_PARALLEL_CLEARANCE_REASONS[0],
      inputLabel: 'เหตุผล / หมายเหตุการตรวจสอบ',
      inputPlaceholder: 'ระบุเหตุผล เช่น ถนนวิ่งเลียบเคียงกันคนละฝั่งคลอง...',
      showCancelButton: true,
      confirmButtonColor: '#059669',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'บันทึกการยืนยัน',
      cancelButtonText: 'ยกเลิก'
    });
    if (res.isConfirmed) {
      handleConfirmNonOverlap(
        roadA.id,
        roadB.id,
        String(res.value || '').trim() || DEFAULT_PARALLEL_CLEARANCE_REASONS[0]
      );
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
      {/* Map Toolbar */}
      <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Layer Switcher */}
          <div className="inline-flex flex-wrap items-center p-0.5 bg-slate-200/80 rounded-lg gap-0.5">
            <button
              type="button"
              onClick={() => setBaseLayer('street')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1 ${
                baseLayer === 'street'
                  ? 'bg-white text-emerald-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="แผนที่ลายเส้นถนน (OpenStreetMap)"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>แผนที่ถนน</span>
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('satellite')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1 ${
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
              onClick={() => setBaseLayer('google_hybrid')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1 ${
                baseLayer === 'google_hybrid'
                  ? 'bg-white text-indigo-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="ภาพถ่ายดาวเทียมพร้อมชื่อถนนและสถานที่จาก Google (Hybrid)"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Google ดาวเทียม (Hybrid)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowProjects(prev => {
                const next = !prev;
                if (!next && selection?.kind === 'project') {
                  setSelection(null);
                }
                return next;
              });
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1 ${
              showProjects
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 shadow-2xs'
                : 'bg-white text-slate-500 border-slate-300 hover:text-slate-700'
            }`}
            title="เปิด/ปิดชั้นข้อมูลพิกัดและเส้นทางโครงการในปีงบประมาณที่เลือก"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>พิกัดโครงการ ({mappedProjects.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSignboards(prev => !prev)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1 ${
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
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1 ${
                showRepairs
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : 'bg-white text-slate-500 border-slate-300'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>จุดแจ้งซ่อม ({mappedRepairs.length})</span>
            </button>
          )}

          {mappedLocalRoads.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowLocalRoads(prev => {
                  const next = !prev;
                  if (!next && selection?.kind === 'local_road') {
                    setSelection(null);
                  }
                  return next;
                });
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                showLocalRoads
                  ? 'bg-indigo-50 text-indigo-800 border-indigo-300 shadow-2xs'
                  : 'bg-white text-slate-500 border-slate-300 hover:text-slate-700'
              }`}
              title="เปิด/ปิดชั้นข้อมูลหมุดและแนวสายทางหลวงท้องถิ่น อบต.ไร่ใต้"
            >
              <Route className="w-3.5 h-3.5" />
              <span>ทางหลวงท้องถิ่น ({mappedLocalRoads.length})</span>
            </button>
          )}

          {overlapAnalysis.unresolvedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowOverlapHighlights(prev => {
                  const next = !prev;
                  if (next) setShowLocalRoads(true);
                  return next;
                });
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                showOverlapHighlights
                  ? 'bg-rose-50 text-rose-800 border-rose-300 shadow-2xs'
                  : 'bg-white text-slate-600 border-slate-300 hover:text-rose-700 hover:border-rose-200'
              }`}
              title="เน้นสีแดงบริเวณสายทางที่ยังรอตรวจสอบการทับซ้อน (เกิน 50 ม.)"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
              <span className="tabular-nums">จุดทับซ้อน ({overlapAnalysis.unresolvedCount})</span>
            </button>
          )}

          {localRoads.length >= 2 && (
            <button
              type="button"
              onClick={() => setIsOverlapModalOpen(true)}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              title="เปิดตารางตรวจสอบรายชื่อสายทางที่วิ่งทับซ้อนกันและเทียบ 2 เส้นบนแผนที่"
            >
              <GitCompareArrows className="w-3.5 h-3.5 text-rose-600" />
              <span>ดูรายการทับซ้อน</span>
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
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>ซูมดูทั้งหมด</span>
          </button>
        </div>
      </div>

      {/* Isolated 2-Road Compare Mode Banner */}
      {comparedRoadsPair && (
        <div className="px-4 py-2.5 bg-slate-900 text-white border-b border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
            <span className="font-bold text-rose-300 inline-flex items-center gap-1.5 whitespace-nowrap">
              <GitCompareArrows className="w-4 h-4" />
              <span>โหมดเทียบ 2 สายทาง</span>
            </span>

            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span className="w-3 h-3 rounded-full bg-indigo-500 border border-white shrink-0" />
              <span className="font-semibold text-indigo-200 truncate max-w-[260px]">
                A: {comparedRoadsPair.roadA.highwayCode || `#${comparedRoadsPair.roadA.sequenceNo}`} · {comparedRoadsPair.roadA.roadName || '-'}
              </span>
            </span>

            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span className="w-3 h-3 rounded-full bg-orange-500 border border-white shrink-0" />
              <span className="font-semibold text-orange-200 truncate max-w-[260px]">
                B: {comparedRoadsPair.roadB.highwayCode || `#${comparedRoadsPair.roadB.sequenceNo}`} · {comparedRoadsPair.roadB.roadName || '-'}
              </span>
            </span>

            <span className="inline-flex items-center gap-1.5 tabular-nums">
              {comparedRoadsPair.overlapPair?.isCleared ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-bold text-emerald-300">
                    ยืนยันแล้วว่าไม่ทับซ้อนจริง ({comparedRoadsPair.overlapPair.clearance?.reason})
                  </span>
                </>
              ) : (
                <>
                  <span className="w-3 h-1.5 rounded-full bg-red-500 ring-2 ring-yellow-300 shrink-0" />
                  <span className="font-bold text-amber-200">
                    {comparedRoadsPair.overlapPair
                      ? `ช่วงทับซ้อน ~${comparedRoadsPair.overlapPair.overlapMeters.toLocaleString('th-TH')} ม. (A ${comparedRoadsPair.overlapPair.overlapPercentA}% · B ${comparedRoadsPair.overlapPair.overlapPercentB}%)`
                      : 'ไม่พบช่วงทับซ้อน ≥ 30 ม.'}
                  </span>
                </>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {isAdmin &&
              (onBatchUpdateLocalRoads || onUpdateLocalRoad) &&
              (comparedRoadsPair.overlapPair?.isCleared ? (
                <button
                  type="button"
                  onClick={() =>
                    handleRevokeOverlapClearance(
                      comparedRoadsPair.roadA.id,
                      comparedRoadsPair.roadB.id
                    )
                  }
                  className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-emerald-200 font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>ยกเลิกการยืนยัน</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={promptConfirmComparedPair}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
                  title="ยืนยันว่าถนนแค่เลียบเคียงกันในช่วงระยะหนึ่ง ไม่ใช่การทับซ้อนจริง"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>ยืนยันไม่ทับซ้อนจริง</span>
                </button>
              ))}
            {isAdmin && onUpdateLocalRoad && (
              <>
                <button
                  type="button"
                  onClick={() => setEditingLocalRoad(comparedRoadsPair.roadA)}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Move className="w-3.5 h-3.5" />
                  <span>แก้เส้น A (Hybrid)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingLocalRoad(comparedRoadsPair.roadB)}
                  className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Move className="w-3.5 h-3.5" />
                  <span>แก้เส้น B (Hybrid)</span>
                </button>
              </>
            )}
            {onReturnToDetail && (
              <button
                type="button"
                onClick={onReturnToDetail}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{returnToDetailLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setComparePairIds(null);
                onExitFocusMode?.();
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>ออกจากโหมดเทียบ</span>
            </button>
          </div>
        </div>
      )}

      {/* Isolated Single-Item Focus Mode Banner */}
      {!comparedRoadsPair && singleFocusSummary && (
        <div className="px-4 py-2.5 bg-slate-900 text-white border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
            <span className="font-bold text-sky-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
              <MapPin className="w-4 h-4" />
              <span>แสดงเฉพาะ{singleFocusSummary.kindLabel}ที่เลือก:</span>
            </span>
            <span className="font-mono font-bold text-amber-200 whitespace-nowrap">
              {singleFocusSummary.code}
            </span>
            <span className="font-semibold text-white truncate max-w-[420px]">
              {singleFocusSummary.title}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onReturnToDetail && (
              <button
                type="button"
                onClick={onReturnToDetail}
                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{returnToDetailLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={exitSingleFocusMode}
              className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>แสดงทุกสายทางบนแผนที่</span>
            </button>
          </div>
        </div>
      )}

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
              <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[9px] font-bold">อ / จ</span>
              <span>งานอาคาร / พิกัดจุดเดียว</span>
            </span>
            {showLocalRoads && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-1.5 rounded-full bg-blue-600 inline-block" />
                <span className="font-semibold text-blue-800">ทางหลวงท้องถิ่น (สายหลัก/สายรอง)</span>
              </span>
            )}
            {(showOverlapHighlights || comparedRoadsPair) && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-1.5 rounded-full bg-red-600 ring-2 ring-yellow-300 inline-block" />
                <span className="font-semibold text-rose-700">ช่วงสายทางวิ่งทับซ้อน (คลิกเพื่อเทียบ 2 เส้น)</span>
              </span>
            )}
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

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={fitSelectedEntryBounds}
                  className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>ซูมพอดีสายนี้</span>
                </button>
                {!singleFocusTarget && (
                  <button
                    type="button"
                    onClick={() =>
                      focusSingleTarget({ kind: 'project', id: selectedProjectEntry.project.id })
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    <span>แสดงเฉพาะสายนี้</span>
                  </button>
                )}
              </div>

              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/80 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">สถานที่:</span>
                  <span className="font-semibold text-slate-800 text-right">
                    {selectedProjectEntry.project.location || '-'}
                  </span>
                </div>
                <div className="pt-1.5 border-t border-slate-200/70 space-y-0.5">
                  <div className="text-slate-500">รายละเอียดโครงการ (ขนาด/ปริมาณ):</div>
                  <div className="font-medium text-slate-800 leading-relaxed whitespace-pre-line">
                    {selectedProjectEntry.project.description || '-'}
                  </div>
                </div>
                <div className="pt-1.5 border-t border-slate-200/70 flex justify-between gap-2">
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

        {selectedLocalRoadEntry && (
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white p-4 sm:p-5 flex flex-col justify-between space-y-4 max-h-[590px] overflow-y-auto">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="text-xs font-mono font-bold text-indigo-800">
                    ทางหลวงท้องถิ่น · {selectedLocalRoadEntry.road.highwayCode || `#${selectedLocalRoadEntry.road.sequenceNo}`}
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                    {selectedLocalRoadEntry.road.roadName || 'ไม่ระบุชื่อถนน'}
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

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span
                  className={`px-2 py-0.5 rounded-md font-bold border ${
                    selectedLocalRoadEntry.road.hasRegistry
                      ? 'bg-blue-100 text-blue-800 border-blue-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {selectedLocalRoadEntry.road.hasRegistry
                    ? 'มีทะเบียนทางหลวงท้องถิ่น'
                    : 'ไม่มีทะเบียนทางหลวงท้องถิ่น'}
                </span>
                {selectedLocalRoadEntry.road.roadClass && (
                  <span className="px-2 py-0.5 rounded-md font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                    สาย{selectedLocalRoadEntry.road.roadClass}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-md font-mono text-[11px] bg-slate-100 text-slate-600">
                  ลำดับที่ {selectedLocalRoadEntry.road.sequenceNo}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={fitSelectedEntryBounds}
                  className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>ซูมพอดีสายนี้</span>
                </button>
                {!singleFocusTarget && (
                  <button
                    type="button"
                    onClick={() =>
                      focusSingleTarget({ kind: 'local_road', id: selectedLocalRoadEntry.road.id })
                    }
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    <span>แสดงเฉพาะสายนี้</span>
                  </button>
                )}
              </div>

              <div className="bg-blue-50/50 rounded-xl p-3 border border-blue-200/80 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">ระยะทางรวม:</span>
                  <span className="font-bold text-blue-900 tabular-nums">
                    {formatRoadMeters(selectedLocalRoadEntry.road.totalLengthMeters, true)}
                  </span>
                </div>
                {selectedLocalRoadEntry.road.routePath &&
                  selectedLocalRoadEntry.road.routePath.length >= 2 && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">ความยาวแนวถนนบนแผนที่:</span>
                      <span className="font-bold text-indigo-700 tabular-nums inline-flex items-center gap-1">
                        <Route className="w-3.5 h-3.5" />
                        {formatDistanceThai(selectedLocalRoadEntry.routeDistanceMeters)} (
                        {selectedLocalRoadEntry.road.routePath.length} จุด)
                      </span>
                    </div>
                  )}
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">ความกว้างเฉลี่ย / เลน:</span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    {selectedLocalRoadEntry.road.widthMeters != null
                      ? `${selectedLocalRoadEntry.road.widthMeters} ม.`
                      : '-'}{' '}
                    /{' '}
                    {selectedLocalRoadEntry.road.lanes != null
                      ? `${selectedLocalRoadEntry.road.lanes} เลน`
                      : '-'}
                  </span>
                </div>
                <div className="pt-1.5 border-t border-blue-200/60 space-y-1">
                  <div className="text-slate-500">รายละเอียดผิวถนน (เมตร):</div>
                  <div className="flex flex-wrap gap-1">
                    {getRoadSurfaceTags(selectedLocalRoadEntry.road).map(tag => (
                      <span
                        key={tag.key}
                        className={`px-2 py-0.5 rounded border text-[11px] font-semibold tabular-nums ${tag.badgeClass}`}
                      >
                        {tag.label}: {tag.meters.toLocaleString('th-TH')} ม.
                      </span>
                    ))}
                  </div>
                </div>
                <div className="pt-1.5 border-t border-blue-200/60 flex justify-between gap-2">
                  <span className="text-slate-500">การจัดตั้ง:</span>
                  <span className="font-semibold text-slate-800 text-right">
                    {selectedLocalRoadEntry.road.establishmentType || '-'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">ท่อระบายน้ำ / ไฟส่องสว่าง:</span>
                  <span className="font-semibold text-slate-800">
                    {selectedLocalRoadEntry.road.drainage || 'ไม่มี'} / {selectedLocalRoadEntry.road.lighting || 'ไม่มี'}
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                {selectedLocalRoadEntry.start && (
                  <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-indigo-900">พิกัดจุดเริ่มต้นสายทาง</div>
                      <div className="font-mono text-[11px] text-indigo-800">
                        {selectedLocalRoadEntry.start[0].toFixed(6)}, {selectedLocalRoadEntry.start[1].toFixed(6)}
                      </div>
                    </div>
                    <a
                      href={getPointUrl(
                        String(selectedLocalRoadEntry.start[0]),
                        String(selectedLocalRoadEntry.start[1])
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>นำทาง</span>
                    </a>
                  </div>
                )}

                {selectedLocalRoadEntry.end && (
                  <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sky-900">พิกัดจุดสิ้นสุดสายทาง</div>
                      <div className="font-mono text-[11px] text-sky-800">
                        {selectedLocalRoadEntry.end[0].toFixed(6)}, {selectedLocalRoadEntry.end[1].toFixed(6)}
                      </div>
                    </div>
                    <a
                      href={getPointUrl(
                        String(selectedLocalRoadEntry.end[0]),
                        String(selectedLocalRoadEntry.end[1])
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>นำทาง</span>
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 space-y-2">
              {isAdmin &&
                onUpdateLocalRoad &&
                selectedLocalRoadEntry.start &&
                selectedLocalRoadEntry.end && (
                  <button
                    type="button"
                    disabled={isSnappingLocalRoadId === selectedLocalRoadEntry.road.id}
                    onClick={async () => {
                      const entry = selectedLocalRoadEntry;
                      if (!entry.start || !entry.end) return;
                      setIsSnappingLocalRoadId(entry.road.id);
                      setLocalRoadSnapFeedback(null);
                      const res = await fetchOsrmRoadRoute(entry.start, entry.end);
                      setIsSnappingLocalRoadId(null);
                      if (!res || res.coords.length < 2) {
                        setLocalRoadSnapFeedback({
                          roadId: entry.road.id,
                          type: 'error',
                          message:
                            'ไม่พบแนวถนนสาธารณะระหว่างจุดทั้งสอง สามารถกดแก้ไขสายทางเพื่อวาดเส้นด้วยมือได้'
                        });
                        return;
                      }
                      onUpdateLocalRoad({
                        ...entry.road,
                        routePath: res.coords,
                        updatedAt: new Date().toISOString()
                      });
                      setLocalRoadSnapFeedback({
                        roadId: entry.road.id,
                        type: 'success',
                        message: `ดึงแนวถนนสำเร็จ (${res.coords.length} จุด · ${formatDistanceThai(
                          res.distanceMeters
                        )})`
                      });
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
                  >
                    {isSnappingLocalRoadId === selectedLocalRoadEntry.road.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>
                      {selectedLocalRoadEntry.road.routePath &&
                      selectedLocalRoadEntry.road.routePath.length >= 2
                        ? 'ดึงแนวถนนใหม่อัตโนมัติ'
                        : 'ดึงแนวถนนอัตโนมัติ'}
                    </span>
                  </button>
                )}

              {isAdmin && onUpdateLocalRoad && (
                <button
                  type="button"
                  onClick={() => setEditingLocalRoad(selectedLocalRoadEntry.road)}
                  className="w-full py-2 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Move className="w-4 h-4" />
                  <span>ดึงลากแก้แนวเส้นบนแผนที่ (Hybrid)</span>
                </button>
              )}

              {localRoadSnapFeedback &&
                localRoadSnapFeedback.roadId === selectedLocalRoadEntry.road.id && (
                  <div
                    className={`px-3 py-2 rounded-xl border text-[11px] font-medium ${
                      localRoadSnapFeedback.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    {localRoadSnapFeedback.message}
                  </div>
                )}

              {selectedLocalRoadEntry.start && selectedLocalRoadEntry.end && (
                <a
                  href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
                    `${selectedLocalRoadEntry.start[0]},${selectedLocalRoadEntry.start[1]}`
                  )}&destination=${encodeURIComponent(
                    `${selectedLocalRoadEntry.end[0]},${selectedLocalRoadEntry.end[1]}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition"
                >
                  <Compass className="w-4 h-4" />
                  <span>เปิดดูเส้นทางทั้งหมดใน Google Maps</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Empty Coordinates Notice */}
      {showProjects && mappedProjects.length === 0 && (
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
      {/* Hybrid Drag-and-Cut Editor Modal for Local Road */}
      {editingLocalRoad && onUpdateLocalRoad && (
        <Suspense fallback={null}>
          <LazyCoordinatePickerMapModal
            isOpen={Boolean(editingLocalRoad)}
            projectTitle={
              editingLocalRoad.roadName ||
              editingLocalRoad.highwayCode ||
              `สายทางลำดับที่ ${editingLocalRoad.sequenceNo}`
            }
            initialStartPoint={
              editingLocalRoad.startLat && editingLocalRoad.startLng
                ? { lat: editingLocalRoad.startLat, lng: editingLocalRoad.startLng }
                : undefined
            }
            initialEndPoint={
              editingLocalRoad.endLat && editingLocalRoad.endLng
                ? { lat: editingLocalRoad.endLat, lng: editingLocalRoad.endLng }
                : undefined
            }
            initialRoutePath={editingLocalRoad.routePath}
            initialMode="editRoute"
            hideSignboardTool={true}
            registeredLengthMeters={editingLocalRoad.totalLengthMeters}
            onClose={() => setEditingLocalRoad(null)}
            onApply={res => {
              onUpdateLocalRoad({
                ...editingLocalRoad,
                startLat: res.startPoint?.lat ?? editingLocalRoad.startLat,
                startLng: res.startPoint?.lng ?? editingLocalRoad.startLng,
                endLat: res.endPoint?.lat ?? editingLocalRoad.endLat,
                endLng: res.endPoint?.lng ?? editingLocalRoad.endLng,
                routePath: res.routePath,
                updatedAt: new Date().toISOString()
              });
              setLocalRoadSnapFeedback({
                roadId: editingLocalRoad.id,
                type: 'success',
                message: res.routePath
                  ? `บันทึกแนวเส้นทางที่ปรับแก้แล้ว (${res.routePath.length} จุด)`
                  : 'อัปเดตพิกัดสายทางเรียบร้อยแล้ว'
              });
              setEditingLocalRoad(null);
            }}
          />
        </Suspense>
      )}

      {/* Road Overlap Inspector Modal */}
      <RoadOverlapModal
        isOpen={isOverlapModalOpen}
        roads={localRoads}
        onlyRegistered={true}
        isAdmin={isAdmin}
        onClose={() => setIsOverlapModalOpen(false)}
        onCompareOnMap={(roadAId, roadBId) => {
          setIsOverlapModalOpen(false);
          focusComparePair([roadAId, roadBId]);
        }}
        onConfirmNonOverlap={handleConfirmNonOverlap}
        onRevokeClearance={handleRevokeOverlapClearance}
      />
    </div>
  );
};
