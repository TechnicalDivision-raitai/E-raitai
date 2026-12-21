import { AttachmentFile, DEFAULT_ROAD_TYPES, Project, ProjectStatus } from '../types/project';
import {
  formatThaiDate,
  getDeliveryContractStatus,
  getWorkNoticeAlert,
  hasDeliveryRecordData,
  hasProjectApprovalData,
  hasWorkNoticeRecordData
} from './thaiDate';
import {
  DISBURSEMENT_STATUS_LABELS,
  INSPECTION_RESULT_LABELS,
  REMUNERATION_STATUS_LABELS,
  STATUS_LABELS
} from './excelExport';
import { cleanPersonnelDisplay, getPersonnelCanonicalKey, splitPersonnelNames } from './personnelMerge';

export type StageExistence = 'all' | 'has' | 'missing';

export type WorkflowStageKey =
  | 'approval'
  | 'tor'
  | 'inspectOrder'
  | 'contract'
  | 'workNotice'
  | 'delivery'
  | 'inspection'
  | 'disbursement'
  | 'remuneration'
  | 'attachments'
  | 'projectRecord';

export type BudgetFieldKey = 'approvedBudget' | 'refPrice' | 'contractAmount';

export interface StageRuleItem {
  id: string;
  stage: WorkflowStageKey | '';
  existence: StageExistence;
  dateFrom: string;
  dateTo: string;
  dateField: string; // e.g. 'any' | 'contractDate' | 'startDate' | 'endDate' | 'bookDate' | 'actualWorkDate' | 'actualDeliveryDate' | 'disbursementDate' | 'transferDate'
  subFilter: string; // e.g. 'all' | 'has_actual' | 'pending_actual' | 'on_time' | 'overdue'
  subMulti: string[]; // e.g. inspection results, disbursement statuses, remuneration statuses, attachment categories
}

export interface BudgetRuleItem {
  id: string;
  field: BudgetFieldKey | '';
  min: string;
  max: string;
}

export interface AdvancedProjectFilterCriteria {
  stageMatchMode: 'all' | 'any';
  searchQuery: string;
  locationQuery: string;
  fiscalYears: number[];
  categories: string[];
  roadTypes: string[]; // '__NONE__' means missing roadType
  statuses: ProjectStatus[];
  contractors: string[]; // '__NONE__' means missing contractor
  personnel: string[];
  budgetRules: BudgetRuleItem[];
  stageRules: StageRuleItem[];
}

export interface MatchedSubItem {
  id: string;
  stageKey: string;
  stageLabel: string;
  tabNumber: number;
  title: string;
  date?: string;
  dateLabel?: string;
  statusLabel?: string;
  statusTone?: 'emerald' | 'amber' | 'rose' | 'blue' | 'slate';
  amount?: number;
  details?: string;
}

export interface PersonnelRoleInfo {
  label: string;
  tabNumber: number;
  tone: 'emerald' | 'amber' | 'rose' | 'blue' | 'slate';
}

export interface PersonnelRoleMatch {
  name: string;
  roles: PersonnelRoleInfo[];
}

export interface FilteredProjectResult {
  project: Project;
  matchedItems: MatchedSubItem[];
  matchedPersonnel?: PersonnelRoleMatch[];
}

export interface FilterChip {
  key: string;
  label: string;
}

export interface AdvancedFilterEvaluation {
  results: FilteredProjectResult[];
  activeChips: FilterChip[];
  activeCount: number;
  totalMatchedItems: number;
}

export const WORKFLOW_STAGE_OPTIONS: Array<{ value: WorkflowStageKey; label: string }> = [
  { value: 'approval', label: '1. การขออนุมัติโครงการ' },
  { value: 'tor', label: '2. TOR และราคากลาง' },
  { value: 'inspectOrder', label: '3. คำสั่งผู้ควบคุมงาน / กก.ตรวจรับ' },
  { value: 'contract', label: '4. ข้อมูลสัญญาจ้าง' },
  { value: 'workNotice', label: '5. การแจ้งเข้างาน' },
  { value: 'delivery', label: '6. การส่งมอบงาน' },
  { value: 'inspection', label: '7. การตรวจรับงาน' },
  { value: 'disbursement', label: '8. การจัดทำฎีกา & เบิกจ่ายเงิน' },
  { value: 'remuneration', label: '9. ค่าตอบแทนกรรมการ / TOR' },
  { value: 'attachments', label: '10. เอกสารแนบ Google Drive' },
  { value: 'projectRecord', label: '11. พิกัด GPS / ข้อมูลโครงการ' }
];

export const BUDGET_FIELD_OPTIONS: Array<{ value: BudgetFieldKey; label: string }> = [
  { value: 'approvedBudget', label: 'งบประมาณที่ได้รับอนุมัติ (บาท)' },
  { value: 'refPrice', label: 'ราคากลาง (บาท)' },
  { value: 'contractAmount', label: 'วงเงินตามสัญญาจ้าง (บาท)' }
];

export const ATTACHMENT_CATEGORY_LABELS: Record<AttachmentFile['category'], string> = {
  approval_request: 'ใบขออนุมัติโครงการ',
  tor_order: 'คำสั่งแต่งตั้ง กก. TOR/ราคากลาง',
  tor_doc: 'เอกสารการจัดทำ TOR',
  ref_price: 'เอกสารกำหนดราคากลาง',
  tor: 'TOR และราคากลาง',
  order: 'คำสั่งแต่งตั้งกรรมการ',
  contract: 'สัญญาจ้าง',
  notice: 'หนังสือแจ้งเข้าทำงาน',
  operation: 'การดำเนินงาน (ระหว่างทำงาน)',
  delivery: 'หนังสือส่งมอบงาน',
  inspection: 'ใบตรวจรับงาน',
  disbursement: 'ฎีกาเบิกจ่าย',
  remuneration: 'ค่าตอบแทนกรรมการ',
  project_record: 'ข้อมูลโครงการ/พิกัด',
  other: 'เอกสารอื่นๆ'
};

export const createEmptyStageRule = (idSuffix?: string): StageRuleItem => ({
  id: `stage-${Date.now()}-${idSuffix || Math.random().toString(36).slice(2, 7)}`,
  stage: '',
  existence: 'all',
  dateFrom: '',
  dateTo: '',
  dateField: 'any',
  subFilter: 'all',
  subMulti: []
});

export const createEmptyBudgetRule = (idSuffix?: string): BudgetRuleItem => ({
  id: `budget-${Date.now()}-${idSuffix || Math.random().toString(36).slice(2, 7)}`,
  field: '',
  min: '',
  max: ''
});

export const createEmptyAdvancedFilterCriteria = (): AdvancedProjectFilterCriteria => ({
  stageMatchMode: 'all',
  searchQuery: '',
  locationQuery: '',
  fiscalYears: [],
  categories: [],
  roadTypes: [],
  statuses: [],
  contractors: [],
  personnel: [],
  budgetRules: [createEmptyBudgetRule('init')],
  stageRules: [createEmptyStageRule('init')]
});

export function normalizeIsoDate(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  if (!trimmed) return '';
  const match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) {
    let year = Number(match[1]);
    if (year > 2400) year -= 543;
    const month = String(Number(match[2])).padStart(2, '0');
    const day = String(Number(match[3])).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const d = new Date(trimmed);
  if (isNaN(d.getTime())) return '';
  let year = d.getFullYear();
  if (year > 2400) year -= 543;
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isDateInRange(rawDate?: string | null, from?: string, to?: string): boolean {
  const norm = normalizeIsoDate(rawDate);
  if (!norm) return false;
  if (from && norm < from) return false;
  if (to && norm > to) return false;
  return true;
}

function hasDateRange(from?: string, to?: string): boolean {
  return Boolean((from && from.trim()) || (to && to.trim()));
}

function formatDateRangeLabel(from?: string, to?: string): string {
  if (from && to) return `${formatThaiDate(from)} – ${formatThaiDate(to)}`;
  if (from) return `ตั้งแต่ ${formatThaiDate(from)}`;
  if (to) return `ถึง ${formatThaiDate(to)}`;
  return '';
}

export function getProjectPersonnelNames(p: Project): string[] {
  const names = new Set<string>();
  const add = (val?: string | null) => {
    splitPersonnelNames(val).forEach(cleaned => names.add(cleaned));
  };
  add(p.responsiblePerson);
  add(p.torAuthor);
  p.torAuthors?.forEach(a => add(a?.name));
  add(p.supervisorName);
  p.supervisors?.forEach(s => add(s?.name));
  p.torCommittees?.forEach(c => add(c?.name));
  p.inspectCommittees?.forEach(c => add(c?.name));
  return Array.from(names);
}

export function getProjectPersonnelRoleMatches(
  p: Project,
  selectedPersonnel: string[]
): PersonnelRoleMatch[] {
  if (!selectedPersonnel || selectedPersonnel.length === 0) return [];
  const uniqueSelected = Array.from(
    new Set(selectedPersonnel.map(n => cleanPersonnelDisplay(n)).filter(Boolean))
  );
  const matches: PersonnelRoleMatch[] = [];

  for (const targetName of uniqueSelected) {
    const targetCanonical = getPersonnelCanonicalKey(targetName);
    if (!targetCanonical) continue;

    const roles: PersonnelRoleInfo[] = [];
    const seenKeys = new Set<string>();
    const pushRole = (label: string, tabNumber: number, tone: PersonnelRoleInfo['tone']) => {
      const key = `${tabNumber}::${label}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        roles.push({ label, tabNumber, tone });
      }
    };

    const matchesTarget = (val?: string | null) =>
      splitPersonnelNames(val).some(part => getPersonnelCanonicalKey(part) === targetCanonical);

    if (matchesTarget(p.responsiblePerson)) {
      pushRole('ผู้รับผิดชอบโครงการ', 1, 'emerald');
    }
    const isTorAuthor =
      matchesTarget(p.torAuthor) ||
      Boolean(p.torAuthors?.some(a => matchesTarget(a?.name)));
    if (isTorAuthor) {
      pushRole('ผู้จัดทำ TOR / ราคากลาง', 2, 'blue');
    }
    p.torCommittees?.forEach(c => {
      if (matchesTarget(c?.name)) {
        pushRole(c.role ? `กก.TOR/ราคากลาง (${c.role})` : 'กก.TOR/ราคากลาง', 2, 'blue');
      }
    });
    const isSupervisor =
      matchesTarget(p.supervisorName) ||
      Boolean(p.supervisors?.some(s => matchesTarget(s?.name)));
    if (isSupervisor) {
      pushRole('ผู้ควบคุมงาน', 3, 'amber');
    }
    p.inspectCommittees?.forEach(c => {
      if (matchesTarget(c?.name)) {
        pushRole(c.role ? `กก.ตรวจรับงาน (${c.role})` : 'กก.ตรวจรับงาน', 3, 'emerald');
      }
    });

    if (roles.length > 0) {
      matches.push({ name: targetName, roles });
    }
  }

  return matches;
}

export function extractFilterOptionFacetCounts(projects: Project[]) {
  const contractorCounts = new Map<string, number>();
  let missingContractorCount = 0;
  const roadTypeCounts = new Map<string, number>();
  let missingRoadTypeCount = 0;
  const personnelCanonicalGroups = new Map<
    string,
    {
      projectIds: Set<string>;
      variantCounts: Map<string, number>;
      rawVariantSet: Set<string>;
    }
  >();
  const categoryCounts = new Map<string, number>();
  const yearCounts = new Map<number, number>();
  const statusCounts = new Map<ProjectStatus, number>();

  projects.forEach(p => {
    yearCounts.set(p.fiscalYear, (yearCounts.get(p.fiscalYear) || 0) + 1);
    if (p.budgetCategory) {
      categoryCounts.set(p.budgetCategory, (categoryCounts.get(p.budgetCategory) || 0) + 1);
    }
    const rType = (p.roadType || '').trim();
    if (rType) {
      roadTypeCounts.set(rType, (roadTypeCounts.get(rType) || 0) + 1);
    } else {
      missingRoadTypeCount += 1;
    }
    statusCounts.set(p.status, (statusCounts.get(p.status) || 0) + 1);

    const contractor = (p.contractorName || '').trim();
    if (contractor) {
      contractorCounts.set(contractor, (contractorCounts.get(contractor) || 0) + 1);
    } else {
      missingContractorCount += 1;
    }

    const collectRawName = (raw?: string | null) => {
      splitPersonnelNames(raw).forEach(clean => {
        const canonical = getPersonnelCanonicalKey(clean);
        if (!canonical) return;
        let grp = personnelCanonicalGroups.get(canonical);
        if (!grp) {
          grp = {
            projectIds: new Set<string>(),
            variantCounts: new Map<string, number>(),
            rawVariantSet: new Set<string>()
          };
          personnelCanonicalGroups.set(canonical, grp);
        }
        grp.projectIds.add(p.id);
        grp.variantCounts.set(clean, (grp.variantCounts.get(clean) || 0) + 1);
        grp.rawVariantSet.add(clean);
      });
    };

    collectRawName(p.responsiblePerson);
    collectRawName(p.torAuthor);
    p.torAuthors?.forEach(a => collectRawName(a?.name));
    collectRawName(p.supervisorName);
    p.supervisors?.forEach(s => collectRawName(s?.name));
    p.torCommittees?.forEach(c => collectRawName(c?.name));
    p.inspectCommittees?.forEach(c => collectRawName(c?.name));
  });

  const personnelList = Array.from(personnelCanonicalGroups.values())
    .map(grp => {
      const sortedVariants = Array.from(grp.variantCounts.entries()).sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        return b[0].length - a[0].length;
      });
      const representative = sortedVariants[0][0];
      return {
        value: representative,
        count: grp.projectIds.size,
        variants: Array.from(grp.rawVariantSet),
        variantCount: grp.rawVariantSet.size
      };
    })
    .sort((a, b) => a.value.localeCompare(b.value, 'th'));

  const defaultRoadTypeSet = new Set<string>(DEFAULT_ROAD_TYPES);
  const customRoadTypes = Array.from(roadTypeCounts.keys())
    .filter(rt => !defaultRoadTypeSet.has(rt))
    .sort((a, b) => a.localeCompare(b, 'th'));

  const roadTypes = [
    ...DEFAULT_ROAD_TYPES.map(rt => ({ value: rt, count: roadTypeCounts.get(rt) || 0 })),
    ...customRoadTypes.map(rt => ({ value: rt, count: roadTypeCounts.get(rt) || 0 }))
  ];

  return {
    years: Array.from(yearCounts.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([value, count]) => ({ value, count })),
    categories: Array.from(categoryCounts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'th'))
      .map(([value, count]) => ({ value, count })),
    roadTypes,
    missingRoadTypeCount,
    statuses: (Object.keys(STATUS_LABELS) as ProjectStatus[]).map(value => ({
      value,
      label: STATUS_LABELS[value],
      count: statusCounts.get(value) || 0
    })),
    contractors: Array.from(contractorCounts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'th'))
      .map(([value, count]) => ({ value, count })),
    missingContractorCount,
    personnel: personnelList
  };
}

function projectMatchesKeyword(p: Project, query: string): boolean {
  const q = query.toLowerCase().trim();
  if (!q) return true;
  const fields: Array<string | number | undefined> = [
    p.projectCode,
    p.name,
    p.fiscalYear,
    p.budgetCategory,
    p.roadType,
    p.meetingSession,
    p.location,
    p.description,
    p.notes,
    p.responsiblePerson,
    p.approvalRequestNo,
    p.torOrderNo,
    p.torAuthor,
    p.inspectOrderNo,
    p.supervisorName,
    p.contractNo,
    p.contractorName,
    p.contractorTaxId
  ];
  if (fields.some(f => f !== undefined && f !== null && String(f).toLowerCase().includes(q))) {
    return true;
  }
  if (p.workNotices?.some(w => w.bookNo?.toLowerCase().includes(q) || w.notes?.toLowerCase().includes(q))) {
    return true;
  }
  if (p.deliveries?.some(d => d.bookNo?.toLowerCase().includes(q) || d.details?.toLowerCase().includes(q))) {
    return true;
  }
  if (p.inspections?.some(i => i.details?.toLowerCase().includes(q) || i.inspectorRemarks?.toLowerCase().includes(q))) {
    return true;
  }
  if (p.disbursements?.some(d => d.petitionNo?.toLowerCase().includes(q) || d.checkNo?.toLowerCase().includes(q))) {
    return true;
  }
  if (p.remunerations?.some(r => r.petitionNo?.toLowerCase().includes(q) || r.payeeName?.toLowerCase().includes(q) || r.title?.toLowerCase().includes(q))) {
    return true;
  }
  if (p.attachments?.some(a => a.name?.toLowerCase().includes(q))) {
    return true;
  }
  if (getProjectPersonnelNames(p).some(name => name.toLowerCase().includes(q))) {
    return true;
  }
  return false;
}

function parseOptionalNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return isNaN(num) ? null : num;
}

function getAttachmentTab(category: AttachmentFile['category']): number {
  switch (category) {
    case 'approval_request':
      return 1;
    case 'tor':
    case 'tor_order':
    case 'tor_doc':
    case 'ref_price':
      return 2;
    case 'order':
      return 3;
    case 'contract':
      return 4;
    case 'notice':
    case 'operation':
    case 'delivery':
      return 5;
    case 'inspection':
      return 6;
    case 'disbursement':
    case 'remuneration':
      return 7;
    case 'project_record':
      return 8;
    default:
      return 1;
  }
}

export function isStageRuleActive(rule: StageRuleItem): boolean {
  return Boolean(rule.stage);
}

function evaluateSingleStageRule(
  p: Project,
  rule: StageRuleItem
): { matched: boolean; items: MatchedSubItem[] } {
  const hasDates = hasDateRange(rule.dateFrom, rule.dateTo);
  const items: MatchedSubItem[] = [];

  switch (rule.stage) {
    case 'approval': {
      const hasApproval = hasProjectApprovalData(p);
      if (rule.existence === 'missing') {
        const matched = !hasApproval && !hasDates;
        if (matched) {
          items.push({
            id: `${rule.id}-${p.id}-approval-missing`,
            stageKey: 'approval',
            stageLabel: 'ขออนุมัติโครงการ',
            tabNumber: 1,
            title: 'ยังไม่มีข้อมูลขออนุมัติโครงการ',
            statusLabel: 'ยังไม่บันทึก',
            statusTone: 'slate'
          });
        }
        return { matched, items };
      }

      let matched = true;
      if (rule.existence === 'has' && !hasApproval) matched = false;
      if (matched && hasDates && !isDateInRange(p.approvalRequestDate, rule.dateFrom, rule.dateTo)) {
        matched = false;
      }
      if (matched) {
        const approvalFiles = (p.attachments || []).filter(a => a.category === 'approval_request').length;
        items.push({
          id: `${rule.id}-${p.id}-approval`,
          stageKey: 'approval',
          stageLabel: 'ขออนุมัติโครงการ',
          tabNumber: 1,
          title: p.approvalRequestNo ? `หนังสือขออนุมัติ ${p.approvalRequestNo}` : 'บันทึกขออนุมัติโครงการแล้ว',
          date: normalizeIsoDate(p.approvalRequestDate),
          dateLabel: p.approvalRequestDate ? `วันที่ ${formatThaiDate(p.approvalRequestDate)}` : 'ไม่ระบุวันที่',
          statusLabel: approvalFiles > 0 ? `แนบไฟล์ ${approvalFiles} รายการ` : 'มีข้อมูล',
          statusTone: 'emerald'
        });
      }
      return { matched, items };
    }

    case 'tor': {
      const hasTor = Boolean(
        (p.torOrderNo && p.torOrderNo.trim()) ||
          (p.torOrderDate && p.torOrderDate.trim()) ||
          (p.torAuthor && p.torAuthor.trim()) ||
          (p.torAuthors && p.torAuthors.some(m => m?.name?.trim())) ||
          (p.torDate && p.torDate.trim()) ||
          (p.refPriceDate && p.refPriceDate.trim()) ||
          (p.refPrice && p.refPrice > 0) ||
          (p.torCommittees && p.torCommittees.some(m => m?.name?.trim()))
      );
      if (rule.existence === 'missing') {
        const matched = !hasTor && !hasDates;
        if (matched) {
          items.push({
            id: `${rule.id}-${p.id}-tor-missing`,
            stageKey: 'tor',
            stageLabel: 'TOR / ราคากลาง',
            tabNumber: 2,
            title: 'ยังไม่มีข้อมูล TOR / ราคากลาง',
            statusLabel: 'ยังไม่บันทึก',
            statusTone: 'slate'
          });
        }
        return { matched, items };
      }

      let matched = true;
      if (rule.existence === 'has' && !hasTor) matched = false;
      const torDates = [
        { label: 'คำสั่ง TOR', date: p.torOrderDate },
        { label: 'อนุมัติ TOR', date: p.torDate },
        { label: 'ราคากลาง', date: p.refPriceDate }
      ].filter(d => Boolean(normalizeIsoDate(d.date)));
      const matchingTorDates = hasDates
        ? torDates.filter(d => isDateInRange(d.date, rule.dateFrom, rule.dateTo))
        : torDates;

      if (matched && hasDates && matchingTorDates.length === 0) matched = false;
      if (matched) {
        const primaryDate = matchingTorDates[0] || torDates[0];
        items.push({
          id: `${rule.id}-${p.id}-tor`,
          stageKey: 'tor',
          stageLabel: 'TOR / ราคากลาง',
          tabNumber: 2,
          title: p.torOrderNo ? `คำสั่ง TOR ${p.torOrderNo}` : 'ข้อมูล TOR และราคากลาง',
          date: primaryDate ? normalizeIsoDate(primaryDate.date) : '',
          dateLabel:
            matchingTorDates.length > 0
              ? matchingTorDates.map(d => `${d.label} ${formatThaiDate(d.date)}`).join(' • ')
              : 'ไม่ระบุวันที่',
          amount: p.refPrice || undefined,
          statusLabel: p.refPrice ? `ราคากลาง ${p.refPrice.toLocaleString('th-TH')} บ.` : 'มีข้อมูล',
          statusTone: 'blue',
          details: (() => {
            const names =
              p.torAuthors && p.torAuthors.some(a => a?.name?.trim())
                ? p.torAuthors.map(a => a.name?.trim()).filter(Boolean).join(', ')
                : p.torAuthor;
            return names ? `ผู้จัดทำ: ${names}` : undefined;
          })()
        });
      }
      return { matched, items };
    }

    case 'inspectOrder': {
      const hasOrder = Boolean(
        (p.inspectOrderNo && p.inspectOrderNo.trim()) ||
          (p.inspectOrderDate && p.inspectOrderDate.trim()) ||
          (p.supervisorName && p.supervisorName.trim()) ||
          (p.supervisors && p.supervisors.some(s => s?.name?.trim())) ||
          (p.inspectCommittees && p.inspectCommittees.some(m => m?.name?.trim()))
      );
      if (rule.existence === 'missing') {
        const matched = !hasOrder && !hasDates;
        if (matched) {
          items.push({
            id: `${rule.id}-${p.id}-order-missing`,
            stageKey: 'inspectOrder',
            stageLabel: 'คำสั่งแต่งตั้ง กก.',
            tabNumber: 3,
            title: 'ยังไม่มีข้อมูลคำสั่งแต่งตั้งกรรมการ',
            statusLabel: 'ยังไม่บันทึก',
            statusTone: 'slate'
          });
        }
        return { matched, items };
      }

      let matched = true;
      if (rule.existence === 'has' && !hasOrder) matched = false;
      if (matched && hasDates && !isDateInRange(p.inspectOrderDate, rule.dateFrom, rule.dateTo)) {
        matched = false;
      }
      if (matched) {
        items.push({
          id: `${rule.id}-${p.id}-order`,
          stageKey: 'inspectOrder',
          stageLabel: 'คำสั่งแต่งตั้ง กก.',
          tabNumber: 3,
          title: p.inspectOrderNo ? `คำสั่งที่ ${p.inspectOrderNo}` : 'บันทึกคำสั่งแต่งตั้งกรรมการแล้ว',
          date: normalizeIsoDate(p.inspectOrderDate),
          dateLabel: p.inspectOrderDate ? `ลงวันที่ ${formatThaiDate(p.inspectOrderDate)}` : 'ไม่ระบุวันที่',
          statusLabel: `กรรมการ ${p.inspectCommittees?.length || 0} คน`,
          statusTone: 'blue'
        });
      }
      return { matched, items };
    }

    case 'contract': {
      const hasContract = Boolean(
        (p.contractNo && p.contractNo.trim()) ||
          (p.contractDate && p.contractDate.trim()) ||
          (p.startDate && p.startDate.trim()) ||
          (p.endDate && p.endDate.trim()) ||
          (p.contractAmount && p.contractAmount > 0) ||
          (p.contractorName && p.contractorName.trim())
      );
      if (rule.existence === 'missing') {
        const matched = !hasContract && !hasDates;
        if (matched) {
          items.push({
            id: `${rule.id}-${p.id}-contract-missing`,
            stageKey: 'contract',
            stageLabel: 'สัญญาจ้าง',
            tabNumber: 4,
            title: 'ยังไม่มีข้อมูลสัญญาจ้าง',
            statusLabel: 'ยังไม่ลงนามสัญญา',
            statusTone: 'slate'
          });
        }
        return { matched, items };
      }

      let matched = true;
      if (rule.existence === 'has' && !hasContract) matched = false;

      const candidateDates: Array<{ label: string; date?: string }> = [];
      if (rule.dateField === 'contractDate') {
        candidateDates.push({ label: 'ลงนาม', date: p.contractDate });
      } else if (rule.dateField === 'startDate') {
        candidateDates.push({ label: 'เริ่มสัญญา', date: p.startDate });
      } else if (rule.dateField === 'endDate') {
        candidateDates.push({ label: 'สิ้นสุดสัญญา', date: p.endDate });
      } else {
        candidateDates.push(
          { label: 'ลงนาม', date: p.contractDate },
          { label: 'เริ่ม', date: p.startDate },
          { label: 'สิ้นสุด', date: p.endDate }
        );
      }

      const validDates = candidateDates.filter(d => Boolean(normalizeIsoDate(d.date)));
      const matchedDates = hasDates
        ? validDates.filter(d => isDateInRange(d.date, rule.dateFrom, rule.dateTo))
        : validDates;

      if (matched && hasDates && matchedDates.length === 0) matched = false;
      if (matched) {
        const primary = matchedDates[0] || validDates[0];
        items.push({
          id: `${rule.id}-${p.id}-contract`,
          stageKey: 'contract',
          stageLabel: 'สัญญาจ้าง',
          tabNumber: 4,
          title: p.contractNo ? `สัญญาเลขที่ ${p.contractNo}` : p.contractorName || 'ข้อมูลสัญญาจ้าง',
          date: primary ? normalizeIsoDate(primary.date) : '',
          dateLabel:
            matchedDates.length > 0
              ? matchedDates.map(d => `${d.label} ${formatThaiDate(d.date)}`).join(' • ')
              : 'ไม่ระบุวันที่',
          amount: p.contractAmount || undefined,
          statusLabel: p.contractorName || undefined,
          statusTone: 'emerald'
        });
      }
      return { matched, items };
    }

    case 'workNotice': {
      const validNotices = (p.workNotices || []).filter(hasWorkNoticeRecordData);
      const hasSubFilter = rule.subFilter && rule.subFilter !== 'all';

      if (rule.existence === 'missing') {
        const matched = validNotices.length === 0 && !hasDates && !hasSubFilter;
        if (matched) {
          items.push({
            id: `${rule.id}-${p.id}-notice-missing`,
            stageKey: 'workNotice',
            stageLabel: 'แจ้งเข้างาน',
            tabNumber: 5,
            title: 'ยังไม่มีข้อมูลการแจ้งเข้าทำงาน',
            statusLabel: 'ยังไม่แจ้งเข้างาน',
            statusTone: 'slate'
          });
        }
        return { matched, items };
      }

      const matchingNotices = validNotices.filter(w => {
        if (rule.subFilter === 'has_actual' && !normalizeIsoDate(w.actualWorkDate)) return false;
        if (rule.subFilter === 'pending_actual' && Boolean(normalizeIsoDate(w.actualWorkDate))) return false;
        if (hasDates) {
          if (rule.dateField === 'bookDate') return isDateInRange(w.bookDate, rule.dateFrom, rule.dateTo);
          if (rule.dateField === 'actualWorkDate') return isDateInRange(w.actualWorkDate, rule.dateFrom, rule.dateTo);
          return (
            isDateInRange(w.bookDate, rule.dateFrom, rule.dateTo) ||
            isDateInRange(w.actualWorkDate, rule.dateFrom, rule.dateTo)
          );
        }
        return true;
      });

      if (matchingNotices.length === 0) return { matched: false, items: [] };
      const alertInfo = getWorkNoticeAlert(p);
      matchingNotices.forEach((w, idx) => {
        const parts: string[] = [];
        if (w.bookDate) parts.push(`หนังสือ ${formatThaiDate(w.bookDate)}`);
        if (w.actualWorkDate) parts.push(`เข้างานจริง ${formatThaiDate(w.actualWorkDate)}`);
        items.push({
          id: `${rule.id}-${w.id || `${p.id}-notice-${idx}`}`,
          stageKey: 'workNotice',
          stageLabel: 'แจ้งเข้างาน',
          tabNumber: 5,
          title: w.bookNo ? `หนังสือ ${w.bookNo}` : `แจ้งเข้าทำงาน #${idx + 1}`,
          date: normalizeIsoDate(w.actualWorkDate || w.bookDate),
          dateLabel: parts.join(' • ') || 'ไม่ระบุวันที่',
          statusLabel: w.actualWorkDate
            ? 'เข้างานจริงแล้ว'
            : alertInfo.hasAlert
            ? alertInfo.isOver15Days
              ? 'เกิน 15 วันยังไม่เข้างาน'
              : 'เร่งรัดเข้างาน'
            : 'รอวันเข้างานจริง',
          statusTone: w.actualWorkDate ? 'emerald' : alertInfo.isOver15Days ? 'rose' : 'amber',
          details: w.notes
        });
      });
      return { matched: true, items };
    }

    case 'delivery': {
      const validDeliveries = (p.deliveries || []).filter(hasDeliveryRecordData);
      const hasSubFilter = rule.subFilter && rule.subFilter !== 'all';

      if (rule.existence === 'missing') {
        const matched = validDeliveries.length === 0 && !hasDates && !hasSubFilter;
        if (matched) {
          items.push({
            id: `${rule.id}-${p.id}-delivery-missing`,
            stageKey: 'delivery',
            stageLabel: 'ส่งมอบงาน',
            tabNumber: 5,
            title: 'ยังไม่มีข้อมูลการส่งมอบงาน',
            statusLabel: 'ยังไม่ส่งมอบ',
            statusTone: 'slate'
          });
        }
        return { matched, items };
      }

      const matchingDeliveries = validDeliveries.filter(d => {
        const effectiveDate = d.actualDeliveryDate || d.bookDate;
        if (rule.subFilter === 'on_time' || rule.subFilter === 'overdue') {
          const status = getDeliveryContractStatus(effectiveDate, p.endDate);
          if (!status.hasComparison) return false;
          if (rule.subFilter === 'on_time' && !status.isWithinContract) return false;
          if (rule.subFilter === 'overdue' && status.isWithinContract) return false;
        }
        if (hasDates) {
          if (rule.dateField === 'actualDeliveryDate') {
            return isDateInRange(d.actualDeliveryDate, rule.dateFrom, rule.dateTo);
          }
          if (rule.dateField === 'bookDate') {
            return isDateInRange(d.bookDate, rule.dateFrom, rule.dateTo);
          }
          return (
            isDateInRange(d.actualDeliveryDate, rule.dateFrom, rule.dateTo) ||
            isDateInRange(d.bookDate, rule.dateFrom, rule.dateTo)
          );
        }
        return true;
      });

      if (matchingDeliveries.length === 0) return { matched: false, items: [] };
      matchingDeliveries.forEach((d, idx) => {
        const effectiveDate = d.actualDeliveryDate || d.bookDate;
        const contractCheck = getDeliveryContractStatus(effectiveDate, p.endDate);
        const dateParts: string[] = [];
        if (d.bookDate) dateParts.push(`ลงวันที่ ${formatThaiDate(d.bookDate)}`);
        if (d.actualDeliveryDate) dateParts.push(`ส่งมอบจริง ${formatThaiDate(d.actualDeliveryDate)}`);
        items.push({
          id: `${rule.id}-${d.id || `${p.id}-delivery-${idx}`}`,
          stageKey: 'delivery',
          stageLabel: 'ส่งมอบงาน',
          tabNumber: 5,
          title: `งวดที่ ${d.installment || idx + 1}${d.bookNo ? ` • เลขที่ ${d.bookNo}` : ''}`,
          date: normalizeIsoDate(effectiveDate),
          dateLabel: dateParts.join(' • ') || 'ไม่ระบุวันที่',
          statusLabel: contractCheck.hasComparison
            ? contractCheck.isWithinContract
              ? 'ภายในสัญญา'
              : `เกินกำหนด ${contractCheck.overdueDays} วัน`
            : 'ส่งมอบแล้ว',
          statusTone: contractCheck.hasComparison
            ? contractCheck.isWithinContract
              ? 'emerald'
              : 'rose'
            : 'blue',
          details: d.details
        });
      });
      return { matched: true, items };
    }

    case 'inspection': {
      const inspections = p.inspections || [];
      const hasResultFilter = rule.subMulti.length > 0;

      if (rule.existence === 'missing') {
        const matched = inspections.length === 0 && !hasDates && !hasResultFilter;
        if (matched) {
          items.push({
            id: `${rule.id}-${p.id}-inspection-missing`,
            stageKey: 'inspection',
            stageLabel: 'ตรวจรับงาน',
            tabNumber: 6,
            title: 'ยังไม่มีข้อมูลการตรวจรับงาน',
            statusLabel: 'ยังไม่ตรวจรับ',
            statusTone: 'slate'
          });
        }
        return { matched, items };
      }

      const matchingInspections = inspections.filter(ins => {
        if (hasResultFilter && !rule.subMulti.includes(ins.result)) return false;
        if (hasDates && !isDateInRange(ins.inspectionDate, rule.dateFrom, rule.dateTo)) return false;
        return true;
      });

      if (matchingInspections.length === 0) return { matched: false, items: [] };
      matchingInspections.forEach((ins, idx) => {
        items.push({
          id: `${rule.id}-${ins.id || `${p.id}-inspection-${idx}`}`,
          stageKey: 'inspection',
          stageLabel: 'ตรวจรับงาน',
          tabNumber: 6,
          title: `ตรวจรับ งวดที่ ${ins.installment || idx + 1}`,
          date: normalizeIsoDate(ins.inspectionDate),
          dateLabel: ins.inspectionDate ? `วันที่ ${formatThaiDate(ins.inspectionDate)}` : 'ไม่ระบุวันที่',
          statusLabel: INSPECTION_RESULT_LABELS[ins.result] || ins.result,
          statusTone: ins.result === 'pass' ? 'emerald' : ins.result === 'need_revision' ? 'amber' : 'rose',
          details: ins.details || ins.inspectorRemarks
        });
      });
      return { matched: true, items };
    }

    case 'disbursement': {
      const disbursements = p.disbursements || [];
      const hasStatusFilter = rule.subMulti.length > 0;

      if (rule.existence === 'missing') {
        const matched = disbursements.length === 0 && !hasDates && !hasStatusFilter;
        if (matched) {
          items.push({
            id: `${rule.id}-${p.id}-disb-missing`,
            stageKey: 'disbursement',
            stageLabel: 'ฎีกาเบิกจ่าย',
            tabNumber: 7,
            title: 'ยังไม่มีข้อมูลฎีกาเบิกจ่าย',
            statusLabel: 'ยังไม่ตั้งฎีกา',
            statusTone: 'slate'
          });
        }
        return { matched, items };
      }

      const matchingDisbursements = disbursements.filter(d => {
        if (hasStatusFilter && !rule.subMulti.includes(d.status)) return false;
        if (hasDates) {
          if (rule.dateField === 'disbursementDate') {
            return isDateInRange(d.disbursementDate, rule.dateFrom, rule.dateTo);
          }
          if (rule.dateField === 'transferDate') {
            return isDateInRange(d.transferDate, rule.dateFrom, rule.dateTo);
          }
          return (
            isDateInRange(d.disbursementDate, rule.dateFrom, rule.dateTo) ||
            isDateInRange(d.transferDate, rule.dateFrom, rule.dateTo)
          );
        }
        return true;
      });

      if (matchingDisbursements.length === 0) return { matched: false, items: [] };
      matchingDisbursements.forEach((d, idx) => {
        const dateParts: string[] = [];
        if (d.disbursementDate) dateParts.push(`ฎีกา ${formatThaiDate(d.disbursementDate)}`);
        if (d.transferDate) dateParts.push(`โอน ${formatThaiDate(d.transferDate)}`);
        items.push({
          id: `${rule.id}-${d.id || `${p.id}-disb-${idx}`}`,
          stageKey: 'disbursement',
          stageLabel: 'ฎีกาเบิกจ่าย',
          tabNumber: 7,
          title: `งวดที่ ${d.installment || idx + 1}${d.petitionNo ? ` • ฎีกา ${d.petitionNo}` : ''}`,
          date: normalizeIsoDate(d.disbursementDate || d.transferDate),
          dateLabel: dateParts.join(' • ') || 'ไม่ระบุวันที่',
          statusLabel: DISBURSEMENT_STATUS_LABELS[d.status] || d.status,
          statusTone: d.status === 'paid' ? 'emerald' : 'amber',
          amount: d.amount || undefined,
          details: d.checkNo ? `เช็ค/อ้างอิง: ${d.checkNo}` : undefined
        });
      });
      return { matched: true, items };
    }

    case 'remuneration': {
      const remunerations = p.remunerations || [];
      const hasStatusFilter = rule.subMulti.length > 0;

      if (rule.existence === 'missing') {
        const matched = remunerations.length === 0 && !hasDates && !hasStatusFilter;
        if (matched) {
          items.push({
            id: `${rule.id}-${p.id}-remun-missing`,
            stageKey: 'remuneration',
            stageLabel: 'ค่าตอบแทน',
            tabNumber: 7,
            title: 'ยังไม่มีข้อมูลเบิกค่าตอบแทน',
            statusLabel: 'ยังไม่บันทึก',
            statusTone: 'slate'
          });
        }
        return { matched, items };
      }

      const matchingRemunerations = remunerations.filter(r => {
        if (hasStatusFilter && !rule.subMulti.includes(r.status)) return false;
        if (hasDates && !isDateInRange(r.withdrawDate, rule.dateFrom, rule.dateTo)) return false;
        return true;
      });

      if (matchingRemunerations.length === 0) return { matched: false, items: [] };
      matchingRemunerations.forEach((r, idx) => {
        items.push({
          id: `${rule.id}-${r.id || `${p.id}-remun-${idx}`}`,
          stageKey: 'remuneration',
          stageLabel: 'ค่าตอบแทน',
          tabNumber: 7,
          title: r.title || r.payeeName || `ค่าตอบแทน #${idx + 1}`,
          date: normalizeIsoDate(r.withdrawDate),
          dateLabel: r.withdrawDate ? `เบิกวันที่ ${formatThaiDate(r.withdrawDate)}` : 'ยังไม่ระบุวันที่',
          statusLabel: REMUNERATION_STATUS_LABELS[r.status] || r.status,
          statusTone: r.status === 'paid' ? 'emerald' : r.status === 'pending' ? 'amber' : 'slate',
          amount: r.amount || undefined,
          details: [r.payeeName ? `ผู้รับ: ${r.payeeName}` : '', r.petitionNo ? `ฎีกา: ${r.petitionNo}` : '']
            .filter(Boolean)
            .join(' • ')
        });
      });
      return { matched: true, items };
    }

    case 'attachments': {
      const attachments = p.attachments || [];
      const hasCatFilter = rule.subMulti.length > 0;

      if (rule.existence === 'missing') {
        const matched = hasCatFilter
          ? !attachments.some(a => rule.subMulti.includes(a.category))
          : attachments.length === 0;
        if (matched) {
          items.push({
            id: `${rule.id}-${p.id}-att-missing`,
            stageKey: 'attachments',
            stageLabel: 'ไฟล์แนบ',
            tabNumber: 1,
            title: hasCatFilter ? 'ยังไม่มีไฟล์แนบในหมวดที่เลือก' : 'ยังไม่มีไฟล์แนบในโครงการ',
            statusLabel: 'ไม่มีไฟล์แนบ',
            statusTone: 'slate'
          });
        }
        return { matched, items };
      }

      const matchingFiles = attachments.filter(a => {
        if (hasCatFilter && !rule.subMulti.includes(a.category)) return false;
        if (hasDates && !isDateInRange(a.uploadDate, rule.dateFrom, rule.dateTo)) return false;
        return true;
      });

      if (matchingFiles.length === 0) return { matched: false, items: [] };
      matchingFiles.forEach((a, idx) => {
        items.push({
          id: `${rule.id}-${a.id || `${p.id}-att-${idx}`}`,
          stageKey: 'attachments',
          stageLabel: 'ไฟล์แนบ',
          tabNumber: getAttachmentTab(a.category),
          title: a.name,
          date: normalizeIsoDate(a.uploadDate),
          dateLabel: a.uploadDate ? `แนบเมื่อ ${formatThaiDate(a.uploadDate)}` : '',
          statusLabel: ATTACHMENT_CATEGORY_LABELS[a.category] || a.category,
          statusTone: 'blue'
        });
      });
      return { matched: true, items };
    }

    case 'projectRecord': {
      const rec = p.projectRecord;
      const hasRecord = Boolean(
        (rec?.startPoint?.lat && rec?.startPoint?.lng) ||
          (rec?.endPoint?.lat && rec?.endPoint?.lng) ||
          (rec?.signboardPoint?.lat && rec?.signboardPoint?.lng) ||
          (rec?.files && rec.files.length > 0)
      );
      if (rule.existence === 'all') {
        return {
          matched: true,
          items: [
            {
              id: `${rule.id}-${p.id}-record`,
              stageKey: 'projectRecord',
              stageLabel: 'พิกัด/ข้อมูลโครงการ',
              tabNumber: 8,
              title: hasRecord ? 'บันทึกพิกัด/รูปภาพโครงการแล้ว' : 'ยังไม่มีข้อมูลพิกัด/รูปภาพโครงการ',
              statusLabel: hasRecord ? 'มีพิกัด/รูปภาพ' : 'ยังไม่มีข้อมูล',
              statusTone: hasRecord ? 'emerald' : 'slate'
            }
          ]
        };
      }
      const matched = rule.existence === 'has' ? hasRecord : !hasRecord;
      return {
        matched,
        items: matched
          ? [
              {
                id: `${rule.id}-${p.id}-record`,
                stageKey: 'projectRecord',
                stageLabel: 'พิกัด/ข้อมูลโครงการ',
                tabNumber: 8,
                title: hasRecord ? 'บันทึกพิกัด/รูปภาพโครงการแล้ว' : 'ยังไม่มีข้อมูลพิกัด/รูปภาพโครงการ',
                statusLabel: hasRecord ? 'มีพิกัด/รูปภาพ' : 'ยังไม่มีข้อมูล',
                statusTone: hasRecord ? 'emerald' : 'slate'
              }
            ]
          : []
      };
    }

    default:
      return { matched: true, items: [] };
  }
}

function buildStageChipLabel(rule: StageRuleItem): string {
  const stageMeta = WORKFLOW_STAGE_OPTIONS.find(o => o.value === rule.stage);
  const title = stageMeta ? stageMeta.label.replace(/^\d+\.\s*/, '') : rule.stage;
  const parts: string[] = [];

  if (rule.existence === 'has') parts.push('มีข้อมูล');
  if (rule.existence === 'missing') parts.push('ยังไม่มีข้อมูล');
  if (hasDateRange(rule.dateFrom, rule.dateTo)) {
    parts.push(formatDateRangeLabel(rule.dateFrom, rule.dateTo));
  }

  if (rule.stage === 'contract' && rule.dateField !== 'any') {
    const map: Record<string, string> = {
      contractDate: 'วันลงนาม',
      startDate: 'วันเริ่ม',
      endDate: 'วันสิ้นสุด'
    };
    if (map[rule.dateField]) parts.push(map[rule.dateField]);
  }
  if (rule.stage === 'workNotice' && rule.subFilter !== 'all') {
    parts.push(rule.subFilter === 'has_actual' ? 'เข้างานจริงแล้ว' : 'ยังไม่เข้างานจริง');
  }
  if (rule.stage === 'delivery' && rule.subFilter !== 'all') {
    parts.push(rule.subFilter === 'on_time' ? 'ภายในสัญญา' : 'เกินกำหนดสัญญา');
  }
  if (rule.stage === 'inspection' && rule.subMulti.length > 0) {
    parts.push(rule.subMulti.map(r => INSPECTION_RESULT_LABELS[r] || r).join('/'));
  }
  if (rule.stage === 'disbursement' && rule.subMulti.length > 0) {
    parts.push(rule.subMulti.map(s => DISBURSEMENT_STATUS_LABELS[s] || s).join('/'));
  }
  if (rule.stage === 'remuneration' && rule.subMulti.length > 0) {
    parts.push(rule.subMulti.map(s => REMUNERATION_STATUS_LABELS[s] || s).join('/'));
  }
  if (rule.stage === 'attachments' && rule.subMulti.length > 0) {
    parts.push(
      rule.subMulti
        .map(c => ATTACHMENT_CATEGORY_LABELS[c as AttachmentFile['category']] || c)
        .join('/')
    );
  }

  return `${title}${parts.length > 0 ? `: ${parts.join(' • ')}` : ''}`;
}

export function evaluateAdvancedFilter(
  projects: Project[],
  criteria: AdvancedProjectFilterCriteria
): AdvancedFilterEvaluation {
  const activeChips: FilterChip[] = [];

  if (criteria.searchQuery.trim()) {
    activeChips.push({ key: 'searchQuery', label: `คำค้น: "${criteria.searchQuery.trim()}"` });
  }
  if (criteria.locationQuery.trim()) {
    activeChips.push({ key: 'locationQuery', label: `สถานที่: "${criteria.locationQuery.trim()}"` });
  }
  if (criteria.fiscalYears.length > 0) {
    activeChips.push({ key: 'fiscalYears', label: `ปีงบ: ${criteria.fiscalYears.join(', ')}` });
  }
  if (criteria.categories.length > 0) {
    activeChips.push({
      key: 'categories',
      label:
        criteria.categories.length <= 2
          ? `หมวดงบ: ${criteria.categories.join(', ')}`
          : `หมวดงบ: ${criteria.categories.length} รายการ`
    });
  }
  const selectedRoadTypes = criteria.roadTypes || [];
  if (selectedRoadTypes.length > 0) {
    activeChips.push({
      key: 'roadTypes',
      label:
        selectedRoadTypes.length <= 2
          ? `ประเภทถนน: ${selectedRoadTypes.map(r => (r === '__NONE__' ? 'ยังไม่ระบุ' : r)).join(', ')}`
          : `ประเภทถนน: ${selectedRoadTypes.length} ประเภท`
    });
  }
  if (criteria.statuses.length > 0) {
    activeChips.push({
      key: 'statuses',
      label:
        criteria.statuses.length <= 2
          ? `สถานะ: ${criteria.statuses.map(s => STATUS_LABELS[s] || s).join(', ')}`
          : `สถานะ: ${criteria.statuses.length} สถานะ`
    });
  }
  if (criteria.contractors.length > 0) {
    activeChips.push({
      key: 'contractors',
      label:
        criteria.contractors.length === 1
          ? `ผู้รับจ้าง: ${criteria.contractors[0] === '__NONE__' ? 'ยังไม่ระบุ' : criteria.contractors[0]}`
          : `ผู้รับจ้าง: ${criteria.contractors.length} ราย`
    });
  }
  if (criteria.personnel.length > 0) {
    activeChips.push({
      key: 'personnel',
      label:
        criteria.personnel.length === 1
          ? `ผู้รับผิดชอบ/กก.: ${criteria.personnel[0]}`
          : `ผู้รับผิดชอบ/กก.: ${criteria.personnel.length} คน`
    });
  }

  const activeBudgetRules = criteria.budgetRules.filter(
    b => b.field && (parseOptionalNumber(b.min) !== null || parseOptionalNumber(b.max) !== null)
  );
  activeBudgetRules.forEach(b => {
    const fieldLabel = BUDGET_FIELD_OPTIONS.find(o => o.value === b.field)?.label || b.field;
    const minVal = parseOptionalNumber(b.min);
    const maxVal = parseOptionalNumber(b.max);
    activeChips.push({
      key: b.id,
      label: `${fieldLabel.replace(' (บาท)', '')}: ${
        minVal !== null ? minVal.toLocaleString('th-TH') : '0'
      } – ${maxVal !== null ? maxVal.toLocaleString('th-TH') : 'ไม่จำกัด'} บ.`
    });
  });

  const activeStageRules = criteria.stageRules.filter(isStageRuleActive);
  activeStageRules.forEach(rule => {
    activeChips.push({
      key: rule.id,
      label: buildStageChipLabel(rule)
    });
  });

  const results: FilteredProjectResult[] = [];
  let totalMatchedItems = 0;

  for (const p of projects) {
    if (criteria.fiscalYears.length > 0 && !criteria.fiscalYears.includes(p.fiscalYear)) continue;
    if (criteria.categories.length > 0 && !criteria.categories.includes(p.budgetCategory)) continue;
    if (selectedRoadTypes.length > 0) {
      const rType = (p.roadType || '').trim();
      const matchedRoadType = rType
        ? selectedRoadTypes.includes(rType)
        : selectedRoadTypes.includes('__NONE__');
      if (!matchedRoadType) continue;
    }
    if (criteria.statuses.length > 0 && !criteria.statuses.includes(p.status)) continue;

    if (criteria.contractors.length > 0) {
      const cName = (p.contractorName || '').trim();
      const matchedContractor = cName
        ? criteria.contractors.includes(cName)
        : criteria.contractors.includes('__NONE__');
      if (!matchedContractor) continue;
    }

    if (criteria.personnel.length > 0) {
      const selectedCanonSet = new Set(
        criteria.personnel.map(getPersonnelCanonicalKey).filter(Boolean)
      );
      const pNames = getProjectPersonnelNames(p);
      if (!pNames.some(name => selectedCanonSet.has(getPersonnelCanonicalKey(name)))) continue;
    }

    if (criteria.locationQuery.trim()) {
      const lq = criteria.locationQuery.toLowerCase().trim();
      if (!(p.location || '').toLowerCase().includes(lq)) continue;
    }

    if (!projectMatchesKeyword(p, criteria.searchQuery)) continue;

    let passedBudget = true;
    for (const b of activeBudgetRules) {
      const val =
        b.field === 'approvedBudget'
          ? p.approvedBudget || 0
          : b.field === 'refPrice'
          ? p.refPrice || 0
          : p.contractAmount || 0;
      const minVal = parseOptionalNumber(b.min);
      const maxVal = parseOptionalNumber(b.max);
      if (minVal !== null && val < minVal) {
        passedBudget = false;
        break;
      }
      if (maxVal !== null && val > maxVal) {
        passedBudget = false;
        break;
      }
    }
    if (!passedBudget) continue;

    const matchedPersonnel =
      criteria.personnel.length > 0
        ? getProjectPersonnelRoleMatches(p, criteria.personnel)
        : undefined;

    if (activeStageRules.length > 0) {
      const ruleResults = activeStageRules.map(rule => evaluateSingleStageRule(p, rule));
      const passedStages =
        criteria.stageMatchMode === 'any'
          ? ruleResults.some(r => r.matched)
          : ruleResults.every(r => r.matched);

      if (!passedStages) continue;

      const matchedItems = ruleResults.filter(r => r.matched).flatMap(r => r.items);
      totalMatchedItems += matchedItems.length;
      results.push({ project: p, matchedItems, matchedPersonnel });
    } else {
      results.push({ project: p, matchedItems: [], matchedPersonnel });
    }
  }

  return {
    results,
    activeChips,
    activeCount: activeChips.length,
    totalMatchedItems
  };
}
