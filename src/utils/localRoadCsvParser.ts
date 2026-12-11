import * as XLSX from 'xlsx';
import { LocalRoadRecord, LocalRoadSurfaceMeters } from '../types/project';

const THAI_DIGITS = ['๐', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙'];

export function toArabicDigits(value?: string | null): string {
  if (!value) return '';
  let out = String(value);
  THAI_DIGITS.forEach((td, idx) => {
    out = out.split(td).join(String(idx));
  });
  return out;
}

export function normalizeRoadSearchText(value?: string | null): string {
  return toArabicDigits(value).replace(/\s+/g, ' ').trim().toLowerCase();
}

export function createEmptySurfaceMeters(): LocalRoadSurfaceMeters {
  return {
    concrete: 0,
    reinforcedConcrete: 0,
    asphalt: 0,
    paraAsphalt: 0,
    crushedRock: 0,
    gravel: 0,
    other: 0
  };
}

export function sumSurfaceMeters(s: LocalRoadSurfaceMeters): number {
  const sum =
    (Number(s.concrete) || 0) +
    (Number(s.reinforcedConcrete) || 0) +
    (Number(s.asphalt) || 0) +
    (Number(s.paraAsphalt) || 0) +
    (Number(s.crushedRock) || 0) +
    (Number(s.gravel) || 0) +
    (Number(s.other) || 0);
  return Math.round(sum * 100) / 100;
}

/**
 * INF001 CSV mixes kilometers (< 20, e.g. 0.06, 0.94, 10.68) and meters (>= 20, e.g. 50, 75, 1380, 4280)
 * inside columns labeled "(กม.)". Converting values < 20 by * 1000 yields exact meters for every row.
 */
export function inf001ValueToMeters(rawValue: number | null | undefined): number {
  if (rawValue === null || rawValue === undefined || !Number.isFinite(rawValue) || rawValue <= 0) {
    return 0;
  }
  return rawValue >= 20 ? Math.round(rawValue * 100) / 100 : Math.round(rawValue * 1000);
}

export function formatRoadMeters(meters?: number | null, includeKmHint = false): string {
  const m = Number(meters) || 0;
  if (m <= 0) return '0 ม.';
  const mStr = m.toLocaleString('th-TH', { maximumFractionDigits: 2 });
  if (includeKmHint && m >= 1000) {
    const kmStr = (m / 1000).toLocaleString('th-TH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 3
    });
    return `${mStr} ม. (${kmStr} กม.)`;
  }
  return `${mStr} ม.`;
}

export const ROAD_SURFACE_META: {
  key: keyof LocalRoadSurfaceMeters;
  label: string;
  shortLabel: string;
  badgeClass: string;
}[] = [
  { key: 'reinforcedConcrete', label: 'คอนกรีตเสริมเหล็ก (คสล.)', shortLabel: 'คสล.', badgeClass: 'bg-sky-50 text-sky-800 border-sky-200' },
  { key: 'concrete', label: 'คอนกรีต', shortLabel: 'คอนกรีต', badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  { key: 'asphalt', label: 'ลาดยาง', shortLabel: 'ลาดยาง', badgeClass: 'bg-slate-100 text-slate-800 border-slate-300' },
  { key: 'paraAsphalt', label: 'ลาดยางพารา', shortLabel: 'ลาดยางพารา', badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  { key: 'crushedRock', label: 'หินคลุก', shortLabel: 'หินคลุก', badgeClass: 'bg-stone-100 text-stone-800 border-stone-300' },
  { key: 'gravel', label: 'ลูกรัง', shortLabel: 'ลูกรัง', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  { key: 'other', label: 'ประเภทอื่นๆ', shortLabel: 'อื่นๆ', badgeClass: 'bg-purple-50 text-purple-800 border-purple-200' }
];

export function getRoadSurfaceTags(road: LocalRoadRecord): {
  key: keyof LocalRoadSurfaceMeters;
  label: string;
  shortLabel: string;
  meters: number;
  badgeClass: string;
}[] {
  const s = road.surfaceMeters || createEmptySurfaceMeters();
  return ROAD_SURFACE_META.filter(meta => (Number(s[meta.key]) || 0) > 0).map(meta => ({
    ...meta,
    meters: Number(s[meta.key]) || 0
  }));
}

export function hasRoadCoordinates(road: LocalRoadRecord): boolean {
  const sLat = parseFloat(String(road.startLat || '').trim());
  const sLng = parseFloat(String(road.startLng || '').trim());
  const eLat = parseFloat(String(road.endLat || '').trim());
  const eLng = parseFloat(String(road.endLng || '').trim());
  const hasStart = Number.isFinite(sLat) && Number.isFinite(sLng);
  const hasEnd = Number.isFinite(eLat) && Number.isFinite(eLng);
  return hasStart || hasEnd;
}

export function isRegisteredLocalRoadWithCode(road: LocalRoadRecord): boolean {
  return Boolean(road.hasRegistry && String(road.highwayCode || '').trim() !== '');
}

export function filterRegisteredLocalRoads(roads: LocalRoadRecord[]): {
  kept: LocalRoadRecord[];
  removedCount: number;
} {
  const keptRaw = roads.filter(isRegisteredLocalRoadWithCode);
  const keptIds = new Set(keptRaw.map(r => r.id));
  const kept = keptRaw.map(r => {
    if (!r.clearedOverlaps || r.clearedOverlaps.length === 0) return r;
    const filteredClearances = r.clearedOverlaps.filter(c => keptIds.has(c.otherRoadId));
    if (filteredClearances.length === r.clearedOverlaps.length) return r;
    return {
      ...r,
      clearedOverlaps: filteredClearances
    };
  });
  return {
    kept,
    removedCount: roads.length - kept.length
  };
}

export function compareRoadsByHighwayCode(a: LocalRoadRecord, b: LocalRoadRecord): number {
  const codeA = toArabicDigits(a.highwayCode || '').replace(/\s+/g, ' ').trim();
  const codeB = toArabicDigits(b.highwayCode || '').replace(/\s+/g, ' ').trim();
  if (codeA && !codeB) return -1;
  if (!codeA && codeB) return 1;
  if (codeA !== codeB) {
    const cmp = codeA.localeCompare(codeB, 'th', { numeric: true });
    if (cmp !== 0) return cmp;
  }
  const nameA = normalizeRoadSearchText(a.roadName);
  const nameB = normalizeRoadSearchText(b.roadName);
  if (nameA !== nameB) {
    const nameCmp = nameA.localeCompare(nameB, 'th', { numeric: true });
    if (nameCmp !== 0) return nameCmp;
  }
  const seqDiff = (a.sequenceNo || 0) - (b.sequenceNo || 0);
  if (seqDiff !== 0) return seqDiff;
  return (a.id || '').localeCompare(b.id || '');
}

export function resequenceLocalRoadsByHighwayCode(roads: LocalRoadRecord[]): {
  resequenced: LocalRoadRecord[];
  changed: boolean;
} {
  const sorted = [...roads].sort(compareRoadsByHighwayCode);
  const oldIdToNewId = new Map<string, string>();
  const padWidth = Math.max(3, String(sorted.length).length);

  sorted.forEach((road, idx) => {
    const newId = `road-${String(idx + 1).padStart(padWidth, '0')}`;
    oldIdToNewId.set(road.id, newId);
  });

  let changed = false;
  const resequenced = sorted.map((road, idx) => {
    const newSeq = idx + 1;
    const newId = `road-${String(newSeq).padStart(padWidth, '0')}`;
    const orig = roads[idx];
    if (!orig || orig.id !== newId || orig.sequenceNo !== newSeq || road.id !== newId || road.sequenceNo !== newSeq) {
      changed = true;
    }
    const remappedClearances = road.clearedOverlaps?.map(c => {
      const mappedOther = oldIdToNewId.get(c.otherRoadId) || c.otherRoadId;
      if (mappedOther !== c.otherRoadId) changed = true;
      return { ...c, otherRoadId: mappedOther };
    });
    return {
      ...road,
      id: newId,
      sequenceNo: newSeq,
      ...(remappedClearances ? { clearedOverlaps: remappedClearances } : {})
    };
  });

  return { resequenced, changed };
}

export function normalizeLocalRoadToArabic(road: LocalRoadRecord): {
  road: LocalRoadRecord;
  changed: boolean;
} {
  let changed = false;
  const convertStr = (val?: string) => {
    if (typeof val !== 'string') return val;
    const next = toArabicDigits(val);
    if (next !== val) changed = true;
    return next;
  };

  const nextRoad: LocalRoadRecord = {
    ...road,
    province: convertStr(road.province) || '',
    district: convertStr(road.district) || '',
    localOrg: convertStr(road.localOrg) || '',
    roadName: convertStr(road.roadName) || '',
    highwayCode: convertStr(road.highwayCode) || '',
    roadClass: convertStr(road.roadClass) || '',
    villageType: convertStr(road.villageType),
    villageName: convertStr(road.villageName),
    villageNo: convertStr(road.villageNo),
    lightPoles: convertStr(road.lightPoles),
    lightBulbs: convertStr(road.lightBulbs),
    establishmentType: convertStr(road.establishmentType),
    transferType: convertStr(road.transferType),
    transferOther: convertStr(road.transferOther),
    transferYear: convertStr(road.transferYear),
    transferAgency: convertStr(road.transferAgency),
    transferDocument: convertStr(road.transferDocument),
    currentStatus: convertStr(road.currentStatus),
    startLat: convertStr(road.startLat),
    startLng: convertStr(road.startLng),
    endLat: convertStr(road.endLat),
    endLng: convertStr(road.endLng),
    notes: convertStr(road.notes),
    clearedOverlaps: road.clearedOverlaps?.map(c => ({
      ...c,
      reason: convertStr(c.reason) || '',
      verifiedBy: convertStr(c.verifiedBy)
    }))
  };

  return { road: changed ? nextRoad : road, changed };
}

export function normalizeLocalRoadsToArabic(roads: LocalRoadRecord[]): {
  normalized: LocalRoadRecord[];
  changed: boolean;
} {
  let changed = false;
  const normalized = roads.map(r => {
    const res = normalizeLocalRoadToArabic(r);
    if (res.changed) changed = true;
    return res.road;
  });
  return { normalized, changed };
}

function cleanCell(raw: unknown): string {
  const s = toArabicDigits(String(raw ?? '')).replace(/\r?\n/g, ' ').trim();
  return s === '-' ? '' : s;
}

function parseCellNumber(raw: unknown): number | null {
  const s = toArabicDigits(String(raw ?? '')).replace(/,/g, '').trim();
  if (!s || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseCsvRows(text: string): string[][] {
  const lines = text.split(/\r?\n/);
  return lines.map(line => {
    const row: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        row.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    row.push(current);
    return row;
  });
}

/**
 * Decode CSV ArrayBuffer supporting both UTF-8 and Windows-874 (TIS-620 Thai export from DLA INF001)
 */
export function decodeThaiCsvBuffer(buffer: ArrayBuffer): string {
  const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  if (!utf8Text.includes('\uFFFD')) {
    return utf8Text.replace(/^\uFEFF/, '');
  }
  try {
    return new TextDecoder('windows-874').decode(buffer);
  } catch {
    return utf8Text;
  }
}

export function parseInf001RowsToLocalRoads(
  rawRows: unknown[][],
  existingRoads: LocalRoadRecord[] = []
): LocalRoadRecord[] {
  const nowIso = new Date().toISOString();
  const dataRows = rawRows.filter(row => {
    const seqRaw = String(row[0] ?? '').trim();
    return /^\d+$/.test(seqRaw);
  });

  const existingBySeq = new Map<number, LocalRoadRecord>();
  existingRoads.forEach(r => {
    if (r.sequenceNo > 0) existingBySeq.set(r.sequenceNo, r);
  });

  return dataRows.map((row, idx) => {
    const sequenceNo = parseInt(String(row[0]).trim(), 10) || idx + 1;
    const existing = existingBySeq.get(sequenceNo);
    const id = existing?.id || `road-${String(sequenceNo).padStart(3, '0')}`;

    const surfaceKeys: (keyof LocalRoadSurfaceMeters)[] = [
      'concrete',
      'reinforcedConcrete',
      'asphalt',
      'paraAsphalt',
      'crushedRock',
      'gravel',
      'other'
    ];

    const surfaceMeters = createEmptySurfaceMeters();
    const markedSurfaceKeys: (keyof LocalRoadSurfaceMeters)[] = [];

    surfaceKeys.forEach((key, sIdx) => {
      const rawCell = row[15 + sIdx];
      const cellStr = String(rawCell ?? '').trim();
      if (cellStr !== '' && cellStr !== '-') {
        markedSurfaceKeys.push(key);
      }
      surfaceMeters[key] = inf001ValueToMeters(parseCellNumber(rawCell));
    });

    const surfaceTotal = sumSurfaceMeters(surfaceMeters);
    const totalFromCol22 = inf001ValueToMeters(parseCellNumber(row[22]));

    // If unregistered row entered 0.00 in a surface column as a marker, map total length to that surface
    if (surfaceTotal === 0 && totalFromCol22 > 0 && markedSurfaceKeys.length === 1) {
      surfaceMeters[markedSurfaceKeys[0]] = totalFromCol22;
    }

    const totalLengthMeters = surfaceTotal > 0 ? surfaceTotal : totalFromCol22;
    const hasRegistryRaw = String(row[5] ?? '').trim();
    const hasRegistry = hasRegistryRaw === 'มี' || hasRegistryRaw.toLowerCase() === 'true';

    return {
      id,
      sequenceNo,
      province: cleanCell(row[1]) || 'อุบลราชธานี',
      district: cleanCell(row[2]) || 'พิบูลมังสาหาร',
      localOrg: cleanCell(row[3]) || 'อบต.ไร่ใต้',
      roadName: cleanCell(row[4]),
      hasRegistry,
      highwayCode: cleanCell(row[6]),
      roadClass: cleanCell(row[7]),
      villageType: cleanCell(row[10]),
      villageName: cleanCell(row[11]),
      villageNo: cleanCell(row[12]),
      widthMeters: parseCellNumber(row[13]),
      lanes: parseCellNumber(row[14]),
      surfaceMeters,
      totalLengthMeters,
      drainage: cleanCell(row[23]) || 'ไม่มี',
      lighting: cleanCell(row[24]) || 'ไม่มี',
      lightPoles: cleanCell(row[25]),
      lightBulbs: cleanCell(row[26]),
      roadsideTrees: cleanCell(row[27]) || 'ไม่มี',
      establishmentType: cleanCell(row[28]),
      transferType: cleanCell(row[29]),
      transferOther: cleanCell(row[30]),
      transferYear: cleanCell(row[31]),
      transferAgency: cleanCell(row[32]),
      transferDocument: cleanCell(row[33]) || 'ไม่มี',
      currentStatus: cleanCell(row[34]),
      startLat: cleanCell(row[35]),
      startLng: cleanCell(row[36]),
      endLat: cleanCell(row[37]),
      endLng: cleanCell(row[38]),
      notes: existing?.notes || '',
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    };
  });
}

export async function parseLocalRoadsFile(
  file: File,
  existingRoads: LocalRoadRecord[] = []
): Promise<LocalRoadRecord[]> {
  const lower = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const decoded = decodeThaiCsvBuffer(buffer);
    const rows = parseCsvRows(decoded);
    const roads = parseInf001RowsToLocalRoads(rows, existingRoads);
    if (roads.length > 0) return roads;
  }

  // Excel (.xlsx, .xls) or fallback structured export sheet
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  if (!firstSheet) return [];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, defval: '' });

  // Try INF001 column layout first
  const infRoads = parseInf001RowsToLocalRoads(aoa, existingRoads);
  if (infRoads.length > 0 && infRoads.some(r => r.province || r.localOrg || r.totalLengthMeters > 0)) {
    return infRoads;
  }

  // Fallback: object sheet exported by this app
  const objects = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
  const nowIso = new Date().toISOString();
  const parsedFromExport: LocalRoadRecord[] = [];
  objects.forEach((obj, idx) => {
    const seq = Number(obj['ลำดับ']) || idx + 1;
    const roadName = cleanCell(obj['ชื่อถนน']);
    const highwayCode = cleanCell(obj['เลขรหัสทางหลวงท้องถิ่น']);
    const hasRegStr = String(obj['สถานะทะเบียนทางหลวงท้องถิ่น'] || obj['ทะเบียนทางหลวงท้องถิ่น'] || '').trim();
    const hasRegistry = hasRegStr === 'มีทะเบียน' || hasRegStr === 'มี';

    const surfaceMeters: LocalRoadSurfaceMeters = {
      concrete: Number(obj['คอนกรีต (ม.)']) || 0,
      reinforcedConcrete: Number(obj['คสล. (ม.)']) || 0,
      asphalt: Number(obj['ลาดยาง (ม.)']) || 0,
      paraAsphalt: Number(obj['ลาดยางพารา (ม.)']) || 0,
      crushedRock: Number(obj['หินคลุก (ม.)']) || 0,
      gravel: Number(obj['ลูกรัง (ม.)']) || 0,
      other: Number(obj['อื่นๆ (ม.)']) || 0
    };
    const surfSum = sumSurfaceMeters(surfaceMeters);
    const totalLengthMeters = surfSum > 0 ? surfSum : Number(obj['ระยะทางรวม (เมตร)']) || 0;

    if (!roadName && !highwayCode && totalLengthMeters <= 0) return;

    parsedFromExport.push({
      id: cleanCell(obj['รหัสระบบ (ID)']) || `road-${String(seq).padStart(3, '0')}`,
      sequenceNo: seq,
      province: cleanCell(obj['จังหวัด']) || 'อุบลราชธานี',
      district: cleanCell(obj['อำเภอ']) || 'พิบูลมังสาหาร',
      localOrg: cleanCell(obj['อปท.']) || 'อบต.ไร่ใต้',
      roadName,
      hasRegistry,
      highwayCode,
      roadClass: cleanCell(obj['ประเภทสายทาง']),
      villageNo: cleanCell(obj['หมู่ที่']),
      villageName: cleanCell(obj['หมู่บ้าน/ชุมชน']),
      widthMeters: parseCellNumber(obj['ความกว้างเฉลี่ย (ม.)']),
      lanes: parseCellNumber(obj['จำนวนเลน']),
      surfaceMeters,
      totalLengthMeters,
      drainage: cleanCell(obj['ท่อ/รางระบายน้ำ']) || 'ไม่มี',
      lighting: cleanCell(obj['ไฟฟ้าส่องสว่าง']) || 'ไม่มี',
      roadsideTrees: cleanCell(obj['ต้นไม้สองข้างทาง']) || 'ไม่มี',
      establishmentType: cleanCell(obj['ประเภทการจัดตั้ง']),
      transferType: cleanCell(obj['ประเภทการถ่ายโอน']),
      currentStatus: cleanCell(obj['สถานะปัจจุบัน']),
      startLat: cleanCell(obj['ละติจูดเริ่มต้น']),
      startLng: cleanCell(obj['ลองจิจูดเริ่มต้น']),
      endLat: cleanCell(obj['ละติจูดสิ้นสุด']),
      endLng: cleanCell(obj['ลองจิจูดสิ้นสุด']),
      notes: cleanCell(obj['หมายเหตุ']),
      createdAt: nowIso,
      updatedAt: nowIso
    });
  });

  return parsedFromExport;
}

export function exportLocalRoadsToExcel(roads: LocalRoadRecord[], label = 'ทั้งหมด') {
  const rows = roads.map(r => ({
    'ลำดับ': r.sequenceNo,
    'รหัสระบบ (ID)': r.id,
    'สถานะทะเบียนทางหลวงท้องถิ่น': r.hasRegistry ? 'มีทะเบียน' : 'ไม่มีทะเบียน',
    'เลขรหัสทางหลวงท้องถิ่น': r.highwayCode || '-',
    'ชื่อถนน': r.roadName || '-',
    'ประเภทสายทาง': r.roadClass || '-',
    'หมู่บ้าน/ชุมชน': r.villageName || '-',
    'หมู่ที่': r.villageNo || '-',
    'ความกว้างเฉลี่ย (ม.)': r.widthMeters ?? '-',
    'จำนวนเลน': r.lanes ?? '-',
    'ระยะทางรวม (เมตร)': r.totalLengthMeters || 0,
    'ระยะทางรวม (กม.)': Number(((r.totalLengthMeters || 0) / 1000).toFixed(3)),
    'คอนกรีต (ม.)': r.surfaceMeters?.concrete || 0,
    'คสล. (ม.)': r.surfaceMeters?.reinforcedConcrete || 0,
    'ลาดยาง (ม.)': r.surfaceMeters?.asphalt || 0,
    'ลาดยางพารา (ม.)': r.surfaceMeters?.paraAsphalt || 0,
    'หินคลุก (ม.)': r.surfaceMeters?.crushedRock || 0,
    'ลูกรัง (ม.)': r.surfaceMeters?.gravel || 0,
    'อื่นๆ (ม.)': r.surfaceMeters?.other || 0,
    'ท่อ/รางระบายน้ำ': r.drainage || 'ไม่มี',
    'ไฟฟ้าส่องสว่าง': r.lighting || 'ไม่มี',
    'ต้นไม้สองข้างทาง': r.roadsideTrees || 'ไม่มี',
    'ประเภทการจัดตั้ง': r.establishmentType || '-',
    'ประเภทการถ่ายโอน': r.transferType || '-',
    'ละติจูดเริ่มต้น': r.startLat || '-',
    'ลองจิจูดเริ่มต้น': r.startLng || '-',
    'ละติจูดสิ้นสุด': r.endLat || '-',
    'ลองจิจูดสิ้นสุด': r.endLng || '-',
    'สถานะปัจจุบัน': r.currentStatus || '-',
    'หมายเหตุ': r.notes || ''
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ทะเบียนถนนท้องถิ่น');
  XLSX.writeFile(wb, `ทะเบียนถนน_ทางหลวงท้องถิ่น_อบต.ไร่ใต้_${label}.xlsx`);
}
