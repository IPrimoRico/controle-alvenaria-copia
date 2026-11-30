import React from 'react';
import type { FloorProgressSummary } from '../../../types/domain';

interface FloorSelectorProps {
  mode: 'primeira_fiada' | 'levantamento';
  selectedFloor: number;
  onSelectFloor: (floorNum: number) => void;
  progressByFloor: Record<number, FloorProgressSummary>;
}

export function FloorSelector({
  mode,
  selectedFloor,
  onSelectFloor,
  progressByFloor,
}: FloorSelectorProps) {
  const floorsDescending = Array.from({ length: 14 }, (_, i) => 14 - i);
  const floorsAscending = Array.from({ length: 14 }, (_, i) => i + 1);
  const isFirstCourse = mode === 'primeira_fiada';

  const getPct = (num: number) => {
    const s = progressByFloor[num];
    if (!s) return 0;
    return isFirstCourse ? s.percentualPrimeiraFiada : s.percentualConcluido;
  };

  return (
    <>
      {/* Tablet / Mobile: barra horizontal compacta */}
      <div className="lg:hidden shrink-0 bg-white border-b border-slate-200/80 px-2 sm:px-3 py-1.5 sm:py-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {floorsAscending.map((num) => {
            const active = num === selectedFloor;
            const pct = getPct(num);

            return (
              <button
                key={num}
                type="button"
                onClick={() => onSelectFloor(num)}
                className={`shrink-0 min-w-[56px] sm:min-w-[68px] px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-xl border text-left transition ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-slate-50/80 text-slate-700 border-slate-200/80 hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] sm:text-xs font-semibold">
                    T{String(num).padStart(2, '0')}
                  </span>
                  <span
                    className={`text-[10px] font-mono ${
                      active ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {pct}%
                  </span>
                </div>
                <div
                  className={`mt-1 sm:mt-1.5 h-1 rounded-full overflow-hidden ${
                    active ? 'bg-slate-700' : 'bg-slate-200'
                  }`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isFirstCourse
                        ? active
                          ? 'bg-orange-400'
                          : 'bg-orange-500'
                        : active
                          ? 'bg-emerald-400'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop: trilho vertical minimalista com barra de rolagem própria e independente */}
      <aside className="hidden lg:flex flex-col w-44 shrink-0 bg-white border-r border-slate-200/80 py-3 px-2.5 select-none h-full min-h-0 overflow-hidden">
        <div className="shrink-0 px-2 pb-2.5 mb-1.5 border-b border-slate-100 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Pavimentos
          </span>
          <span
            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
              isFirstCourse
                ? 'bg-orange-50 text-orange-700'
                : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {isFirstCourse ? '1ª Fiada' : 'Levant.'}
          </span>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1 pr-1.5">
          {floorsDescending.map((num) => {
            const active = num === selectedFloor;
            const pct = getPct(num);

            return (
              <button
                key={num}
                type="button"
                onClick={() => onSelectFloor(num)}
                className={`w-full px-2.5 py-2 rounded-xl border transition text-left ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-transparent text-slate-700 border-transparent hover:bg-slate-50 hover:border-slate-200/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    Tipo {String(num).padStart(2, '0')}
                  </span>
                  <span
                    className={`text-[11px] font-mono ${
                      active
                        ? isFirstCourse
                          ? 'text-orange-300'
                          : 'text-emerald-300'
                        : pct === 100
                          ? isFirstCourse
                            ? 'text-orange-600 font-semibold'
                            : 'text-emerald-600 font-semibold'
                          : 'text-slate-400'
                    }`}
                  >
                    {pct}%
                  </span>
                </div>
                <div
                  className={`mt-1.5 h-1 rounded-full overflow-hidden ${
                    active ? 'bg-slate-700' : 'bg-slate-100'
                  }`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isFirstCourse
                        ? active
                          ? 'bg-orange-400'
                          : 'bg-orange-500'
                        : active
                          ? 'bg-emerald-400'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </aside>
    </>
  );
}
