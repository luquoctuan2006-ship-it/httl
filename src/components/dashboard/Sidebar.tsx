import React from 'react';
import {
  Compass,
  Calendar,
  MapPin,
  Users,
  Wallet,
  Plus,
  Cpu,
  UserCog,
  LogOut,
  X,
  KeyRound,
} from 'lucide-react';

type AppRole = 'user' | 'admin';

interface SidebarProps {
  currentTab: string;
  userName: string;
  userRole: AppRole;
  onLogout: () => void;
  onSelectTab: (tab: string) => void;
  tripCount?: number;
  hasActiveTrip?: boolean;
  onOpenAIPlanner: () => void;
  onOpenJoinTrip?: () => void;
  hideBudgetTab?: boolean;
  onOpenAccount?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  userName,
  userRole,
  onLogout,
  onSelectTab,
  tripCount = 0,
  hasActiveTrip = false,
  onOpenAIPlanner,
  onOpenJoinTrip,
  hideBudgetTab = false,
  onOpenAccount,
  isMobileOpen = false,
  onCloseMobile,
}) => {
  const userNav = [
    { id: 'schedule', label: 'Lịch trình', icon: Calendar },
    { id: 'map', label: 'Bản đồ tuyến', icon: MapPin },
    { id: 'members', label: 'Thành viên', icon: Users },
    ...(!hideBudgetTab ? [{ id: 'budget', label: 'Ngân sách', icon: Wallet }] : []),
    { id: 'trips', label: 'Danh sách chuyến', icon: Compass, badge: tripCount },
  ];

  const mainNav =
    userRole === 'admin'
      ? [
          { id: 'users', label: 'Quản lý người dùng', icon: Users },
          { id: 'trips', label: 'Quản lý chuyến đi', icon: Compass, badge: tripCount },
          { id: 'ai', label: 'Quản lý AI', icon: Cpu },
        ]
      : userNav;

  const adminTripNav =
    userRole === 'admin' && hasActiveTrip
      ? [
          { id: 'schedule', label: 'Lịch trình', icon: Calendar },
          { id: 'map', label: 'Bản đồ tuyến', icon: MapPin },
          { id: 'members', label: 'Thành viên', icon: Users },
          { id: 'budget', label: 'Ngân sách', icon: Wallet },
        ]
      : [];

  const isAdmin = userRole === 'admin';
  const asideBg = 'bg-[#142423] text-zinc-200 border-r border-[#1F3533]';

  const renderNavItem = (item: { id: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }) => {
    const Icon = item.icon;
    const isActive = currentTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          onSelectTab(item.id);
          onCloseMobile?.();
        }}
        className={`w-full min-h-[40px] flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer ${
          isActive
            ? 'bg-teal-700 text-white font-semibold'
            : 'text-zinc-300 hover:text-white hover:bg-[#1C302F] font-medium'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-teal-300/80'}`} />
          <span className="truncate whitespace-nowrap">{item.label}</span>
        </div>
        {item.badge !== undefined && (
          <span
            className={`text-xs font-mono tabular-nums shrink-0 ${
              isActive ? 'text-teal-100' : 'text-zinc-400'
            }`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  const renderSidebarBody = (mobileDrawer: boolean) => (
    <>
      {/* Brand Wordmark */}
      <div className="px-5 py-4 flex items-center justify-between gap-3 border-b border-[#1F3533] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-teal-700 flex items-center justify-center text-white shrink-0">
            <Compass className="w-4 h-4" />
          </div>
          <span className="text-white font-bold text-base tracking-tight whitespace-nowrap">
            Voyager
          </span>
        </div>

        {mobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Đóng thanh điều hướng"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-300 hover:text-white hover:bg-[#1C302F] transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Main Navigation */}
      <div className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
        <nav className="space-y-1" aria-label="Điều hướng chính">
          {mainNav.map(renderNavItem)}
        </nav>

        {adminTripNav.length > 0 && (
          <div className="pt-3 border-t border-[#1F3533]">
            <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Chuyến đang chọn
            </div>
            <nav className="space-y-1" aria-label="Điều hướng chuyến đang chọn">
              {adminTripNav.map(renderNavItem)}
            </nav>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="px-3 pb-3 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onOpenAIPlanner();
            onCloseMobile?.();
          }}
          className="w-full h-9 flex items-center justify-center gap-2 px-3 rounded-lg font-semibold text-xs bg-teal-700 hover:bg-teal-600 text-white transition cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Tạo chuyến đi</span>
        </button>

        {!isAdmin && onOpenJoinTrip && (
          <button
            type="button"
            onClick={() => {
              onOpenJoinTrip();
              onCloseMobile?.();
            }}
            className="w-full h-9 flex items-center justify-center gap-2 px-3 rounded-lg font-semibold text-xs border border-[#26403E] bg-[#192B29] hover:bg-[#213836] text-zinc-100 transition cursor-pointer whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5 text-teal-300 shrink-0" />
            <span>Tham gia bằng mã</span>
          </button>
        )}
      </div>

      {/* Account Footer */}
      <div className="p-3 border-t border-[#1F3533] shrink-0">
        <div className="flex items-center justify-between gap-1 rounded-lg p-1.5 hover:bg-[#192B29] transition">
          <button
            type="button"
            onClick={() => {
              onOpenAccount?.();
              onCloseMobile?.();
            }}
            disabled={!onOpenAccount}
            title="Cài đặt tài khoản (đổi tên, đổi mật khẩu)"
            className="flex items-center gap-2.5 overflow-hidden text-left flex-1 rounded-md p-1 transition cursor-pointer disabled:cursor-default min-h-[40px]"
          >
            <div className="w-8 h-8 rounded-full bg-[#192B29] border border-[#2A4744] flex items-center justify-center font-bold text-xs text-teal-200 uppercase shrink-0">
              {userName.split(' ').map((n) => n[0]).filter(Boolean).slice(-2).join('') || 'U'}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white leading-tight truncate" title={userName}>
                {userName}
              </div>
              <div className="text-[11px] text-zinc-400 truncate">
                {userRole === 'admin' ? 'Quản trị viên' : 'Tài khoản cá nhân'}
              </div>
            </div>
          </button>

          {onOpenAccount && (
            <button
              type="button"
              onClick={() => {
                onOpenAccount();
                onCloseMobile?.();
              }}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center text-zinc-300 hover:text-white hover:bg-[#213836] rounded-lg transition shrink-0 cursor-pointer"
              aria-label="Cài đặt tài khoản"
              title="Cài đặt tài khoản"
            >
              <UserCog className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onLogout();
            }}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-zinc-300 hover:text-rose-300 hover:bg-rose-500/15 rounded-lg transition shrink-0 cursor-pointer"
            aria-label="Đăng xuất khỏi hệ thống"
            title="Đăng xuất khỏi hệ thống"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className={`hidden lg:flex w-60 ${asideBg} flex-col h-screen shrink-0 select-none`}>
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile / Tablet slide-over drawer */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Thanh điều hướng chính"
        >
          <button
            type="button"
            aria-label="Đóng menu"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-zinc-950/60"
          />
          <aside className={`relative z-10 w-64 max-w-[85vw] h-[100dvh] ${asideBg} flex flex-col shadow-2xl select-none`}>
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
};
