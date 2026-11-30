import newLifeRaw from './newLifePlanData.json';
import type {
  FloorPlanConfig,
  PlanWallGeometry,
  StructuralBeamOverlay,
} from '../../../types/domain';

interface RawNewLifeData {
  projeto: string;
  arquivosOrigem: {
    dwg: string;
    dwgPrimeiraFiada?: string;
    dwgEstrutural?: string;
    ifcArquitetonico: string;
    ifcEstrutural: string;
  };
  sistemaEstrutural: string;
  especificacaoEstrutural: {
    peDireitoPisoAPisoCm: number;
    peDireitoFundoLajeM: number;
    acrescimoTipo14Cm: number;
    lajeModelo: string;
    capaCm: number;
    nervuraCm: number;
  };
  viewBox: string;
  vbWidth: number;
  vbHeight: number;
  widthM: number;
  heightM: number;
  escalaMetrosPorUnidade: number;
  perimeterPolygon: Array<[number, number]>;
  pillars: Array<{ id: string; points: Array<[number, number]> }>;
  structuralBeams?: StructuralBeamOverlay[];
  structuralCubetas?: Array<[number, number, number, number]>;
  churrasqueiraOutlines: Array<{
    id: string;
    churrasqueiraId?: string;
    points: Array<[number, number]>;
  }>;
  roomLabels: Array<{ nome: string; subtitulo: string; x: number; y: number }>;
  walls: PlanWallGeometry[];
}

const data = newLifeRaw as unknown as RawNewLifeData;

export const NEW_LIFE_PROJECT_META = {
  projeto: data.projeto,
  arquivosOrigem: data.arquivosOrigem,
  sistemaEstrutural: data.sistemaEstrutural,
  especificacaoEstrutural: data.especificacaoEstrutural,
};

export const DEFAULT_PLAN_WALLS: PlanWallGeometry[] = data.walls;

/**
 * Planta baixa padrão pré-configurada a partir dos projetos reais do empreendimento
 * NEW LIFE Studios (`v2.dwg`, `primeira fiada dwg.dwg`, `NEW LIFE_05072024.ifc`
 * e `New Life Studios 2025-02-06.IFC`).
 *
 * Contém:
 * - 98 paredes reais de alvenaria (atualizadas do `v2.dwg`, com cortes para execução por
 *   etapas/pedreiros diferentes em P-052A/P-052B, fechamentos de sacada e parede angular da escada);
 * - 5 blocos de churrasqueiras clicáveis totalizando 7 unidades/andar (3 simples + 2 duplas nas pontas);
 * - Planta exclusiva da 1ª fiada (`primeira fiada dwg.dwg`) com 88 paredes válidas e vãos de portas abertos;
 * - Perímetro estrutural real (29 vértices) e 16 pilares de concreto.
 */
export const DEFAULT_FLOOR_PLAN: FloorPlanConfig = {
  tipo: 'padrao',
  nomeArquivo: `NEW LIFE Studios (${data.arquivosOrigem.dwg} + ${data.arquivosOrigem.dwgPrimeiraFiada || '1ª Fiada'} + IFC Estrutural)`,
  viewBox: data.viewBox,
  vbWidth: data.vbWidth,
  vbHeight: data.vbHeight,
  widthM: data.widthM,
  heightM: data.heightM,
  escalaMetrosPorUnidade: data.escalaMetrosPorUnidade,
  perimeterPolygon: data.perimeterPolygon,
  pillars: data.pillars,
  structuralBeams: data.structuralBeams,
  structuralCubetas: data.structuralCubetas,
  churrasqueiraOutlines: data.churrasqueiraOutlines,
  roomLabels: data.roomLabels,
  walls: data.walls,
};
