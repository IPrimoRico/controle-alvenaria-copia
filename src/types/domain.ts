export type UserRole = 'admin' | 'engenheiro' | 'mestre' | 'visualizador';

export interface UserProfile {
  uid: string;
  nome: string;
  email: string;
  role: UserRole;
  ativo: boolean;
  createdAt: string;
  createdBy?: string;
}

/**
 * Serviços suportados pela arquitetura modular.
 * Fase 1: 'alvenaria' ativo.
 * Fases futuras: 'reboco', 'contrapiso', 'revestimento'.
 */
export type ServiceModuleId = 'alvenaria' | 'reboco' | 'contrapiso' | 'revestimento';

export interface ServiceModuleDescriptor {
  id: ServiceModuleId;
  nome: string;
  descricaoCurta: string;
  unidadePrincipal: string;
  ativo: boolean;
  fasePrevista: string;
}

export type AppTabId =
  | 'visao_geral'
  | 'torre3d'
  | 'primeira_fiada'
  | 'levantamento'
  | 'pedreiros'
  | 'relatorios'
  | 'configuracoes';

export type WallStatus = 'nao_iniciado' | 'finalizado';

export type ReworkStatus = 'pendente' | 'deixado_para_tras' | 'concluido';

export type OpeningDeductionMode = 'global' | 'sim' | 'nao';

/** Valor especial quando a primeira fiada já foi executada por equipe externa (desconta altura, sem creditar a pedreiro interno). */
export const EXTERNAL_FIRST_COURSE_MARKER = '__externa__';

export interface FirstCourseType {
  id: string;
  nome: string;
  /** Altura em centímetros (ex.: 20 para Bloco Sical, 19 para Tijolo em pé, 14 para Tijolo deitado) */
  alturaCm: number;
  ativo: boolean;
}

export interface PedreiroAjudaCusto {
  /** Valor fixo mensal de ajuda de custo paga por fora (R$) */
  valorMensal: number;
  /** Descrição opcional (ex.: Transporte, Alimentação, Aluguel) */
  descricao?: string;
}

export interface AlvenariaSettings {
  /** Valor padrão da elevação de alvenaria (R$/m²). Padrão: 16.00 */
  precoM2Elevacao: number;
  /** Valor padrão da primeira fiada / marcação (R$/m linear). Padrão: 10.00 */
  precoMLinearPrimeiraFiada: number;
  /** Valor unitário por churrasqueira executada (R$/un.). Deixado em branco/0 até o usuário definir. */
  precoUnidadeChurrasqueira?: number;
  /** Pé-direito padrão de piso ao fundo da laje (m). Padrão NEW LIFE: 2.85 */
  peDireitoPadraoM: number;
  /** Acréscimo de altura para paredes dentro das nervuras das cubetas (cm). Padrão: 24 */
  alturaNervuraCubetaCm: number;
  /** Acréscimo estrutural específico do 14º pavimento tipo (cm). Padrão NEW LIFE IFC: 8 */
  acrescimoTipo14Cm?: number;
  /** Regra global de desconto de vãos de portas e janelas. Padrão: false */
  descontarVaosGlobal: boolean;
  /** Tipos pré-configurados de altura de primeira fiada */
  tiposPrimeiraFiada: FirstCourseType[];
  /** Ajuda de custo mensal por fora vinculada por ID de pedreiro */
  ajudasCustoPorPedreiro?: Record<string, PedreiroAjudaCusto>;
  updatedAt?: string;
}

/**
 * Configuração técnica de uma parede específica (editável via ícone de engrenagem e replicável aos 14 pavimentos tipo).
 */
export interface WallTechnicalConfig {
  comprimentoM: number;
  /** Comprimento linear específico da 1ª fiada (descontando vãos das portas do DWG da 1ª fiada) */
  comprimentoPrimeiraFiadaM?: number;
  /** Quantidade de unidades (para churrasqueiras: 1 simples, 2 dupla) */
  quantidadeUnidades?: number;
  alturaVigaM: number;
  /** ID de um FirstCourseType ou 'nenhuma' */
  tipoPrimeiraFiadaId: string;
  descontarVaosMode: OpeningDeductionMode;
  areaVaosM2: number;
  nervuraCubeta: boolean;
}

/**
 * Dados de execução/medição de uma parede em um pavimento específico.
 * Mantém 1ª Fiada (marcação) e Levantamento (elevação) independentes, com detecção automática
 * da altura da 1ª fiada no cálculo do levantamento.
 */
export interface WallExecution {
  /** Status do Levantamento (Elevação de alvenaria) */
  status: WallStatus;
  /** Mês de execução do Levantamento — Formato 'YYYY-MM' */
  mesExecucao: string;
  /** Pedreiro principal do Levantamento (mantido para retrocompatibilidade) */
  pedreiroElevacaoId: string;
  /** Lista completa quando 1 ou mais pedreiros executam juntos o Levantamento (divide igualmente por N) */
  pedreiroElevacaoIds?: string[];

  /** Status da 1ª Fiada (Marcação) — controlado na aba exclusiva de 1ª Fiada */
  primeiraFiadaStatus?: WallStatus;
  /** Mês de execução da 1ª Fiada — Formato 'YYYY-MM' */
  mesExecucaoPrimeiraFiada?: string;
  /** ID de pedreiro cadastrado, EXTERNAL_FIRST_COURSE_MARKER ou '' (retrocompatibilidade) */
  pedreiroPrimeiraFiadaId: string;
  /** Lista completa quando 1 ou mais pedreiros executam juntos a 1ª Fiada (divide igualmente por N) */
  pedreiroPrimeiraFiadaIds?: string[];
  /** Tipo de 1ª fiada escolhido diretamente na aba de 1ª Fiada (sobrescreve o padrão da parede) */
  tipoPrimeiraFiadaId?: string;
  /** Altura customizada opcional em cm para a 1ª fiada desta parede */
  alturaPrimeiraFiadaCm?: number;

  updatedAt?: string;
  updatedBy?: string;
}

export interface PlanWallSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  polygon: Array<[number, number]>;
  comprimentoM: number;
}

export interface PlanDoorGap {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  larguraM: number;
}

/**
 * Definição geométrica de uma parede na planta baixa (DWG/SVG padrão do projeto ou SVG importado).
 */
export interface PlanWallGeometry {
  id: string;
  /** Tipo de elemento clicável na planta: parede comum (m²/m) ou churrasqueira (por unidade) */
  kind?: 'parede' | 'churrasqueira';
  /** Quantidade de unidades de churrasqueira neste bloco (1 simples, 2 dupla) */
  quantidadeUnidades?: number;
  label: string;
  studio: string;
  /** Coordenadas de linha central para renderização 2D/3D */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
  /** Polígono exato da parede extraído do DWG (opcional) */
  polygon?: Array<[number, number]>;
  /** Múltiplos polígonos estruturais (ex.: paredes reais de uma churrasqueira) */
  polygons?: Array<Array<[number, number]>>;
  /** Trechos auxiliares para renderização 3D fiel (ex.: paredes angulares ou churrasqueiras) */
  segments3D?: Array<{ x1: number; y1: number; x2: number; y2: number; thickness?: number }>;
  /** Indica se a parede existe no projeto DWG da 1ª fiada (default: true; false p/ paredes retiradas) */
  temPrimeiraFiada?: boolean;
  /** Comprimento linear líquido da 1ª fiada já descontando os vãos das portas do DWG */
  comprimentoPrimeiraFiadaM?: number;
  /** Trechos exatos da 1ª fiada com os vãos das portas abertos (para 2D e Torre 3D) */
  primeiraFiadaSegments?: PlanWallSegment[];
  /** Vãos de portas recortados nesta parede na planta da 1ª fiada */
  primeiraFiadaDoorGaps?: PlanDoorGap[];
  /** Metadados opcionais do projeto DWG/IFC */
  layer?: string;
  layerLabel?: string;
  espessuraCm?: number;
  estruturaAcima?: string;
  /** Valores técnicos iniciais (usados ao inicializar pavimentos) */
  defaultConfig: WallTechnicalConfig;
  /** Metadado opcional de abertura visual na planta padrão */
  openingType?: 'porta' | 'janela' | 'nenhum';
}

export interface StructuralBeamOverlay {
  id: string;
  label: string;
  alturaCm: number;
  rebaixoM: number;
  labelX: number;
  labelY: number;
  polygons: Array<Array<[number, number]>>;
}

export interface FloorPlanConfig {
  tipo: 'padrao' | 'custom_svg';
  nomeArquivo?: string;
  svgContent?: string;
  svgStorageUrl?: string;
  viewBox: string;
  vbWidth?: number;
  vbHeight?: number;
  widthM?: number;
  heightM?: number;
  escalaMetrosPorUnidade: number;
  perimeterPolygon?: Array<[number, number]>;
  pillars?: Array<{ id: string; points: Array<[number, number]> }>;
  /** Vigas estruturais reais extraídas do DWG E.95 R02 para conferência visual opcional na planta */
  structuralBeams?: StructuralBeamOverlay[];
  /** Cubetas Atex reais (x, y, w, h) extraídas do DWG E.95 R02 para conferência visual opcional na planta */
  structuralCubetas?: Array<[number, number, number, number]>;
  churrasqueiraOutlines?: Array<{
    id: string;
    churrasqueiraId?: string;
    points: Array<[number, number]>;
  }>;
  roomLabels?: Array<{ nome: string; subtitulo: string; x: number; y: number }>;
  walls: PlanWallGeometry[];
  updatedAt?: string;
}

/**
 * Documento de um Pavimento Tipo (1 a 14) no Firestore: obras/{obraId}/pavimentos/pav-XX
 */
export interface FloorData {
  id: string; // 'pav-01' .. 'pav-14'
  numero: number; // 1 .. 14
  nome: string; // 'Pavimento Tipo 01'
  wallsConfig: Record<string, WallTechnicalConfig>;
  alvenariaMedicoes: Record<string, WallExecution>;
}

export interface Pedreiro {
  id: string;
  nome: string;
  apelido?: string;
  telefone?: string;
  chavePix?: string;
  fotoUrl?: string;
  fotoStoragePath?: string;
  ativo: boolean;
  createdAt: string;
}

export interface RetrabalhoRecord {
  id: string;
  servico: ServiceModuleId;
  pavimentoNumero: number;
  paredeId?: string;
  pedreiroId?: string;
  /** Lista completa quando 1 ou mais pedreiros estão vinculados a este retrabalho */
  pedreiroIds?: string[];
  /** Situação do retrabalho: pendente, deixado para trás pelo pedreiro, ou concluído */
  status?: ReworkStatus;
  descricao: string;
  fotoUrl?: string;
  /** ID da foto armazenada sob demanda em obras/{obraId}/fotos/{fotoId} */
  fotoId?: string;
  fotoStoragePath?: string;
  mesReferencia: string; // 'YYYY-MM'
  criadoEm: string;
  criadoPor?: string;
}

export interface AdvertenciaRecord {
  id: string;
  servico: ServiceModuleId;
  pavimentoNumero: number;
  /** Pedreiro principal vinculado (retrocompatibilidade com registros antigos) */
  pedreiroId: string;
  /** Lista completa quando 1 ou mais pedreiros recebem esta advertência em conjunto */
  pedreiroIds?: string[];
  /** Indica se a advertência/pendência já foi resolvida */
  resolvido?: boolean;
  descricao: string;
  fotoUrl?: string;
  /** ID da foto armazenada sob demanda em obras/{obraId}/fotos/{fotoId} */
  fotoId?: string;
  fotoStoragePath?: string;
  mesReferencia: string; // 'YYYY-MM'
  criadoEm: string;
  criadoPor?: string;
}

export interface WallCalculationResult {
  comprimentoM: number;
  peDireitoBaseM: number;
  acrescimoCubetaM: number;
  descontoVigaM: number;
  descontoPrimeiraFiadaM: number;
  temMarcacaoPrevia: boolean;
  tipoPrimeiraFiadaNome: string;
  alturaEfetivaM: number;
  areaBrutaM2: number;
  descontouVaos: boolean;
  descontoVaosM2: number;
  areaElevacaoM2: number;
  metrosLinearesPrimeiraFiada: number;
  isChurrasqueira?: boolean;
  unidadesChurrasqueira: number;
  valorElevacaoReais: number;
  valorPrimeiraFiadaReais: number;
  valorChurrasqueiraReais: number;
  valorTotalReais: number;
}

export interface PedreiroFloorBreakdown {
  pavimentoNumero: number;
  areaElevacaoM2: number;
  metrosPrimeiraFiada: number;
  churrasqueirasUnidades: number;
  valorElevacaoReais: number;
  valorPrimeiraFiadaReais: number;
  valorChurrasqueirasReais: number;
  valorTotalReais: number;
  paredesElevacaoCount: number;
  paredesPrimeiraFiadaCount: number;
}

export interface PedreiroMeasurementSummary {
  areaElevacaoM2: number;
  metrosPrimeiraFiada: number;
  churrasqueirasUnidades: number;
  valorElevacaoReais: number;
  valorPrimeiraFiadaReais: number;
  valorChurrasqueirasReais: number;
  /** Total de produção (elevação + 1ª fiada + churrasqueiras) */
  valorTotalReais: number;
  /** Ajuda de custo mensal configurada para este pedreiro (aplicada na medição mensal) */
  valorAjudaCustoReais: number;
  /** Descrição da ajuda de custo configurada (se houver) */
  descricaoAjudaCusto?: string;
  /** Valor total a pagar (produção + ajuda de custo mensal) */
  valorTotalAPagarReais: number;
  paredesElevacaoCount: number;
  paredesPrimeiraFiadaCount: number;
  porPavimento: PedreiroFloorBreakdown[];
}

export interface FloorProgressSummary {
  pavimentoNumero: number;
  totalParedes: number;
  totalParedesPrimeiraFiada: number;
  paredesFinalizadas: number;
  percentualConcluido: number;
  primeiraFiadaFinalizadas: number;
  percentualPrimeiraFiada: number;
  totalChurrasqueirasUnidades: number;
  churrasqueirasExecutadasUnidades: number;
  areaExecutadaM2: number;
  areaTotalEstimadaM2: number;
  metrosPrimeiraFiadaExecutados: number;
  valorExecutadoReais: number;
}
