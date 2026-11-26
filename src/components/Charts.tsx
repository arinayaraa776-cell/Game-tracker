import React, {useState} from 'react';
import {formatCoins, formatIDR} from '../utils/format';

interface BarDatum {
  label: string;
  coins: number;
  idr: number;
}

export const IncomeBarChart: React.FC<{data: BarDatum[]}> = ({data}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(1, ...data.map((d) => d.coins));

  return (
    <div className="w-full">
      <div className="relative h-56 w-full select-none">
        <div className="flex h-44 items-end gap-2 sm:gap-4 border-b border-slate-800 pb-2 pt-6">
          {data.map((d, idx) => {
            const pct = Math.max(4, Math.round((d.coins / maxVal) * 100));
            const isHovered = hoveredIdx === idx;
            return (
              <div
                key={d.label + idx}
                className="relative flex h-full flex-1 flex-col items-center justify-end group"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx(isHovered ? null : idx)}
              >
                {isHovered && (
                  <div className="absolute -top-2 z-20 -translate-y-full rounded-lg border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs shadow-xl whitespace-nowrap">
                    <div className="font-mono font-semibold text-sky-400 tabular-nums">
                      {formatCoins(d.coins)} koin
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {formatIDR(d.idr)}
                    </div>
                  </div>
                )}
                <div className="mb-1 text-[10px] font-mono text-slate-400 tabular-nums">
                  {d.coins > 0 ? formatCoins(d.coins) : '0'}
                </div>
                <div
                  className={`w-full max-w-[44px] rounded-t-lg transition-all duration-150 ${
                    d.coins === 0
                      ? 'bg-slate-800/60'
                      : isHovered
                      ? 'bg-sky-400'
                      : 'bg-sky-500/80'
                  }`}
                  style={{height: `${d.coins === 0 ? 4 : pct}%`}}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex items-center gap-2 sm:gap-4">
          {data.map((d, idx) => (
            <div
              key={d.label + idx}
              className="flex-1 text-center text-[11px] font-medium text-slate-400 truncate"
            >
              {d.label}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

interface HorizontalBarItem {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
  formattedValue: string;
  formattedSecondary?: string;
}

export const HorizontalComparisonChart: React.FC<{
  items: HorizontalBarItem[];
  primaryLabel?: string;
  secondaryLabel?: string;
}> = ({items, primaryLabel, secondaryLabel}) => {
  const maxVal = Math.max(
    1,
    ...items.map((i) => Math.max(i.value, i.secondaryValue || 0))
  );

  if (items.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-slate-400">
        Belum ada data untuk ditampilkan pada rentang ini.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {(primaryLabel || secondaryLabel) && (
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
          {primaryLabel && (
            <span className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-sky-500" />
              {primaryLabel}
            </span>
          )}
          {secondaryLabel && (
            <span className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-indigo-400/75" />
              {secondaryLabel}
            </span>
          )}
        </div>
      )}

      {items.map((item, i) => {
        const w1 = Math.round((item.value / maxVal) * 100);
        const w2 =
          item.secondaryValue !== undefined
            ? Math.round((item.secondaryValue / maxVal) * 100)
            : 0;
        return (
          <div key={item.label + i} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-medium text-slate-200 truncate">
                {item.label}
              </span>
              <span className="font-mono text-xs text-slate-300 tabular-nums shrink-0">
                {item.formattedValue}
                {item.formattedSecondary && (
                  <span className="text-slate-400">
                    {' '}
                    · Est: {item.formattedSecondary}
                  </span>
                )}
              </span>
            </div>
            <div className="space-y-1">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${item.value > 0 ? Math.max(3, w1) : 0}%`,
                    backgroundColor: item.color || '#38BDF8',
                  }}
                />
              </div>
              {item.secondaryValue !== undefined && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800/60">
                  <div
                    className="h-full rounded-full bg-indigo-400/80 transition-all duration-200"
                    style={{
                      width: `${
                        item.secondaryValue > 0 ? Math.max(3, w2) : 0
                      }%`,
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
