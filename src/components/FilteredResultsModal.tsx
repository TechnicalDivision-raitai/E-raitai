import React, { useMemo, useState } from 'react';
import {
  X,
  Filter,
  FileSpreadsheet,
  Search,
  Eye,
  Edit,
  Paperclip,
  RotateCcw,
  Layers,
  ListChecks,
  ExternalLink,
  HardHat,
  UserCheck
} from 'lucide-react';
import { Project, UserProfile } from '../types/project';
import {
  FilterChip,
  FilteredProjectResult,
  MatchedSubItem,
  PersonnelRoleMatch
} from '../utils/advancedProjectFilter';
import { exportFilteredResultsToExcel, STATUS_LABELS } from '../utils/excelExport';
import { formatCurrency, formatThaiDate, getFirstAttachmentTab } from '../utils/thaiDate';

interface FilteredResultsModalProps {
  isOpen: boolean;
  onClose: () => void;
  results: FilteredProjectResult[];
  totalProjectsCount: number;
  activeChips: FilterChip[];
  currentUser: UserProfile;
  onEditFilters: () => void;
  onResetFilters: () => void;
  onSelectProject: (p: Project, initialTab?: number) => void;
  onOpenAttachments?: (p: Project) => void;
  onEditProject: (p: Project) => void;
}

type ResultViewMode = 'projects' | 'items';

const TONE_CLASSES: Record<NonNullable<MatchedSubItem['statusTone']>, string> = {
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  rose: 'bg-rose-50 text-rose-800 border-rose-200',
  blue: 'bg-sky-50 text-sky-800 border-sky-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200'
};

export const FilteredResultsModal: React.FC<FilteredResultsModalProps> = ({
  isOpen,
  onClose,
  results,
  totalProjectsCount,
  activeChips,
  currentUser,
  onEditFilters,
  onResetFilters,
  onSelectProject,
  onOpenAttachments,
  onEditProject
}) => {
  const [viewMode, setViewMode] = useState<ResultViewMode>('projects');
  const [innerSearch, setInnerSearch] = useState('');

  const filteredResults = useMemo(() => {
    const q = innerSearch.trim().toLowerCase();
    if (!q) return results;
    return results.filter(({ project: p, matchedItems, matchedPersonnel }) => {
      if (
        p.projectCode.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (p.contractorName || '').toLowerCase().includes(q) ||
        (p.contractNo || '').toLowerCase().includes(q) ||
        (p.budgetCategory || '').toLowerCase().includes(q) ||
        (p.roadType || '').toLowerCase().includes(q)
      ) {
        return true;
      }
      if (
        matchedPersonnel?.some(
          mp =>
            mp.name.toLowerCase().includes(q) ||
            mp.roles.some(r => r.label.toLowerCase().includes(q))
        )
      ) {
        return true;
      }
      return matchedItems.some(
        m =>
          m.stageLabel.toLowerCase().includes(q) ||
          m.title.toLowerCase().includes(q) ||
          (m.details || '').toLowerCase().includes(q) ||
          (m.statusLabel || '').toLowerCase().includes(q)
      );
    });
  }, [results, innerSearch]);

  const flattenedItems = useMemo(() => {
    const list: Array<{ project: Project; item: MatchedSubItem; matchedPersonnel?: PersonnelRoleMatch[] }> = [];
    filteredResults.forEach(({ project, matchedItems, matchedPersonnel }) => {
      matchedItems.forEach(item => {
        list.push({ project, item, matchedPersonnel });
      });
    });
    return list;
  }, [filteredResults]);

  const summary = useMemo(() => {
    let totalApproved = 0;
    let totalContract = 0;
    let totalMatchedAmount = 0;
    let totalSubItems = 0;
    let totalRoleMatches = 0;
    let hasPersonnelMatches = false;
    filteredResults.forEach(({ project: p, matchedItems, matchedPersonnel }) => {
      totalApproved += p.approvedBudget || 0;
      totalContract += p.contractAmount || 0;
      totalSubItems += matchedItems.length;
      if (matchedPersonnel && matchedPersonnel.length > 0) {
        hasPersonnelMatches = true;
        matchedPersonnel.forEach(mp => {
          totalRoleMatches += mp.roles.length;
        });
      }
      matchedItems.forEach(m => {
        if (m.amount) totalMatchedAmount += m.amount;
      });
    });
    return {
      projectCount: filteredResults.length,
      totalSubItems,
      totalRoleMatches,
      hasPersonnelMatches,
      totalApproved,
      totalContract,
      totalMatchedAmount
    };
  }, [filteredResults]);

  const handleClose = () => {
    setInnerSearch('');
    setViewMode('projects');
    onClose();
  };

  if (!isOpen) return null;

  const effectiveViewMode: ResultViewMode =
    viewMode === 'items' && flattenedItems.length === 0 ? 'projects' : viewMode;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 no-print">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-7xl max-h-[94vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-800 via-emerald-800 to-teal-800 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-700/70 rounded-xl ring-1 ring-white/15">
              <ListChecks className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold font-heading flex flex-wrap items-center gap-2">
                <span>หน้าต่างแสดงผลการกรองโครงการ</span>
                <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-xs font-bold tabular-nums">
                  พบ {summary.projectCount} / {totalProjectsCount} โครงการ
                </span>
              </h3>
              <p className="text-xs text-emerald-100/85">
                แสดงรายชื่อโครงการและรายการย่อยตามเงื่อนไขที่กำหนด พร้อมส่งออก Excel
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onEditFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-bold transition cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              <span>แก้ไขตัวกรอง</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportFilteredResultsToExcel(
                  filteredResults,
                  activeChips,
                  `ผลลัพธ์การกรองโครงการ_${new Date().toISOString().slice(0, 10)}.xlsx`
                )
              }
              disabled={filteredResults.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 disabled:cursor-not-allowed text-slate-900 text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>ส่งออก Excel</span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 rounded-xl text-emerald-100 hover:text-white hover:bg-emerald-700/60 transition cursor-pointer"
              title="ปิดหน้าต่างและล้างตัวกรอง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Active Chips + Toolbar */}
        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-600 mr-1">เงื่อนไขที่ใช้:</span>
              {activeChips.map(chip => (
                <span
                  key={chip.key}
                  className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-900"
                >
                  {chip.label}
                </span>
              ))}
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition cursor-pointer ml-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>ล้างตัวกรอง</span>
              </button>
            </div>
          )}

          {/* KPI Strip + Search + View Switcher */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-semibold text-slate-700 tabular-nums">
                โครงการ: <strong className="text-emerald-800">{summary.projectCount}</strong>
              </div>
              {summary.totalRoleMatches > 0 && (
                <div className="px-3 py-1.5 rounded-xl bg-indigo-50/70 border border-indigo-200 font-semibold text-indigo-900 tabular-nums">
                  บทบาทที่รับผิดชอบ: <strong className="text-indigo-700">{summary.totalRoleMatches} หน้าที่</strong>
                </div>
              )}
              {summary.totalSubItems > 0 && (
                <div className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-semibold text-slate-700 tabular-nums">
                  รายการย่อยที่ตรงเงื่อนไข: <strong className="text-teal-700">{summary.totalSubItems}</strong>
                </div>
              )}
              <div className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-semibold text-slate-700 tabular-nums">
                งบอนุมัติรวม: <strong className="text-slate-900">{formatCurrency(summary.totalApproved)}</strong> บ.
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-semibold text-slate-700 tabular-nums">
                วงเงินสัญญารวม: <strong className="text-emerald-800">{formatCurrency(summary.totalContract)}</strong> บ.
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {flattenedItems.length > 0 && (
                <div className="inline-flex rounded-xl bg-white p-1 border border-slate-200 text-xs">
                  <button
                    type="button"
                    onClick={() => setViewMode('projects')}
                    className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer inline-flex items-center gap-1 ${
                      effectiveViewMode === 'projects'
                        ? 'bg-emerald-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>รายโครงการ ({filteredResults.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('items')}
                    className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer inline-flex items-center gap-1 ${
                      effectiveViewMode === 'items'
                        ? 'bg-emerald-700 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    <span>แยกรายการย่อย ({flattenedItems.length})</span>
                  </button>
                </div>
              )}

              <div className="relative min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={innerSearch}
                  onChange={e => setInnerSearch(e.target.value)}
                  placeholder="กรองเพิ่มเติมในผลลัพธ์..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Table Content */}
        <div className="flex-1 overflow-auto bg-white">
          {filteredResults.length === 0 ? (
            <div className="py-16 px-4 text-center text-slate-500 flex flex-col items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                <HardHat className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold text-slate-700">ไม่พบโครงการหรือรายการที่ตรงกับเงื่อนไขตัวกรอง</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onEditFilters}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition cursor-pointer"
                >
                  ปรับเงื่อนไขตัวกรอง
                </button>
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  ล้างตัวกรอง
                </button>
              </div>
            </div>
          ) : effectiveViewMode === 'projects' ? (
            <table className="w-full text-left text-xs sm:text-sm border-separate border-spacing-0">
              <thead>
                <tr className="bg-slate-50 text-slate-700 font-bold text-xs">
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 text-center w-12">
                    ลำดับ
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 min-w-[230px]">
                    โครงการ / หมวดงบ / สถานะ
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 min-w-[180px]">
                    ผู้รับจ้าง / สัญญา / งบประมาณ
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 min-w-[290px]">
                    {summary.hasPersonnelMatches
                      ? 'บทบาทหน้าที่ในโครงการ / ข้อมูลที่ตรงเงื่อนไข'
                      : 'รายการย่อย / ข้อมูลที่ตรงเงื่อนไข'}
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 text-center w-28">
                    จัดการ
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredResults.map(({ project: p, matchedItems, matchedPersonnel }, idx) => (
                  <tr key={p.id} className="hover:bg-emerald-50/35 align-top transition-colors">
                    <td className="py-3 px-3 text-center text-slate-500 font-semibold tabular-nums">
                      {idx + 1}
                    </td>

                    <td className="py-3 px-3 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-sm bg-slate-100 text-slate-700 font-mono text-[11px] font-bold">
                          {p.projectCode}
                        </span>
                        <span className="text-[11px] font-bold text-slate-600">ปี {p.fiscalYear}</span>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold">
                          {p.budgetCategory}
                        </span>
                        {p.roadType && (
                          <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 text-[11px] font-semibold">
                            {p.roadType}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectProject(p, matchedItems[0]?.tabNumber || 1)}
                        className="text-left font-bold text-slate-900 hover:text-emerald-700 transition leading-snug cursor-pointer"
                      >
                        {p.name}
                      </button>
                      <div>
                        <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">
                          {STATUS_LABELS[p.status] || p.status}
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3 space-y-1 text-xs">
                      <div className="font-semibold text-slate-800">{p.contractorName || '-'}</div>
                      {p.contractNo && (
                        <div className="text-[11px] text-slate-500 font-mono">สัญญา: {p.contractNo}</div>
                      )}
                      <div className="text-[11px] text-slate-600 tabular-nums">
                        งบอนุมัติ: <strong>{formatCurrency(p.approvedBudget)}</strong> บ.
                      </div>
                      <div className="text-[11px] text-emerald-800 tabular-nums">
                        วงเงินสัญญา: <strong>{p.contractAmount ? `${formatCurrency(p.contractAmount)} บ.` : '-'}</strong>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      {matchedPersonnel && matchedPersonnel.length > 0 && (
                        <div className="space-y-1.5 mb-2">
                          {matchedPersonnel.map(mp => (
                            <div
                              key={mp.name}
                              className="p-2 rounded-xl border border-indigo-200/80 bg-indigo-50/45 space-y-1.5"
                            >
                              <div className="text-[11px] font-bold text-indigo-950 flex items-center gap-1.5">
                                <UserCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                <span>{mp.name}</span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {mp.roles.map((r, rIdx) => (
                                  <button
                                    key={`${mp.name}-${r.tabNumber}-${r.label}-${rIdx}`}
                                    type="button"
                                    onClick={() => onSelectProject(p, r.tabNumber)}
                                    className={`px-2 py-0.5 rounded-md border text-[11px] font-bold transition hover:brightness-95 cursor-pointer ${
                                      TONE_CLASSES[r.tone]
                                    }`}
                                    title={`คลิกเพื่อเปิดดูในแท็บ ${r.tabNumber}`}
                                  >
                                    {r.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {matchedItems.length > 0 ? (
                        <div className="space-y-1.5">
                          {matchedItems.map(item => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => onSelectProject(p, item.tabNumber)}
                              className="w-full text-left p-2 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/70 hover:border-emerald-300 transition flex flex-col gap-0.5 cursor-pointer group"
                              title={`คลิกเพื่อเปิดดูในแท็บ ${item.tabNumber}`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800">
                                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-900">
                                    {item.stageLabel}
                                  </span>
                                  <span className="text-slate-800 group-hover:text-emerald-800">{item.title}</span>
                                </span>
                                {item.statusLabel && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${
                                      TONE_CLASSES[item.statusTone || 'slate']
                                    }`}
                                  >
                                    {item.statusLabel}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                                {item.dateLabel && <span>{item.dateLabel}</span>}
                                {item.amount !== undefined && item.amount > 0 && (
                                  <span className="font-bold text-teal-800 tabular-nums">
                                    {formatCurrency(item.amount)} บาท
                                  </span>
                                )}
                                {item.details && <span className="text-slate-500 truncate max-w-xs">{item.details}</span>}
                              </div>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-600 space-y-0.5">
                          <div>ขออนุมัติ: {p.approvalRequestDate ? formatThaiDate(p.approvalRequestDate) : '-'}</div>
                          <div>
                            สัญญา: {p.startDate ? formatThaiDate(p.startDate) : '-'} –{' '}
                            {p.endDate ? formatThaiDate(p.endDate) : '-'}
                          </div>
                          <div>
                            แจ้งเข้างาน: {p.workNotices?.length || 0} ครั้ง • ส่งมอบ: {p.deliveries?.length || 0} ครั้ง • ตรวจรับ:{' '}
                            {p.inspections?.length || 0} ครั้ง
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectProject(p, matchedItems[0]?.tabNumber || 1)}
                          className="p-1.5 rounded-lg text-slate-600 hover:text-emerald-700 hover:bg-emerald-100/70 transition cursor-pointer"
                          title="ดูรายละเอียดโครงการ"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {currentUser.role === 'admin' && (
                          <button
                            type="button"
                            onClick={() => onEditProject(p)}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-100/70 transition cursor-pointer"
                            title="แก้ไขข้อมูลโครงการ"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                        )}
                        {p.attachments && p.attachments.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenAttachments
                                ? onOpenAttachments(p)
                                : onSelectProject(p, getFirstAttachmentTab(p))
                            }
                            className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-100 transition relative cursor-pointer"
                            title={`ไฟล์แนบ (${p.attachments.length} ไฟล์)`}
                          >
                            <Paperclip className="w-4 h-4" />
                            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-emerald-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                              {p.attachments.length}
                            </span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs border-separate border-spacing-0">
              <thead>
                <tr className="bg-slate-50 text-slate-700 font-bold">
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 text-center w-12">
                    ลำดับ
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 min-w-[210px]">
                    โครงการ
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 whitespace-nowrap">
                    ขั้นตอน / หมวด
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 min-w-[180px]">
                    รายการ / เลขที่หนังสือ
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 whitespace-nowrap">
                    วันที่
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 whitespace-nowrap">
                    สถานะ / ผล
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 text-right whitespace-nowrap">
                    จำนวนเงิน (บาท)
                  </th>
                  <th className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 py-3 px-3 text-center w-16">
                    เปิดดู
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {flattenedItems.map(({ project: p, item, matchedPersonnel }, idx) => (
                  <tr key={`${p.id}-${item.id}-${idx}`} className="hover:bg-emerald-50/35 transition-colors">
                    <td className="py-2.5 px-3 text-center text-slate-500 font-semibold tabular-nums">{idx + 1}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded-sm bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                          {p.projectCode}
                        </span>
                        <span className="text-[11px] text-slate-500">ปี {p.fiscalYear}</span>
                      </div>
                      <div className="font-semibold text-slate-900 line-clamp-2 mt-0.5">{p.name}</div>
                      {matchedPersonnel && matchedPersonnel.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {matchedPersonnel.map(mp =>
                            mp.roles.map((r, rIdx) => (
                              <span
                                key={`${mp.name}-${r.tabNumber}-${rIdx}`}
                                className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${TONE_CLASSES[r.tone]}`}
                              >
                                {mp.name}: {r.label}
                              </span>
                            ))
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-bold text-[11px]">
                        {item.stageLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-800">{item.title}</div>
                      {item.details && <div className="text-[11px] text-slate-500 mt-0.5">{item.details}</div>}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">{item.dateLabel || '-'}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {item.statusLabel ? (
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                            TONE_CLASSES[item.statusTone || 'slate']
                          }`}
                        >
                          {item.statusLabel}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-800 tabular-nums whitespace-nowrap">
                      {item.amount ? formatCurrency(item.amount) : '-'}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => onSelectProject(p, item.tabNumber)}
                        className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-100 transition cursor-pointer"
                        title={`เปิดดูแท็บ ${item.tabNumber}`}
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div>
            คลิกที่รายการย่อยหรือปุ่มดวงตาเพื่อเปิดดูรายละเอียดโครงการในแท็บนั้นๆ ได้ทันที
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold transition cursor-pointer"
          >
            ปิดหน้าต่างผลลัพธ์
          </button>
        </div>
      </div>
    </div>
  );
};
