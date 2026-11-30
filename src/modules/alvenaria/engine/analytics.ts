import type {
  AdvertenciaRecord,
  AlvenariaSettings,
  FloorData,
  FloorProgressSummary,
  Pedreiro,
  PlanWallGeometry,
  RetrabalhoRecord,
} from '../../../types/domain';
import {
  calculateFloorProgress,
  calculatePedreiroMeasurement,
  calculateWallMetrics,
  getReworkStatus,
  hasOccurrencePedreiro,
  isChurrasqueiraElement,
  isPrimeiraFiadaConcluida,
  resolveWallConfig,
  wallHasPrimeiraFiada,
} from './calculations';

export interface FloorAnalyticsRow extends FloorProgressSummary {
  retrabalhosCount: number;
  retrabalhosPendentesCount: number;
  retrabalhosDeixadosParaTrasCount: number;
  advertenciasCount: number;
}

export interface MonthlyProductionPoint {
  mesKey: string; // 'YYYY-MM'
  areaElevacaoM2: number;
  metrosPrimeiraFiada: number;
  valorTotalReais: number;
  paredesFinalizadas: number;
}

export interface PedreiroAnalyticsRow {
  pedreiro: Pedreiro;
  areaMensalM2: number;
  metrosMensalPrimeiraFiada: number;
  churrasqueirasMensalUnidades: number;
  valorMensalReais: number;
  valorAjudaCustoMensalReais: number;
  descricaoAjudaCusto?: string;
  valorAPagarMensalReais: number;
  areaAcumuladaM2: number;
  metrosAcumuladoPrimeiraFiada: number;
  churrasqueirasAcumuladoUnidades: number;
  valorAcumuladoReais: number;
  retrabalhosCount: number;
  retrabalhosPendentesCount: number;
  retrabalhosDeixadosParaTrasCount: number;
  advertenciasCount: number;
}

export interface ObraAnalyticsSummary {
  totalParedes: number;
  totalParedesPrimeiraFiada: number;
  paredesFinalizadas: number;
  percentualGlobal: number;
  primeiraFiadaFinalizadas: number;
  percentualPrimeiraFiadaGlobal: number;
  totalChurrasqueirasUnidades: number;
  churrasqueirasExecutadasUnidades: number;
  areaExecutadaM2: number;
  areaTotalEstimadaM2: number;
  metrosPrimeiraFiadaExecutados: number;
  valorExecutadoReais: number;
  areaMesAtualM2: number;
  metrosPrimeiraFiadaMesAtual: number;
  valorMesAtualReais: number;
  totalRetrabalhos: number;
  retrabalhosPendentesCount: number;
  retrabalhosDeixadosParaTrasCount: number;
  retrabalhosConcluidosCount: number;
  totalAdvertencias: number;
  porPavimento: FloorAnalyticsRow[];
  evolucaoMensal: MonthlyProductionPoint[];
  porPedreiro: PedreiroAnalyticsRow[];
}

/**
 * Calcula todos os indicadores analíticos da obra (14 pavimentos tipo)
 * para abastecer a Visão Geral, a Torre 3D, os 3 modelos de PDF e o Google Planilhas.
 */
export function buildObraAnalytics(params: {
  floors: FloorData[];
  planWalls: PlanWallGeometry[];
  settings: AlvenariaSettings;
  pedreiros: Pedreiro[];
  retrabalhos: RetrabalhoRecord[];
  advertencias: AdvertenciaRecord[];
  mesReferencia?: string;
}): ObraAnalyticsSummary {
  const {
    floors,
    planWalls,
    settings,
    pedreiros,
    retrabalhos,
    advertencias,
    mesReferencia,
  } = params;

  const porPavimento: FloorAnalyticsRow[] = [];
  const monthlyMap = new Map<string, MonthlyProductionPoint>();

  let totalParedes = 0;
  let totalParedesPrimeiraFiada = 0;
  let paredesFinalizadas = 0;
  let primeiraFiadaFinalizadas = 0;
  let totalChurrasqueirasUnidades = 0;
  let churrasqueirasExecutadasUnidades = 0;
  let areaExecutadaM2 = 0;
  let areaTotalEstimadaM2 = 0;
  let metrosPrimeiraFiadaExecutados = 0;
  let valorExecutadoReais = 0;

  let areaMesAtualM2 = 0;
  let metrosPrimeiraFiadaMesAtual = 0;
  let valorMesAtualReais = 0;

  const sortedFloors = [...floors].sort((a, b) => a.numero - b.numero);

  for (const floor of sortedFloors) {
    const progress = calculateFloorProgress(floor, planWalls, settings);
    const floorReworks = retrabalhos.filter((r) => r.pavimentoNumero === floor.numero);
    const retrabalhosPendentesCount = floorReworks.filter(
      (r) => getReworkStatus(r) === 'pendente'
    ).length;
    const retrabalhosDeixadosParaTrasCount = floorReworks.filter(
      (r) => getReworkStatus(r) === 'deixado_para_tras'
    ).length;
    const advertenciasCount = advertencias.filter(
      (a) => a.pavimentoNumero === floor.numero
    ).length;

    porPavimento.push({
      ...progress,
      retrabalhosCount: floorReworks.length,
      retrabalhosPendentesCount,
      retrabalhosDeixadosParaTrasCount,
      advertenciasCount,
    });

    totalParedes += progress.totalParedes;
    totalParedesPrimeiraFiada += progress.totalParedesPrimeiraFiada;
    paredesFinalizadas += progress.paredesFinalizadas;
    primeiraFiadaFinalizadas += progress.primeiraFiadaFinalizadas;
    totalChurrasqueirasUnidades += progress.totalChurrasqueirasUnidades;
    churrasqueirasExecutadasUnidades += progress.churrasqueirasExecutadasUnidades;
    areaExecutadaM2 += progress.areaExecutadaM2;
    areaTotalEstimadaM2 += progress.areaTotalEstimadaM2;
    metrosPrimeiraFiadaExecutados += progress.metrosPrimeiraFiadaExecutados;
    valorExecutadoReais += progress.valorExecutadoReais;

    // Agrupamento mensal separado para levantamento, 1ª fiada e churrasqueiras
    for (const wall of planWalls) {
      const exec = floor.alvenariaMedicoes?.[wall.id];
      if (!exec) continue;

      const isChurr = isChurrasqueiraElement(wall);
      const hasFiada = wallHasPrimeiraFiada(wall);
      const levDone = exec.status === 'finalizado';
      const fiadaDone = hasFiada && isPrimeiraFiadaConcluida(exec);
      if (!levDone && !fiadaDone) continue;

      const cfg = resolveWallConfig(floor, wall);
      const calc = calculateWallMetrics(cfg, exec, settings, {
        pavimentoNumero: floor.numero,
        temPrimeiraFiada: hasFiada,
        isChurrasqueira: isChurr,
        quantidadeUnidades: wall.quantidadeUnidades,
      });

      if (isChurr) {
        if (levDone) {
          const mesChurr = exec.mesExecucao || 'Sem data';
          const curr = monthlyMap.get(mesChurr) ?? {
            mesKey: mesChurr,
            areaElevacaoM2: 0,
            metrosPrimeiraFiada: 0,
            valorTotalReais: 0,
            paredesFinalizadas: 0,
          };
          curr.valorTotalReais = round2(curr.valorTotalReais + calc.valorChurrasqueiraReais);
          monthlyMap.set(mesChurr, curr);

          if (!mesReferencia || mesChurr === mesReferencia) {
            valorMesAtualReais += calc.valorChurrasqueiraReais;
          }
        }
        if (fiadaDone) {
          const mes1a = exec.mesExecucaoPrimeiraFiada || exec.mesExecucao || 'Sem data';
          const curr = monthlyMap.get(mes1a) ?? {
            mesKey: mes1a,
            areaElevacaoM2: 0,
            metrosPrimeiraFiada: 0,
            valorTotalReais: 0,
            paredesFinalizadas: 0,
          };
          curr.metrosPrimeiraFiada = round2(
            curr.metrosPrimeiraFiada + calc.metrosLinearesPrimeiraFiada
          );
          curr.valorTotalReais = round2(curr.valorTotalReais + calc.valorPrimeiraFiadaReais);
          monthlyMap.set(mes1a, curr);

          if (!mesReferencia || mes1a === mesReferencia) {
            metrosPrimeiraFiadaMesAtual += calc.metrosLinearesPrimeiraFiada;
            valorMesAtualReais += calc.valorPrimeiraFiadaReais;
          }
        }
        continue;
      }

      if (levDone) {
        const mesLev = exec.mesExecucao || 'Sem data';
        const curr = monthlyMap.get(mesLev) ?? {
          mesKey: mesLev,
          areaElevacaoM2: 0,
          metrosPrimeiraFiada: 0,
          valorTotalReais: 0,
          paredesFinalizadas: 0,
        };
        curr.areaElevacaoM2 = round2(curr.areaElevacaoM2 + calc.areaElevacaoM2);
        curr.valorTotalReais = round2(curr.valorTotalReais + calc.valorElevacaoReais);
        curr.paredesFinalizadas += 1;
        monthlyMap.set(mesLev, curr);

        if (!mesReferencia || mesLev === mesReferencia) {
          areaMesAtualM2 += calc.areaElevacaoM2;
          valorMesAtualReais += calc.valorElevacaoReais;
        }
      }

      if (fiadaDone) {
        const mes1a = exec.mesExecucaoPrimeiraFiada || exec.mesExecucao || 'Sem data';
        const curr = monthlyMap.get(mes1a) ?? {
          mesKey: mes1a,
          areaElevacaoM2: 0,
          metrosPrimeiraFiada: 0,
          valorTotalReais: 0,
          paredesFinalizadas: 0,
        };
        curr.metrosPrimeiraFiada = round2(
          curr.metrosPrimeiraFiada + calc.metrosLinearesPrimeiraFiada
        );
        curr.valorTotalReais = round2(curr.valorTotalReais + calc.valorPrimeiraFiadaReais);
        monthlyMap.set(mes1a, curr);

        if (!mesReferencia || mes1a === mesReferencia) {
          metrosPrimeiraFiadaMesAtual += calc.metrosLinearesPrimeiraFiada;
          valorMesAtualReais += calc.valorPrimeiraFiadaReais;
        }
      }
    }
  }

  const evolucaoMensal = Array.from(monthlyMap.values()).sort((a, b) =>
    a.mesKey.localeCompare(b.mesKey)
  );

  const porPedreiro: PedreiroAnalyticsRow[] = pedreiros
    .map((pedreiro) => {
      const mensal = calculatePedreiroMeasurement(
        pedreiro.id,
        sortedFloors,
        planWalls,
        settings,
        mesReferencia
      );
      const acumulado = calculatePedreiroMeasurement(
        pedreiro.id,
        sortedFloors,
        planWalls,
        settings
      );

      const pedReworks = retrabalhos.filter((r) => hasOccurrencePedreiro(r, pedreiro.id));

      return {
        pedreiro,
        areaMensalM2: mensal.areaElevacaoM2,
        metrosMensalPrimeiraFiada: mensal.metrosPrimeiraFiada,
        churrasqueirasMensalUnidades: mensal.churrasqueirasUnidades,
        valorMensalReais: mensal.valorTotalReais,
        valorAjudaCustoMensalReais: mensal.valorAjudaCustoReais,
        descricaoAjudaCusto: mensal.descricaoAjudaCusto,
        valorAPagarMensalReais: mensal.valorTotalAPagarReais,
        areaAcumuladaM2: acumulado.areaElevacaoM2,
        metrosAcumuladoPrimeiraFiada: acumulado.metrosPrimeiraFiada,
        churrasqueirasAcumuladoUnidades: acumulado.churrasqueirasUnidades,
        valorAcumuladoReais: acumulado.valorTotalReais,
        retrabalhosCount: pedReworks.length,
        retrabalhosPendentesCount: pedReworks.filter(
          (r) => getReworkStatus(r) === 'pendente'
        ).length,
        retrabalhosDeixadosParaTrasCount: pedReworks.filter(
          (r) => getReworkStatus(r) === 'deixado_para_tras'
        ).length,
        advertenciasCount: advertencias.filter((a) => hasOccurrencePedreiro(a, pedreiro.id)).length,
      };
    })
    .sort((a, b) => b.valorAcumuladoReais - a.valorAcumuladoReais);

  const retrabalhosPendentesCount = retrabalhos.filter(
    (r) => getReworkStatus(r) === 'pendente'
  ).length;
  const retrabalhosDeixadosParaTrasCount = retrabalhos.filter(
    (r) => getReworkStatus(r) === 'deixado_para_tras'
  ).length;
  const retrabalhosConcluidosCount = retrabalhos.filter(
    (r) => getReworkStatus(r) === 'concluido'
  ).length;

  const percentualGlobal =
    totalParedes > 0 ? Math.round((paredesFinalizadas / totalParedes) * 100) : 0;
  const percentualPrimeiraFiadaGlobal =
    totalParedesPrimeiraFiada > 0
      ? Math.round((primeiraFiadaFinalizadas / totalParedesPrimeiraFiada) * 100)
      : 0;

  return {
    totalParedes,
    totalParedesPrimeiraFiada,
    paredesFinalizadas,
    percentualGlobal,
    primeiraFiadaFinalizadas,
    percentualPrimeiraFiadaGlobal,
    totalChurrasqueirasUnidades,
    churrasqueirasExecutadasUnidades,
    areaExecutadaM2: round2(areaExecutadaM2),
    areaTotalEstimadaM2: round2(areaTotalEstimadaM2),
    metrosPrimeiraFiadaExecutados: round2(metrosPrimeiraFiadaExecutados),
    valorExecutadoReais: round2(valorExecutadoReais),
    areaMesAtualM2: round2(areaMesAtualM2),
    metrosPrimeiraFiadaMesAtual: round2(metrosPrimeiraFiadaMesAtual),
    valorMesAtualReais: round2(valorMesAtualReais),
    totalRetrabalhos: retrabalhos.length,
    retrabalhosPendentesCount,
    retrabalhosDeixadosParaTrasCount,
    retrabalhosConcluidosCount,
    totalAdvertencias: advertencias.length,
    porPavimento,
    evolucaoMensal,
    porPedreiro,
  };
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
