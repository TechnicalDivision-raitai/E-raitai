import React, { useState } from 'react';
import {
  LayoutDashboard,
  PieChart,
  Inbox,
  FolderTree,
  Coins,
  FileSpreadsheet,
  FileText,
  Database,
  HelpCircle,
  HardHat,
  AlertTriangle,
  ArrowRightLeft,
  Power,
  ChevronRight,
  ChevronDown,
  X,
  CalendarClock,
  Layers,
  MapPin,
  Wrench,
  Route
} from 'lucide-react';
import { UserProfile, Project } from '../types/project';
import { isProjectCompletedOrDisbursed, isProjectInMyInbox } from '../utils/thaiDate';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  currentUser: UserProfile;
  onOpenLoginModal: () => void;
  onLogout: () => void;
  projects: Project[];
  isMobileOpen: boolean;
  setIsMobileOpen: (open: boolean) => void;
  isDesktopCollapsed?: boolean;
  onSelectCategoryFilter?: (category: string) => void;
  selectedCategory?: string;
  pendingSarabanCount?: number;
  openRepairCount?: number;
  localRoadsCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  setCurrentTab,
  currentUser,
  onOpenLoginModal,
  onLogout,
  projects,
  isMobileOpen,
  setIsMobileOpen,
  isDesktopCollapsed = false,
  onSelectCategoryFilter,
  selectedCategory = 'all',
  pendingSarabanCount = 0,
  openRepairCount = 0
}) => {
  const [isCategoriesExpanded, setIsCategoriesExpanded] = useState(false);
  const isAdmin = currentUser.role === 'admin';
  const overdueCount = projects.filter(p => p.status === 'overdue' && !isProjectCompletedOrDisbursed(p)).length;

  // นับเฉพาะโครงการที่มีข้อมูลตั้งแต่แท็บ 2 (TOR/ราคากลาง) ขึ้นไป และยังไม่ปิดสถานะเสร็จสิ้น/เบิกจ่ายแล้ว หรือยกเลิก
  const myInboxCount = projects.filter(p => isProjectInMyInbox(p, currentUser)).length;

  const budgetCategories = Array.from(new Set(projects.map(p => p.budgetCategory).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'th'));

  const getSidebarCategoryTheme = (category?: string): { iconColor: string; activeClass: string } => {
    const normalized = (category || '').trim();
    if (normalized.includes('งบประมาณรายจ่าย') || normalized.includes('ข้อบัญญัติ')) {
      return {
        iconColor: 'text-sky-300',
        activeClass: 'bg-sky-500/20 text-white font-bold border border-sky-300/90 shadow-sm ring-2 ring-sky-400/35'
      };
    }
    if (normalized.includes('เงินสะสม')) {
      return {
        iconColor: 'text-amber-300',
        activeClass: 'bg-amber-500/20 text-white font-bold border border-amber-300/90 shadow-sm ring-2 ring-amber-400/35'
      };
    }
    if (normalized.includes('อุดหนุนเฉพาะกิจ') || normalized.includes('เฉพาะกิจ')) {
      return {
        iconColor: 'text-violet-300',
        activeClass: 'bg-violet-500/20 text-white font-bold border border-violet-300/90 shadow-sm ring-2 ring-violet-400/35'
      };
    }
    if (normalized.includes('อุดหนุนทั่วไป') || normalized.includes('อุดหนุน')) {
      return {
        iconColor: 'text-teal-300',
        activeClass: 'bg-teal-500/20 text-white font-bold border border-teal-300/90 shadow-sm ring-2 ring-teal-400/35'
      };
    }
    if (!normalized) {
      return {
        iconColor: 'text-slate-300',
        activeClass: 'bg-slate-500/20 text-white font-bold border border-slate-300/80 shadow-sm ring-2 ring-slate-400/30'
      };
    }
    const fallbackPalettes = [
      {
        iconColor: 'text-indigo-300',
        activeClass: 'bg-indigo-500/20 text-white font-bold border border-indigo-300/90 shadow-sm ring-2 ring-indigo-400/35'
      },
      {
        iconColor: 'text-rose-300',
        activeClass: 'bg-rose-500/20 text-white font-bold border border-rose-300/90 shadow-sm ring-2 ring-rose-400/35'
      },
      {
        iconColor: 'text-cyan-300',
        activeClass: 'bg-cyan-500/20 text-white font-bold border border-cyan-300/90 shadow-sm ring-2 ring-cyan-400/35'
      },
      {
        iconColor: 'text-orange-300',
        activeClass: 'bg-orange-500/20 text-white font-bold border border-orange-300/90 shadow-sm ring-2 ring-orange-400/35'
      }
    ];
    let hash = 0;
    for (let i = 0; i < normalized.length; i += 1) {
      hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
    }
    return fallbackPalettes[hash % fallbackPalettes.length];
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 z-40 lg:hidden backdrop-blur-xs transition-opacity"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Main Sidebar Desktop / Drawer */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-gradient-to-b from-emerald-800 via-emerald-900 to-teal-950 text-white border-r border-emerald-700/40 flex flex-col transition-transform duration-300 ease-in-out shadow-xl shadow-emerald-950/25 ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${
          isDesktopCollapsed ? 'lg:-translate-x-full' : 'lg:translate-x-0'
        } no-print shrink-0`}
      >
        {/* Header Branding */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center shadow-lg shadow-emerald-950/30 ring-1 ring-white/25 shrink-0">
              <HardHat className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="font-bold text-base leading-tight font-heading text-white">งานโครงการกองช่าง</h2>
              <span className="text-xs text-emerald-200/80">อบต.ไร่ใต้ จ.อุบลราชธานี</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsMobileOpen(false)}
            className="lg:hidden text-emerald-200 hover:text-white p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 space-y-1 overflow-y-auto py-2.5 text-sm custom-sidebar-scroll scroll-smooth">
          {/* 1. สรุปผลงานโครงการ (Dashboard) */}
          <button
            onClick={() => {
              setCurrentTab('dashboard');
              setIsMobileOpen(false);
            }}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl font-medium transition ${
              currentTab === 'dashboard'
                ? 'bg-gradient-to-r from-emerald-500/95 to-teal-500/90 text-white shadow-md shadow-emerald-950/30 ring-1 ring-white/20'
                : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 text-center shrink-0" />
            <span>สรุปผลงานโครงการ</span>
          </button>

          {/* 2. กล่องงานของฉัน (My Inbox - เฉพาะ Admin) */}
          {isAdmin && (
            <button
              onClick={() => {
                setCurrentTab('myInbox');
                setIsMobileOpen(false);
              }}
              title={
                pendingSarabanCount > 0
                  ? `มีเอกสารจากสารบรรณรอรับเข้า ${pendingSarabanCount} รายการ`
                  : undefined
              }
              className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl font-medium transition ${
                currentTab === 'myInbox'
                  ? 'bg-gradient-to-r from-emerald-500/95 to-teal-500/90 text-white shadow-md shadow-emerald-950/30 border border-emerald-300/60'
                  : 'text-emerald-100/85 hover:bg-white/10 hover:text-white border border-transparent'
              }`}
            >
              <Inbox className="w-4 h-4 text-emerald-200 shrink-0" />
              <span className="flex-1 text-left truncate">กล่องงานของฉัน</span>
              {pendingSarabanCount > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-md font-bold tabular-nums bg-amber-400 text-slate-950 shrink-0">
                  +{pendingSarabanCount}
                </span>
              )}
              <span
                className={`text-xs px-2.5 py-0.5 rounded-lg font-bold tabular-nums transition-all shrink-0 ${
                  currentTab === 'myInbox'
                    ? 'bg-sky-500 text-white border-2 border-white shadow-[0_0_14px_rgba(56,189,248,0.95)] ring-2 ring-sky-300/70'
                    : 'bg-sky-500 text-white border border-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.8)] ring-2 ring-sky-400/50'
                }`}
              >
                {myInboxCount}
              </span>
            </button>
          )}

          {/* 4. ติดตามสถานะโครงการ (Timeline 12 ขั้นตอน) */}
          <button
            onClick={() => {
              setCurrentTab('timeline');
              setIsMobileOpen(false);
            }}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl font-medium transition ${
              currentTab === 'timeline'
                ? 'bg-gradient-to-r from-emerald-500/95 to-teal-500/90 text-white shadow-md shadow-emerald-950/30 ring-1 ring-white/20'
                : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <CalendarClock className="w-4 h-4 text-teal-200 shrink-0" />
            <span>ติดตามสถานะโครงการ</span>
          </button>

          {/* Section: ทะเบียนแยกตามหมวดงบประมาณ (แสดงเฉพาะหมวดที่มีโครงการบันทึกอยู่) */}
          <div className="pt-3 pb-1 px-3 text-[11px] font-semibold text-emerald-300/70 uppercase tracking-wider">
            ทะเบียนแยกตามหมวดงบ
          </div>

          {/* รวมทะเบียนโครงการทั้งหมด + ปุ่มหุบ/ขยายหมวดงบ */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onSelectCategoryFilter?.('all');
                setCurrentTab('projects');
                setIsMobileOpen(false);
              }}
              className={`flex-1 min-w-0 flex items-center space-x-3 px-3 py-2 rounded-xl transition cursor-pointer ${
                currentTab === 'projects' && (selectedCategory === 'all' || !selectedCategory)
                  ? 'bg-gradient-to-r from-emerald-500/95 to-teal-500/90 text-white font-bold border border-emerald-200/70 shadow-md ring-2 ring-emerald-300/25'
                  : 'text-emerald-100/85 hover:bg-white/10 hover:text-white border border-transparent font-medium text-xs'
              }`}
            >
              <FolderTree className="w-4 h-4 text-emerald-200 shrink-0" />
              <span className="flex-1 text-left truncate">รวมทะเบียนทั้งหมด</span>
            </button>

            {budgetCategories.length > 0 && (
              <button
                type="button"
                onClick={() => setIsCategoriesExpanded(prev => !prev)}
                title={isCategoriesExpanded ? 'หุบหมวดงบแยก' : 'ขยายดูหมวดงบแยก'}
                aria-label={isCategoriesExpanded ? 'หุบหมวดงบแยก' : 'ขยายดูหมวดงบแยก'}
                aria-expanded={isCategoriesExpanded}
                className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
                  isCategoriesExpanded
                    ? 'bg-white/15 text-white border-emerald-300/50'
                    : 'text-emerald-200/85 hover:bg-white/10 hover:text-white border-transparent'
                }`}
              >
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isCategoriesExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}
          </div>

          {/* Dynamic Categories: Collapsed by default; shown when expanded */}
          {isCategoriesExpanded && (
            <div className="space-y-1 pl-2">
              {budgetCategories.map(cat => {
                const isSelected = currentTab === 'projects' && selectedCategory === cat;
                const theme = getSidebarCategoryTheme(cat);

                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      onSelectCategoryFilter?.(cat);
                      setCurrentTab('projects');
                      setIsMobileOpen(false);
                    }}
                    className={`w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-xs transition cursor-pointer ${
                      isSelected
                        ? theme.activeClass
                        : 'text-emerald-100/80 hover:bg-white/10 hover:text-white border border-transparent font-medium'
                    }`}
                  >
                    <Layers className={`w-4 h-4 shrink-0 ${theme.iconColor}`} />
                    <span className="flex-1 text-left truncate" title={cat}>
                      {cat}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Section: รายงานและติดตาม */}
          <div className="pt-3 pb-1 px-3 text-[11px] font-semibold text-emerald-300/70 uppercase tracking-wider">
            รายงานและติดตาม
          </div>

          {/* ข้อมูลโครงการย้อนหลัง (พิกัด & รูปภาพ) */}
          <button
            onClick={() => {
              setCurrentTab('project_records');
              setIsMobileOpen(false);
            }}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl font-medium transition ${
              currentTab === 'project_records'
                ? 'bg-gradient-to-r from-emerald-500/95 to-teal-500/90 text-white shadow-md shadow-emerald-950/30 ring-1 ring-white/20'
                : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <MapPin className="w-4 h-4 text-teal-200 shrink-0" />
            <span className="flex-1 text-left">แผนที่สายทาง</span>
          </button>

          {/* ทะเบียนถนน / ทางหลวงท้องถิ่น */}
          <button
            onClick={() => {
              setCurrentTab('local_roads');
              setIsMobileOpen(false);
            }}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl font-medium transition ${
              currentTab === 'local_roads'
                ? 'bg-gradient-to-r from-emerald-500/95 to-teal-500/90 text-white shadow-md shadow-emerald-950/30 ring-1 ring-white/20'
                : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Route className="w-4 h-4 text-sky-300 shrink-0" />
            <span className="flex-1 text-left truncate">ทะเบียนถนนท้องถิ่น</span>
          </button>

          {/* คำร้อง/งานซ่อมแซม (รับเรื่องร้องทุกข์ถนนและติดตามการแก้ไข) */}
          <button
            onClick={() => {
              setCurrentTab('repair_requests');
              setIsMobileOpen(false);
            }}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl font-medium transition ${
              currentTab === 'repair_requests'
                ? 'bg-gradient-to-r from-emerald-500/95 to-teal-500/90 text-white shadow-md shadow-emerald-950/30 ring-1 ring-white/20'
                : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Wrench className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="flex-1 text-left truncate">คำร้อง/งานซ่อมแซม</span>
            {openRepairCount > 0 && (
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-bold tabular-nums shrink-0 ${
                  currentTab === 'repair_requests'
                    ? 'bg-white/25 text-white'
                    : 'bg-amber-400/20 text-amber-200'
                }`}
              >
                {openRepairCount}
              </span>
            )}
          </button>

          {/* รายงานฎีกา & เบิกจ่าย */}
          <button
            onClick={() => {
              setCurrentTab('vouchersSummary');
              setIsMobileOpen(false);
            }}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl font-medium transition ${
              currentTab === 'vouchersSummary'
                ? 'bg-gradient-to-r from-emerald-500/95 to-teal-500/90 text-white shadow-md shadow-emerald-950/30 ring-1 ring-white/20'
                : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <PieChart className="w-4 h-4 text-emerald-300 shrink-0" />
            <span className="flex-1 text-left">รายงานฎีกา & เบิกจ่าย</span>
          </button>

          {/* งานเกินกำหนด */}
          <button
            onClick={() => {
              setCurrentTab('overdue');
              setIsMobileOpen(false);
            }}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl font-medium transition ${
              currentTab === 'overdue'
                ? 'bg-gradient-to-r from-rose-600 to-rose-700 text-white shadow-md shadow-rose-950/30 ring-1 ring-white/20'
                : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
            <span className="flex-1 text-left">งานเกินกำหนดสัญญา</span>
            {overdueCount > 0 && (
              <span className="bg-rose-500 text-white text-xs px-2 py-0.5 rounded-full font-bold tabular-nums">
                {overdueCount}
              </span>
            )}
          </button>

          {/* รายงานและส่งออก */}
          <button
            onClick={() => {
              setCurrentTab('reports');
              setIsMobileOpen(false);
            }}
            className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl font-medium transition ${
              currentTab === 'reports'
                ? 'bg-gradient-to-r from-emerald-500/95 to-teal-500/90 text-white shadow-md shadow-emerald-950/30 ring-1 ring-white/20'
                : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>รายงาน & สถิติโครงการ</span>
          </button>

          {/* นำเข้าข้อมูล Excel (เฉพาะ Admin ตามข้อ 7) */}
          {isAdmin && (
            <button
              onClick={() => {
                setCurrentTab('excel_import');
                setIsMobileOpen(false);
              }}
              className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl font-medium transition ${
                currentTab === 'excel_import'
                  ? 'bg-gradient-to-r from-emerald-500/95 to-teal-500/90 text-white shadow-md shadow-emerald-950/30 ring-1 ring-white/20'
                  : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 text-teal-200 shrink-0" />
              <span>นำเข้าข้อมูล Excel</span>
            </button>
          )}

          {/* คู่มือ & สรุปผลงาน (เฉพาะ Admin) */}
          {isAdmin && (
            <button
              onClick={() => {
                setCurrentTab('manual');
                setIsMobileOpen(false);
              }}
              className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl font-medium transition ${
                currentTab === 'manual'
                  ? 'bg-gradient-to-r from-emerald-500/95 to-teal-500/90 text-white shadow-md shadow-emerald-950/30 ring-1 ring-white/20'
                  : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <HelpCircle className="w-4 h-4 text-amber-300 shrink-0" />
              <span>คู่มือ & สรุปผลงาน</span>
            </button>
          )}
        </nav>

        {/* Sidebar Footer Controls */}
        <div className="p-3 border-t border-white/10 space-y-2">
          <PWAInstallButton variant="sidebar" onAfterAction={() => setIsMobileOpen(false)} />
          {currentUser.role === 'admin' && (
            <button
              onClick={onOpenLoginModal}
              className="w-full flex items-center justify-center space-x-2 py-2 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-50 border border-white/10 text-xs font-medium transition"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>สลับสิทธิ์การใช้งาน</span>
            </button>
          )}
          <button
            onClick={onLogout}
            className="w-full flex items-center justify-center space-x-2 py-2 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-400/20 text-xs font-medium transition"
          >
            <Power className="w-3.5 h-3.5" />
            <span>ออกจากระบบ</span>
          </button>
        </div>
      </aside>
    </>
  );
};

