import { describe, expect, it } from 'vitest';
import type { FloorData, PlanWallGeometry } from '../../../types/domain';
import {
  FALLBACK_NO_MONTH_COLOR,
  MONTH_COLOR_PALETTE,
  NO_MONTH_KEY,
  collectActiveMonthLegend,
  formatMonthShortBR,
  getExecutionMonthKey,
  getMonthColor,
} from './monthColors';

const DEFAULT_WALL_CFG = {
  comprimentoM: 3,
  alturaVigaM: 0,
  tipoPrimeiraFiadaId: 'ceramico-19',
  descontarVaosMode: 'global' as const,
  areaVaosM2: 0,
  nervuraCubeta: false,
};

const SAMPLE_WALLS: PlanWallGeometry[] = [
  {
    id: 'P-001',
    label: 'Parede A',
    studio: 'Studio 01',
    x1: 0,
    y1: 0,
    x2: 100,
    y2: 0,
    thickness: 14,
    defaultConfig: DEFAULT_WALL_CFG,
  },
  {
    id: 'P-002',
    label: 'Parede B',
    studio: 'Studio 01',
    x1: 0,
    y1: 100,
    x2: 100,
    y2: 100,
    thickness: 14,
    defaultConfig: DEFAULT_WALL_CFG,
  },
  {
    id: 'P-003',
    label: 'Parede C',
    studio: 'Studio 02',
    x1: 0,
    y1: 200,
    x2: 100,
    y2: 200,
    thickness: 14,
    defaultConfig: DEFAULT_WALL_CFG,
  },
];

describe('monthColors', () => {
  it('atribui cores distintas para todos os 12 meses do ano sem colidir com laranja/seleção', () => {
    const fills = new Set<string>();
    for (let m = 1; m <= 12; m++) {
      const key = `2026-${String(m).padStart(2, '0')}`;
      const c = getMonthColor(key);
      fills.add(c.fill);
      expect(c.fill).not.toBe('#f97316');
      expect(c.fill).not.toBe('#fb923c');
      expect(c.fill).not.toBe('#2563eb');
      expect(c.fill).not.toBe('#cbd5e1');
    }
    expect(MONTH_COLOR_PALETTE.length).toBe(12);
    expect(fills.size).toBe(12);
    expect(getMonthColor('')).toEqual(FALLBACK_NO_MONTH_COLOR);
  });

  it('formata rótulos curtos em português e resolve mês independente por etapa', () => {
    expect(formatMonthShortBR('2026-10')).toBe('Out/26');
    expect(formatMonthShortBR('2026-11')).toBe('Nov/26');
    expect(formatMonthShortBR('2027-01')).toBe('Jan/27');
    expect(formatMonthShortBR('')).toBe('Sem mês');
    expect(formatMonthShortBR(NO_MONTH_KEY)).toBe('Sem mês');

    const exec = {
      status: 'finalizado' as const,
      mesExecucao: '2026-12',
      pedreiroElevacaoId: 'ped-1',
      primeiraFiadaStatus: 'finalizado' as const,
      mesExecucaoPrimeiraFiada: '2026-10',
      pedreiroPrimeiraFiadaId: 'ped-2',
    };
    expect(getExecutionMonthKey(exec, 'levantamento')).toBe('2026-12');
    expect(getExecutionMonthKey(exec, 'primeira_fiada')).toBe('2026-10');
  });

  it('coleta legenda cronológica de meses ativos respeitando etapa e filtro de pedreiro', () => {
    const floor: FloorData = {
      id: 'pav-01',
      numero: 1,
      nome: 'Pavimento Tipo 01',
      wallsConfig: {},
      alvenariaMedicoes: {
        'P-001': {
          status: 'finalizado',
          mesExecucao: '2026-12',
          pedreiroElevacaoId: 'ped-a',
          pedreiroElevacaoIds: ['ped-a', 'ped-b'],
          primeiraFiadaStatus: 'finalizado',
          mesExecucaoPrimeiraFiada: '2026-10',
          pedreiroPrimeiraFiadaId: 'ped-a',
        },
        'P-002': {
          status: 'finalizado',
          mesExecucao: '2026-11',
          pedreiroElevacaoId: 'ped-b',
          pedreiroPrimeiraFiadaId: '',
        },
        'P-003': {
          status: 'finalizado',
          mesExecucao: '',
          pedreiroElevacaoId: 'ped-a',
          pedreiroPrimeiraFiadaId: '',
        },
      },
    };

    const levAll = collectActiveMonthLegend({
      floors: [floor],
      walls: SAMPLE_WALLS,
      scope: 'levantamento',
    });
    expect(levAll.map((i) => i.key)).toEqual(['2026-11', '2026-12', NO_MONTH_KEY]);
    expect(levAll.map((i) => i.label)).toEqual(['Nov/26', 'Dez/26', 'Sem mês']);

    const levPedB = collectActiveMonthLegend({
      floors: [floor],
      walls: SAMPLE_WALLS,
      scope: 'levantamento',
      filterPedreiroId: 'ped-b',
    });
    expect(levPedB.map((i) => i.key)).toEqual(['2026-11', '2026-12']);

    const ambosAll = collectActiveMonthLegend({
      floors: [floor],
      walls: SAMPLE_WALLS,
      scope: 'ambos',
    });
    expect(ambosAll.map((i) => i.key)).toEqual(['2026-10', '2026-11', '2026-12', NO_MONTH_KEY]);
  });
});
