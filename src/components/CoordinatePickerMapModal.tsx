import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Swal from 'sweetalert2';
import {
  Check,
  Crosshair,
  Flag,
  Globe,
  Layers,
  Loader2,
  MapPin,
  Move,
  Navigation,
  Route,
  Scissors,
  Signpost,
  Trash2,
  Undo2,
  X
} from 'lucide-react';
import { ProjectCoordinatePoint } from '../types/project';
import {
  RAI_TAI_DEFAULT_CENTER,
  calculatePolylineDistanceMeters,
  fetchOsrmRouteWithViaPoints,
  formatDistanceThai,
  parseCoordPoint,
  roundCoord
} from '../utils/mapGeometry';
import { formatRoadMeters } from '../utils/localRoadCsvParser';

export type PickerToolMode =
  | 'startPoint'
  | 'endPoint'
  | 'viaPoints'
  | 'signboardPoint'
  | 'routePath'
  | 'editRoute';

type EditRouteSubMode = 'drag' | 'cutRange' | 'deletePoint';

interface CoordinatePickerMapModalProps {
  isOpen: boolean;
  projectTitle?: string;
  initialStartPoint?: ProjectCoordinatePoint;
  initialEndPoint?: ProjectCoordinatePoint;
  initialSignboardPoint?: ProjectCoordinatePoint;
  initialRoutePath?: [number, number][];
  initialMode?: PickerToolMode;
  hideSignboardTool?: boolean;
  registeredLengthMeters?: number;
  onClose: () => void;
  onApply: (result: {
    startPoint?: ProjectCoordinatePoint;
    endPoint?: ProjectCoordinatePoint;
    signboardPoint?: ProjectCoordinatePoint;
    routePath?: [number, number][];
  }) => void;
}

function makeEditorPin(color: string, label: string): L.DivIcon {
  const width = 22;
  const height = 29;
  return L.divIcon({
    className: 'picker-pin',
    html: `<svg width="${width}" height="${height}" viewBox="0 0 28 36" style="display:block;overflow:visible;filter:drop-shadow(0 1.5px 3px rgba(0,0,0,0.38));"><path d="M14 1.5C7.1 1.5 1.5 7.1 1.5 14c0 9.1 12.5 20.5 12.5 20.5S26.5 23.1 26.5 14C26.5 7.1 20.9 1.5 14 1.5z" fill="${color}" stroke="#ffffff" stroke-width="1.7" /><text x="14" y="14" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="Sarabun,sans-serif" font-size="12" font-weight="500">${label}</text></svg>`,
    iconSize: [width, height],
    iconAnchor: [width / 2, height],
    tooltipAnchor: [0, -Math.round(height * 0.88)]
  });
}

function makeVertexHandleIcon(variant: 'drag' | 'delete' | 'cutSelected' | 'cutCandidate'): L.DivIcon {
  const fill =
    variant === 'cutSelected'
      ? '#f59e0b'
      : variant === 'delete'
      ? '#e11d48'
      : variant === 'cutCandidate'
      ? '#fb923c'
      : '#0284c7';
  const ring = variant === 'cutSelected' ? '#fef08a' : '#ffffff';
  const size = variant === 'cutSelected' ? 16 : 13;

  return L.divIcon({
    className: 'route-vertex-handle',
    html: `<div style="width:22px;height:22px;display:flex;align-items:center;justify-content:center;cursor:${
      variant === 'drag' ? 'grab' : 'pointer'
    };"><span style="width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:2.5px solid ${ring};box-shadow:0 1px 4px rgba(15,23,42,0.45);display:block;"></span></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    tooltipAnchor: [0, -10]
  });
}

function makeMidpointHandleIcon(): L.DivIcon {
  return L.divIcon({
    className: 'route-midpoint-handle',
    html: `<div style="width:20px;height:20px;display:flex;align-items:center;justify-content:center;cursor:grab;"><span style="width:14px;height:14px;border-radius:9999px;background:rgba(255,255,255,0.92);border:1.8px solid #0284c7;box-shadow:0 1px 3px rgba(15,23,42,0.35);color:#0369a1;font-size:11px;font-weight:700;line-height:11px;display:flex;align-items:center;justify-content:center;">+</span></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    tooltipAnchor: [0, -9]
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
  hideSignboardTool = false,
  registeredLengthMeters,
  onClose,
  onApply
}) => {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<{
    satellite: L.LayerGroup;
    googleHybrid: L.TileLayer;
    street: L.TileLayer;
  } | null>(null);
  const drawGroupRef = useRef<L.FeatureGroup | null>(null);
  const casingLineRef = useRef<L.Polyline | null>(null);
  const coreLineRef = useRef<L.Polyline | null>(null);

  const [mode, setMode] = useState<PickerToolMode>(initialMode);
  const modeRef = useRef<PickerToolMode>(initialMode);
  const [editSubMode, setEditSubMode] = useState<EditRouteSubMode>('drag');
  const [cutStartIdx, setCutStartIdx] = useState<number | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [baseLayer, setBaseLayer] = useState<'satellite' | 'google_hybrid' | 'street'>('google_hybrid');
  const [isSnappingRoad, setIsSnappingRoad] = useState(false);

  const [startPt, setStartPt] = useState<ProjectCoordinatePoint | undefined>(initialStartPoint);
  const [endPt, setEndPt] = useState<ProjectCoordinatePoint | undefined>(initialEndPoint);
  const [signPt, setSignPt] = useState<ProjectCoordinatePoint | undefined>(initialSignboardPoint);
  const [viaPts, setViaPts] = useState<[number, number][]>([]);
  const [routePts, setRoutePts] = useState<[number, number][]>(initialRoutePath || []);
  const routePtsRef = useRef<[number, number][]>(initialRoutePath || []);
  const [routeHistory, setRouteHistory] = useState<[number, number][][]>([]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    routePtsRef.current = routePts;
  }, [routePts]);

  const commitRoutePts = useCallback(
    (updater: [number, number][] | ((prev: [number, number][]) => [number, number][])) => {
      setRoutePts(prev => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        setRouteHistory(hist => [...hist.slice(-29), prev]);
        return next;
      });
    },
    []
  );

  const handleUndoRoute = useCallback(() => {
    setCutStartIdx(null);
    setRouteHistory(hist => {
      if (hist.length === 0) return hist;
      const previous = hist[hist.length - 1];
      setRoutePts(previous);
      setStatusNotice('ย้อนกลับขั้นตอนก่อนหน้าแล้ว');
      return hist.slice(0, -1);
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const sCoord = parseCoordPoint(initialStartPoint);
    const eCoord = parseCoordPoint(initialEndPoint);
    const seededRoute =
      initialRoutePath && initialRoutePath.length >= 2
        ? initialRoutePath
        : initialMode === 'editRoute' && sCoord && eCoord
        ? [sCoord, eCoord]
        : initialRoutePath || [];

    setMode(initialMode);
    setEditSubMode('drag');
    setCutStartIdx(null);
    setStatusNotice(null);
    setStartPt(initialStartPoint);
    setEndPt(initialEndPoint);
    setSignPt(initialSignboardPoint);
    setViaPts([]);
    setRoutePts(seededRoute);
    setRouteHistory([]);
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

    googleHybrid.addTo(map);
    const drawGroup = L.featureGroup().addTo(map);

    // Fit nicely to initial route or start/end bounds
    if (initialRoutePath && initialRoutePath.length >= 2) {
      map.fitBounds(L.latLngBounds(initialRoutePath), { padding: [48, 48], maxZoom: 18 });
    } else if (sCoord && eCoord) {
      map.fitBounds(L.latLngBounds([sCoord, eCoord]), { padding: [48, 48], maxZoom: 17 });
    }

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
      } else if (activeMode === 'viaPoints') {
        setViaPts(prev => [...prev, [lat, lng]]);
        setStatusNotice(
          'เพิ่มจุดบังคับผ่านแล้ว — ลากปรับตำแหน่งบนแผนที่ได้ หรือกด "ดึงแนวถนนผ่านจุดบังคับ"'
        );
      } else if (activeMode === 'routePath') {
        commitRoutePts(prev => [...prev, [lat, lng]]);
      }
    });

    mapRef.current = map;
    layersRef.current = { satellite: satGroup, googleHybrid, street: osm };
    drawGroupRef.current = drawGroup;

    const t = window.setTimeout(() => map.invalidateSize(), 150);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && mapElRef.current) {
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize();
      });
      resizeObserver.observe(mapElRef.current);
    }

    return () => {
      window.clearTimeout(t);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
      drawGroupRef.current = null;
      casingLineRef.current = null;
      coreLineRef.current = null;
    };
  }, [isOpen, commitRoutePts]);

  // Switch tile layer
  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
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

  // Redraw points, polyline, draggable vertices, and midpoint handles
  useEffect(() => {
    const group = drawGroupRef.current;
    if (!group) return;
    group.clearLayers();
    casingLineRef.current = null;
    coreLineRef.current = null;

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
      const casing = L.polyline(effectiveLine, {
        color: '#ffffff',
        weight: 8.5,
        opacity: 0.92,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(group);
      const core = L.polyline(effectiveLine, {
        color: mode === 'editRoute' ? '#0ea5e9' : '#0284c7',
        weight: 5,
        opacity: 1,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(group);

      casingLineRef.current = casing;
      coreLineRef.current = core;
    }

    if (sCoord) {
      const startTooltip =
        !eCoord && routePts.length < 2
          ? 'จุดเริ่มต้น / จุดดำเนินการหลัก'
          : 'จุดเริ่มต้น';
      L.marker(sCoord, { icon: makeEditorPin('#10b981', 'ร') })
        .bindTooltip(startTooltip)
        .addTo(group);
    }
    if (eCoord) {
      L.marker(eCoord, { icon: makeEditorPin('#f43f5e', 'ส') })
        .bindTooltip('จุดสิ้นสุด')
        .addTo(group);
    }
    if (gCoord) {
      L.marker(gCoord, { icon: makeEditorPin('#9333ea', 'ป') })
        .bindTooltip('ป้ายโครงการ')
        .addTo(group);
    }

    // Via Points (waypoints) & guide line when not in editRoute mode
    if (viaPts.length > 0 && mode !== 'editRoute') {
      const guideCoords: [number, number][] = [
        ...(sCoord ? [sCoord] : []),
        ...viaPts,
        ...(eCoord ? [eCoord] : [])
      ];
      if (guideCoords.length >= 2) {
        L.polyline(guideCoords, {
          color: '#f59e0b',
          weight: 2.5,
          opacity: 0.85,
          dashArray: '6 6'
        }).addTo(group);
      }

      viaPts.forEach((vPt, idx) => {
        const vMarker = L.marker(vPt, {
          icon: makeEditorPin('#d97706', String(idx + 1)),
          draggable: mode === 'viaPoints',
          zIndexOffset: 260
        }).addTo(group);

        vMarker.bindTooltip(
          mode === 'viaPoints'
            ? `จุดบังคับผ่านที่ ${idx + 1} · ลากเพื่อย้ายตำแหน่ง (คลิกขวาเพื่อลบ)`
            : `จุดบังคับผ่านที่ ${idx + 1}`,
          { direction: 'top', opacity: 0.96 }
        );

        if (mode === 'viaPoints') {
          vMarker.on('dragend', (ev: L.LeafletEvent) => {
            const ll = (ev.target as L.Marker).getLatLng();
            const moved: [number, number] = [roundCoord(ll.lat), roundCoord(ll.lng)];
            setViaPts(prev => prev.map((p, i) => (i === idx ? moved : p)));
            setStatusNotice(`ย้ายจุดบังคับผ่านที่ ${idx + 1} แล้ว`);
          });
          vMarker.on('contextmenu', () => {
            setViaPts(prev => prev.filter((_, i) => i !== idx));
            setStatusNotice(`ลบจุดบังคับผ่านที่ ${idx + 1} ออกแล้ว`);
          });
        }
      });
    }

    // Route vertices & interactive handles
    if (mode === 'editRoute' && routePts.length > 0) {
      // Midpoint "+" handles between consecutive vertices (only in drag sub-mode)
      if (editSubMode === 'drag' && routePts.length >= 2) {
        for (let i = 0; i < routePts.length - 1; i += 1) {
          const pA = routePts[i];
          const pB = routePts[i + 1];
          const segMeters = calculatePolylineDistanceMeters([pA, pB]);
          if (segMeters < 10) continue;

          const midLat = roundCoord((pA[0] + pB[0]) / 2);
          const midLng = roundCoord((pA[1] + pB[1]) / 2);

          const midMarker = L.marker([midLat, midLng], {
            icon: makeMidpointHandleIcon(),
            draggable: true,
            zIndexOffset: 200
          }).addTo(group);

          midMarker.bindTooltip(`ลากเพื่อดึงเพิ่มจุดดัดโค้ง (ช่วง #${i + 1}–#${i + 2})`, {
            direction: 'top',
            opacity: 0.95
          });

          let midDragged = false;
          midMarker.on('dragstart', () => {
            midDragged = true;
          });
          midMarker.on('drag', (ev: L.LeafletEvent) => {
            const target = ev.target as L.Marker;
            const ll = target.getLatLng();
            const liveCoords: [number, number][] = [
              ...routePtsRef.current.slice(0, i + 1),
              [roundCoord(ll.lat), roundCoord(ll.lng)],
              ...routePtsRef.current.slice(i + 1)
            ];
            casingLineRef.current?.setLatLngs(liveCoords);
            coreLineRef.current?.setLatLngs(liveCoords);
          });
          midMarker.on('dragend', (ev: L.LeafletEvent) => {
            const target = ev.target as L.Marker;
            const ll = target.getLatLng();
            const inserted: [number, number] = [roundCoord(ll.lat), roundCoord(ll.lng)];
            commitRoutePts(prev => [...prev.slice(0, i + 1), inserted, ...prev.slice(i + 1)]);
            setStatusNotice(`เพิ่มจุดดัดโค้งใหม่หลังจุดที่ ${i + 1} แล้ว`);
            window.setTimeout(() => {
              midDragged = false;
            }, 0);
          });
          midMarker.on('click', () => {
            if (midDragged) return;
            commitRoutePts(prev => [
              ...prev.slice(0, i + 1),
              [midLat, midLng],
              ...prev.slice(i + 1)
            ]);
            setStatusNotice(`เพิ่มจุดกึ่งกลางหลังจุดที่ ${i + 1} แล้ว`);
          });
        }
      }

      // Main vertex handles
      routePts.forEach((pt, idx) => {
        const variant =
          editSubMode === 'deletePoint'
            ? 'delete'
            : editSubMode === 'cutRange'
            ? cutStartIdx === idx
              ? 'cutSelected'
              : 'cutCandidate'
            : 'drag';

        const marker = L.marker(pt, {
          icon: makeVertexHandleIcon(variant),
          draggable: editSubMode === 'drag',
          zIndexOffset: cutStartIdx === idx ? 500 : 350
        }).addTo(group);

        if (editSubMode === 'drag') {
          marker.bindTooltip(`จุดที่ ${idx + 1} · ลากเพื่อขยับ (คลิกขวาเพื่อลบ)`, {
            direction: 'top',
            opacity: 0.95
          });

          marker.on('drag', (ev: L.LeafletEvent) => {
            const target = ev.target as L.Marker;
            const ll = target.getLatLng();
            const liveCoords = routePtsRef.current.map((p, i) =>
              i === idx ? ([roundCoord(ll.lat), roundCoord(ll.lng)] as [number, number]) : p
            );
            casingLineRef.current?.setLatLngs(liveCoords);
            coreLineRef.current?.setLatLngs(liveCoords);
          });

          marker.on('dragend', (ev: L.LeafletEvent) => {
            const target = ev.target as L.Marker;
            const ll = target.getLatLng();
            const moved: [number, number] = [roundCoord(ll.lat), roundCoord(ll.lng)];
            commitRoutePts(prev => prev.map((p, i) => (i === idx ? moved : p)));
            setStatusNotice(`ขยับจุดที่ ${idx + 1} เรียบร้อย`);
          });

          marker.on('contextmenu', () => {
            if (routePtsRef.current.length <= 2) {
              setStatusNotice('ต้องเหลืออย่างน้อย 2 จุดเพื่อแสดงเป็นเส้นทาง');
              return;
            }
            commitRoutePts(prev => prev.filter((_, i) => i !== idx));
            setStatusNotice(`ลบจุดที่ ${idx + 1} ออกแล้ว`);
          });
        } else if (editSubMode === 'deletePoint') {
          marker.bindTooltip(`คลิกเพื่อลบจุดที่ ${idx + 1}`, {
            direction: 'top',
            opacity: 0.95
          });
          marker.on('click', () => {
            if (routePtsRef.current.length <= 2) {
              setStatusNotice('ต้องเหลืออย่างน้อย 2 จุดเพื่อแสดงเป็นเส้นทาง');
              return;
            }
            commitRoutePts(prev => prev.filter((_, i) => i !== idx));
            setStatusNotice(`ลบจุดที่ ${idx + 1} ออกแล้ว`);
          });
        } else if (editSubMode === 'cutRange') {
          const tip =
            cutStartIdx === null
              ? `จุดที่ ${idx + 1} · คลิกเลือกเป็นจุดเริ่มตัดช่วงที่อ้อม`
              : cutStartIdx === idx
              ? `จุดตั้งต้นตัดช่วง (#${idx + 1}) · คลิกซ้ำเพื่อยกเลิก`
              : `จุดที่ ${idx + 1} · คลิกเพื่อตัดช่วงที่อ้อมระหว่าง #${cutStartIdx + 1} ถึง #${idx + 1}`;
          marker.bindTooltip(tip, { direction: 'top', opacity: 0.95 });

          marker.on('click', () => {
            if (cutStartIdx === null) {
              setCutStartIdx(idx);
              setStatusNotice(
                `เลือกจุดตั้งต้น #${idx + 1} แล้ว — คลิกจุดปลายอีกฝั่งของช่วงที่อ้อมเพื่อตัดทิ้ง`
              );
              return;
            }
            if (cutStartIdx === idx) {
              setCutStartIdx(null);
              setStatusNotice('ยกเลิกการเลือกจุดตัดช่วงแล้ว');
              return;
            }

            const a = Math.min(cutStartIdx, idx);
            const b = Math.max(cutStartIdx, idx);
            const removeCount = b - a - 1;
            if (removeCount < 1) {
              setCutStartIdx(null);
              setStatusNotice(
                'จุดทั้งสองอยู่ติดกัน ไม่มีจุดกลางให้ตัด — เลือกจุดที่อยู่คนละฝั่งของช่วงที่อ้อมครับ'
              );
              return;
            }

            commitRoutePts(prev => [...prev.slice(0, a + 1), ...prev.slice(b)]);
            setCutStartIdx(null);
            setEditSubMode('drag');
            setStatusNotice(
              `ตัดช่วงที่อ้อมออก ${removeCount} จุดแล้ว! ลากเครื่องหมาย + บนเส้นเชื่อมใหม่ให้เข้าถนนจริงได้เลย`
            );
          });
        }
      });
    } else if (routePts.length > 0) {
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
  }, [startPt, endPt, signPt, viaPts, routePts, mode, editSubMode, cutStartIdx, commitRoutePts]);

  if (!isOpen) return null;

  const handleEnterEditMode = () => {
    setCutStartIdx(null);
    if (routePts.length < 2) {
      const sCoord = parseCoordPoint(startPt);
      const eCoord = parseCoordPoint(endPt);
      if (sCoord && eCoord) {
        commitRoutePts([sCoord, eCoord]);
        setStatusNotice(
          'สร้างเส้นเชื่อมจุดเริ่มต้น–สิ้นสุดแล้ว ลากเครื่องหมาย + กึ่งกลางเส้นเพื่อดัดโค้งตามถนนจริงได้เลย'
        );
      } else {
        setStatusNotice(
          'กรุณาปักจุดเริ่มต้นและจุดสิ้นสุด หรือวาดจุดอย่างน้อย 2 จุดก่อนใช้โหมดดึงลากแก้เส้นทาง'
        );
      }
    } else {
      setStatusNotice('โหมดดึงลากแก้เฉพาะช่วง: ลากจุดฟ้าเพื่อย้าย หรือดึงเครื่องหมาย + เพื่อเพิ่มจุดโค้ง');
    }
    setMode('editRoute');
    setEditSubMode('drag');
  };

  const handleAutoSnapOsrm = async () => {
    const sCoord = parseCoordPoint(startPt);
    const eCoord = parseCoordPoint(endPt);
    if (!sCoord || !eCoord) {
      Swal.fire({
        icon: 'warning',
        title: 'กรุณาปักจุดเริ่มต้นและจุดสิ้นสุดก่อน',
        text: 'คลิกเลือก "จุดเริ่มต้น" และ "ปักจุดสิ้นสุด" บนแผนที่ แล้วกดปุ่มดึงแนวถนนอีกครั้ง',
        confirmButtonColor: '#047857'
      });
      return;
    }

    const waypoints: [number, number][] = [sCoord, ...viaPts, eCoord];
    setIsSnappingRoad(true);
    const res = await fetchOsrmRouteWithViaPoints(waypoints);
    setIsSnappingRoad(false);

    if (!res) {
      Swal.fire({
        icon: 'info',
        title: 'ไม่พบแนวถนนในฐานข้อมูลอัตโนมัติ',
        text: 'เส้นทางนี้เป็นถนนซอยหรือทางลูกรัง สามารถกด "ดึงลากแก้เฉพาะช่วง" หรือ "วาดแนวเอง" ตามภาพดาวเทียมได้เลยครับ',
        confirmButtonColor: '#047857'
      });
      return;
    }

    commitRoutePts(res.coords);
    setMode('editRoute');
    setEditSubMode('drag');
    setCutStartIdx(null);
    setStatusNotice(
      viaPts.length > 0
        ? `ดึงแนวถนนผ่านจุดบังคับ ${viaPts.length} จุดแล้ว (${res.coords.length} จุด) — ลากจุดสีฟ้าหรือตัดช่วงที่อ้อมเพิ่มได้ทันที`
        : `ดึงแนวถนนอัตโนมัติแล้ว ${res.coords.length} จุด — หากมีช่วงอ้อม กด "ตัดช่วงที่อ้อมออก" หรือดึงลากจุดสีฟ้าปรับเข้าถนนจริงได้ทันที`
    );

    if (mapRef.current && res.coords.length >= 2) {
      mapRef.current.fitBounds(L.latLngBounds(res.coords), { padding: [48, 48], maxZoom: 18 });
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

  const drawnMetersRounded = Math.round(distanceMeters);
  const regMetersRounded =
    registeredLengthMeters && Number.isFinite(registeredLengthMeters) && registeredLengthMeters > 0
      ? Math.round(registeredLengthMeters)
      : 0;
  const diffMeters =
    regMetersRounded > 0 && drawnMetersRounded > 0
      ? drawnMetersRounded - regMetersRounded
      : null;
  const diffPercent =
    diffMeters !== null && regMetersRounded > 0
      ? (diffMeters / regMetersRounded) * 100
      : null;
  const absDiffPercent = diffPercent !== null ? Math.abs(diffPercent) : null;
  const diffBadgeClass =
    absDiffPercent === null
      ? ''
      : absDiffPercent <= 5 || Math.abs(diffMeters || 0) <= 50
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : absDiffPercent <= 15
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-rose-50 text-rose-700 border-rose-200';

  const hasUnsavedRouteChanges = routeHistory.length > 0;

  const handleSaveAndApply = () => {
    onApply({
      startPoint: startPt,
      endPoint: endPt,
      signboardPoint: signPt,
      routePath: routePts.length >= 2 ? routePts : undefined
    });
    onClose();
  };

  const handleSafeClose = async () => {
    if (!hasUnsavedRouteChanges) {
      onClose();
      return;
    }
    const res = await Swal.fire({
      icon: 'question',
      title: 'ยังไม่ได้บันทึกเส้นทางที่แก้ไข',
      text: 'คุณได้ปรับแก้แนวเส้นทางไว้ ต้องการบันทึกก่อนปิดหน้าต่างหรือไม่?',
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonColor: '#059669',
      denyButtonColor: '#e11d48',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'บันทึกเส้นทางนี้',
      denyButtonText: 'ไม่บันทึกและปิด',
      cancelButtonText: 'แก้ไขต่อ'
    });
    if (res.isConfirmed) {
      handleSaveAndApply();
    } else if (res.isDenied) {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[65] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-6xl h-[92vh] max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-2.5 bg-gradient-to-r from-emerald-800 to-teal-800 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold font-heading flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-300 shrink-0" />
              <span className="truncate">ปักหมุดพิกัด & ดึงลากแนวเส้นถนนบนแผนที่ (Hybrid)</span>
            </h3>
            {(projectTitle || regMetersRounded > 0) && (
              <p className="text-xs text-emerald-100 truncate max-w-2xl">
                {projectTitle}
                {projectTitle && regMetersRounded > 0 ? ' · ' : ''}
                {regMetersRounded > 0
                  ? `ความยาวตามทะเบียน ${formatRoadMeters(regMetersRounded, true)}`
                  : ''}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSaveAndApply}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              <Check className="w-4 h-4" />
              <span>บันทึกแนวถนน</span>
            </button>
            <button
              type="button"
              onClick={handleSafeClose}
              className="p-1.5 rounded-xl text-emerald-200 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
              title="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Toolbar */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setCutStartIdx(null);
                setMode('startPoint');
              }}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                mode === 'startPoint'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
              }`}
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>1. จุดเริ่มต้น</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCutStartIdx(null);
                setMode('endPoint');
              }}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                mode === 'endPoint'
                  ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-rose-50'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>2. จุดสิ้นสุด</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCutStartIdx(null);
                setMode('viaPoints');
              }}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                mode === 'viaPoints'
                  ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                  : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'
              }`}
              title="ปักจุดกลางทาง 1–3 จุดบนถนนสายที่ถูกต้องเพื่อบังคับแนวเส้นทาง"
            >
              <Flag className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                3. จุดบังคับผ่าน{viaPts.length > 0 ? ` (${viaPts.length})` : ''}
              </span>
            </button>

            {!hideSignboardTool && (
              <button
                type="button"
                onClick={() => {
                  setCutStartIdx(null);
                  setMode('signboardPoint');
                }}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  mode === 'signboardPoint'
                    ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-purple-50'
                }`}
              >
                <Signpost className="w-3.5 h-3.5" />
                <span>4. ปักป้ายโครงการ</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setCutStartIdx(null);
                setMode('routePath');
              }}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                mode === 'routePath'
                  ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-sky-50'
              }`}
            >
              <Route className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                {hideSignboardTool ? '4' : '5'}. วาดแนวเอง ({routePts.length})
              </span>
            </button>

            <button
              type="button"
              onClick={handleEnterEditMode}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                mode === 'editRoute'
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white text-indigo-800 border-indigo-300 hover:bg-indigo-50'
              }`}
              title="ดึงลากปรับจุดบนเส้นทาง หรือตัดช่วงที่อ้อมออก"
            >
              <Move className="w-3.5 h-3.5" />
              <span>{hideSignboardTool ? '5' : '6'}. ดึงลากแก้เฉพาะช่วง</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleAutoSnapOsrm}
              disabled={isSnappingRoad}
              className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
              title="ดึงแนวถนนอัตโนมัติ (เชื่อมผ่านจุดบังคับผ่านทั้งหมดถ้ามี) แล้วเปิดโหมดดึงลากแก้ไขให้ทันที"
            >
              {isSnappingRoad ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Route className="w-3.5 h-3.5" />
              )}
              <span>
                {viaPts.length > 0
                  ? `ดึงแนวผ่าน ${viaPts.length} จุด`
                  : 'ดึงแนวถนนอัตโนมัติ'}
              </span>
            </button>

            {routeHistory.length > 0 && (
              <button
                type="button"
                onClick={handleUndoRoute}
                className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                title="ย้อนกลับขั้นตอนแก้ไขเส้นทางก่อนหน้า"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>ย้อนกลับ</span>
              </button>
            )}

            {routePts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCutStartIdx(null);
                  commitRoutePts([]);
                  setStatusNotice('ล้างแนวเส้นถนนแล้ว');
                }}
                className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                title="ล้างเส้นแนวถนนทั้งหมด"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>ล้างเส้น</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCenterGps}
              className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>ตำแหน่งฉัน</span>
            </button>

            <div className="inline-flex items-center p-0.5 bg-slate-200/80 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setBaseLayer('google_hybrid')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap shrink-0 ${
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
                onClick={() => setBaseLayer('satellite')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap shrink-0 ${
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
                onClick={() => setBaseLayer('street')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap shrink-0 ${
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

        {/* Hybrid Edit / Via Points Contextual Toolbar OR Concise Tip */}
        {mode === 'viaPoints' ? (
          <div className="px-4 py-2 bg-amber-50/90 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-amber-950 mr-1">จุดบังคับผ่าน (Via Points):</span>

              <button
                type="button"
                onClick={handleAutoSnapOsrm}
                disabled={isSnappingRoad}
                className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {isSnappingRoad ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Route className="w-3.5 h-3.5" />
                )}
                <span>
                  {viaPts.length > 0
                    ? `ดึงแนวถนนผ่านจุดบังคับ (${viaPts.length} จุด)`
                    : 'ดึงแนวถนนอัตโนมัติ'}
                </span>
              </button>

              {viaPts.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setViaPts(prev => prev.slice(0, -1));
                      setStatusNotice('ลบจุดบังคับผ่านล่าสุดออกแล้ว');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100/70 text-amber-900 border border-amber-300 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Undo2 className="w-3 h-3" />
                    <span>ลบจุดผ่านล่าสุด</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViaPts([]);
                      setStatusNotice('ล้างจุดบังคับผ่านทั้งหมดแล้ว');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>ล้างจุดผ่าน</span>
                  </button>
                </>
              )}
            </div>

            <span className="text-[11px] font-medium text-amber-950">
              {statusNotice ||
                'คลิกปักจุดกลางทาง 1–3 จุดบนถนนสายที่ถูกต้อง (เรียงตามลำดับเริ่ม→สิ้นสุด) · ลากหมุดส้มเพื่อย้าย · คลิกขวาเพื่อลบ'}
            </span>
          </div>
        ) : mode === 'editRoute' ? (
          <div className="px-4 py-2 bg-indigo-50/90 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-indigo-950 mr-1">เครื่องมือแก้เฉพาะช่วง:</span>

              <button
                type="button"
                onClick={() => {
                  setCutStartIdx(null);
                  setEditSubMode('drag');
                }}
                className={`px-2.5 py-1 rounded-lg font-semibold border transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  editSubMode === 'drag'
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100/60'
                }`}
              >
                <Move className="w-3 h-3" />
                <span>ลากจุด / ดึงเส้นเพิ่มจุด (+)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCutStartIdx(null);
                  setEditSubMode('cutRange');
                  setStatusNotice('คลิกจุดก่อนอ้อม แล้วคลิกจุดหลังอ้อม เพื่อตัดช่วงที่อ้อมทิ้งทันที');
                }}
                className={`px-2.5 py-1 rounded-lg font-semibold border transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  editSubMode === 'cutRange'
                    ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                    : 'bg-white text-amber-900 border-amber-300 hover:bg-amber-50'
                }`}
              >
                <Scissors className="w-3 h-3" />
                <span>ตัดช่วงที่อ้อมออก (2 คลิก)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCutStartIdx(null);
                  setEditSubMode('deletePoint');
                  setStatusNotice('คลิกที่จุดสีแดงบนเส้นเพื่อลบจุดที่ไม่ต้องการออก');
                }}
                className={`px-2.5 py-1 rounded-lg font-semibold border transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  editSubMode === 'deletePoint'
                    ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                    : 'bg-white text-rose-800 border-rose-200 hover:bg-rose-50'
                }`}
              >
                <Trash2 className="w-3 h-3" />
                <span>คลิกลบทีละจุด</span>
              </button>

              {cutStartIdx !== null && (
                <button
                  type="button"
                  onClick={() => setCutStartIdx(null)}
                  className="px-2 py-1 rounded-lg bg-white border border-amber-400 text-amber-900 font-semibold hover:bg-amber-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  ยกเลิกจุดเริ่มตัด (#{cutStartIdx + 1})
                </button>
              )}
            </div>

            <span className="text-[11px] font-medium text-indigo-900">
              {statusNotice ||
                (editSubMode === 'drag'
                  ? 'ลากจุดฟ้าเพื่อย้าย · ดึงเครื่องหมาย + เพื่อเพิ่มจุดโค้ง · คลิกขวาที่จุดเพื่อลบ'
                  : editSubMode === 'cutRange'
                  ? 'คลิกจุดต้นช่วงที่อ้อม → คลิกจุดปลายช่วงที่อ้อม เพื่อตัดช่วงตรงกลางออก'
                  : 'คลิกที่จุดสีแดงบนเส้นเพื่อลบจุดนั้นออก')}
            </span>
          </div>
        ) : (
          <div className="px-4 py-1.5 bg-emerald-50/70 border-b border-emerald-100 text-[11px] text-emerald-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span>
              <strong>วิธีใช้แบบ Hybrid:</strong> ปักจุด <strong>1 → 2</strong> (หรือปัก{' '}
              <strong>3. จุดบังคับผ่าน</strong> กลางทาง 1–2 จุด) แล้วกด{' '}
              <strong>&ldquo;ดึงแนวถนนอัตโนมัติ&rdquo;</strong> ระบบจะเปิดโหมดดึงลากปรับเส้นให้ทันที
            </span>
            {statusNotice && <span className="font-semibold text-sky-800">{statusNotice}</span>}
          </div>
        )}

        {/* Map Body */}
        <div className="relative flex-1 min-h-[220px] overflow-hidden">
          <div ref={mapElRef} className="w-full h-full bg-slate-100" />
        </div>

        {/* Bottom Coordinates Status & Apply */}
        <div className="px-4 sm:px-5 py-2.5 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span>
              เริ่มต้น/จุดตั้ง:{' '}
              <strong className="font-mono text-emerald-700 tabular-nums">
                {startPt?.lat ? `${startPt.lat}, ${startPt.lng}` : '-'}
              </strong>
            </span>
            <span>
              สิ้นสุด:{' '}
              <strong className="font-mono text-rose-700 tabular-nums">
                {endPt?.lat ? `${endPt.lat}, ${endPt.lng}` : '-'}
              </strong>
            </span>
            {!hideSignboardTool && (
              <span>
                ป้าย:{' '}
                <strong className="font-mono text-purple-700 tabular-nums">
                  {signPt?.lat ? `${signPt.lat}, ${signPt.lng}` : '-'}
                </strong>
              </span>
            )}
            {routePts.length >= 2 && (
              <span>
                จุดบนเส้น:{' '}
                <strong className="text-indigo-700 tabular-nums">{routePts.length} จุด</strong>
              </span>
            )}
            {regMetersRounded > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-900">
                <span>ความยาวที่ลงทะเบียน:</span>
                <strong className="tabular-nums">{formatRoadMeters(regMetersRounded, true)}</strong>
              </span>
            )}
            {drawnMetersRounded > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-900">
                <span>{routePts.length >= 2 ? 'ความยาวที่วาด:' : 'ระยะเส้นตรงเริ่ม–สิ้นสุด:'}</span>
                <strong className="tabular-nums">
                  {formatRoadMeters(drawnMetersRounded, true)}
                </strong>
              </span>
            )}
            {diffMeters !== null && diffPercent !== null && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border font-semibold tabular-nums ${diffBadgeClass}`}
                title="ส่วนต่างระหว่างความยาวเส้นทางบนแผนที่กับความยาวที่ลงทะเบียนไว้"
              >
                <span>ส่วนต่าง:</span>
                <strong>
                  {diffMeters > 0 ? '+' : ''}
                  {diffMeters.toLocaleString('th-TH')} ม. ({diffPercent > 0 ? '+' : ''}
                  {diffPercent.toFixed(1)}%)
                </strong>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            <button
              type="button"
              onClick={handleSafeClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={handleSaveAndApply}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              <Check className="w-4 h-4" />
              <span>บันทึกพิกัดและแนวถนนนี้</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
