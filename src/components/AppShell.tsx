import React, { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  BarChart3,
  Bell,
  Boxes,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ScanBarcode,
  Settings,
  SlidersHorizontal,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';
import { findPartByScannedCode } from '../lib/codeScanner';
import { canAccessRoute, hasPermission } from '../lib/permissions';
import { NavRoute, PartRecord, ROLE_LABELS } from '../types/inventory';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { MobileQuickScanSheet } from './MobileQuickScanSheet';
import { RoleActivationModal } from './RoleActivationModal';

interface Props {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onQuickPartAction?: (route: NavRoute, partId: string) => void;
  children: React.ReactNode;
}

const MENU_ITEMS: Array<{ id: NavRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'parts', label: 'ทะเบียนอะไหล่', icon: Package },
  { id: 'receipts', label: 'รับเข้า', icon: ArrowDownToLine },
  { id: 'issues', label: 'เบิกออก', icon: ArrowUpFromLine },
  { id: 'adjustments', label: 'ปรับปรุงสต๊อก', icon: SlidersHorizontal },
  { id: 'transfers', label: 'โอนย้ายคลัง', icon: ArrowLeftRight },
  { id: 'warehouses', label: 'คลังสินค้า', icon: Warehouse },
  { id: 'reports', label: 'รายงาน', icon: BarChart3 },
  { id: 'monthly_closing', label: 'ปิดยอดรายเดือน', icon: CalendarCheck2 },
  { id: 'notifications', label: 'แจ้งเตือน', icon: Bell },
  { id: 'users', label: 'ผู้ใช้งาน', icon: Users },
  { id: 'settings', label: 'ตั้งค่าระบบ', icon: Settings },
];

export const AppShell: React.FC<Props> = ({
  activeRoute,
  onNavigate,
  onQuickPartAction,
  children,
}) => {
  const {
    parts,
    userProfile,
    logout,
    notifications,
    seedingProgress,
    toasts,
    dismissToast,
    pushToast,
    settings,
  } = useInventory();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [mobileScannerOpen, setMobileScannerOpen] = useState(false);
  const [scannedQuickResult, setScannedQuickResult] = useState<{
    part: PartRecord;
    code: string;
  } | null>(null);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const visibleMenuItems = MENU_ITEMS.filter((m) => canAccessRoute(userProfile, m.id));
  const activeMenu =
    visibleMenuItems.find((m) => m.id === activeRoute) ||
    MENU_ITEMS.find((m) => m.id === activeRoute) ||
    MENU_ITEMS[0];

  const canDashboard = canAccessRoute(userProfile, 'dashboard');
  const canReceipts = canAccessRoute(userProfile, 'receipts');
  const canParts = canAccessRoute(userProfile, 'parts');
  const canIssues = canAccessRoute(userProfile, 'issues');
  const canScanPart =
    canParts ||
    hasPermission(userProfile, 'receipts.create') ||
    hasPermission(userProfile, 'issues.create');

  const handleNav = (route: NavRoute) => {
    onNavigate(route);
    setMobileDrawerOpen(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleGlobalMobileScan = (rawText: string) => {
    const { code, part } = findPartByScannedCode(rawText, parts);
    if (!part) {
      pushToast({
        type: 'error',
        title: 'ไม่พบอะไหล่ในระบบ',
        message: `รหัสที่สแกน: ${code || rawText}`,
      });
      return { found: false, label: `ไม่พบรหัส "${code || rawText}" ในทะเบียนอะไหล่` };
    }
    setScannedQuickResult({ part, code: code || part.partCode });
    return {
      found: true,
      label: `${part.name} (คลัง ${part.defaultWarehouse}/${part.defaultLocation})`,
    };
  };

  const handleQuickSheetAction = (route: NavRoute, partId: string) => {
    setScannedQuickResult(null);
    if (onQuickPartAction) {
      onQuickPartAction(route, partId);
    } else {
      handleNav(route);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F7FC] text-[#333547] flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col bg-white border-r border-[#E8E5F1] transition-all duration-200 shrink-0 sticky top-0 h-screen ${
          collapsed ? 'w-[76px]' : 'w-[252px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#E8E5F1]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#333547] text-white flex items-center justify-center shrink-0">
              <Boxes className="w-5 h-5" />
            </div>
            {!collapsed && (
              <span className="font-semibold text-base tracking-tight text-[#333547] truncate">
                SpareCore ERP
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-[#666980] hover:bg-[#F8F7FC] transition-colors shrink-0"
            aria-label={collapsed ? 'ขยายเมนู' : 'ย่อเมนู'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleMenuItems.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#E9E2F5] text-[#333547]'
                    : 'text-[#666980] hover:bg-[#F8F7FC] hover:text-[#333547]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate flex-1 text-left">{item.label}</span>}
                {!collapsed && item.id === 'notifications' && unreadCount > 0 && (
                  <span className="text-xs font-mono tabular-nums text-[#943B52] font-semibold">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E8E5F1] space-y-1">
          <button
            type="button"
            onClick={() => setRoleModalOpen(true)}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center gap-3 text-xs font-medium text-[#5B468A] hover:bg-[#E9E2F5]/50 transition-colors whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="truncate">สลับสิทธิ์ / รหัสสิทธิ์</span>}
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center gap-3 text-xs font-medium text-[#666980] hover:bg-[#F7E4E9]/60 hover:text-[#943B52] transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="truncate">ออกจากระบบ</span>}
          </button>
        </div>
      </aside>

      {/* Mobile & Tablet Drawer */}
      {mobileDrawerOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#333547]/40 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-[#E8E5F1]">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[#E8E5F1]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#333547] text-white flex items-center justify-center">
                  <Boxes className="w-5 h-5" />
                </div>
                <span className="font-semibold text-base text-[#333547]">SpareCore ERP</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="p-2 rounded-lg text-[#666980] hover:bg-[#F8F7FC]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleMenuItems.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium ${
                      active ? 'bg-[#E9E2F5] text-[#333547]' : 'text-[#666980] hover:bg-[#F8F7FC]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span className="text-xs font-mono tabular-nums text-[#943B52] font-semibold">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-[#E8E5F1] space-y-1">
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  setRoleModalOpen(true);
                }}
                className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-[#5B468A] hover:bg-[#F8F7FC]"
              >
                <KeyRound className="w-4 h-4" />
                <span>ยืนยันรหัสสิทธิ์</span>
              </button>
              <button
                type="button"
                onClick={logout}
                className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-[#943B52] hover:bg-[#F7E4E9]/50"
              >
                <LogOut className="w-4 h-4" />
                <span>ออกจากระบบ</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 lg:pb-0">
        {/* Clean 3-Zone Top Bar (Compact 48px on mobile to honor <=15% sticky surface cap) */}
        <header className="no-print h-12 lg:h-16 bg-white/95 backdrop-blur-md border-b border-[#E8E5F1] px-3 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-1.5 rounded-xl text-[#333547] hover:bg-[#F8F7FC] flex items-center justify-center"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#666980] hidden sm:inline truncate">
                {settings.companyName}
              </span>
              <span className="text-[#666980] hidden sm:inline">/</span>
              <h1 className="font-semibold text-[#333547] truncate text-sm sm:text-base">
                {activeMenu.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {canAccessRoute(userProfile, 'notifications') && (
              <button
                type="button"
                onClick={() => handleNav('notifications')}
                className="relative min-w-[40px] min-h-[40px] sm:p-2.5 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] text-[#333547] hover:bg-[#E9E2F5]/60 transition-colors flex items-center justify-center"
                aria-label="การแจ้งเตือน"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-md bg-[#943B52] text-white text-[10px] font-mono tabular-nums flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setRoleModalOpen(true)}
              className="flex items-center gap-2.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-xl border border-[#E8E5F1] bg-[#F8F7FC] hover:bg-[#E9E2F5]/40 transition-colors text-left"
            >
              <div className="w-7 h-7 rounded-lg bg-[#333547] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {(userProfile?.displayName || 'U').charAt(0).toUpperCase()}
              </div>
              <div className="hidden sm:block leading-tight">
                <div className="text-xs font-semibold text-[#333547] max-w-[140px] truncate">
                  {userProfile?.displayName}
                </div>
                <div className="text-[11px] text-[#5B468A]">
                  {userProfile ? ROLE_LABELS[userProfile.role] : ''}
                </div>
              </div>
            </button>
          </div>
        </header>

        {/* Seeding Progress Banner */}
        {seedingProgress.active && (
          <div className="no-print bg-[#E9E2F5] border-b border-[#D8CEEA] px-4 sm:px-6 py-2.5">
            <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
              <span className="text-xs font-medium text-[#333547]">{seedingProgress.text}</span>
              <span className="text-xs font-mono tabular-nums font-semibold text-[#5B468A]">
                {seedingProgress.pct}%
              </span>
            </div>
            <div className="max-w-7xl mx-auto mt-1.5 h-1.5 bg-white/70 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#5B468A] transition-all duration-300"
                style={{ width: `${seedingProgress.pct}%` }}
              />
            </div>
          </div>
        )}

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Persistent Mobile One-Thumb Bottom Navigation Bar */}
      <nav
        aria-label="เมนูด่วนมือถือ"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E8E5F1] pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_-8px_rgba(51,53,71,0.12)]"
      >
        <div className="h-[58px] px-1 flex items-stretch justify-around max-w-lg mx-auto">
          {canDashboard && (
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className={`relative flex-1 min-w-[44px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                activeRoute === 'dashboard' ? 'text-[#5B468A] font-semibold' : 'text-[#666980]'
              }`}
            >
              {activeRoute === 'dashboard' && (
                <span className="absolute top-0 w-6 h-0.5 rounded-full bg-[#5B468A]" />
              )}
              <LayoutDashboard className="w-[20px] h-[20px] shrink-0" />
              <span>ภาพรวม</span>
            </button>
          )}

          {canReceipts ? (
            <button
              type="button"
              onClick={() => handleNav('receipts')}
              className={`relative flex-1 min-w-[44px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                activeRoute === 'receipts' ? 'text-[#1F6B52] font-semibold' : 'text-[#666980]'
              }`}
            >
              {activeRoute === 'receipts' && (
                <span className="absolute top-0 w-6 h-0.5 rounded-full bg-[#1F6B52]" />
              )}
              <ArrowDownToLine className="w-[20px] h-[20px] shrink-0" />
              <span>รับเข้า</span>
            </button>
          ) : (
            canParts && (
              <button
                type="button"
                onClick={() => handleNav('parts')}
                className={`relative flex-1 min-w-[44px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                  activeRoute === 'parts' ? 'text-[#5B468A] font-semibold' : 'text-[#666980]'
                }`}
              >
                {activeRoute === 'parts' && (
                  <span className="absolute top-0 w-6 h-0.5 rounded-full bg-[#5B468A]" />
                )}
                <Package className="w-[20px] h-[20px] shrink-0" />
                <span>อะไหล่</span>
              </button>
            )
          )}

          {canScanPart && (
            <button
              type="button"
              onClick={() => setMobileScannerOpen(true)}
              className="flex-1 min-w-[56px] min-h-[48px] flex flex-col items-center justify-center pb-1 active:scale-95 transition-transform"
              aria-label="สแกนอะไหล่ด้วยกล้อง"
            >
              <span className="w-11 h-11 -mt-4 rounded-2xl bg-[#333547] text-white shadow-md shadow-[#333547]/20 flex items-center justify-center border-2 border-white">
                <ScanBarcode className="w-5 h-5" />
              </span>
              <span className="text-[10px] font-semibold text-[#333547] whitespace-nowrap mt-0.5 leading-none">
                สแกน
              </span>
            </button>
          )}

          {canIssues ? (
            <button
              type="button"
              onClick={() => handleNav('issues')}
              className={`relative flex-1 min-w-[44px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                activeRoute === 'issues' ? 'text-[#2B5B84] font-semibold' : 'text-[#666980]'
              }`}
            >
              {activeRoute === 'issues' && (
                <span className="absolute top-0 w-6 h-0.5 rounded-full bg-[#2B5B84]" />
              )}
              <ArrowUpFromLine className="w-[20px] h-[20px] shrink-0" />
              <span>เบิกออก</span>
            </button>
          ) : (
            canParts &&
            canReceipts && (
              <button
                type="button"
                onClick={() => handleNav('parts')}
                className={`relative flex-1 min-w-[44px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                  activeRoute === 'parts' ? 'text-[#5B468A] font-semibold' : 'text-[#666980]'
                }`}
              >
                {activeRoute === 'parts' && (
                  <span className="absolute top-0 w-6 h-0.5 rounded-full bg-[#5B468A]" />
                )}
                <Package className="w-[20px] h-[20px] shrink-0" />
                <span>อะไหล่</span>
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className={`relative flex-1 min-w-[44px] min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
              mobileDrawerOpen ? 'text-[#5B468A] font-semibold' : 'text-[#666980]'
            }`}
            aria-label="เปิดเมนูทั้งหมด"
          >
            <span className="relative inline-flex">
              <Menu className="w-[20px] h-[20px] shrink-0" />
              {unreadCount > 0 && canAccessRoute(userProfile, 'notifications') && (
                <span className="absolute -top-1 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-[#943B52] text-white text-[9px] font-mono tabular-nums flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </span>
            <span>เมนู</span>
          </button>
        </div>
      </nav>

      {/* Toast Stack */}
      <div className="no-print fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 space-y-2 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto p-4 rounded-2xl border shadow-sm flex items-start justify-between gap-3 ${
              t.type === 'success'
                ? 'bg-[#DDEFE8] border-[#BBDCCB] text-[#1F6B52]'
                : t.type === 'error'
                  ? 'bg-[#F7E4E9] border-[#E7C2CC] text-[#943B52]'
                  : 'bg-white border-[#E8E5F1] text-[#333547]'
            }`}
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold">{t.title}</div>
              {t.message && <div className="text-xs mt-0.5 opacity-90 break-words">{t.message}</div>}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="p-1 rounded-lg hover:bg-black/5 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      <BarcodeScannerModal
        open={mobileScannerOpen}
        onClose={() => setMobileScannerOpen(false)}
        onScanCode={handleGlobalMobileScan}
        title="สแกนอะไหล่ (Quick Scan)"
        subtitle="สแกน QR Code หรือบาร์โค้ดเพื่อเช็กสต๊อก รับเข้า หรือเบิกออกทันที"
        allowContinuous={false}
      />

      <MobileQuickScanSheet
        part={scannedQuickResult?.part || null}
        scannedCode={scannedQuickResult?.code}
        onClose={() => setScannedQuickResult(null)}
        onRescan={() => {
          setScannedQuickResult(null);
          setMobileScannerOpen(true);
        }}
        onAction={handleQuickSheetAction}
      />

      <RoleActivationModal open={roleModalOpen} onClose={() => setRoleModalOpen(false)} />
    </div>
  );
};
