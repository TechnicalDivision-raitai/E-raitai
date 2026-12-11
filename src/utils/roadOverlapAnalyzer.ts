import * as XLSX from 'xlsx';
import { LocalRoadRecord, RoadOverlapClearance } from '../types/project';
import { calculatePolylineDistanceMeters, getLocalRoadRouteCoords } from './mapGeometry';

export interface RoadOverlapPair {
  id: string;
  roadA: LocalRoadRecord;
  roadB: LocalRoadRecord;
  lengthMetersA: number;
  lengthMetersB: number;
  hasSavedRouteA: boolean;
  hasSavedRouteB: boolean;
  overlapMeters: number;
  overlapPercentA: number;
  overlapPercentB: number;
  sharedSegments: [number, number][][];
  centerPoint: [number, number];
  identicalEndpoints: boolean;
  isCleared: boolean;
  clearance: RoadOverlapClearance | null;
}

export interface RoadOverlapAnalysisResult {
  pairs: RoadOverlapPair[];
  unresolvedPairs: RoadOverlapPair[];
  clearedPairs: RoadOverlapPair[];
  unresolvedCount: number;
  clearedCount: number;
  affectedRoadIds: Set<string>;
  totalAnalyzedRoads: number;
}

export const DEFAULT_PARALLEL_CLEARANCE_REASONS = [
  'ถนนวิ่งเลียบเคียงกันในช่วงระยะหนึ่ง (เช่น ถนนคู่ขนาน / คนละฝั่งคลอง) ไม่ใช่การทับซ้อนจริง',
  'จุดเชื่อมทางแยกหรือทางร่วมระยะสั้น ไม่ใช่สายทางเดียวกัน',
  'ตรวจสอบหน้างาน/พิกัดแล้ว เป็นคนละสายทางชัดเจน'
] as const;

export function findPairOverlapClearance(
  roadA: LocalRoadRecord,
  roadB: LocalRoadRecord
): RoadOverlapClearance | null {
  const fromA = roadA.clearedOverlaps?.find(c => c.otherRoadId === roadB.id);
  if (fromA) return fromA;
  const fromB = roadB.clearedOverlaps?.find(c => c.otherRoadId === roadA.id);
  return fromB || null;
}

export function buildUpdatedRoadsForClearance(
  roads: LocalRoadRecord[],
  roadAId: string,
  roadBId: string,
  reason: string,
  verifiedBy?: string
): LocalRoadRecord[] {
  const nowIso = new Date().toISOString();
  const cleanReason =
    reason.trim() || DEFAULT_PARALLEL_CLEARANCE_REASONS[0];
  const updated: LocalRoadRecord[] = [];

  const roadA = roads.find(r => r.id === roadAId);
  const roadB = roads.find(r => r.id === roadBId);

  if (roadA) {
    const others = (roadA.clearedOverlaps || []).filter(c => c.otherRoadId !== roadBId);
    updated.push({
      ...roadA,
      clearedOverlaps: [
        ...others,
        {
          otherRoadId: roadBId,
          reason: cleanReason,
          verifiedBy,
          verifiedAt: nowIso
        }
      ],
      updatedAt: nowIso
    });
  }

  if (roadB) {
    const others = (roadB.clearedOverlaps || []).filter(c => c.otherRoadId !== roadAId);
    updated.push({
      ...roadB,
      clearedOverlaps: [
        ...others,
        {
          otherRoadId: roadAId,
          reason: cleanReason,
          verifiedBy,
          verifiedAt: nowIso
        }
      ],
      updatedAt: nowIso
    });
  }

  return updated;
}

export function buildUpdatedRoadsForRevokeClearance(
  roads: LocalRoadRecord[],
  roadAId: string,
  roadBId: string
): LocalRoadRecord[] {
  const nowIso = new Date().toISOString();
  const updated: LocalRoadRecord[] = [];

  const roadA = roads.find(r => r.id === roadAId);
  const roadB = roads.find(r => r.id === roadBId);

  if (roadA && roadA.clearedOverlaps?.some(c => c.otherRoadId === roadBId)) {
    const nextList = roadA.clearedOverlaps.filter(c => c.otherRoadId !== roadBId);
    updated.push({
      ...roadA,
      clearedOverlaps: nextList.length > 0 ? nextList : undefined,
      updatedAt: nowIso
    });
  }

  if (roadB && roadB.clearedOverlaps?.some(c => c.otherRoadId === roadAId)) {
    const nextList = roadB.clearedOverlaps.filter(c => c.otherRoadId !== roadAId);
    updated.push({
      ...roadB,
      clearedOverlaps: nextList.length > 0 ? nextList : undefined,
      updatedAt: nowIso
    });
  }

  return updated;
}

const REF_LAT_RAD = (15.2448 * Math.PI) / 180;
const METERS_PER_DEG_LAT = 111320;
const METERS_PER_DEG_LNG = 111320 * Math.cos(REF_LAT_RAD);

interface LocalPt {
  x: number;
  y: number;
  lat: number;
  lng: number;
}

interface PreparedRoadGeometry {
  road: LocalRoadRecord;
  coords: [number, number][];
  hasSavedRoute: boolean;
  lengthMeters: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  segments: Array<{ ax: number; ay: number; bx: number; by: number }>;
  samples: LocalPt[];
}

function toLocalPt(lat: number, lng: number): LocalPt {
  return {
    x: lng * METERS_PER_DEG_LNG,
    y: lat * METERS_PER_DEG_LAT,
    lat,
    lng
  };
}

function pointToSegmentDistMeters(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function minDistanceToSegments(
  pt: LocalPt,
  segments: Array<{ ax: number; ay: number; bx: number; by: number }>
): number {
  let min = Infinity;
  for (let i = 0; i < segments.length; i += 1) {
    const s = segments[i];
    const d = pointToSegmentDistMeters(pt.x, pt.y, s.ax, s.ay, s.bx, s.by);
    if (d < min) min = d;
  }
  return min;
}

function resamplePolyline(coords: [number, number][], stepMeters: number = 15): LocalPt[] {
  if (coords.length === 0) return [];
  const pts: LocalPt[] = [];
  for (let i = 0; i < coords.length - 1; i += 1) {
    const a = toLocalPt(coords[i][0], coords[i][1]);
    const b = toLocalPt(coords[i + 1][0], coords[i + 1][1]);
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.min(200, Math.ceil(segLen / stepMeters)));
    for (let s = 0; s < steps; s += 1) {
      const ratio = s / steps;
      const lat = a.lat + (b.lat - a.lat) * ratio;
      const lng = a.lng + (b.lng - a.lng) * ratio;
      pts.push(toLocalPt(lat, lng));
    }
  }
  const last = coords[coords.length - 1];
  pts.push(toLocalPt(last[0], last[1]));
  return pts;
}

function extractOverlapRuns(
  samplesA: LocalPt[],
  segmentsB: Array<{ ax: number; ay: number; bx: number; by: number }>,
  toleranceMeters: number,
  minRunMeters: number
): { runs: [number, number][][]; totalMeters: number } {
  const runs: [number, number][][] = [];
  let current: LocalPt[] = [];

  const flushCurrent = () => {
    if (current.length >= 2) {
      let runMeters = 0;
      for (let i = 1; i < current.length; i += 1) {
        runMeters += Math.hypot(current[i].x - current[i - 1].x, current[i].y - current[i - 1].y);
      }
      if (runMeters >= minRunMeters) {
        runs.push(current.map(p => [p.lat, p.lng]));
      }
    }
    current = [];
  };

  for (let i = 0; i < samplesA.length; i += 1) {
    const pt = samplesA[i];
    if (minDistanceToSegments(pt, segmentsB) <= toleranceMeters) {
      current.push(pt);
    } else {
      flushCurrent();
    }
  }
  flushCurrent();

  const totalMeters = runs.reduce(
    (sum, run) => sum + calculatePolylineDistanceMeters(run),
    0
  );
  return { runs, totalMeters };
}

function prepareRoad(road: LocalRoadRecord): PreparedRoadGeometry | null {
  const coords = getLocalRoadRouteCoords(road);
  if (coords.length < 2) return null;
  const lengthMeters = calculatePolylineDistanceMeters(coords);
  if (lengthMeters <= 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const localVertices = coords.map(([lat, lng]) => {
    const p = toLocalPt(lat, lng);
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    return p;
  });

  const segments: Array<{ ax: number; ay: number; bx: number; by: number }> = [];
  for (let i = 1; i < localVertices.length; i += 1) {
    segments.push({
      ax: localVertices[i - 1].x,
      ay: localVertices[i - 1].y,
      bx: localVertices[i].x,
      by: localVertices[i].y
    });
  }

  return {
    road,
    coords,
    hasSavedRoute: Boolean(road.routePath && road.routePath.length >= 2),
    lengthMeters,
    minX,
    minY,
    maxX,
    maxY,
    segments,
    samples: resamplePolyline(coords, 15)
  };
}

/**
 * Analyzes local road polylines to detect corridors running along the same road
 * while filtering out short road crossings / intersections.
 */
export function analyzeLocalRoadOverlaps(
  roads: LocalRoadRecord[],
  options?: {
    toleranceMeters?: number;
    minOverlapMeters?: number;
  }
): RoadOverlapAnalysisResult {
  const toleranceMeters = options?.toleranceMeters ?? 20;
  const minOverlapMeters = options?.minOverlapMeters ?? 50;

  const prepared = roads
    .map(prepareRoad)
    .filter((item): item is PreparedRoadGeometry => Boolean(item));

  const pairs: RoadOverlapPair[] = [];
  const affectedRoadIds = new Set<string>();

  for (let i = 0; i < prepared.length; i += 1) {
    const a = prepared[i];
    for (let j = i + 1; j < prepared.length; j += 1) {
      const b = prepared[j];

      // Fast AABB rejection
      if (
        a.maxX + toleranceMeters < b.minX ||
        b.maxX + toleranceMeters < a.minX ||
        a.maxY + toleranceMeters < b.minY ||
        b.maxY + toleranceMeters < a.minY
      ) {
        continue;
      }

      const resAB = extractOverlapRuns(a.samples, b.segments, toleranceMeters, minOverlapMeters);
      const resBA = extractOverlapRuns(b.samples, a.segments, toleranceMeters, minOverlapMeters);

      if (resAB.runs.length === 0 && resBA.runs.length === 0) continue;

      const chosen = resAB.totalMeters >= resBA.totalMeters ? resAB : resBA;
      const overlapMeters = Math.round(
        Math.min(Math.min(a.lengthMeters, b.lengthMeters), chosen.totalMeters)
      );
      if (overlapMeters < minOverlapMeters) continue;

      const firstRun = chosen.runs[0];
      const midPoint = firstRun[Math.floor(firstRun.length / 2)];

      // Check whether start/end endpoints roughly match (forward or reversed)
      const aStart = toLocalPt(a.coords[0][0], a.coords[0][1]);
      const aEnd = toLocalPt(a.coords[a.coords.length - 1][0], a.coords[a.coords.length - 1][1]);
      const bStart = toLocalPt(b.coords[0][0], b.coords[0][1]);
      const bEnd = toLocalPt(b.coords[b.coords.length - 1][0], b.coords[b.coords.length - 1][1]);

      const sameDir =
        Math.hypot(aStart.x - bStart.x, aStart.y - bStart.y) <= 35 &&
        Math.hypot(aEnd.x - bEnd.x, aEnd.y - bEnd.y) <= 35;
      const revDir =
        Math.hypot(aStart.x - bEnd.x, aStart.y - bEnd.y) <= 35 &&
        Math.hypot(aEnd.x - bStart.x, aEnd.y - bStart.y) <= 35;

      const overlapPercentA = Math.min(100, Math.round((overlapMeters / a.lengthMeters) * 100));
      const overlapPercentB = Math.min(100, Math.round((overlapMeters / b.lengthMeters) * 100));
      const clearance = findPairOverlapClearance(a.road, b.road);
      const isCleared = Boolean(clearance);

      pairs.push({
        id: `${a.road.id}__${b.road.id}`,
        roadA: a.road,
        roadB: b.road,
        lengthMetersA: Math.round(a.lengthMeters),
        lengthMetersB: Math.round(b.lengthMeters),
        hasSavedRouteA: a.hasSavedRoute,
        hasSavedRouteB: b.hasSavedRoute,
        overlapMeters,
        overlapPercentA,
        overlapPercentB,
        sharedSegments: chosen.runs,
        centerPoint: midPoint,
        identicalEndpoints: sameDir || revDir,
        isCleared,
        clearance
      });

      if (!isCleared) {
        affectedRoadIds.add(a.road.id);
        affectedRoadIds.add(b.road.id);
      }
    }
  }

  pairs.sort((x, y) => {
    if (x.isCleared !== y.isCleared) return x.isCleared ? 1 : -1;
    return y.overlapMeters - x.overlapMeters;
  });

  const unresolvedPairs = pairs.filter(p => !p.isCleared);
  const clearedPairs = pairs.filter(p => p.isCleared);

  return {
    pairs,
    unresolvedPairs,
    clearedPairs,
    unresolvedCount: unresolvedPairs.length,
    clearedCount: clearedPairs.length,
    affectedRoadIds,
    totalAnalyzedRoads: prepared.length
  };
}

export function exportRoadOverlapsToExcel(
  pairs: RoadOverlapPair[],
  minOverlapMeters: number
): void {
  const rows = pairs.map((p, idx) => ({
    'คู่ที่': idx + 1,
    'สถานะการตรวจสอบ': p.isCleared
      ? 'ยืนยันแล้ว (ไม่ทับซ้อนจริง)'
      : 'รอตรวจสอบ',
    'เหตุผลการยืนยัน': p.clearance?.reason || '-',
    'ผู้ยืนยัน': p.clearance?.verifiedBy || '-',
    'ลำดับ A': p.roadA.sequenceNo,
    'รหัสทางหลวง A': p.roadA.highwayCode || '-',
    'ชื่อถนน A': p.roadA.roadName || '-',
    'ประเภทเส้นทาง A': p.hasSavedRouteA ? 'มีแนวเส้นทางตามถนน' : 'เส้นตรงเริ่ม-สิ้นสุด',
    'ความยาวแผนที่ A (ม.)': p.lengthMetersA,
    'ลำดับ B': p.roadB.sequenceNo,
    'รหัสทางหลวง B': p.roadB.highwayCode || '-',
    'ชื่อถนน B': p.roadB.roadName || '-',
    'ประเภทเส้นทาง B': p.hasSavedRouteB ? 'มีแนวเส้นทางตามถนน' : 'เส้นตรงเริ่ม-สิ้นสุด',
    'ความยาวแผนที่ B (ม.)': p.lengthMetersB,
    'ระยะทับซ้อนโดยประมาณ (ม.)': p.overlapMeters,
    '% ทับซ้อนของสาย A': `${p.overlapPercentA}%`,
    '% ทับซ้อนของสาย B': `${p.overlapPercentB}%`,
    'ลักษณะการซ้อนทับ': p.identicalEndpoints
      ? 'พิกัดเริ่มต้น-สิ้นสุดตรงกันเกือบทั้งหมด'
      : 'วิ่งทับซ้อน/เลียบเคียงตามแนวถนนเดียวกัน',
    'พิกัดกึ่งกลางจุดทับซ้อน': `${p.centerPoint[0].toFixed(6)}, ${p.centerPoint[1].toFixed(6)}`
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'รายการสายทางทับซ้อน');
  XLSX.writeFile(wb, `ตรวจสอบสายทางทับซ้อน_${minOverlapMeters}ม_อบต.ไร่ใต้.xlsx`);
}
