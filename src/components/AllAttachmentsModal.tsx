import React from 'react';
import { X, Paperclip, ExternalLink, Trash2, Image as ImageIcon } from 'lucide-react';
import { AttachmentFile, Project, ProjectArchiveAttachment } from '../types/project';
import { formatThaiDate, formatThaiDateTime } from '../utils/thaiDate';
import { confirmAndTrashDriveAttachment } from '../utils/driveTrashHelper';
import { buildDriveFolderDisplayPath } from '../services/storage';

interface AllAttachmentsModalProps {
  project: Project | null;
  isOpen: boolean;
  onClose: () => void;
  canDelete?: boolean;
  onUpdateProject?: (updated: Project) => void;
}

const CATEGORY_ORDER: AttachmentFile['category'][] = [
  'approval_request',
  'tor_order',
  'tor_doc',
  'ref_price',
  'tor',
  'order',
  'contract',
  'notice',
  'operation',
  'delivery',
  'inspection',
  'disbursement',
  'remuneration',
  'project_record',
  'other'
];

const CATEGORY_LABELS: Record<AttachmentFile['category'], string> = {
  approval_request: '1. ขออนุมัติโครงการ',
  tor_order: '2.1 คำสั่งแต่งตั้ง กก. TOR/ราคากลาง',
  tor_doc: '2.2 เอกสารการจัดทำ TOR',
  ref_price: '2.3 เอกสารกำหนดราคากลาง',
  tor: '2. TOR / ราคากลาง (รวม)',
  order: '3. คำสั่งควบคุมงาน/ตรวจรับ',
  contract: '4. สัญญาจ้างและแบบแปลน',
  notice: '5. หนังสือแจ้งเข้าทำงาน',
  operation: '5. การดำเนินงาน (ระหว่างทำงาน)',
  delivery: '5. หนังสือส่งมอบงาน',
  inspection: '6. รายงานผลตรวจรับงาน',
  disbursement: '7. ฎีกาเบิกจ่ายเงิน',
  remuneration: '7. เบิกค่าตอบแทนกรรมการ',
  project_record: '8. บันทึกข้อมูลโครงการ',
  other: 'เอกสารทั่วไป'
};

function resolveEffectiveCategory(att: AttachmentFile): AttachmentFile['category'] {
  if (att.category === 'delivery') {
    if (/ตรวจรับ/i.test(att.name || '')) return 'inspection';
    if (/ฎีกา|เบิกจ่าย/i.test(att.name || '')) return 'disbursement';
  }
  return att.category;
}

export const AllAttachmentsModal: React.FC<AllAttachmentsModalProps> = ({
  project,
  isOpen,
  onClose,
  canDelete = false,
  onUpdateProject
}) => {
  if (!isOpen || !project) return null;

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

  const sortedAttachments = [...(project.attachments || [])].sort((a, b) => {
    const idxA = CATEGORY_ORDER.indexOf(resolveEffectiveCategory(a));
    const idxB = CATEGORY_ORDER.indexOf(resolveEffectiveCategory(b));
    return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
  });

  const archiveFiles = project.projectRecord?.files || [];

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 no-print"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        {/* Popup Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-800 to-teal-800 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-emerald-700/70 rounded-xl shrink-0">
              <Paperclip className="w-4 h-4 text-emerald-200" />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm sm:text-base font-bold font-heading truncate">
                ไฟล์แนบทั้งหมด ({project.attachments?.length || 0} ไฟล์)
              </h4>
              <p className="text-[11px] text-emerald-100/90 truncate">
                {project.projectCode} • {project.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-emerald-700/60 transition shrink-0 cursor-pointer"
            title="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Popup Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {sortedAttachments.length > 0 ? (
            <div className="space-y-2">
              {sortedAttachments.map((att, idx) => {
                const effectiveCat = resolveEffectiveCategory(att);
                const catLabel = CATEGORY_LABELS[effectiveCat] || 'เอกสารแนบ';
                return (
                  <div
                    key={att.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 bg-slate-50 hover:bg-emerald-50/50 rounded-xl border border-slate-200 transition"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                          {idx + 1}.
                        </span>
                        <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-200 text-[10px] font-bold">
                          {catLabel}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {att.size > 0
                            ? `${(att.size / 1024).toFixed(1)} KB`
                            : 'ลิงก์ Google Drive'}
                          {att.uploadDate ? ` • ${formatThaiDate(att.uploadDate)}` : ''}
                        </span>
                      </div>
                      <div
                        className="text-sm font-semibold text-slate-800 break-words"
                        title={att.name}
                      >
                        {att.name}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {att.url ? (
                        <a
                          href={att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition shadow-xs"
                          title="คลิกเพื่อเปิดดูไฟล์ใน Google Drive"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>เปิดไฟล์</span>
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400 px-2">ไม่มีลิงก์</span>
                      )}
                      {canDelete && onUpdateProject && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAttachment(att)}
                          className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                          title="ลบไฟล์ / สั่งย้ายไปถังขยะ Google Drive"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>ลบ</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-6 text-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
              ยังไม่มีไฟล์แนบเอกสารในโครงการนี้
            </div>
          )}

          {archiveFiles.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <div className="text-xs font-bold text-sky-900 flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-sky-600" />
                <span>รูปภาพ / ไฟล์บันทึกข้อมูลโครงการ ({archiveFiles.length} รายการ)</span>
              </div>
              <div className="space-y-2">
                {archiveFiles.map((file, idx) => (
                  <div
                    key={file.id}
                    className="flex items-center justify-between gap-2.5 p-2.5 bg-sky-50/60 rounded-xl border border-sky-200 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-800 truncate">
                        {idx + 1}. {file.caption || file.name}
                      </div>
                      {file.caption && (
                        <div className="text-[11px] text-slate-500 truncate">{file.name}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {file.url && (
                        <a
                          href={file.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>เปิดไฟล์</span>
                        </a>
                      )}
                      {canDelete && onUpdateProject && (
                        <button
                          type="button"
                          onClick={() => handleDeleteArchiveFile(file)}
                          className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                          title="ลบไฟล์ / สั่งย้ายไปถังขยะ Google Drive"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>ลบ</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Popup Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold transition cursor-pointer"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>
  );
};
