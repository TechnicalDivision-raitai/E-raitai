import { ProjectArchiveRecord, ProjectCoordinatePoint, ProjectStatus } from '../types/project';

// พิกัดกลางพื้นที่ อบต.ไร่ใต้ จ.อุบลราชธานี
export const RAI_TAI_DEFAULT_CENTER: [number, number] = [15.2448, 105.2215];

export function roundCoord(val: number): number {
  return Math.round(val * 1_000_000) / 1_000_000;
}

export function parseNumericLatLng(latRaw?: string | number, lngRaw?: string | number): [number, number] | null {
  const lat = typeof latRaw === 'number' ? latRaw : Number(String(latRaw || '').trim());
  const lng = typeof lngRaw === 'number' ? lngRaw : Number(String(lngRaw || '').trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return [lat, lng];
}

export function parseCoordPoint(pt?: ProjectCoordinatePoint): [number, number] | null {
  if (!pt) return null;
  return parseNumericLatLng(pt.lat, pt.lng);
}

export function getProjectRouteCoords(rec?: ProjectArchiveRecord): [number, number][] {
  if (!rec) return [];
  if (Array.isArray(rec.routePath) && rec.routePath.length >= 2) {
    const valid = rec.routePath.filter(
      p => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])
    );
    if (valid.length >= 2) return valid;
  }
  const start = parseCoordPoint(rec.startPoint);
  const end = parseCoordPoint(rec.endPoint);
  if (start && end) return [start, end];
  return [];
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function calculatePolylineDistanceMeters(coords: [number, number][]): number {
  if (!coords || coords.length < 2) return 0;
  const R = 6371000;
  let total = 0;
  for (let i = 1; i < coords.length; i += 1) {
    const [lat1, lng1] = coords[i - 1];
    const [lat2, lng2] = coords[i];
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    total += R * c;
  }
  return total;
}

export function formatDistanceThai(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '-';
  if (meters < 1000) return `${Math.round(meters).toLocaleString()} ม.`;
  return `${(meters / 1000).toFixed(2)} กม.`;
}

/**
 * Fetches road geometry between start & end using free public OSRM API.
 * Used ONLY on-demand when editing coordinates, then saved into projectRecord.routePath
 * so viewing the map later stays instant with zero API calls.
 */
export async function fetchOsrmRoadRoute(
  start: [number, number],
  end: [number, number]
): Promise<{ coords: [number, number][]; distanceMeters: number } | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${start[1]},${start[0]};${end[1]},${end[0]}?overview=simplified&geometries=geojson`;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timeoutId);

    if (!res.ok) return null;
    const data = await res.json();
    const route = data?.routes?.[0];
    const rawCoords: unknown = route?.geometry?.coordinates;
    if (!Array.isArray(rawCoords) || rawCoords.length < 2) return null;

    const coords: [number, number][] = rawCoords
      .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2)
      .map(pt => [roundCoord(Number(pt[1])), roundCoord(Number(pt[0]))]);

    if (coords.length < 2) return null;

    // Ensure exact start/end anchors
    coords[0] = [roundCoord(start[0]), roundCoord(start[1])];
    coords[coords.length - 1] = [roundCoord(end[0]), roundCoord(end[1])];

    const distanceMeters =
      typeof route.distance === 'number' && route.distance > 0
        ? route.distance
        : calculatePolylineDistanceMeters(coords);

    return { coords, distanceMeters };
  } catch {
    return null;
  }
}

export function getStatusMapVisual(status: ProjectStatus): {
  stroke: string;
  label: string;
  dotClass: string;
  badgeClass: string;
} {
  switch (status) {
    case 'completed':
    case 'inspected':
      return {
        stroke: '#10b981',
        label: status === 'completed' ? 'แล้วเสร็จ' : 'ตรวจรับแล้ว',
        dotClass: 'bg-emerald-500',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300'
      };
    case 'in_progress':
    case 'delivered':
      return {
        stroke: '#0ea5e9',
        label: status === 'delivered' ? 'ส่งมอบแล้ว' : 'กำลังดำเนินงาน',
        dotClass: 'bg-sky-500',
        badgeClass: 'bg-sky-100 text-sky-800 border-sky-300'
      };
    case 'overdue':
      return {
        stroke: '#ef4444',
        label: 'เกินกำหนดสัญญา',
        dotClass: 'bg-rose-500',
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-300'
      };
    case 'cancelled':
      return {
        stroke: '#64748b',
        label: 'ยกเลิก',
        dotClass: 'bg-slate-400',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-300'
      };
    default:
      return {
        stroke: '#f59e0b',
        label: 'เตรียมการ/รอเข้าทำงาน',
        dotClass: 'bg-amber-500',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-300'
      };
  }
}
