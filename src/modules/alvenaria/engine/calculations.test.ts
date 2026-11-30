import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ALVENARIA_SETTINGS,
  calculateFloorProgress,
  calculatePedreiroMeasurement,
  calculateWallMetrics,
  formatOccurrencePedreiros,
  getOccurrencePedreiroIds,
  hasOccurrencePedreiro,
  isAdvertenciaResolvida,
  isChurrasqueiraElement,
  isPrimeiraFiadaConcluida,
  resolveFirstCourseLengthM,
  wallHasPrimeiraFiada,
} from './calculations';
import { DEFAULT_FLOOR_PLAN } from '../data/defaultFloorPlan';
import {
  EXTERNAL_FIRST_COURSE_MARKER,
  type FloorData,
  type PlanWallGeometry,
  type WallExecution,
  type WallTechnicalConfig,
} from '../../../types/domain';

describe('Engine de Cálculos de Alvenaria — NEW LIFE Studios (1ª Fiada e Levantamento Separados)', () => {
  const baseWallConfig: WallTechnicalConfig = {
    comprimentoM: 4.0,
    alturaVigaM: 0.4,
    tipoPrimeiraFiadaId: 'tijolo-em-pe', // 19 cm
    descontarVaosMode: 'global',
    areaVaosM2: 1.68,
    nervuraCubeta: false,
  };

  it('carrega os projetos reais v2.dwg + 1ª fiada (87 paredes unificadas, cortes separados e 5 churrasqueiras = 7 un.)', () => {
    const masonryWalls = DEFAULT_FLOOR_PLAN.walls.filter((w) => !isChurrasqueiraElement(w));
    const churrasqueiras = DEFAULT_FLOOR_PLAN.walls.filter(isChurrasqueiraElement);

    expect(masonryWalls.length).toBe(87);
    expect(churrasqueiras.length).toBe(5);
    expect(churrasqueiras.reduce((s, c) => s + (c.quantidadeUnidades ?? 1), 0)).toBe(7);
    expect(DEFAULT_FLOOR_PLAN.perimeterPolygon?.length).toBeGreaterThan(10);
    expect(DEFAULT_FLOOR_PLAN.pillars?.length).toBeGreaterThan(10);

    // Cortes do v2.dwg: P-052 dividido em P-052A e P-052B; novas paredes P-101..P-104
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-052A')?.defaultConfig.comprimentoM).toBe(1.55);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-052B')?.defaultConfig.comprimentoM).toBe(2.02);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-104')?.defaultConfig.comprimentoM).toBe(4.07);

    // Auditoria estrutural oficial E.95 R02: 18 vigas + 326 cubetas + correções de R01/R02
    expect(DEFAULT_FLOOR_PLAN.structuralBeams?.length).toBe(18);
    expect(DEFAULT_FLOOR_PLAN.structuralCubetas?.length).toBe(326);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-104')?.defaultConfig.alturaVigaM).toBe(0.4);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-017')?.defaultConfig.alturaVigaM).toBe(0);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-016')?.defaultConfig.nervuraCubeta).toBe(true);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-045')?.defaultConfig.nervuraCubeta).toBe(true);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-063')?.defaultConfig.nervuraCubeta).toBe(false);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-082')?.defaultConfig.nervuraCubeta).toBe(false);

    // Paredes lineares contínuas unificadas (banheiros dos Studios 01, 02, 04, 05 e 06)
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-089')?.defaultConfig.comprimentoM).toBe(3.24);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-092')?.defaultConfig.comprimentoM).toBe(3.15);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-034')?.defaultConfig.comprimentoM).toBe(3.19);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-022')?.defaultConfig.comprimentoM).toBe(3.05);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-043')?.defaultConfig.comprimentoM).toBe(3.19);

    // Pequenos trechos de canto unidos com a continuação da mesma espessura sem duplicar o canto
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-045')?.defaultConfig.comprimentoM).toBe(2.35);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-049')?.defaultConfig.comprimentoM).toBe(1.91);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-014')?.defaultConfig.comprimentoM).toBe(2.87);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-085')?.defaultConfig.comprimentoM).toBe(1.86);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-085')?.comprimentoPrimeiraFiadaM).toBe(0.89);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-005')?.defaultConfig.comprimentoM).toBe(3.92);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-010')?.defaultConfig.comprimentoM).toBe(2.72);

    // Churrasqueiras duplas nas pontas = 2 unidades cada
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'CHURR-03')?.quantidadeUnidades).toBe(2);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'CHURR-05')?.quantidadeUnidades).toBe(2);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'CHURR-01')?.quantidadeUnidades).toBe(1);

    const wallsWithFiada = masonryWalls.filter(wallHasPrimeiraFiada);
    expect(wallsWithFiada.length).toBe(77);

    // 5 trechos exatos das churrasqueiras presentes na planta DWG da 1ª fiada (6,35 m no total)
    const churrasqueirasWithFiada = churrasqueiras.filter(wallHasPrimeiraFiada);
    expect(churrasqueirasWithFiada.length).toBe(5);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'CHURR-01')?.comprimentoPrimeiraFiadaM).toBe(1.37);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'CHURR-02')?.comprimentoPrimeiraFiadaM).toBe(0.99);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'CHURR-03')?.comprimentoPrimeiraFiadaM).toBe(1.14);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'CHURR-04')?.comprimentoPrimeiraFiadaM).toBe(1.69);
    expect(DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'CHURR-05')?.comprimentoPrimeiraFiadaM).toBe(1.16);

    const p001 = DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-001')!;
    expect(p001.defaultConfig.comprimentoM).toBe(3.58);
    expect(p001.defaultConfig.alturaVigaM).toBe(0.4);
    expect(p001.temPrimeiraFiada).toBe(false);
    expect(p001.comprimentoPrimeiraFiadaM).toBe(0);

    const p012 = DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-012')!;
    expect(p012.defaultConfig.nervuraCubeta).toBe(true);
    expect(p012.temPrimeiraFiada).toBe(true);

    // P-021 tem 16,24 m no levantamento e 13,21 m na 1ª fiada (3 portas de 1,01 m descontadas -> 4 trechos)
    const p021 = DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-021')!;
    expect(p021.defaultConfig.comprimentoM).toBe(16.24);
    expect(p021.comprimentoPrimeiraFiadaM).toBe(13.21);
    expect(p021.primeiraFiadaSegments?.length).toBe(4);
    expect(p021.primeiraFiadaDoorGaps?.length).toBe(3);

    // P-037 (entrada Studio 07, espelho de P-019): 2,50 m no levantamento e 1,49 m na 1ª fiada (porta de 1,01 m aberta)
    const p037 = DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-037')!;
    expect(p037.defaultConfig.comprimentoM).toBe(2.5);
    expect(p037.comprimentoPrimeiraFiadaM).toBe(1.49);
    expect(p037.primeiraFiadaSegments?.length).toBe(2);
    expect(p037.primeiraFiadaDoorGaps?.length).toBe(1);
  });

  it('mantém todos os encontros de paredes em topo reto (90°) sem sobreposição nem duplicação de cantos', () => {
    const masonryWalls = DEFAULT_FLOOR_PLAN.walls.filter((w) => !isChurrasqueiraElement(w));

    const polyArea = (pts: Array<[number, number]>) => {
      let a = 0;
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % pts.length];
        a += x1 * y2 - x2 * y1;
      }
      return Math.abs(a) / 2;
    };

    const getBbox = (pts: Array<[number, number]>) => {
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      return {
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
      };
    };

    // Expande paredes em L (segments3D) nos seus trechos retangulares exatos para validar 0 sobreposição real
    const allRects = masonryWalls.flatMap((w) => {
      if (w.id === 'P-104' || !w.polygon || polyArea(w.polygon) < 1) return [];
      if (w.segments3D && w.segments3D.length > 0) {
        return w.segments3D.map((s) => {
          const t = s.thickness ?? w.thickness;
          const isH = Math.abs(s.x2 - s.x1) >= Math.abs(s.y2 - s.y1);
          return isH
            ? {
                minX: Math.min(s.x1, s.x2),
                maxX: Math.max(s.x1, s.x2),
                minY: s.y1 - t / 2,
                maxY: s.y1 + t / 2,
              }
            : {
                minX: s.x1 - t / 2,
                maxX: s.x1 + t / 2,
                minY: Math.min(s.y1, s.y2),
                maxY: Math.max(s.y1, s.y2),
              };
        });
      }
      return [getBbox(w.polygon)];
    });

    // 1. Nenhuma parede ou perna de parede em L pode sobrepor outra nos cantos (0 sobreposições)
    let overlaps = 0;
    for (let i = 0; i < allRects.length; i++) {
      const a = allRects[i];
      for (let j = i + 1; j < allRects.length; j++) {
        const b = allRects[j];
        const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
        const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
        if (ox > 0.1 && oy > 0.1) overlaps++;
      }
    }
    expect(overlaps).toBe(0);

    // 2. Nenhum encontro parede-parede usa chanfro 45° (apenas P-098/P-099 no pilar chanfrado PIL-07 e P-104 inclinada)
    const wallsWithDiagonalEdges = masonryWalls
      .filter((w) => {
        const pts = w.polygon ?? [];
        for (let i = 0; i < pts.length; i++) {
          const [x1, y1] = pts[i];
          const [x2, y2] = pts[(i + 1) % pts.length];
          if (Math.hypot(x2 - x1, y2 - y1) < 0.01) continue;
          if (Math.abs(x2 - x1) >= 0.25 && Math.abs(y2 - y1) >= 0.25) return true;
        }
        return false;
      })
      .map((w) => w.id)
      .sort();
    expect(wallsWithDiagonalEdges).toEqual(['P-098', 'P-099', 'P-104']);

    // 3. Exemplo de parede unida em L (P-045 = antigo P-045 2,01m + P-046 0,34m = 2,35m): área/espessura bate exato (sem canto duplicado)
    const p045 = masonryWalls.find((w) => w.id === 'P-045')!;
    expect(Math.round((polyArea(p045.polygon!) / (p045.thickness * 100)) * 100) / 100).toBe(2.35);
    expect(p045.defaultConfig.comprimentoM).toBe(2.35);

    const p097 = masonryWalls.find((w) => w.id === 'P-097')!;
    const p037 = masonryWalls.find((w) => w.id === 'P-037')!;
    expect(getBbox(p097.polygon!)).toEqual({ minX: 2085, maxX: 2233, minY: 512, maxY: 531 });
    expect(getBbox(p037.polygon!)).toEqual({ minX: 2214, maxX: 2233, minY: 531, maxY: 781 });
  });

  it('usa o comprimento líquido da planta DWG da 1ª fiada (descontando vãos de portas) e ignora paredes sem 1ª fiada', () => {
    const p021 = DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-021')!;
    const p001 = DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'P-001')!;

    expect(resolveFirstCourseLengthM(p021.defaultConfig, p021)).toBe(13.21);
    expect(resolveFirstCourseLengthM(p001.defaultConfig, p001)).toBe(0);

    const execFiada: WallExecution = {
      status: 'finalizado',
      mesExecucao: '2026-11',
      pedreiroElevacaoId: 'ped-1',
      primeiraFiadaStatus: 'finalizado',
      mesExecucaoPrimeiraFiada: '2026-11',
      pedreiroPrimeiraFiadaId: 'ped-2',
      tipoPrimeiraFiadaId: 'tijolo-em-pe',
    };

    // Em P-021: 1ª fiada mede 13,21 m (R$ 132,10), enquanto levantamento usa 16,24 m descontando 19 cm da 1ª fiada
    const metricsP021 = calculateWallMetrics(
      p021.defaultConfig,
      execFiada,
      DEFAULT_ALVENARIA_SETTINGS,
      { temPrimeiraFiada: wallHasPrimeiraFiada(p021) }
    );
    expect(metricsP021.metrosLinearesPrimeiraFiada).toBe(13.21);
    expect(metricsP021.valorPrimeiraFiadaReais).toBe(132.1);
    expect(metricsP021.descontoPrimeiraFiadaM).toBe(0.19);

    // Em P-001 (retirada da planta da 1ª fiada): nunca contabiliza 1ª fiada nem desconta altura
    const metricsP001 = calculateWallMetrics(
      p001.defaultConfig,
      execFiada,
      DEFAULT_ALVENARIA_SETTINGS,
      { temPrimeiraFiada: wallHasPrimeiraFiada(p001) }
    );
    expect(metricsP001.metrosLinearesPrimeiraFiada).toBe(0);
    expect(metricsP001.descontoPrimeiraFiadaM).toBe(0);
    expect(metricsP001.temMarcacaoPrevia).toBe(false);

    // Ao marcar todos os 82 trechos válidos da 1ª fiada (77 paredes + 5 trechos de churrasqueira),
    // o pavimento atinge 100% e 177,53 m lineares (171,18 m paredes + 6,35 m churrasqueiras)
    const medicoesTodas: Record<string, WallExecution> = {};
    for (const w of DEFAULT_FLOOR_PLAN.walls) {
      if (wallHasPrimeiraFiada(w)) {
        medicoesTodas[w.id] = {
          status: 'nao_iniciado',
          mesExecucao: '2026-11',
          pedreiroElevacaoId: '',
          primeiraFiadaStatus: 'finalizado',
          mesExecucaoPrimeiraFiada: '2026-11',
          pedreiroPrimeiraFiadaId: 'ped-2',
          tipoPrimeiraFiadaId: 'tijolo-em-pe',
        };
      }
    }
    const fullFloor: FloorData = {
      id: 'pav-01',
      numero: 1,
      nome: 'Pavimento Tipo 01',
      wallsConfig: {},
      alvenariaMedicoes: medicoesTodas,
    };
    const progress = calculateFloorProgress(
      fullFloor,
      DEFAULT_FLOOR_PLAN.walls,
      DEFAULT_ALVENARIA_SETTINGS
    );
    expect(progress.totalParedes).toBe(87);
    expect(progress.totalParedesPrimeiraFiada).toBe(82);
    expect(progress.totalChurrasqueirasUnidades).toBe(7);
    expect(progress.primeiraFiadaFinalizadas).toBe(82);
    expect(progress.percentualPrimeiraFiada).toBe(100);
    expect(progress.metrosPrimeiraFiadaExecutados).toBe(176.52);
  });

  it('mede churrasqueiras por unidade no levantamento e por metro linear nos trechos exatos da 1ª fiada', () => {
    const churrDupla = DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'CHURR-03')!;
    const churrSimples = DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'CHURR-01')!;

    const floor: FloorData = {
      id: 'pav-01',
      numero: 1,
      nome: 'Pavimento Tipo 01',
      wallsConfig: {},
      alvenariaMedicoes: {
        'CHURR-03': {
          status: 'finalizado',
          mesExecucao: '2026-11',
          pedreiroElevacaoId: 'ped-carlos',
          primeiraFiadaStatus: 'nao_iniciado',
          pedreiroPrimeiraFiadaId: '',
        },
        'CHURR-01': {
          status: 'finalizado',
          mesExecucao: '2026-11',
          pedreiroElevacaoId: 'ped-carlos',
          primeiraFiadaStatus: 'finalizado',
          mesExecucaoPrimeiraFiada: '2026-11',
          pedreiroPrimeiraFiadaId: 'ped-fiada',
          tipoPrimeiraFiadaId: 'bloco-sical',
        },
      },
    };

    // Com valor unitário em branco (padrão inicial): contabiliza 3 unidades e R$ 0,00 sem inflar m²
    const semPreco = calculatePedreiroMeasurement(
      'ped-carlos',
      [floor],
      [churrDupla, churrSimples],
      DEFAULT_ALVENARIA_SETTINGS,
      '2026-11'
    );
    expect(semPreco.churrasqueirasUnidades).toBe(3);
    expect(semPreco.areaElevacaoM2).toBe(0);
    expect(semPreco.valorChurrasqueirasReais).toBe(0);

    // Após definir R$ 350,00 por unidade de churrasqueira nas Configurações: 3 un. = R$ 1.050,00
    const comPreco = calculatePedreiroMeasurement(
      'ped-carlos',
      [floor],
      [churrDupla, churrSimples],
      { ...DEFAULT_ALVENARIA_SETTINGS, precoUnidadeChurrasqueira: 350 },
      '2026-11'
    );
    expect(comPreco.churrasqueirasUnidades).toBe(3);
    expect(comPreco.valorChurrasqueirasReais).toBe(1050);
    expect(comPreco.valorTotalAPagarReais).toBe(1050);

    // Pedreiro da 1ª fiada recebe 1,37 m lineares do trecho de CHURR-01 (R$ 13,70) com 0 m² de elevação
    const pedreiroFiada = calculatePedreiroMeasurement(
      'ped-fiada',
      [floor],
      [churrDupla, churrSimples],
      { ...DEFAULT_ALVENARIA_SETTINGS, precoUnidadeChurrasqueira: 350 },
      '2026-11'
    );
    expect(pedreiroFiada.metrosPrimeiraFiada).toBe(1.37);
    expect(pedreiroFiada.valorPrimeiraFiadaReais).toBe(13.7);
    expect(pedreiroFiada.areaElevacaoM2).toBe(0);
    expect(pedreiroFiada.churrasqueirasUnidades).toBe(0);
    expect(pedreiroFiada.valorTotalAPagarReais).toBe(13.7);
  });

  it('NÃO desconta 1ª fiada quando o levantamento é feito sem 1ª fiada concluída', () => {
    const execution: WallExecution = {
      status: 'finalizado',
      mesExecucao: '2026-11',
      pedreiroElevacaoId: 'ped-1',
      primeiraFiadaStatus: 'nao_iniciado',
      pedreiroPrimeiraFiadaId: '',
    };

    expect(isPrimeiraFiadaConcluida(execution)).toBe(false);
    const res = calculateWallMetrics(baseWallConfig, execution, DEFAULT_ALVENARIA_SETTINGS);

    // 2.85 - 0.40 (viga) = 2.45 m -> 4.0 * 2.45 = 9.80 m² (altura integral sem 1ª fiada)
    expect(res.alturaEfetivaM).toBe(2.45);
    expect(res.areaElevacaoM2).toBe(9.8);
    expect(res.temMarcacaoPrevia).toBe(false);
    expect(res.metrosLinearesPrimeiraFiada).toBe(0);
    expect(res.valorElevacaoReais).toBe(156.8);
  });

  it('identifica automaticamente a 1ª fiada feita e desconta a altura definida na aba 1ª Fiada', () => {
    const execution: WallExecution = {
      status: 'finalizado',
      mesExecucao: '2026-11',
      pedreiroElevacaoId: 'ped-1',
      primeiraFiadaStatus: 'finalizado',
      mesExecucaoPrimeiraFiada: '2026-10',
      pedreiroPrimeiraFiadaId: 'ped-2',
      tipoPrimeiraFiadaId: 'bloco-sical', // 20 cm escolhidos na aba 1ª Fiada
    };

    expect(isPrimeiraFiadaConcluida(execution)).toBe(true);
    const res = calculateWallMetrics(baseWallConfig, execution, DEFAULT_ALVENARIA_SETTINGS);

    // 2.85 - 0.40 (viga) - 0.20 (Bloco Sical definido na aba 1ª fiada) = 2.25 m -> 4.0 * 2.25 = 9.00 m²
    expect(res.temMarcacaoPrevia).toBe(true);
    expect(res.descontoPrimeiraFiadaM).toBe(0.2);
    expect(res.alturaEfetivaM).toBe(2.25);
    expect(res.areaElevacaoM2).toBe(9.0);
    expect(res.metrosLinearesPrimeiraFiada).toBe(4.0);
    expect(res.valorElevacaoReais).toBe(144.0);
    expect(res.valorPrimeiraFiadaReais).toBe(40.0);
  });

  it('soma 24 cm da nervura de cubeta e +8 cm no Pavimento Tipo 14 (IFC TQS)', () => {
    const wallWithCubeta: WallTechnicalConfig = {
      ...baseWallConfig,
      alturaVigaM: 0,
      tipoPrimeiraFiadaId: 'bloco-sical', // 20 cm
      nervuraCubeta: true,
    };

    const execution: WallExecution = {
      status: 'finalizado',
      mesExecucao: '2026-11',
      pedreiroElevacaoId: 'ped-1',
      primeiraFiadaStatus: 'finalizado',
      pedreiroPrimeiraFiadaId: EXTERNAL_FIRST_COURSE_MARKER,
    };

    const resTipo1 = calculateWallMetrics(wallWithCubeta, execution, DEFAULT_ALVENARIA_SETTINGS, {
      pavimentoNumero: 1,
    });
    expect(resTipo1.acrescimoCubetaM).toBe(0.24);
    expect(resTipo1.alturaEfetivaM).toBe(2.89);
    expect(resTipo1.areaElevacaoM2).toBe(11.56);
    expect(resTipo1.metrosLinearesPrimeiraFiada).toBe(0);

    const resTipo14 = calculateWallMetrics(wallWithCubeta, execution, DEFAULT_ALVENARIA_SETTINGS, {
      pavimentoNumero: 14,
    });
    expect(resTipo14.peDireitoBaseM).toBe(2.93);
    expect(resTipo14.alturaEfetivaM).toBe(2.97);
    expect(resTipo14.areaElevacaoM2).toBe(11.88);
  });

  it('contabiliza 1ª fiada independentemente do levantamento (mesmo se o levantamento não começou)', () => {
    const planWalls: PlanWallGeometry[] = [
      {
        id: 'P-001',
        label: 'Parede 01',
        studio: 'Studio 01',
        x1: 0,
        y1: 0,
        x2: 200,
        y2: 0,
        thickness: 10,
        defaultConfig: baseWallConfig,
      },
    ];

    const floors: FloorData[] = [
      {
        id: 'pav-01',
        numero: 1,
        nome: 'Pavimento Tipo 01',
        wallsConfig: {},
        alvenariaMedicoes: {
          'P-001': {
            status: 'nao_iniciado',
            mesExecucao: '2026-11',
            pedreiroElevacaoId: '',
            primeiraFiadaStatus: 'finalizado',
            mesExecucaoPrimeiraFiada: '2026-10',
            pedreiroPrimeiraFiadaId: 'ped-carlos',
            tipoPrimeiraFiadaId: 'tijolo-em-pe',
          },
        },
      },
    ];

    const carlosOutubro = calculatePedreiroMeasurement(
      'ped-carlos',
      floors,
      planWalls,
      DEFAULT_ALVENARIA_SETTINGS,
      '2026-10'
    );
    expect(carlosOutubro.metrosPrimeiraFiada).toBe(4.0);
    expect(carlosOutubro.valorPrimeiraFiadaReais).toBe(40.0);
    expect(carlosOutubro.areaElevacaoM2).toBe(0);

    const progress = calculateFloorProgress(floors[0], planWalls, DEFAULT_ALVENARIA_SETTINGS);
    expect(progress.percentualPrimeiraFiada).toBe(100);
    expect(progress.percentualConcluido).toBe(0);
    expect(progress.metrosPrimeiraFiadaExecutados).toBe(4.0);
  });

  it('soma ajuda de custo mensal configurada por pedreiro no valor total a pagar do mês', () => {
    const settingsComAjuda = {
      ...DEFAULT_ALVENARIA_SETTINGS,
      ajudasCustoPorPedreiro: {
        'ped-carlos': { valorMensal: 350, descricao: 'Transporte e alimentação' },
      },
    };

    const planWalls: PlanWallGeometry[] = [
      {
        id: 'P-005',
        label: 'Parede 05',
        studio: 'Studio 02',
        x1: 0,
        y1: 0,
        x2: 200,
        y2: 0,
        thickness: 14,
        defaultConfig: baseWallConfig,
      },
    ];

    const floors: FloorData[] = [
      {
        id: 'pav-01',
        numero: 1,
        nome: 'Pavimento Tipo 01',
        wallsConfig: {},
        alvenariaMedicoes: {
          'P-005': {
            status: 'nao_iniciado',
            mesExecucao: '2026-11',
            pedreiroElevacaoId: '',
            primeiraFiadaStatus: 'finalizado',
            mesExecucaoPrimeiraFiada: '2026-11',
            pedreiroPrimeiraFiadaId: 'ped-carlos',
            tipoPrimeiraFiadaId: 'tijolo-em-pe',
          },
        },
      },
    ];

    const mensal = calculatePedreiroMeasurement(
      'ped-carlos',
      floors,
      planWalls,
      settingsComAjuda,
      '2026-11'
    );
    expect(mensal.valorTotalReais).toBe(40.0);
    expect(mensal.valorAjudaCustoReais).toBe(350.0);
    expect(mensal.descricaoAjudaCusto).toBe('Transporte e alimentação');
    expect(mensal.valorTotalAPagarReais).toBe(390.0);

    // Sem ajuda configurada para outro pedreiro, valor a pagar = produção
    const semAjuda = calculatePedreiroMeasurement(
      'ped-outro',
      floors,
      planWalls,
      settingsComAjuda,
      '2026-11'
    );
    expect(semAjuda.valorAjudaCustoReais).toBe(0);
    expect(semAjuda.valorTotalAPagarReais).toBe(0);
  });

  it('divide igualmente m², metros da 1ª fiada, churrasqueiras e valor quando 2 ou mais pedreiros trabalham juntos', () => {
    const wall: PlanWallGeometry = {
      id: 'P-005',
      label: 'Parede 05',
      studio: 'Studio 02',
      x1: 0,
      y1: 0,
      x2: 400,
      y2: 0,
      thickness: 14,
      defaultConfig: baseWallConfig, // 4.0 m, viga 0.40 m -> sem 1ª fiada = 9.80 m² (R$ 156,80); com 1ª fiada (19 cm) = 9.04 m² (R$ 144,64) + 4.0 m (R$ 40,00)
    };
    const churrDupla = DEFAULT_FLOOR_PLAN.walls.find((w) => w.id === 'CHURR-03')!; // 2 unidades

    const floors: FloorData[] = [
      {
        id: 'pav-01',
        numero: 1,
        nome: 'Pavimento Tipo 01',
        wallsConfig: {},
        alvenariaMedicoes: {
          'P-005': {
            status: 'finalizado',
            mesExecucao: '2026-11',
            pedreiroElevacaoId: 'ped-a',
            pedreiroElevacaoIds: ['ped-a', 'ped-b'], // 2 pedreiros juntos -> 50% cada
            primeiraFiadaStatus: 'finalizado',
            mesExecucaoPrimeiraFiada: '2026-11',
            pedreiroPrimeiraFiadaId: 'ped-a',
            pedreiroPrimeiraFiadaIds: ['ped-a', 'ped-b'], // 2 pedreiros juntos -> 50% cada
            tipoPrimeiraFiadaId: 'bloco-sical', // 20 cm -> H = 2.85 - 0.40 - 0.20 = 2.25 m -> 9.00 m² (R$ 144,00) + 4.00 m (R$ 40,00)
          },
          'CHURR-03': {
            status: 'finalizado',
            mesExecucao: '2026-11',
            pedreiroElevacaoId: 'ped-a',
            pedreiroElevacaoIds: ['ped-a', 'ped-b'], // 2 unidades divididas -> 1 un. cada
            primeiraFiadaStatus: 'nao_iniciado',
            pedreiroPrimeiraFiadaId: '',
          },
        },
      },
    ];

    const settingsComChurr = {
      ...DEFAULT_ALVENARIA_SETTINGS,
      precoUnidadeChurrasqueira: 300,
    };

    const medA = calculatePedreiroMeasurement('ped-a', floors, [wall, churrDupla], settingsComChurr, '2026-11');
    const medB = calculatePedreiroMeasurement('ped-b', floors, [wall, churrDupla], settingsComChurr, '2026-11');

    // Cada pedreiro recebe exatamente 50%: 4,50 m² (R$ 72,00) + 2,00 m 1ª fiada (R$ 20,00) + 1 un. churr. (R$ 300,00) = R$ 392,00
    expect(medA.areaElevacaoM2).toBe(4.5);
    expect(medA.valorElevacaoReais).toBe(72);
    expect(medA.metrosPrimeiraFiada).toBe(2);
    expect(medA.valorPrimeiraFiadaReais).toBe(20);
    expect(medA.churrasqueirasUnidades).toBe(1);
    expect(medA.valorChurrasqueirasReais).toBe(300);
    expect(medA.valorTotalAPagarReais).toBe(392);

    expect(medB.areaElevacaoM2).toBe(4.5);
    expect(medB.valorElevacaoReais).toBe(72);
    expect(medB.metrosPrimeiraFiada).toBe(2);
    expect(medB.valorPrimeiraFiadaReais).toBe(20);
    expect(medB.churrasqueirasUnidades).toBe(1);
    expect(medB.valorChurrasqueirasReais).toBe(300);
    expect(medB.valorTotalAPagarReais).toBe(392);

    // Soma dos dois pedreiros = 100% exato da parede + churrasqueira (sem duplicar nem perder centavos)
    expect(medA.valorTotalAPagarReais + medB.valorTotalAPagarReais).toBe(144 + 40 + 600);
  });

  it('vincula múltiplos pedreiros e status resolvido em pendências e advertências mantendo retrocompatibilidade', () => {
    const legacyAdv: { pedreiroId: string; resolvido?: boolean } = { pedreiroId: 'ped-1' };
    const multiAdv = {
      pedreiroId: 'ped-1',
      pedreiroIds: ['ped-1', 'ped-2', 'ped-1'],
      resolvido: true,
    };
    const pedreiros = [
      { id: 'ped-1', nome: 'Carlos' },
      { id: 'ped-2', nome: 'Alex' },
    ];

    expect(getOccurrencePedreiroIds(legacyAdv)).toEqual(['ped-1']);
    expect(hasOccurrencePedreiro(legacyAdv, 'ped-1')).toBe(true);
    expect(hasOccurrencePedreiro(legacyAdv, 'ped-2')).toBe(false);
    expect(isAdvertenciaResolvida(legacyAdv)).toBe(false);

    expect(getOccurrencePedreiroIds(multiAdv)).toEqual(['ped-1', 'ped-2']);
    expect(hasOccurrencePedreiro(multiAdv, 'ped-2')).toBe(true);
    expect(formatOccurrencePedreiros(multiAdv, pedreiros)).toBe('Carlos, Alex');
    expect(isAdvertenciaResolvida(multiAdv)).toBe(true);
  });
});
