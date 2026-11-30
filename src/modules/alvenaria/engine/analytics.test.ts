import { describe, expect, it } from 'vitest';
import { buildObraAnalytics } from './analytics';
import { DEFAULT_ALVENARIA_SETTINGS } from './calculations';
import type {
  AdvertenciaRecord,
  FloorData,
  Pedreiro,
  PlanWallGeometry,
  RetrabalhoRecord,
} from '../../../types/domain';

describe('Analytics da Obra (3D, PDFs e Google Planilhas)', () => {
  const walls: PlanWallGeometry[] = [
    {
      id: 'P-01',
      label: 'Parede 01',
      studio: 'Studio 01',
      x1: 0,
      y1: 0,
      x2: 200,
      y2: 0,
      thickness: 10,
      defaultConfig: {
        comprimentoM: 4,
        alturaVigaM: 0.4,
        tipoPrimeiraFiadaId: 'tijolo-em-pe',
        descontarVaosMode: 'global',
        areaVaosM2: 0,
        nervuraCubeta: false,
      },
    },
    {
      id: 'P-02',
      label: 'Parede 02',
      studio: 'Studio 01',
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 150,
      thickness: 10,
      defaultConfig: {
        comprimentoM: 3,
        alturaVigaM: 0,
        tipoPrimeiraFiadaId: 'bloco-sical',
        descontarVaosMode: 'global',
        areaVaosM2: 0,
        nervuraCubeta: true,
      },
    },
  ];

  const pedreiros: Pedreiro[] = [
    { id: 'ped-1', nome: 'Carlos', ativo: true, createdAt: '2026-10-01' },
    { id: 'ped-2', nome: 'João', ativo: true, createdAt: '2026-10-01' },
  ];

  const floors: FloorData[] = [
    {
      id: 'pav-01',
      numero: 1,
      nome: 'Pavimento Tipo 01',
      wallsConfig: {},
      alvenariaMedicoes: {
        'P-01': {
          status: 'finalizado',
          mesExecucao: '2026-10',
          pedreiroElevacaoId: 'ped-1',
          pedreiroPrimeiraFiadaId: 'ped-2',
        },
        'P-02': {
          status: 'finalizado',
          mesExecucao: '2026-11',
          pedreiroElevacaoId: 'ped-1',
          pedreiroPrimeiraFiadaId: '',
        },
      },
    },
    {
      id: 'pav-02',
      numero: 2,
      nome: 'Pavimento Tipo 02',
      wallsConfig: {},
      alvenariaMedicoes: {},
    },
  ];

  const retrabalhos: RetrabalhoRecord[] = [
    {
      id: 'ret-1',
      servico: 'alvenaria',
      pavimentoNumero: 1,
      pedreiroId: 'ped-1',
      status: 'pendente',
      descricao: 'Ajuste de prumo',
      mesReferencia: '2026-11',
      criadoEm: '2026-11-10',
    },
    {
      id: 'ret-2',
      servico: 'alvenaria',
      pavimentoNumero: 1,
      pedreiroId: 'ped-1',
      status: 'deixado_para_tras',
      descricao: 'Vão deixado sem correção',
      mesReferencia: '2026-11',
      criadoEm: '2026-11-11',
    },
  ];

  const advertencias: AdvertenciaRecord[] = [
    {
      id: 'adv-1',
      servico: 'alvenaria',
      pavimentoNumero: 1,
      pedreiroId: 'ped-1',
      descricao: 'EPI',
      mesReferencia: '2026-11',
      criadoEm: '2026-11-11',
    },
  ];

  it('consolida avanço global, séries mensais, contagem de retrabalhos e ranking por pedreiro', () => {
    const analytics = buildObraAnalytics({
      floors,
      planWalls: walls,
      settings: DEFAULT_ALVENARIA_SETTINGS,
      pedreiros,
      retrabalhos,
      advertencias,
      mesReferencia: '2026-11',
    });

    expect(analytics.totalParedes).toBe(4);
    expect(analytics.totalParedesPrimeiraFiada).toBe(4);
    expect(analytics.paredesFinalizadas).toBe(2);
    expect(analytics.percentualGlobal).toBe(50);
    expect(analytics.primeiraFiadaFinalizadas).toBe(1);
    expect(analytics.percentualPrimeiraFiadaGlobal).toBe(25);
    expect(analytics.retrabalhosPendentesCount).toBe(1);
    expect(analytics.retrabalhosDeixadosParaTrasCount).toBe(1);
    expect(analytics.porPavimento[0].retrabalhosCount).toBe(2);
    expect(analytics.porPavimento[1].retrabalhosCount).toBe(0);
    expect(analytics.evolucaoMensal.map((m) => m.mesKey)).toEqual(['2026-10', '2026-11']);

    // Carlos elevou P-01 (4 * (2.85 - 0.40 - 0.19) = 9.04m²) + P-02 (3 * (2.85 + 0.24) = 9.27m²) = 18.31m²
    const carlos = analytics.porPedreiro.find((p) => p.pedreiro.id === 'ped-1')!;
    expect(carlos.areaAcumuladaM2).toBe(18.31);
    expect(carlos.areaMensalM2).toBe(9.27);
    expect(carlos.retrabalhosCount).toBe(2);
    expect(carlos.retrabalhosDeixadosParaTrasCount).toBe(1);
    expect(carlos.advertenciasCount).toBe(1);

    // João fez 1ª fiada de P-01 (4m) em 2026-10
    const joao = analytics.porPedreiro.find((p) => p.pedreiro.id === 'ped-2')!;
    expect(joao.metrosAcumuladoPrimeiraFiada).toBe(4);
    expect(joao.valorAcumuladoReais).toBe(40);
  });
});
