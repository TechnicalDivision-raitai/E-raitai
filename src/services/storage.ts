import { LocalRoadRecord, Project, RepairRequest, UserProfile } from '../types/project';
import { CURRENT_USER, INITIAL_PROJECTS } from '../data/mockData';
import { DEFAULT_LOCAL_ROADS } from '../data/defaultLocalRoads';
import {
  filterRegisteredLocalRoads,
  normalizeLocalRoadsToArabic,
  resequenceLocalRoadsByHighwayCode
} from '../utils/localRoadCsvParser';

import {
  DEFAULT_GOOGLE_SCRIPT_URL,
  DriveUploadOptions,
  DriveUploadResult,
  buildDriveFolderDisplayPath,
  extractGoogleDriveFileId,
  trashFileInGoogleDrive,
  uploadFileToGoogleDrive
} from './googleSync';

export const GOOGLE_SCRIPT_URL = DEFAULT_GOOGLE_SCRIPT_URL;
export const ADMIN_PASSWORD = '12345';

const STORAGE_KEY = 'raitai_engineering_projects_v5';
const USER_KEY = 'raitai_engineering_user_v5';
const REPAIR_STORAGE_KEY = 'raitai_engineering_repair_requests_v1';
const LOCAL_ROADS_STORAGE_KEY = 'raitai_engineering_local_roads_v1';
const LOCAL_ROADS_REGISTERED_LOCAL_KEY = 'raitai_local_roads_registered_only_local_v1';
const LOCAL_ROADS_REGISTERED_CLOUD_KEY = 'raitai_local_roads_registered_only_cloud_v1';
const LOCAL_ROADS_SORTED_LOCAL_KEY = 'raitai_local_roads_sorted_by_code_local_v1';
const LOCAL_ROADS_SORTED_CLOUD_KEY = 'raitai_local_roads_sorted_by_code_cloud_v1';
const LOCAL_ROADS_ARABIC_LOCAL_KEY = 'raitai_local_roads_arabic_digits_local_v1';
const LOCAL_ROADS_ARABIC_CLOUD_KEY = 'raitai_local_roads_arabic_digits_cloud_v1';

export const INITIAL_REPAIR_REQUESTS: RepairRequest[] = [
  {
    id: 'rep-20261029-288',
    requestCode: 'ซ.70-001',
    fiscalYear: 2570,
    obtReceiveNo: '2686',
    obtReceiveDate: '2026-10-29',
    engReceiveNo: '288',
    engReceiveDate: '2026-10-29',
    channel: 'walk_in',
    petitionDate: '2026-10-29',
    subject: 'ขอความอนุเคราะห์ ซ่อมแซม ถนนลูกรัง สายโคกสูง - เสี่ยวนา',
    roadName: 'สายโคกสูง - ท่าช้างเสี่ยวนา (แถวบ้านยายตึม)',
    villageNo: '',
    roadType: 'gravel',
    requesterName: 'น.ส. ลัดดาวรรณ รสจันทร์',
    requesterPhone: '0900837931',
    problemDetails:
      'ขอซ่อมแซมถนนลูกรัง สายโคกสูง - ท่าช้างเสี่ยวนา แถวบ้านยายตึม ได้ชำรุด เป็นหลุมลึก มีโคลน ทำให้รถติดหล่ม ทำให้ชาวบ้านสัญจรไปมาไม่สะดวก ขอให้องค์การบริหารส่วนตำบลไร่ใต้ได้ดำเนินการซ่อมแซมให้ด้วยค่ะ',
    submittedEvidenceNote: 'รูปถ่าย จำนวน 1 ชุด',
    urgency: 'urgent',
    status: 'received',
    assignedStaff: 'กองช่าง อบต.ไร่ใต้',
    attachments: [],
    createdAt: '2026-10-29T08:30:00.000Z',
    updatedAt: '2026-10-29T08:30:00.000Z'
  }
];

export async function uploadFileToDrive(
  file: File,
  folderNameOrOptions?: string | DriveUploadOptions
): Promise<DriveUploadResult> {
  return uploadFileToGoogleDrive(file, folderNameOrOptions);
}

export { trashFileInGoogleDrive, extractGoogleDriveFileId, buildDriveFolderDisplayPath };

export function getStoredProjects(): Project[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_PROJECTS));
      return INITIAL_PROJECTS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      if (parsed.length > 0) {
        const hasOldYears = parsed.some((p: Project) => p.fiscalYear < 2569);
        if (hasOldYears) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_PROJECTS));
          return INITIAL_PROJECTS;
        }
      }
      return parsed;
    }
    return INITIAL_PROJECTS;
  } catch (e) {
    console.error('Failed to load projects from storage', e);
    return INITIAL_PROJECTS;
  }
}

export function saveStoredProjects(projects: Project[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch (e) {
    console.error('Failed to save projects to storage', e);
  }
}

export function resetToDefaultProjects(): Project[] {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_PROJECTS));
  return INITIAL_PROJECTS;
}

export function clearAllProjects(): Project[] {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([]));
  return [];
}

export function getStoredRepairRequests(): RepairRequest[] {
  try {
    const raw = localStorage.getItem(REPAIR_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(REPAIR_STORAGE_KEY, JSON.stringify(INITIAL_REPAIR_REQUESTS));
      return INITIAL_REPAIR_REQUESTS;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return INITIAL_REPAIR_REQUESTS;
    let migrated = false;
    const normalized = parsed.map((item: RepairRequest) => {
      if (typeof item.requestCode === 'string' && /^ร\.(\d{2}-\d+)$/.test(item.requestCode.trim())) {
        migrated = true;
        return {
          ...item,
          requestCode: item.requestCode.trim().replace(/^ร\./, 'ซ.')
        };
      }
      return item;
    });
    if (migrated) {
      localStorage.setItem(REPAIR_STORAGE_KEY, JSON.stringify(normalized));
    }
    return normalized;
  } catch (e) {
    console.error('Failed to load repair requests from storage', e);
    return INITIAL_REPAIR_REQUESTS;
  }
}

export function saveStoredRepairRequests(items: RepairRequest[]): void {
  try {
    localStorage.setItem(REPAIR_STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.error('Failed to save repair requests to storage', e);
  }
}

export function getStoredLocalRoads(): LocalRoadRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_ROADS_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_ROADS_STORAGE_KEY, JSON.stringify(DEFAULT_LOCAL_ROADS));
      localStorage.setItem(LOCAL_ROADS_REGISTERED_LOCAL_KEY, '1');
      localStorage.setItem(LOCAL_ROADS_SORTED_LOCAL_KEY, '1');
      localStorage.setItem(LOCAL_ROADS_ARABIC_LOCAL_KEY, '1');
      return DEFAULT_LOCAL_ROADS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      let current = parsed;
      let dirty = false;

      if (!localStorage.getItem(LOCAL_ROADS_REGISTERED_LOCAL_KEY)) {
        const { kept, removedCount } = filterRegisteredLocalRoads(current);
        if (removedCount > 0) {
          current = kept;
          dirty = true;
        }
        localStorage.setItem(LOCAL_ROADS_REGISTERED_LOCAL_KEY, '1');
      }

      if (!localStorage.getItem(LOCAL_ROADS_ARABIC_LOCAL_KEY)) {
        const { normalized, changed } = normalizeLocalRoadsToArabic(current);
        if (changed) {
          current = normalized;
          dirty = true;
        }
        localStorage.setItem(LOCAL_ROADS_ARABIC_LOCAL_KEY, '1');
      }

      if (!localStorage.getItem(LOCAL_ROADS_SORTED_LOCAL_KEY)) {
        const { resequenced, changed } = resequenceLocalRoadsByHighwayCode(current);
        if (changed) {
          current = resequenced;
          dirty = true;
        }
        localStorage.setItem(LOCAL_ROADS_SORTED_LOCAL_KEY, '1');
      }

      if (dirty) {
        localStorage.setItem(LOCAL_ROADS_STORAGE_KEY, JSON.stringify(current));
      }
      return current;
    }
    return DEFAULT_LOCAL_ROADS;
  } catch (e) {
    console.error('Failed to load local roads from storage', e);
    return DEFAULT_LOCAL_ROADS;
  }
}

export function saveStoredLocalRoads(roads: LocalRoadRecord[]): void {
  try {
    localStorage.setItem(LOCAL_ROADS_STORAGE_KEY, JSON.stringify(roads));
  } catch (e) {
    console.error('Failed to save local roads to storage', e);
  }
}

export function hasCloudRegisteredOnlyCleanupRun(): boolean {
  try {
    return localStorage.getItem(LOCAL_ROADS_REGISTERED_CLOUD_KEY) === '1';
  } catch {
    return false;
  }
}

export function markCloudRegisteredOnlyCleanupDone(): void {
  try {
    localStorage.setItem(LOCAL_ROADS_REGISTERED_CLOUD_KEY, '1');
  } catch {
    // ignore
  }
}

export function hasCloudSortedByCodeRun(): boolean {
  try {
    return localStorage.getItem(LOCAL_ROADS_SORTED_CLOUD_KEY) === '1';
  } catch {
    return false;
  }
}

export function markCloudSortedByCodeDone(): void {
  try {
    localStorage.setItem(LOCAL_ROADS_SORTED_CLOUD_KEY, '1');
  } catch {
    // ignore
  }
}

export function hasCloudArabicDigitsRun(): boolean {
  try {
    return localStorage.getItem(LOCAL_ROADS_ARABIC_CLOUD_KEY) === '1';
  } catch {
    return false;
  }
}

export function markCloudArabicDigitsDone(): void {
  try {
    localStorage.setItem(LOCAL_ROADS_ARABIC_CLOUD_KEY, '1');
  } catch {
    // ignore
  }
}

export function resetToDefaultLocalRoads(): LocalRoadRecord[] {
  localStorage.setItem(LOCAL_ROADS_STORAGE_KEY, JSON.stringify(DEFAULT_LOCAL_ROADS));
  localStorage.setItem(LOCAL_ROADS_REGISTERED_LOCAL_KEY, '1');
  localStorage.setItem(LOCAL_ROADS_SORTED_LOCAL_KEY, '1');
  localStorage.setItem(LOCAL_ROADS_ARABIC_LOCAL_KEY, '1');
  return DEFAULT_LOCAL_ROADS;
}

const SESSION_USER_KEY = 'raitai_engineering_session_user';

export function getStoredUser(): UserProfile | null {
  try {
    const raw = sessionStorage.getItem(SESSION_USER_KEY);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveStoredUser(user: UserProfile): void {
  try {
    sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
  } catch (e) {
    console.error('Failed to save user', e);
  }
}

export function clearStoredUser(): void {
  try {
    sessionStorage.removeItem(SESSION_USER_KEY);
    localStorage.removeItem(USER_KEY);
  } catch (e) {
    console.error('Failed to clear user', e);
  }
}


