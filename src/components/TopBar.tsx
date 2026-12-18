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
    <header className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 pt-3 md:pt-0 md:h-16 flex flex-col md:flex-row md:items-center justify-start gap-1 md:gap-6 shrink-0 z-30">
      {/* Brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectView('map')}
        className="text-left font-editorial text-base sm:text-lg lg:text-xl font-semibold tracking-tight text-slate-900 hover:text-[#1D4ED8] transition-colors leading-snug md:whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded"
      >
        Where In The World Was Howard Chung?
      </button>

      <span
        aria-hidden="true"
        className="hidden md:block h-4 w-px bg-slate-200 shrink-0"
      />

      {/* Left-aligned navigation links; stacks below title on mobile */}
      <nav
        aria-label="Primary"
        className="flex items-center flex-wrap gap-x-5 sm:gap-x-7 md:h-full"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`relative py-2.5 md:py-0 md:h-full inline-flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded ${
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
