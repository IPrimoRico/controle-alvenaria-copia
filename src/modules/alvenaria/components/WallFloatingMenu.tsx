import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  CopyCheck,
  Info,
  Settings,
  X,
} from 'lucide-react';
import {
  EXTERNAL_FIRST_COURSE_MARKER,
  type AlvenariaSettings,
  type OpeningDeductionMode,
  type Pedreiro,
  type PlanWallGeometry,
  type WallExecution,
  type WallStatus,
  type WallTechnicalConfig,
} from '../../../types/domain';
import {
  calculateWallMetrics,
  createEmptyWallExecution,
  formatCurrencyBRL,
  formatNumberBR,
  getCurrentMonthKey,
  getElevacaoPedreiroIds,
  getPrimeiraFiadaPedreiroIds,
  isChurrasqueiraElement,
  isPrimeiraFiadaConcluida,
  resolveChurrasqueiraUnits,
  resolveFirstCourseHeight,
  resolveFirstCourseLengthM,
  wallHasPrimeiraFiada,
} from '../engine/calculations';

interface WallFloatingMenuProps {
  mode: 'primeira_fiada' | 'levantamento';
  pavimentoNumero: number;
  wall: PlanWallGeometry;
  wallConfig: WallTechnicalConfig;
  execution: WallExecution | undefined;
  settings: AlvenariaSettings;
  pedreiros: Pedreiro[];
  canEdit: boolean;
  anchor: { x: number; y: number };
  onClose: () => void;
  onSaveExecution: (next: WallExecution) => Promise<void>;
  onSaveConfig: (next: WallTechnicalConfig) => Promise<void>;
  onReplicateConfig: (next: WallTechnicalConfig) => Promise<void>;
}

export function WallFloatingMenu({
  mode: tabMode,
  pavimentoNumero,
  wall,
  wallConfig,
  execution,
  settings,
  pedreiros,
  canEdit,
  anchor,
  onClose,
  onSaveExecution,
  onSaveConfig,
  onReplicateConfig,
}: WallFloatingMenuProps) {
  const [panelView, setPanelView] = useState<'medicao' | 'config'>('medicao');
  const [saving, setSaving] = useState(false);
  const [replicating, setReplicating] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobileViewport(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Estado Levantamento (suporta 1 ou mais pedreiros dividindo igualmente)
  const [statusLev, setStatusLev] = useState<WallStatus>(execution?.status ?? 'nao_iniciado');
  const [mesLev, setMesLev] = useState(execution?.mesExecucao || getCurrentMonthKey());
  const [pedreiroElevacaoIds, setPedreiroElevacaoIds] = useState<string[]>(() =>
    getElevacaoPedreiroIds(execution)
  );

  // Estado 1ª Fiada (independente! Também suporta 1 ou mais pedreiros)
  const [status1a, setStatus1a] = useState<WallStatus>(
    isPrimeiraFiadaConcluida(execution) ? 'finalizado' : 'nao_iniciado'
  );
  const [mes1a, setMes1a] = useState(
    execution?.mesExecucaoPrimeiraFiada || execution?.mesExecucao || getCurrentMonthKey()
  );
  const [pedreiro1aIds, setPedreiro1aIds] = useState<string[]>(() =>
    getPrimeiraFiadaPedreiroIds(execution)
  );
  const [tipo1aId, setTipo1aId] = useState(
    execution?.tipoPrimeiraFiadaId || wallConfig.tipoPrimeiraFiadaId || 'tijolo-em-pe'
  );
  const [altura1aCustomCm, setAltura1aCustomCm] = useState<string>(
    execution?.alturaPrimeiraFiadaCm ? String(execution.alturaPrimeiraFiadaCm) : ''
  );

  // Estado das configurações específicas da parede (engrenagem)
  const [draftConfig, setDraftConfig] = useState<WallTechnicalConfig>(wallConfig);

  useEffect(() => {
    const baseExec = execution ?? createEmptyWallExecution();
    setStatusLev(baseExec.status);
    setMesLev(baseExec.mesExecucao || getCurrentMonthKey());
    setPedreiroElevacaoIds(getElevacaoPedreiroIds(baseExec));

    setStatus1a(isPrimeiraFiadaConcluida(baseExec) ? 'finalizado' : 'nao_iniciado');
    setMes1a(
      baseExec.mesExecucaoPrimeiraFiada || baseExec.mesExecucao || getCurrentMonthKey()
    );
    setPedreiro1aIds(getPrimeiraFiadaPedreiroIds(baseExec));
    setTipo1aId(baseExec.tipoPrimeiraFiadaId || wallConfig.tipoPrimeiraFiadaId || 'tijolo-em-pe');
    setAltura1aCustomCm(
      baseExec.alturaPrimeiraFiadaCm ? String(baseExec.alturaPrimeiraFiadaCm) : ''
    );
    setDraftConfig(wallConfig);
    setPanelView('medicao');
  }, [wall.id, pavimentoNumero, execution, wallConfig, tabMode]);

  const floatingStyle = useMemo<React.CSSProperties>(() => {
    if (typeof window === 'undefined') return {};
    const panelWidth = panelView === 'config' ? 356 : 336;
    const margin = 16;
    const topSafe = window.innerWidth >= 1280 ? 76 : 116;
    const maxViewportHeight = Math.max(280, window.innerHeight - topSafe - margin);
    const panelHeight = Math.min(maxViewportHeight, panelView === 'config' ? 580 : 440);

    let left = anchor.x + 18;
    let top = anchor.y - 40;

    if (left + panelWidth > window.innerWidth - margin) {
      left = anchor.x - panelWidth - 18;
    }
    if (left < margin) {
      left = Math.max(margin, (window.innerWidth - panelWidth) / 2);
    }

    if (top + panelHeight > window.innerHeight - margin) {
      top = window.innerHeight - panelHeight - margin;
    }
    if (top < topSafe) {
      top = topSafe;
    }

    const maxHeight = Math.max(260, window.innerHeight - Math.round(top) - margin);

    return {
      left: `${Math.round(left)}px`,
      top: `${Math.round(top)}px`,
      width: `${panelWidth}px`,
      maxHeight: `${maxHeight}px`,
    };
  }, [anchor.x, anchor.y, panelView]);

  const activeConfigForPreview = panelView === 'config' ? draftConfig : wallConfig;
  const parsedCustomCm = parseFloat(altura1aCustomCm.replace(',', '.'));
  const currentExecDraft: WallExecution = {
    status: statusLev,
    mesExecucao: mesLev,
    pedreiroElevacaoId: pedreiroElevacaoIds[0] ?? '',
    pedreiroElevacaoIds,
    primeiraFiadaStatus: status1a,
    mesExecucaoPrimeiraFiada: mes1a,
    pedreiroPrimeiraFiadaId: pedreiro1aIds[0] ?? '',
    pedreiroPrimeiraFiadaIds: pedreiro1aIds,
    tipoPrimeiraFiadaId: tipo1aId,
    alturaPrimeiraFiadaCm:
      tipo1aId === '__custom__' && Number.isFinite(parsedCustomCm) && parsedCustomCm > 0
        ? parsedCustomCm
        : undefined,
  };

  const isChurr = isChurrasqueiraElement(wall);
  const churrUnits = isChurr ? resolveChurrasqueiraUnits(activeConfigForPreview, wall) : 0;
  const precoChurr = Math.max(0, Number(settings.precoUnidadeChurrasqueira) || 0);
  const hasFiadaInProject = wallHasPrimeiraFiada(wall);
  const firstCourseLengthM = resolveFirstCourseLengthM(activeConfigForPreview, wall);
  const doorGaps = wall.primeiraFiadaDoorGaps ?? [];
  const totalDoorGapM = doorGaps.reduce((s, g) => s + g.larguraM, 0);

  const metrics = calculateWallMetrics(
    activeConfigForPreview,
    currentExecDraft,
    settings,
    {
      pavimentoNumero,
      temPrimeiraFiada: hasFiadaInProject,
      isChurrasqueira: isChurr,
      quantidadeUnidades: churrUnits,
    }
  );

  const firstCourseResolved = resolveFirstCourseHeight(
    activeConfigForPreview,
    currentExecDraft,
    settings
  );

  const persistExecution = async (patch: Partial<WallExecution>) => {
    if (!canEdit) return;
    const next: WallExecution = {
      ...currentExecDraft,
      ...patch,
    };

    if (patch.status !== undefined) setStatusLev(patch.status);
    if (patch.mesExecucao !== undefined) setMesLev(patch.mesExecucao);
    if (patch.pedreiroElevacaoIds !== undefined) setPedreiroElevacaoIds(patch.pedreiroElevacaoIds);
    if (patch.primeiraFiadaStatus !== undefined) setStatus1a(patch.primeiraFiadaStatus);
    if (patch.mesExecucaoPrimeiraFiada !== undefined) setMes1a(patch.mesExecucaoPrimeiraFiada);
    if (patch.pedreiroPrimeiraFiadaIds !== undefined) setPedreiro1aIds(patch.pedreiroPrimeiraFiadaIds);
    if (patch.tipoPrimeiraFiadaId !== undefined) setTipo1aId(patch.tipoPrimeiraFiadaId);

    setSaving(true);
    try {
      await onSaveExecution(next);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleElevacaoPedreiro = (id: string) => {
    if (!canEdit) return;
    const exists = pedreiroElevacaoIds.includes(id);
    const nextIds = exists
      ? pedreiroElevacaoIds.filter((x) => x !== id)
      : [...pedreiroElevacaoIds, id];
    persistExecution({
      pedreiroElevacaoId: nextIds[0] ?? '',
      pedreiroElevacaoIds: nextIds,
    });
  };

  const handleToggle1aPedreiro = (id: string) => {
    if (!canEdit) return;
    let nextIds: string[];
    if (id === EXTERNAL_FIRST_COURSE_MARKER) {
      nextIds = pedreiro1aIds.includes(EXTERNAL_FIRST_COURSE_MARKER)
        ? []
        : [EXTERNAL_FIRST_COURSE_MARKER];
    } else {
      const cleaned = pedreiro1aIds.filter((x) => x !== EXTERNAL_FIRST_COURSE_MARKER);
      nextIds = cleaned.includes(id) ? cleaned.filter((x) => x !== id) : [...cleaned, id];
    }
    persistExecution({
      pedreiroPrimeiraFiadaId: nextIds[0] ?? '',
      pedreiroPrimeiraFiadaIds: nextIds,
    });
  };

  const handleSaveFloorConfig = async () => {
    if (!canEdit) return;
    setSaving(true);
    try {
      await onSaveConfig(draftConfig);
      setPanelView('medicao');
    } finally {
      setSaving(false);
    }
  };

  const handleReplicateAll = async () => {
    if (!canEdit) return;
    setReplicating(true);
    try {
      await onReplicateConfig(draftConfig);
      setPanelView('medicao');
    } finally {
      setReplicating(false);
    }
  };

  const selectableElevacaoPedreiros = pedreiros.filter(
    (p) => p.ativo || pedreiroElevacaoIds.includes(p.id)
  );
  const selectable1aPedreiros = pedreiros.filter(
    (p) => p.ativo || pedreiro1aIds.includes(p.id)
  );
  const isExternal1a = pedreiro1aIds.includes(EXTERNAL_FIRST_COURSE_MARKER);
  const firstCourseMasonName = isExternal1a
    ? 'Equipe externa'
    : pedreiro1aIds.length > 0
      ? pedreiro1aIds
          .map((id) => {
            const p = pedreiros.find((x) => x.id === id);
            return p ? p.apelido || p.nome : '';
          })
          .filter(Boolean)
          .join(' + ')
      : undefined;

  return (
    <>
      {isMobileViewport && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-slate-900/35 backdrop-blur-[1px]"
        />
      )}
      <div
        style={isMobileViewport ? undefined : floatingStyle}
        onClick={(e) => e.stopPropagation()}
        className={
          isMobileViewport
            ? 'fixed inset-x-0 bottom-0 z-50 w-full max-h-[82dvh] bg-white rounded-t-2xl border-t border-slate-200 shadow-2xl overflow-hidden flex flex-col'
            : 'fixed z-40 max-w-[calc(100vw-24px)] bg-white/98 backdrop-blur rounded-2xl border border-slate-200/90 shadow-floating overflow-hidden flex flex-col'
        }
      >
        {isMobileViewport && (
          <div className="shrink-0 flex justify-center pt-2 pb-0.5 bg-slate-50/70">
            <span className="w-10 h-1 rounded-full bg-slate-300" />
          </div>
        )}
      {/* Header */}
      <div className="shrink-0 px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
        {panelView === 'medicao' ? (
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold px-1.5 py-0.5 rounded-md bg-slate-900 text-white">
                {wall.id}
              </span>
              <span className="text-xs font-semibold text-slate-800 truncate">
                {wall.studio}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">{wall.label}</p>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setPanelView('medicao')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Configurar {wall.id}</span>
          </button>
        )}

        <div className="flex items-center gap-1 shrink-0">
          {panelView === 'medicao' && (
            <button
              type="button"
              onClick={() => setPanelView('config')}
              title="Configurações específicas desta parede"
              className="w-8 h-8 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 flex items-center justify-center transition"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Fechar"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* MODO 1A: ABA PRIMEIRA FIADA */}
      {panelView === 'medicao' && tabMode === 'primeira_fiada' && (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
              Status da 1ª Fiada · Tipo {String(pavimentoNumero).padStart(2, '0')}
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => persistExecution({ primeiraFiadaStatus: 'nao_iniciado' })}
                className={`h-9 rounded-lg text-xs font-semibold transition ${
                  status1a === 'nao_iniciado'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Não iniciado
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => persistExecution({ primeiraFiadaStatus: 'finalizado' })}
                className={`h-9 rounded-lg text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 ${
                  status1a === 'finalizado'
                    ? 'bg-orange-500 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {status1a === 'finalizado' && <Check className="w-3.5 h-3.5" />}
                <span>Finalizado</span>
              </button>
            </div>
          </div>

          {/* Altura / Tipo da 1ª Fiada — desconta automaticamente no Levantamento! */}
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Altura da 1ª Fiada (desconto automático no levantamento)
            </label>
            <select
              disabled={!canEdit}
              value={tipo1aId}
              onChange={(e) => {
                const val = e.target.value;
                setTipo1aId(val);
                if (val !== '__custom__') {
                  setAltura1aCustomCm('');
                  persistExecution({
                    tipoPrimeiraFiadaId: val,
                    alturaPrimeiraFiadaCm: undefined,
                  });
                }
              }}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            >
              {settings.tiposPrimeiraFiada.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome} ({t.alturaCm} cm)
                </option>
              ))}
              <option value="__custom__">Outra altura personalizada (cm)...</option>
            </select>

            {tipo1aId === '__custom__' && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  placeholder="Ex.: 19"
                  disabled={!canEdit}
                  value={altura1aCustomCm}
                  onChange={(e) => {
                    const v = e.target.value;
                    setAltura1aCustomCm(v);
                    const n = parseFloat(v.replace(',', '.'));
                    if (Number.isFinite(n) && n > 0) {
                      persistExecution({
                        tipoPrimeiraFiadaId: '__custom__',
                        alturaPrimeiraFiadaCm: n,
                      });
                    }
                  }}
                  className="flex-1 h-9 px-3 rounded-xl border border-orange-200 bg-orange-50/40 text-xs font-mono text-slate-900 focus:outline-none focus:border-orange-500"
                />
                <span className="text-xs text-slate-500">cm</span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Mês de execução (1ª Fiada)
            </label>
            <input
              type="month"
              disabled={!canEdit}
              value={mes1a}
              onChange={(e) => persistExecution({ mesExecucaoPrimeiraFiada: e.target.value })}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[11px] font-medium text-slate-500">
                Pedreiro(s) — 1ª Fiada
              </label>
              {!isExternal1a && pedreiro1aIds.length >= 2 ? (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200">
                  Dividido ÷{pedreiro1aIds.length}
                </span>
              ) : (
                <span className="text-[10px] text-slate-400">Selecione 1 ou mais</span>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white max-h-36 overflow-y-auto overscroll-contain divide-y divide-slate-100">
              {selectable1aPedreiros.map((p) => {
                const checked = pedreiro1aIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleToggle1aPedreiro(p.id)}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center gap-2 transition ${
                      checked
                        ? 'bg-orange-50/90 text-orange-950 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition ${
                        checked
                          ? 'bg-orange-500 border-orange-600 text-white'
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
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => handleToggle1aPedreiro(EXTERNAL_FIRST_COURSE_MARKER)}
                className={`w-full px-3 py-2 text-left text-xs flex items-center gap-2 transition ${
                  isExternal1a
                    ? 'bg-slate-100 text-slate-900 font-semibold'
                    : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition ${
                    isExternal1a
                      ? 'bg-slate-800 border-slate-900 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {isExternal1a && <Check className="w-3 h-3" />}
                </span>
                <span className="truncate">Equipe externa (sem medição interna)</span>
              </button>
            </div>
          </div>

          {doorGaps.length > 0 && (
            <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 px-3 py-2 text-[11px] text-amber-900 leading-snug">
              <span className="font-semibold">
                {doorGaps.length === 1
                  ? '1 vão de porta descontado'
                  : `${doorGaps.length} vãos de porta descontados`}
              </span>{' '}
              pela planta DWG da 1ª fiada (−{formatNumberBR(totalDoorGapM)} m sobre{' '}
              {formatNumberBR(wallConfig.comprimentoM)} m).
            </div>
          )}

          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
            <div className="text-slate-500 font-mono">
              <strong className="text-orange-700">{formatNumberBR(firstCourseLengthM)} m</strong>
              {firstCourseResolved.alturaCm > 0 && (
                <span> · −{firstCourseResolved.alturaCm} cm no lev.</span>
              )}
            </div>
            <div className="text-right font-mono leading-tight">
              <div className="font-semibold text-slate-800">
                {saving
                  ? 'Salvando...'
                  : formatCurrencyBRL(
                      isExternal1a ? 0 : firstCourseLengthM * settings.precoMLinearPrimeiraFiada
                    )}
              </div>
              {!saving && !isExternal1a && pedreiro1aIds.length >= 2 && (
                <div className="text-[10px] text-orange-700 font-semibold">
                  {formatCurrencyBRL(
                    (firstCourseLengthM * settings.precoMLinearPrimeiraFiada) /
                      pedreiro1aIds.length
                  )}{' '}
                  / ped.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODO 1B: ABA LEVANTAMENTO (DETECÇÃO AUTOMÁTICA DA 1ª FIADA OU CHURRASQUEIRA POR UNIDADE) */}
      {panelView === 'medicao' && tabMode === 'levantamento' && (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3.5">
          {/* Banner superior */}
          {isChurr ? (
            <div className="rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-2 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-snug text-amber-950">
                <span className="font-semibold">
                  {churrUnits > 1
                    ? `Churrasqueira Dupla (${churrUnits} unidades)`
                    : 'Churrasqueira Simples (1 unidade)'}
                </span>
                <div className="text-amber-800 mt-0.5">
                  {precoChurr > 0
                    ? `Medida por unidade (${formatCurrencyBRL(precoChurr)}/un.).`
                    : 'Medida por unidade. Defina o valor unitário em Configurações quando desejar.'}
                </div>
              </div>
            </div>
          ) : !hasFiadaInProject ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-start gap-2">
              <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-snug text-slate-600">
                <span className="font-semibold text-slate-700">
                  Parede sem 1ª fiada no projeto
                </span>
                <div className="mt-0.5">
                  Retirada da planta DWG da 1ª fiada. Altura integral aplicada automaticamente.
                </div>
              </div>
            </div>
          ) : status1a === 'finalizado' ? (
            <div className="rounded-xl bg-orange-50 border border-orange-200/80 px-3 py-2 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-snug text-orange-950">
                <span className="font-semibold">1ª Fiada identificada automaticamente</span>
                <div className="text-orange-800 mt-0.5">
                  {firstCourseResolved.nome} ({firstCourseResolved.alturaCm} cm descontados)
                  {firstCourseMasonName ? ` · ${firstCourseMasonName}` : ''}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-start gap-2">
              <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-snug text-slate-600">
                <span className="font-semibold text-slate-700">Sem 1ª fiada registrada</span>
                <div className="mt-0.5">
                  Altura integral aplicada (sem desconto de 1ª fiada).
                </div>
              </div>
            </div>
          )}

          {/* Status do Levantamento / Churrasqueira */}
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
              {isChurr ? 'Status da Churrasqueira' : 'Status do Levantamento'} · Tipo{' '}
              {String(pavimentoNumero).padStart(2, '0')}
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => persistExecution({ status: 'nao_iniciado' })}
                className={`h-9 rounded-lg text-xs font-semibold transition ${
                  statusLev === 'nao_iniciado'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Não iniciado
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => persistExecution({ status: 'finalizado' })}
                className={`h-9 rounded-lg text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 ${
                  statusLev === 'finalizado'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {statusLev === 'finalizado' && <Check className="w-3.5 h-3.5" />}
                <span>Finalizado</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              {isChurr ? 'Mês de execução (Churrasqueira)' : 'Mês de execução (Levantamento)'}
            </label>
            <input
              type="month"
              disabled={!canEdit}
              value={mesLev}
              onChange={(e) => persistExecution({ mesExecucao: e.target.value })}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[11px] font-medium text-slate-500">
                {isChurr ? 'Pedreiro(s) — Churrasqueira' : 'Pedreiro(s) — Levantamento'}
              </label>
              {pedreiroElevacaoIds.length >= 2 ? (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Dividido ÷{pedreiroElevacaoIds.length}
                </span>
              ) : (
                <span className="text-[10px] text-slate-400">Selecione 1 ou mais</span>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white max-h-36 overflow-y-auto overscroll-contain divide-y divide-slate-100">
              {selectableElevacaoPedreiros.length === 0 ? (
                <div className="px-3 py-2.5 text-[11px] text-slate-400">
                  Nenhum pedreiro cadastrado ainda.
                </div>
              ) : (
                selectableElevacaoPedreiros.map((p) => {
                  const checked = pedreiroElevacaoIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleToggleElevacaoPedreiro(p.id)}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center gap-2 transition ${
                        checked
                          ? 'bg-emerald-50/90 text-emerald-950 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition ${
                          checked
                            ? 'bg-emerald-600 border-emerald-700 text-white'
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
                })
              )}
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
            {isChurr ? (
              <>
                <div className="text-slate-500 font-mono">
                  <strong className="text-amber-700">
                    {churrUnits} {churrUnits === 1 ? 'unidade' : 'unidades'}
                  </strong>
                  {precoChurr > 0 ? (
                    <span> · {formatCurrencyBRL(precoChurr)}/un.</span>
                  ) : (
                    <span className="font-sans text-slate-400"> · Valor a definir</span>
                  )}
                </div>
                <div className="text-right font-mono leading-tight">
                  <div className="font-semibold text-emerald-700">
                    {saving
                      ? 'Salvando...'
                      : precoChurr > 0
                        ? formatCurrencyBRL(metrics.valorChurrasqueiraReais)
                        : 'A definir'}
                  </div>
                  {!saving && precoChurr > 0 && pedreiroElevacaoIds.length >= 2 && (
                    <div className="text-[10px] text-emerald-700">
                      {formatCurrencyBRL(
                        metrics.valorChurrasqueiraReais / pedreiroElevacaoIds.length
                      )}{' '}
                      / ped.
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="text-slate-500 font-mono">
                  <strong className="text-slate-800">
                    {formatNumberBR(metrics.areaElevacaoM2)} m²
                  </strong>
                  <span> · H={formatNumberBR(metrics.alturaEfetivaM)}m</span>
                  {wallConfig.nervuraCubeta && (
                    <span className="ml-1.5 text-blue-600 font-sans font-medium">Cubeta</span>
                  )}
                </div>
                <div className="text-right font-mono leading-tight">
                  <div className="font-semibold text-emerald-700">
                    {saving ? 'Salvando...' : formatCurrencyBRL(metrics.valorElevacaoReais)}
                  </div>
                  {!saving && pedreiroElevacaoIds.length >= 2 && (
                    <div className="text-[10px] text-emerald-700">
                      {formatCurrencyBRL(metrics.valorElevacaoReais / pedreiroElevacaoIds.length)} /
                      ped.
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODO 2: Configurações Específicas da Parede ou Churrasqueira (Engrenagem) */}
      {panelView === 'config' && (
        <>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3">
          {isChurr ? (
            <>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Quantidade de churrasqueiras neste bloco (unidades)
                </label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  max="10"
                  disabled={!canEdit}
                  value={resolveChurrasqueiraUnits(draftConfig, wall)}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      quantidadeUnidades: Math.max(1, Math.round(parseFloat(e.target.value) || 1)),
                    }))
                  }
                  className="w-full h-10 px-3 rounded-xl border border-amber-200 bg-amber-50/40 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  1 = simples · 2 = churrasqueira dupla (apartamentos das pontas).
                </p>
              </div>

              {hasFiadaInProject && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Comprimento do trecho da 1ª fiada (m)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!canEdit}
                    value={resolveFirstCourseLengthM(draftConfig, wall)}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        comprimentoPrimeiraFiadaM: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-xl border border-orange-200 bg-orange-50/30 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>
              )}

              <div className="rounded-xl bg-slate-900 text-slate-100 p-3 text-[11px] space-y-1 font-mono">
                <div className="flex justify-between text-slate-400">
                  <span>Unidades:</span>
                  <span className="text-white font-semibold">{churrUnits} un.</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-700/80">
                  <span className="text-slate-300">Valor calculado:</span>
                  <span className="text-emerald-400 font-semibold">
                    {precoChurr > 0
                      ? formatCurrencyBRL(metrics.valorChurrasqueiraReais)
                      : 'Valor unitário em branco'}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Comprimento (m)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.1"
                disabled={!canEdit}
                value={draftConfig.comprimentoM}
                onChange={(e) =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    comprimentoM: Math.max(0, parseFloat(e.target.value) || 0),
                  }))
                }
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Altura de viga (m)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!canEdit}
                value={draftConfig.alturaVigaM}
                onChange={(e) =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    alturaVigaM: Math.max(0, parseFloat(e.target.value) || 0),
                  }))
                }
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          {hasFiadaInProject && (
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Comprimento da 1ª fiada (m · descontando vãos das portas)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!canEdit}
                value={resolveFirstCourseLengthM(draftConfig, wall)}
                onChange={(e) =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    comprimentoPrimeiraFiadaM: Math.max(0, parseFloat(e.target.value) || 0),
                  }))
                }
                className="w-full h-9 px-2.5 rounded-xl border border-orange-200 bg-orange-50/30 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Tipo padrão de 1ª fiada (para replicar nos 14 andares)
            </label>
            <select
              disabled={!canEdit}
              value={draftConfig.tipoPrimeiraFiadaId}
              onChange={(e) =>
                setDraftConfig((prev) => ({ ...prev, tipoPrimeiraFiadaId: e.target.value }))
              }
              className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              <option value="nenhuma">Nenhuma (0 cm)</option>
              {settings.tiposPrimeiraFiada.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome} ({t.alturaCm} cm)
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-slate-200/80 p-2.5 space-y-2 bg-slate-50/50">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-700">
                Descontar vãos (portas/janelas)
              </span>
              <span className="text-[10px] text-slate-400">
                Global: {settings.descontarVaosGlobal ? 'Sim' : 'Não'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 bg-slate-200/60 p-0.5 rounded-lg">
              {(
                [
                  { id: 'global', label: 'Global' },
                  { id: 'sim', label: 'Descontar' },
                  { id: 'nao', label: 'Não' },
                ] as Array<{ id: OpeningDeductionMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() =>
                    setDraftConfig((prev) => ({ ...prev, descontarVaosMode: opt.id }))
                  }
                  className={`h-7 rounded-md text-[11px] font-medium transition ${
                    draftConfig.descontarVaosMode === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label className="text-[11px] text-slate-500">Área total dos vãos (m²)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!canEdit}
                value={draftConfig.areaVaosM2}
                onChange={(e) =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    areaVaosM2: Math.max(0, parseFloat(e.target.value) || 0),
                  }))
                }
                className="w-24 h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-mono text-right text-slate-800 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200/80 bg-white cursor-pointer hover:border-blue-300 transition">
            <div>
              <div className="text-xs font-medium text-slate-800">Nervura de cubeta da laje</div>
              <div className="text-[11px] text-slate-500">
                Soma +{settings.alturaNervuraCubetaCm} cm ao pé-direito desta parede
              </div>
            </div>
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={draftConfig.nervuraCubeta}
              onChange={(e) =>
                setDraftConfig((prev) => ({ ...prev, nervuraCubeta: e.target.checked }))
              }
              className="w-4 h-4 rounded accent-blue-600"
            />
          </label>

          {/* Memória de cálculo instantânea */}
          <div className="rounded-xl bg-slate-900 text-slate-100 p-3 text-[11px] space-y-1 font-mono">
            <div className="flex justify-between text-slate-400">
              <span>Altura efetiva:</span>
              <span className="text-white font-semibold">
                {formatNumberBR(metrics.alturaEfetivaM)} m
              </span>
            </div>
            <div className="text-[10px] text-slate-400">
              {formatNumberBR(metrics.peDireitoBaseM)}
              {metrics.acrescimoCubetaM > 0
                ? ` + ${formatNumberBR(metrics.acrescimoCubetaM)} (cubeta)`
                : ''}
              {metrics.descontoVigaM > 0
                ? ` − ${formatNumberBR(metrics.descontoVigaM)} (viga)`
                : ''}
              {metrics.descontoPrimeiraFiadaM > 0
                ? ` − ${formatNumberBR(metrics.descontoPrimeiraFiadaM)} (1ª fiada)`
                : ''}
            </div>
            <div className="flex justify-between pt-1 border-t border-slate-700/80">
              <span className="text-slate-300">Área líquida:</span>
              <span className="text-emerald-400 font-semibold">
                {formatNumberBR(metrics.areaElevacaoM2)} m²
              </span>
            </div>
          </div>
            </>
          )}
          </div>

          {canEdit && (
            <div className="shrink-0 border-t border-slate-200/80 bg-slate-50/95 px-4 py-3 space-y-2">
              <button
                type="button"
                disabled={saving || replicating}
                onClick={handleSaveFloorConfig}
                className="w-full h-9 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition disabled:opacity-60"
              >
                {saving
                  ? 'Salvando...'
                  : `Salvar apenas no Tipo ${String(pavimentoNumero).padStart(2, '0')}`}
              </button>

              <button
                type="button"
                disabled={saving || replicating}
                onClick={handleReplicateAll}
                className="w-full h-9 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <CopyCheck className="w-3.5 h-3.5" />
                <span>
                  {replicating
                    ? 'Salvando nos 14 pavimentos...'
                    : 'Salvar em todos os 14 pavimentos tipo'}
                </span>
              </button>
            </div>
          )}
        </>
      )}
      </div>
    </>
  );
}
