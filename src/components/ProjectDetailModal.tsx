import React, { useState } from 'react';
import Swal from 'sweetalert2';
import {
  X,
  Printer,
  Edit,
  Download,
  Calendar,
  Building,
  CheckCircle2,
  Clock,
  AlertTriangle,
  HardHat,
  FileText,
  Paperclip,
  Eye,
  Coins,
  ShieldCheck,
  ChevronRight,
  ExternalLink,
  RefreshCw,
  MapPin,
  Navigation,
  Signpost,
  Image as ImageIcon,
  Compass,
  Map as MapIcon,
  Trash2
} from 'lucide-react';
import {
  hasValidCoord,
  getGoogleMapsPointUrl,
  getGoogleMapsRouteUrl,
  getArchiveImageDisplayUrl
} from './ProjectRecordsView';
import { Project, ProjectStatus, UserProfile, AttachmentFile } from '../types/project';
import {
  formatCurrency,
  formatThaiDate,
  formatThaiDateTime,
  getDaysRemaining,
  bahtText,
  getWorkNoticeAlert,
  isProjectCompletedOrDisbursed,
  DEFAULT_DELIVERY_DETAILS,
  getDeliveryContractStatus,
  hasDeliveryRecordData,
  hasWorkNoticeRecordData
} from '../utils/thaiDate';
import { STATUS_LABELS } from '../utils/excelExport';
import { ProjectArchiveAttachment } from '../types/project';
import { confirmAndTrashDriveAttachment } from '../utils/driveTrashHelper';
import { buildDriveFolderDisplayPath } from '../services/storage';
import { AllAttachmentsModal } from './AllAttachmentsModal';

interface ProjectDetailModalProps {
  project: Project | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit: (p: Project) => void;
  onUpdateProject?: (p: Project) => void;
  onOpenOnMap?: (p: Project) => void;
  currentUser: UserProfile;
  initialTab?: number;
}

const SectionAttachments: React.FC<{
  attachments?: AttachmentFile[];
  categories: AttachmentFile['category'][];
  filterFn?: (att: AttachmentFile) => boolean;
  title?: string;
  canDelete?: boolean;
  onDeleteAttachment?: (att: AttachmentFile) => void;
}> = ({ attachments, categories, filterFn, title, canDelete, onDeleteAttachment }) => {
  const filtered = (attachments || []).filter(a =>
    filterFn ? filterFn(a) : categories.includes(a.category)
  );
  if (!filtered.length) return null;

  return (
    <div className="mt-3 p-3 bg-emerald-50/70 border border-emerald-200/90 rounded-xl space-y-2 no-print">
      <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
        <span className="flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-emerald-700" />
          <span>{title || 'เอกสารแนบใน Google Drive'} ({filtered.length} ไฟล์)</span>
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {filtered.map(att => (
          <div
            key={att.id}
            className="flex items-center justify-between gap-2 p-2 bg-white rounded-lg border border-emerald-200 text-xs shadow-2xs"
          >
            <span className="truncate text-slate-800 font-medium" title={att.name}>
              {att.name}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {att.url ? (
                <a
                  href={att.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-bold shrink-0 inline-flex items-center gap-1 transition shadow-xs"
                  title="คลิกเพื่อเปิดดูไฟล์ใน Google Drive"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>เปิดไฟล์</span>
                </a>
              ) : (
                <span className="text-[10px] text-slate-400">ไม่มีลิงก์</span>
              )}
              {canDelete && onDeleteAttachment && (
                <button
                  type="button"
                  onClick={() => onDeleteAttachment(att)}
                  className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 border border-rose-200 rounded-md text-[11px] font-semibold shrink-0 inline-flex items-center gap-1 transition cursor-pointer"
                  title="ลบไฟล์ / สั่งย้ายไปถังขยะ Google Drive"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>ลบ</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ProjectDetailModal: React.FC<ProjectDetailModalProps> = ({
  project,
  isOpen,
  onClose,
  onEdit,
  onUpdateProject,
  onOpenOnMap,
  currentUser,
  initialTab = 1
}) => {
  const [activeTab, setActiveTab] = useState<number>(initialTab);
  const [showAllAttachmentsModal, setShowAllAttachmentsModal] = useState<boolean>(false);
  const [showPrintOptionsModal, setShowPrintOptionsModal] = useState<boolean>(false);
  const [selectedPrintTabs, setSelectedPrintTabs] = useState<number[]>([1, 2, 3, 4, 5, 6, 7, 8]);

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab || 1);
      setShowAllAttachmentsModal(false);
      setShowPrintOptionsModal(false);
    }
  }, [isOpen, initialTab, project?.id]);

  if (!isOpen || !project) return null;

  const canDeleteAttachments = currentUser.role === 'admin' && Boolean(onUpdateProject);

  const handleDeleteAttachment = (att: AttachmentFile) => {
    if (!onUpdateProject) return;
    void confirmAndTrashDriveAttachment({
      fileName: att.name,
      fileUrl: att.url,
      driveFileId: att.driveFileId,
      folderName:
        att.driveFolderName ||
        buildDriveFolderDisplayPath(project.fiscalYear, project.projectCode),
      onRemoveFromState: () => {
        const remaining = (project.attachments || []).filter(a => a.id !== att.id);
        const nextFileUrl =
          att.url && project.fileUrl === att.url ? remaining[0]?.url : project.fileUrl;
        const nextFileName =
          att.url && project.fileUrl === att.url ? remaining[0]?.name : project.fileName;
        onUpdateProject({
          ...project,
          attachments: remaining,
          fileUrl: nextFileUrl,
          fileName: nextFileName,
          updatedAt: new Date().toISOString()
        });
      }
    });
  };

  const handleDeleteArchiveFile = (file: ProjectArchiveAttachment) => {
    if (!onUpdateProject) return;
    void confirmAndTrashDriveAttachment({
      fileName: file.name,
      fileUrl: file.url,
      driveFileId: file.driveFileId,
      folderName:
        file.driveFolderName ||
        buildDriveFolderDisplayPath(project.fiscalYear, project.projectCode),
      onRemoveFromState: () => {
        onUpdateProject({
          ...project,
          projectRecord: {
            ...(project.projectRecord || {}),
            files: (project.projectRecord?.files || []).filter(f => f.id !== file.id),
            updatedAt: formatThaiDateTime()
          },
          updatedAt: new Date().toISOString()
        });
      }
    });
  };

  const remaining = getDaysRemaining(project.endDate);
  const isInspectedOrCompleted =
    project.status === 'inspected' ||
    project.status === 'completed' ||
    isProjectCompletedOrDisbursed(project) ||
    Boolean(project.inspections?.some(i => i.result === 'pass'));

  const tabs = [
    { id: 1, title: '1. ข้อมูลทั่วไป' },
    { id: 2, title: '2. TOR และราคากลาง' },
    { id: 3, title: '3. คำสั่งแต่งตั้งกรรมการ' },
    { id: 4, title: '4. ข้อมูลสัญญาจ้าง' },
    { id: 5, title: '5. การดำเนินงาน' },
    { id: 6, title: '6. การตรวจรับงาน' },
    { id: 7, title: '7. การจัดทำฎีกาและเบิกจ่าย' },
    { id: 8, title: '8. ข้อมูลโครงการ' }
  ];

  const handlePrint = () => {
    setShowPrintOptionsModal(true);
  };

  const togglePrintTab = (tabId: number) => {
    setSelectedPrintTabs(prev =>
      prev.includes(tabId)
        ? prev.filter(id => id !== tabId)
        : [...prev, tabId].sort((a, b) => a - b)
    );
  };

  const executePrint = () => {
    if (selectedPrintTabs.length === 0) return;
    setShowPrintOptionsModal(false);
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  const getSectionClass = (tabId: number, extra = 'space-y-3') => {
    const screenClass = activeTab === tabId ? 'block' : 'hidden';
    const printClass = selectedPrintTabs.includes(tabId) ? 'print:block' : 'print:hidden';
    return `${extra} ${screenClass} ${printClass}`;
  };

  const handleChangeStatus = () => {
    if (currentUser.role !== 'admin' || !onUpdateProject) return;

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

  const latestStatusDate =
    project.statusUpdatedAt ||
    project.ackTime ||
    (project.updatedAt ? formatThaiDateTime(project.updatedAt) : '');

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 print:static print:inset-auto print:block print:overflow-visible print:bg-white print:p-0">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200 printable-area print:max-h-none print:overflow-visible print:block print:rounded-none">
        {/* Modal Top Actions Header (hidden in print) */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 bg-gradient-to-r from-emerald-800 to-teal-800 text-white flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="p-2 bg-emerald-700/60 rounded-xl shrink-0">
              <HardHat className="w-5 h-5 text-emerald-200" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs px-2 py-0.5 rounded-sm bg-emerald-900/80 text-emerald-300 shrink-0">
                  {project.projectCode}
                </span>
                <span className="text-xs text-emerald-200 whitespace-nowrap">
                  ปีงบประมาณ พ.ศ. {project.fiscalYear}
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-bold font-heading truncate">
                {project.name}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {project.attachments && project.attachments.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAllAttachmentsModal(true)}
                className="relative w-9 h-9 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white transition inline-flex items-center justify-center shrink-0 shadow-xs cursor-pointer"
                title={`ไฟล์แนบ Drive (${project.attachments.length} รายการ) — คลิกเพื่อดูทั้งหมด`}
                aria-label={`ไฟล์แนบ Drive (${project.attachments.length})`}
              >
                <Paperclip className="w-4 h-4 text-emerald-100" />
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-white text-emerald-900 text-[10px] font-bold leading-none inline-flex items-center justify-center shadow-xs tabular-nums">
                  {project.attachments.length}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="w-9 h-9 rounded-xl bg-emerald-700/80 hover:bg-emerald-600 text-white transition inline-flex items-center justify-center shrink-0 cursor-pointer"
              title="พิมพ์เอกสารรายละเอียดโครงการ"
              aria-label="พิมพ์เอกสารรายละเอียดโครงการ"
            >
              <Printer className="w-4 h-4" />
            </button>

            {currentUser.role === 'admin' && onUpdateProject && (
              <button
                type="button"
                onClick={handleChangeStatus}
                className="w-9 h-9 rounded-xl bg-amber-500 hover:bg-amber-400 text-white transition inline-flex items-center justify-center shrink-0 shadow-xs cursor-pointer"
                title="เปลี่ยนสถานะโครงการ"
                aria-label="เปลี่ยนสถานะโครงการ"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}

            {currentUser.role === 'admin' && (
              <button
                type="button"
                onClick={() => onEdit(project)}
                className="w-9 h-9 rounded-xl bg-teal-600 hover:bg-teal-500 text-white transition inline-flex items-center justify-center shrink-0 shadow-xs cursor-pointer"
                title="แก้ไขข้อมูลโครงการ"
                aria-label="แก้ไขข้อมูลโครงการ"
              >
                <Edit className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl text-emerald-200 hover:text-white hover:bg-emerald-700/50 transition inline-flex items-center justify-center shrink-0 cursor-pointer"
              title="ปิดหน้าต่าง"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 8-Tab Navigation Bar (hidden in print) */}
        <div className="shrink-0 bg-slate-100 border-b border-slate-200 px-4 py-2 flex items-center gap-1 overflow-x-auto scrollbar-none no-print">
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 inline-flex items-center justify-center px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap leading-normal border transition-all cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-emerald-800 shadow-xs border-slate-200'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              {tab.title}
            </button>
          ))}
        </div>

        {/* Printable Official Government Header (visible when printed or in preview) */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6 print:overflow-visible print:p-0 print:space-y-5">
          {/* Official Document Banner */}
          <div className="text-center border-b-2 border-slate-800 pb-4 mb-4">
            <div className="inline-block p-1 text-slate-800 font-bold mb-1 tracking-wider uppercase text-xs">
              แบบแสดงรายละเอียดและติดตามโครงการ กองช่าง
            </div>
            <h2 className="text-xl sm:text-2xl font-bold font-heading text-slate-900">
              {project.name}
            </h2>
            <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center justify-center gap-3">
              <span>รหัสโครงการ: <strong>{project.projectCode}</strong></span>
              <span>•</span>
              <span>ปีงบประมาณ: <strong>พ.ศ. {project.fiscalYear}</strong></span>
              <span>•</span>
              <span>หมวด: <strong>{project.budgetCategory}</strong></span>
              {project.roadType && (
                <>
                  <span>•</span>
                  <span>ประเภทถนน: <strong>{project.roadType}</strong></span>
                </>
              )}
              <span>•</span>
              <span>
                สถานะ: <strong>{STATUS_LABELS[project.status] || project.status}</strong>
                {latestStatusDate && (
                  <span className="text-slate-500 ml-1.5">
                    (อัปเดตล่าสุด {latestStatusDate})
                  </span>
                )}
              </span>
            </div>
          </div>

          {/* =========================================================================
              แท็บ 1: ข้อมูลทั่วไป (หัวข้อด้านซ้าย - รายละเอียดด้านขวา)
              ========================================================================= */}
          {(activeTab === 1 || selectedPrintTabs.includes(1)) && (
            <section className={getSectionClass(1, 'space-y-3')}>
              <h4 className="text-sm font-bold text-emerald-900 font-heading bg-emerald-50 px-3 py-1.5 rounded-lg border-l-4 border-emerald-700">
                1. ข้อมูลทั่วไปของโครงการ
              </h4>
              <div className="border border-slate-300 rounded-xl overflow-hidden divide-y divide-slate-200 text-sm">
                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">ชื่อโครงการ</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2 font-medium">{project.name}</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">ปีงบประมาณ</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">พ.ศ. {project.fiscalYear}</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">หมวดงบประมาณ</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">{project.budgetCategory}</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">ประเภทถนน</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">{project.roadType || '-'}</div>
                </div>

                {project.meetingSession && (
                  <div className="grid grid-cols-1 md:grid-cols-3">
                    <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">สมัยประชุม/ครั้งที่ (กรณีเงินสะสม)</div>
                    <div className="p-2.5 text-slate-900 md:col-span-2">{project.meetingSession}</div>
                  </div>
                )}

                {project.approvalYear && (
                  <div className="grid grid-cols-1 md:grid-cols-3">
                    <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">ปี พ.ศ. มติอนุมัติ</div>
                    <div className="p-2.5 text-slate-900 md:col-span-2">พ.ศ. {project.approvalYear}</div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">งบประมาณที่ได้รับอนุมัติ</div>
                  <div className="p-2.5 text-emerald-800 font-bold md:col-span-2 text-sm">
                    {formatCurrency(project.approvedBudget)} บาท ({bahtText(project.approvedBudget)})
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">สถานที่ดำเนินโครงการ</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">{project.location || '-'}</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">รายละเอียดแบบรูปรายการ</div>
                  <div className="p-2.5 text-slate-800 md:col-span-2 whitespace-pre-wrap leading-relaxed">
                    {project.description || '-'}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">ผู้รับผิดชอบโครงการ</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">{project.responsiblePerson || '-'}</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">หมายเหตุ</div>
                  <div className="p-2.5 text-slate-600 md:col-span-2">{project.notes || '-'}</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 bg-emerald-50/30">
                  <div className="bg-emerald-50/70 font-bold text-emerald-900 p-2.5 md:col-span-1">
                    การขออนุมัติโครงการ
                  </div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">
                    {project.approvalRequestNo || project.approvalRequestDate ? (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          เลขที่หนังสือ:{' '}
                          <strong className="font-mono text-emerald-900">
                            {project.approvalRequestNo || '-'}
                          </strong>
                        </span>
                        {project.approvalRequestDate && (
                          <span className="text-slate-600">
                            ลงวันที่ {formatThaiDate(project.approvalRequestDate, 'official')}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">- ยังไม่บันทึกการขออนุมัติโครงการ -</span>
                    )}
                  </div>
                </div>
              </div>
              <SectionAttachments
                attachments={project.attachments}
                categories={['approval_request', 'other', 'project_record']}
                title="เอกสารแนบข้อมูลทั่วไปและหนังสือขออนุมัติโครงการ"
                canDelete={canDeleteAttachments}
                onDeleteAttachment={handleDeleteAttachment}
              />
            </section>
          )}

          {/* =========================================================================
              แท็บ 2: TOR และราคากลาง
              ========================================================================= */}
          {(activeTab === 2 || selectedPrintTabs.includes(2)) && (
            <section className={getSectionClass(2, 'space-y-3')}>
              <h4 className="text-sm font-bold text-emerald-900 font-heading bg-emerald-50 px-3 py-1.5 rounded-lg border-l-4 border-emerald-700">
                2. ข้อมูลการจัดทำ TOR และราคากลาง
              </h4>
              <div className="border border-slate-300 rounded-xl overflow-hidden divide-y divide-slate-200 text-sm">
                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">เลขที่คำสั่งแต่งตั้ง กก. TOR</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">{project.torOrderNo || '-'}</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">วันที่ออกคำสั่ง</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">{formatThaiDate(project.torOrderDate, 'official')}</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">ผู้จัดทำ TOR / วันที่</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">
                    {(() => {
                      const list =
                        project.torAuthors && project.torAuthors.some(a => a.name?.trim())
                          ? project.torAuthors.filter(a => a.name?.trim())
                          : (project.torAuthor || '')
                              .split(/[\n,]+/)
                              .map(part => part.trim())
                              .filter(Boolean)
                              .map((part, idx) => ({
                                id: `tor-author-view-${idx}`,
                                name: part,
                                position: ''
                              }));

                      if (list.length === 0) {
                        return project.torDate ? `(เมื่อ ${formatThaiDate(project.torDate)})` : '-';
                      }
                      if (list.length === 1) {
                        const a = list[0];
                        return (
                          <div>
                            <span className="font-medium">
                              {a.name}
                              {a.position ? ` - ${a.position}` : ''}
                            </span>
                            {project.torDate && (
                              <span className="text-slate-500 ml-1.5">
                                (เมื่อ {formatThaiDate(project.torDate)})
                              </span>
                            )}
                          </div>
                        );
                      }
                      return (
                        <div className="space-y-1">
                          <ol className="list-decimal list-inside space-y-1">
                            {list.map(a => (
                              <li key={a.id}>
                                <span className="font-semibold">{a.name}</span>
                                {a.position ? ` - ${a.position}` : ''}
                              </li>
                            ))}
                          </ol>
                          {project.torDate && (
                            <div className="text-xs text-slate-500">
                              จัดทำเมื่อ {formatThaiDate(project.torDate)}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">ราคากลางที่กำหนด</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2 font-bold text-sm">
                    {project.refPrice ? `${formatCurrency(project.refPrice)} บาท (${bahtText(project.refPrice)})` : '-'}
                    {project.refPriceDate && (
                      <span className="block text-xs font-normal text-slate-500 mt-1">
                        กำหนดเมื่อ {formatThaiDate(project.refPriceDate)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">
                    รายชื่อคณะกรรมการกำหนดราคากลาง
                  </div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">
                    {(() => {
                      const list = (project.torCommittees || []).filter(c => c?.name?.trim());
                      return list.length > 0 ? (
                        <ol className="list-decimal list-inside space-y-1">
                          {list.map(c => (
                            <li key={c.id}>
                              <span className="font-semibold">{c.name}</span>
                              {c.position ? ` - ${c.position}` : ''} ({c.role})
                            </li>
                          ))}
                        </ol>
                      ) : (
                        '- ไม่ระบุ -'
                      );
                    })()}
                  </div>
                </div>

                {project.torNotes && (
                  <div className="grid grid-cols-1 md:grid-cols-3">
                    <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">
                      หมายเหตุ TOR / ราคากลาง
                    </div>
                    <div className="p-2.5 text-slate-900 md:col-span-2 whitespace-pre-wrap">
                      {project.torNotes}
                    </div>
                  </div>
                )}
              </div>
              <SectionAttachments
                attachments={project.attachments}
                categories={['tor_order', 'tor_doc', 'ref_price', 'tor']}
                title="เอกสารแนบ TOR และราคากลาง"
                canDelete={canDeleteAttachments}
                onDeleteAttachment={handleDeleteAttachment}
              />
            </section>
          )}

          {/* =========================================================================
              แท็บ 3: คำสั่งแต่งตั้งกรรมการ
              ========================================================================= */}
          {(activeTab === 3 || selectedPrintTabs.includes(3)) && (
            <section className={getSectionClass(3, 'space-y-3')}>
              <h4 className="text-sm font-bold text-emerald-900 font-heading bg-emerald-50 px-3 py-1.5 rounded-lg border-l-4 border-emerald-700">
                3. คำสั่งควบคุมงานและตรวจรับงานจ้าง
              </h4>
              <div className="border border-slate-300 rounded-xl overflow-hidden divide-y divide-slate-200 text-sm">
                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">เลขที่คำสั่งแต่งตั้ง</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">{project.inspectOrderNo || '-'}</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">วันที่ออกคำสั่ง</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">{formatThaiDate(project.inspectOrderDate, 'official')}</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">ผู้ควบคุมงาน</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">
                    {(() => {
                      const list =
                        project.supervisors && project.supervisors.some(s => s.name?.trim())
                          ? project.supervisors.filter(s => s.name?.trim())
                          : (project.supervisorName || '')
                              .split(/[\n,]+/)
                              .map(part => part.trim())
                              .filter(Boolean)
                              .map((part, idx) => ({
                                id: `sup-view-${idx}`,
                                name: part,
                                position: ''
                              }));

                      if (list.length === 0) return '-';
                      if (list.length === 1) {
                        const s = list[0];
                        return (
                          <span className="font-medium">
                            {s.name}
                            {s.position ? ` - ${s.position}` : ''}
                          </span>
                        );
                      }
                      return (
                        <ol className="list-decimal list-inside space-y-1">
                          {list.map(s => (
                            <li key={s.id}>
                              <span className="font-semibold">{s.name}</span>
                              {s.position ? ` - ${s.position}` : ''}
                            </li>
                          ))}
                        </ol>
                      );
                    })()}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">
                    รายชื่อคณะกรรมการตรวจรับงานจ้าง
                  </div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">
                    {(() => {
                      const list = (project.inspectCommittees || []).filter(c => c?.name?.trim());
                      return list.length > 0 ? (
                        <ol className="list-decimal list-inside space-y-1">
                          {list.map(c => (
                            <li key={c.id}>
                              <span className="font-semibold">{c.name}</span>
                              {c.position ? ` - ${c.position}` : ''} ({c.role})
                            </li>
                          ))}
                        </ol>
                      ) : (
                        '- ไม่ระบุ -'
                      );
                    })()}
                  </div>
                </div>
              </div>
              <SectionAttachments
                attachments={project.attachments}
                categories={['order']}
                title="เอกสารแนบคำสั่งแต่งตั้ง"
                canDelete={canDeleteAttachments}
                onDeleteAttachment={handleDeleteAttachment}
              />
            </section>
          )}

          {/* =========================================================================
              แท็บ 4: ข้อมูลสัญญาจ้าง
              ========================================================================= */}
          {(activeTab === 4 || selectedPrintTabs.includes(4)) && (
            <section className={getSectionClass(4, 'space-y-3')}>
              <h4 className="text-sm font-bold text-emerald-900 font-heading bg-emerald-50 px-3 py-1.5 rounded-lg border-l-4 border-emerald-700">
                4. ข้อมูลสัญญาจ้าง
              </h4>
              <div className="border border-slate-300 rounded-xl overflow-hidden divide-y divide-slate-200 text-sm">
                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">เลขที่สัญญาจ้าง</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2 font-mono font-bold text-sm">
                    {project.contractNo || '-'}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">วันที่ลงนามในสัญญา</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">{formatThaiDate(project.contractDate, 'official')}</div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">วงเงินตามสัญญา</div>
                  <div className="p-2.5 text-emerald-800 font-bold text-sm md:col-span-2">
                    {project.contractAmount ? `${formatCurrency(project.contractAmount)} บาท (${bahtText(project.contractAmount)})` : '-'}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">ระยะเวลาตามสัญญา</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2">
                    เริ่มสัญญา {formatThaiDate(project.startDate)} ถึง {formatThaiDate(project.endDate)}
                    {project.endDate && !isInspectedOrCompleted && (
                      <span
                        className={`inline-block ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          remaining.isOverdue
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {remaining.label}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">ชื่อผู้รับจ้าง</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2 font-semibold">
                    {project.contractorName || '-'}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">เลขประจำตัวผู้เสียภาษี</div>
                  <div className="p-2.5 text-slate-900 md:col-span-2 font-mono">
                    {project.contractorTaxId || '-'}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3">
                  <div className="bg-slate-50 font-bold text-slate-700 p-2.5 md:col-span-1">ข้อมูลติดต่อผู้รับจ้าง</div>
                  <div className="p-2.5 text-slate-800 md:col-span-2">
                    {project.contractorContact || '-'}
                  </div>
                </div>
              </div>
              <SectionAttachments
                attachments={project.attachments}
                categories={['contract']}
                title="เอกสารแนบสัญญาจ้าง"
                canDelete={canDeleteAttachments}
                onDeleteAttachment={handleDeleteAttachment}
              />
            </section>
          )}

          {/* =========================================================================
              แท็บ 5: การดำเนินงาน (แจ้งเข้าทำงาน & ส่งมอบงาน)
              ========================================================================= */}
          {(activeTab === 5 || selectedPrintTabs.includes(5)) && (
            <section className={getSectionClass(5, 'space-y-4')}>
              <h4 className="text-sm font-bold text-emerald-900 font-heading bg-emerald-50 px-3 py-1.5 rounded-lg border-l-4 border-emerald-700">
                5. การดำเนินงานและส่งมอบงาน
              </h4>

              {/* แจ้งเข้าทำงาน */}
              <div>
                <h5 className="text-sm font-bold text-slate-700 mb-2">หนังสือแจ้งเข้าทำงาน:</h5>
                {currentUser.role === 'admin' && getWorkNoticeAlert(project).hasAlert && (
                  <div
                    className={`mb-2.5 p-3 rounded-xl border flex items-start gap-2.5 text-sm ${
                      getWorkNoticeAlert(project).isOver15Days
                        ? 'bg-rose-50 border-rose-300 text-rose-900'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <div className="font-semibold">
                      {getWorkNoticeAlert(project).fullMessage}
                    </div>
                  </div>
                )}
                {project.workNotices && project.workNotices.filter(hasWorkNoticeRecordData).length > 0 ? (
                  <table className="w-full text-sm border border-slate-300">
                    <thead className="bg-slate-100 font-semibold text-slate-700">
                      <tr>
                        <th className="p-2.5 border border-slate-300 text-left">เลขที่หนังสือ</th>
                        <th className="p-2.5 border border-slate-300 text-left">ลงวันที่</th>
                        <th className="p-2.5 border border-slate-300 text-left">เข้าทำงานจริง</th>
                        <th className="p-2.5 border border-slate-300 text-left">หมายเหตุ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {project.workNotices.filter(hasWorkNoticeRecordData).map(w => (
                        <tr key={w.id}>
                          <td className="p-2.5 border border-slate-300 font-medium">{w.bookNo || '-'}</td>
                          <td className="p-2.5 border border-slate-300">{formatThaiDate(w.bookDate)}</td>
                          <td className="p-2.5 border border-slate-300">
                            {w.actualWorkDate ? (
                              formatThaiDate(w.actualWorkDate)
                            ) : currentUser.role === 'admin' && getWorkNoticeAlert(project).hasAlert ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                                <span>{getWorkNoticeAlert(project).badgeLabel}</span>
                              </span>
                            ) : (
                              <span className="text-slate-400 italic">รอระบุวันเข้าทำงานจริง</span>
                            )}
                          </td>
                          <td className="p-2.5 border border-slate-300">{w.notes || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="text-sm text-slate-500 italic p-3 bg-slate-50 rounded-lg">
                    - ยังไม่มีการบันทึกหนังสือแจ้งเข้าทำงาน -
                  </div>
                )}
              </div>

              {/* ส่งมอบงาน */}
              <div>
                <h5 className="text-sm font-bold text-slate-700 mb-2">การส่งมอบงานแต่ละงวด:</h5>
                {project.deliveries && project.deliveries.filter(hasDeliveryRecordData).length > 0 ? (
                  <div className="space-y-2.5">
                    {/* แจ้งเตือนเฉพาะกรณีส่งมอบเกินกำหนดสัญญาเท่านั้น */}
                    {project.deliveries.filter(hasDeliveryRecordData).map(d => {
                      const delStatus = getDeliveryContractStatus(
                        d.actualDeliveryDate || d.bookDate,
                        project.endDate
                      );
                      if (!delStatus.hasComparison || delStatus.isWithinContract) return null;
                      return (
                        <div
                          key={`status-${d.id}`}
                          className="p-3 rounded-xl border flex items-start gap-2.5 text-sm bg-rose-50/90 border-rose-300 text-rose-950"
                        >
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                          <div>
                            <span className="font-bold">
                              งวดที่ {d.installment}: พ้นกำหนดระยะเวลาตามสัญญา (เกินกำหนด {delStatus.overdueDays} วัน จนถึงวันส่งมอบ)
                            </span>
                            <div className="text-xs mt-0.5 opacity-90">
                              {delStatus.detailMessage}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    <table className="w-full text-sm border border-slate-300">
                      <thead className="bg-slate-100 font-semibold text-slate-700">
                        <tr>
                          <th className="p-2.5 border border-slate-300 text-center w-16">งวดที่</th>
                          <th className="p-2.5 border border-slate-300 text-left">เลขที่หนังสือ</th>
                          <th className="p-2.5 border border-slate-300 text-left">วันที่ส่งมอบจริง</th>
                          <th className="p-2.5 border border-slate-300 text-left">รายละเอียดงานที่ส่งมอบ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {project.deliveries.filter(hasDeliveryRecordData).map(d => {
                          const delStatus = getDeliveryContractStatus(
                            d.actualDeliveryDate || d.bookDate,
                            project.endDate
                          );
                          return (
                            <tr key={d.id}>
                              <td className="p-2.5 border border-slate-300 text-center font-bold">
                                {d.installment}
                              </td>
                              <td className="p-2.5 border border-slate-300">{d.bookNo || '-'}</td>
                              <td className="p-2.5 border border-slate-300">
                                <div>{formatThaiDate(d.actualDeliveryDate || d.bookDate)}</div>
                                {delStatus.hasComparison && (
                                  <span
                                    className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-xs font-bold border ${
                                      delStatus.isWithinContract
                                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                        : 'bg-rose-100 text-rose-800 border-rose-300'
                                    }`}
                                  >
                                    {delStatus.isWithinContract ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
                                    ) : (
                                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-700" />
                                    )}
                                    <span>{delStatus.label}</span>
                                  </span>
                                )}
                              </td>
                              <td className="p-2.5 border border-slate-300">
                                {d.details || DEFAULT_DELIVERY_DETAILS}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-sm text-slate-500 italic p-3 bg-slate-50 rounded-lg">
                    - ยังไม่มีรายการส่งมอบงาน -
                  </div>
                )}
              </div>
              <SectionAttachments
                attachments={project.attachments}
                categories={['notice', 'operation', 'delivery']}
                filterFn={a =>
                  a.category === 'notice' ||
                  a.category === 'operation' ||
                  (a.category === 'delivery' &&
                    (!/ตรวจรับ|ฎีกา|เบิกจ่าย/i.test(a.name || '') || /ส่งมอบ|แจ้งเข้า/i.test(a.name || '')))
                }
                title="เอกสารแนบการดำเนินงานและส่งมอบงาน"
                canDelete={canDeleteAttachments}
                onDeleteAttachment={handleDeleteAttachment}
              />
            </section>
          )}

          {/* =========================================================================
              แท็บ 6: การตรวจรับงาน
              ========================================================================= */}
          {(activeTab === 6 || selectedPrintTabs.includes(6)) && (
            <section className={getSectionClass(6, 'space-y-3')}>
              <h4 className="text-sm font-bold text-emerald-900 font-heading bg-emerald-50 px-3 py-1.5 rounded-lg border-l-4 border-emerald-700">
                6. การตรวจรับงานจ้าง
              </h4>
              {project.inspections && project.inspections.length > 0 ? (
                <table className="w-full text-sm border border-slate-300">
                  <thead className="bg-slate-100 font-semibold text-slate-700">
                    <tr>
                      <th className="p-2.5 border border-slate-300 text-center w-16">งวดที่</th>
                      <th className="p-2.5 border border-slate-300 text-left">วันที่ตรวจรับ</th>
                      <th className="p-2.5 border border-slate-300 text-center w-40">ผลการตรวจรับ</th>
                      <th className="p-2.5 border border-slate-300 text-left">รายละเอียดผลการตรวจรับ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {project.inspections.map(i => (
                      <tr key={i.id}>
                        <td className="p-2.5 border border-slate-300 text-center font-bold">{i.installment}</td>
                        <td className="p-2.5 border border-slate-300">{formatThaiDate(i.inspectionDate)}</td>
                        <td className="p-2.5 border border-slate-300 text-center">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              i.result === 'pass'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {i.result === 'pass' ? 'ตรวจรับถูกต้อง' : 'ไม่ผ่าน/แก้ไข'}
                          </span>
                        </td>
                        <td className="p-2.5 border border-slate-300">{i.details || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="text-sm text-slate-500 italic p-3 bg-slate-50 rounded-lg">
                  - ยังไม่มีการบันทึกผลการตรวจรับงาน -
                </div>
              )}
              <SectionAttachments
                attachments={project.attachments}
                categories={['inspection']}
                filterFn={a =>
                  a.category === 'inspection' ||
                  (a.category === 'delivery' && /ตรวจรับ/i.test(a.name || ''))
                }
                title="เอกสารแนบการตรวจรับงานจ้าง"
                canDelete={canDeleteAttachments}
                onDeleteAttachment={handleDeleteAttachment}
              />
            </section>
          )}

          {/* =========================================================================
              แท็บ 7: การจัดทำฎีกาและเบิกจ่าย + ค่าตอบแทน
              ========================================================================= */}
          {(activeTab === 7 || selectedPrintTabs.includes(7)) && (
            <section className={getSectionClass(7, 'space-y-4')}>
              <h4 className="text-sm font-bold text-emerald-900 font-heading bg-emerald-50 px-3 py-1.5 rounded-lg border-l-4 border-emerald-700">
                7. การจัดทำฎีกาและการเบิกจ่ายเงินงบประมาณ
              </h4>

              {/* ฎีกาค่าจ้าง */}
              <div>
                <h5 className="text-sm font-bold text-slate-700 mb-2">รายการฎีกาเบิกจ่ายเงินค่าจ้าง:</h5>
                {project.disbursements && project.disbursements.length > 0 ? (
                  <table className="w-full text-sm border border-slate-300">
                    <thead className="bg-slate-100 font-semibold text-slate-700">
                      <tr>
                        <th className="p-2.5 border border-slate-300 text-center w-16">งวดที่</th>
                        <th className="p-2.5 border border-slate-300 text-left">เลขที่ฎีกา</th>
                        <th className="p-2.5 border border-slate-300 text-left">วันที่จัดทำ</th>
                        <th className="p-2.5 border border-slate-300 text-right">จำนวนเงิน (บาท)</th>
                        <th className="p-2.5 border border-slate-300 text-center">สถานะ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {project.disbursements.map(d => (
                        <tr key={d.id}>
                          <td className="p-2.5 border border-slate-300 text-center font-bold">{d.installment}</td>
                          <td className="p-2.5 border border-slate-300 font-medium">{d.petitionNo}</td>
                          <td className="p-2.5 border border-slate-300">{formatThaiDate(d.disbursementDate)}</td>
                          <td className="p-2.5 border border-slate-300 text-right font-bold text-slate-800 tabular-nums">
                            {formatCurrency(d.amount)}
                          </td>
                          <td className="p-2.5 border border-slate-300 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                                d.status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {d.status === 'paid' ? 'เบิกจ่ายแล้ว' : 'รอเบิกจ่าย'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="text-sm text-slate-500 italic p-3 bg-slate-50 rounded-lg">
                    - ยังไม่มีรายการฎีกาเบิกจ่ายเงินค่าจ้าง -
                  </div>
                )}
              </div>

              {/* ค่าตอบแทนกรรมการ */}
              <div>
                <h5 className="text-sm font-bold text-slate-700 mb-2">การเบิกค่าตอบแทนคณะกรรมการ:</h5>
                {project.remunerations && project.remunerations.length > 0 ? (
                  <table className="w-full text-sm border border-slate-300">
                    <thead className="bg-slate-100 font-semibold text-slate-700">
                      <tr>
                        <th className="p-2.5 border border-slate-300 text-left">รายการค่าตอบแทน</th>
                        <th className="p-2.5 border border-slate-300 text-left">ผู้รับเงิน</th>
                        <th className="p-2.5 border border-slate-300 text-right">จำนวนเงิน (บาท)</th>
                        <th className="p-2.5 border border-slate-300 text-left">เลขที่ฎีกา / หมายเหตุ</th>
                        <th className="p-2.5 border border-slate-300 text-center">สถานะ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {project.remunerations.map(r => (
                        <tr key={r.id}>
                          <td className="p-2.5 border border-slate-300 font-medium">{r.title}</td>
                          <td className="p-2.5 border border-slate-300">{r.payeeName || '-'}</td>
                          <td className="p-2.5 border border-slate-300 text-right font-bold text-slate-800 tabular-nums">
                            {r.status === 'not_eligible' ? '-' : formatCurrency(r.amount)}
                          </td>
                          <td className="p-2.5 border border-slate-300">
                            {r.status === 'not_eligible'
                              ? r.remarks
                                ? `หมายเหตุ: ${r.remarks}`
                                : '-'
                              : r.petitionNo || '-'}
                          </td>
                          <td className="p-2.5 border border-slate-300 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                                r.status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : r.status === 'not_eligible'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {r.status === 'paid'
                                ? 'เบิกแล้ว'
                                : r.status === 'not_eligible'
                                ? 'ไม่สามารถเบิกได้'
                                : 'ยังไม่เบิก'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 font-bold">
                      <tr>
                        <td colSpan={2} className="p-2.5 border border-slate-300 text-right">
                          รวมค่าตอบแทนทั้งหมด:
                        </td>
                        <td className="p-2.5 border border-slate-300 text-right text-emerald-800 tabular-nums">
                          {formatCurrency(
                            project.remunerations
                              .filter(r => r.status !== 'not_eligible')
                              .reduce((s, r) => s + (r.amount || 0), 0)
                          )}{' '}
                          บ.
                        </td>
                        <td colSpan={2} className="p-2.5 border border-slate-300" />
                      </tr>
                    </tfoot>
                  </table>
                ) : (
                  <div className="text-sm text-slate-500 italic p-3 bg-slate-50 rounded-lg">
                    - ยังไม่มีรายการเบิกค่าตอบแทนกรรมการ -
                  </div>
                )}
              </div>

              <SectionAttachments
                attachments={project.attachments}
                categories={['disbursement', 'remuneration']}
                filterFn={a =>
                  a.category === 'disbursement' ||
                  a.category === 'remuneration' ||
                  (a.category === 'delivery' && /ฎีกา|เบิกจ่าย/i.test(a.name || ''))
                }
                title="เอกสารแนบฎีกาและการเบิกจ่าย"
                canDelete={canDeleteAttachments}
                onDeleteAttachment={handleDeleteAttachment}
              />
            </section>
          )}

          {/* =========================================================================
              แท็บ 8: ข้อมูลโครงการ (พิกัดโครงการ, พิกัดป้ายโครงการ, รูปภาพแนบ)
              ========================================================================= */}
          {(activeTab === 8 || selectedPrintTabs.includes(8)) && (() => {
            const rec = project.projectRecord;
            const hasStart = hasValidCoord(rec?.startPoint);
            const hasEnd = hasValidCoord(rec?.endPoint);
            const routeUrl = getGoogleMapsRouteUrl(rec?.startPoint, rec?.endPoint);
            const startUrl = getGoogleMapsPointUrl(rec?.startPoint);
            const endUrl = getGoogleMapsPointUrl(rec?.endPoint);
            const singleCoordUrl = startUrl || endUrl;
            const hasSignboard = hasValidCoord(rec?.signboardPoint);
            const hasRoutePath = Boolean(rec?.routePath && rec.routePath.length >= 2);
            const hasAnyMapCoord = hasStart || hasEnd || hasSignboard || hasRoutePath;
            const isSingleSpot =
              (hasStart && !hasEnd && !hasRoutePath) ||
              (!hasStart && hasEnd && !hasRoutePath);
            const isBuildingCode = (project.projectCode || '').trim().startsWith('อ.');

            return (
              <section className={getSectionClass(8, 'space-y-4')}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-emerald-50 px-3.5 py-2.5 rounded-xl border-l-4 border-emerald-700">
                  <div>
                    <h4 className="text-sm font-bold text-emerald-950 font-heading flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-emerald-700" />
                      <span>8. ข้อมูลโครงการ (พิกัดโครงการ • พิกัดป้ายแสดงโครงการ • รูปภาพโครงการ)</span>
                    </h4>
                    <p className="text-[11px] text-emerald-800">
                      เปิดดูเส้นทางและพิกัดบนแผนที่สายทางในระบบก่อน และสามารถกดลิงก์นำทางไป Google Maps จริงต่อได้จากหน้าแผนที่
                    </p>
                  </div>
                </div>

                {onOpenOnMap && hasAnyMapCoord ? (
                  <div className="flex justify-start no-print">
                    <button
                      type="button"
                      onClick={() => onOpenOnMap(project)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                    >
                      <MapIcon className="w-4 h-4" />
                      <span>
                        {routeUrl || hasRoutePath
                          ? 'เปิดดูเส้นทางในแผนที่สายทาง (ในระบบ)'
                          : 'เปิดดูพิกัดในแผนที่สายทาง (ในระบบ)'}
                      </span>
                    </button>
                  </div>
                ) : routeUrl ? (
                  <div className="flex justify-start no-print">
                    <a
                      href={routeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
                    >
                      <Compass className="w-4 h-4" />
                      <span>ดูเส้นทาง จุดเริ่มต้น → จุดสิ้นสุดโครงการ บน Google Maps</span>
                    </a>
                  </div>
                ) : singleCoordUrl ? (
                  <div className="flex justify-start no-print">
                    <a
                      href={singleCoordUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
                    >
                      <Compass className="w-4 h-4" />
                      <span>เปิดดูพิกัดโครงการบน Google Maps</span>
                    </a>
                  </div>
                ) : null}

                {/* 1 & 2: พิกัดโครงการ และ พิกัดป้ายแสดงโครงการ */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* 1.1 จุดเริ่มต้นโครงการ / จุดดำเนินการหลัก */}
                  <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                        <Navigation className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          {isSingleSpot
                            ? isBuildingCode
                              ? '1.1 พิกัดก่อสร้างอาคาร/สิ่งปลูกสร้าง'
                              : '1.1 จุดดำเนินการ / ซ่อมแซมเฉพาะจุด'
                            : '1.1 จุดเริ่มต้นโครงการ'}
                        </span>
                      </span>
                      {startUrl &&
                        (onOpenOnMap ? (
                          <button
                            type="button"
                            onClick={() => onOpenOnMap(project)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition shrink-0 no-print cursor-pointer"
                          >
                            <MapIcon className="w-3 h-3" />
                            <span>ดูในแผนที่สายทาง</span>
                          </button>
                        ) : (
                          <a
                            href={startUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition shrink-0 no-print"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>เปิดดู Google Maps</span>
                          </a>
                        ))}
                    </div>
                    {hasStart ? (
                      <div className="bg-white p-3 rounded-xl border border-emerald-200 text-xs space-y-1">
                        <div className="font-mono font-semibold text-emerald-900">
                          ละติจูด: {rec!.startPoint!.lat}
                        </div>
                        <div className="font-mono font-semibold text-emerald-900">
                          ลองจิจูด: {rec!.startPoint!.lng}
                        </div>
                        {rec?.startPoint?.note && (
                          <div className="text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                            จุดสังเกต: {rec.startPoint.note}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 italic p-3 bg-white rounded-xl border border-slate-200">
                        ยังไม่ได้บันทึกพิกัดจุดเริ่มต้นโครงการ
                      </div>
                    )}
                  </div>

                  {/* 1.2 จุดสิ้นสุดโครงการ */}
                  <div className="p-4 rounded-2xl bg-rose-50/50 border border-rose-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-rose-950 flex items-center gap-1.5">
                        <Navigation className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>1.2 จุดสิ้นสุดโครงการ</span>
                      </span>
                      {endUrl &&
                        (onOpenOnMap ? (
                          <button
                            type="button"
                            onClick={() => onOpenOnMap(project)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition shrink-0 no-print cursor-pointer"
                          >
                            <MapIcon className="w-3 h-3" />
                            <span>ดูในแผนที่สายทาง</span>
                          </button>
                        ) : (
                          <a
                            href={endUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition shrink-0 no-print"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>เปิดดู Google Maps</span>
                          </a>
                        ))}
                    </div>
                    {hasEnd ? (
                      <div className="bg-white p-3 rounded-xl border border-rose-200 text-xs space-y-1">
                        <div className="font-mono font-semibold text-rose-900">
                          ละติจูด: {rec!.endPoint!.lat}
                        </div>
                        <div className="font-mono font-semibold text-rose-900">
                          ลองจิจูด: {rec!.endPoint!.lng}
                        </div>
                        {rec?.endPoint?.note && (
                          <div className="text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                            จุดสังเกต: {rec.endPoint.note}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 italic p-3 bg-white rounded-xl border border-slate-200">
                        {hasStart
                          ? 'ไม่มีจุดสิ้นสุด (งานก่อสร้าง/ซ่อมแซมเฉพาะจุด)'
                          : 'ยังไม่ได้บันทึกพิกัดจุดสิ้นสุดโครงการ'}
                      </div>
                    )}
                  </div>

                  {/* 2. พิกัดป้ายแสดงโครงการ */}
                  <div className="p-4 rounded-2xl bg-purple-50/50 border border-purple-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
                        <Signpost className="w-4 h-4 text-purple-600 shrink-0" />
                        <span>2. พิกัดป้ายแสดงโครงการ</span>
                      </span>
                      {getGoogleMapsPointUrl(rec?.signboardPoint) &&
                        (onOpenOnMap ? (
                          <button
                            type="button"
                            onClick={() => onOpenOnMap(project)}
                            className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition shrink-0 no-print cursor-pointer"
                          >
                            <MapIcon className="w-3 h-3" />
                            <span>ดูในแผนที่สายทาง</span>
                          </button>
                        ) : (
                          <a
                            href={getGoogleMapsPointUrl(rec?.signboardPoint)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition shrink-0 no-print"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>เปิดดู Google Maps</span>
                          </a>
                        ))}
                    </div>
                    {hasValidCoord(rec?.signboardPoint) ? (
                      <div className="bg-white p-3 rounded-xl border border-purple-200 text-xs space-y-1">
                        <div className="font-mono font-semibold text-purple-900">
                          ละติจูด: {rec!.signboardPoint!.lat}
                        </div>
                        <div className="font-mono font-semibold text-purple-900">
                          ลองจิจูด: {rec!.signboardPoint!.lng}
                        </div>
                        {rec?.signboardPoint?.note && (
                          <div className="text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                            จุดติดตั้ง: {rec.signboardPoint.note}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 italic p-3 bg-white rounded-xl border border-slate-200">
                        ยังไม่ได้บันทึกพิกัดป้ายแสดงโครงการ
                      </div>
                    )}
                  </div>
                </div>

              {/* 3. รูปภาพและไฟล์แนบโครงการ */}
              <div className="p-4 rounded-2xl bg-sky-50/40 border border-sky-200 space-y-3">
                <h5 className="text-xs font-bold text-sky-950 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-sky-600" />
                  <span>3. แนบไฟล์ / รูปภาพโครงการ ({project.projectRecord?.files?.length || 0} รายการ)</span>
                </h5>
                {project.projectRecord?.files && project.projectRecord.files.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {project.projectRecord.files.map(file => {
                      const imgSrc = getArchiveImageDisplayUrl(file);
                      const isImage =
                        file.type?.startsWith('image/') ||
                        Boolean(file.previewDataUrl) ||
                        /\.(jpg|jpeg|png|webp|gif)$/i.test(file.name);
                      return (
                        <div
                          key={file.id}
                          className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs flex flex-col justify-between"
                        >
                          {isImage && imgSrc ? (
                            <img src={imgSrc} alt={file.name} className="h-36 w-full object-cover" />
                          ) : (
                            <div className="h-36 bg-slate-50 flex flex-col items-center justify-center p-3 text-center">
                              <FileText className="w-7 h-7 text-slate-400 mb-1" />
                              <span className="text-xs font-semibold text-slate-700">{file.name}</span>
                            </div>
                          )}
                          <div className="p-2.5 flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-700 truncate">
                              {file.caption || file.name}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0 no-print">
                              {file.url && (
                                <a
                                  href={file.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>เปิดดู</span>
                                </a>
                              )}
                              {canDeleteAttachments && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteArchiveFile(file)}
                                  className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  title="ลบไฟล์ / สั่งย้ายไปถังขยะ Google Drive"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>ลบ</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 italic p-4 bg-white rounded-xl border border-slate-200 text-center">
                    ยังไม่มีรูปภาพหรือไฟล์แนบในแท็บบันทึกข้อมูลโครงการ
                  </div>
                )}
              </div>
            </section>
            );
          })()}

        </div>

        {/* Popup Modal: แสดงไฟล์แนบทั้งหมดของโครงการในหน้าเดียว */}
        <AllAttachmentsModal
          project={project}
          isOpen={showAllAttachmentsModal}
          onClose={() => setShowAllAttachmentsModal(false)}
          canDelete={canDeleteAttachments}
          onUpdateProject={onUpdateProject}
        />

        {/* Popup Modal: เลือกแท็บที่ต้องการพิมพ์เอกสารเป็นชุดเดียวเรียงตามลำดับ */}
        {showPrintOptionsModal && (
          <div
            className="fixed inset-0 z-[65] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 no-print"
            onClick={() => setShowPrintOptionsModal(false)}
          >
            <div
              className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
              onClick={e => e.stopPropagation()}
            >
              {/* Header */}
              <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-800 to-teal-800 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 bg-emerald-700/70 rounded-xl shrink-0">
                    <Printer className="w-4 h-4 text-emerald-200" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm sm:text-base font-bold font-heading truncate">
                      เลือกแท็บที่ต้องการพิมพ์เอกสาร
                    </h4>
                    <p className="text-[11px] text-emerald-100/90 truncate">
                      {project.projectCode} • {project.name}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPrintOptionsModal(false)}
                  className="p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-emerald-700/60 transition shrink-0 cursor-pointer"
                  title="ปิดหน้าต่าง"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                {/* Quick Preset Buttons */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedPrintTabs([1, 2, 3, 4, 5, 6, 7, 8])}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-semibold transition cursor-pointer"
                  >
                    เลือกทั้งหมด (8 แท็บ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPrintTabs([1, 2, 3, 4, 5, 6, 7])}
                    className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 text-xs font-semibold transition cursor-pointer"
                  >
                    เฉพาะขั้นตอนงาน (แท็บ 1–7)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPrintTabs([activeTab])}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-semibold transition cursor-pointer"
                  >
                    เฉพาะแท็บที่เปิดอยู่ (แท็บ {activeTab})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPrintTabs([])}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition cursor-pointer"
                  >
                    ล้างทั้งหมด
                  </button>
                </div>

                {/* Tab Checkboxes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {tabs.map(tab => {
                    const checked = selectedPrintTabs.includes(tab.id);
                    return (
                      <label
                        key={tab.id}
                        className={`flex items-center justify-between gap-2 p-3 rounded-xl border text-xs cursor-pointer transition select-none ${
                          checked
                            ? 'bg-emerald-50/80 border-emerald-400 text-emerald-950 shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePrintTab(tab.id)}
                            className="w-4 h-4 rounded-sm border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                          />
                          <span className="font-semibold truncate">{tab.title}</span>
                        </div>
                        {tab.id === activeTab && (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0">
                            เปิดดูอยู่
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>

                {/* Print Order Preview */}
                {selectedPrintTabs.length > 0 ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                    <div className="font-bold text-slate-800">
                      ลำดับการพิมพ์เอกสารชุดเดียว ({selectedPrintTabs.length} แท็บ):
                    </div>
                    <div className="text-emerald-800 font-semibold leading-relaxed">
                      {selectedPrintTabs.map(id => `แท็บ ${id}`).join(' → ')}
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-semibold">
                    กรุณาเลือกอย่างน้อย 1 แท็บเพื่อสั่งพิมพ์เอกสาร
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPrintOptionsModal(false)}
                  className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold transition cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={selectedPrintTabs.length === 0}
                  onClick={executePrint}
                  className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>สั่งพิมพ์เอกสาร ({selectedPrintTabs.length} แท็บ)</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
