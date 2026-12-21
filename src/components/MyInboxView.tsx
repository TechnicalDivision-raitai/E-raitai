import React, { useState } from 'react';
import Swal from 'sweetalert2';
import {
  Inbox,
  CheckCircle2,
  Clock,
  Paperclip,
  Eye,
  Edit,
  AlertCircle,
  ArrowDownToLine
} from 'lucide-react';
import { Project, UserProfile, ProjectStatus, SarabanQueueItem } from '../types/project';
import {
  formatThaiDateTime,
  deriveProjectStatusFromData,
  getWorkNoticeAlert,
  isProjectInMyInbox
} from '../utils/thaiDate';
import { STATUS_LABELS } from '../utils/excelExport';
import { SarabanQueuePanel } from './SarabanQueuePanel';

interface MyInboxViewProps {
  projects: Project[];
  currentUser: UserProfile;
  onSelectProject: (p: Project, tab?: number) => void;
  onUpdateProject: (p: Project) => void;
  onEditProject?: (p: Project) => void;
  onOpenAttachments?: (p: Project) => void;
  sarabanQueueItems: SarabanQueueItem[];
  sarabanQueueLoading: boolean;
  sarabanNeedsScriptUpdate: boolean;
  sarabanQueueError?: string | null;
  onRefreshSarabanQueue: () => void;
  onApproveSarabanItem: (
    item: SarabanQueueItem,
    mergedProject: Project
  ) => Promise<{ success: boolean; error?: string }>;
  onRejectSarabanItem: (
    item: SarabanQueueItem,
    reason: string
  ) => Promise<{ success: boolean; error?: string }>;
  onDeleteSarabanItem: (
    item: SarabanQueueItem,
    rollbackProject?: Project
  ) => Promise<{ success: boolean; error?: string }>;
  onOpenManual?: () => void;
}

export const MyInboxView: React.FC<MyInboxViewProps> = ({
  projects,
  currentUser,
  onSelectProject,
  onUpdateProject,
  onEditProject,
  onOpenAttachments,
  sarabanQueueItems,
  sarabanQueueLoading,
  sarabanNeedsScriptUpdate,
  sarabanQueueError,
  onRefreshSarabanQueue,
  onApproveSarabanItem,
  onRejectSarabanItem,
  onDeleteSarabanItem,
  onOpenManual
}) => {
  const pendingSarabanCount = sarabanQueueItems.filter(i => i.queueStatus === 'pending').length;
  const [activeSubTab, setActiveSubTab] = useState<'inbox' | 'saraban'>(
    pendingSarabanCount > 0 ? 'saraban' : 'inbox'
  );

  // แสดงเฉพาะโครงการที่เริ่มบันทึกข้อมูลตั้งแต่แท็บ 2 (TOR/ราคากลาง) ขึ้นไป และยังไม่เสร็จสิ้น/เบิกจ่ายแล้ว หรือยกเลิก
  const myProjects = projects.filter(p => isProjectInMyInbox(p, currentUser));

  const handleAcknowledge = (project: Project) => {
    if (currentUser.role !== 'admin') {
      Swal.fire('ไม่อนุญาต', 'สิทธิ์เจ้าหน้าที่ (Staff) ไม่สามารถกดรับทราบงานได้', 'warning');
      return;
    }

    const ackTimeStr = formatThaiDateTime();
    const derived = deriveProjectStatusFromData(project);
    const nextStatus: ProjectStatus =
      project.status === 'not_started'
        ? derived !== 'not_started'
          ? derived
          : 'procurement_tor'
        : project.status;

    const updated: Project = {
      ...project,
      ackStatus: 'รับทราบแล้ว',
      ackTime: ackTimeStr,
      statusUpdatedAt: ackTimeStr,
      status: nextStatus,
      updatedAt: new Date().toISOString()
    };

    onUpdateProject(updated);
  };

  const handleUpdateStatus = (project: Project) => {
    Swal.fire({
      title: 'เปลี่ยนสถานะการดำเนินงานโครงการ',
      input: 'select',
      inputOptions: {
        not_started: STATUS_LABELS.not_started,
        procurement_tor: STATUS_LABELS.procurement_tor,
        procurement_sourcing: STATUS_LABELS.procurement_sourcing,
        contracted: STATUS_LABELS.contracted,
        in_progress: STATUS_LABELS.in_progress,
        delivered: STATUS_LABELS.delivered,
        inspected: STATUS_LABELS.inspected,
        completed: STATUS_LABELS.completed,
        overdue: STATUS_LABELS.overdue,
        cancelled: STATUS_LABELS.cancelled
      },
      inputValue: project.status,
      showCancelButton: true,
      confirmButtonText: 'บันทึกสถานะ',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#059669'
    }).then(result => {
      if (result.isConfirmed && result.value) {
        const nowStr = formatThaiDateTime();
        const updated: Project = {
          ...project,
          status: result.value as ProjectStatus,
          statusUpdatedAt: nowStr,
          updatedAt: new Date().toISOString()
        };
        onUpdateProject(updated);

        Swal.fire({
          icon: 'success',
          title: 'อัปเดตสถานะสำเร็จ',
          text: `เปลี่ยนสถานะเป็น "${STATUS_LABELS[result.value]}" เรียบร้อยแล้ว (${nowStr})`,
          timer: 1500,
          showConfirmButton: false
        });
      }
    });
  };

  const getStatusBadgeClasses = (status: ProjectStatus) => {
    switch (status) {
      case 'completed':
        return 'bg-teal-50 text-teal-800 border-2 border-teal-400 shadow-[0_0_10px_rgba(45,212,191,0.45)]';
      case 'in_progress':
        return 'bg-emerald-50 text-emerald-800 border-2 border-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.45)]';
      case 'delivered':
        return 'bg-purple-50 text-purple-800 border-2 border-purple-400 shadow-[0_0_10px_rgba(192,132,252,0.45)]';
      case 'inspected':
        return 'bg-indigo-50 text-indigo-800 border-2 border-indigo-400 shadow-[0_0_10px_rgba(129,140,248,0.45)]';
      case 'overdue':
        return 'bg-rose-50 text-rose-800 border-2 border-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.45)]';
      case 'procurement_tor':
        return 'bg-amber-50 text-amber-900 border-2 border-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.45)]';
      case 'procurement_sourcing':
        return 'bg-sky-50 text-sky-900 border-2 border-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.45)]';
      case 'contracted':
        return 'bg-blue-50 text-blue-800 border-2 border-blue-400 shadow-[0_0_10px_rgba(96,165,250,0.45)]';
      case 'cancelled':
        return 'bg-slate-100 text-slate-600 border-2 border-slate-400 line-through';
      default:
        return 'bg-slate-50 text-slate-700 border-2 border-slate-300 shadow-[0_0_8px_rgba(148,163,184,0.35)]';
    }
  };

  const getBudgetCategoryBadgeClass = (category?: string): string => {
    const normalized = (category || '').trim();
    if (normalized.includes('งบประมาณรายจ่าย') || normalized.includes('ข้อบัญญัติ')) {
      return 'bg-sky-50 text-sky-800 border-sky-300';
    }
    if (normalized.includes('เงินสะสม')) {
      return 'bg-amber-50 text-amber-800 border-amber-300';
    }
    if (normalized.includes('อุดหนุนเฉพาะกิจ') || normalized.includes('เฉพาะกิจ')) {
      return 'bg-violet-50 text-violet-800 border-violet-300';
    }
    if (normalized.includes('อุดหนุนทั่วไป') || normalized.includes('อุดหนุน')) {
      return 'bg-teal-50 text-teal-800 border-teal-300';
    }
    if (!normalized) {
      return 'bg-slate-50 text-slate-600 border-slate-300';
    }
    const fallbackPalettes = [
      'bg-indigo-50 text-indigo-800 border-indigo-300',
      'bg-rose-50 text-rose-800 border-rose-300',
      'bg-cyan-50 text-cyan-800 border-cyan-300',
      'bg-orange-50 text-orange-800 border-orange-300'
    ];
    let hash = 0;
    for (let i = 0; i < normalized.length; i += 1) {
      hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
    }
    return fallbackPalettes[hash % fallbackPalettes.length];
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div>
            <h2 className="text-lg font-bold text-gray-800 font-heading flex items-center gap-2">
              <Inbox className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>กล่องงานของฉัน (My Inbox)</span>
            </h2>
          </div>

          {/* Segmented Tab Switcher */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveSubTab('inbox')}
              className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeSubTab === 'inbox'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              โครงการที่ดูแล ({myProjects.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('saraban')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeSubTab === 'saraban'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-600" />
              <span>คิวรับจากสารบรรณ ({pendingSarabanCount})</span>
            </button>
          </div>
        </div>

        {/* Prompt Banner when pending Saraban items exist while viewing inbox tab */}
        {activeSubTab === 'inbox' && pendingSarabanCount > 0 && (
          <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-emerald-900">
              <ArrowDownToLine className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="tabular-nums">
                มีเอกสารส่งมาจากระบบสารบรรณรอตรวจสอบรับเข้าโครงการจำนวน{' '}
                <strong>{pendingSarabanCount} รายการ</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveSubTab('saraban')}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition whitespace-nowrap shrink-0"
            >
              ตรวจสอบคิวสารบรรณ
            </button>
          </div>
        )}

        {activeSubTab === 'saraban' ? (
          <SarabanQueuePanel
            projects={projects}
            queueItems={sarabanQueueItems}
            isLoading={sarabanQueueLoading}
            needsScriptUpdate={sarabanNeedsScriptUpdate}
            errorMessage={sarabanQueueError}
            currentUser={currentUser}
            onRefreshQueue={onRefreshSarabanQueue}
            onOpenManual={onOpenManual}
            onApproveItem={onApproveSarabanItem}
            onRejectItem={onRejectSarabanItem}
            onDeleteItem={onDeleteSarabanItem}
            onSelectProject={onSelectProject}
          />
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-gray-50 text-gray-500 uppercase font-semibold border-b border-gray-200">
              <tr>
                <th className="p-3">รหัสโครงการ</th>
                <th className="p-3">หมวดงบประมาณ</th>
                <th className="p-3">ชื่อโครงการ / สถานที่</th>
                <th className="p-3">เลขที่สัญญาจ้าง / ผู้รับผิดชอบ</th>
                <th className="p-3 text-center">สถานะโครงการ / รับทราบ</th>
                <th className="p-3 text-center">การกระทำ</th>
                <th className="p-3 text-center">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {myProjects.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-gray-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                      <p className="text-sm font-medium">ไม่มีงานหรือโครงการค้างดำเนินการในกล่องงานขณะนี้</p>
                      <p className="text-xs text-gray-400">
                        โครงการที่บันทึกเฉพาะหมวดที่ 1 (ข้อมูลทั่วไป) จะอยู่ในทะเบียนโครงการ และจะเข้ากล่องงานอัตโนมัติเมื่อเริ่มบันทึกข้อมูลหมวดที่ 2 (TOR/ราคากลาง)
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                myProjects.map(p => {
                  const isAcked = p.ackStatus === 'รับทราบแล้ว';
                  const workNoticeAlert = getWorkNoticeAlert(p);
                  const latestStatusTime =
                    p.statusUpdatedAt ||
                    p.ackTime ||
                    (p.updatedAt ? formatThaiDateTime(p.updatedAt) : 'รับทราบแล้ว');

                  return (
                    <tr key={p.id} className="hover:bg-gray-50 transition">
                      <td className="p-3 font-bold text-emerald-700 whitespace-nowrap font-mono">
                        {p.projectCode}
                        <span className="block text-[10px] text-gray-400">ปี {p.fiscalYear}</span>
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getBudgetCategoryBadgeClass(
                            p.budgetCategory
                          )}`}
                        >
                          {p.budgetCategory || 'ไม่ระบุหมวดงบ'}
                        </span>
                        {p.meetingSession && (
                          <div
                            className="text-[10px] text-slate-400 mt-0.5 truncate max-w-36"
                            title={p.meetingSession}
                          >
                            {p.meetingSession}
                          </div>
                        )}
                      </td>

                      <td className="p-3 max-w-xs">
                        <button
                          onClick={() => onSelectProject(p)}
                          className="font-medium text-gray-800 hover:text-emerald-700 text-left line-clamp-2"
                        >
                          {p.name}
                        </button>
                        <div className="text-[10px] text-gray-400 truncate mt-0.5">{p.location}</div>
                        {workNoticeAlert.hasAlert && (
                          <button
                            type="button"
                            onClick={() => onSelectProject(p, 5)}
                            className={`mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border text-left transition ${
                              workNoticeAlert.isOver15Days
                                ? 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                                : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                            }`}
                            title={workNoticeAlert.fullMessage}
                          >
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            <span>{workNoticeAlert.badgeLabel}</span>
                          </button>
                        )}
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        <div
                          className={`text-xs font-mono tabular-nums ${
                            p.contractNo?.trim()
                              ? 'font-semibold text-slate-800'
                              : 'text-slate-400'
                          }`}
                          title={
                            p.contractNo?.trim()
                              ? `เลขที่สัญญาจ้าง: ${p.contractNo.trim()}`
                              : 'ยังไม่มีเลขที่สัญญาจ้าง'
                          }
                        >
                          {p.contractNo?.trim() || '-'}
                        </div>
                        <div className="text-[11px] text-gray-500 mt-0.5">
                          {p.responsiblePerson || p.supervisorName || '-'}
                        </div>
                      </td>

                      {/* คอลัมน์รวม: สถานะโครงการ (บน) + ปุ่มกดรับทราบงาน / วันที่อัปเดตสถานะล่าสุด (ล่าง) */}
                      <td className="p-3 text-center whitespace-nowrap">
                        <div className="flex flex-col items-center justify-center gap-1.5">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold ${getStatusBadgeClasses(
                              p.status
                            )}`}
                          >
                            {STATUS_LABELS[p.status] || p.status}
                          </span>

                          {isAcked ? (
                            <span
                              className="inline-flex items-center gap-1 text-emerald-700 text-[10px] font-semibold bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200"
                              title="วันเวลาที่รับทราบ / เปลี่ยนสถานะล่าสุด"
                            >
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>{latestStatusTime}</span>
                            </span>
                          ) : (
                            <div className="flex flex-col items-center gap-1">
                              {currentUser.role === 'admin' ? (
                                <button
                                  onClick={() => handleAcknowledge(p)}
                                  className="bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold px-3 py-1 rounded-lg transition active:scale-95 shadow-xs"
                                >
                                  กดรับทราบงาน
                                </button>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                  รอรับทราบ
                                </span>
                              )}
                              {p.statusUpdatedAt && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                  <Clock className="w-2.5 h-2.5 shrink-0" />
                                  <span>{p.statusUpdatedAt}</span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* การกระทำ (ซ่อนปุ่มเปลี่ยนสถานะในสิทธิ์ staff ตามข้อ 7) */}
                      <td className="p-3 text-center whitespace-nowrap">
                        {currentUser.role === 'admin' ? (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(p)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-2.5 py-1 rounded-lg transition font-medium"
                            title="เปลี่ยนสถานะการดำเนินงาน"
                          >
                            เปลี่ยนสถานะ
                          </button>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>

                      {/* จัดการ (ดูรายละเอียด / แก้ไข / ไฟล์แนบ) */}
                      <td className="p-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSelectProject(p)}
                            className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-100/60 rounded-lg transition"
                            title="ดูรายละเอียดโครงการ"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {currentUser.role === 'admin' && onEditProject && (
                            <button
                              type="button"
                              onClick={() => onEditProject(p)}
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-100/60 rounded-lg transition"
                              title="แก้ไขข้อมูลโครงการ"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          )}
                          {p.attachments && p.attachments.length > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenAttachments ? onOpenAttachments(p) : onSelectProject(p)
                              }
                              className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded-lg transition relative"
                              title={`เปิดดูไฟล์แนบทั้งหมดใน Google Drive (${p.attachments.length} ไฟล์)`}
                            >
                              <Paperclip className="w-4 h-4" />
                              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-emerald-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center shadow-xs tabular-nums">
                                {p.attachments.length}
                              </span>
                            </button>
                          ) : p.fileUrl ? (
                            <a
                              href={p.fileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded-lg transition relative inline-flex items-center justify-center"
                              title="เปิดดูไฟล์แนบใน Google Drive (1 ไฟล์)"
                            >
                              <Paperclip className="w-4 h-4" />
                              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-emerald-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center shadow-xs tabular-nums">
                                1
                              </span>
                            </a>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        )}
      </div>
    </div>
  );
};
