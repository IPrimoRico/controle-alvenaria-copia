import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  ChevronDown,
  Grid2x2,
  HardHat,
  Palette,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useObra } from '../../../contexts/ObraContext';
import { OccurrenceModal } from '../../../components/modals/OccurrenceModal';
import { SvgImportModal } from '../../../components/modals/SvgImportModal';
import { FloorSelector } from '../components/FloorSelector';
import {
  InteractiveFloorPlan,
  type WallClickAnchor,
} from '../components/InteractiveFloorPlan';
import { WallFloatingMenu } from '../components/WallFloatingMenu';
import {
  calculateFloorProgress,
  calculateWallMetrics,
  createEmptyWallExecution,
  formatNumberBR,
  getCurrentMonthKey,
  getElevacaoPedreiroIds,
  getPrimeiraFiadaPedreiroIds,
  isChurrasqueiraElement,
  isPrimeiraFiadaConcluida,
  resolveChurrasqueiraUnits,
  resolveFirstCourseLengthM,
  resolveWallConfig,
  wallHasPrimeiraFiada,
} from '../engine/calculations';
import {
  EXTERNAL_FIRST_COURSE_MARKER,
  type FloorProgressSummary,
  type WallExecution,
  type WallStatus,
} from '../../../types/domain';

interface MedicaoViewProps {
  mode: 'primeira_fiada' | 'levantamento';
  selectedFloorNum: number;
  onSelectFloorNum: (floorNum: number) => void;
}

const STUDIO_SHORT_LABEL = (studio: string): string => {
  if (studio.startsWith('Studio ')) return studio.slice(0, 9);
  if (studio.startsWith('Circulação')) return 'Circulação';
  if (studio.startsWith('Núcleo')) return 'Núcleo';
  return studio;
};

export function MedicaoView({ mode, selectedFloorNum, onSelectFloorNum }: MedicaoViewProps) {
  const { canEdit } = useAuth();
  const {
    floors,
    floorPlan,
    settings,
    pedreiros,
    retrabalhos,
    updateWallExecution,
    updateWallExecutionsBatch,
    updateWallConfig,
    replicateWallConfig,
  } = useObra();

  const [selectedAnchor, setSelectedAnchor] = useState<WallClickAnchor | null>(null);
  const [svgModalOpen, setSvgModalOpen] = useState(false);
  const [reworkModalOpen, setReworkModalOpen] = useState(false);

  // Item 2: Filtro visual por pedreiro na planta 2D
  const [filterPedreiroId, setFilterPedreiroId] = useState<string>('');

  // Item 3: Camada opcional de vigas e cubetas do DWG estrutural E.95 R02
  const [showStructuralOverlay, setShowStructuralOverlay] = useState(false);

  // Cores distintas por mês de execução (ativo por padrão na planta 2D)
  const [colorByMonth, setColorByMonth] = useState(true);

  // Item 1: Seleção múltipla e lançamento em lote
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedWallIds, setSelectedWallIds] = useState<Set<string>>(() => new Set());
  const [batchStatus, setBatchStatus] = useState<WallStatus>('finalizado');
  const [batchPedreiroIds, setBatchPedreiroIds] = useState<string[]>([]);
  const [batchPedreiroMenuOpen, setBatchPedreiroMenuOpen] = useState(false);
  const [batchMes, setBatchMes] = useState<string>(getCurrentMonthKey());
  const [batchTipo1aId, setBatchTipo1aId] = useState<string>(
    settings.tiposPrimeiraFiada[0]?.id || 'tijolo-em-pe'
  );
  const [batchAlturaCustomCm, setBatchAlturaCustomCm] = useState<string>('');
  const [batchSaving, setBatchSaving] = useState(false);

  const isFirstCourse = mode === 'primeira_fiada';
  const activePedreiros = useMemo(() => pedreiros.filter((p) => p.ativo), [pedreiros]);
  const hasStructuralOverlayData = Boolean(
    (floorPlan.structuralBeams && floorPlan.structuralBeams.length > 0) ||
      (floorPlan.structuralCubetas && floorPlan.structuralCubetas.length > 0)
  );

  // Limpa seleções ao alternar entre 1ª Fiada e Levantamento
  useEffect(() => {
    setSelectedAnchor(null);
    setSelectedWallIds(new Set());
    setBatchPedreiroMenuOpen(false);
    if (!isFirstCourse && filterPedreiroId === EXTERNAL_FIRST_COURSE_MARKER) {
      setFilterPedreiroId('');
    }
    if (!isFirstCourse && batchPedreiroIds.includes(EXTERNAL_FIRST_COURSE_MARKER)) {
      setBatchPedreiroIds((prev) => prev.filter((id) => id !== EXTERNAL_FIRST_COURSE_MARKER));
    }
  }, [mode, isFirstCourse, filterPedreiroId, batchPedreiroIds]);

  const progressByFloor = useMemo(() => {
    const map: Record<number, FloorProgressSummary> = {};
    for (const f of floors) {
      map[f.numero] = calculateFloorProgress(f, floorPlan.walls, settings);
    }
    return map;
  }, [floors, floorPlan.walls, settings]);

  const currentFloor =
    floors.find((f) => f.numero === selectedFloorNum) ?? floors[0];
  const currentProgress = progressByFloor[selectedFloorNum];

  const visibleWalls = useMemo(
    () =>
      isFirstCourse
        ? floorPlan.walls.filter(wallHasPrimeiraFiada)
        : floorPlan.walls,
    [floorPlan.walls, isFirstCourse]
  );

  // Grupos por Studio/zona para seleção rápida em 1 clique
  const studioGroups = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const w of visibleWalls) {
      const key = w.studio || 'Outros';
      const arr = map.get(key) ?? [];
      arr.push(w.id);
      map.set(key, arr);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  }, [visibleWalls]);

  // Resumo da produção do pedreiro filtrado neste pavimento
  const filteredPedreiroStats = useMemo(() => {
    if (!filterPedreiroId) return null;
    let count = 0;
    let areaM2 = 0;
    let linearM = 0;
    let churrUn = 0;

    for (const wall of visibleWalls) {
      const exec = currentFloor.alvenariaMedicoes?.[wall.id];
      if (!exec) continue;
      const isChurr = isChurrasqueiraElement(wall);
      const cfg = resolveWallConfig(currentFloor, wall);
      if (isFirstCourse) {
        const fiadaIds = getPrimeiraFiadaPedreiroIds(exec);
        if (isPrimeiraFiadaConcluida(exec) && fiadaIds.includes(filterPedreiroId)) {
          const share = fiadaIds.length > 0 ? 1 / fiadaIds.length : 1;
          count += 1;
          linearM += resolveFirstCourseLengthM(cfg, wall) * share;
        }
      } else {
        const elevIds = getElevacaoPedreiroIds(exec);
        if (exec.status === 'finalizado' && elevIds.includes(filterPedreiroId)) {
          const share = elevIds.length > 0 ? 1 / elevIds.length : 1;
          count += 1;
          if (isChurr) {
            churrUn += resolveChurrasqueiraUnits(cfg, wall) * share;
          } else {
            const calc = calculateWallMetrics(cfg, exec, settings, {
              pavimentoNumero: currentFloor.numero,
              temPrimeiraFiada: wallHasPrimeiraFiada(wall),
            });
            areaM2 += calc.areaElevacaoM2 * share;
          }
        }
      }
    }

    const pedName =
      filterPedreiroId === EXTERNAL_FIRST_COURSE_MARKER
        ? 'Equipe externa'
        : pedreiros.find((p) => p.id === filterPedreiroId)?.apelido ||
          pedreiros.find((p) => p.id === filterPedreiroId)?.nome ||
          'Pedreiro';

    return {
      pedName,
      count,
      areaM2: Math.round(areaM2 * 100) / 100,
      linearM: Math.round(linearM * 100) / 100,
      churrUn: Math.round(churrUn * 100) / 100,
    };
  }, [filterPedreiroId, visibleWalls, currentFloor, isFirstCourse, settings, pedreiros]);

  // Resumo em tempo real das paredes selecionadas em lote
  const batchSelectionSummary = useMemo(() => {
    let wallsCount = 0;
    let areaM2 = 0;
    let linearM = 0;
    let churrUn = 0;

    for (const wall of visibleWalls) {
      if (!selectedWallIds.has(wall.id)) continue;
      const cfg = resolveWallConfig(currentFloor, wall);
      const isChurr = isChurrasqueiraElement(wall);
      if (isFirstCourse) {
        wallsCount += 1;
        linearM += resolveFirstCourseLengthM(cfg, wall);
      } else if (isChurr) {
        churrUn += resolveChurrasqueiraUnits(cfg, wall);
      } else {
        wallsCount += 1;
        const baseExec = currentFloor.alvenariaMedicoes?.[wall.id] ?? createEmptyWallExecution();
        const calc = calculateWallMetrics(
          cfg,
          { ...baseExec, status: 'finalizado' },
          settings,
          {
            pavimentoNumero: currentFloor.numero,
            temPrimeiraFiada: wallHasPrimeiraFiada(wall),
          }
        );
        areaM2 += calc.areaElevacaoM2;
      }
    }

    return {
      totalSelected: selectedWallIds.size,
      wallsCount,
      areaM2: Math.round(areaM2 * 100) / 100,
      linearM: Math.round(linearM * 100) / 100,
      churrUn,
    };
  }, [visibleWalls, selectedWallIds, currentFloor, isFirstCourse, settings]);

  const selectedWall =
    !multiSelectMode && selectedAnchor
      ? floorPlan.walls.find((w) => w.id === selectedAnchor.wallId) ?? null
      : null;

  const floorReworksCount = useMemo(
    () => retrabalhos.filter((r) => r.pavimentoNumero === selectedFloorNum).length,
    [retrabalhos, selectedFloorNum]
  );

  const handleFloorChange = (num: number) => {
    onSelectFloorNum(num);
    setSelectedAnchor(null);
    setSelectedWallIds(new Set());
  };

  const handleToggleMultiSelect = () => {
    setMultiSelectMode((prev) => {
      const next = !prev;
      setSelectedAnchor(null);
      setSelectedWallIds(new Set());
      return next;
    });
  };

  const handleWallClick = (anchor: WallClickAnchor) => {
    if (multiSelectMode) {
      setSelectedWallIds((prev) => {
        const next = new Set(prev);
        if (next.has(anchor.wallId)) next.delete(anchor.wallId);
        else next.add(anchor.wallId);
        return next;
      });
      return;
    }
    setSelectedAnchor(anchor);
  };

  const handleToggleStudioGroup = (ids: string[]) => {
    setSelectedWallIds((prev) => {
      const next = new Set(prev);
      const allSelected = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const handleSelectAllPending = () => {
    const pendingIds = visibleWalls
      .filter((w) => {
        const exec = currentFloor.alvenariaMedicoes?.[w.id];
        return isFirstCourse
          ? !isPrimeiraFiadaConcluida(exec)
          : exec?.status !== 'finalizado';
      })
      .map((w) => w.id);
    setSelectedWallIds(new Set(pendingIds));
  };

  const handleToggleBatchPedreiro = (id: string) => {
    setBatchPedreiroIds((prev) => {
      if (id === EXTERNAL_FIRST_COURSE_MARKER) {
        return prev.includes(EXTERNAL_FIRST_COURSE_MARKER) ? [] : [EXTERNAL_FIRST_COURSE_MARKER];
      }
      const cleaned = prev.filter((x) => x !== EXTERNAL_FIRST_COURSE_MARKER);
      return cleaned.includes(id) ? cleaned.filter((x) => x !== id) : [...cleaned, id];
    });
  };

  const batchPedreirosButtonLabel = useMemo(() => {
    if (batchPedreiroIds.length === 0) return 'Selecionar pedreiro(s)...';
    if (batchPedreiroIds.includes(EXTERNAL_FIRST_COURSE_MARKER)) return 'Equipe externa';
    const names = batchPedreiroIds
      .map((id) => {
        const p = pedreiros.find((x) => x.id === id);
        return p ? p.apelido || p.nome.split(' ')[0] : '';
      })
      .filter(Boolean);
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]} + ${names[1]} (÷2)`;
    return `${names.length} pedreiros (÷${names.length})`;
  }, [batchPedreiroIds, pedreiros]);

  const handleApplyBatch = async () => {
    if (!canEdit || selectedWallIds.size === 0 || batchSaving) return;
    setBatchSaving(true);
    setBatchPedreiroMenuOpen(false);
    try {
      const parsedCustomCm = parseFloat(batchAlturaCustomCm.replace(',', '.'));
      const customCmValid =
        batchTipo1aId === '__custom__' && Number.isFinite(parsedCustomCm) && parsedCustomCm > 0
          ? parsedCustomCm
          : undefined;
      const effectiveIds = batchStatus === 'nao_iniciado' ? [] : batchPedreiroIds;

      const updates: Record<string, WallExecution> = {};
      for (const wallId of selectedWallIds) {
        const wall = floorPlan.walls.find((w) => w.id === wallId);
        if (!wall) continue;
        const base = currentFloor.alvenariaMedicoes?.[wallId] ?? createEmptyWallExecution();

        if (isFirstCourse) {
          updates[wallId] = {
            ...base,
            primeiraFiadaStatus: batchStatus,
            mesExecucaoPrimeiraFiada: batchMes || getCurrentMonthKey(),
            pedreiroPrimeiraFiadaId: effectiveIds[0] ?? '',
            pedreiroPrimeiraFiadaIds: effectiveIds,
            tipoPrimeiraFiadaId: batchTipo1aId,
            alturaPrimeiraFiadaCm: customCmValid,
          };
        } else {
          updates[wallId] = {
            ...base,
            status: batchStatus,
            mesExecucao: batchMes || getCurrentMonthKey(),
            pedreiroElevacaoId: effectiveIds[0] ?? '',
            pedreiroElevacaoIds: effectiveIds,
          };
        }
      }

      await updateWallExecutionsBatch(selectedFloorNum, updates);
      setSelectedWallIds(new Set());
    } finally {
      setBatchSaving(false);
    }
  };

  return (
    <div className="h-[calc(100dvh-5.75rem)] max-h-[calc(100dvh-5.75rem)] sm:h-[calc(100dvh-6.5rem)] sm:max-h-[calc(100dvh-6.5rem)] xl:h-[calc(100dvh-4rem)] xl:max-h-[calc(100dvh-4rem)] w-full flex flex-col lg:flex-row overflow-hidden">
      {/* Seletor rápido dos 14 pavimentos tipo com barra de rolagem independente */}
      <FloorSelector
        mode={mode}
        selectedFloor={selectedFloorNum}
        onSelectFloor={handleFloorChange}
        progressByFloor={progressByFloor}
      />

      {/* Área principal da planta interativa */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full relative overflow-hidden">
        <div className="shrink-0 bg-white/95 backdrop-blur border-b border-slate-200/80 px-3 sm:px-5 py-1.5 sm:py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2.5">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <h1 className="text-xs sm:text-sm font-semibold text-slate-900 leading-tight">
                  {currentFloor.nome}
                </h1>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                    isFirstCourse
                      ? 'bg-orange-50 text-orange-700 border border-orange-200/80'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                  }`}
                >
                  {isFirstCourse ? '1ª Fiada' : 'Levantamento'}
                </span>
                {currentProgress && (
                  <span className="text-[11px] font-mono text-slate-600">
                    {isFirstCourse ? (
                      <>
                        <strong className="text-orange-700">
                          {currentProgress.percentualPrimeiraFiada}%
                        </strong>{' '}
                        · {currentProgress.primeiraFiadaFinalizadas}/
                        {currentProgress.totalParedesPrimeiraFiada} ·{' '}
                        <strong>{formatNumberBR(currentProgress.metrosPrimeiraFiadaExecutados)} m</strong>
                      </>
                    ) : (
                      <>
                        <strong className="text-emerald-700">
                          {currentProgress.percentualConcluido}%
                        </strong>{' '}
                        · {currentProgress.paredesFinalizadas}/{currentProgress.totalParedes} ·{' '}
                        <strong>{formatNumberBR(currentProgress.areaExecutadaM2)} m²</strong>
                        {currentProgress.totalChurrasqueirasUnidades > 0 && (
                          <span className="ml-1 text-amber-700">
                            · {currentProgress.churrasqueirasExecutadasUnidades}/
                            {currentProgress.totalChurrasqueirasUnidades} churr.
                          </span>
                        )}
                      </>
                    )}
                  </span>
                )}
              </div>
              {filteredPedreiroStats ? (
                <div className="flex items-center gap-2 mt-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/80">
                    <HardHat className="w-3 h-3 text-blue-600" />
                    <span>
                      <strong>{filteredPedreiroStats.pedName}</strong> neste andar:{' '}
                      {filteredPedreiroStats.count}{' '}
                      {isFirstCourse
                        ? `trecho(s) · ${formatNumberBR(filteredPedreiroStats.linearM)} m`
                        : `item(ns) · ${formatNumberBR(filteredPedreiroStats.areaM2)} m²${
                            filteredPedreiroStats.churrUn > 0
                              ? ` + ${filteredPedreiroStats.churrUn} churr.`
                              : ''
                          }`}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setFilterPedreiroId('')}
                    className="text-[11px] text-slate-500 hover:text-slate-900 underline"
                  >
                    Mostrar todos
                  </button>
                </div>
              ) : (
                <p className="hidden sm:block text-[11px] text-slate-500 mt-0.5 truncate">
                  {isFirstCourse
                    ? 'Planta da 1ª fiada (vãos abertos + 5 trechos de churrasqueira) · altura descontada no levantamento'
                    : 'Detecção automática da 1ª fiada (laranja) · vigas e cubetas auditadas pelo estrutural E.95 R02'}
                </p>
              )}
            </div>
          </div>

          <div className="w-full sm:w-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-nowrap sm:flex-wrap pb-0.5 sm:pb-0">
            {/* Filtro visual por pedreiro */}
            <div className="relative inline-flex items-center shrink-0">
              <HardHat className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <select
                value={filterPedreiroId}
                onChange={(e) => setFilterPedreiroId(e.target.value)}
                title="Destacar na planta somente as paredes executadas por um pedreiro"
                className={`h-8 sm:h-9 pl-8 pr-6 rounded-xl border text-[11px] sm:text-xs font-medium transition appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${
                  filterPedreiroId
                    ? 'bg-blue-50 border-blue-300 text-blue-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <option value="">Pedreiro: Todos</option>
                {pedreiros.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.apelido ? `${p.nome} (${p.apelido})` : p.nome}
                  </option>
                ))}
                {isFirstCourse && (
                  <option value={EXTERNAL_FIRST_COURSE_MARKER}>Equipe externa</option>
                )}
              </select>
            </div>

            {/* Camada opcional de vigas e cubetas (DWG estrutural R02) */}
            {hasStructuralOverlayData && floorPlan.tipo !== 'custom_svg' && (
              <button
                type="button"
                onClick={() => setShowStructuralOverlay((v) => !v)}
                title="Exibir ou ocultar as vigas e cubetas do projeto estrutural E.95 R02 sobre a planta"
                className={`shrink-0 h-8 sm:h-9 px-2.5 rounded-xl border text-[11px] sm:text-xs font-medium transition inline-flex items-center gap-1.5 ${
                  showStructuralOverlay
                    ? 'bg-purple-600 text-white border-purple-700 shadow-sm'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-purple-50 hover:border-purple-200 hover:text-purple-800'
                }`}
              >
                <Grid2x2 className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Vigas / Cubetas</span>
              </button>
            )}

            {/* Alternar cores por mês de execução (ativo por padrão na planta 2D) */}
            <button
              type="button"
              onClick={() => setColorByMonth((v) => !v)}
              title="Colorir cada parede concluída conforme o mês de execução"
              className={`shrink-0 h-8 sm:h-9 px-2.5 rounded-xl border text-[11px] sm:text-xs font-medium transition inline-flex items-center gap-1.5 ${
                colorByMonth
                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200/90 shadow-sm'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Palette className={`w-3.5 h-3.5 ${colorByMonth ? 'text-indigo-600' : 'text-slate-400'}`} />
              <span className="hidden sm:inline">Cores por mês</span>
            </button>

            {/* Seleção múltipla em lote */}
            {canEdit && (
              <button
                type="button"
                onClick={handleToggleMultiSelect}
                title="Selecionar várias paredes ou um Studio inteiro de uma vez"
                className={`shrink-0 h-8 sm:h-9 px-2.5 rounded-xl border text-[11px] sm:text-xs font-medium transition inline-flex items-center gap-1.5 whitespace-nowrap ${
                  multiSelectMode
                    ? 'bg-blue-600 text-white border-blue-700 shadow-sm'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>{multiSelectMode ? 'Sair do lote' : 'Lote'}</span>
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => setReworkModalOpen(true)}
                className="shrink-0 h-8 sm:h-9 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-200 text-[11px] sm:text-xs font-medium text-slate-700 hover:text-amber-800 transition inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Wrench className="w-3.5 h-3.5 text-amber-600" />
                <span className="hidden md:inline">Retrabalho</span>
                {floorReworksCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                    {floorReworksCount}
                  </span>
                )}
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => setSvgModalOpen(true)}
                className="shrink-0 h-8 sm:h-9 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] sm:text-xs font-medium text-slate-700 transition inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-blue-600" />
                <span className="hidden xl:inline">Importar SVG</span>
              </button>
            )}
          </div>
        </div>

        {/* Barra compacta de Lançamento em Lote (quando Seleção múltipla está ativa) */}
        {multiSelectMode && canEdit && (
          <div className="shrink-0 bg-blue-50/90 border-b border-blue-200/80 px-3 sm:px-5 py-2 sm:py-2.5 space-y-2 max-h-[36vh] sm:max-h-none overflow-y-auto sm:overflow-visible overscroll-contain">
            {/* Linha 1: seleção rápida por Studio + resumo */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[11px] font-semibold text-blue-900 mr-1">
                  Selecionar rápido:
                </span>
                {studioGroups.map(([studio, ids]) => {
                  const allOn = ids.length > 0 && ids.every((id) => selectedWallIds.has(id));
                  return (
                    <button
                      key={studio}
                      type="button"
                      onClick={() => handleToggleStudioGroup(ids)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium border transition ${
                        allOn
                          ? 'bg-blue-600 text-white border-blue-700 shadow-sm'
                          : 'bg-white text-slate-700 border-blue-200/80 hover:bg-blue-100/70'
                      }`}
                    >
                      {STUDIO_SHORT_LABEL(studio)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={handleSelectAllPending}
                  className="px-2 py-1 rounded-lg text-[11px] font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 transition"
                >
                  Todas pendentes
                </button>
                {selectedWallIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedWallIds(new Set())}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                  >
                    <X className="w-3 h-3" />
                    Limpar
                  </button>
                )}
              </div>

              <div className="text-xs font-mono font-semibold text-blue-950">
                {batchSelectionSummary.totalSelected === 0 ? (
                  <span className="font-sans font-normal text-[11px] text-blue-700">
                    Clique nas paredes da planta ou escolha um Studio
                  </span>
                ) : isFirstCourse ? (
                  <span>
                    {batchSelectionSummary.totalSelected} trecho(s) ·{' '}
                    {formatNumberBR(batchSelectionSummary.linearM)} m
                  </span>
                ) : (
                  <span>
                    {batchSelectionSummary.totalSelected} selecionado(s)
                    {batchSelectionSummary.wallsCount > 0 &&
                      ` · ${formatNumberBR(batchSelectionSummary.areaM2)} m²`}
                    {batchSelectionSummary.churrUn > 0 &&
                      ` · ${batchSelectionSummary.churrUn} churr.`}
                  </span>
                )}
              </div>
            </div>

            {/* Linha 2: campos para aplicar em lote */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex bg-white p-0.5 rounded-xl border border-blue-200/80">
                <button
                  type="button"
                  onClick={() => setBatchStatus('finalizado')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                    batchStatus === 'finalizado'
                      ? isFirstCourse
                        ? 'bg-orange-500 text-white shadow-sm'
                        : 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Finalizado
                </button>
                <button
                  type="button"
                  onClick={() => setBatchStatus('nao_iniciado')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                    batchStatus === 'nao_iniciado'
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Não iniciado
                </button>
              </div>

              {batchStatus === 'finalizado' && (
                <>
                  {/* Seletor múltiplo de 1 ou mais pedreiros em lote (divide igualmente) */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setBatchPedreiroMenuOpen((o) => !o)}
                      className={`h-8 px-2.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition ${
                        batchPedreiroIds.length >= 2
                          ? 'bg-blue-600 text-white border-blue-700 shadow-sm'
                          : 'bg-white border-blue-200 text-slate-800 hover:bg-blue-50/60'
                      }`}
                    >
                      <HardHat className="w-3.5 h-3.5 shrink-0" />
                      <span className="max-w-[180px] truncate">{batchPedreirosButtonLabel}</span>
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    </button>

                    {batchPedreiroMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-30"
                          onClick={() => setBatchPedreiroMenuOpen(false)}
                        />
                        <div className="absolute left-0 mt-1.5 w-64 max-w-[85vw] rounded-2xl bg-white border border-slate-200 shadow-floating p-1.5 z-40">
                          <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-slate-100 mb-1">
                            <span className="text-[11px] font-semibold text-slate-700">
                              Pedreiro(s) do lote
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {batchPedreiroIds.length >= 2
                                ? `Dividido ÷${batchPedreiroIds.length}`
                                : '1 ou mais'}
                            </span>
                          </div>
                          <div className="max-h-52 overflow-y-auto overscroll-contain space-y-0.5">
                            {activePedreiros.map((p) => {
                              const checked = batchPedreiroIds.includes(p.id);
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => handleToggleBatchPedreiro(p.id)}
                                  className={`w-full px-2.5 py-2 rounded-xl text-left text-xs flex items-center gap-2 transition ${
                                    checked
                                      ? 'bg-blue-50 text-blue-950 font-semibold'
                                      : 'text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <span
                                    className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                                      checked
                                        ? 'bg-blue-600 border-blue-700 text-white'
                                        : 'border-slate-300 bg-white'
                                    }`}
                                  >
                                    {checked && <Check className="w-3 h-3" />}
                                  </span>
                                  <span className="truncate">
                                    {p.nome}
                                    {p.apelido ? ` (${p.apelido})` : ''}
                                  </span>
                                </button>
                              );
                            })}
                            {isFirstCourse && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleBatchPedreiro(EXTERNAL_FIRST_COURSE_MARKER)
                                }
                                className={`w-full px-2.5 py-2 rounded-xl text-left text-xs flex items-center gap-2 transition ${
                                  batchPedreiroIds.includes(EXTERNAL_FIRST_COURSE_MARKER)
                                    ? 'bg-slate-100 text-slate-900 font-semibold'
                                    : 'text-slate-500 hover:bg-slate-50'
                                }`}
                              >
                                <span
                                  className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                                    batchPedreiroIds.includes(EXTERNAL_FIRST_COURSE_MARKER)
                                      ? 'bg-slate-800 border-slate-900 text-white'
                                      : 'border-slate-300 bg-white'
                                  }`}
                                >
                                  {batchPedreiroIds.includes(EXTERNAL_FIRST_COURSE_MARKER) && (
                                    <Check className="w-3 h-3" />
                                  )}
                                </span>
                                <span className="truncate">Equipe externa</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  <input
                    type="month"
                    value={batchMes}
                    onChange={(e) => setBatchMes(e.target.value)}
                    className="h-8 px-2.5 rounded-xl border border-blue-200 bg-white text-xs font-mono text-slate-800 focus:outline-none focus:border-blue-500"
                  />

                  {isFirstCourse && (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={batchTipo1aId}
                        onChange={(e) => {
                          setBatchTipo1aId(e.target.value);
                          if (e.target.value !== '__custom__') setBatchAlturaCustomCm('');
                        }}
                        className="h-8 px-2.5 rounded-xl border border-orange-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-orange-500"
                      >
                        {settings.tiposPrimeiraFiada.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.nome} ({t.alturaCm} cm)
                          </option>
                        ))}
                        <option value="__custom__">Outra altura (cm)...</option>
                      </select>

                      {batchTipo1aId === '__custom__' && (
                        <input
                          type="number"
                          step="0.5"
                          min="1"
                          placeholder="cm"
                          value={batchAlturaCustomCm}
                          onChange={(e) => setBatchAlturaCustomCm(e.target.value)}
                          className="w-20 h-8 px-2 rounded-xl border border-orange-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-orange-500"
                        />
                      )}
                    </div>
                  )}
                </>
              )}

              <button
                type="button"
                disabled={selectedWallIds.size === 0 || batchSaving}
                onClick={handleApplyBatch}
                className="ml-auto h-8 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm inline-flex items-center gap-1.5 transition disabled:opacity-45"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {batchSaving
                    ? 'Aplicando...'
                    : `Aplicar em ${selectedWallIds.size} ${
                        selectedWallIds.size === 1 ? 'item' : 'itens'
                      }`}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Canvas SVG Interativo */}
        <div className="flex-1 min-h-0 relative flex overflow-hidden">
          <InteractiveFloorPlan
            mode={mode}
            floor={currentFloor}
            floorPlan={floorPlan}
            selectedWallId={selectedWall?.id ?? null}
            selectedWallIds={multiSelectMode ? selectedWallIds : undefined}
            filterPedreiroId={filterPedreiroId}
            showStructuralOverlay={showStructuralOverlay}
            colorByMonth={colorByMonth}
            onSelectWall={handleWallClick}
            onClearSelection={() => {
              if (!multiSelectMode) setSelectedAnchor(null);
            }}
          />

          {selectedWall && selectedAnchor && !multiSelectMode && (
            <WallFloatingMenu
              mode={mode}
              pavimentoNumero={selectedFloorNum}
              wall={selectedWall}
              wallConfig={resolveWallConfig(currentFloor, selectedWall)}
              execution={currentFloor.alvenariaMedicoes?.[selectedWall.id]}
              settings={settings}
              pedreiros={pedreiros}
              canEdit={canEdit}
              anchor={{ x: selectedAnchor.clientX, y: selectedAnchor.clientY }}
              onClose={() => setSelectedAnchor(null)}
              onSaveExecution={(nextExec) =>
                updateWallExecution(selectedFloorNum, selectedWall.id, nextExec)
              }
              onSaveConfig={(nextCfg) =>
                updateWallConfig(selectedFloorNum, selectedWall.id, nextCfg)
              }
              onReplicateConfig={(nextCfg) =>
                replicateWallConfig(selectedWall.id, nextCfg)
              }
            />
          )}
        </div>
      </div>

      <SvgImportModal open={svgModalOpen} onClose={() => setSvgModalOpen(false)} />

      <OccurrenceModal
        open={reworkModalOpen}
        kind="retrabalho"
        defaultPavimento={selectedFloorNum}
        defaultParedeId={selectedWall?.id ?? ''}
        onClose={() => setReworkModalOpen(false)}
      />
    </div>
  );
}
