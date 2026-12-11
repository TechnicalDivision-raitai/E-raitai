import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Swal from 'sweetalert2';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Code2,
  Columns3,
  Download,
  Edit3,
  Eye,
  Filter,
  GitCompareArrows,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  Search,
  Sparkles,
  Trash2,
  Upload
} from 'lucide-react';
import { LocalRoadRecord, LocalRoadSurfaceMeters, UserProfile } from '../types/project';
import {
  ROAD_SURFACE_META,
  exportLocalRoadsToExcel,
  filterRegisteredLocalRoads,
  formatRoadMeters,
  getRoadSurfaceTags,
  hasRoadCoordinates,
  isRegisteredLocalRoadWithCode,
  normalizeRoadSearchText,
  parseLocalRoadsFile,
  resequenceLocalRoadsByHighwayCode
} from '../utils/localRoadCsvParser';
import { fetchOsrmRoadRoute, parseNumericLatLng } from '../utils/mapGeometry';
import {
  analyzeLocalRoadOverlaps,
  buildUpdatedRoadsForClearance,
  buildUpdatedRoadsForRevokeClearance
} from '../utils/roadOverlapAnalyzer';
import { LATEST_GAS_VERSION } from '../data/appsScriptCode';
import { LocalRoadModal } from './LocalRoadModal';
import { RoadOverlapModal } from './RoadOverlapModal';

interface LocalRoadsViewProps {
  roads: LocalRoadRecord[];
  currentUser: UserProfile;
  onSaveRoad: (road: LocalRoadRecord) => void;
  onBatchUpdateRoads?: (roads: LocalRoadRecord[], message?: string) => void;
  onDeleteRoad: (id: string) => void;
  onImportRoads: (roads: LocalRoadRecord[]) => void;
  onPruneUnregisteredRoads?: () => void;
  onResequenceByCode?: () => void;
  onOpenOnMap?: (road: LocalRoadRecord, fromModal?: boolean) => void;
  reopenRoadId?: string | null;
  onClearReopenRoadId?: () => void;
  onCompareRoadsOnMap?: (roadAId: string, roadBId: string) => void;
  onOpenManual?: () => void;
  needsScriptUpdate?: boolean;
  syncError?: string | null;
  isSyncing?: boolean;
  onPushSyncToCloud?: () => Promise<void> | void;
  onRefreshFromCloud?: () => Promise<void> | void;
}

type RegistryFilter = 'all' | 'registered' | 'unregistered';
type RoadColumnKey =
  | 'sequence'
  | 'registry'
  | 'roadName'
  | 'widthLanes'
  | 'surface'
  | 'establishment'
  | 'map'
  | 'actions';
type ColumnSizePreset = 'compact' | 'standard' | 'wide';

interface RoadColumnDef {
  key: RoadColumnKey;
  label: string;
  defaultWidth: number;
  compactWidth: number;
  wideWidth: number;
  minWidth: number;
  maxWidth: number;
  align?: 'left' | 'center' | 'right';
  hideable: boolean;
}

const ROAD_COLUMNS: RoadColumnDef[] = [
  {
    key: 'sequence',
    label: 'ลำดับ / ID',
    defaultWidth: 78,
    compactWidth: 66,
    wideWidth: 92,
    minWidth: 56,
    maxWidth: 160,
    align: 'left',
    hideable: false
  },
  {
    key: 'registry',
    label: 'ทะเบียน / รหัสทางหลวง',
    defaultWidth: 184,
    compactWidth: 150,
    wideWidth: 220,
    minWidth: 115,
    maxWidth: 320,
    align: 'left',
    hideable: true
  },
  {
    key: 'roadName',
    label: 'ชื่อถนน / หมู่บ้าน',
    defaultWidth: 230,
    compactWidth: 172,
    wideWidth: 320,
    minWidth: 125,
    maxWidth: 480,
    align: 'left',
    hideable: false
  },
  {
    key: 'widthLanes',
    label: 'กว้าง / เลน',
    defaultWidth: 94,
    compactWidth: 74,
    wideWidth: 116,
    minWidth: 64,
    maxWidth: 180,
    align: 'center',
    hideable: true
  },
  {
    key: 'surface',
    label: 'ผิวถนน & ระยะทาง (เมตร)',
    defaultWidth: 240,
    compactWidth: 178,
    wideWidth: 310,
    minWidth: 135,
    maxWidth: 460,
    align: 'left',
    hideable: true
  },
  {
    key: 'establishment',
    label: 'การจัดตั้ง',
    defaultWidth: 136,
    compactWidth: 96,
    wideWidth: 175,
    minWidth: 76,
    maxWidth: 260,
    align: 'left',
    hideable: true
  },
  {
    key: 'map',
    label: 'พิกัด / แผนที่',
    defaultWidth: 126,
    compactWidth: 104,
    wideWidth: 152,
    minWidth: 84,
    maxWidth: 220,
    align: 'center',
    hideable: true
  },
  {
    key: 'actions',
    label: 'จัดการ',
    defaultWidth: 84,
    compactWidth: 72,
    wideWidth: 98,
    minWidth: 64,
    maxWidth: 140,
    align: 'right',
    hideable: false
  }
];

const COL_WIDTHS_STORAGE_KEY = 'raitai_local_roads_col_widths_v1';
const HIDDEN_COLS_STORAGE_KEY = 'raitai_local_roads_hidden_cols_v1';

function buildPresetWidths(preset: ColumnSizePreset): Record<RoadColumnKey, number> {
  const result = {} as Record<RoadColumnKey, number>;
  ROAD_COLUMNS.forEach(col => {
    result[col.key] =
      preset === 'compact'
        ? col.compactWidth
        : preset === 'wide'
        ? col.wideWidth
        : col.defaultWidth;
  });
  return result;
}

const PAGE_SIZE = 50;

export const LocalRoadsView: React.FC<LocalRoadsViewProps> = ({
  roads,
  currentUser,
  onSaveRoad,
  onBatchUpdateRoads,
  onDeleteRoad,
  onImportRoads,
  onPruneUnregisteredRoads,
  onResequenceByCode,
  onOpenOnMap,
  reopenRoadId = null,
  onClearReopenRoadId,
  onCompareRoadsOnMap,
  onOpenManual,
  needsScriptUpdate = false,
  syncError = null,
  isSyncing = false,
  onPushSyncToCloud,
  onRefreshFromCloud
}) => {
  const isAdmin = currentUser.role === 'admin';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const columnPickerRef = useRef<HTMLDivElement | null>(null);

  const [registryFilter, setRegistryFilter] = useState<RegistryFilter>('all');
  const [roadClassFilter, setRoadClassFilter] = useState<string>('all');
  const [surfaceFilter, setSurfaceFilter] = useState<string>('all');
  const [coordFilter, setCoordFilter] = useState<'all' | 'with_coords' | 'no_coords'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRoad, setEditingRoad] = useState<LocalRoadRecord | null>(null);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [isBatchRouting, setIsBatchRouting] = useState(false);
  const [isOverlapModalOpen, setIsOverlapModalOpen] = useState(false);

  useEffect(() => {
    if (!reopenRoadId) return;
    const targetRoad = roads.find(r => r.id === reopenRoadId);
    if (targetRoad) {
      setSelectedRowId(targetRoad.id);
      setEditingRoad(targetRoad);
      setModalOpen(true);
    }
    onClearReopenRoadId?.();
  }, [reopenRoadId, roads, onClearReopenRoadId]);

  // Resizable & collapsible columns state
  const [colWidths, setColWidths] = useState<Record<RoadColumnKey, number>>(() => {
    const defaults = buildPresetWidths('standard');
    try {
      const raw = localStorage.getItem(COL_WIDTHS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          ROAD_COLUMNS.forEach(col => {
            const v = Number(parsed[col.key]);
            if (Number.isFinite(v) && v >= col.minWidth && v <= col.maxWidth) {
              defaults[col.key] = Math.round(v);
            }
          });
        }
      }
    } catch {
      // ignore storage errors
    }
    return defaults;
  });

  const [hiddenCols, setHiddenCols] = useState<RoadColumnKey[]>(() => {
    try {
      const raw = localStorage.getItem(HIDDEN_COLS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const validHideable = new Set(ROAD_COLUMNS.filter(c => c.hideable).map(c => c.key));
          return parsed.filter((k): k is RoadColumnKey => validHideable.has(k));
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [isColumnPickerOpen, setIsColumnPickerOpen] = useState(false);
  const [activeResizeCol, setActiveResizeCol] = useState<RoadColumnKey | null>(null);
  const [scrollMetrics, setScrollMetrics] = useState({
    hasOverflow: false,
    canScrollLeft: false,
    canScrollRight: false
  });

  // Detect duplicate highwayCodes (like อบ.ถ.187-007)
  const duplicateHighwayCodeMap = useMemo(() => {
    const counts = new Map<string, number>();
    roads.forEach(r => {
      const code = (r.highwayCode || '').trim();
      if (!code) return;
      counts.set(code, (counts.get(code) || 0) + 1);
    });
    const dups = new Map<string, number>();
    counts.forEach((cnt, code) => {
      if (cnt > 1) dups.set(code, cnt);
    });
    return dups;
  }, [roads]);

  const overlapSummary = useMemo(
    () =>
      analyzeLocalRoadOverlaps(roads, {
        toleranceMeters: 20,
        minOverlapMeters: 50
      }),
    [roads]
  );

  const handleConfirmNonOverlap = (roadAId: string, roadBId: string, reason: string) => {
    if (!isAdmin) return;
    const updated = buildUpdatedRoadsForClearance(
      roads,
      roadAId,
      roadBId,
      reason,
      currentUser.displayName
    );
    if (updated.length === 0) return;
    if (onBatchUpdateRoads) {
      onBatchUpdateRoads(
        updated,
        'ยืนยันว่าสายทางไม่ได้ทับซ้อนจริง (วิ่งเลียบเคียงกัน) เรียบร้อยแล้ว'
      );
    } else {
      updated.forEach(r => onSaveRoad(r));
    }
  };

  const handleRevokeClearance = (roadAId: string, roadBId: string) => {
    if (!isAdmin) return;
    const updated = buildUpdatedRoadsForRevokeClearance(roads, roadAId, roadBId);
    if (updated.length === 0) return;
    if (onBatchUpdateRoads) {
      onBatchUpdateRoads(updated, 'ยกเลิกการยืนยันสายทางเรียบร้อยแล้ว');
    } else {
      updated.forEach(r => onSaveRoad(r));
    }
  };

  const kpi = useMemo(() => {
    const total = roads.length;
    const registered = roads.filter(r => r.hasRegistry).length;
    const unregistered = total - registered;
    const withCoords = roads.filter(r => hasRoadCoordinates(r)).length;
    const totalMeters = roads.reduce((acc, r) => acc + (Number(r.totalLengthMeters) || 0), 0);
    const registeredMeters = roads
      .filter(r => r.hasRegistry)
      .reduce((acc, r) => acc + (Number(r.totalLengthMeters) || 0), 0);
    return {
      total,
      registered,
      unregistered,
      withCoords,
      totalMeters,
      registeredMeters
    };
  }, [roads]);

  const filteredRoads = useMemo(() => {
    const q = normalizeRoadSearchText(searchQuery);
    return roads
      .filter(r => {
        if (registryFilter === 'registered' && !r.hasRegistry) return false;
        if (registryFilter === 'unregistered' && r.hasRegistry) return false;
        if (roadClassFilter !== 'all' && (r.roadClass || '') !== roadClassFilter) return false;
        if (surfaceFilter !== 'all') {
          const val = Number(r.surfaceMeters?.[surfaceFilter as keyof LocalRoadSurfaceMeters]) || 0;
          if (val <= 0) return false;
        }
        if (coordFilter === 'with_coords' && !hasRoadCoordinates(r)) return false;
        if (coordFilter === 'no_coords' && hasRoadCoordinates(r)) return false;

        if (q) {
          const surfaceLabels = getRoadSurfaceTags(r)
            .map(t => `${t.label} ${t.shortLabel}`)
            .join(' ');
          const haystack = normalizeRoadSearchText(
            [
              r.sequenceNo,
              r.id,
              r.highwayCode,
              r.roadName,
              r.roadClass,
              r.villageName,
              r.villageNo ? `หมู่ ${r.villageNo}` : '',
              r.establishmentType,
              surfaceLabels,
              r.notes
            ]
              .filter(Boolean)
              .join(' ')
          );
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.sequenceNo || 0) - (b.sequenceNo || 0));
  }, [roads, registryFilter, roadClassFilter, surfaceFilter, coordFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRoads.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRoads = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRoads.slice(start, start + PAGE_SIZE);
  }, [filteredRoads, safePage]);

  const filteredTotalMeters = useMemo(
    () => filteredRoads.reduce((sum, r) => sum + (Number(r.totalLengthMeters) || 0), 0),
    [filteredRoads]
  );

  const hiddenColSet = useMemo(() => new Set(hiddenCols), [hiddenCols]);
  const visibleColumns = useMemo(
    () => ROAD_COLUMNS.filter(col => !hiddenColSet.has(col.key)),
    [hiddenColSet]
  );
  const totalTableWidth = useMemo(
    () => visibleColumns.reduce((sum, col) => sum + colWidths[col.key], 0),
    [visibleColumns, colWidths]
  );

  const activePreset = useMemo<ColumnSizePreset | 'custom'>(() => {
    const matches = (preset: ColumnSizePreset) => {
      const target = buildPresetWidths(preset);
      return ROAD_COLUMNS.every(col => Math.abs(colWidths[col.key] - target[col.key]) <= 2);
    };
    if (matches('compact')) return 'compact';
    if (matches('standard')) return 'standard';
    if (matches('wide')) return 'wide';
    return 'custom';
  }, [colWidths]);

  useEffect(() => {
    try {
      localStorage.setItem(COL_WIDTHS_STORAGE_KEY, JSON.stringify(colWidths));
    } catch {
      // ignore
    }
  }, [colWidths]);

  useEffect(() => {
    try {
      localStorage.setItem(HIDDEN_COLS_STORAGE_KEY, JSON.stringify(hiddenCols));
    } catch {
      // ignore
    }
  }, [hiddenCols]);

  useEffect(() => {
    if (!isColumnPickerOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (columnPickerRef.current && !columnPickerRef.current.contains(event.target as Node)) {
        setIsColumnPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isColumnPickerOpen]);

  const updateScrollMetrics = useCallback(() => {
    const el = tableScrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const hasOverflow = scrollWidth - clientWidth > 2;
    setScrollMetrics(prev => {
      const next = {
        hasOverflow,
        canScrollLeft: hasOverflow && scrollLeft > 2,
        canScrollRight: hasOverflow && scrollLeft + clientWidth < scrollWidth - 2
      };
      if (
        prev.hasOverflow === next.hasOverflow &&
        prev.canScrollLeft === next.canScrollLeft &&
        prev.canScrollRight === next.canScrollRight
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const el = tableScrollRef.current;
    if (!el) return;
    updateScrollMetrics();
    const rafId = window.requestAnimationFrame(updateScrollMetrics);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScrollMetrics);
      observer.observe(el);
    }
    window.addEventListener('resize', updateScrollMetrics);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', updateScrollMetrics);
    };
  }, [updateScrollMetrics, totalTableWidth, pagedRoads.length, hiddenCols]);

  const handleMainTableScroll = () => {
    updateScrollMetrics();
  };

  const scrollHorizontalBy = (delta: number) => {
    const el = tableScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const applyColumnPreset = (preset: ColumnSizePreset) => {
    setColWidths(buildPresetWidths(preset));
  };

  const toggleColumnVisibility = (key: RoadColumnKey) => {
    setHiddenCols(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]));
  };

  const handleResetColumns = () => {
    setColWidths(buildPresetWidths('standard'));
    setHiddenCols([]);
  };

  const handleResizePointerDown = (
    col: RoadColumnDef,
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    event.preventDefault();
    event.stopPropagation();

    const startX = event.clientX;
    const startWidth = colWidths[col.key];
    setActiveResizeCol(col.key);

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onPointerMove = (moveEvt: PointerEvent) => {
      const nextWidth = Math.min(
        col.maxWidth,
        Math.max(col.minWidth, Math.round(startWidth + (moveEvt.clientX - startX)))
      );
      setColWidths(prev =>
        prev[col.key] === nextWidth ? prev : { ...prev, [col.key]: nextWidth }
      );
    };

    const cleanup = () => {
      setActiveResizeCol(null);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isAdmin) return;

    try {
      const parsed = await parseLocalRoadsFile(file, roads);
      if (parsed.length === 0) {
        Swal.fire({
          icon: 'warning',
          title: 'ไม่พบข้อมูลสายทางในไฟล์',
          text: 'กรุณาตรวจสอบว่าเป็นไฟล์รายงาน INF001 (.csv / .xlsx) หรือไฟล์ที่ส่งออกจากระบบ',
          confirmButtonColor: '#2563eb'
        });
        return;
      }

      const regWithCode = parsed.filter(isRegisteredLocalRoadWithCode);
      const nonRegCount = parsed.length - regWithCode.length;

      if (nonRegCount > 0 && regWithCode.length > 0) {
        const result = await Swal.fire({
          icon: 'question',
          title: `พบข้อมูลสายทาง ${parsed.length} สายทาง`,
          html: `<div class="text-xs text-slate-600 space-y-1.5 text-left">
            <div>• มีทะเบียนและรหัสทางหลวงแล้ว: <b class="text-blue-700">${regWithCode.length}</b> สายทาง</div>
            <div>• ยังไม่มีทะเบียน / ไม่มีรหัสทางหลวง: <b class="text-slate-700">${nonRegCount}</b> สายทาง</div>
            <div class="pt-1 text-slate-500">แนะนำให้เลือกนำเข้าเฉพาะสายทางที่มีทะเบียนและรหัสทางหลวง เพื่อลดสายทางทับซ้อนที่ยังไม่ลงทะเบียน</div>
          </div>`,
          showCancelButton: true,
          showDenyButton: true,
          confirmButtonColor: '#2563eb',
          denyButtonColor: '#475569',
          cancelButtonColor: '#94a3b8',
          confirmButtonText: `นำเข้าเฉพาะที่มีทะเบียนและรหัส (${regWithCode.length} สาย)`,
          denyButtonText: `นำเข้าทั้งหมด (${parsed.length} สาย)`,
          cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
          onImportRoads(regWithCode);
          setPage(1);
        } else if (result.isDenied) {
          onImportRoads(parsed);
          setPage(1);
        }
      } else {
        const result = await Swal.fire({
          icon: 'question',
          title: `พบข้อมูลสายทาง ${parsed.length} สายทาง`,
          html: `<div class="text-xs text-slate-600 space-y-1 text-left">
            <div>• มีทะเบียนและรหัสทางหลวงแล้ว: <b>${regWithCode.length}</b> สายทาง</div>
            <div>• ระบบจะแปลงระยะทางเป็น <b>เมตร (ม.)</b> อัตโนมัติ และอัปเดตตามลำดับ/รหัส ID โดยไม่ทับสายทางที่รหัสซ้ำกัน</div>
          </div>`,
          showCancelButton: true,
          confirmButtonColor: '#2563eb',
          cancelButtonColor: '#64748b',
          confirmButtonText: 'นำเข้าและบันทึก',
          cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
          onImportRoads(parsed);
          setPage(1);
        }
      }
    } catch (err) {
      console.error('Import local roads error:', err);
      Swal.fire('นำเข้าไม่สำเร็จ', 'ไม่สามารถอ่านไฟล์ได้ กรุณาตรวจสอบรูปแบบไฟล์อีกครั้ง', 'error');
    }
  };

  const roadsReadyForAutoRoute = useMemo(
    () =>
      roads.filter(r => {
        if (r.routePath && r.routePath.length >= 2) return false;
        const start = parseNumericLatLng(r.startLat, r.startLng);
        const end = parseNumericLatLng(r.endLat, r.endLng);
        return Boolean(start && end);
      }),
    [roads]
  );

  const handleBatchAutoRoute = async () => {
    if (!isAdmin || !onBatchUpdateRoads || isBatchRouting) return;
    const targets = roadsReadyForAutoRoute;
    if (targets.length === 0) return;

    const confirm = await Swal.fire({
      icon: 'question',
      title: `ดึงแนวถนนอัตโนมัติ (${targets.length} สายทาง)`,
      html: `<div class="text-xs text-slate-600 text-left space-y-1.5">
        <p>พบสายทางที่มีพิกัดเริ่มต้น–สิ้นสุดครบถ้วน แต่ยังไม่มีแนวเส้นโค้งตามถนนจริงจำนวน <b>${targets.length}</b> สายทาง</p>
        <p>ระบบจะดึงแนวถนนจากโครงข่ายถนนอัตโนมัติทีละสายทาง และบันทึกเก็บไว้ในระบบทันทีเพื่อความรวดเร็วในการเปิดแผนที่</p>
      </div>`,
      showCancelButton: true,
      confirmButtonColor: '#2563eb',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'เริ่มดึงแนวถนนอัตโนมัติ',
      cancelButtonText: 'ยกเลิก'
    });
    if (!confirm.isConfirmed) return;

    setIsBatchRouting(true);
    let aborted = false;
    const updatedList: LocalRoadRecord[] = [];
    let failedCount = 0;

    void Swal.fire({
      title: 'กำลังดึงแนวถนนอัตโนมัติ...',
      html: `<div id="batch-route-status" class="text-xs text-slate-600">กำลังเตรียมข้อมูล 0 / ${targets.length} สายทาง</div>`,
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      showCancelButton: true,
      cancelButtonColor: '#e11d48',
      cancelButtonText: 'หยุดและบันทึกส่วนที่ดึงแล้ว',
      didOpen: () => {
        const cancelBtn = Swal.getCancelButton();
        if (cancelBtn) {
          cancelBtn.addEventListener('click', () => {
            aborted = true;
          });
        }
      }
    });

    try {
      for (let i = 0; i < targets.length; i += 1) {
        if (aborted) break;
        const road = targets[i];
        const start = parseNumericLatLng(road.startLat, road.startLng);
        const end = parseNumericLatLng(road.endLat, road.endLng);
        if (!start || !end) continue;

        const statusEl = document.getElementById('batch-route-status');
        if (statusEl) {
          const pct = Math.round(((i + 1) / targets.length) * 100);
          const label = road.highwayCode || road.roadName || `#${road.sequenceNo}`;
          statusEl.innerHTML = `
            <div class="space-y-2 text-left">
              <div class="flex justify-between font-semibold text-slate-800">
                <span class="truncate pr-2">${label}</span>
                <span>${i + 1} / ${targets.length} (${pct}%)</span>
              </div>
              <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                <div class="h-full bg-blue-600 transition-all" style="width:${pct}%"></div>
              </div>
              <div class="text-[11px] text-slate-500">สำเร็จแล้ว ${updatedList.length} สาย · ข้าม/ไม่พบแนว ${failedCount} สาย</div>
            </div>
          `;
        }

        const res = await fetchOsrmRoadRoute(start, end);
        if (res && res.coords.length >= 2) {
          updatedList.push({
            ...road,
            routePath: res.coords,
            updatedAt: new Date().toISOString()
          });
        } else {
          failedCount += 1;
        }

        if (i < targets.length - 1 && !aborted) {
          await new Promise(resolve => window.setTimeout(resolve, 160));
        }
      }

      Swal.close();

      if (updatedList.length > 0) {
        onBatchUpdateRoads(
          updatedList,
          `ดึงแนวถนนอัตโนมัติสำเร็จ ${updatedList.length} สายทาง`
        );
      }

      await Swal.fire({
        icon: updatedList.length > 0 ? 'success' : 'warning',
        title: aborted ? 'หยุดการดึงแนวถนนแล้ว' : 'ดึงแนวถนนอัตโนมัติเสร็จสิ้น',
        html: `<div class="text-xs text-slate-600 space-y-1 text-left">
          <div>• ดึงแนวถนนสำเร็จ: <b class="text-emerald-700">${updatedList.length}</b> สายทาง</div>
          ${failedCount > 0 ? `<div>• ยังไม่พบเส้นทางในแผนที่สาธารณะ: <b class="text-amber-700">${failedCount}</b> สายทาง (วาดมือบนแผนที่ได้)</div>` : ''}
        </div>`,
        confirmButtonColor: '#2563eb'
      });
    } finally {
      setIsBatchRouting(false);
    }
  };

  const confirmDelete = (road: LocalRoadRecord) => {
    if (!isAdmin) return;
    Swal.fire({
      title: 'ยืนยันการลบข้อมูลสายทาง?',
      text: `ลำดับที่ ${road.sequenceNo} ${road.highwayCode ? `(${road.highwayCode}) ` : ''}${road.roadName || ''}`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'ยืนยันลบ',
      cancelButtonText: 'ยกเลิก'
    }).then(res => {
      if (res.isConfirmed) onDeleteRoad(road.id);
    });
  };

  const hasActiveFilters =
    registryFilter !== 'all' ||
    roadClassFilter !== 'all' ||
    surfaceFilter !== 'all' ||
    coordFilter !== 'all' ||
    Boolean(searchQuery.trim());

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col 2xl:flex-row 2xl:items-center 2xl:justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2 leading-snug">
            <Route className="w-5 h-5 text-blue-600 shrink-0" />
            <span>ทะเบียนถนน / ทางหลวงท้องถิ่น (อบต.ไร่ใต้)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            {kpi.unregistered === 0
              ? `เฉพาะสายทางที่มีทะเบียนและรหัสทางหลวงแล้ว ${roads.length} สายทาง`
              : `ข้อมูลสายทางทั้งหมด ${roads.length} สายทาง`}{' '}
            (แสดงหน่วยหลักเป็น <strong>เมตร</strong> พร้อมรหัสระบบแยกรายการอัตโนมัติและสำรองบน Google Sheet)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 2xl:justify-end">
          {isAdmin && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                title="นำเข้าไฟล์ INF001 (.csv / .xlsx)"
              >
                <Upload className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>นำเข้า INF001</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() =>
              exportLocalRoadsToExcel(
                filteredRoads,
                registryFilter === 'registered'
                  ? 'มีทะเบียน'
                  : registryFilter === 'unregistered'
                  ? 'ไม่มีทะเบียน'
                  : 'ทั้งหมด'
              )
            }
            disabled={filteredRoads.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>ส่งออก Excel</span>
          </button>

          {roads.length >= 2 && (
            <button
              type="button"
              onClick={() => setIsOverlapModalOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                overlapSummary.unresolvedCount > 0
                  ? 'bg-rose-50 border-rose-200 hover:bg-rose-100 text-rose-800'
                  : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
              }`}
              title="ตรวจสอบสายทางที่มีพิกัดวิ่งทับซ้อนบนถนนเส้นเดียวกัน (แยกจากจุดตัดทางแยก)"
            >
              <GitCompareArrows
                className={`w-3.5 h-3.5 shrink-0 ${
                  overlapSummary.unresolvedCount > 0 ? 'text-rose-600' : 'text-slate-500'
                }`}
              />
              <span className="tabular-nums">
                ตรวจสายทางทับซ้อน ({overlapSummary.unresolvedCount})
              </span>
            </button>
          )}

          {isAdmin && onBatchUpdateRoads && roadsReadyForAutoRoute.length > 0 && (
            <button
              type="button"
              disabled={isBatchRouting}
              onClick={handleBatchAutoRoute}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-900 text-xs font-semibold transition cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
              title="ดึงแนวถนนโค้งตามถนนจริงอัตโนมัติสำหรับสายทางที่มีพิกัดเริ่มต้น-สิ้นสุด"
            >
              {isBatchRouting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 shrink-0" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              )}
              <span>ดึงแนวถนนอัตโนมัติ ({roadsReadyForAutoRoute.length})</span>
            </button>
          )}

          {isAdmin && onPushSyncToCloud && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => onPushSyncToCloud()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 hover:bg-sky-100 text-sky-900 text-xs font-semibold transition cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
              title="บันทึกสำรองข้อมูลทะเบียนถนนทั้งหมดไปยังแท็บ ทะเบียนถนนท้องถิ่น ใน Google Sheet"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>สำรองขึ้น Google Sheet</span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditingRoad(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>เพิ่มสายทางใหม่</span>
            </button>
          )}
        </div>
      </div>

      {/* Apps Script Update Notice */}
      {isAdmin && needsScriptUpdate && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CloudOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950 space-y-0.5">
              <div className="font-bold">
                แท็บ &ldquo;ทะเบียนถนนท้องถิ่น&rdquo; ยังไม่ได้ซิงค์ขึ้น Google Sheet (ต้องอัปเดตโค้ด Apps Script {LATEST_GAS_VERSION} 1 ครั้ง)
              </div>
              <p className="text-amber-800/90 leading-relaxed">
                ข้อมูลทั้ง {roads.length} สายทางถูกเก็บในเครื่องนี้เรียบร้อยแล้ว เมื่อคัดลอกโค้ด Apps Script เวอร์ชัน {LATEST_GAS_VERSION} ไป Deploy ใหม่ แล้วกด &ldquo;สำรองขึ้น Google Sheet&rdquo; ระบบจะสร้างแท็บ &ldquo;ทะเบียนถนนท้องถิ่น&rdquo; และสำรองข้อมูลอัตโนมัติ
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenManual && (
              <button
                type="button"
                onClick={onOpenManual}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>ไปหน้าคู่มือเพื่อดูโค้ดล่าสุด</span>
              </button>
            )}
            {onPushSyncToCloud && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => onPushSyncToCloud()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100/70 text-amber-900 border border-amber-300 text-xs font-semibold transition cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>ลองซิงค์อีกครั้ง</span>
              </button>
            )}
          </div>
        </div>
      )}

      {isAdmin && !needsScriptUpdate && syncError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <CloudOff className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{syncError}</span>
          </div>
          <div className="flex items-center gap-2">
            {onPushSyncToCloud && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => onPushSyncToCloud()}
                className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
              >
                ส่งซิงค์อีกครั้ง
              </button>
            )}
            {onRefreshFromCloud && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => onRefreshFromCloud()}
                className="px-3 py-1 rounded-lg bg-white border border-rose-200 text-rose-800 font-semibold cursor-pointer"
              >
                ดึงจาก Sheet
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4-Card KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-px bg-slate-200">
          <button
            type="button"
            onClick={() => {
              setRegistryFilter('all');
              setPage(1);
            }}
            className={`p-4 text-left transition cursor-pointer min-w-0 ${
              registryFilter === 'all' ? 'bg-slate-50' : 'bg-white hover:bg-slate-50/80'
            }`}
          >
            <div className="text-xs font-medium text-slate-500">สายทางทั้งหมดในเขต อบต.</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {kpi.total.toLocaleString('th-TH')} <span className="text-xs font-semibold text-slate-500">สาย</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              รวม {formatRoadMeters(kpi.totalMeters, true)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setRegistryFilter('registered');
              setPage(1);
            }}
            className={`p-4 text-left transition cursor-pointer min-w-0 ${
              registryFilter === 'registered' ? 'bg-blue-50/70' : 'bg-white hover:bg-blue-50/40'
            }`}
          >
            <div className="text-xs font-medium text-blue-700">มีทะเบียนทางหลวงท้องถิ่น</div>
            <div className="text-2xl font-bold text-blue-700 tabular-nums mt-1">
              {kpi.registered.toLocaleString('th-TH')} <span className="text-xs font-semibold">สาย</span>
            </div>
            <div className="text-[11px] text-blue-600/80 mt-0.5 tabular-nums">
              รวม {formatRoadMeters(kpi.registeredMeters, true)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setRegistryFilter('unregistered');
              setPage(1);
            }}
            className={`p-4 text-left transition cursor-pointer min-w-0 ${
              registryFilter === 'unregistered' ? 'bg-slate-100' : 'bg-white hover:bg-slate-50'
            }`}
          >
            <div className="text-xs font-medium text-slate-600">ยังไม่มีทะเบียนทางหลวงท้องถิ่น</div>
            <div className="text-2xl font-bold text-slate-700 tabular-nums mt-1">
              {kpi.unregistered.toLocaleString('th-TH')} <span className="text-xs font-semibold text-slate-500">สาย</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {kpi.unregistered === 0
                ? 'คัดกรองออกแล้ว (เก็บเฉพาะสายมีรหัสทางหลวง)'
                : 'คลิกเพื่อกรองเฉพาะสายทางที่ยังไม่มีทะเบียน'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setCoordFilter(prev => (prev === 'with_coords' ? 'all' : 'with_coords'));
              setPage(1);
            }}
            className={`p-4 text-left transition cursor-pointer min-w-0 ${
              coordFilter === 'with_coords' ? 'bg-emerald-50/70' : 'bg-white hover:bg-emerald-50/40'
            }`}
          >
            <div className="text-xs font-medium text-emerald-700">มีพิกัดแสดงบนแผนที่สายทาง</div>
            <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">
              {kpi.withCoords.toLocaleString('th-TH')} <span className="text-xs font-semibold">สาย</span>
            </div>
            <div className="text-[11px] text-emerald-600/80 mt-0.5">
              ดูและเปิดปิดชั้นข้อมูลได้ที่หน้า &ldquo;แผนที่สายทาง&rdquo;
            </div>
          </button>
        </div>
      </div>

      {/* Optional On-Demand Cleanup Strip if any unregistered/no-code roads remain */}
      {isAdmin && onPruneUnregisteredRoads && filterRegisteredLocalRoads(roads).removedCount > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-xl px-4 py-2.5 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              พบสายทางที่ยังไม่ลงทะเบียนหรือยังไม่มีรหัสทางหลวง{' '}
              <b>{filterRegisteredLocalRoads(roads).removedCount}</b> สายทาง
            </span>
          </div>
          <button
            type="button"
            onClick={async () => {
              const { kept, removedCount } = filterRegisteredLocalRoads(roads);
              const confirm = await Swal.fire({
                icon: 'warning',
                title: 'เก็บเฉพาะสายทางที่มีทะเบียนและรหัสทางหลวง?',
                html: `<div class="text-xs text-slate-600 text-left space-y-1">
                  <div>• คงไว้: <b class="text-blue-700">${kept.length}</b> สายทาง (มีทะเบียนและรหัสทางหลวงแล้ว)</div>
                  <div>• ตัดออก: <b class="text-rose-700">${removedCount}</b> สายทาง (ยังไม่ลงทะเบียน / ไม่มีรหัส)</div>
                </div>`,
                showCancelButton: true,
                confirmButtonColor: '#2563eb',
                cancelButtonColor: '#64748b',
                confirmButtonText: 'ยืนยันคัดกรองและซิงค์',
                cancelButtonText: 'ยกเลิก'
              });
              if (confirm.isConfirmed) {
                onPruneUnregisteredRoads();
                setRegistryFilter('all');
                setPage(1);
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            เก็บเฉพาะสายที่มีทะเบียนและรหัสทางหลวง
          </button>
        </div>
      )}

      {/* Duplicate HighwayCode Info Strip (if any duplicate codes exist) */}
      {duplicateHighwayCodeMap.size > 0 && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-xl px-3.5 py-2 text-xs text-amber-900 flex flex-wrap items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span className="font-semibold">พบรหัสทางหลวงท้องถิ่นที่ซ้ำกันในข้อมูลต้นฉบับ:</span>
          {Array.from(duplicateHighwayCodeMap.entries()).map(([code, count]) => (
            <button
              key={code}
              type="button"
              onClick={() => {
                setSearchQuery(code);
                setRegistryFilter('all');
                setPage(1);
              }}
              className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 font-mono font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
              title="คลิกเพื่อกรองดูสายทางที่มีรหัสนี้ทั้งหมด"
            >
              {code} ({count} สาย)
            </button>
          ))}
          <span className="text-amber-800/80">
            (เก็บแยกด้วยรหัสหลัก ID อัตโนมัติไม่ให้ทับกัน สามารถคลิกเพื่อตรวจสอบหรือแก้ไขรหัสได้)
          </span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-col xl:flex-row items-stretch xl:items-center gap-2 shadow-2xs">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="ค้นหาชื่อถนน, เลขรหัสทางหลวง (รองรับเลขไทย/อารบิก เช่น 187-010), ลำดับ, หมู่บ้าน..."
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <Filter className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
          <select
            value={registryFilter}
            onChange={e => {
              setRegistryFilter(e.target.value as RegistryFilter);
              setPage(1);
            }}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
          >
            <option value="all">สถานะทะเบียน: ทั้งหมด ({kpi.total})</option>
            <option value="registered">มีทะเบียนทางหลวงท้องถิ่น ({kpi.registered})</option>
            <option value="unregistered">ไม่มีทะเบียนฯ ({kpi.unregistered})</option>
          </select>

          <select
            value={roadClassFilter}
            onChange={e => {
              setRoadClassFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
          >
            <option value="all">สายทาง: ทั้งหมด</option>
            <option value="หลัก">สายหลัก</option>
            <option value="รอง">สายรอง</option>
          </select>

          <select
            value={surfaceFilter}
            onChange={e => {
              setSurfaceFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
          >
            <option value="all">ผิวถนน: ทุกประเภท</option>
            {ROAD_SURFACE_META.map(m => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setRegistryFilter('all');
                setRoadClassFilter('all');
                setSurfaceFilter('all');
                setCoordFilter('all');
                setSearchQuery('');
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer"
            >
              ล้างตัวกรอง
            </button>
          )}
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 rounded-t-2xl flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            แสดงผล <strong className="text-slate-900 tabular-nums">{filteredRoads.length}</strong> สายทาง
            {' · '}ระยะทางรวมในรายการที่กรอง <strong className="text-blue-800 tabular-nums">{formatRoadMeters(filteredTotalMeters, true)}</strong>
          </span>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && onResequenceByCode && resequenceLocalRoadsByHighwayCode(roads).changed && (
              <button
                type="button"
                onClick={async () => {
                  const confirm = await Swal.fire({
                    icon: 'question',
                    title: 'เรียงลำดับ / ID ใหม่ตามรหัสทางหลวง?',
                    text: 'ระบบจะเรียงลำดับสายทาง (#1, #2, ...) และปรับรหัสระบบ (road-001, road-002, ...) ใหม่ตามรหัสทางหลวงท้องถิ่น พร้อมรักษาข้อมูลแนวถนนและการตรวจสอบไว้ครบถ้วน',
                    showCancelButton: true,
                    confirmButtonColor: '#2563eb',
                    cancelButtonColor: '#64748b',
                    confirmButtonText: 'ยืนยันเรียงใหม่และซิงค์',
                    cancelButtonText: 'ยกเลิก'
                  });
                  if (confirm.isConfirmed) {
                    onResequenceByCode();
                    setPage(1);
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
                title="จัดเรียงลำดับและ ID ใหม่ตามรหัสทางหลวงท้องถิ่น"
              >
                <ArrowUpDown className="w-3 h-3 shrink-0" />
                <span>เรียงลำดับ/ID ตามรหัสทางหลวง</span>
              </button>
            )}

            {/* Column size presets (ย่อ / มาตรฐาน / ขยาย) */}
            <div
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]"
              title="ปรับขนาดความกว้างคอลัมน์ทั้งหมดแบบด่วน"
            >
              <button
                type="button"
                onClick={() => applyColumnPreset('compact')}
                className={`px-2 py-1 rounded-md font-semibold transition cursor-pointer whitespace-nowrap ${
                  activePreset === 'compact'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                ย่อพอดีจอ
              </button>
              <button
                type="button"
                onClick={() => applyColumnPreset('standard')}
                className={`px-2 py-1 rounded-md font-semibold transition cursor-pointer whitespace-nowrap ${
                  activePreset === 'standard'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                มาตรฐาน
              </button>
              <button
                type="button"
                onClick={() => applyColumnPreset('wide')}
                className={`px-2 py-1 rounded-md font-semibold transition cursor-pointer whitespace-nowrap ${
                  activePreset === 'wide'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                ขยายกว้าง
              </button>
            </div>

            {/* Column visibility toggle (ย่อ/ซ่อนคอลัมน์รายช่อง) */}
            <div ref={columnPickerRef} className="relative">
              <button
                type="button"
                onClick={() => setIsColumnPickerOpen(prev => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  hiddenCols.length > 0
                    ? 'bg-blue-50 border-blue-200 text-blue-800'
                    : 'bg-white border-slate-200 hover:bg-slate-100 text-slate-700'
                }`}
                title="เลือกย่อ/ซ่อน หรือแสดงคอลัมน์ที่ต้องการ"
              >
                <Columns3 className="w-3.5 h-3.5" />
                <span>
                  คอลัมน์ ({visibleColumns.length}/{ROAD_COLUMNS.length})
                </span>
              </button>

              {isColumnPickerOpen && (
                <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white border border-slate-200 shadow-xl z-40 p-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                    <span className="font-bold text-slate-800">แสดง / ซ่อนคอลัมน์</span>
                    <button
                      type="button"
                      onClick={handleResetColumns}
                      className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:text-blue-900 font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>รีเซ็ต</span>
                    </button>
                  </div>
                  <div className="space-y-1">
                    {ROAD_COLUMNS.map(col => {
                      const isVisible = !hiddenColSet.has(col.key);
                      return (
                        <label
                          key={col.key}
                          className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg ${
                            col.hideable
                              ? 'hover:bg-slate-50 cursor-pointer text-slate-700'
                              : 'opacity-60 cursor-not-allowed text-slate-500'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isVisible}
                              disabled={!col.hideable}
                              onChange={() => col.hideable && toggleColumnVisibility(col.key)}
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            />
                            <span className="font-medium">{col.label}</span>
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                            {colWidths[col.key]}px
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-100 leading-relaxed">
                    เคล็ดลับ: ลากเส้นขอบขวาของหัวคอลัมน์เพื่อปรับย่อ/ขยายทีละช่อง หรือดับเบิลคลิกเพื่อรีเซ็ต
                  </p>
                </div>
              )}
            </div>

            {activePreset === 'custom' && (
              <button
                type="button"
                onClick={handleResetColumns}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 cursor-pointer whitespace-nowrap"
                title="คืนค่าความกว้างคอลัมน์มาตรฐาน"
              >
                <RotateCcw className="w-3 h-3" />
                <span>รีเซ็ตขนาด</span>
              </button>
            )}

            {/* Quick Horizontal Scroll Buttons (shown when table overflows) */}
            {scrollMetrics.hasOverflow && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 py-0.5">
                <button
                  type="button"
                  disabled={!scrollMetrics.canScrollLeft}
                  onClick={() => scrollHorizontalBy(-240)}
                  className="p-1 rounded hover:bg-slate-100 disabled:opacity-35 text-slate-700 cursor-pointer disabled:cursor-not-allowed"
                  title="เลื่อนดูคอลัมน์ทางซ้าย"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-[10px] font-semibold text-slate-500 px-0.5 whitespace-nowrap">
                  เลื่อนซ้าย-ขวา
                </span>
                <button
                  type="button"
                  disabled={!scrollMetrics.canScrollRight}
                  onClick={() => scrollHorizontalBy(240)}
                  className="p-1 rounded hover:bg-slate-100 disabled:opacity-35 text-slate-700 cursor-pointer disabled:cursor-not-allowed"
                  title="เลื่อนดูคอลัมน์ทางขวา"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 disabled:opacity-40 font-semibold cursor-pointer"
                >
                  ก่อนหน้า
                </button>
                <span className="tabular-nums font-semibold">
                  หน้า {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 disabled:opacity-40 font-semibold cursor-pointer"
                >
                  ถัดไป
                </button>
              </div>
            )}
          </div>
        </div>

        <div
          ref={tableScrollRef}
          onScroll={handleMainTableScroll}
          className="overflow-auto custom-table-scroll max-h-[68vh] min-h-[320px] rounded-b-2xl"
        >
          <table
            className="table-fixed text-left border-collapse text-xs"
            style={{ width: `${totalTableWidth}px`, minWidth: '100%' }}
          >
            <colgroup>
              {visibleColumns.map(col => (
                <col key={col.key} style={{ width: `${colWidths[col.key]}px` }} />
              ))}
            </colgroup>

            <thead className="sticky top-0 z-20">
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                {visibleColumns.map(col => {
                  const isStickyActions = col.key === 'actions';
                  const isResizing = activeResizeCol === col.key;
                  const alignClass =
                    col.align === 'center'
                      ? 'text-center'
                      : col.align === 'right'
                      ? 'text-right'
                      : 'text-left';
                  return (
                    <th
                      key={col.key}
                      className={`relative py-2.5 px-3 font-bold select-none bg-slate-100 ${alignClass} ${
                        isStickyActions
                          ? `sticky right-0 z-30 ${
                              scrollMetrics.canScrollRight
                                ? 'shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.14)] border-l border-slate-200'
                                : ''
                            }`
                          : ''
                      }`}
                    >
                      <span className="block truncate pr-1" title={col.label}>
                        {col.label}
                      </span>

                      {/* Drag handle to shrink/expand column width */}
                      <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={`ปรับความกว้างคอลัมน์ ${col.label}`}
                        onPointerDown={e => handleResizePointerDown(col, e)}
                        onDoubleClick={e => {
                          e.stopPropagation();
                          setColWidths(prev => ({ ...prev, [col.key]: col.defaultWidth }));
                        }}
                        title="ลากซ้าย-ขวาเพื่อย่อ/ขยายคอลัมน์ (ดับเบิลคลิกเพื่อรีเซ็ต)"
                        className="group/resizer absolute top-0 right-0 h-full w-2.5 cursor-col-resize flex items-center justify-end z-10 touch-none"
                      >
                        <span
                          className={`h-4/6 w-[2px] rounded-full transition-colors ${
                            isResizing
                              ? 'bg-blue-600 w-[3px]'
                              : 'bg-slate-300/80 group-hover/resizer:bg-blue-500'
                          }`}
                        />
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {pagedRoads.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length} className="py-12 text-center text-slate-400">
                    ไม่พบสายทางถนนตามเงื่อนไขที่ค้นหา
                  </td>
                </tr>
              ) : (
                pagedRoads.map(road => {
                  const surfaceTags = getRoadSurfaceTags(road);
                  const hasCoords = hasRoadCoordinates(road);
                  const isDupCode = Boolean(
                    road.highwayCode && duplicateHighwayCodeMap.has(road.highwayCode.trim())
                  );
                  const routeUrl =
                    road.startLat && road.startLng && road.endLat && road.endLng
                      ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
                          `${road.startLat},${road.startLng}`
                        )}&destination=${encodeURIComponent(`${road.endLat},${road.endLng}`)}`
                      : '';

                  const isSelected = selectedRowId === road.id;

                  return (
                    <tr
                      key={road.id}
                      onClick={e => {
                        const clickedInteractive = Boolean((e.target as HTMLElement).closest('button, a'));
                        setSelectedRowId(prev =>
                          clickedInteractive ? road.id : prev === road.id ? null : road.id
                        );
                      }}
                      className={`group cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-sky-50/80 [&>td]:shadow-[inset_0_1px_0_0_rgba(59,130,246,0.6),inset_0_-1px_0_0_rgba(59,130,246,0.6)] [&>td:first-child]:shadow-[inset_2px_1px_0_0_rgba(37,99,235,0.8),inset_0_-1px_0_0_rgba(59,130,246,0.6)]'
                          : 'hover:bg-blue-50/40'
                      }`}
                    >
                      {!hiddenColSet.has('sequence') && (
                        <td className="py-2.5 px-3 align-top overflow-hidden">
                          <div className="font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            #{road.sequenceNo}
                          </div>
                          <div
                            className="text-[10px] font-mono text-slate-400 truncate"
                            title={road.id}
                          >
                            {road.id}
                          </div>
                        </td>
                      )}

                      {!hiddenColSet.has('registry') && (
                        <td className="py-2.5 px-3 align-top space-y-1 overflow-hidden">
                          <div className="flex flex-wrap items-center gap-1">
                            {road.hasRegistry ? (
                              <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 border border-blue-200 text-[10px] font-bold whitespace-nowrap">
                                มีทะเบียน
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold whitespace-nowrap">
                                ไม่มีทะเบียน
                              </span>
                            )}
                            {road.roadClass && (
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap ${
                                  road.roadClass === 'หลัก'
                                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                    : 'bg-teal-50 text-teal-800 border-teal-200'
                                }`}
                              >
                                สาย{road.roadClass}
                              </span>
                            )}
                          </div>
                          <div className="font-mono font-bold text-slate-800 flex flex-wrap items-center gap-1">
                            <span className="break-all">{road.highwayCode || '-'}</span>
                            {isDupCode && (
                              <span
                                title="พบรหัสทางหลวงท้องถิ่นซ้ำกับสายทางอื่น (เก็บแยก ID อัตโนมัติแล้ว)"
                                className="px-1 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-sans font-bold whitespace-nowrap"
                              >
                                รหัสซ้ำ
                              </span>
                            )}
                          </div>
                        </td>
                      )}

                      {!hiddenColSet.has('roadName') && (
                        <td className="py-2.5 px-3 align-top overflow-hidden">
                          <div className="font-semibold text-slate-900 break-words">
                            {road.roadName || (
                              <span className="text-slate-400 italic">ไม่ระบุชื่อถนน</span>
                            )}
                          </div>
                          {(road.villageName || road.villageNo) && (
                            <div className="text-[11px] text-slate-500 mt-0.5 break-words">
                              {road.villageName ? `${road.villageName} ` : ''}
                              {road.villageNo ? `หมู่ ${road.villageNo}` : ''}
                            </div>
                          )}
                        </td>
                      )}

                      {!hiddenColSet.has('widthLanes') && (
                        <td className="py-2.5 px-3 align-top text-center text-slate-700 tabular-nums overflow-hidden">
                          <div className="whitespace-nowrap">
                            {road.widthMeters != null ? `${road.widthMeters} ม.` : '-'}
                          </div>
                          <div className="text-[10px] text-slate-400 whitespace-nowrap">
                            {road.lanes != null ? `${road.lanes} เลน` : '-'}
                          </div>
                        </td>
                      )}

                      {!hiddenColSet.has('surface') && (
                        <td className="py-2.5 px-3 align-top space-y-1 overflow-hidden">
                          <div className="font-bold text-blue-900 tabular-nums">
                            {formatRoadMeters(road.totalLengthMeters, true)}
                          </div>
                          {surfaceTags.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {surfaceTags.map(tag => (
                                <span
                                  key={tag.key}
                                  className={`px-1.5 py-0.2 rounded border text-[10px] font-semibold tabular-nums whitespace-nowrap ${tag.badgeClass}`}
                                >
                                  {tag.shortLabel} {tag.meters.toLocaleString('th-TH')} ม.
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                      )}

                      {!hiddenColSet.has('establishment') && (
                        <td className="py-2.5 px-3 align-top text-[11px] text-slate-600 overflow-hidden">
                          <div className="break-words">{road.establishmentType || '-'}</div>
                          {road.transferType && (
                            <div className="text-[10px] text-slate-400 break-words">
                              {road.transferType}
                            </div>
                          )}
                        </td>
                      )}

                      {!hiddenColSet.has('map') && (
                        <td className="py-2.5 px-3 align-top text-center overflow-hidden">
                          {hasCoords ? (
                            <div className="inline-flex flex-col items-center gap-1">
                              <div className="inline-flex flex-wrap justify-center items-center gap-1">
                                {onOpenOnMap && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenOnMap(road, false)}
                                    className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    title="เปิดดูสายทางนี้ในหน้าแผนที่สายทาง"
                                  >
                                    <MapIcon className="w-3 h-3" />
                                    <span>ดูแผนที่</span>
                                  </button>
                                )}
                                {routeUrl && (
                                  <a
                                    href={routeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200"
                                    title="เปิดนำทางใน Google Maps"
                                  >
                                    <Navigation className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400 inline-flex items-center gap-0.5 whitespace-nowrap">
                              <MapPin className="w-3 h-3" />
                              <span>ไม่มีพิกัด</span>
                            </span>
                          )}
                        </td>
                      )}

                      {!hiddenColSet.has('actions') && (
                        <td
                          className={`py-2.5 px-3 align-top text-right sticky right-0 z-10 transition-colors ${
                            isSelected
                              ? `bg-sky-50 ${
                                  scrollMetrics.canScrollRight
                                    ? 'border-l border-blue-200/80 shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12),inset_-2px_1px_0_0_rgba(37,99,235,0.8),inset_0_-1px_0_0_rgba(59,130,246,0.6)]'
                                    : 'shadow-[inset_-2px_1px_0_0_rgba(37,99,235,0.8),inset_0_-1px_0_0_rgba(59,130,246,0.6)]'
                                }`
                              : `bg-white group-hover:bg-sky-50 ${
                                  scrollMetrics.canScrollRight
                                    ? 'shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)] border-l border-slate-100'
                                    : ''
                                }`
                          }`}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRoad(road);
                                setModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition cursor-pointer"
                              title={isAdmin ? 'แก้ไขข้อมูลสายทาง' : 'ดูรายละเอียดสายทาง'}
                            >
                              {isAdmin ? (
                                <Edit3 className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => confirmDelete(road)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                title="ลบรายการสายทาง"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      <LocalRoadModal
        isOpen={modalOpen}
        initialRoad={editingRoad}
        existingRoads={roads}
        isAdmin={isAdmin}
        onClose={() => {
          setModalOpen(false);
          setEditingRoad(null);
        }}
        onSave={saved => {
          onSaveRoad(saved);
          setModalOpen(false);
          setEditingRoad(null);
        }}
        onOpenOnMap={
          onOpenOnMap
            ? road => {
                setModalOpen(false);
                setEditingRoad(null);
                onOpenOnMap(road, true);
              }
            : undefined
        }
      />

      {/* Road Overlap Inspector Modal */}
      <RoadOverlapModal
        isOpen={isOverlapModalOpen}
        roads={roads}
        onlyRegistered={false}
        isAdmin={isAdmin}
        onClose={() => setIsOverlapModalOpen(false)}
        onCompareOnMap={
          onCompareRoadsOnMap
            ? (roadAId, roadBId) => {
                setIsOverlapModalOpen(false);
                onCompareRoadsOnMap(roadAId, roadBId);
              }
            : undefined
        }
        onConfirmNonOverlap={handleConfirmNonOverlap}
        onRevokeClearance={handleRevokeClearance}
      />
    </div>
  );
};
