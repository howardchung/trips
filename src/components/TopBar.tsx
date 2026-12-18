import { ActiveView } from '../types/travel';

interface TopBarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
}

const NAV_ITEMS: { id: ActiveView; label: string }[] = [
  { id: 'map', label: 'World Map' },
  { id: 'trips', label: 'Trips' },
  { id: 'stats', label: 'Travel Ledger' },
];

export function TopBar({ activeView, onSelectView }: TopBarProps) {
  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6 sm:gap-8 shrink-0 z-30">
      {/* Brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectView('map')}
        className="font-editorial text-base sm:text-lg lg:text-xl font-semibold tracking-tight text-slate-900 hover:text-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded"
      >
        Where In The World Was Howard Chung?
      </button>

      {/* Clean single-line text navigation links */}
      <nav aria-label="Primary" className="flex items-center gap-5 sm:gap-7 overflow-x-auto no-scrollbar">
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded ${
                isActive
                  ? 'text-slate-950'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#1D4ED8]"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
