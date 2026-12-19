import { useMemo, useRef, useState } from 'react';
import { Calendar, Home, MapPin } from 'lucide-react';
import { DailyTravelEntry, HomeLocation } from '../types/travel';
import { formatDistance, kmToMiles } from '../utils/formatters';

interface TravelCalendarProps {
  dailyLog: DailyTravelEntry[];
  homeLocation?: HomeLocation;
  onFocusTripOnMap: (tripId: string) => void;
}

interface DayCell {
  date: string; // YYYY-MM-DD
  inYear: boolean;
  entry?: DailyTravelEntry;
  level: -1 | 0 | 1 | 2 | 3 | 4; // -1 = no data, 0 = home, 1..4 = distance tiers
}

interface YearGrid {
  year: number;
  weeks: DayCell[][];
  monthLabels: { weekIndex: number; label: string }[];
  daysAway: number;
  daysLogged: number;
  farthestEntry: DailyTravelEntry | null;
}

interface HoveredCellState {
  cell: DayCell;
  x: number;
  y: number;
  alignRight: boolean;
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAY_LABELS: { row: number; label: string }[] = [
  { row: 1, label: 'Mon' },
  { row: 3, label: 'Wed' },
  { row: 5, label: 'Fri' },
];

const LEVEL_STYLES: Record<DayCell['level'], { bg: string; label: string; shortRange: string }> = {
  [-1]: {
    bg: '#F8FAFC',
    label: 'No data',
    shortRange: 'No data',
  },
  0: {
    bg: '#E2E8F0',
    label: 'At home (< 25 mi)',
    shortRange: '< 25 mi',
  },
  1: {
    bg: '#BFDBFE',
    label: 'Regional (25–150 mi)',
    shortRange: '25–150',
  },
  2: {
    bg: '#60A5FA',
    label: 'Short-haul (150–750 mi)',
    shortRange: '150–750',
  },
  3: {
    bg: '#2563EB',
    label: 'Domestic (750–2,500 mi)',
    shortRange: '750–2.5k',
  },
  4: {
    bg: '#1E3A8A',
    label: 'Long-haul (2,500+ mi)',
    shortRange: '2.5k+ mi',
  },
};

function getDistanceLevel(distKm: number): 0 | 1 | 2 | 3 | 4 {
  const miles = distKm * 0.621371;
  if (miles < 25) return 0;
  if (miles < 150) return 1;
  if (miles < 750) return 2;
  if (miles < 2500) return 3;
  return 4;
}

function formatYmdUtc(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatFullTooltipDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function buildYearGrid(
  year: number,
  entryByDate: Map<string, DailyTravelEntry>
): YearGrid {
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const dec31 = new Date(Date.UTC(year, 11, 31));

  // Start on the Sunday on or before Jan 1
  const start = new Date(jan1);
  start.setUTCDate(start.getUTCDate() - jan1.getUTCDay());

  // End on the Saturday on or after Dec 31
  const end = new Date(dec31);
  end.setUTCDate(end.getUTCDate() + (6 - dec31.getUTCDay()));

  const weeks: DayCell[][] = [];
  const monthLabels: { weekIndex: number; label: string }[] = [];
  let daysAway = 0;
  let daysLogged = 0;
  let farthestEntry: DailyTravelEntry | null = null;

  const cursor = new Date(start);
  let weekIndex = 0;
  let lastLabeledMonth = -1;

  while (cursor <= end) {
    const week: DayCell[] = [];
    for (let dow = 0; dow < 7; dow++) {
      const inYear = cursor.getUTCFullYear() === year;
      const ymd = formatYmdUtc(cursor);
      const entry = inYear ? entryByDate.get(ymd) : undefined;
      const level: DayCell['level'] = !inYear
        ? -1
        : entry
        ? getDistanceLevel(entry.maxDistanceFromHomeKm)
        : -1;

      if (inYear && entry) {
        daysLogged += 1;
        if (level >= 1) daysAway += 1;
        if (
          !farthestEntry ||
          entry.maxDistanceFromHomeKm > farthestEntry.maxDistanceFromHomeKm
        ) {
          farthestEntry = entry;
        }
      }

      if (inYear && cursor.getUTCDate() === 1) {
        const m = cursor.getUTCMonth();
        if (m !== lastLabeledMonth) {
          monthLabels.push({ weekIndex, label: MONTH_NAMES[m] });
          lastLabeledMonth = m;
        }
      }

      week.push({ date: ymd, inYear, entry, level });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push(week);
    weekIndex += 1;
  }

  return {
    year,
    weeks,
    monthLabels,
    daysAway,
    daysLogged,
    farthestEntry,
  };
}

export function TravelCalendar({
  dailyLog,
  homeLocation,
  onFocusTripOnMap,
}: TravelCalendarProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<HoveredCellState | null>(null);

  const { entryByDate, years } = useMemo(() => {
    const map = new Map<string, DailyTravelEntry>();
    const yearSet = new Set<number>();
    for (const item of dailyLog) {
      map.set(item.date, item);
      const y = Number(item.date.slice(0, 4));
      if (!Number.isNaN(y)) yearSet.add(y);
    }
    const sortedYears = Array.from(yearSet).sort((a, b) => b - a);
    return { entryByDate: map, years: sortedYears };
  }, [dailyLog]);

  const [selectedYear, setSelectedYear] = useState<number | 'all'>(() =>
    years.length > 0 ? years[0] : 'all'
  );

  // Keep selectedYear valid if dataset reloads with different years
  const effectiveSelection: number | 'all' =
    selectedYear === 'all' || (typeof selectedYear === 'number' && years.includes(selectedYear))
      ? selectedYear
      : years[0] ?? 'all';

  const visibleGrids = useMemo(() => {
    const targetYears =
      effectiveSelection === 'all'
        ? years
        : typeof effectiveSelection === 'number'
        ? [effectiveSelection]
        : [];
    return targetYears.map((y) => buildYearGrid(y, entryByDate));
  }, [effectiveSelection, years, entryByDate]);

  const summary = useMemo(() => {
    let daysAway = 0;
    let daysLogged = 0;
    let farthest: DailyTravelEntry | null = null;
    for (const g of visibleGrids) {
      daysAway += g.daysAway;
      daysLogged += g.daysLogged;
      if (
        g.farthestEntry &&
        (!farthest ||
          g.farthestEntry.maxDistanceFromHomeKm > farthest.maxDistanceFromHomeKm)
      ) {
        farthest = g.farthestEntry;
      }
    }
    return { daysAway, daysLogged, farthest };
  }, [visibleGrids]);

  const handleCellEnter = (
    cell: DayCell,
    el: HTMLButtonElement
  ) => {
    if (!cell.inYear || !containerRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();
    const cellRect = el.getBoundingClientRect();
    const x = cellRect.left - containerRect.left + cellRect.width / 2;
    const y = cellRect.top - containerRect.top;
    const alignRight = x > containerRect.width * 0.65;
    setHovered({ cell, x, y, alignRight });
  };

  if (years.length === 0) {
    return (
      <section className="bg-white border border-slate-200/90 rounded-2xl p-6">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
          <h2 className="font-editorial text-xl font-semibold text-slate-950">
            Travel Calendar
          </h2>
        </div>
        <p className="text-xs text-slate-500 mt-2">
          No daily timeline records available yet to plot the calendar grid.
        </p>
      </section>
    );
  }

  const homeLabel = homeLocation
    ? homeLocation.city
    : 'home';

  return (
    <section
      ref={containerRef}
      className="relative bg-white border border-slate-200/90 rounded-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-slate-100 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="font-editorial text-xl font-semibold text-slate-950">
              Travel Calendar
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              One cell per day, colored by maximum distance from{' '}
              <span className="text-slate-700 font-medium">{homeLabel}</span>.
            </p>
          </div>

          {/* Summary KPI chips for active selection */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-600">
            <span>
              <strong className="text-slate-950 font-semibold">
                {summary.daysAway.toLocaleString()}
              </strong>{' '}
              {summary.daysAway === 1 ? 'day' : 'days'} away
            </span>
            {summary.farthest && summary.farthest.maxDistanceFromHomeKm >= 40 && (
              <span>
                Farthest:{' '}
                <strong className="text-slate-950 font-semibold">
                  {summary.farthest.farthestCity}
                </strong>{' '}
                ({formatDistance(summary.farthest.maxDistanceFromHomeKm)})
              </span>
            )}
          </div>
        </div>

        {/* Year selector pills */}
        <div
          role="tablist"
          aria-label="Select calendar year"
          className="flex items-center gap-1 flex-wrap"
        >
          {years.map((y) => {
            const active = effectiveSelection === y;
            return (
              <button
                key={y}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedYear(y);
                  setHovered(null);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-mono tabular-nums font-medium transition-colors ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                }`}
              >
                {y}
              </button>
            );
          })}
          {years.length > 1 && (
            <button
              type="button"
              role="tab"
              aria-selected={effectiveSelection === 'all'}
              onClick={() => {
                setSelectedYear('all');
                setHovered(null);
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                effectiveSelection === 'all'
                  ? 'bg-[#1D4ED8] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
              }`}
            >
              All Years
            </button>
          )}
        </div>
      </div>

      {/* Calendar Grid(s) */}
      <div
        className="px-6 py-5 space-y-6"
        onMouseLeave={() => setHovered(null)}
      >
        {visibleGrids.map((grid) => {
          const monthByWeek = new Map(
            grid.monthLabels.map((m) => [m.weekIndex, m.label])
          );

          return (
            <div key={grid.year} className="space-y-2">
              {effectiveSelection === 'all' && (
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {grid.year}
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {grid.daysAway} {grid.daysAway === 1 ? 'day' : 'days'} away
                    {grid.farthestEntry &&
                    grid.farthestEntry.maxDistanceFromHomeKm >= 40
                      ? ` · max ${formatDistance(grid.farthestEntry.maxDistanceFromHomeKm)} (${grid.farthestEntry.farthestCity})`
                      : ''}
                  </span>
                </div>
              )}

              <div className="overflow-x-auto pb-1">
                <div className="inline-block min-w-max">
                  {/* Month Labels Row */}
                  <div className="flex items-end mb-1.5 pl-8">
                    {grid.weeks.map((_, wIdx) => {
                      const label = monthByWeek.get(wIdx);
                      return (
                        <div
                          key={wIdx}
                          className="w-[13px] mr-[3px] last:mr-0 text-[10px] leading-none font-medium text-slate-500 select-none overflow-visible whitespace-nowrap"
                        >
                          {label || ''}
                        </div>
                      );
                    })}
                  </div>

                  {/* Day-of-week labels + 52/53 week columns */}
                  <div className="flex items-start">
                    {/* Weekday labels */}
                    <div className="w-8 shrink-0 pr-2 grid grid-rows-7 gap-[3px]">
                      {Array.from({ length: 7 }).map((_, rowIdx) => {
                        const match = WEEKDAY_LABELS.find((w) => w.row === rowIdx);
                        return (
                          <div
                            key={rowIdx}
                            className="h-[13px] flex items-center justify-end text-[10px] leading-none text-slate-400 select-none"
                          >
                            {match ? match.label : ''}
                          </div>
                        );
                      })}
                    </div>

                    {/* Week columns */}
                    <div className="flex gap-[3px]">
                      {grid.weeks.map((week, wIdx) => (
                        <div
                          key={wIdx}
                          className="grid grid-rows-7 gap-[3px]"
                        >
                          {week.map((cell) => {
                            if (!cell.inYear) {
                              return (
                                <div
                                  key={cell.date}
                                  className="w-[13px] h-[13px]"
                                  aria-hidden="true"
                                />
                              );
                            }

                            const style = LEVEL_STYLES[cell.level];
                            const clickable = Boolean(
                              cell.entry?.tripId && cell.level >= 1
                            );
                            const ariaLabel = cell.entry
                              ? `${formatFullTooltipDate(cell.date)}: ${formatDistance(
                                  cell.entry.maxDistanceFromHomeKm
                                )} from ${homeLabel}${
                                  cell.entry.farthestCity
                                    ? ` (${cell.entry.farthestCity})`
                                    : ''
                                }`
                              : `${formatFullTooltipDate(cell.date)}: No timeline data`;

                            return (
                              <button
                                key={cell.date}
                                type="button"
                                aria-label={ariaLabel}
                                onMouseEnter={(e) =>
                                  handleCellEnter(cell, e.currentTarget)
                                }
                                onFocus={(e) =>
                                  handleCellEnter(cell, e.currentTarget)
                                }
                                onBlur={() => setHovered(null)}
                                onClick={() => {
                                  if (clickable && cell.entry?.tripId) {
                                    onFocusTripOnMap(cell.entry.tripId);
                                  }
                                }}
                                style={{ backgroundColor: style.bg }}
                                className={`w-[13px] h-[13px] rounded-[3px] transition-transform duration-100 ${
                                  cell.level === -1
                                    ? 'ring-1 ring-inset ring-slate-200/80'
                                    : ''
                                } ${
                                  clickable ? 'cursor-pointer' : 'cursor-default'
                                } hover:ring-2 hover:ring-slate-900/60 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
                              />
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Legend */}
      <div className="px-6 py-3.5 bg-slate-50/70 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px] text-slate-500">
        <div className="flex items-center gap-1.5">
          <Home className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <span>
            Home base:{' '}
            <strong className="font-medium text-slate-700">
              {homeLocation
                ? [homeLocation.city, homeLocation.country]
                    .filter((v) => v && v !== 'Global')
                    .join(', ')
                : 'Auto-detected'}
            </strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-3 rounded-[3px] inline-block ring-1 ring-inset ring-slate-200/80"
              style={{ backgroundColor: LEVEL_STYLES[-1].bg }}
            />
            <span>No data</span>
          </span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span key={lvl} className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-3 rounded-[3px] inline-block"
                style={{ backgroundColor: LEVEL_STYLES[lvl].bg }}
              />
              <span className="font-mono tabular-nums">
                {LEVEL_STYLES[lvl].shortRange}
              </span>
            </span>
          ))}
        </div>
      </div>

      {/* Floating Tooltip */}
      {hovered && (
        <div
          role="tooltip"
          style={{
            left: hovered.alignRight ? undefined : Math.max(12, hovered.x - 12),
            right: hovered.alignRight
              ? Math.max(
                  12,
                  (containerRef.current?.clientWidth || 0) - hovered.x - 12
                )
              : undefined,
            top: Math.max(8, hovered.y - 10),
            transform: 'translateY(-100%)',
          }}
          className="pointer-events-none absolute z-30 bg-slate-950 text-white rounded-lg px-3 py-2 shadow-lg border border-white/10 text-xs max-w-[240px]"
        >
          <div className="font-medium text-white">
            {formatFullTooltipDate(hovered.cell.date)}
          </div>
          {hovered.cell.entry ? (
            <>
              <div className="font-mono tabular-nums text-blue-200 mt-0.5">
                {kmToMiles(hovered.cell.entry.maxDistanceFromHomeKm) < 25
                  ? `At home · ${formatDistance(hovered.cell.entry.maxDistanceFromHomeKm)}`
                  : `${formatDistance(hovered.cell.entry.maxDistanceFromHomeKm)} from ${homeLabel}`}
              </div>
              {hovered.cell.entry.farthestCity && (
                <div className="text-[11px] text-slate-300 mt-0.5 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {[
                      hovered.cell.entry.farthestCity,
                      hovered.cell.entry.farthestCountry,
                    ]
                      .filter((v) => v && v !== 'Global')
                      .join(', ')}
                  </span>
                </div>
              )}
              {hovered.cell.entry.tripId && hovered.cell.level >= 1 && (
                <div className="text-[10px] text-slate-400 mt-1">
                  Click to view trip on map
                </div>
              )}
            </>
          ) : (
            <div className="text-slate-400 mt-0.5">No timeline record</div>
          )}
        </div>
      )}
    </section>
  );
}
