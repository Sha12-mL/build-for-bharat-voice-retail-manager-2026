import React from 'react';
import { AppLanguage, ViewRoute } from '../types';
import { getUI } from '../utils/i18n';

interface BottomNavProps {
  currentView: ViewRoute;
  onNavigate: (view: ViewRoute) => void;
  language: AppLanguage;
  cartCount: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentView,
  onNavigate,
  language,
  cartCount,
}) => {
  if (currentView === 'receipt' || currentView === 'voice') {
    return null;
  }

  const ui = getUI(language);

  const tabs: { id: ViewRoute; icon: string; label: string }[] = [
    { id: 'dashboard', icon: 'space_dashboard', label: ui.navHome },
    { id: 'billing', icon: 'shopping_cart_checkout', label: ui.navBilling },
    { id: 'stock', icon: 'inventory_2', label: ui.navStock },
    { id: 'reports', icon: 'menu_book', label: ui.navReports },
  ];

  return (
    <>
      {/* Floating Voice Cart FAB pinned above bottom nav inside mobile app frame */}
      <div className="no-print absolute bottom-20 right-4 z-40 floating-fab">
        <button
          type="button"
          onClick={() => onNavigate('voice')}
          className="flex items-center gap-1.5 bg-[#a43700] hover:bg-[#cd4700] text-white pl-3.5 pr-4 py-2.5 rounded-full shadow-[0_8px_20px_rgba(164,55,0,0.4)] active:scale-95 transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-[26px]">mic</span>
          <div className="flex flex-col text-left">
            <span className="text-[13px] font-bold leading-tight text-white">{ui.voiceFab}</span>
            <span className="text-[10px] font-semibold text-white/90 leading-tight">
              Voice Cart
            </span>
          </div>
        </button>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Bottom mobile navigation"
        className="no-print shrink-0 z-40 pb-safe bg-[#f7f9fb]/95 backdrop-blur-xl shadow-[0_-2px_12px_rgba(0,0,0,0.06)] border-t border-[#e0e3e5]/60"
      >
        <div className="grid grid-cols-4 items-center h-16 px-1">
          {tabs.map((tab) => {
            const active = currentView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onNavigate(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] transition-all active:scale-95 cursor-pointer ${
                  active ? 'text-[#a43700] font-bold' : 'text-[#5a4138] hover:text-[#a43700]'
                }`}
              >
                <div className="relative">
                  <span
                    className={`material-symbols-outlined text-[24px] ${
                      active ? 'material-symbols-filled' : ''
                    }`}
                  >
                    {tab.icon}
                  </span>
                  {tab.id === 'billing' && cartCount > 0 && (
                    <span className="absolute -top-1 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#006b2f] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {cartCount}
                    </span>
                  )}
                </div>
                <span className="text-[11px] leading-tight text-center truncate max-w-[78px]">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
