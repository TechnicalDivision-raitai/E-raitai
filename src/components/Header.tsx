import React, { useState } from 'react';
import {
  PanelLeft,
  PlusCircle,
  Bell,
  Search,
  Calendar,
  RotateCcw,
  Printer,
  AlertTriangle,
  Clock,
  HardHat,
  Cloud,
  CloudOff,
  RefreshCw
} from 'lucide-react';
import { Project, UserProfile } from '../types/project';
import { getDaysRemaining, isProjectCompletedOrDisbursed, getWorkNoticeAlert } from '../utils/thaiDate';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  onOpenMobileMenu: () => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebarCollapse?: () => void;
  pageTitle: string;
  selectedYear: string | number;
  onSelectYear: (year: string | number) => void;
  availableYears: number[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenNewProjectModal: () => void;
  onResetData: () => void;
  projects: Project[];
  currentUser: UserProfile;
  onSelectProject: (p: Project, tab?: number) => void;
  syncStatus?: 'synced' | 'syncing' | 'error';
  onRefreshSync?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenMobileMenu,
  isSidebarCollapsed = false,
  onToggleSidebarCollapse,
  pageTitle,
  selectedYear,
  onSelectYear,
  availableYears,
  searchQuery,
  onSearchChange,
  onOpenNewProjectModal,
  onResetData,
  projects,
  currentUser,
  onSelectProject,
  syncStatus = 'synced',
  onRefreshSync
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const isAdmin = currentUser.role === 'admin';

  // Generate notifications for:
  // 1. Overdue projects and projects expiring within 30 days
  // 2. Projects with recorded work notice (แจ้งเข้าทำงาน) but no actual work start date within 15 days
  const alerts = projects
    .filter(p => !isProjectCompletedOrDisbursed(p))
    .map(p => {
      const remaining = getDaysRemaining(p.endDate);
      const workNoticeAlert = getWorkNoticeAlert(p);
      const isContractUrgent =
        (remaining.isOverdue || (remaining.days <= 30 && remaining.days >= 0)) &&
        Boolean(p.endDate);
      const isUrgent = isContractUrgent || workNoticeAlert.hasAlert;

      return {
        project: p,
        remaining,
        isContractUrgent,
        workNoticeAlert,
        isUrgent
      };
    })
    .filter(a => a.isUrgent);

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-gray-200 h-16 flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-5 lg:px-8 shadow-xs no-print">
      {/* Left: Sidebar Toggle & Page Title */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden shrink-0 w-9 h-9 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 hover:text-gray-900 focus:outline-hidden flex items-center justify-center shadow-2xs transition"
          aria-label="เปิด/ปิดแถบเมนู"
          title="เปิด/ปิดแถบเมนู"
        >
          <PanelLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onToggleSidebarCollapse}
          className="hidden lg:flex shrink-0 w-9 h-9 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 hover:text-gray-900 focus:outline-hidden items-center justify-center shadow-2xs transition"
          aria-label={isSidebarCollapsed ? 'ขยายแถบเมนูด้านข้าง' : 'ย่อแถบเมนูด้านข้าง'}
          title={isSidebarCollapsed ? 'ขยายแถบเมนูด้านข้าง' : 'ย่อแถบเมนูด้านข้าง'}
        >
          <PanelLeft className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs sm:text-[13px] font-medium text-slate-400 whitespace-nowrap shrink-0">
            ระบบงานโครงการ
          </span>
          <span className="text-xs sm:text-[13px] text-slate-300 select-none shrink-0">/</span>
          <h1 className="text-xs sm:text-[13px] lg:text-sm font-bold text-slate-800 font-heading truncate min-w-0">
            {pageTitle}
          </h1>
        </div>
      </div>

      {/* Center / Year Filter */}
      <div className="hidden xl:flex items-center gap-2 bg-emerald-50/70 border border-emerald-200/80 rounded-xl px-3 py-1.5 shadow-2xs shrink-0 whitespace-nowrap">
        <Calendar className="w-4 h-4 text-emerald-700 shrink-0" />
        <span className="text-xs font-semibold text-emerald-900">ปีงบประมาณ:</span>
        <select
          value={selectedYear}
          onChange={e => onSelectYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}
          className="bg-transparent text-xs font-bold text-emerald-950 focus:outline-hidden cursor-pointer"
        >
          <option value="all">ทุกปี (All Years)</option>
          {availableYears.map(yr => (
            <option key={yr} value={yr}>
              ปี พ.ศ. {yr}
            </option>
          ))}
        </select>
      </div>

      {/* Right: Actions & Role Badge */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {/* Notifications Dropdown (Admin only) */}
        {isAdmin && (
          <div className="relative shrink-0">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative p-2 rounded-xl text-gray-600 hover:text-emerald-700 hover:bg-emerald-50 border border-gray-200 transition"
              title="การแจ้งเตือนงานเกินกำหนดและใกล้ครบสัญญา"
            >
              <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
              {alerts.length > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center animate-pulse shadow-xs">
                  {alerts.length}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-gray-200 py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="px-4 py-2 border-b border-gray-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    <span className="text-sm font-bold text-gray-800">แจ้งเตือนโครงการ</span>
                  </div>
                  <span className="text-xs text-gray-500">{alerts.length} รายการ</span>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-gray-100">
                  {alerts.length === 0 ? (
                    <div className="p-6 text-center text-gray-400 text-xs">
                      ไม่มีรายการแจ้งเตือนโครงการในขณะนี้
                    </div>
                  ) : (
                    alerts.map(({ project, remaining, isContractUrgent, workNoticeAlert }) => (
                      <button
                        key={project.id}
                        onClick={() => {
                          onSelectProject(project, workNoticeAlert.hasAlert ? 5 : 1);
                          setShowNotifications(false);
                        }}
                        className="w-full text-left p-3 hover:bg-gray-50 transition flex items-start gap-3"
                      >
                        <div
                          className={`p-2 rounded-lg shrink-0 mt-0.5 ${
                            remaining.isOverdue || workNoticeAlert.isOver15Days
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {remaining.isOverdue || workNoticeAlert.hasAlert ? (
                            <AlertTriangle className="w-4 h-4" />
                          ) : (
                            <Clock className="w-4 h-4" />
                          )}
                        </div>
                        <div className="overflow-hidden space-y-1">
                          <div className="text-xs font-semibold text-gray-800 line-clamp-1">
                            {project.name}
                          </div>
                          <div className="text-[11px] text-gray-500">
                            สัญญา: {project.contractNo || 'ยังไม่มีสัญญา'} • ผู้รับจ้าง: {project.contractorName || '-'}
                          </div>
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {workNoticeAlert.hasAlert && (
                              <span
                                className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  workNoticeAlert.isOver15Days
                                    ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                    : 'bg-orange-100 text-orange-800 border border-orange-300'
                                }`}
                              >
                                {workNoticeAlert.badgeLabel}
                              </span>
                            )}
                            {isContractUrgent && (
                              <span
                                className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  remaining.isOverdue
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                {remaining.label}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Add Project Button (Shown for Admin) */}
        {isAdmin && (
          <button
            onClick={onOpenNewProjectModal}
            className="whitespace-nowrap shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium px-2.5 sm:px-3.5 py-2 rounded-xl shadow-sm transition flex items-center gap-1.5 active:scale-95"
            title="ลงทะเบียนโครงการใหม่"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span className="hidden xl:inline">ลงทะเบียนโครงการใหม่</span>
            <span className="hidden sm:inline xl:hidden">เพิ่มโครงการ</span>
            <span className="sm:hidden">เพิ่ม</span>
          </button>
        )}

        {/* PWA Install App Button */}
        <PWAInstallButton variant="header" />

        {/* Google Sheet Sync Status Badge */}
        <button
          type="button"
          onClick={onRefreshSync}
          disabled={syncStatus === 'syncing'}
          title={
            syncStatus === 'syncing'
              ? 'กำลังซิงค์ข้อมูลกับ Google Sheet...'
              : syncStatus === 'error'
              ? 'เชื่อมต่อ Google Sheet ไม่สำเร็จ (คลิกเพื่อลองซิงค์ใหม่)'
              : 'ซิงค์ Google Sheet แล้ว (คลิกเพื่อซิงค์ข้อมูลล่าสุด)'
          }
          className={`whitespace-nowrap shrink-0 flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
            syncStatus === 'syncing'
              ? 'bg-blue-50 text-blue-700 border-blue-200 cursor-wait'
              : syncStatus === 'error'
              ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
              : 'bg-sky-50/70 text-slate-700 border-sky-200 hover:bg-sky-100/70'
          }`}
        >
          {syncStatus === 'syncing' ? (
            <RefreshCw className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
          ) : syncStatus === 'error' ? (
            <CloudOff className="w-4 h-4 text-amber-600 shrink-0" />
          ) : (
            <Cloud className="w-4 h-4 text-slate-700 shrink-0" />
          )}
          <span className="hidden sm:inline whitespace-nowrap">
            {syncStatus === 'syncing'
              ? 'กำลังซิงค์...'
              : syncStatus === 'error'
              ? 'ซิงค์ไม่สำเร็จ'
              : 'ซิงค์แล้ว'}
          </span>
        </button>

        {/* Role Badge Container */}
        <div className="whitespace-nowrap shrink-0 bg-gray-100 border border-gray-200 px-2.5 sm:px-3 py-1.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              isAdmin ? 'bg-green-500' : 'bg-amber-500'
            }`}
          />
          <span className="text-gray-700 hidden xl:inline">
            {isAdmin ? 'ผู้ดูแลระบบ (Admin)' : 'เจ้าหน้าที่ (Staff)'}
          </span>
          <span className="text-gray-700 inline xl:hidden">
            {isAdmin ? 'Admin' : 'Staff'}
          </span>
        </div>
      </div>
    </header>
  );
};
