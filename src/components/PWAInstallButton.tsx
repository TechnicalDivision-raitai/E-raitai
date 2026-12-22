import React, { useState } from 'react';
import { Download, Share, Smartphone, X, MoreVertical, ExternalLink } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar';
  onAfterAction?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  onAfterAction
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Hide install button once running inside an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const result = await install();
      if (result === 'accepted') {
        onAfterAction?.();
        return;
      }
      if (result === 'dismissed') {
        return;
      }
    }
    setShowGuideModal(true);
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full flex items-center justify-center space-x-2 py-2 px-3 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-50 border border-emerald-300/35 text-xs font-semibold transition cursor-pointer"
          title="ติดตั้งแอปพลิเคชันลงหน้าจอหลัก"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>ติดตั้งแอป</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="whitespace-nowrap shrink-0 flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 transition active:scale-95 cursor-pointer"
          title="ติดตั้งแอปพลิเคชันลงหน้าจอหลัก (PWA)"
        >
          <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-700 shrink-0" />
          <span className="hidden sm:inline">ติดตั้งแอป</span>
          <span className="sm:hidden">ติดตั้ง</span>
        </button>
      )}

      {showGuideModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-left"
            onClick={e => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-emerald-700 to-teal-700 px-5 py-4 flex items-center justify-between text-white">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold font-heading">ติดตั้งแอปลงหน้าจอหลัก</h3>
                  <p className="text-[11px] text-emerald-100">
                    งานช่างไร่ใต้ • ใช้งานเสมือนแอปพลิเคชัน
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1 rounded-lg text-emerald-100 hover:text-white hover:bg-white/10 transition"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              {isIOS ? (
                <div className="space-y-3">
                  <p className="text-slate-600 leading-relaxed">
                    สำหรับอุปกรณ์ <strong>iPhone / iPad (Safari)</strong> สามารถเพิ่มแอปไว้ที่หน้าจอโฮมได้ดังนี้:
                  </p>
                  <ol className="space-y-2.5">
                    <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        1
                      </span>
                      <span className="leading-relaxed">
                        เปิดหน้านี้ในเบราว์เซอร์ <strong>Safari</strong> แล้วแตะปุ่ม{' '}
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 font-semibold">
                          <Share className="w-3 h-3" /> แชร์ (Share)
                        </span>{' '}
                        ที่แถบเครื่องมือ
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        2
                      </span>
                      <span className="leading-relaxed">
                        เลื่อนลงแล้วเลือก <strong>&ldquo;เพิ่มไปยังหน้าจอโฮม&rdquo;</strong>{' '}
                        (Add to Home Screen) แล้วกด <strong>เพิ่ม</strong>
                      </span>
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-slate-600 leading-relaxed">
                    หากเบราว์เซอร์ยังไม่แสดงหน้าต่างติดตั้งอัตโนมัติ สามารถติดตั้งแอปได้จากเมนูของเบราว์เซอร์:
                  </p>
                  <ol className="space-y-2.5">
                    <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        1
                      </span>
                      <span className="leading-relaxed">
                        เปิดแอปผ่าน URL โดยตรงใน Chrome หรือ Edge (ไม่ใช่หน้าต่างพรีวิวแบบฝัง)
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        2
                      </span>
                      <span className="leading-relaxed">
                        บนมือถือ Android แตะเมนู{' '}
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-semibold">
                          <MoreVertical className="w-3 h-3" />
                        </span>{' '}
                        แล้วเลือก <strong>&ldquo;ติดตั้งแอป&rdquo;</strong> หรือ{' '}
                        <strong>&ldquo;เพิ่มลงในหน้าจอหลัก&rdquo;</strong>
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        3
                      </span>
                      <span className="leading-relaxed">
                        บนคอมพิวเตอร์ คลิกไอคอน{' '}
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                          <ExternalLink className="w-3 h-3" /> ติดตั้ง
                        </span>{' '}
                        ที่มุมขวาของแถบที่อยู่ (Address Bar)
                      </span>
                    </li>
                  </ol>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition cursor-pointer"
              >
                รับทราบ
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
