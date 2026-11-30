import React, { useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Box,
  Calendar,
  Clock,
  Layers,
  Ruler,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useObra } from '../../../contexts/ObraContext';
import {
  OccurrenceModal,
  type OccurrenceKind,
} from '../../../components/modals/OccurrenceModal';
import type { AppTabId } from '../../../types/domain';
import {
  OccurrencesByFloorPanel,
  type OccurrenceStatusFilter,
} from '../components/OccurrencesByFloorPanel';
import { buildObraAnalytics } from '../engine/analytics';
import {
  formatCurrencyBRL,
  formatMonthLabel,
  formatNumberBR,
  getCurrentMonthKey,
  getOccurrencePedreiroIds,
  getReworkStatus,
} from '../engine/calculations';

interface VisaoGeralViewProps {
  onNavigateTab: (tab: AppTabId, floorNum?: number) => void;
}

export function VisaoGeralView({ onNavigateTab }: VisaoGeralViewProps) {
  const { canEdit } = useAuth();
  const {
    floors,
    floorPlan,
    settings,
    pedreiros,
    retrabalhos,
    advertencias,
    setRetrabalhoStatus,
    setAdvertenciaResolvida,
    removeRetrabalho,
    removeAdvertencia,
  } = useObra();

  const [mesReferencia, setMesReferencia] = useState(getCurrentMonthKey());
  const [occurrenceStatusFilter, setOccurrenceStatusFilter] =
    useState<OccurrenceStatusFilter>('todos');
  const [occurrenceModal, setOccurrenceModal] = useState<{
    open: boolean;
    kind: OccurrenceKind;
    pavimentoNumero: number;
  }>({ open: false, kind: 'retrabalho', pavimentoNumero: 1 });

  const occurrencesSectionRef = useRef<HTMLDivElement>(null);

  const analytics = useMemo(
    () =>
      buildObraAnalytics({
        floors,
        planWalls: floorPlan.walls,
        settings,
        pedreiros,
        retrabalhos,
        advertencias,
        mesReferencia,
      }),
    [floors, floorPlan.walls, settings, pedreiros, retrabalhos, advertencias, mesReferencia]
  );

  const leftBehindByPedreiro = useMemo(() => {
    const counts = new Map<string, { nome: string; count: number }>();
    for (const r of retrabalhos) {
      if (getReworkStatus(r) !== 'deixado_para_tras') continue;
      const ids = getOccurrencePedreiroIds(r);
      if (ids.length === 0) {
        const prev = counts.get('__sem_pedreiro__') ?? {
          nome: 'Sem pedreiro vinculado',
          count: 0,
        };
        prev.count += 1;
        counts.set('__sem_pedreiro__', prev);
      } else {
        for (const id of ids) {
          const nome = pedreiros.find((p) => p.id === id)?.nome || 'Pedreiro removido';
          const prev = counts.get(id) ?? { nome, count: 0 };
          prev.count += 1;
          counts.set(id, prev);
        }
      }
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count);
  }, [retrabalhos, pedreiros]);

  const maxPedreiroValor = Math.max(
    ...analytics.porPedreiro.map((p) => p.valorAcumuladoReais),
    1
  );

  const jumpToOccurrences = (filter: OccurrenceStatusFilter) => {
    setOccurrenceStatusFilter(filter);
    occurrencesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
      {/* Cabeçalho enxuto */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
            Visão Geral — NEW LIFE Studios
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Produtividade de 1ª fiada e levantamento, pendências por pavimento e advertências
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 h-10 shadow-sm flex-1 sm:flex-initial min-w-0">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="month"
              value={mesReferencia}
              onChange={(e) => setMesReferencia(e.target.value)}
              className="text-xs font-medium text-slate-800 bg-transparent focus:outline-none w-full sm:w-auto sm:min-w-[148px]"
            />
          </div>

          {canEdit && (
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() =>
                  setOccurrenceModal({ open: true, kind: 'retrabalho', pavimentoNumero: 1 })
                }
                className="flex-1 sm:flex-initial h-10 px-3 sm:px-3.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
              >
                <Wrench className="w-3.5 h-3.5 shrink-0" />
                <span>+ Pendência</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setOccurrenceModal({ open: true, kind: 'advertencia', pavimentoNumero: 1 })
                }
                className="flex-1 sm:flex-initial h-10 px-3 sm:px-3.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200/80 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>+ Advertência</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 4 Indicadores Principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Produtividade Levantamento */}
        <button
          type="button"
          onClick={() => onNavigateTab('levantamento')}
          className="text-left bg-white rounded-2xl border border-slate-200/80 hover:border-emerald-300 shadow-card p-4 sm:p-5 transition group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Produtividade · Levantamento</span>
            <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-bold text-slate-900">
              {formatNumberBR(analytics.areaExecutadaM2, 1)}
            </span>
            <span className="text-xs text-slate-500">m² acum.</span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-[11px] flex-wrap">
            <span className="text-emerald-700 font-semibold">
              {analytics.percentualGlobal}% da torre ({analytics.paredesFinalizadas}/{analytics.totalParedes})
            </span>
            <span className="font-mono text-slate-500">
              Mês: {formatNumberBR(analytics.areaMesAtualM2, 1)} m²
            </span>
          </div>
          <div className="mt-2.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all"
              style={{ width: `${analytics.percentualGlobal}%` }}
            />
          </div>
        </button>

        {/* Card 2: Produtividade 1ª Fiada */}
        <button
          type="button"
          onClick={() => onNavigateTab('primeira_fiada')}
          className="text-left bg-white rounded-2xl border border-slate-200/80 hover:border-orange-300 shadow-card p-4 sm:p-5 transition group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Produtividade · 1ª Fiada</span>
            <span className="w-8 h-8 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
              <Ruler className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-bold text-slate-900">
              {formatNumberBR(analytics.metrosPrimeiraFiadaExecutados, 1)}
            </span>
            <span className="text-xs text-slate-500">m lineares</span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-[11px] flex-wrap">
            <span className="text-orange-600 font-semibold">
              {analytics.percentualPrimeiraFiadaGlobal}% marcada (
              {analytics.primeiraFiadaFinalizadas}/{analytics.totalParedesPrimeiraFiada})
            </span>
            <span className="font-mono text-slate-500">
              Mês: {formatNumberBR(analytics.metrosPrimeiraFiadaMesAtual, 1)} m
            </span>
          </div>
          <div className="mt-2.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-orange-500 rounded-full transition-all"
              style={{ width: `${analytics.percentualPrimeiraFiadaGlobal}%` }}
            />
          </div>
        </button>

        {/* Card 3: Retrabalhos Pendentes */}
        <button
          type="button"
          onClick={() => jumpToOccurrences('pendente')}
          className={`text-left bg-white rounded-2xl border shadow-card p-4 sm:p-5 transition ${
            occurrenceStatusFilter === 'pendente'
              ? 'border-amber-400 ring-2 ring-amber-500/15'
              : 'border-slate-200/80 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Retrabalhos Pendentes</span>
            <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-3xl font-mono font-bold text-amber-600">
              {analytics.retrabalhosPendentesCount}
            </span>
            <span className="text-xs text-slate-500">aguardando correção</span>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            {analytics.retrabalhosConcluidosCount} já resolvido(s) · Total: {analytics.totalRetrabalhos}
          </p>
        </button>

        {/* Card 4: Retrabalhos Deixados para Trás pelos Pedreiros */}
        <button
          type="button"
          onClick={() => jumpToOccurrences('deixado_para_tras')}
          className={`text-left bg-white rounded-2xl border shadow-card p-4 sm:p-5 transition ${
            occurrenceStatusFilter === 'deixado_para_tras'
              ? 'border-red-400 ring-2 ring-red-500/15'
              : 'border-slate-200/80 hover:border-red-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              Deixados para Trás (Pedreiros)
            </span>
            <span className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <AlertOctagon className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-3xl font-mono font-bold text-red-600">
              {analytics.retrabalhosDeixadosParaTrasCount}
            </span>
            <span className="text-xs text-slate-500">não executados</span>
          </div>
          <p className="mt-2 text-[11px] text-slate-500 truncate">
            {leftBehindByPedreiro.length > 0
              ? leftBehindByPedreiro
                  .slice(0, 2)
                  .map((x) => `${x.nome.split(' ')[0]} (${x.count})`)
                  .join(' · ')
              : 'Nenhum retrabalho deixado para trás'}
          </p>
        </button>
      </div>

      {/* Linha 2: Gráfico de Avanço dos 14 Pavimentos + Produtividade Pedreiros */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Avanço nos 14 pavimentos */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                Avanço por Pavimento Tipo (01 a 14)
              </h2>
              <p className="text-[11px] text-slate-500">
                Clique em qualquer pavimento para abrir a medição · Valor medido:{' '}
                <strong className="text-slate-700 font-mono">
                  {formatCurrencyBRL(analytics.valorExecutadoReais)}
                </strong>
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-600 flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-orange-500" />
                1ª Fiada
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                Levantamento
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab('torre3d')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-medium hover:bg-slate-800 transition"
              >
                <Box className="w-3 h-3" />
                <span>Ver 3D</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto -mx-1 px-1 pb-1">
            <div className="grid grid-cols-[repeat(14,minmax(0,1fr))] min-w-[420px] sm:min-w-0 gap-1.5 items-end h-40 pt-2">
              {analytics.porPavimento.map((p) => (
                <button
                  key={p.pavimentoNumero}
                  type="button"
                  onClick={() => onNavigateTab('levantamento', p.pavimentoNumero)}
                  title={`Tipo ${String(p.pavimentoNumero).padStart(2, '0')}: 1ª Fiada ${p.percentualPrimeiraFiada}% · Levantamento ${p.percentualConcluido}%`}
                  className="flex flex-col items-center gap-1.5 h-full justify-end group"
                >
                  <div className="w-full flex-1 bg-slate-100 rounded-lg p-0.5 flex items-end gap-0.5 relative overflow-hidden group-hover:bg-slate-200/70 transition">
                    <div
                      className="flex-1 bg-orange-500 rounded-sm transition-all duration-300"
                      style={{
                        height: `${p.percentualPrimeiraFiada > 0 ? Math.max(p.percentualPrimeiraFiada, 6) : 0}%`,
                      }}
                    />
                    <div
                      className="flex-1 bg-emerald-500 rounded-sm transition-all duration-300"
                      style={{
                        height: `${p.percentualConcluido > 0 ? Math.max(p.percentualConcluido, 6) : 0}%`,
                      }}
                    />
                    {(p.retrabalhosPendentesCount > 0 ||
                      p.retrabalhosDeixadosParaTrasCount > 0) && (
                      <span
                        className={`w-2 h-2 rounded-full ring-2 ring-white absolute top-1 left-1/2 -translate-x-1/2 ${
                          p.retrabalhosDeixadosParaTrasCount > 0
                            ? 'bg-red-500'
                            : 'bg-amber-500'
                        }`}
                      />
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 group-hover:text-slate-900 font-medium">
                    T{String(p.pavimentoNumero).padStart(2, '0')}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Produtividade por Pedreiro */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                Produtividade por Pedreiro
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {formatMonthLabel(mesReferencia)} e acumulado na obra
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('pedreiros')}
              className="text-xs font-medium text-blue-600 hover:underline shrink-0"
            >
              Ver equipe
            </button>
          </div>

          {analytics.porPedreiro.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Nenhum pedreiro cadastrado.
            </div>
          ) : (
            <div className="space-y-3">
              {analytics.porPedreiro.slice(0, 5).map((row) => {
                const barPct = Math.round((row.valorAcumuladoReais / maxPedreiroValor) * 100);
                return (
                  <div key={row.pedreiro.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-slate-800 truncate">
                          {row.pedreiro.nome}
                        </span>
                        {row.retrabalhosDeixadosParaTrasCount > 0 && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-red-50 text-red-700 shrink-0">
                            {row.retrabalhosDeixadosParaTrasCount} p/ trás
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-slate-900 shrink-0">
                        {formatCurrencyBRL(row.valorAcumuladoReais)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono text-slate-500">
                      <span>
                        Lev.: {formatNumberBR(row.areaAcumuladaM2, 1)} m² (mês:{' '}
                        {formatNumberBR(row.areaMensalM2, 1)})
                      </span>
                      <span className="text-orange-600">
                        1ª Fiada: {formatNumberBR(row.metrosAcumuladoPrimeiraFiada, 1)} m
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-slate-900"
                        style={{ width: `${Math.max(barPct, row.valorAcumuladoReais > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Linha 3: Pendências (Retrabalhos) e Advertências com barra de rolagem por Pavimento */}
      <div ref={occurrencesSectionRef}>
        <OccurrencesByFloorPanel
          retrabalhos={retrabalhos}
          advertencias={advertencias}
          pedreiros={pedreiros}
          canEdit={canEdit}
          statusFilter={occurrenceStatusFilter}
          onChangeStatusFilter={setOccurrenceStatusFilter}
          onSetRetrabalhoStatus={setRetrabalhoStatus}
          onSetAdvertenciaResolvida={setAdvertenciaResolvida}
          onRemoveRetrabalho={removeRetrabalho}
          onRemoveAdvertencia={removeAdvertencia}
          onOpenNewModal={(kind, pavimentoNumero) =>
            setOccurrenceModal({ open: true, kind, pavimentoNumero })
          }
        />
      </div>

      <OccurrenceModal
        open={occurrenceModal.open}
        kind={occurrenceModal.kind}
        defaultPavimento={occurrenceModal.pavimentoNumero}
        onClose={() => setOccurrenceModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
