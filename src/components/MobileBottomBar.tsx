import React from 'react';
import { Building2, LayoutDashboard, Menu, Package, Warehouse } from 'lucide-react';
import { NavModuleId } from '../types/wms';

interface MobileBottomBarProps {
  activeModule: NavModuleId;
  onSelect: (id: NavModuleId) => void;
  onOpenMenu: () => void;
}

export const MobileBottomBar: React.FC<MobileBottomBarProps> = ({
  activeModule,
  onSelect,
  onOpenMenu,
}) => {
  const items: Array<{ id: NavModuleId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'national-dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'item-master', label: 'SKU Master', icon: Package },
    { id: 'warehouse-directory', label: 'Gudang', icon: Warehouse },
    { id: 'organization-management', label: 'Cabang', icon: Building2 },
  ];

  return (
    <nav
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe print:hidden"
      aria-label="Navigasi cepat mobile"
    >
      <div className="grid grid-cols-5 h-14 items-center">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-[#0F4C81] font-semibold' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] leading-none truncate max-w-[60px]">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenMenu}
          className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-slate-600"
        >
          <Menu className="w-4 h-4" />
          <span className="text-[10px] leading-none">Menu</span>
        </button>
      </div>
    </nav>
  );
};
