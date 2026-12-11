import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  GitCompareArrows,
  RotateCcw,
  Route,
  Search,
  ShieldCheck,
  X
} from 'lucide-react';
import { LocalRoadRecord } from '../types/project';
import { normalizeRoadSearchText } from '../utils/localRoadCsvParser';
import {
  analyzeLocalRoadOverlaps,
  DEFAULT_PARALLEL_CLEARANCE_REASONS,
  exportRoadOverlapsToExcel,
  RoadOverlapPair
} from '../utils/roadOverlapAnalyzer';

interface RoadOverlapModalProps {
  isOpen: boolean;
  roads: LocalRoadRecord[];
  onlyRegistered?: boolean;
  isAdmin?: boolean;
  onClose: () => void;
  onCompareOnMap?: (roadAId: string, roadBId: string) => void;
  onConfirmNonOverlap?: (roadAId: string, roadBId: string, reason: string) => void;
  onRevokeClearance?: (roadAId: string, roadBId: string) => void;
}

type SensitivityOption = 30 | 50 | 100;
type StatusFilterOption = 'unresolved' | 'cleared' | 'all';

const SENSITIVITY_OPTIONS: Array<{ value: SensitivityOption; label: string; hint: string }> = [
  { value: 30, label: 'ละเอียด ≥ 30 ม.', hint: 'จับช่วงทับซ้อนตั้งแต่ 30 เมตรขึ้นไป' },
  { value: 50, label: 'มาตรฐาน ≥ 50 ม.', hint: 'แนะนำ: ตัดจุดตัดสี่แยกออกอัตโนมัติ' },
  { value: 100, label: 'ซ้อนยาว ≥ 100 ม.', hint: 'เฉพาะสายทางที่ซ้อนทับระยะยาวชัดเจน' }
];

function formatVerifiedDate(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

export const RoadOverlapModal: React.FC<RoadOverlapModalProps> = ({
  isOpen,
  roads,
  onlyRegistered = false,
  isAdmin = false,
  onClose,
  onCompareOnMap,
  onConfirmNonOverlap,
  onRevokeClearance
}) => {
  const [minOverlapMeters, setMinOverlapMeters] = useState<SensitivityOption>(50);
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>('unresolved');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [scopeOnlyRegistered, setScopeOnlyRegistered] = useState<boolean>(onlyRegistered);
  const [confirmingPairId, setConfirmingPairId] = useState<string | null>(null);
  const [confirmReason, setConfirmReason] = useState<string>(DEFAULT_PARALLEL_CLEARANCE_REASONS[0]);

  const targetRoads = useMemo(() => {
    if (scopeOnlyRegistered) {
      return roads.filter(r => r.hasRegistry);
    }
    return roads;
  }, [roads, scopeOnlyRegistered]);

  const analysis = useMemo(() => {
    if (!isOpen) {
      return {
        pairs: [] as RoadOverlapPair[],
        unresolvedPairs: [] as RoadOverlapPair[],
        clearedPairs: [] as RoadOverlapPair[],
        unresolvedCount: 0,
        clearedCount: 0,
        affectedRoadIds: new Set<string>(),
        totalAnalyzedRoads: 0
      };
    }
    return analyzeLocalRoadOverlaps(targetRoads, {
      toleranceMeters: 20,
      minOverlapMeters
    });
  }, [isOpen, targetRoads, minOverlapMeters]);

  const filteredPairs = useMemo(() => {
    const baseList =
      statusFilter === 'unresolved'
        ? analysis.unresolvedPairs
        : statusFilter === 'cleared'
        ? analysis.clearedPairs
        : analysis.pairs;

    const q = normalizeRoadSearchText(searchQuery);
    if (!q) return baseList;
    return baseList.filter(pair => {
      const hay = normalizeRoadSearchText(
        [
          pair.roadA.sequenceNo,
          pair.roadA.highwayCode,
          pair.roadA.roadName,
          pair.roadA.villageName,
          pair.roadB.sequenceNo,
          pair.roadB.highwayCode,
          pair.roadB.roadName,
          pair.roadB.villageName,
          pair.clearance?.reason
        ]
          .filter(Boolean)
          .join(' ')
      );
      return hay.includes(q);
    });
  }, [analysis, statusFilter, searchQuery]);

  if (!isOpen) return null;

  const openConfirmBox = (pairId: string) => {
    setConfirmingPairId(pairId);
    setConfirmReason(DEFAULT_PARALLEL_CLEARANCE_REASONS[0]);
  };

  const submitConfirmBox = (pair: RoadOverlapPair) => {
    if (!onConfirmNonOverlap) return;
    onConfirmNonOverlap(
      pair.roadA.id,
      pair.roadB.id,
      confirmReason.trim() || DEFAULT_PARALLEL_CLEARANCE_REASONS[0]
    );
    setConfirmingPairId(null);
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-400/30 flex items-center justify-center text-rose-300 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">
                ตรวจสอบสายทางวิ่งทับซ้อน (แยกจากจุดตัดทางแยก)
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                คัดกรองแนวเส้นที่ใกล้กันเกิน {minOverlapMeters} ม. (ระยะห่าง ≤ 20 ม.) และยืนยันกรณีถนนวิ่งเลียบเคียงกันได้
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            title="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls Bar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
            {/* Sensitivity + Scope */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-700 whitespace-nowrap">ความละเอียด:</span>
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 border border-slate-200">
                {SENSITIVITY_OPTIONS.map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setMinOverlapMeters(opt.value)}
                    title={opt.hint}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                      minOverlapMeters === opt.value
                        ? 'bg-white text-rose-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 ml-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={scopeOnlyRegistered}
                  onChange={e => setScopeOnlyRegistered(e.target.checked)}
                  className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span>ตรวจเฉพาะสายทางที่มีทะเบียน</span>
              </label>
            </div>

            {/* Search + Excel Export */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="ค้นหารหัสทางหลวง, ชื่อถนน, ลำดับ..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>

              <button
                type="button"
                disabled={filteredPairs.length === 0}
                onClick={() => exportRoadOverlapsToExcel(filteredPairs, minOverlapMeters)}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 border border-slate-300 hover:border-emerald-300 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                <span>ส่งออก Excel</span>
              </button>
            </div>
          </div>

          {/* Status Tabs + Summary */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pt-1">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 border border-slate-200 self-start">
              <button
                type="button"
                onClick={() => setStatusFilter('unresolved')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  statusFilter === 'unresolved'
                    ? 'bg-white text-rose-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                รอตรวจสอบ ({analysis.unresolvedCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('cleared')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  statusFilter === 'cleared'
                    ? 'bg-white text-emerald-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ยืนยันไม่ทับซ้อนแล้ว ({analysis.clearedCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  statusFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ทั้งหมด ({analysis.pairs.length})
              </button>
            </div>

            <div className="text-xs text-slate-600 tabular-nums">
              วิเคราะห์ <strong className="text-slate-900">{analysis.totalAnalyzedRoads}</strong> สายที่มีพิกัด
              {' · '}รอตรวจสอบ <strong className={analysis.unresolvedCount > 0 ? 'text-rose-700' : 'text-emerald-700'}>{analysis.unresolvedCount}</strong> คู่
              {' · '}ยืนยันไม่ทับซ้อนแล้ว <strong className="text-emerald-700">{analysis.clearedCount}</strong> คู่
            </div>
          </div>
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50/40">
          {filteredPairs.length === 0 ? (
            <div className="py-14 text-center space-y-3 bg-white rounded-2xl border border-slate-200">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-800">
                  {statusFilter === 'unresolved' && analysis.clearedCount > 0
                    ? 'ตรวจสอบสายทางทับซ้อนในกลุ่มนี้ครบทุกคู่แล้ว'
                    : statusFilter === 'cleared'
                    ? 'ยังไม่มีรายการที่ยืนยันว่าไม่ทับซ้อนจริง'
                    : analysis.pairs.length === 0
                    ? `ไม่พบสายทางที่วิ่งทับซ้อนกันตั้งแต่ ${minOverlapMeters} เมตรขึ้นไป`
                    : 'ไม่พบคู่สายทางตามคำค้นหา'}
                </h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {statusFilter === 'unresolved' && analysis.clearedCount > 0
                    ? `มี ${analysis.clearedCount} คู่ที่ยืนยันแล้วว่าวิ่งเลียบเคียงกัน สามารถกดแท็บ "ยืนยันไม่ทับซ้อนแล้ว" เพื่อดูหรือแก้ไขย้อนหลังได้`
                    : statusFilter === 'cleared'
                    ? 'หากตรวจสอบแล้วพบว่าสายทางคู่ใดเพียงวิ่งเลียบเคียงกัน สามารถกดปุ่ม "ยืนยันว่าไม่ทับซ้อนจริง" เพื่อจัดเก็บประวัติไว้ได้ที่นี่'
                    : analysis.pairs.length === 0
                    ? 'สายทางทั้งหมดในขอบเขตที่เลือกไม่ได้วิ่งซ้อนทับตามแนวเดียวกัน (จุดตัดทางแยกสั้นๆ ถูกคัดกรองออกแล้ว)'
                    : 'ลองล้างคำค้นหาหรือปรับความละเอียดเป็น ≥ 30 ม. เพื่อตรวจดูรายการเพิ่มเติม'}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPairs.map((pair, idx) => {
                const isConfirming = confirmingPairId === pair.id;
                return (
                  <div
                    key={pair.id}
                    className={`bg-white rounded-2xl border transition p-4 shadow-2xs space-y-3 ${
                      pair.isCleared
                        ? 'border-emerald-200 bg-emerald-50/15'
                        : 'border-slate-200 hover:border-rose-300'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      {/* Left: Pair Comparison */}
                      <div className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* Road A */}
                        <div className="rounded-xl bg-indigo-50/50 border border-indigo-200/80 p-3 space-y-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-indigo-800">สายทาง A</span>
                            <span
                              className={`text-[11px] font-semibold ${
                                pair.hasSavedRouteA ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {pair.hasSavedRouteA ? 'มีแนวถนนจริง' : 'เส้นตรงเริ่ม-สิ้นสุด'}
                            </span>
                          </div>
                          <div className="text-xs font-mono font-bold text-slate-700 tabular-nums truncate">
                            #{pair.roadA.sequenceNo} · {pair.roadA.highwayCode || 'ไม่มีรหัสทางหลวง'}
                          </div>
                          <div className="text-sm font-bold text-slate-900 leading-snug break-words">
                            {pair.roadA.roadName || 'ไม่ระบุชื่อถนน'}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {pair.roadA.villageName ? `${pair.roadA.villageName} · ` : ''}
                            ยาวบนแผนที่ {pair.lengthMetersA.toLocaleString('th-TH')} ม. · ใกล้กัน{' '}
                            <strong className={pair.isCleared ? 'text-emerald-700' : 'text-rose-700'}>
                              {pair.overlapPercentA}%
                            </strong>
                          </div>
                        </div>

                        {/* Road B */}
                        <div className="rounded-xl bg-orange-50/50 border border-orange-200/80 p-3 space-y-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-orange-800">สายทาง B</span>
                            <span
                              className={`text-[11px] font-semibold ${
                                pair.hasSavedRouteB ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {pair.hasSavedRouteB ? 'มีแนวถนนจริง' : 'เส้นตรงเริ่ม-สิ้นสุด'}
                            </span>
                          </div>
                          <div className="text-xs font-mono font-bold text-slate-700 tabular-nums truncate">
                            #{pair.roadB.sequenceNo} · {pair.roadB.highwayCode || 'ไม่มีรหัสทางหลวง'}
                          </div>
                          <div className="text-sm font-bold text-slate-900 leading-snug break-words">
                            {pair.roadB.roadName || 'ไม่ระบุชื่อถนน'}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {pair.roadB.villageName ? `${pair.roadB.villageName} · ` : ''}
                            ยาวบนแผนที่ {pair.lengthMetersB.toLocaleString('th-TH')} ม. · ใกล้กัน{' '}
                            <strong className={pair.isCleared ? 'text-emerald-700' : 'text-rose-700'}>
                              {pair.overlapPercentB}%
                            </strong>
                          </div>
                        </div>
                      </div>

                      {/* Right: Overlap Metric + Actions */}
                      <div className="flex flex-col items-start lg:items-end justify-between gap-2 shrink-0 lg:w-56 lg:border-l lg:border-slate-200 lg:pl-4">
                        <div className="lg:text-right space-y-0.5">
                          <div className="text-[11px] font-semibold text-slate-500 tabular-nums">
                            คู่ที่ {idx + 1} · ระยะใกล้/ทับซ้อน
                          </div>
                          <div
                            className={`text-lg font-bold tabular-nums inline-flex items-center gap-1 ${
                              pair.isCleared ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            <Route className="w-4 h-4 shrink-0" />
                            <span>~{pair.overlapMeters.toLocaleString('th-TH')} ม.</span>
                          </div>
                          <div className="text-[11px] font-medium text-slate-600">
                            {pair.isCleared
                              ? 'ยืนยันแล้ว (ไม่ทับซ้อนจริง)'
                              : pair.identicalEndpoints
                              ? 'พิกัดเริ่มต้น-สิ้นสุดตรงกันเกือบทั้งหมด'
                              : 'วิ่งทับซ้อน/เลียบเคียงตามแนวเดียวกัน'}
                          </div>
                        </div>

                        <div className="flex flex-wrap lg:flex-col items-stretch gap-1.5 w-full">
                          {onCompareOnMap && (
                            <button
                              type="button"
                              onClick={() => onCompareOnMap(pair.roadA.id, pair.roadB.id)}
                              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <GitCompareArrows className="w-3.5 h-3.5" />
                              <span>เทียบ 2 เส้นบนแผนที่</span>
                            </button>
                          )}

                          {isAdmin && !pair.isCleared && onConfirmNonOverlap && (
                            <button
                              type="button"
                              onClick={() =>
                                isConfirming ? setConfirmingPairId(null) : openConfirmBox(pair.id)
                              }
                              className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>ยืนยันว่าไม่ทับซ้อนจริง</span>
                            </button>
                          )}

                          {isAdmin && pair.isCleared && onRevokeClearance && (
                            <button
                              type="button"
                              onClick={() => onRevokeClearance(pair.roadA.id, pair.roadB.id)}
                              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>ยกเลิกการยืนยัน</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Confirmed Status Metadata Line */}
                    {pair.isCleared && pair.clearance && (
                      <div className="pt-2.5 border-t border-emerald-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>ยืนยันแล้ว: {pair.clearance.reason}</span>
                        </div>
                        <div className="text-[11px] text-emerald-700 tabular-nums">
                          {pair.clearance.verifiedBy || 'ผู้ดูแลระบบ'}
                          {pair.clearance.verifiedAt
                            ? ` · ${formatVerifiedDate(pair.clearance.verifiedAt)}`
                            : ''}
                        </div>
                      </div>
                    )}

                    {/* Inline Verification Form */}
                    {isConfirming && (
                      <div className="pt-3 border-t border-slate-200 space-y-2.5">
                        <div className="text-xs font-bold text-slate-800">
                          ระบุเหตุผลการตรวจสอบ (กรณีถนนแค่เลียบเคียงกัน ไม่ใช่การทับซ้อนจริง):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {DEFAULT_PARALLEL_CLEARANCE_REASONS.map(preset => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setConfirmReason(preset)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer text-left ${
                                confirmReason === preset
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <input
                            type="text"
                            value={confirmReason}
                            onChange={e => setConfirmReason(e.target.value)}
                            placeholder="ระบุหมายเหตุเพิ่มเติม (เช่น ถนนคนละฝั่งคลองช่วง กม.0+200)..."
                            className="flex-1 px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                          />
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setConfirmingPairId(null)}
                              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                            >
                              ยกเลิก
                            </button>
                            <button
                              type="button"
                              onClick={() => submitConfirmBox(pair)}
                              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>บันทึกการยืนยัน</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
