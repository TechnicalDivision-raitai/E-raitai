import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Users,
  Sparkles,
  CheckCircle2,
  Search,
  ArrowRight,
  AlertTriangle,
  Wand2
} from 'lucide-react';
import { Project } from '../types/project';
import {
  cleanPersonnelDisplay,
  extractPersonnelInventory,
  PersonnelMergeSuggestionGroup
} from '../utils/personnelMerge';

interface PersonnelMergeModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: Project[];
  onMergePersonnelNames: (
    sourceRawNames: string[],
    targetStandardName: string
  ) => { updatedProjectsCount: number; updatedFieldsCount: number };
}

export const PersonnelMergeModal: React.FC<PersonnelMergeModalProps> = ({
  isOpen,
  onClose,
  projects,
  onMergePersonnelNames
}) => {
  const inventory = useMemo(() => extractPersonnelInventory(projects), [projects]);

  const [groupTargets, setGroupTargets] = useState<Record<string, string>>({});
  const [manualQuery, setManualQuery] = useState('');
  const [selectedRawNames, setSelectedRawNames] = useState<string[]>([]);
  const [manualTargetName, setManualTargetName] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const defaults: Record<string, string> = {};
    inventory.suggestedGroups.forEach(g => {
      defaults[g.id] = g.suggestedTarget;
    });
    setGroupTargets(defaults);
  }, [isOpen, inventory.suggestedGroups]);

  const filteredManualVariants = useMemo(() => {
    const q = manualQuery.trim().toLowerCase();
    if (!q) return inventory.variants;
    return inventory.variants.filter(
      v => v.cleanName.toLowerCase().includes(q) || v.rawName.toLowerCase().includes(q)
    );
  }, [inventory.variants, manualQuery]);

  if (!isOpen) return null;

  const toggleManualRaw = (rawName: string, cleanName: string) => {
    setFeedbackMsg(null);
    setSelectedRawNames(prev => {
      const next = prev.includes(rawName)
        ? prev.filter(n => n !== rawName)
        : [...prev, rawName];
      if (!prev.includes(rawName) && !manualTargetName.trim()) {
        setManualTargetName(cleanName);
      }
      return next;
    });
  };

  const handleMergeGroup = (group: PersonnelMergeSuggestionGroup) => {
    const target = cleanPersonnelDisplay(groupTargets[group.id] ?? group.suggestedTarget);
    if (!target) return;
    const sources = group.variants.map(v => v.rawName);
    const res = onMergePersonnelNames(sources, target);
    setFeedbackMsg(
      `รวมชื่อเป็น "${target}" สำเร็จ (อัปเดต ${res.updatedFieldsCount} ตำแหน่ง ใน ${res.updatedProjectsCount} โครงการ)`
    );
  };

  const handleMergeAllSuggested = () => {
    if (inventory.suggestedGroups.length === 0) return;
    let totalFields = 0;
    let totalProjectsTouched = 0;
    inventory.suggestedGroups.forEach(group => {
      const target = cleanPersonnelDisplay(groupTargets[group.id] ?? group.suggestedTarget);
      if (!target) return;
      const res = onMergePersonnelNames(
        group.variants.map(v => v.rawName),
        target
      );
      totalFields += res.updatedFieldsCount;
      totalProjectsTouched += res.updatedProjectsCount;
    });
    setFeedbackMsg(
      `ปรับชื่อมาตรฐานกลุ่มที่แนะนำเรียบร้อยแล้ว (อัปเดต ${totalFields} ตำแหน่ง รวม ${totalProjectsTouched} ครั้ง across โครงการ)`
    );
  };

  const handleManualMerge = () => {
    const target = cleanPersonnelDisplay(manualTargetName);
    if (!target || selectedRawNames.length === 0) return;
    const res = onMergePersonnelNames(selectedRawNames, target);
    setSelectedRawNames([]);
    setManualTargetName('');
    setFeedbackMsg(
      `รวม ${selectedRawNames.length} รูปแบบ เป็น "${target}" สำเร็จ (อัปเดต ${res.updatedFieldsCount} ตำแหน่ง ใน ${res.updatedProjectsCount} โครงการ)`
    );
  };

  const manualCanMerge =
    selectedRawNames.length > 0 && cleanPersonnelDisplay(manualTargetName).length > 0;

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-teal-800 via-emerald-800 to-emerald-800 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/15 rounded-xl ring-1 ring-white/15">
              <Users className="w-5 h-5 text-emerald-100" />
            </div>
            <div>
              <h3 className="text-base font-bold font-heading">
                รวมชื่อ / ปรับชื่อมาตรฐานผู้รับผิดชอบ &amp; คณะกรรมการ
              </h3>
              <p className="text-xs text-emerald-100/85">
                อัปเดตทุกตำแหน่งในทุกโครงการให้ใช้ชื่อมาตรฐานเดียวกัน เพื่อให้กรองและส่งออก Excel ได้ครบถ้วน
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-emerald-100 hover:text-white hover:bg-white/15 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50/60 space-y-4">
          {feedbackMsg && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-semibold flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{feedbackMsg}</span>
              </span>
              <button
                type="button"
                onClick={() => setFeedbackMsg(null)}
                className="text-emerald-700 hover:text-emerald-950 font-bold cursor-pointer"
              >
                ปิด
              </button>
            </div>
          )}

          {/* Section 1: Auto-Detected Similar / Duplicate Variants */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>
                  รายชื่อที่ระบบตรวจพบว่าพิมพ์ต่างกัน / มีเว้นวรรคเกิน ({inventory.suggestedGroups.length} กลุ่ม)
                </span>
              </h4>
              {inventory.suggestedGroups.length > 1 && (
                <button
                  type="button"
                  onClick={handleMergeAllSuggested}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>รวมทุกกลุ่มที่แนะนำอัตโนมัติ</span>
                </button>
              )}
            </div>

            {inventory.suggestedGroups.length === 0 ? (
              <div className="px-3 py-4 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>ไม่พบชื่อซ้ำจากเว้นวรรคเกิน คำนำหน้า หรือตัวสะกดใกล้เคียง สามารถเลือกรวมด้วยตนเองด้านล่างได้หากต้องการ</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {inventory.suggestedGroups.map(group => {
                  const targetVal = groupTargets[group.id] ?? group.suggestedTarget;
                  return (
                    <div
                      key={group.id}
                      className="p-3 rounded-2xl border border-amber-200/80 bg-amber-50/35 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[11px] font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          <span>{group.reasonLabel}</span>
                        </span>
                        <span className="text-[11px] text-slate-500 font-semibold">
                          ครอบคลุม {group.totalProjects} โครงการ
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-slate-500 font-semibold mr-1">คลิกเลือกเป็นชื่อมาตรฐาน:</span>
                        {group.variants.map((v, vIdx) => {
                          const isChosen = cleanPersonnelDisplay(targetVal) === v.cleanName;
                          return (
                            <button
                              key={`${group.id}-${vIdx}`}
                              type="button"
                              onClick={() =>
                                setGroupTargets(prev => ({ ...prev, [group.id]: v.cleanName }))
                              }
                              className={`px-2.5 py-1 rounded-lg border text-xs transition cursor-pointer flex items-center gap-1.5 ${
                                isChosen
                                  ? 'bg-emerald-700 text-white border-emerald-700 font-bold shadow-2xs'
                                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                              title={v.hasDirtyWhitespace ? 'มีเว้นวรรคเกินหรืออักขระซ่อน' : v.rawName}
                            >
                              <span>{v.cleanName}</span>
                              {v.hasDirtyWhitespace && (
                                <span
                                  className={`text-[10px] px-1 rounded ${
                                    isChosen ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-700'
                                  }`}
                                >
                                  วรรคเกิน
                                </span>
                              )}
                              <span className={`text-[10px] tabular-nums ${isChosen ? 'text-emerald-100' : 'text-slate-400'}`}>
                                ({v.projectCount})
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                        <div className="flex-1 flex items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-600 shrink-0">เปลี่ยนเป็น:</span>
                          <input
                            type="text"
                            value={targetVal}
                            onChange={e =>
                              setGroupTargets(prev => ({ ...prev, [group.id]: e.target.value }))
                            }
                            className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                            placeholder="ระบุชื่อมาตรฐาน..."
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleMergeGroup(group)}
                          disabled={!cleanPersonnelDisplay(targetVal)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white text-xs font-bold transition cursor-pointer shrink-0"
                        >
                          <span>รวมกลุ่มนี้</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section 2: Manual Pick & Merge */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-emerald-700" />
                <span>เลือกชื่อที่ต้องการควบรวมด้วยตนเอง ({inventory.variants.length} รูปแบบในระบบ)</span>
              </h4>
              {selectedRawNames.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRawNames([]);
                    setManualTargetName('');
                  }}
                  className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  ล้างที่เลือก ({selectedRawNames.length})
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualQuery}
                onChange={e => setManualQuery(e.target.value)}
                placeholder="ค้นหาชื่อที่ต้องการรวม หรือแก้ไขตัวสะกด..."
                className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>

            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
              {filteredManualVariants.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">ไม่พบรายชื่อที่ค้นหา</div>
              ) : (
                filteredManualVariants.map((v, idx) => {
                  const checked = selectedRawNames.includes(v.rawName);
                  return (
                    <label
                      key={`${v.rawName}-${idx}`}
                      className={`flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition ${
                        checked ? 'bg-emerald-50/80 text-emerald-950 font-semibold' : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleManualRaw(v.rawName, v.cleanName)}
                          className="w-3.5 h-3.5 rounded-sm border-slate-300 text-emerald-600 shrink-0"
                        />
                        <span className="truncate">{v.cleanName}</span>
                        {v.hasDirtyWhitespace && (
                          <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 text-[10px] font-bold shrink-0">
                            มีวรรคเกิน/อักขระซ่อน
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {v.projectCount} โครงการ ({v.occurrenceCount} ตำแหน่ง)
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="flex-1 flex items-center gap-2">
                <span className="text-xs font-bold text-slate-700 shrink-0">ชื่อมาตรฐานที่จะใช้แทน:</span>
                <input
                  type="text"
                  value={manualTargetName}
                  onChange={e => setManualTargetName(e.target.value)}
                  placeholder="พิมพ์หรือเลือกชื่อด้านบน..."
                  className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>
              <button
                type="button"
                onClick={handleManualMerge}
                disabled={!manualCanMerge}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs transition cursor-pointer shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>อัปเดตเป็นชื่อมาตรฐาน ({selectedRawNames.length})</span>
              </button>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>
  );
};
