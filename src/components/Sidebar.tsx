import React from 'react';
import {
  Activity,
  ArrowLeftRight,
  Bell,
  Boxes,
  Building2,
  ClipboardCheck,
  ClipboardList,
  Compass,
  Cpu,
  FileBarChart2,
  FileCheck2,
  FolderTree,
  History,
  LayoutDashboard,
  MapPin,
  Network,
  Package,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Shield,
  Truck,
  Users,
  Warehouse as WarehouseIcon,
  Wrench,
  X,
} from 'lucide-react';
import { NavItemConfig, SIDEBAR_NAVIGATION } from '../lib/architectureSpec';
import { NavModuleId, RoleId } from '../types/wms';

interface SidebarProps {
  activeModule: NavModuleId;
  onSelect: (id: NavModuleId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  userRole: RoleId;
  allowedModules: string[];
  unreadAlertCount?: number;
}

const ICONS: Record<NavModuleId, React.ComponentType<{ className?: string }>> = {
  'national-dashboard': LayoutDashboard,
  'item-master': Package,
  'stock-overview': Boxes,
  'stock-movement': Activity,
  'stock-opname': ClipboardCheck,
  'inter-branch-stock': Network,
  'asset-register': Cpu,
  'asset-assignment': FolderTree,
  'asset-maintenance': Wrench,
  'warehouse-directory': WarehouseIcon,
  'warehouse-locations': MapPin,
  'receiving-dock': PackageCheck,
  'picking-packing': ClipboardList,
  'request-management': FileCheck2,
  'approval-center': Shield,
  'distribution-orders': Truck,
  'shipment-tracking': Compass,
  'goods-receiving': PackageCheck,
  'stock-transfer': ArrowLeftRight,
  'national-reports': FileBarChart2,
  'branch-reports': FileBarChart2,
  'audit-logs': History,
  'organization-management': Building2,
  'user-management': Users,
  'roles-permissions': Shield,
  'notification-center': Bell,
  'system-settings': Settings,
  'architecture-blueprint': FolderTree,
};

const SECTIONS: NavItemConfig['section'][] = [
  'OVERVIEW',
  'INVENTORY',
  'ASSET',
  'WAREHOUSE',
  'TRANSACTION',
  'REPORTS',
  'SYSTEM',
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  onSelect,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  userRole,
  allowedModules,
  unreadAlertCount = 0,
}) => {
  const isAdminRole = userRole === 'super_admin' || userRole === 'national_admin';

  const canAccess = (item: NavItemConfig) => {
    if (isAdminRole) return true;
    return item.requiredModules.some((m) => allowedModules.includes(m));
  };

  const renderNavContent = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 select-none">
      <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        {(!collapsed || isMobileDrawer) && (
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
            WMS PUSAT
          </span>
        )}
        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Tutup menu navigasi"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            title={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5" aria-label="Navigasi utama">
        {SECTIONS.map((section) => {
          const items = SIDEBAR_NAVIGATION.filter((n) => n.section === section && canAccess(n));
          if (items.length === 0) return null;

          return (
            <div key={section}>
              {(!collapsed || isMobileDrawer) && (
                <div className="px-2.5 mb-1.5 text-[11px] font-semibold tracking-wider text-slate-400">
                  {section}
                </div>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = ICONS[item.id];
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        if (isMobileDrawer) onCloseMobile();
                      }}
                      title={collapsed && !isMobileDrawer ? item.label : undefined}
                      className={`w-full min-h-[38px] flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-[13px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-50 text-[#0F4C81] font-semibold'
                          : item.phase <= 7
                          ? 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 font-medium'
                          : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800 font-normal'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[#0F4C81]' : item.phase <= 7 ? 'text-slate-500' : 'text-slate-400'
                          }`}
                        />
                        {(!collapsed || isMobileDrawer) && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </span>
                      {(!collapsed || isMobileDrawer) && item.id === 'notification-center' && unreadAlertCount > 0 && (
                        <span className="text-[11px] font-mono tabular-nums font-semibold text-amber-700 shrink-0">
                          {unreadAlertCount}
                        </span>
                      )}
                      {(!collapsed || isMobileDrawer) && item.phase > 7 && (
                        <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                          P{item.phase}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden md:block shrink-0 transition-all duration-150 print:hidden ${
          collapsed ? 'w-[68px]' : 'w-[260px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderNavContent(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-[280px] max-w-[85vw] h-full shadow-2xl">{renderNavContent(true)}</div>
          <div className="flex-1 bg-slate-900/40 backdrop-blur-xs" onClick={onCloseMobile} />
        </div>
      )}
    </>
  );
};
