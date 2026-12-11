import Swal from 'sweetalert2';
import {
  extractGoogleDriveFileId,
  trashFileInGoogleDrive
} from '../services/googleSync';

function escapeHtml(raw?: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function navigateToManualGasSection(): void {
  window.dispatchEvent(new CustomEvent('raitai:navigate-tab', { detail: 'manual' }));
}

export interface ConfirmTrashDriveOptions {
  fileName?: string;
  fileUrl?: string;
  driveFileId?: string;
  folderName?: string;
  onRemoveFromState: () => void | Promise<void>;
}

/**
 * Confirms removing an attachment and optionally moves the actual Google Drive file to Trash.
 */
export async function confirmAndTrashDriveAttachment(
  options: ConfirmTrashDriveOptions
): Promise<boolean> {
  const { fileName, fileUrl, driveFileId, folderName, onRemoveFromState } = options;
  const displayName = fileName?.trim() || 'ไฟล์แนบ';
  const resolvedDriveId = (driveFileId && driveFileId.trim()) || extractGoogleDriveFileId(fileUrl);

  if (!resolvedDriveId) {
    const confirmLocal = await Swal.fire({
      title: 'ยืนยันการลบไฟล์แนบ?',
      text: `คุณต้องการลบ "${displayName}" ออกจากรายการใช่หรือไม่`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'ยืนยันลบไฟล์',
      cancelButtonText: 'ยกเลิก'
    });

    if (!confirmLocal.isConfirmed) return false;
    await onRemoveFromState();
    await Swal.fire({
      icon: 'success',
      title: 'ลบไฟล์แนบเรียบร้อยแล้ว',
      timer: 1100,
      showConfirmButton: false
    });
    return true;
  }

  const safeName = escapeHtml(displayName);
  const safeFolder = folderName ? escapeHtml(folderName) : '';

  const decision = await Swal.fire({
    title: 'ลบไฟล์แนบและย้ายไปถังขยะ Drive?',
    html: `
      <div class="text-sm text-slate-700 space-y-2">
        <p>ต้องการจัดการไฟล์ <strong class="text-slate-900">"${safeName}"</strong> อย่างไร?</p>
        ${safeFolder ? `<p class="text-xs text-slate-500">โฟลเดอร์ Drive: <span class="font-mono font-semibold text-emerald-700">${safeFolder}</span></p>` : ''}
        <p class="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          การสั่งย้ายไปถังขยะจะนำไฟล์ใน Google Drive ลงถังขยะ (สามารถกู้คืนจากถังขยะใน Google Drive ได้ภายใน 30 วัน)
        </p>
      </div>
    `,
    icon: 'warning',
    showCancelButton: true,
    showDenyButton: true,
    confirmButtonColor: '#dc2626',
    denyButtonColor: '#475569',
    cancelButtonColor: '#94a3b8',
    confirmButtonText: 'ย้ายไปถังขยะ Drive & ลบจากระบบ',
    denyButtonText: 'ลบเฉพาะหน้าเว็บ (เก็บไฟล์ใน Drive)',
    cancelButtonText: 'ยกเลิก'
  });

  if (decision.isDismissed) return false;

  if (decision.isDenied) {
    await onRemoveFromState();
    await Swal.fire({
      icon: 'success',
      title: 'ลบรายการออกจากหน้าเว็บแล้ว',
      text: 'ไฟล์ต้นฉบับใน Google Drive ยังคงอยู่ตามเดิม',
      timer: 1300,
      showConfirmButton: false
    });
    return true;
  }

  // Confirmed: Trash in Google Drive first, then remove from state
  Swal.fire({
    title: 'กำลังย้ายไฟล์ไปถังขยะ Google Drive...',
    text: displayName,
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });

  const trashRes = await trashFileInGoogleDrive({
    fileId: resolvedDriveId,
    fileUrl,
    fileName: displayName
  });

  if (trashRes.success) {
    await onRemoveFromState();
    await Swal.fire({
      icon: 'success',
      title: 'ย้ายไฟล์ไปถังขยะ Drive เรียบร้อยแล้ว',
      text: `ย้าย "${trashRes.fileName || displayName}" ลงถังขยะ Google Drive และลบออกจากรายการแล้ว`,
      timer: 1600,
      showConfirmButton: false
    });
    return true;
  }

  if (trashRes.needsScriptUpdate) {
    const scriptChoice = await Swal.fire({
      icon: 'info',
      title: 'ต้องอัปเดตโค้ด Google Apps Script (Code.gs) ก่อน',
      html: `
        <div class="text-xs text-slate-700 space-y-2 text-left">
          <p>Google Apps Script เวอร์ชันที่ใช้งานอยู่ยังไม่มีฟังก์ชัน <code class="font-mono bg-slate-100 px-1 rounded">trashFile</code> สำหรับสั่งย้ายไฟล์ไปถังขยะใน Google Drive</p>
          <p class="text-slate-500">สามารถคัดลอกโค้ด <code class="font-mono">Code.gs</code> เวอร์ชันล่าสุดได้จากหน้า <strong>คู่มือ &amp; สรุปผลงาน</strong> แล้ว Deploy เวอร์ชันใหม่</p>
        </div>
      `,
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'ไปหน้าคู่มือเพื่อดูโค้ดล่าสุด',
      denyButtonText: 'ลบเฉพาะในหน้าเว็บไปก่อน',
      cancelButtonText: 'ปิด',
      confirmButtonColor: '#0284c7',
      denyButtonColor: '#64748b'
    });

    if (scriptChoice.isConfirmed) {
      navigateToManualGasSection();
    } else if (scriptChoice.isDenied) {
      await onRemoveFromState();
    }
    return Boolean(scriptChoice.isDenied);
  }

  const fallbackChoice = await Swal.fire({
    icon: 'error',
    title: 'ไม่สามารถย้ายไฟล์ใน Drive ไปถังขยะได้',
    text: trashRes.error || 'เกิดข้อผิดพลาดในการเชื่อมต่อ Google Drive',
    showCancelButton: true,
    confirmButtonText: 'ลบเฉพาะรายการในหน้าเว็บ',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#dc2626'
  });

  if (fallbackChoice.isConfirmed) {
    await onRemoveFromState();
    return true;
  }
  return false;
}
