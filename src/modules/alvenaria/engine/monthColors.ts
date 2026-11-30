import type {
  FloorData,
  PlanWallGeometry,
  WallExecution,
} from '../../../types/domain';
import {
  hasElevacaoPedreiro,
  hasPrimeiraFiadaPedreiro,
  isPrimeiraFiadaConcluida,
  wallHasPrimeiraFiada,
} from './calculations';

export interface MonthColorSpec {
  fill: string;
  stroke: string;
  softBg: string;
  threeColor: number;
  threeHighlight: number;
  threeEmissive: number;
}

export interface ActiveMonthLegendItem {
  key: string;
  label: string;
  color: MonthColorSpec;
  count: number;
}

export const NO_MONTH_KEY = '__sem_mes__';

const SHORT_MONTHS_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

/**
 * Paleta determinística de 12 cores (Jan..Dez) com separação máxima entre meses consecutivos.
 * Evita cinza-ardósia (pendente), azul-royal #2563eb (seleção) e laranja puro #f97316/#fb923c
 * (reservado para "1ª fiada pronta" na aba Levantamento).
 */
export const MONTH_COLOR_PALETTE: readonly MonthColorSpec[] = [
  // 01 - Janeiro (Dourado)
  {
    fill: '#eab308',
    stroke: '#a16207',
    softBg: '#fef9c3',
    threeColor: 0xeab308,
    threeHighlight: 0xca8a04,
    threeEmissive: 0x713f12,
  },
  // 02 - Fevereiro (Azul Celeste)
  {
    fill: '#0ea5e9',
    stroke: '#0369a1',
    softBg: '#e0f2fe',
    threeColor: 0x0ea5e9,
    threeHighlight: 0x0284c7,
    threeEmissive: 0x0c4a6e,
  },
  // 03 - Março (Rosa Carmim)
  {
    fill: '#f43f5e',
    stroke: '#be123c',
    softBg: '#ffe4e6',
    threeColor: 0xf43f5e,
    threeHighlight: 0xe11d48,
    threeEmissive: 0x881337,
  },
  // 04 - Abril (Verde Lima)
  {
    fill: '#84cc16',
    stroke: '#4d7c0f',
    softBg: '#ecfccb',
    threeColor: 0x84cc16,
    threeHighlight: 0x65a30d,
    threeEmissive: 0x365314,
  },
  // 05 - Maio (Índigo)
  {
    fill: '#6366f1',
    stroke: '#4338ca',
    softBg: '#e0e7ff',
    threeColor: 0x6366f1,
    threeHighlight: 0x4f46e5,
    threeEmissive: 0x312e81,
  },
  // 06 - Junho (Turquesa)
  {
    fill: '#14b8a6',
    stroke: '#0f766e',
    softBg: '#ccfbf1',
    threeColor: 0x14b8a6,
    threeHighlight: 0x0d9488,
    threeEmissive: 0x134e4a,
  },
  // 07 - Julho (Fúcsia)
  {
    fill: '#d946ef',
    stroke: '#a21caf',
    softBg: '#fae8ff',
    threeColor: 0xd946ef,
    threeHighlight: 0xc026d3,
    threeEmissive: 0x701a75,
  },
  // 08 - Agosto (Vermelho Rubi)
  {
    fill: '#dc2626',
    stroke: '#991b1b',
    softBg: '#fee2e2',
    threeColor: 0xdc2626,
    threeHighlight: 0xb91c1c,
    threeEmissive: 0x7f1d1d,
  },
  // 09 - Setembro (Ciano)
  {
    fill: '#06b6d4',
    stroke: '#0e7490',
    softBg: '#cffafe',
    threeColor: 0x06b6d4,
    threeHighlight: 0x0891b2,
    threeEmissive: 0x164e63,
  },
  // 10 - Outubro (Rosa Choque)
  {
    fill: '#ec4899',
    stroke: '#be185d',
    softBg: '#fce7f3',
    threeColor: 0xec4899,
    threeHighlight: 0xdb2777,
    threeEmissive: 0x831843,
  },
  // 11 - Novembro (Verde Esmeralda)
  {
    fill: '#10b981',
    stroke: '#047857',
    softBg: '#d1fae5',
    threeColor: 0x10b981,
    threeHighlight: 0x059669,
    threeEmissive: 0x064e3b,
  },
  // 12 - Dezembro (Violeta)
  {
    fill: '#8b5cf6',
    stroke: '#6d28d9',
    softBg: '#ede9fe',
    threeColor: 0x8b5cf6,
    threeHighlight: 0x7c3aed,
    threeEmissive: 0x4c1d95,
  },
];

export const FALLBACK_NO_MONTH_COLOR: MonthColorSpec = {
  fill: '#475569',
  stroke: '#1e293b',
  softBg: '#f1f5f9',
  threeColor: 0x475569,
  threeHighlight: 0x334155,
  threeEmissive: 0x1e293b,
};

export function normalizeMonthKey(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed)) return trimmed;
  return '';
}

export function getExecutionMonthKey(
  execution: WallExecution | undefined,
  stage: 'primeira_fiada' | 'levantamento'
): string {
  if (!execution) return '';
  if (stage === 'primeira_fiada') {
    return normalizeMonthKey(execution.mesExecucaoPrimeiraFiada || execution.mesExecucao);
  }
  return normalizeMonthKey(execution.mesExecucao);
}

export function getMonthColor(monthKey?: string): MonthColorSpec {
  const normalized = normalizeMonthKey(monthKey);
  if (!normalized) return FALLBACK_NO_MONTH_COLOR;
  const monthNum = Number(normalized.slice(5, 7));
  const idx = (monthNum - 1) % MONTH_COLOR_PALETTE.length;
  return MONTH_COLOR_PALETTE[idx] ?? FALLBACK_NO_MONTH_COLOR;
}

export function formatMonthShortBR(monthKey?: string): string {
  if (!monthKey || monthKey === NO_MONTH_KEY) return 'Sem mês';
  const normalized = normalizeMonthKey(monthKey);
  if (!normalized) return monthKey;
  const yearShort = normalized.slice(2, 4);
  const monthIdx = Number(normalized.slice(5, 7)) - 1;
  const shortName = SHORT_MONTHS_PT[monthIdx];
  if (!shortName) return normalized;
  return `${shortName}/${yearShort}`;
}

export function collectActiveMonthLegend(params: {
  floors: FloorData[];
  walls: PlanWallGeometry[];
  scope: 'primeira_fiada' | 'levantamento' | 'ambos';
  filterPedreiroId?: string;
}): ActiveMonthLegendItem[] {
  const { floors, walls, scope, filterPedreiroId = '' } = params;
  const counts = new Map<string, number>();

  const register = (monthKey: string) => {
    const key = monthKey || NO_MONTH_KEY;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };

  for (const floor of floors) {
    const medicoes = floor.alvenariaMedicoes;
    if (!medicoes) continue;

    for (const wall of walls) {
      const exec = medicoes[wall.id];
      if (!exec) continue;

      const hasFiada = wallHasPrimeiraFiada(wall);
      const rawFiadaDone = hasFiada && isPrimeiraFiadaConcluida(exec);
      const rawLevDone = exec.status === 'finalizado';

      const fiadaDone = filterPedreiroId
        ? rawFiadaDone && hasPrimeiraFiadaPedreiro(exec, filterPedreiroId)
        : rawFiadaDone;
      const levDone = filterPedreiroId
        ? rawLevDone && hasElevacaoPedreiro(exec, filterPedreiroId)
        : rawLevDone;

      if (scope === 'primeira_fiada') {
        if (fiadaDone) register(getExecutionMonthKey(exec, 'primeira_fiada'));
      } else if (scope === 'levantamento') {
        if (levDone) register(getExecutionMonthKey(exec, 'levantamento'));
      } else {
        if (fiadaDone) register(getExecutionMonthKey(exec, 'primeira_fiada'));
        if (levDone) register(getExecutionMonthKey(exec, 'levantamento'));
      }
    }
  }

  return Array.from(counts.entries())
    .sort(([a], [b]) => {
      if (a === NO_MONTH_KEY) return 1;
      if (b === NO_MONTH_KEY) return -1;
      return a.localeCompare(b);
    })
    .map(([key, count]) => ({
      key,
      label: formatMonthShortBR(key),
      color: key === NO_MONTH_KEY ? FALLBACK_NO_MONTH_COLOR : getMonthColor(key),
      count,
    }));
}
