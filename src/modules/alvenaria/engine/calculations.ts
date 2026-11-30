import {
  EXTERNAL_FIRST_COURSE_MARKER,
  type AlvenariaSettings,
  type FloorData,
  type FloorProgressSummary,
  type PedreiroFloorBreakdown,
  type PedreiroMeasurementSummary,
  type PlanWallGeometry,
  type ReworkStatus,
  type RetrabalhoRecord,
  type WallCalculationResult,
  type WallExecution,
  type WallTechnicalConfig,
} from '../../../types/domain';

export const TOTAL_PAVIMENTOS_TIPO = 14;
export const STUDIOS_POR_PAVIMENTO = 7;

export const DEFAULT_ALVENARIA_SETTINGS: AlvenariaSettings = {
  precoM2Elevacao: 16.0,
  precoMLinearPrimeiraFiada: 10.0,
  // Projeto NEW LIFE Studios (New Life Studios 2025-02-06.IFC): 3,15 m piso a piso - 0,30 m laje Atex 800 = 2,85 m
  peDireitoPadraoM: 2.85,
  // Valor padrão editável para nervura de cubeta da laje (cm)
  alturaNervuraCubetaCm: 24,
  // Acréscimo estrutural do 14º pavimento tipo no projeto TQS (+8 cm)
  acrescimoTipo14Cm: 8,
  descontarVaosGlobal: false,
  tiposPrimeiraFiada: [
    { id: 'bloco-sical', nome: 'Bloco Sical', alturaCm: 20, ativo: true },
    { id: 'tijolo-em-pe', nome: 'Tijolo Cerâmico em Pé', alturaCm: 19, ativo: true },
    { id: 'tijolo-deitado', nome: 'Tijolo Cerâmico Deitado', alturaCm: 14, ativo: true },
  ],
};

export function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function createEmptyWallExecution(defaultMonth = getCurrentMonthKey()): WallExecution {
  return {
    status: 'nao_iniciado',
    mesExecucao: defaultMonth,
    pedreiroElevacaoId: '',
    primeiraFiadaStatus: 'nao_iniciado',
    mesExecucaoPrimeiraFiada: defaultMonth,
    pedreiroPrimeiraFiadaId: '',
  };
}

/**
 * Identifica se o elemento clicável da planta é uma churrasqueira (medida por unidade, não em m²).
 */
export function isChurrasqueiraElement(wall?: Pick<PlanWallGeometry, 'kind'>): boolean {
  return wall?.kind === 'churrasqueira';
}

/**
 * Resolve a quantidade de unidades de churrasqueira do bloco (1 simples, 2 dupla nas pontas).
 */
export function resolveChurrasqueiraUnits(
  config?: Pick<WallTechnicalConfig, 'quantidadeUnidades'>,
  wall?: Pick<PlanWallGeometry, 'quantidadeUnidades'>
): number {
  const raw = config?.quantidadeUnidades ?? wall?.quantidadeUnidades ?? 1;
  return Math.max(1, Math.round(Number(raw) || 1));
}

/**
 * Indica se a parede ou trecho de churrasqueira existe na planta da 1ª fiada
 * (true por padrão; false para paredes retiradas no projeto DWG da 1ª fiada).
 */
export function wallHasPrimeiraFiada(
  wall?: Pick<PlanWallGeometry, 'temPrimeiraFiada' | 'kind'>
): boolean {
  return wall?.temPrimeiraFiada !== false;
}

/**
 * Resolve o comprimento linear líquido da 1ª fiada (em metros), já descontando os vãos das
 * portas extraídos da planta DWG da 1ª fiada (`primeira fiada dwg.dwg`).
 */
export function resolveFirstCourseLengthM(
  config: WallTechnicalConfig,
  wall?: Pick<PlanWallGeometry, 'temPrimeiraFiada' | 'comprimentoPrimeiraFiadaM'>
): number {
  if (wall && wall.temPrimeiraFiada === false) return 0;
  if (
    typeof config.comprimentoPrimeiraFiadaM === 'number' &&
    Number.isFinite(config.comprimentoPrimeiraFiadaM) &&
    config.comprimentoPrimeiraFiadaM >= 0
  ) {
    return config.comprimentoPrimeiraFiadaM;
  }
  if (
    wall &&
    typeof wall.comprimentoPrimeiraFiadaM === 'number' &&
    Number.isFinite(wall.comprimentoPrimeiraFiadaM) &&
    wall.comprimentoPrimeiraFiadaM >= 0
  ) {
    return wall.comprimentoPrimeiraFiadaM;
  }
  return Math.max(0, Number(config.comprimentoM) || 0);
}

/**
 * Retorna a lista deduplicada de IDs de pedreiros vinculados ao Levantamento desta parede.
 * Retrocompatível com registros antigos que possuem apenas `pedreiroElevacaoId`.
 */
export function getElevacaoPedreiroIds(execution?: WallExecution): string[] {
  if (!execution) return [];
  if (Array.isArray(execution.pedreiroElevacaoIds)) {
    return Array.from(
      new Set(execution.pedreiroElevacaoIds.map((id) => id.trim()).filter(Boolean))
    );
  }
  const single = execution.pedreiroElevacaoId?.trim();
  return single ? [single] : [];
}

/**
 * Retorna a lista deduplicada de IDs de pedreiros vinculados à 1ª Fiada desta parede.
 * Retrocompatível com registros antigos que possuem apenas `pedreiroPrimeiraFiadaId`.
 */
export function getPrimeiraFiadaPedreiroIds(execution?: WallExecution): string[] {
  if (!execution) return [];
  if (Array.isArray(execution.pedreiroPrimeiraFiadaIds)) {
    return Array.from(
      new Set(execution.pedreiroPrimeiraFiadaIds.map((id) => id.trim()).filter(Boolean))
    );
  }
  const single = execution.pedreiroPrimeiraFiadaId?.trim();
  return single ? [single] : [];
}

export function hasElevacaoPedreiro(
  execution: WallExecution | undefined,
  pedreiroId: string
): boolean {
  if (!pedreiroId) return false;
  return getElevacaoPedreiroIds(execution).includes(pedreiroId);
}

export function hasPrimeiraFiadaPedreiro(
  execution: WallExecution | undefined,
  pedreiroId: string
): boolean {
  if (!pedreiroId) return false;
  return getPrimeiraFiadaPedreiroIds(execution).includes(pedreiroId);
}

/**
 * Identifica automaticamente se a 1ª fiada (marcação) desta parede foi concluída.
 * Se o levantamento foi finalizado sem a 1ª fiada estar finalizada, significa que
 * não houve primeira fiada de fato (portanto retorna false e não desconta altura).
 */
export function isPrimeiraFiadaConcluida(execution?: WallExecution): boolean {
  if (!execution) return false;
  if (execution.primeiraFiadaStatus !== undefined) {
    return execution.primeiraFiadaStatus === 'finalizado';
  }
  // Retrocompatibilidade com medições salvas antes da separação das abas
  return execution.status === 'finalizado' && getPrimeiraFiadaPedreiroIds(execution).length > 0;
}

/**
 * Normaliza o status de retrabalho (retrocompatível com registros anteriores sem status).
 */
export function getReworkStatus(record: Pick<RetrabalhoRecord, 'status'>): ReworkStatus {
  if (
    record.status === 'pendente' ||
    record.status === 'deixado_para_tras' ||
    record.status === 'concluido'
  ) {
    return record.status;
  }
  return 'pendente';
}

/**
 * Retorna a lista deduplicada de IDs de pedreiros vinculados a um retrabalho ou advertência.
 * Retrocompatível com registros antigos que possuem apenas `pedreiroId`.
 */
export function getOccurrencePedreiroIds(record?: {
  pedreiroId?: string;
  pedreiroIds?: string[];
}): string[] {
  if (!record) return [];
  if (Array.isArray(record.pedreiroIds)) {
    const cleaned = Array.from(
      new Set(record.pedreiroIds.map((id) => id.trim()).filter(Boolean))
    );
    if (cleaned.length > 0) return cleaned;
  }
  const single = record.pedreiroId?.trim();
  return single ? [single] : [];
}

export function hasOccurrencePedreiro(
  record: { pedreiroId?: string; pedreiroIds?: string[] } | undefined,
  pedreiroId: string
): boolean {
  if (!pedreiroId) return false;
  return getOccurrencePedreiroIds(record).includes(pedreiroId);
}

export function formatOccurrencePedreiros(
  record: { pedreiroId?: string; pedreiroIds?: string[] } | undefined,
  pedreiros: Array<{ id: string; nome: string; apelido?: string }>,
  emptyLabel = 'Sem pedreiro vinculado'
): string {
  const ids = getOccurrencePedreiroIds(record);
  if (ids.length === 0) return emptyLabel;
  const map = new Map(pedreiros.map((p) => [p.id, p]));
  return ids
    .map((id) => {
      const p = map.get(id);
      return p ? p.nome : 'Pedreiro removido';
    })
    .join(', ');
}

export function isAdvertenciaResolvida(record?: { resolvido?: boolean }): boolean {
  return Boolean(record?.resolvido);
}

/**
 * Resolve a altura (cm) e o nome do tipo de 1ª fiada configurado para a parede,
 * priorizando a escolha feita diretamente na aba de 1ª Fiada.
 */
export function resolveFirstCourseHeight(
  config: WallTechnicalConfig,
  execution: WallExecution | undefined,
  settings: AlvenariaSettings
): { alturaCm: number; nome: string; tipoId: string } {
  const effectiveTypeId = execution?.tipoPrimeiraFiadaId || config.tipoPrimeiraFiadaId;

  if (
    typeof execution?.alturaPrimeiraFiadaCm === 'number' &&
    execution.alturaPrimeiraFiadaCm > 0
  ) {
    const matched = settings.tiposPrimeiraFiada.find((t) => t.id === effectiveTypeId);
    return {
      alturaCm: execution.alturaPrimeiraFiadaCm,
      nome: matched ? `${matched.nome} (${execution.alturaPrimeiraFiadaCm} cm)` : `Personalizada (${execution.alturaPrimeiraFiadaCm} cm)`,
      tipoId: effectiveTypeId || 'personalizada',
    };
  }

  if (effectiveTypeId && effectiveTypeId !== 'nenhuma') {
    const found = settings.tiposPrimeiraFiada.find((t) => t.id === effectiveTypeId);
    if (found) {
      return {
        alturaCm: Math.max(0, Number(found.alturaCm) || 0),
        nome: found.nome,
        tipoId: found.id,
      };
    }
  }

  return {
    alturaCm: 0,
    nome: 'Sem marcação prévia',
    tipoId: 'nenhuma',
  };
}

/**
 * Resolve a configuração técnica efetiva de uma parede no pavimento,
 * mesclando valores salvos do pavimento com o padrão da planta.
 */
export function resolveWallConfig(
  floor: FloorData | undefined,
  wall: PlanWallGeometry
): WallTechnicalConfig {
  const override = floor?.wallsConfig?.[wall.id];
  if (!override) {
    return wall.defaultConfig;
  }
  return {
    ...wall.defaultConfig,
    ...override,
  };
}

/**
 * Calcula altura efetiva, área líquida de elevação, metros lineares de primeira fiada e valores em R$.
 *
 * Regras de engenharia aplicadas:
 * 1. Altura Base = Pé-direito padrão global (m) + acréscimo do Tipo 14 (quando pavimento === 14)
 * 2. Nervura de cubeta = se ativada na parede, SOMA `alturaNervuraCubetaCm / 100` (padrão +0,24 m)
 * 3. Viga = DESCONTA `alturaVigaM` da parede
 * 4. Primeira fiada = DESCONTA automaticamente a altura definida na aba 1ª Fiada
 *    SE E SOMENTE SE a 1ª fiada estiver marcada como 'finalizado'.
 *    Se o levantamento for feito sem 1ª fiada concluída, NÃO há desconto de 1ª fiada.
 * 5. Vãos (portas/janelas) = NÃO desconta por padrão; desconta se regra individual === 'sim'
 *    ou (regra individual === 'global' && configuracao.descontarVaosGlobal === true)
 */
export function calculateWallMetrics(
  config: WallTechnicalConfig,
  execution: WallExecution | undefined,
  settings: AlvenariaSettings,
  options?: {
    forceIncludeFirstCoursePreview?: boolean;
    pavimentoNumero?: number;
    temPrimeiraFiada?: boolean;
    isChurrasqueira?: boolean;
    quantidadeUnidades?: number;
  }
): WallCalculationResult {
  if (options?.isChurrasqueira) {
    const unidades = Math.max(
      1,
      Math.round(Number(config.quantidadeUnidades ?? options.quantidadeUnidades ?? 1) || 1)
    );
    const precoUnitario = Math.max(0, Number(settings.precoUnidadeChurrasqueira) || 0);
    const valorChurrasqueiraReais = round2(unidades * precoUnitario);

    const firstCourseAllowed = options?.temPrimeiraFiada !== false;
    const comprimentoPrimeiraFiadaM = firstCourseAllowed
      ? resolveFirstCourseLengthM(config)
      : 0;
    const firstCourseResolved = resolveFirstCourseHeight(config, execution, settings);
    const firstCourseDone = firstCourseAllowed && isPrimeiraFiadaConcluida(execution);
    const isExternalFirstCourse = getPrimeiraFiadaPedreiroIds(execution).includes(
      EXTERNAL_FIRST_COURSE_MARKER
    );
    const metrosLinearesPrimeiraFiada =
      firstCourseAllowed &&
      ((firstCourseDone && !isExternalFirstCourse) || options?.forceIncludeFirstCoursePreview)
        ? round2(comprimentoPrimeiraFiadaM)
        : 0;
    const valorPrimeiraFiadaReais = round2(
      metrosLinearesPrimeiraFiada * Math.max(0, settings.precoMLinearPrimeiraFiada)
    );

    return {
      comprimentoM: 0,
      peDireitoBaseM: round2(Math.max(0, Number(settings.peDireitoPadraoM) || 0)),
      acrescimoCubetaM: 0,
      descontoVigaM: 0,
      descontoPrimeiraFiadaM: firstCourseDone ? round4(firstCourseResolved.alturaCm / 100) : 0,
      temMarcacaoPrevia: firstCourseDone,
      tipoPrimeiraFiadaNome: firstCourseDone
        ? firstCourseResolved.nome
        : 'Churrasqueira (por unidade)',
      alturaEfetivaM: 0,
      areaBrutaM2: 0,
      descontouVaos: false,
      descontoVaosM2: 0,
      areaElevacaoM2: 0,
      metrosLinearesPrimeiraFiada,
      isChurrasqueira: true,
      unidadesChurrasqueira: unidades,
      valorElevacaoReais: 0,
      valorPrimeiraFiadaReais,
      valorChurrasqueiraReais,
      valorTotalReais: round2(valorChurrasqueiraReais + valorPrimeiraFiadaReais),
    };
  }

  const comprimentoM = Math.max(0, Number(config.comprimentoM) || 0);
  const firstCourseAllowed = options?.temPrimeiraFiada !== false;
  const comprimentoPrimeiraFiadaM = firstCourseAllowed
    ? resolveFirstCourseLengthM(config)
    : 0;
  const acrescimoTipo14M =
    options?.pavimentoNumero === 14
      ? Math.max(0, Number(settings.acrescimoTipo14Cm ?? 0)) / 100
      : 0;
  const peDireitoBaseM = round4(
    Math.max(0, Number(settings.peDireitoPadraoM) || 0) + acrescimoTipo14M
  );
  const acrescimoCubetaM = config.nervuraCubeta
    ? Math.max(0, Number(settings.alturaNervuraCubetaCm) || 0) / 100
    : 0;
  const descontoVigaM = Math.max(0, Number(config.alturaVigaM) || 0);

  const firstCourseResolved = resolveFirstCourseHeight(config, execution, settings);
  const firstCourseDone = firstCourseAllowed && isPrimeiraFiadaConcluida(execution);
  const temMarcacaoPrevia = Boolean(
    firstCourseAllowed &&
      firstCourseResolved.alturaCm > 0 &&
      (firstCourseDone || options?.forceIncludeFirstCoursePreview)
  );

  const descontoPrimeiraFiadaM = temMarcacaoPrevia
    ? round4(firstCourseResolved.alturaCm / 100)
    : 0;

  const alturaEfetivaM = round4(
    Math.max(0, peDireitoBaseM + acrescimoCubetaM - descontoVigaM - descontoPrimeiraFiadaM)
  );

  const areaBrutaM2 = round4(comprimentoM * alturaEfetivaM);

  const descontouVaos =
    config.descontarVaosMode === 'sim'
      ? true
      : config.descontarVaosMode === 'nao'
        ? false
        : Boolean(settings.descontarVaosGlobal);

  const descontoVaosM2 = descontouVaos ? Math.max(0, Number(config.areaVaosM2) || 0) : 0;
  const areaElevacaoM2 = round2(Math.max(0, areaBrutaM2 - descontoVaosM2));

  const isExternalFirstCourse = getPrimeiraFiadaPedreiroIds(execution).includes(
    EXTERNAL_FIRST_COURSE_MARKER
  );

  const metrosLinearesPrimeiraFiada =
    firstCourseAllowed &&
    ((firstCourseDone && !isExternalFirstCourse) || options?.forceIncludeFirstCoursePreview)
      ? round2(comprimentoPrimeiraFiadaM)
      : 0;

  const valorElevacaoReais = round2(areaElevacaoM2 * Math.max(0, settings.precoM2Elevacao));
  const valorPrimeiraFiadaReais = round2(
    metrosLinearesPrimeiraFiada * Math.max(0, settings.precoMLinearPrimeiraFiada)
  );
  const valorTotalReais = round2(valorElevacaoReais + valorPrimeiraFiadaReais);

  return {
    comprimentoM: round2(comprimentoM),
    peDireitoBaseM: round2(peDireitoBaseM),
    acrescimoCubetaM: round2(acrescimoCubetaM),
    descontoVigaM: round2(descontoVigaM),
    descontoPrimeiraFiadaM: round2(descontoPrimeiraFiadaM),
    temMarcacaoPrevia,
    tipoPrimeiraFiadaNome: temMarcacaoPrevia
      ? firstCourseResolved.nome
      : 'Sem 1ª fiada',
    alturaEfetivaM: round2(alturaEfetivaM),
    areaBrutaM2: round2(areaBrutaM2),
    descontouVaos,
    descontoVaosM2: round2(descontoVaosM2),
    areaElevacaoM2,
    metrosLinearesPrimeiraFiada,
    isChurrasqueira: false,
    unidadesChurrasqueira: 0,
    valorElevacaoReais,
    valorPrimeiraFiadaReais,
    valorChurrasqueiraReais: 0,
    valorTotalReais,
  };
}

/**
 * Calcula o resumo de progresso de um pavimento específico (1ª fiada, levantamento e churrasqueiras).
 */
export function calculateFloorProgress(
  floor: FloorData,
  planWalls: PlanWallGeometry[],
  settings: AlvenariaSettings
): FloorProgressSummary {
  let totalParedes = 0;
  let paredesFinalizadas = 0;
  let primeiraFiadaFinalizadas = 0;
  let totalParedesPrimeiraFiada = 0;
  let totalChurrasqueirasUnidades = 0;
  let churrasqueirasExecutadasUnidades = 0;
  let areaExecutadaM2 = 0;
  let areaTotalEstimadaM2 = 0;
  let metrosPrimeiraFiadaExecutados = 0;
  let valorExecutadoReais = 0;

  for (const wall of planWalls) {
    const isChurr = isChurrasqueiraElement(wall);
    const config = resolveWallConfig(floor, wall);
    const execution = floor.alvenariaMedicoes?.[wall.id];

    if (isChurr) {
      const hasFiada = wallHasPrimeiraFiada(wall);
      if (hasFiada) totalParedesPrimeiraFiada += 1;

      const calc = calculateWallMetrics(config, execution, settings, {
        pavimentoNumero: floor.numero,
        isChurrasqueira: true,
        temPrimeiraFiada: hasFiada,
        quantidadeUnidades: wall.quantidadeUnidades,
      });
      totalChurrasqueirasUnidades += calc.unidadesChurrasqueira;
      if (execution?.status === 'finalizado') {
        churrasqueirasExecutadasUnidades += calc.unidadesChurrasqueira;
        valorExecutadoReais += calc.valorChurrasqueiraReais;
      }
      if (hasFiada && isPrimeiraFiadaConcluida(execution)) {
        primeiraFiadaFinalizadas += 1;
        metrosPrimeiraFiadaExecutados += calc.metrosLinearesPrimeiraFiada;
        valorExecutadoReais += calc.valorPrimeiraFiadaReais;
      }
      continue;
    }

    totalParedes += 1;
    const hasFiada = wallHasPrimeiraFiada(wall);
    if (hasFiada) totalParedesPrimeiraFiada += 1;

    const calc = calculateWallMetrics(config, execution, settings, {
      pavimentoNumero: floor.numero,
      temPrimeiraFiada: hasFiada,
    });

    areaTotalEstimadaM2 += calc.areaElevacaoM2;

    const levDone = execution?.status === 'finalizado';
    const fiadaDone = hasFiada && isPrimeiraFiadaConcluida(execution);

    if (fiadaDone) {
      primeiraFiadaFinalizadas += 1;
      metrosPrimeiraFiadaExecutados += calc.metrosLinearesPrimeiraFiada;
      valorExecutadoReais += calc.valorPrimeiraFiadaReais;
    }

    if (levDone) {
      paredesFinalizadas += 1;
      areaExecutadaM2 += calc.areaElevacaoM2;
      valorExecutadoReais += calc.valorElevacaoReais;
    }
  }

  const percentualConcluido =
    totalParedes > 0 ? Math.round((paredesFinalizadas / totalParedes) * 100) : 0;
  const percentualPrimeiraFiada =
    totalParedesPrimeiraFiada > 0
      ? Math.round((primeiraFiadaFinalizadas / totalParedesPrimeiraFiada) * 100)
      : 0;

  return {
    pavimentoNumero: floor.numero,
    totalParedes,
    totalParedesPrimeiraFiada,
    paredesFinalizadas,
    percentualConcluido,
    primeiraFiadaFinalizadas,
    percentualPrimeiraFiada,
    totalChurrasqueirasUnidades,
    churrasqueirasExecutadasUnidades,
    areaExecutadaM2: round2(areaExecutadaM2),
    areaTotalEstimadaM2: round2(areaTotalEstimadaM2),
    metrosPrimeiraFiadaExecutados: round2(metrosPrimeiraFiadaExecutados),
    valorExecutadoReais: round2(valorExecutadoReais),
  };
}

/**
 * Retorna a ajuda de custo mensal configurada para um pedreiro específico (ou 0 se não houver).
 */
export function getPedreiroAjudaCusto(
  pedreiroId: string,
  settings: AlvenariaSettings
): { valorMensal: number; descricao: string } {
  const entry = settings.ajudasCustoPorPedreiro?.[pedreiroId];
  const rawVal = Number(entry?.valorMensal);
  const valorMensal = Number.isFinite(rawVal) && rawVal > 0 ? round2(rawVal) : 0;
  return {
    valorMensal,
    descricao: entry?.descricao?.trim() || 'Ajuda de custo',
  };
}

/**
 * Calcula a medição mensal (se `mesFiltro` informado) ou geral acumulada de um pedreiro
 * percorrendo todos os 14 pavimentos tipo.
 *
 * Contabiliza independentemente:
 * - Levantamento finalizado (`status === 'finalizado'`) no mês `mesExecucao` para `pedreiroElevacaoId`.
 * - 1ª Fiada finalizada (`primeiraFiadaStatus === 'finalizado'`) no mês `mesExecucaoPrimeiraFiada` para `pedreiroPrimeiraFiadaId`.
 * - Ajuda de custo mensal (somada em `valorTotalAPagarReais` quando `mesFiltro` é informado).
 */
export function calculatePedreiroMeasurement(
  pedreiroId: string,
  floors: FloorData[],
  planWalls: PlanWallGeometry[],
  settings: AlvenariaSettings,
  mesFiltro?: string
): PedreiroMeasurementSummary {
  let totalArea = 0;
  let totalMetros = 0;
  let totalChurrasqueirasUn = 0;
  let totalValorElevacao = 0;
  let totalValorPrimeiraFiada = 0;
  let totalValorChurrasqueiras = 0;
  let totalParedesElevacao = 0;
  let totalParedesPrimeiraFiada = 0;

  const porPavimento: PedreiroFloorBreakdown[] = [];

  for (const floor of floors) {
    let pavArea = 0;
    let pavMetros = 0;
    let pavChurrUn = 0;
    let pavValorElev = 0;
    let pavValor1a = 0;
    let pavValorChurr = 0;
    let pavCountElev = 0;
    let pavCount1a = 0;

    for (const wall of planWalls) {
      const execution = floor.alvenariaMedicoes?.[wall.id];
      if (!execution) continue;

      const isChurr = isChurrasqueiraElement(wall);
      const elevIds = getElevacaoPedreiroIds(execution);
      const fiadaIds = getPrimeiraFiadaPedreiroIds(execution);

      const levDone =
        execution.status === 'finalizado' &&
        elevIds.includes(pedreiroId) &&
        (!mesFiltro || execution.mesExecucao === mesFiltro);
      const elevShare = elevIds.length > 0 ? 1 / elevIds.length : 1;

      if (isChurr) {
        const hasFiada = wallHasPrimeiraFiada(wall);
        const mes1a = execution.mesExecucaoPrimeiraFiada || execution.mesExecucao;
        const fiadaDone =
          hasFiada &&
          isPrimeiraFiadaConcluida(execution) &&
          fiadaIds.includes(pedreiroId) &&
          (!mesFiltro || mes1a === mesFiltro);
        const fiadaShare = fiadaIds.length > 0 ? 1 / fiadaIds.length : 1;

        if (!levDone && !fiadaDone) continue;

        const config = resolveWallConfig(floor, wall);
        const metrics = calculateWallMetrics(config, execution, settings, {
          pavimentoNumero: floor.numero,
          isChurrasqueira: true,
          temPrimeiraFiada: hasFiada,
          quantidadeUnidades: wall.quantidadeUnidades,
        });
        if (levDone) {
          pavChurrUn += metrics.unidadesChurrasqueira * elevShare;
          pavValorChurr += metrics.valorChurrasqueiraReais * elevShare;
        }
        if (fiadaDone) {
          pavMetros += metrics.metrosLinearesPrimeiraFiada * fiadaShare;
          pavValor1a += metrics.valorPrimeiraFiadaReais * fiadaShare;
          pavCount1a += 1;
        }
        continue;
      }

      const hasFiada = wallHasPrimeiraFiada(wall);
      const mes1a = execution.mesExecucaoPrimeiraFiada || execution.mesExecucao;
      const fiadaDone =
        hasFiada &&
        isPrimeiraFiadaConcluida(execution) &&
        fiadaIds.includes(pedreiroId) &&
        (!mesFiltro || mes1a === mesFiltro);
      const fiadaShare = fiadaIds.length > 0 ? 1 / fiadaIds.length : 1;

      if (!levDone && !fiadaDone) continue;

      const config = resolveWallConfig(floor, wall);
      const metrics = calculateWallMetrics(config, execution, settings, {
        pavimentoNumero: floor.numero,
        temPrimeiraFiada: hasFiada,
      });

      if (levDone) {
        pavArea += metrics.areaElevacaoM2 * elevShare;
        pavValorElev += metrics.valorElevacaoReais * elevShare;
        pavCountElev += 1;
      }

      if (fiadaDone) {
        pavMetros += metrics.metrosLinearesPrimeiraFiada * fiadaShare;
        pavValor1a += metrics.valorPrimeiraFiadaReais * fiadaShare;
        pavCount1a += 1;
      }
    }

    if (pavCountElev > 0 || pavCount1a > 0 || pavChurrUn > 0) {
      porPavimento.push({
        pavimentoNumero: floor.numero,
        areaElevacaoM2: round2(pavArea),
        metrosPrimeiraFiada: round2(pavMetros),
        churrasqueirasUnidades: round2(pavChurrUn),
        valorElevacaoReais: round2(pavValorElev),
        valorPrimeiraFiadaReais: round2(pavValor1a),
        valorChurrasqueirasReais: round2(pavValorChurr),
        valorTotalReais: round2(pavValorElev + pavValor1a + pavValorChurr),
        paredesElevacaoCount: pavCountElev,
        paredesPrimeiraFiadaCount: pavCount1a,
      });

      totalArea += pavArea;
      totalMetros += pavMetros;
      totalChurrasqueirasUn += pavChurrUn;
      totalValorElevacao += pavValorElev;
      totalValorPrimeiraFiada += pavValor1a;
      totalValorChurrasqueiras += pavValorChurr;
      totalParedesElevacao += pavCountElev;
      totalParedesPrimeiraFiada += pavCount1a;
    }
  }

  const ajudaCusto = mesFiltro
    ? getPedreiroAjudaCusto(pedreiroId, settings)
    : { valorMensal: 0, descricao: '' };
  const valorProducao = round2(
    totalValorElevacao + totalValorPrimeiraFiada + totalValorChurrasqueiras
  );
  const valorAjudaCustoReais = ajudaCusto.valorMensal;
  const valorTotalAPagarReais = round2(valorProducao + valorAjudaCustoReais);

  return {
    areaElevacaoM2: round2(totalArea),
    metrosPrimeiraFiada: round2(totalMetros),
    churrasqueirasUnidades: round2(totalChurrasqueirasUn),
    valorElevacaoReais: round2(totalValorElevacao),
    valorPrimeiraFiadaReais: round2(totalValorPrimeiraFiada),
    valorChurrasqueirasReais: round2(totalValorChurrasqueiras),
    valorTotalReais: valorProducao,
    valorAjudaCustoReais,
    descricaoAjudaCusto: valorAjudaCustoReais > 0 ? ajudaCusto.descricao : undefined,
    valorTotalAPagarReais,
    paredesElevacaoCount: totalParedesElevacao,
    paredesPrimeiraFiadaCount: totalParedesPrimeiraFiada,
    porPavimento,
  };
}

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value || 0);
}

export function formatNumberBR(value: number, decimals = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value || 0);
}

export function formatMonthLabel(monthKey: string): string {
  if (!monthKey || !monthKey.includes('-')) return monthKey;
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return monthKey;
  const date = new Date(year, month - 1, 1);
  const raw = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(date);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}
