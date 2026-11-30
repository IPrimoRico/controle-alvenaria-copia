import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Circle,
  HardHat,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { ObraPhoto } from '../../../components/common/ObraPhoto';
import { hasAttachedPhoto } from '../../../services/firebase/storageService';
import type {
  AdvertenciaRecord,
  Pedreiro,
  RetrabalhoRecord,
  ReworkStatus,
} from '../../../types/domain';
import {
  TOTAL_PAVIMENTOS_TIPO,
  getOccurrencePedreiroIds,
  getReworkStatus,
  isAdvertenciaResolvida,
} from '../engine/calculations';

export type OccurrenceStatusFilter = 'todos' | 'aberto' | 'pendente' | 'deixado_para_tras' | 'resolvido';
export type OccurrenceKindFilter = 'todos' | 'retrabalhos' | 'advertencias';

interface OccurrencesByFloorPanelProps {
  title?: string;
  subtitle?: string;
  retrabalhos: RetrabalhoRecord[];
  advertencias: AdvertenciaRecord[];
  pedreiros: Pedreiro[];
  canEdit: boolean;
  /** Permite controlar externamente o filtro de status (ex.: ao clicar nos KPIs da Visão Geral) */
  statusFilter?: OccurrenceStatusFilter;
  onChangeStatusFilter?: (next: OccurrenceStatusFilter) => void;
  onSetRetrabalhoStatus: (id: string, status: ReworkStatus) => Promise<void>;
  onSetAdvertenciaResolvida: (id: string, resolvido: boolean) => Promise<void>;
  onRemoveRetrabalho?: (record: RetrabalhoRecord) => Promise<void>;
  onRemoveAdvertencia?: (record: AdvertenciaRecord) => Promise<void>;
  onOpenNewModal?: (kind: 'retrabalho' | 'advertencia', floorNum: number) => void;
}

type UnifiedOccurrence =
  | {
      kind: 'retrabalho';
      id: string;
      pavimentoNumero: number;
      criadoEm: string;
      resolved: boolean;
      record: RetrabalhoRecord;
    }
  | {
      kind: 'advertencia';
      id: string;
      pavimentoNumero: number;
      criadoEm: string;
      resolved: boolean;
      record: AdvertenciaRecord;
    };

export function OccurrencesByFloorPanel({
  title = 'Pendências (Retrabalhos) e Advertências por Pavimento',
  subtitle = 'Clique no andar para ver miniaturas das fotos, descrição, pedreiros vinculados e marcar como resolvido',
  retrabalhos,
  advertencias,
  pedreiros,
  canEdit,
  statusFilter: controlledStatusFilter,
  onChangeStatusFilter,
  onSetRetrabalhoStatus,
  onSetAdvertenciaResolvida,
  onRemoveRetrabalho,
  onRemoveAdvertencia,
  onOpenNewModal,
}: OccurrencesByFloorPanelProps) {
  const [internalStatusFilter, setInternalStatusFilter] =
    useState<OccurrenceStatusFilter>('todos');
  const [kindFilter, setKindFilter] = useState<OccurrenceKindFilter>('todos');
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  const activeStatusFilter = controlledStatusFilter ?? internalStatusFilter;
  const setStatusFilter = (next: OccurrenceStatusFilter) => {
    setInternalStatusFilter(next);
    onChangeStatusFilter?.(next);
  };

  // Resumo por pavimento para a barra de rolagem de andares
  const floorStats = useMemo(() => {
    const map: Record<
      number,
      {
        openReworks: number;
        leftBehind: number;
        openAdvs: number;
        totalItems: number;
        resolvedItems: number;
      }
    > = {};
    for (let num = 1; num <= TOTAL_PAVIMENTOS_TIPO; num += 1) {
      map[num] = {
        openReworks: 0,
        leftBehind: 0,
        openAdvs: 0,
        totalItems: 0,
        resolvedItems: 0,
      };
    }

    for (const r of retrabalhos) {
      const slot = map[r.pavimentoNumero];
      if (!slot) continue;
      slot.totalItems += 1;
      const st = getReworkStatus(r);
      if (st === 'concluido') slot.resolvedItems += 1;
      else if (st === 'deixado_para_tras') {
        slot.openReworks += 1;
        slot.leftBehind += 1;
      } else {
        slot.openReworks += 1;
      }
    }

    for (const a of advertencias) {
      const slot = map[a.pavimentoNumero];
      if (!slot) continue;
      slot.totalItems += 1;
      if (isAdvertenciaResolvida(a)) slot.resolvedItems += 1;
      else slot.openAdvs += 1;
    }

    return map;
  }, [retrabalhos, advertencias]);

  // Inicia automaticamente no primeiro andar que possui itens (ou Tipo 01)
  const initialFloor = useMemo(() => {
    for (let num = 1; num <= TOTAL_PAVIMENTOS_TIPO; num += 1) {
      if (floorStats[num].openReworks > 0 || floorStats[num].openAdvs > 0) return num;
    }
    for (let num = 1; num <= TOTAL_PAVIMENTOS_TIPO; num += 1) {
      if (floorStats[num].totalItems > 0) return num;
    }
    return 1;
  }, [floorStats]);

  // 0 = Todos os pavimentos; 1..14 = Pavimento Tipo específico
  const [selectedFloor, setSelectedFloor] = useState<number>(initialFloor);
  const [hasUserPickedFloor, setHasUserPickedFloor] = useState(false);

  useEffect(() => {
    if (!hasUserPickedFloor) {
      setSelectedFloor(initialFloor);
    }
  }, [initialFloor, hasUserPickedFloor]);

  const handleSelectFloor = (floorNum: number) => {
    setHasUserPickedFloor(true);
    setSelectedFloor(floorNum);
  };

  const pedreiroMap = useMemo(() => new Map(pedreiros.map((p) => [p.id, p])), [pedreiros]);

  const allItems = useMemo<UnifiedOccurrence[]>(() => {
    const list: UnifiedOccurrence[] = [];
    for (const r of retrabalhos) {
      list.push({
        kind: 'retrabalho',
        id: r.id,
        pavimentoNumero: r.pavimentoNumero,
        criadoEm: r.criadoEm,
        resolved: getReworkStatus(r) === 'concluido',
        record: r,
      });
    }
    for (const a of advertencias) {
      list.push({
        kind: 'advertencia',
        id: a.id,
        pavimentoNumero: a.pavimentoNumero,
        criadoEm: a.criadoEm,
        resolved: isAdvertenciaResolvida(a),
        record: a,
      });
    }
    // Em aberto primeiro, depois mais recentes
    return list.sort((x, y) => {
      if (x.resolved !== y.resolved) return x.resolved ? 1 : -1;
      return y.criadoEm.localeCompare(x.criadoEm);
    });
  }, [retrabalhos, advertencias]);

  const floorItems = useMemo(() => {
    return allItems.filter((item) => {
      if (selectedFloor !== 0 && item.pavimentoNumero !== selectedFloor) return false;
      if (kindFilter === 'retrabalhos' && item.kind !== 'retrabalho') return false;
      if (kindFilter === 'advertencias' && item.kind !== 'advertencia') return false;

      if (activeStatusFilter === 'aberto') return !item.resolved;
      if (activeStatusFilter === 'resolvido') return item.resolved;
      if (activeStatusFilter === 'pendente') {
        return item.kind === 'retrabalho'
          ? getReworkStatus(item.record) === 'pendente'
          : !item.resolved;
      }
      if (activeStatusFilter === 'deixado_para_tras') {
        return item.kind === 'retrabalho' && getReworkStatus(item.record) === 'deixado_para_tras';
      }
      return true;
    });
  }, [allItems, selectedFloor, kindFilter, activeStatusFilter]);

  const totalOpenAll = allItems.filter((i) => !i.resolved).length;
  const floorsDescending = Array.from({ length: TOTAL_PAVIMENTOS_TIPO }, (_, i) => TOTAL_PAVIMENTOS_TIPO - i);
  const floorsAscending = Array.from({ length: TOTAL_PAVIMENTOS_TIPO }, (_, i) => i + 1);

  const renderPedreiroBadges = (record: { pedreiroId?: string; pedreiroIds?: string[] }) => {
    const ids = getOccurrencePedreiroIds(record);
    if (ids.length === 0) {
      return (
        <span className="text-[11px] text-slate-400">Sem pedreiro vinculado</span>
      );
    }
    return (
      <div className="flex items-center gap-1 flex-wrap">
        <HardHat className="w-3 h-3 text-slate-400 shrink-0" />
        {ids.map((id) => {
          const ped = pedreiroMap.get(id);
          const name = ped ? ped.apelido || ped.nome : 'Pedreiro removido';
          return (
            <span
              key={id}
              className="inline-flex items-center px-2 py-0.5 rounded-md bg-white/90 border border-slate-200/80 text-[11px] font-medium text-slate-700"
            >
              {name}
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
      {/* Cabeçalho principal */}
      <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                totalOpenAll > 0
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {totalOpenAll > 0 ? `${totalOpenAll} em aberto` : 'Tudo resolvido'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>

        {canEdit && onOpenNewModal && (
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => onOpenNewModal('retrabalho', selectedFloor || 1)}
              className="h-9 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>+ Pendência</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenNewModal('advertencia', selectedFloor || 1)}
              className="h-9 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200/80 text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>+ Advertência</span>
            </button>
          </div>
        )}
      </div>

      {/* Barra horizontal de pavimentos no Celular / Tablet (< lg) — igual à escolha de pavimento */}
      <div className="lg:hidden bg-slate-50/70 border-b border-slate-200/80 px-3 py-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => handleSelectFloor(0)}
            className={`shrink-0 px-2.5 py-2 rounded-xl border text-left transition ${
              selectedFloor === 0
                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                : 'bg-white text-slate-700 border-slate-200/80'
            }`}
          >
            <div className="text-xs font-semibold whitespace-nowrap">Todos</div>
            <div
              className={`text-[10px] font-mono mt-0.5 ${
                selectedFloor === 0 ? 'text-slate-300' : 'text-slate-400'
              }`}
            >
              {allItems.length} reg.
            </div>
          </button>

          {floorsAscending.map((num) => {
            const st = floorStats[num];
            const active = selectedFloor === num;
            const openCount = st.openReworks + st.openAdvs;
            const allResolved = st.totalItems > 0 && openCount === 0;

            return (
              <button
                key={num}
                type="button"
                onClick={() => handleSelectFloor(num)}
                className={`shrink-0 min-w-[66px] px-2.5 py-2 rounded-xl border text-left transition ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200/80 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold">T{String(num).padStart(2, '0')}</span>
                  {openCount > 0 ? (
                    <span
                      className={`text-[10px] font-mono font-bold px-1.5 rounded-full ${
                        st.leftBehind > 0 || st.openAdvs > 0
                          ? active
                            ? 'bg-red-500 text-white'
                            : 'bg-red-100 text-red-700'
                          : active
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {openCount}
                    </span>
                  ) : allResolved ? (
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${active ? 'text-emerald-400' : 'text-emerald-600'}`}
                    />
                  ) : (
                    <span
                      className={`text-[10px] font-mono ${
                        active ? 'text-slate-400' : 'text-slate-300'
                      }`}
                    >
                      0
                    </span>
                  )}
                </div>
                <div
                  className={`text-[9px] mt-0.5 truncate ${
                    active ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {st.totalItems === 0
                    ? 'Sem reg.'
                    : openCount > 0
                      ? `${openCount} aberto${openCount > 1 ? 's' : ''}`
                      : 'OK'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Corpo dividido: Trilho de Pavimentos com rolagem independente (Desktop) + Feed com miniaturas */}
      <div className="flex flex-col lg:flex-row lg:h-[520px] min-h-0">
        {/* Desktop: barra lateral de pavimentos idêntica ao FloorSelector com rolagem própria */}
        <aside className="hidden lg:flex flex-col w-48 shrink-0 bg-slate-50/50 border-r border-slate-200/80 py-3 px-2.5 select-none h-full min-h-0 overflow-hidden">
          <div className="shrink-0 px-2 pb-2 mb-1.5 border-b border-slate-200/70 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Pavimentos
            </span>
            <span className="text-[10px] font-mono text-slate-500">{allItems.length}</span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1 pr-1">
            <button
              type="button"
              onClick={() => handleSelectFloor(0)}
              className={`w-full px-2.5 py-2 rounded-xl border transition text-left flex items-center justify-between ${
                selectedFloor === 0
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : 'bg-white/70 text-slate-700 border-slate-200/60 hover:bg-white'
              }`}
            >
              <span className="text-xs font-semibold">Todos os andares</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                  selectedFloor === 0 ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {allItems.length}
              </span>
            </button>

            {floorsDescending.map((num) => {
              const st = floorStats[num];
              const active = selectedFloor === num;
              const openCount = st.openReworks + st.openAdvs;
              const allResolved = st.totalItems > 0 && openCount === 0;

              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => handleSelectFloor(num)}
                  className={`w-full px-2.5 py-2 rounded-xl border transition text-left ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-transparent text-slate-700 border-transparent hover:bg-white hover:border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold">
                      Tipo {String(num).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-1">
                      {st.openReworks > 0 && (
                        <span
                          title={`${st.openReworks} retrabalho(s) em aberto`}
                          className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-full ${
                            st.leftBehind > 0
                              ? active
                                ? 'bg-red-500 text-white'
                                : 'bg-red-100 text-red-700'
                              : active
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {st.openReworks}R
                        </span>
                      )}
                      {st.openAdvs > 0 && (
                        <span
                          title={`${st.openAdvs} advertência(s) em aberto`}
                          className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-full ${
                            active ? 'bg-rose-500 text-white' : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {st.openAdvs}A
                        </span>
                      )}
                      {allResolved && (
                        <CheckCircle2
                          className={`w-3.5 h-3.5 ${
                            active ? 'text-emerald-400' : 'text-emerald-600'
                          }`}
                        />
                      )}
                      {st.totalItems === 0 && (
                        <span
                          className={`text-[10px] font-mono ${
                            active ? 'text-slate-400' : 'text-slate-300'
                          }`}
                        >
                          —
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Área do Andar Selecionado: Filtros + Lista com barra de rolagem própria */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden">
          {/* Sub-barra de filtros do andar */}
          <div className="shrink-0 px-3.5 sm:px-4 py-2.5 bg-white border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-slate-900 truncate">
                {selectedFloor === 0
                  ? 'Todos os Pavimentos (01 a 14)'
                  : `Pavimento Tipo ${String(selectedFloor).padStart(2, '0')}`}
              </span>
              <span className="text-[11px] font-mono text-slate-400 shrink-0">
                ({floorItems.length} {floorItems.length === 1 ? 'item' : 'itens'})
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Filtro Tipo */}
              <div className="inline-flex bg-slate-100 p-0.5 rounded-lg">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'retrabalhos', label: 'Retrabalhos' },
                    { id: 'advertencias', label: 'Advertências' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setKindFilter(t.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition ${
                      kindFilter === t.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Filtro Situação */}
              <div className="inline-flex bg-slate-100 p-0.5 rounded-lg">
                {(
                  [
                    { id: 'todos', label: 'Todas' },
                    { id: 'aberto', label: 'Em aberto' },
                    { id: 'resolvido', label: 'Resolvidos' },
                  ] as const
                ).map((s) => {
                  const isActive =
                    activeStatusFilter === s.id ||
                    (s.id === 'aberto' &&
                      (activeStatusFilter === 'pendente' ||
                        activeStatusFilter === 'deixado_para_tras'));
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStatusFilter(s.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition ${
                        isActive
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Lista rolável com miniaturas das fotos e descrições */}
          <div className="flex-1 min-h-0 max-h-[460px] lg:max-h-none overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-3 bg-slate-50/40">
            {floorItems.length === 0 ? (
              <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center px-4 py-8">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-2">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <p className="text-xs font-medium text-slate-600">
                  Nenhuma pendência ou advertência para este filtro
                  {selectedFloor > 0
                    ? ` no Tipo ${String(selectedFloor).padStart(2, '0')}`
                    : ''}
                  .
                </p>
                {activeStatusFilter !== 'todos' && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter('todos')}
                    className="mt-2 text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Ver todos os status
                  </button>
                )}
              </div>
            ) : (
              floorItems.map((item) => {
                if (item.kind === 'advertencia') {
                  const adv = item.record;
                  const resolved = isAdvertenciaResolvida(adv);
                  return (
                    <article
                      key={`adv-${adv.id}`}
                      className={`rounded-2xl border p-3.5 transition ${
                        resolved
                          ? 'bg-emerald-50/35 border-emerald-200/80'
                          : 'bg-red-50/40 border-red-200/85'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {/* Miniatura clicável da imagem */}
                        {hasAttachedPhoto(adv) ? (
                          <ObraPhoto
                            fotoUrl={adv.fotoUrl}
                            fotoId={adv.fotoId}
                            alt="Miniatura da advertência"
                            className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl border border-slate-200 shrink-0 shadow-sm"
                            onClickResolved={(src) => setLightboxImage(src)}
                          />
                        ) : (
                          <div
                            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                              resolved
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-red-100 text-red-600'
                            }`}
                          >
                            {resolved ? (
                              <CheckCircle2 className="w-5 h-5" />
                            ) : (
                              <AlertTriangle className="w-5 h-5" />
                            )}
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                                Advertência
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                  resolved
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {resolved ? 'Resolvida' : 'Em aberto'}
                              </span>
                              {selectedFloor === 0 && (
                                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-slate-900 text-white">
                                  Tipo {String(adv.pavimentoNumero).padStart(2, '0')}
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400">
                                {new Date(adv.criadoEm).toLocaleDateString('pt-BR')}
                              </span>
                            </div>

                            {canEdit && onRemoveAdvertencia && (
                              <button
                                type="button"
                                onClick={() => onRemoveAdvertencia(adv)}
                                title="Excluir advertência"
                                className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-white/70 transition shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <p className="text-xs sm:text-[13px] text-slate-800 leading-snug whitespace-pre-wrap break-words">
                            {adv.descricao}
                          </p>

                          {renderPedreiroBadges(adv)}

                          {canEdit && (
                            <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => onSetAdvertenciaResolvida(adv.id, !resolved)}
                                className={`h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                                  resolved
                                    ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
                                    : 'bg-white border border-slate-300 text-slate-700 hover:border-emerald-400 hover:text-emerald-700'
                                }`}
                              >
                                {resolved ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Resolvida (toque p/ reabrir)</span>
                                  </>
                                ) : (
                                  <>
                                    <Circle className="w-3.5 h-3.5 text-slate-400" />
                                    <span>Marcar como resolvida</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                }

                // Retrabalho / Pendência
                const ret = item.record;
                const currStatus = getReworkStatus(ret);
                const resolved = currStatus === 'concluido';

                return (
                  <article
                    key={`ret-${ret.id}`}
                    className={`rounded-2xl border p-3.5 transition ${
                      currStatus === 'deixado_para_tras'
                        ? 'bg-red-50/40 border-red-200/80'
                        : resolved
                          ? 'bg-emerald-50/35 border-emerald-200/80'
                          : 'bg-amber-50/45 border-amber-200/85'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {/* Miniatura clicável da imagem */}
                      {hasAttachedPhoto(ret) ? (
                        <ObraPhoto
                          fotoUrl={ret.fotoUrl}
                          fotoId={ret.fotoId}
                          alt="Miniatura do retrabalho"
                          className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl border border-slate-200 shrink-0 shadow-sm"
                          onClickResolved={(src) => setLightboxImage(src)}
                        />
                      ) : (
                        <div
                          className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                            currStatus === 'deixado_para_tras'
                              ? 'bg-red-100 text-red-600'
                              : resolved
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {resolved ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <Wrench className="w-5 h-5" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                                currStatus === 'deixado_para_tras'
                                  ? 'bg-red-100 text-red-700'
                                  : resolved
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {currStatus === 'deixado_para_tras'
                                ? 'Deixado p/ trás'
                                : resolved
                                  ? 'Resolvido'
                                  : 'Retrabalho · Pendente'}
                            </span>
                            {selectedFloor === 0 && (
                              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-slate-900 text-white">
                                Tipo {String(ret.pavimentoNumero).padStart(2, '0')}
                              </span>
                            )}
                            {ret.paredeId && (
                              <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-white/80 border border-slate-200 text-slate-600">
                                {ret.paredeId}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400">
                              {new Date(ret.criadoEm).toLocaleDateString('pt-BR')}
                            </span>
                          </div>

                          {canEdit && onRemoveRetrabalho && (
                            <button
                              type="button"
                              onClick={() => onRemoveRetrabalho(ret)}
                              title="Excluir retrabalho"
                              className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-white/70 transition shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <p className="text-xs sm:text-[13px] text-slate-800 leading-snug whitespace-pre-wrap break-words">
                          {ret.descricao}
                        </p>

                        {renderPedreiroBadges(ret)}

                        {canEdit && (
                          <div className="pt-2 border-t border-slate-200/60 flex items-center gap-1.5 flex-wrap">
                            {(
                              [
                                { id: 'pendente', label: 'Pendente' },
                                { id: 'deixado_para_tras', label: 'Deixado p/ trás' },
                                { id: 'concluido', label: 'Resolvido' },
                              ] as Array<{ id: ReworkStatus; label: string }>
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => onSetRetrabalhoStatus(ret.id, opt.id)}
                                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                                  currStatus === opt.id
                                    ? opt.id === 'deixado_para_tras'
                                      ? 'bg-red-600 text-white shadow-sm'
                                      : opt.id === 'concluido'
                                        ? 'bg-emerald-600 text-white shadow-sm'
                                        : 'bg-amber-500 text-white shadow-sm'
                                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {currStatus === opt.id && opt.id === 'concluido' && (
                                  <Check className="w-3 h-3" />
                                )}
                                <span>{opt.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Lightbox para ampliação da miniatura */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white hover:bg-white/25 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Foto ampliada"
            className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl object-contain"
          />
        </div>
      )}
    </section>
  );
}
