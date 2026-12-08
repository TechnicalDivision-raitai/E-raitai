import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Filter,
  Search,
  Calendar,
  CheckSquare,
  RotateCcw,
  Coins,
  MapPin,
  Sparkles,
  Plus,
  Trash2,
  ChevronDown,
  Layers
} from 'lucide-react';
import { AttachmentFile, Project, ProjectStatus } from '../types/project';
import {
  AdvancedProjectFilterCriteria,
  ATTACHMENT_CATEGORY_LABELS,
  BUDGET_FIELD_OPTIONS,
  BudgetFieldKey,
  BudgetRuleItem,
  createEmptyAdvancedFilterCriteria,
  createEmptyBudgetRule,
  createEmptyStageRule,
  evaluateAdvancedFilter,
  extractFilterOptionFacetCounts,
  StageExistence,
  StageRuleItem,
  WORKFLOW_STAGE_OPTIONS,
  WorkflowStageKey
} from '../utils/advancedProjectFilter';
import { formatThaiDate, getCurrentThaiFiscalYear } from '../utils/thaiDate';

interface AdvancedFilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: Project[];
  criteria: AdvancedProjectFilterCriteria;
  onChangeCriteria: React.Dispatch<React.SetStateAction<AdvancedProjectFilterCriteria>>;
  onApplyAndShowResults: () => void;
}

interface DropdownOption {
  value: string;
  label: string;
  count?: number;
  italic?: boolean;
}

interface ExcelMultiSelectDropdownProps {
  label: string;
  options: DropdownOption[];
  selectedValues: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
}

const ExcelMultiSelectDropdown: React.FC<ExcelMultiSelectDropdownProps> = ({
  label,
  options,
  selectedValues,
  onChange,
  placeholder = 'ทั้งหมด (คลิกเพื่อติ๊กเลือก)',
  searchable = false,
  searchPlaceholder = 'ค้นหา...'
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(opt => opt.label.toLowerCase().includes(q));
  }, [options, query]);

  const toggleVal = (val: string) => {
    onChange(selectedValues.includes(val) ? selectedValues.filter(v => v !== val) : [...selectedValues, val]);
  };

  const summaryText = useMemo(() => {
    if (selectedValues.length === 0) return placeholder;
    if (selectedValues.length === 1) {
      const found = options.find(o => o.value === selectedValues[0]);
      return found ? found.label : selectedValues[0];
    }
    return `เลือกแล้ว ${selectedValues.length} รายการ`;
  }, [selectedValues, options, placeholder]);

  const hasSelection = selectedValues.length > 0;

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-[11px] font-bold text-slate-700 mb-1">{label}</label>
      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition text-left cursor-pointer ${
          hasSelection
            ? 'bg-emerald-50/80 border-emerald-400 text-emerald-950 font-semibold'
            : 'bg-slate-50 hover:bg-white border-slate-200 text-slate-600'
        }`}
      >
        <span className="truncate">{summaryText}</span>
        <div className="flex items-center gap-1 shrink-0">
          {hasSelection && (
            <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px] font-bold tabular-nums">
              {selectedValues.length}
            </span>
          )}
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-40 bg-white rounded-2xl shadow-xl border border-slate-200 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100 text-[11px]">
            <button
              type="button"
              onClick={() => onChange(options.map(o => o.value))}
              className="text-emerald-700 font-bold hover:underline cursor-pointer"
            >
              เลือกทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-slate-500 hover:text-rose-600 font-semibold cursor-pointer"
            >
              ล้างที่เลือก
            </button>
          </div>

          {searchable && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:bg-white focus:outline-hidden"
              />
            </div>
          )}

          <div className="max-h-48 overflow-y-auto space-y-0.5 pr-0.5">
            {filteredOptions.length === 0 ? (
              <div className="py-3 text-center text-[11px] text-slate-400">ไม่พบรายการที่ค้นหา</div>
            ) : (
              filteredOptions.map(opt => {
                const checked = selectedValues.includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition ${
                      checked
                        ? 'bg-emerald-50 text-emerald-900 font-semibold'
                        : opt.italic
                        ? 'hover:bg-slate-50 text-slate-500 italic'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleVal(opt.value)}
                        className="w-3.5 h-3.5 rounded-sm border-slate-300 text-emerald-600 shrink-0"
                      />
                      <span className="truncate" title={opt.label}>
                        {opt.label}
                      </span>
                    </span>
                    {opt.count !== undefined && (
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">({opt.count})</span>
                    )}
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

function getCurrentMonthRange(): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const first = new Date(y, m, 1);
  const last = new Date(y, m + 1, 0);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { from: fmt(first), to: fmt(last) };
}

function getCurrentFiscalYearRange(): { from: string; to: string } {
  const thaiFiscalYear = getCurrentThaiFiscalYear();
  const endGreg = thaiFiscalYear - 543;
  const startGreg = endGreg - 1;
  return { from: `${startGreg}-10-01`, to: `${endGreg}-09-30` };
}

function toggleArrayItem<T>(arr: T[], item: T): T[] {
  return arr.includes(item) ? arr.filter(x => x !== item) : [...arr, item];
}

export const AdvancedFilterModal: React.FC<AdvancedFilterModalProps> = ({
  isOpen,
  onClose,
  projects,
  criteria,
  onChangeCriteria,
  onApplyAndShowResults
}) => {
  const facets = useMemo(() => extractFilterOptionFacetCounts(projects), [projects]);
  const liveEval = useMemo(() => evaluateAdvancedFilter(projects, criteria), [projects, criteria]);

  const yearOptions = useMemo<DropdownOption[]>(
    () => facets.years.map(y => ({ value: String(y.value), label: `พ.ศ. ${y.value}`, count: y.count })),
    [facets.years]
  );

  const categoryOptions = useMemo<DropdownOption[]>(
    () => facets.categories.map(c => ({ value: c.value, label: c.value, count: c.count })),
    [facets.categories]
  );

  const statusOptions = useMemo<DropdownOption[]>(
    () => facets.statuses.map(s => ({ value: s.value, label: s.label, count: s.count })),
    [facets.statuses]
  );

  const contractorOptions = useMemo<DropdownOption[]>(() => {
    const list: DropdownOption[] = [];
    if (facets.missingContractorCount > 0) {
      list.push({
        value: '__NONE__',
        label: '(ยังไม่ระบุผู้รับจ้าง)',
        count: facets.missingContractorCount,
        italic: true
      });
    }
    facets.contractors.forEach(c => {
      list.push({ value: c.value, label: c.value, count: c.count });
    });
    return list;
  }, [facets.contractors, facets.missingContractorCount]);

  const personnelOptions = useMemo<DropdownOption[]>(
    () => facets.personnel.map(p => ({ value: p.value, label: p.value, count: p.count })),
    [facets.personnel]
  );

  const ackOptions: DropdownOption[] = [
    { value: 'รอรับทราบ', label: 'รอรับทราบ' },
    { value: 'รับทราบแล้ว', label: 'รับทราบแล้ว' },
    { value: '__NONE__', label: '(ยังไม่ระบุสถานะรับทราบ)', italic: true }
  ];

  const attachmentCategoryOptions = useMemo<DropdownOption[]>(
    () =>
      (Object.keys(ATTACHMENT_CATEGORY_LABELS) as AttachmentFile['category'][]).map(cat => ({
        value: cat,
        label: ATTACHMENT_CATEGORY_LABELS[cat]
      })),
    []
  );

  if (!isOpen) return null;

  const updateStageRule = (ruleId: string, patch: Partial<StageRuleItem>) => {
    onChangeCriteria(prev => ({
      ...prev,
      stageRules: prev.stageRules.map(r => (r.id === ruleId ? { ...r, ...patch } : r))
    }));
  };

  const handleChangeStageType = (ruleId: string, newStage: WorkflowStageKey | '') => {
    onChangeCriteria(prev => ({
      ...prev,
      stageRules: prev.stageRules.map(r =>
        r.id === ruleId
          ? {
              ...r,
              stage: newStage,
              existence: 'all',
              dateFrom: '',
              dateTo: '',
              dateField: 'any',
              subFilter: 'all',
              subMulti: []
            }
          : r
      )
    }));
  };

  const addStageRule = () => {
    onChangeCriteria(prev => ({
      ...prev,
      stageRules: [...prev.stageRules, createEmptyStageRule()]
    }));
  };

  const removeStageRule = (ruleId: string) => {
    onChangeCriteria(prev => {
      if (prev.stageRules.length <= 1) {
        return { ...prev, stageRules: [createEmptyStageRule()] };
      }
      return {
        ...prev,
        stageRules: prev.stageRules.filter(r => r.id !== ruleId)
      };
    });
  };

  const updateBudgetRule = (ruleId: string, patch: Partial<BudgetRuleItem>) => {
    onChangeCriteria(prev => ({
      ...prev,
      budgetRules: prev.budgetRules.map(b => (b.id === ruleId ? { ...b, ...patch } : b))
    }));
  };

  const addBudgetRule = () => {
    onChangeCriteria(prev => ({
      ...prev,
      budgetRules: [...prev.budgetRules, createEmptyBudgetRule()]
    }));
  };

  const removeBudgetRule = (ruleId: string) => {
    onChangeCriteria(prev => {
      if (prev.budgetRules.length <= 1) {
        return { ...prev, budgetRules: [createEmptyBudgetRule()] };
      }
      return {
        ...prev,
        budgetRules: prev.budgetRules.filter(b => b.id !== ruleId)
      };
    });
  };

  const monthRange = getCurrentMonthRange();
  const fyRange = getCurrentFiscalYearRange();

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-800 via-emerald-800 to-teal-800 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-700/70 rounded-xl ring-1 ring-white/15">
              <Filter className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold font-heading">
                ตัวกรองข้อมูลโครงการขั้นสูง (Excel Filter &amp; Conditional Search)
              </h3>
              <p className="text-xs text-emerald-100/85">
                รวมเงื่อนไขทั้งหมดไว้ในหน้าเดียว ทั้งคำค้นหา ดรอปดาวน์แบบ Excel ขั้นตอนงาน ช่วงวันที่ และช่วงงบประมาณ
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-xs font-bold tabular-nums">
              ตรงเงื่อนไข: {liveEval.results.length} / {projects.length} โครงการ
              {liveEval.totalMatchedItems > 0 && ` • ${liveEval.totalMatchedItems} รายการย่อย`}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-emerald-100 hover:text-white hover:bg-emerald-700/60 transition cursor-pointer"
              title="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Unified Single-Page Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50/50 space-y-4">
          {/* 1. Keyword & Location Search */}
          <section className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 uppercase tracking-wide">
                <Search className="w-4 h-4 text-emerald-700" />
                <span>ค้นหาคำสำคัญ &amp; สถานที่ / หมู่บ้าน</span>
              </h4>
              {liveEval.activeCount > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeCriteria(createEmptyAdvancedFilterCriteria())}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>ล้างตัวกรองทั้งหมด</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  ค้นหาคำสำคัญ (รหัส, ชื่อโครงการ, เลขที่หนังสือ/สัญญา/ฎีกา, ชื่อไฟล์แนบ)
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={criteria.searchQuery}
                    onChange={e => onChangeCriteria(prev => ({ ...prev, searchQuery: e.target.value }))}
                    placeholder="เช่น คสล., อบ 74503, ฎ.2569, ชื่อผู้รับจ้าง..."
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  กรองสถานที่ / หมู่บ้าน / สายทาง
                </label>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={criteria.locationQuery}
                    onChange={e => onChangeCriteria(prev => ({ ...prev, locationQuery: e.target.value }))}
                    placeholder="เช่น หมู่ที่ 3, บ้านไร่ใต้, สายหนอง..."
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 2. Excel-Style Multi-Select Dropdowns */}
          <section className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4 text-emerald-700" />
                <span>ตัวเลือกกรองข้อมูลแบบ Excel (คลิกเพื่อติ๊กเลือกได้หลายค่า)</span>
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <ExcelMultiSelectDropdown
                label="ปีงบประมาณ (พ.ศ.)"
                options={yearOptions}
                selectedValues={criteria.fiscalYears.map(String)}
                onChange={vals =>
                  onChangeCriteria(prev => ({ ...prev, fiscalYears: vals.map(Number).filter(Boolean) }))
                }
              />

              <ExcelMultiSelectDropdown
                label="หมวดงบประมาณ"
                options={categoryOptions}
                selectedValues={criteria.categories}
                onChange={vals => onChangeCriteria(prev => ({ ...prev, categories: vals }))}
              />

              <ExcelMultiSelectDropdown
                label="สถานะโครงการ"
                options={statusOptions}
                selectedValues={criteria.statuses}
                onChange={vals => onChangeCriteria(prev => ({ ...prev, statuses: vals as ProjectStatus[] }))}
              />

              <ExcelMultiSelectDropdown
                label="ผู้รับจ้าง / คู่สัญญา"
                options={contractorOptions}
                selectedValues={criteria.contractors}
                onChange={vals => onChangeCriteria(prev => ({ ...prev, contractors: vals }))}
                searchable
                searchPlaceholder="ค้นหาชื่อผู้รับจ้าง..."
              />

              <ExcelMultiSelectDropdown
                label="ผู้รับผิดชอบ / ผู้ควบคุมงาน / คณะกรรมการ"
                options={personnelOptions}
                selectedValues={criteria.personnel}
                onChange={vals => onChangeCriteria(prev => ({ ...prev, personnel: vals }))}
                searchable
                searchPlaceholder="ค้นหารายชื่อ..."
              />

              <ExcelMultiSelectDropdown
                label="สถานะรับทราบงาน (สารบรรณ)"
                options={ackOptions}
                selectedValues={criteria.ackStatuses}
                onChange={vals =>
                  onChangeCriteria(prev => ({
                    ...prev,
                    ackStatuses: vals as Array<'รอรับทราบ' | 'รับทราบแล้ว' | '__NONE__'>
                  }))
                }
              />
            </div>
          </section>

          {/* 3. Dynamic Workflow Stage & Date Range Rules */}
          <section className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-emerald-700" />
                <span>เงื่อนไขขั้นตอนงาน &amp; ช่วงเวลา (ขออนุมัติ / แจ้งเข้า / ส่งมอบ / ตรวจรับ / ฎีกา / อื่นๆ)</span>
              </h4>

              <div className="flex flex-wrap items-center gap-2">
                {criteria.stageRules.filter(r => r.stage).length > 1 && (
                  <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onChangeCriteria(prev => ({ ...prev, stageMatchMode: 'all' }))}
                      className={`px-2 py-1 rounded-lg font-bold transition cursor-pointer ${
                        criteria.stageMatchMode === 'all'
                          ? 'bg-emerald-700 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ตรงทุกข้อ (AND)
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeCriteria(prev => ({ ...prev, stageMatchMode: 'any' }))}
                      className={`px-2 py-1 rounded-lg font-bold transition cursor-pointer ${
                        criteria.stageMatchMode === 'any'
                          ? 'bg-emerald-700 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ตรงอย่างน้อย 1 ข้อ (OR)
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={addStageRule}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มตัวเลือก</span>
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {criteria.stageRules.map((rule, idx) => {
                const isActive = Boolean(rule.stage);
                const isMissingMode = rule.existence === 'missing';
                const hideDates = !isActive || isMissingMode || rule.stage === 'projectRecord';

                return (
                  <div
                    key={rule.id}
                    className={`rounded-2xl border p-3 space-y-2.5 transition ${
                      isActive
                        ? 'bg-emerald-50/45 border-emerald-300'
                        : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    {/* Top Row: Rule index + Stage Dropdown + Existence + Remove */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-600 shrink-0">
                        <Layers className="w-3 h-3 text-emerald-600" />
                        <span>เงื่อนไขที่ {idx + 1}</span>
                      </span>

                      <select
                        value={rule.stage}
                        onChange={e => handleChangeStageType(rule.id, e.target.value as WorkflowStageKey | '')}
                        className="flex-1 min-w-[210px] bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      >
                        <option value="">-- เลือกขั้นตอนงานที่ต้องการกรอง --</option>
                        {WORKFLOW_STAGE_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      {isActive && (
                        <div className="inline-flex rounded-xl bg-white p-0.5 border border-slate-200 text-[11px] shrink-0">
                          {(
                            [
                              {
                                id: 'all',
                                label: 'ทั้งหมด'
                              },
                              {
                                id: 'has',
                                label:
                                  rule.stage === 'attachments'
                                    ? 'มีไฟล์แนบ'
                                    : rule.stage === 'projectRecord'
                                    ? 'มีพิกัด/รูป'
                                    : 'มีข้อมูลแล้ว'
                              },
                              {
                                id: 'missing',
                                label:
                                  rule.stage === 'attachments'
                                    ? 'ไม่มีไฟล์แนบ'
                                    : rule.stage === 'projectRecord'
                                    ? 'ยังไม่มีพิกัด'
                                    : 'ยังไม่มีข้อมูล'
                              }
                            ] as Array<{ id: StageExistence; label: string }>
                          ).map(opt => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateStageRule(rule.id, { existence: opt.id })}
                              className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                                rule.existence === opt.id
                                  ? opt.id === 'has'
                                    ? 'bg-emerald-600 text-white'
                                    : opt.id === 'missing'
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-slate-800 text-white'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {(criteria.stageRules.length > 1 || isActive) && (
                        <button
                          type="button"
                          onClick={() => removeStageRule(rule.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer ml-auto"
                          title={criteria.stageRules.length > 1 ? 'ลบเงื่อนไขนี้' : 'ล้างเงื่อนไขนี้'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {/* Dynamic Sub-options + Date Range based on selected stage */}
                    {isActive && (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start pt-1">
                        {/* Stage-specific extra options */}
                        {!isMissingMode &&
                          ['contract', 'workNotice', 'delivery', 'inspection', 'disbursement', 'remuneration', 'attachments'].includes(
                            rule.stage
                          ) && (
                            <div className="lg:col-span-5 space-y-1.5">
                              {rule.stage === 'contract' && (
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    อ้างอิงวันที่ของสัญญา
                                  </label>
                                  <select
                                    value={rule.dateField}
                                    onChange={e => updateStageRule(rule.id, { dateField: e.target.value })}
                                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                  >
                                    <option value="any">วันลงนาม / วันเริ่ม / วันสิ้นสุดสัญญา</option>
                                    <option value="contractDate">เฉพาะวันที่ลงนามสัญญา</option>
                                    <option value="startDate">เฉพาะวันที่เริ่มสัญญา</option>
                                    <option value="endDate">เฉพาะวันที่สิ้นสุดสัญญา</option>
                                  </select>
                                </div>
                              )}

                              {rule.stage === 'workNotice' && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      สถานะการเข้าทำงาน
                                    </label>
                                    <select
                                      value={rule.subFilter}
                                      onChange={e => updateStageRule(rule.id, { subFilter: e.target.value })}
                                      className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    >
                                      <option value="all">ทั้งหมด</option>
                                      <option value="has_actual">เข้าทำงานจริงแล้ว</option>
                                      <option value="pending_actual">แจ้งแล้ว ยังไม่เข้างานจริง</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      ช่องวันที่ที่ใช้กรอง
                                    </label>
                                    <select
                                      value={rule.dateField}
                                      onChange={e => updateStageRule(rule.id, { dateField: e.target.value })}
                                      className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    >
                                      <option value="any">วันหนังสือ หรือ วันเข้างานจริง</option>
                                      <option value="bookDate">เฉพาะวันที่หนังสือแจ้งเข้า</option>
                                      <option value="actualWorkDate">เฉพาะวันที่เข้าทำงานจริง</option>
                                    </select>
                                  </div>
                                </div>
                              )}

                              {rule.stage === 'delivery' && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      เงื่อนไขกำหนดเวลาส่งมอบ
                                    </label>
                                    <select
                                      value={rule.subFilter}
                                      onChange={e => updateStageRule(rule.id, { subFilter: e.target.value })}
                                      className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    >
                                      <option value="all">ทั้งหมด</option>
                                      <option value="on_time">ส่งมอบภายในกำหนดสัญญา</option>
                                      <option value="overdue">ส่งมอบเกินกำหนดสัญญา (ค่าปรับ)</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      ช่องวันที่ที่ใช้กรอง
                                    </label>
                                    <select
                                      value={rule.dateField}
                                      onChange={e => updateStageRule(rule.id, { dateField: e.target.value })}
                                      className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    >
                                      <option value="any">วันส่งมอบจริง หรือ วันหนังสือ</option>
                                      <option value="actualDeliveryDate">เฉพาะวันที่ส่งมอบจริง</option>
                                      <option value="bookDate">เฉพาะวันที่หนังสือส่งมอบ</option>
                                    </select>
                                  </div>
                                </div>
                              )}

                              {rule.stage === 'inspection' && (
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    ผลการตรวจรับงาน (ติ๊กเลือกได้)
                                  </label>
                                  <div className="flex flex-wrap gap-1.5">
                                    {(
                                      [
                                        { id: 'pass', label: 'ผ่าน' },
                                        { id: 'need_revision', label: 'ให้แก้ไข' },
                                        { id: 'fail', label: 'ไม่ผ่าน' }
                                      ] as const
                                    ).map(res => {
                                      const active = rule.subMulti.includes(res.id);
                                      return (
                                        <button
                                          key={res.id}
                                          type="button"
                                          onClick={() =>
                                            updateStageRule(rule.id, {
                                              subMulti: toggleArrayItem(rule.subMulti, res.id)
                                            })
                                          }
                                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                                            active
                                              ? 'bg-blue-600 text-white border-blue-600'
                                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                          }`}
                                        >
                                          {res.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {rule.stage === 'disbursement' && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      สถานะการเบิกจ่าย
                                    </label>
                                    <div className="flex flex-wrap gap-1.5">
                                      {(
                                        [
                                          { id: 'paid', label: 'จ่ายแล้ว' },
                                          { id: 'pending', label: 'รอเบิกจ่าย' }
                                        ] as const
                                      ).map(st => {
                                        const active = rule.subMulti.includes(st.id);
                                        return (
                                          <button
                                            key={st.id}
                                            type="button"
                                            onClick={() =>
                                              updateStageRule(rule.id, {
                                                subMulti: toggleArrayItem(rule.subMulti, st.id)
                                              })
                                            }
                                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                                              active
                                                ? 'bg-teal-700 text-white border-teal-700'
                                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                            }`}
                                          >
                                            {st.label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      ช่องวันที่ที่ใช้กรอง
                                    </label>
                                    <select
                                      value={rule.dateField}
                                      onChange={e => updateStageRule(rule.id, { dateField: e.target.value })}
                                      className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    >
                                      <option value="any">วันที่ฎีกา หรือ วันที่โอนเงิน</option>
                                      <option value="disbursementDate">เฉพาะวันที่ฎีกา</option>
                                      <option value="transferDate">เฉพาะวันที่โอนเงิน</option>
                                    </select>
                                  </div>
                                </div>
                              )}

                              {rule.stage === 'remuneration' && (
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    สถานะค่าตอบแทน
                                  </label>
                                  <div className="flex flex-wrap gap-1.5">
                                    {(
                                      [
                                        { id: 'paid', label: 'จ่ายแล้ว' },
                                        { id: 'pending', label: 'รอเบิก' },
                                        { id: 'not_eligible', label: 'ไม่ประสงค์เบิก' }
                                      ] as const
                                    ).map(st => {
                                      const active = rule.subMulti.includes(st.id);
                                      return (
                                        <button
                                          key={st.id}
                                          type="button"
                                          onClick={() =>
                                            updateStageRule(rule.id, {
                                              subMulti: toggleArrayItem(rule.subMulti, st.id)
                                            })
                                          }
                                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                                            active
                                              ? 'bg-amber-600 text-white border-amber-600'
                                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                          }`}
                                        >
                                          {st.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {rule.stage === 'attachments' && (
                                <ExcelMultiSelectDropdown
                                  label="หมวดเอกสารแนบ (ติ๊กเลือกได้)"
                                  options={attachmentCategoryOptions}
                                  selectedValues={rule.subMulti}
                                  onChange={vals => updateStageRule(rule.id, { subMulti: vals })}
                                  placeholder="ทุกหมวดเอกสารแนบ"
                                />
                              )}
                            </div>
                          )}

                        {/* Date Range Inputs */}
                        {!hideDates && (
                          <div
                            className={
                              ['contract', 'workNotice', 'delivery', 'inspection', 'disbursement', 'remuneration', 'attachments'].includes(
                                rule.stage
                              )
                                ? 'lg:col-span-7 space-y-1'
                                : 'lg:col-span-12 space-y-1'
                            }
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="text-[11px] font-semibold text-slate-600">
                                ช่วงวันที่ของขั้นตอนที่เลือก (เว้นว่างได้หากต้องการค้นหาทั้งหมด)
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateStageRule(rule.id, { dateFrom: monthRange.from, dateTo: monthRange.to })
                                  }
                                  className="px-2 py-0.5 rounded-md bg-white hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-slate-200 text-[10px] font-semibold transition cursor-pointer"
                                >
                                  เดือนนี้
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateStageRule(rule.id, { dateFrom: fyRange.from, dateTo: fyRange.to })
                                  }
                                  className="px-2 py-0.5 rounded-md bg-white hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-slate-200 text-[10px] font-semibold transition cursor-pointer"
                                >
                                  ปีงบฯ นี้
                                </button>
                                {(rule.dateFrom || rule.dateTo) && (
                                  <button
                                    type="button"
                                    onClick={() => updateStageRule(rule.id, { dateFrom: '', dateTo: '' })}
                                    className="px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-semibold transition cursor-pointer"
                                  >
                                    ล้างวันที่
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] text-slate-500 shrink-0">ตั้งแต่:</span>
                                  <input
                                    type="date"
                                    value={rule.dateFrom}
                                    onChange={e => updateStageRule(rule.id, { dateFrom: e.target.value })}
                                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                                  />
                                </div>
                                {rule.dateFrom && (
                                  <div className="text-[10px] text-emerald-700 font-semibold mt-0.5 pl-10">
                                    {formatThaiDate(rule.dateFrom)}
                                  </div>
                                )}
                              </div>

                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] text-slate-500 shrink-0">ถึง:</span>
                                  <input
                                    type="date"
                                    value={rule.dateTo}
                                    onChange={e => updateStageRule(rule.id, { dateTo: e.target.value })}
                                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                                  />
                                </div>
                                {rule.dateTo && (
                                  <div className="text-[10px] text-emerald-700 font-semibold mt-0.5 pl-6">
                                    {formatThaiDate(rule.dateTo)}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Budget / Amount Range Filter (Dropdown + Min-Max) */}
          <section className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-emerald-700" />
                <span>หมวดงบประมาณ / วงเงิน (เลือกประเภทวงเงินและระบุ ต่ำสุด – สูงสุด)</span>
              </h4>
              <button
                type="button"
                onClick={addBudgetRule}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200 text-[11px] font-bold transition cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>เพิ่มเงื่อนไขวงเงิน</span>
              </button>
            </div>

            <div className="space-y-2">
              {criteria.budgetRules.map(b => {
                const hasField = Boolean(b.field);
                return (
                  <div
                    key={b.id}
                    className={`rounded-xl border p-2.5 flex flex-col lg:flex-row lg:items-center gap-2 transition ${
                      hasField && (b.min || b.max)
                        ? 'bg-emerald-50/45 border-emerald-300'
                        : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    <select
                      value={b.field}
                      onChange={e =>
                        updateBudgetRule(b.id, {
                          field: e.target.value as BudgetFieldKey | ''
                        })
                      }
                      className="lg:w-72 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                    >
                      <option value="">-- เลือกประเภทงบประมาณ / วงเงิน --</option>
                      {BUDGET_FIELD_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <div
                      className={`flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2 ${
                        !hasField ? 'opacity-45 pointer-events-none' : ''
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-slate-600 shrink-0">ต่ำสุด:</span>
                        <input
                          type="number"
                          min={0}
                          value={b.min}
                          onChange={e => updateBudgetRule(b.id, { min: e.target.value })}
                          placeholder="0 (บาท)"
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-slate-600 shrink-0">สูงสุด:</span>
                        <input
                          type="number"
                          min={0}
                          value={b.max}
                          onChange={e => updateBudgetRule(b.id, { max: e.target.value })}
                          placeholder="ไม่จำกัด (บาท)"
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                        />
                      </div>
                    </div>

                    <div
                      className={`flex flex-wrap items-center gap-1 ${
                        !hasField ? 'opacity-45 pointer-events-none' : ''
                      }`}
                    >
                      {[
                        { label: '≤ 5 แสน', min: '', max: '500000' },
                        { label: '5 แสน–1 ล้าน', min: '500000', max: '1000000' },
                        { label: '> 1 ล้าน', min: '1000000', max: '' }
                      ].map(preset => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => updateBudgetRule(b.id, { min: preset.min, max: preset.max })}
                          className="px-2 py-1 rounded-lg bg-white hover:bg-emerald-50 text-slate-600 hover:text-emerald-800 border border-slate-200 text-[10px] font-semibold transition cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                      {(criteria.budgetRules.length > 1 || hasField) && (
                        <button
                          type="button"
                          onClick={() => removeBudgetRule(b.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          title="ล้าง/ลบเงื่อนไขวงเงินนี้"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Active Chips Summary */}
          {liveEval.activeChips.length > 0 && (
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3 space-y-1.5">
              <div className="text-[11px] font-bold text-emerald-900">
                เงื่อนไขที่เลือกไว้ ({liveEval.activeChips.length} เงื่อนไข):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {liveEval.activeChips.map(chip => (
                  <span
                    key={chip.key}
                    className="inline-flex items-center px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-[11px] font-semibold text-emerald-900 shadow-2xs"
                  >
                    {chip.label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            ผลการประมวลผลเบื้องต้น:{' '}
            <strong className="text-emerald-800 text-sm">{liveEval.results.length}</strong> โครงการ
            {liveEval.totalMatchedItems > 0 && (
              <>
                {' '}
                (<strong className="text-teal-700">{liveEval.totalMatchedItems}</strong> รายการย่อยที่ตรงเงื่อนไข)
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              ปิดหน้าต่าง
            </button>
            <button
              type="button"
              onClick={onApplyAndShowResults}
              className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm transition active:scale-95 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>แสดงผลลัพธ์ ({liveEval.results.length} โครงการ)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
