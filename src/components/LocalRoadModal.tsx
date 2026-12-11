import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import {
  AlertTriangle,
  Compass,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Route,
  Save,
  Trash2,
  X
} from 'lucide-react';
import { LocalRoadRecord, LocalRoadSurfaceMeters } from '../types/project';
import {
  ROAD_SURFACE_META,
  createEmptySurfaceMeters,
  formatRoadMeters,
  normalizeLocalRoadToArabic,
  sumSurfaceMeters
} from '../utils/localRoadCsvParser';
import {
  calculatePolylineDistanceMeters,
  fetchOsrmRoadRoute,
  formatDistanceThai,
  parseNumericLatLng
} from '../utils/mapGeometry';

import type { PickerToolMode } from './CoordinatePickerMapModal';

const LazyCoordinatePickerMapModal = lazy(() =>
  import('./CoordinatePickerMapModal').then(m => ({ default: m.CoordinatePickerMapModal }))
);

interface LocalRoadModalProps {
  isOpen: boolean;
  initialRoad: LocalRoadRecord | null;
  existingRoads: LocalRoadRecord[];
  isAdmin: boolean;
  onClose: () => void;
  onSave: (road: LocalRoadRecord) => void;
  onOpenOnMap?: (road: LocalRoadRecord) => void;
}

export const LocalRoadModal: React.FC<LocalRoadModalProps> = ({
  isOpen,
  initialRoad,
  existingRoads,
  isAdmin,
  onClose,
  onSave,
  onOpenOnMap
}) => {
  const [form, setForm] = useState<LocalRoadRecord | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerInitialMode, setPickerInitialMode] = useState<PickerToolMode>('startPoint');
  const [isSnappingRoute, setIsSnappingRoute] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (initialRoad) {
      setForm({
        ...initialRoad,
        surfaceMeters: { ...createEmptySurfaceMeters(), ...(initialRoad.surfaceMeters || {}) },
        routePath: Array.isArray(initialRoad.routePath)
          ? initialRoad.routePath.map(pt => [pt[0], pt[1]] as [number, number])
          : undefined
      });
    } else {
      const maxSeq = existingRoads.reduce((max, r) => Math.max(max, Number(r.sequenceNo) || 0), 0);
      const nextSeq = maxSeq + 1;
      const nowIso = new Date().toISOString();
      setForm({
        id: `road-${Date.now().toString(36)}-${String(nextSeq).padStart(3, '0')}`,
        sequenceNo: nextSeq,
        province: 'อุบลราชธานี',
        district: 'พิบูลมังสาหาร',
        localOrg: 'อบต.ไร่ใต้',
        roadName: '',
        hasRegistry: true,
        highwayCode: '',
        roadClass: 'รอง',
        villageType: '',
        villageName: '',
        villageNo: '',
        widthMeters: null,
        lanes: null,
        surfaceMeters: createEmptySurfaceMeters(),
        totalLengthMeters: 0,
        drainage: 'ไม่มี',
        lighting: 'ไม่มี',
        lightPoles: '',
        lightBulbs: '',
        roadsideTrees: 'ไม่มี',
        establishmentType: 'อปท. จัดตั้ง/สร้างเอง',
        transferType: '',
        transferOther: '',
        transferYear: '',
        transferAgency: '',
        transferDocument: 'ไม่มี',
        currentStatus: '',
        startLat: '',
        startLng: '',
        endLat: '',
        endLng: '',
        routePath: undefined,
        notes: '',
        createdAt: nowIso,
        updatedAt: nowIso
      });
    }
  }, [isOpen, initialRoad, existingRoads]);

  const duplicateCodeMatches = useMemo(() => {
    if (!form) return [];
    const code = (form.highwayCode || '').trim();
    if (!code) return [];
    return existingRoads.filter(
      r => r.id !== form.id && (r.highwayCode || '').trim() === code
    );
  }, [form, existingRoads]);

  if (!isOpen || !form) return null;

  const surfaceSum = sumSurfaceMeters(form.surfaceMeters);

  const handleSurfaceChange = (key: keyof LocalRoadSurfaceMeters, rawVal: string) => {
    const val = Math.max(0, Number(rawVal) || 0);
    setForm(prev => {
      if (!prev) return prev;
      const nextSurfaces = { ...prev.surfaceMeters, [key]: val };
      const nextSum = sumSurfaceMeters(nextSurfaces);
      return {
        ...prev,
        surfaceMeters: nextSurfaces,
        totalLengthMeters: nextSum > 0 ? nextSum : prev.totalLengthMeters
      };
    });
  };

  const handleCoordInput = (point: 'start' | 'end', axis: 'Lat' | 'Lng', rawValue: string) => {
    const combinedMatch = rawValue.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (combinedMatch) {
      const latKey = `${point}Lat` as 'startLat' | 'endLat';
      const lngKey = `${point}Lng` as 'startLng' | 'endLng';
      setForm(prev => (prev ? { ...prev, [latKey]: combinedMatch[1], [lngKey]: combinedMatch[2] } : prev));
      return;
    }
    const targetKey = `${point}${axis}` as 'startLat' | 'startLng' | 'endLat' | 'endLng';
    setForm(prev => (prev ? { ...prev, [targetKey]: rawValue } : prev));
  };

  const handleAutoSnapRoute = async () => {
    if (!form) return;
    const start = parseNumericLatLng(form.startLat, form.startLng);
    const end = parseNumericLatLng(form.endLat, form.endLng);
    if (!start || !end) {
      Swal.fire({
        icon: 'warning',
        title: 'กรุณาระบุพิกัดจุดเริ่มต้นและจุดสิ้นสุดก่อน',
        text: 'กรอกพิกัดทั้งสองจุด หรือกด "ปักหมุด / วาดแนวถนนบนแผนที่" เพื่อเลือกจุดบนแผนที่ก่อนครับ',
        confirmButtonColor: '#2563eb'
      });
      return;
    }

    setIsSnappingRoute(true);
    const result = await fetchOsrmRoadRoute(start, end);
    setIsSnappingRoute(false);

    if (!result) {
      Swal.fire({
        icon: 'info',
        title: 'ไม่พบแนวถนนอัตโนมัติในพื้นที่นี้',
        text: 'แนะนำกดปุ่ม "ปักหมุด / วาดแนวถนนบนแผนที่" แล้วเลือกโหมด "วาดแนวถนนเอง" เพื่อคลิกลากตามภาพดาวเทียมครับ',
        confirmButtonColor: '#2563eb'
      });
      return;
    }

    setForm(prev => (prev ? { ...prev, routePath: result.coords } : prev));
    Swal.fire({
      icon: 'success',
      title: 'ดึงแนวถนนอัตโนมัติสำเร็จ',
      text: `บันทึกจุดแนวถนน ${result.coords.length} จุด (ระยะทางตามเส้นทางประมาณ ${formatDistanceThai(
        result.distanceMeters
      )})`,
      timer: 1700,
      showConfirmButton: false
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const nowIso = new Date().toISOString();
    const cleanedRaw: LocalRoadRecord = {
      ...form,
      roadName: (form.roadName || '').trim(),
      highwayCode: (form.highwayCode || '').trim(),
      roadClass: (form.roadClass || '').trim(),
      villageName: (form.villageName || '').trim(),
      villageNo: (form.villageNo || '').trim(),
      totalLengthMeters:
        Number(form.totalLengthMeters) > 0 ? Number(form.totalLengthMeters) : surfaceSum,
      updatedAt: nowIso
    };
    const { road: cleaned } = normalizeLocalRoadToArabic(cleanedRaw);
    onSave(cleaned);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-blue-200 font-mono">
              <span>รหัสหลัก (Auto ID): {form.id}</span>
              <span>•</span>
              <span>ลำดับที่ {form.sequenceNo}</span>
            </div>
            <h3 className="text-base sm:text-lg font-bold font-heading truncate mt-0.5">
              {initialRoad
                ? isAdmin
                  ? `แก้ไขข้อมูลสายทาง: ${form.roadName || form.highwayCode || `ลำดับที่ ${form.sequenceNo}`}`
                  : `รายละเอียดสายทาง: ${form.roadName || form.highwayCode || `ลำดับที่ ${form.sequenceNo}`}`
                : 'เพิ่มสายทางถนน / ทางหลวงท้องถิ่นใหม่'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5 text-sm">
          {/* Row 1: Identity & Registry */}
          <div className="bg-slate-50/80 rounded-xl p-4 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <Route className="w-4 h-4 text-blue-600" />
                <span>1. ข้อมูลทะเบียนและสายทาง</span>
              </span>
              <span className="text-[11px] text-slate-500">
                ระบบใช้รหัส ID เป็นกุญแจหลัก จึงแก้ไขรหัสทางหลวงท้องถิ่นหรือเก็บซ้ำได้โดยไม่ทับกัน
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">ลำดับที่</label>
                <input
                  type="number"
                  min={1}
                  disabled={!isAdmin}
                  value={form.sequenceNo}
                  onChange={e =>
                    setForm(prev => (prev ? { ...prev, sequenceNo: Math.max(1, Number(e.target.value) || 1) } : prev))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold tabular-nums focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  สถานะทะเบียนทางหลวงท้องถิ่น
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => setForm(prev => (prev ? { ...prev, hasRegistry: true } : prev))}
                    className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      form.hasRegistry
                        ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    มีทะเบียนฯ
                  </button>
                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => setForm(prev => (prev ? { ...prev, hasRegistry: false } : prev))}
                    className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      !form.hasRegistry
                        ? 'bg-slate-700 text-white border-slate-700 shadow-2xs'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    ไม่มีทะเบียนฯ
                  </button>
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  เลขรหัสทางหลวงท้องถิ่น (แก้ไขได้)
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.highwayCode}
                  onChange={e => setForm(prev => (prev ? { ...prev, highwayCode: e.target.value } : prev))}
                  placeholder="เช่น อบ.ถ.187-010"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">ประเภทสายทาง</label>
                <select
                  disabled={!isAdmin}
                  value={form.roadClass}
                  onChange={e => setForm(prev => (prev ? { ...prev, roadClass: e.target.value } : prev))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                >
                  <option value="">- ไม่ระบุ -</option>
                  <option value="หลัก">สายหลัก</option>
                  <option value="รอง">สายรอง</option>
                </select>
              </div>
            </div>

            {duplicateCodeMatches.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">พบเลขรหัสทางหลวงท้องถิ่นนี้ซ้ำกับรายการอื่นในระบบ:</span>{' '}
                  {duplicateCodeMatches
                    .map(m => `ลำดับ ${m.sequenceNo} (${m.roadName || 'ไม่ระบุชื่อ'})`)
                    .join(', ')}{' '}
                  — คุณสามารถบันทึกเก็บแยกสายทางไว้ได้โดยไม่ทับกัน หรือแก้ไขรหัสให้ต่างกันได้ตามต้องการ
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อถนน / สายทาง
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.roadName}
                  onChange={e => setForm(prev => (prev ? { ...prev, roadName: e.target.value } : prev))}
                  placeholder="เช่น สายคำม่วง - คำปลิง"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">หมู่บ้าน / ชุมชนที่เกี่ยวข้อง</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.villageName || ''}
                  onChange={e => setForm(prev => (prev ? { ...prev, villageName: e.target.value } : prev))}
                  placeholder="เช่น บ้านคำม่วง"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">หมู่ที่</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.villageNo || ''}
                  onChange={e => setForm(prev => (prev ? { ...prev, villageNo: e.target.value } : prev))}
                  placeholder="เช่น 3"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>

          {/* Row 2: Dimensions & Surface Distances in METERS */}
          <div className="bg-blue-50/40 rounded-xl p-4 border border-blue-200/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200/70 pb-2">
              <span className="text-xs font-bold text-blue-950 uppercase tracking-wide">
                2. ความกว้าง และระยะทางแยกตามประเภทผิวถนน (หน่วยหลัก: เมตร)
              </span>
              <span className="text-xs font-bold text-blue-700 tabular-nums">
                รวมระยะทาง: {formatRoadMeters(form.totalLengthMeters, true)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ความกว้างเฉลี่ย (เมตร)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  disabled={!isAdmin}
                  value={form.widthMeters ?? ''}
                  onChange={e =>
                    setForm(prev =>
                      prev
                        ? { ...prev, widthMeters: e.target.value === '' ? null : Number(e.target.value) }
                        : prev
                    )
                  }
                  placeholder="เช่น 6"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs tabular-nums focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">จำนวนเลน</label>
                <input
                  type="number"
                  step="1"
                  min={0}
                  disabled={!isAdmin}
                  value={form.lanes ?? ''}
                  onChange={e =>
                    setForm(prev =>
                      prev
                        ? { ...prev, lanes: e.target.value === '' ? null : Number(e.target.value) }
                        : prev
                    )
                  }
                  placeholder="เช่น 2"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs tabular-nums focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ระยะทางรวมทั้งหมด (เมตร)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  disabled={!isAdmin}
                  value={form.totalLengthMeters}
                  onChange={e =>
                    setForm(prev =>
                      prev ? { ...prev, totalLengthMeters: Math.max(0, Number(e.target.value) || 0) } : prev
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-blue-300 bg-white text-xs font-bold text-blue-900 tabular-nums focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ROAD_SURFACE_META.map(meta => (
                <div key={meta.key}>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate" title={meta.label}>
                    {meta.label} (ม.)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    disabled={!isAdmin}
                    value={form.surfaceMeters[meta.key] || 0}
                    onChange={e => handleSurfaceChange(meta.key, e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs tabular-nums focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Row 3: Coordinates */}
          <div className="bg-emerald-50/40 rounded-xl p-4 border border-emerald-200/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/70 pb-2">
              <span className="text-xs font-bold text-emerald-950 uppercase tracking-wide flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-emerald-600" />
                <span>3. พิกัดสายทาง (จุดเริ่มต้น - จุดสิ้นสุด และแนวเส้นทาง)</span>
              </span>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPickerInitialMode('startPoint');
                      setIsPickerOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>ปักหมุด / วาดแนวถนนบนแผนที่</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleAutoSnapRoute}
                    disabled={isSnappingRoute}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-sky-50 text-sky-800 border border-sky-300 text-xs font-bold transition cursor-pointer disabled:opacity-60"
                    title="คำนวณแนวถนนโค้งตามเส้นทางจริงอัตโนมัติระหว่างจุดเริ่มต้นและจุดสิ้นสุด"
                  >
                    {isSnappingRoute ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Route className="w-3.5 h-3.5" />
                    )}
                    <span>ดึงแนวถนนอัตโนมัติ</span>
                  </button>
                </div>
              )}
            </div>

            {form.routePath && form.routePath.length >= 2 && (
              <div className="px-3.5 py-2 rounded-xl bg-sky-50 border border-sky-200 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-900">
                <div className="flex items-center gap-2">
                  <Route className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>
                    บันทึกแนวเส้นถนนแล้ว <strong>{form.routePath.length}</strong> จุด (ความยาวประมาณ{' '}
                    <strong className="tabular-nums">
                      {formatDistanceThai(calculatePolylineDistanceMeters(form.routePath))}
                    </strong>
                    )
                  </span>
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPickerInitialMode('editRoute');
                        setIsPickerOpen(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-sky-100 border border-sky-300 text-sky-800 font-semibold cursor-pointer"
                    >
                      ดึงลากแก้แนวเส้น (Hybrid)
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm(prev => (prev ? { ...prev, routePath: undefined } : prev))}
                      className="px-2 py-1 rounded-lg text-rose-700 hover:bg-rose-100 inline-flex items-center gap-1 font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>ล้างเส้น</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-white rounded-xl p-3 border border-emerald-200 space-y-2">
                <div className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-600" />
                  <span>พิกัดเริ่มต้นสายทาง</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">ละติจูดเริ่มต้น</label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={form.startLat || ''}
                      onChange={e => handleCoordInput('start', 'Lat', e.target.value)}
                      placeholder="15.xxxxxx"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">ลองจิจูดเริ่มต้น</label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={form.startLng || ''}
                      onChange={e => handleCoordInput('start', 'Lng', e.target.value)}
                      placeholder="105.xxxxxx"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs disabled:bg-slate-100"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl p-3 border border-rose-200 space-y-2">
                <div className="text-xs font-bold text-rose-800 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-600" />
                  <span>พิกัดสิ้นสุดสายทาง</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">ละติจูดสิ้นสุด</label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={form.endLat || ''}
                      onChange={e => handleCoordInput('end', 'Lat', e.target.value)}
                      placeholder="15.xxxxxx"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">ลองจิจูดสิ้นสุด</label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={form.endLng || ''}
                      onChange={e => handleCoordInput('end', 'Lng', e.target.value)}
                      placeholder="105.xxxxxx"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs disabled:bg-slate-100"
                    />
                  </div>
                </div>
              </div>
            </div>

            {(Boolean(form.startLat && form.startLng) ||
              Boolean(form.endLat && form.endLng) ||
              Boolean(form.routePath && form.routePath.length >= 2)) && (
              <div className="flex justify-end">
                {onOpenOnMap && initialRoad ? (
                  <button
                    type="button"
                    onClick={() => onOpenOnMap(form)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition cursor-pointer"
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    <span>ดูสายทางนี้บนแผนที่สายทาง (ในระบบ)</span>
                  </button>
                ) : form.startLat && form.startLng && form.endLat && form.endLng ? (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
                      `${form.startLat},${form.startLng}`
                    )}&destination=${encodeURIComponent(`${form.endLat},${form.endLng}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-900"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>เปิดดูเส้นทางใน Google Maps</span>
                  </a>
                ) : null}
              </div>
            )}
          </div>

          {/* Row 4: Facilities & Establishment */}
          <div className="bg-slate-50/80 rounded-xl p-4 border border-slate-200 space-y-3">
            <div className="text-xs font-bold text-slate-800 uppercase tracking-wide border-b border-slate-200 pb-2">
              4. องค์ประกอบสายทาง และข้อมูลการจัดตั้ง/ถ่ายโอน
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ท่อ/รางระบายน้ำ</label>
                <select
                  disabled={!isAdmin}
                  value={form.drainage || 'ไม่มี'}
                  onChange={e => setForm(prev => (prev ? { ...prev, drainage: e.target.value } : prev))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs disabled:bg-slate-100"
                >
                  <option value="ไม่มี">ไม่มี</option>
                  <option value="มี">มี</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ไฟฟ้าส่องสว่าง</label>
                <select
                  disabled={!isAdmin}
                  value={form.lighting || 'ไม่มี'}
                  onChange={e => setForm(prev => (prev ? { ...prev, lighting: e.target.value } : prev))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs disabled:bg-slate-100"
                >
                  <option value="ไม่มี">ไม่มี</option>
                  <option value="มี">มี</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ต้นไม้สองข้างทาง</label>
                <select
                  disabled={!isAdmin}
                  value={form.roadsideTrees || 'ไม่มี'}
                  onChange={e => setForm(prev => (prev ? { ...prev, roadsideTrees: e.target.value } : prev))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs disabled:bg-slate-100"
                >
                  <option value="ไม่มี">ไม่มี</option>
                  <option value="มี">มี</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ประเภทการจัดตั้ง</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.establishmentType || ''}
                  onChange={e =>
                    setForm(prev => (prev ? { ...prev, establishmentType: e.target.value } : prev))
                  }
                  placeholder="อปท. จัดตั้ง/สร้างเอง หรือ ถ่ายโอน"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs disabled:bg-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ประเภทการถ่ายโอน</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.transferType || ''}
                  onChange={e => setForm(prev => (prev ? { ...prev, transferType: e.target.value } : prev))}
                  placeholder="เช่น ถนนของ อปท."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">หน่วยงานที่ถ่ายโอน</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.transferAgency || ''}
                  onChange={e => setForm(prev => (prev ? { ...prev, transferAgency: e.target.value } : prev))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">สถานะปัจจุบัน</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.currentStatus || ''}
                  onChange={e => setForm(prev => (prev ? { ...prev, currentStatus: e.target.value } : prev))}
                  placeholder="เช่น ใช้งานได้ปกติ"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs disabled:bg-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">หมายเหตุเพิ่มเติม</label>
              <textarea
                rows={2}
                disabled={!isAdmin}
                value={form.notes || ''}
                onChange={e => setForm(prev => (prev ? { ...prev, notes: e.target.value } : prev))}
                placeholder="บันทึกข้อมูลเพิ่มเติม หรือรายละเอียดการปรับแก้รหัสสายทาง..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs disabled:bg-slate-100"
              />
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              {isAdmin ? 'ยกเลิก' : 'ปิดหน้าต่าง'}
            </button>
            {isAdmin && (
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>บันทึกข้อมูลสายทาง</span>
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Coordinate Picker Modal */}
      {isPickerOpen && (
        <Suspense fallback={null}>
          <LazyCoordinatePickerMapModal
            isOpen={isPickerOpen}
            projectTitle={form.roadName || form.highwayCode || `สายทางลำดับ ${form.sequenceNo}`}
            initialStartPoint={
              form.startLat && form.startLng
                ? { lat: form.startLat, lng: form.startLng }
                : undefined
            }
            initialEndPoint={
              form.endLat && form.endLng
                ? { lat: form.endLat, lng: form.endLng }
                : undefined
            }
            initialRoutePath={form.routePath}
            initialMode={pickerInitialMode}
            hideSignboardTool={true}
            registeredLengthMeters={
              Number(form.totalLengthMeters) > 0 ? Number(form.totalLengthMeters) : surfaceSum
            }
            onClose={() => setIsPickerOpen(false)}
            onApply={res => {
              setForm(prev =>
                prev
                  ? {
                      ...prev,
                      startLat: res.startPoint?.lat ?? prev.startLat,
                      startLng: res.startPoint?.lng ?? prev.startLng,
                      endLat: res.endPoint?.lat ?? prev.endLat,
                      endLng: res.endPoint?.lng ?? prev.endLng,
                      routePath: res.routePath
                    }
                  : prev
              );
              setIsPickerOpen(false);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
