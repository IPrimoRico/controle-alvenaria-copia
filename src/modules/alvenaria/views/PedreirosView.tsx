import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Copy,
  FileDown,
  HardHat,
  KeyRound,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useObra } from '../../../contexts/ObraContext';
import {
  OccurrenceModal,
  type OccurrenceKind,
} from '../../../components/modals/OccurrenceModal';
import { ObraPhoto } from '../../../components/common/ObraPhoto';
import { hasAttachedPhoto } from '../../../services/firebase/storageService';
import type { Pedreiro } from '../../../types/domain';
import {
  calculatePedreiroMeasurement,
  formatCurrencyBRL,
  formatMonthLabel,
  formatNumberBR,
  getCurrentMonthKey,
  getOccurrencePedreiroIds,
  getReworkStatus,
  hasOccurrencePedreiro,
  isAdvertenciaResolvida,
} from '../engine/calculations';
import { exportProducaoPedreirosPdf } from '../reports/pdfReports';

export function PedreirosView() {
  const { canEdit } = useAuth();
  const {
    pedreiros,
    floors,
    floorPlan,
    settings,
    retrabalhos,
    advertencias,
    upsertPedreiro,
    deletePedreiroById,
    setRetrabalhoStatus,
    setAdvertenciaResolvida,
    removeRetrabalho,
    removeAdvertencia,
    showToast,
  } = useObra();

  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [selectedPedreiroId, setSelectedPedreiroId] = useState<string | null>(
    pedreiros[0]?.id ?? null
  );
  const [copiedPixId, setCopiedPixId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingPedreiro, setEditingPedreiro] = useState<Pedreiro | null>(null);
  const [occurrenceModal, setOccurrenceModal] = useState<{
    open: boolean;
    kind: OccurrenceKind;
  }>({ open: false, kind: 'advertencia' });
  const [occurrenceFilter, setOccurrenceFilter] = useState<'todos' | 'advertencias' | 'retrabalhos'>(
    'todos'
  );
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Calcula resumos de todos os pedreiros para o mês selecionado e acumulado geral
  const summariesByPedreiro = useMemo(() => {
    const map: Record<
      string,
      {
        mensal: ReturnType<typeof calculatePedreiroMeasurement>;
        acumulado: ReturnType<typeof calculatePedreiroMeasurement>;
        retrabalhosCount: number;
        advertenciasCount: number;
      }
    > = {};

    for (const p of pedreiros) {
      map[p.id] = {
        mensal: calculatePedreiroMeasurement(
          p.id,
          floors,
          floorPlan.walls,
          settings,
          selectedMonth
        ),
        acumulado: calculatePedreiroMeasurement(p.id, floors, floorPlan.walls, settings),
        retrabalhosCount: retrabalhos.filter((r) => hasOccurrencePedreiro(r, p.id)).length,
        advertenciasCount: advertencias.filter((a) => hasOccurrencePedreiro(a, p.id)).length,
      };
    }
    return map;
  }, [pedreiros, floors, floorPlan.walls, settings, selectedMonth, retrabalhos, advertencias]);

  const selectedPedreiro =
    pedreiros.find((p) => p.id === selectedPedreiroId) ?? null;

  const selectedSummary = selectedPedreiro ? summariesByPedreiro[selectedPedreiro.id] : null;

  const selectedAdvertencias = useMemo(
    () =>
      selectedPedreiro
        ? advertencias.filter((a) => hasOccurrencePedreiro(a, selectedPedreiro.id))
        : [],
    [advertencias, selectedPedreiro]
  );

  const selectedRetrabalhos = useMemo(
    () =>
      selectedPedreiro
        ? retrabalhos.filter((r) => hasOccurrencePedreiro(r, selectedPedreiro.id))
        : [],
    [retrabalhos, selectedPedreiro]
  );

  const openNewModal = () => {
    setEditingPedreiro(null);
    setFormOpen(true);
  };

  const openEditModal = (p: Pedreiro) => {
    setEditingPedreiro(p);
    setFormOpen(true);
  };

  const handleDeletePedreiro = async (p: Pedreiro) => {
    const ok = window.confirm(
      `Remover "${p.nome}" da lista de pedreiros? As medições já gravadas nas paredes permanecerão no histórico.`
    );
    if (!ok) return;
    await deletePedreiroById(p);
    if (selectedPedreiroId === p.id) {
      setSelectedPedreiroId(null);
    }
  };

  return (
    <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex-1 flex flex-col gap-4 sm:gap-5">
      {/* Cabeçalho da Aba Pedreiros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">Pedreiros</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Medição mensal e acumulada na obra, advertências e retrabalhos vinculados
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 h-10 shadow-sm flex-1 sm:flex-initial min-w-0">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="text-xs font-medium text-slate-800 bg-transparent focus:outline-none w-full sm:w-auto sm:min-w-[168px]"
            />
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={openNewModal}
              className="h-10 px-3.5 sm:px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-2 transition shadow-sm shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>Cadastrar pedreiro</span>
            </button>
          )}
        </div>
      </div>

      {/* Layout responsivo 2 colunas (Desktop) / Navegação Master-Detail (Tablet) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start flex-1">
        {/* Lista de Pedreiros */}
        <div
          className={`lg:col-span-4 space-y-2.5 ${
            selectedPedreiro ? 'hidden lg:block' : 'block'
          }`}
        >
          {pedreiros.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                <HardHat className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800">
                Nenhum pedreiro cadastrado
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Cadastre os profissionais com nome e foto para vinculá-los às medições da planta.
              </p>
              {canEdit && (
                <button
                  type="button"
                  onClick={openNewModal}
                  className="mt-4 h-9 px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Cadastrar primeiro pedreiro</span>
                </button>
              )}
            </div>
          ) : (
            pedreiros.map((p) => {
              const sum = summariesByPedreiro[p.id];
              const isSelected = selectedPedreiro?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPedreiroId(p.id)}
                  className={`w-full text-left p-3.5 rounded-2xl border transition flex items-center gap-3.5 ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-white text-slate-900 border-slate-200/80 hover:border-slate-300 shadow-card'
                  }`}
                >
                  <PedreiroAvatar pedreiro={p} size="md" />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold truncate">{p.nome}</span>
                      <ChevronRight
                        className={`w-4 h-4 shrink-0 ${
                          isSelected ? 'text-slate-400' : 'text-slate-300'
                        }`}
                      />
                    </div>

                    <div
                      className={`text-xs font-mono mt-1 flex items-center justify-between gap-2 ${
                        isSelected ? 'text-emerald-300' : 'text-emerald-700'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {formatCurrencyBRL(sum?.mensal.valorTotalAPagarReais ?? 0)}
                        {(sum?.mensal.valorAjudaCustoReais ?? 0) > 0 && (
                          <span
                            className={`font-sans text-[9px] font-semibold px-1.5 py-0.5 rounded-full ${
                              isSelected
                                ? 'bg-amber-400/20 text-amber-200'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            +Ajuda
                          </span>
                        )}
                      </span>
                      <span
                        className={`text-[11px] ${
                          isSelected ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        {formatNumberBR(sum?.mensal.areaElevacaoM2 ?? 0)} m²
                      </span>
                    </div>

                    {((sum?.advertenciasCount ?? 0) > 0 || (sum?.retrabalhosCount ?? 0) > 0) && (
                      <div className="flex items-center gap-1.5 mt-2">
                        {(sum?.advertenciasCount ?? 0) > 0 && (
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                              isSelected
                                ? 'bg-red-500/20 text-red-200'
                                : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {sum?.advertenciasCount} adv.
                          </span>
                        )}
                        {(sum?.retrabalhosCount ?? 0) > 0 && (
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                              isSelected
                                ? 'bg-amber-500/20 text-amber-200'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {sum?.retrabalhosCount} retrab.
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Painel de Detalhes do Pedreiro Selecionado */}
        <div
          className={`lg:col-span-8 space-y-5 ${
            selectedPedreiro ? 'block' : 'hidden lg:block'
          }`}
        >
          {!selectedPedreiro || !selectedSummary ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-slate-400">
              <HardHat className="w-8 h-8 mx-auto mb-2.5 text-slate-300" />
              <p className="text-sm font-medium text-slate-600">
                Selecione um pedreiro para ver a medição detalhada
              </p>
            </div>
          ) : (
            <>
              {/* Cabeçalho do Pedreiro */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedPedreiroId(null)}
                    className="lg:hidden p-2 -ml-1 rounded-xl text-slate-500 hover:bg-slate-100"
                    aria-label="Voltar à lista"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <PedreiroAvatar pedreiro={selectedPedreiro} size="lg" />
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold text-slate-900 truncate">
                      {selectedPedreiro.nome}
                    </h2>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 flex-wrap">
                      {selectedPedreiro.apelido && <span>"{selectedPedreiro.apelido}"</span>}
                      {selectedPedreiro.telefone && (
                        <>
                          {selectedPedreiro.apelido && <span>·</span>}
                          <span className="font-mono">{selectedPedreiro.telefone}</span>
                        </>
                      )}
                    </div>
                    {selectedPedreiro.chavePix && (
                      <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50/80 border border-emerald-200/80 text-xs max-w-full overflow-hidden">
                        <KeyRound className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="text-[11px] text-emerald-700 font-medium shrink-0">PIX:</span>
                        <span className="font-mono text-[11px] font-semibold text-emerald-950 select-all truncate">
                          {selectedPedreiro.chavePix}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(selectedPedreiro.chavePix!);
                              setCopiedPixId(selectedPedreiro.id);
                              showToast('Chave PIX copiada!');
                              window.setTimeout(() => setCopiedPixId(null), 2000);
                            } catch {
                              showToast('Não foi possível copiar automaticamente.', 'error');
                            }
                          }}
                          title="Copiar chave PIX"
                          className="ml-0.5 p-1 rounded-md text-emerald-700 hover:bg-emerald-100 transition"
                        >
                          {copiedPixId === selectedPedreiro.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={async () => {
                      setExportingPdf(true);
                      try {
                        await exportProducaoPedreirosPdf({
                          pedreirosSelecionados: [selectedPedreiro],
                          floors,
                          floorPlan,
                          settings,
                          retrabalhos,
                          mesReferencia: selectedMonth,
                        });
                        showToast(`PDF de produção de ${selectedPedreiro.nome} gerado!`);
                      } catch (err) {
                        showToast(
                          (err as Error).message || 'Erro ao gerar PDF de produção.',
                          'error'
                        );
                      } finally {
                        setExportingPdf(false);
                      }
                    }}
                    className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>{exportingPdf ? 'Gerando...' : 'PDF Produção'}</span>
                  </button>

                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(selectedPedreiro)}
                        className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePedreiro(selectedPedreiro)}
                        title="Excluir pedreiro"
                        className="h-9 w-9 rounded-xl border border-slate-200 hover:border-red-200 hover:bg-red-50 text-slate-400 hover:text-red-600 inline-flex items-center justify-center transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Cards de Medição Mensal e Acumulada Geral */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <MeasurementCard
                  title="Medição Mensal"
                  subtitle={formatMonthLabel(selectedMonth)}
                  accent="blue"
                  summary={selectedSummary.mensal}
                  precoM2={settings.precoM2Elevacao}
                  precoMLinear={settings.precoMLinearPrimeiraFiada}
                />
                <MeasurementCard
                  title="Acumulado Geral na Obra"
                  subtitle="Todos os meses · 14 pavimentos tipo"
                  accent="emerald"
                  summary={selectedSummary.acumulado}
                  precoM2={settings.precoM2Elevacao}
                  precoMLinear={settings.precoMLinearPrimeiraFiada}
                />
              </div>

              {/* Advertências e Retrabalhos Vinculados */}
              <section className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Advertências e Retrabalhos Vinculados
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Histórico fotográfico de ocorrências de {selectedPedreiro.nome}
                    </p>
                  </div>

                  {canEdit && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setOccurrenceModal({ open: true, kind: 'retrabalho' })
                        }
                        className="h-9 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>+ Retrabalho</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setOccurrenceModal({ open: true, kind: 'advertencia' })
                        }
                        className="h-9 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200/80 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>+ Advertência</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Filtros leves */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      {
                        id: 'todos',
                        label: `Todos (${selectedAdvertencias.length + selectedRetrabalhos.length})`,
                      },
                      { id: 'advertencias', label: `Advertências (${selectedAdvertencias.length})` },
                      { id: 'retrabalhos', label: `Retrabalhos (${selectedRetrabalhos.length})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOccurrenceFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                        occurrenceFilter === tab.id
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Lista de Ocorrências */}
                <div className="space-y-2.5">
                  {occurrenceFilter !== 'retrabalhos' &&
                    selectedAdvertencias.map((adv) => {
                      const resolved = isAdvertenciaResolvida(adv);
                      const sharedNames = getOccurrencePedreiroIds(adv)
                        .filter((id) => id !== selectedPedreiro.id)
                        .map((id) => {
                          const p = pedreiros.find((x) => x.id === id);
                          return p ? p.apelido || p.nome : 'Pedreiro removido';
                        });
                      return (
                        <div
                          key={adv.id}
                          className={`p-3.5 rounded-xl border flex items-start gap-3 ${
                            resolved
                              ? 'border-emerald-200 bg-emerald-50/35'
                              : 'border-red-100 bg-red-50/35'
                          }`}
                        >
                          {hasAttachedPhoto(adv) ? (
                            <ObraPhoto
                              fotoUrl={adv.fotoUrl}
                              fotoId={adv.fotoId}
                              alt="Foto da advertência"
                              className="w-16 h-16 rounded-xl border border-red-200 shrink-0"
                              onClickResolved={(src) => setLightboxImage(src)}
                            />
                          ) : (
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                resolved
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-red-100 text-red-600'
                              }`}
                            >
                              {resolved ? (
                                <CheckCircle2 className="w-4 h-4" />
                              ) : (
                                <AlertTriangle className="w-4 h-4" />
                              )}
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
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
                                <span className="text-[11px] font-mono text-slate-600">
                                  Pav. Tipo {String(adv.pavimentoNumero).padStart(2, '0')}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  {new Date(adv.criadoEm).toLocaleDateString('pt-BR')}
                                </span>
                              </div>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => removeAdvertencia(adv)}
                                  className="p-1 text-slate-400 hover:text-red-600 transition shrink-0"
                                  title="Excluir advertência"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <p className="text-xs text-slate-700 mt-1.5 leading-relaxed break-words">
                              {adv.descricao}
                            </p>
                            {sharedNames.length > 0 && (
                              <div className="text-[11px] text-slate-500 mt-1">
                                Em conjunto com:{' '}
                                <strong className="font-medium text-slate-700">
                                  {sharedNames.join(', ')}
                                </strong>
                              </div>
                            )}
                            {canEdit && (
                              <div className="mt-2">
                                <button
                                  type="button"
                                  onClick={() => setAdvertenciaResolvida(adv.id, !resolved)}
                                  className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                                    resolved
                                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                      : 'bg-white border border-slate-200 text-slate-600 hover:border-emerald-400 hover:text-emerald-700'
                                  }`}
                                >
                                  {resolved ? (
                                    <>
                                      <Check className="w-3 h-3" />
                                      <span>Resolvida</span>
                                    </>
                                  ) : (
                                    <>
                                      <Circle className="w-3 h-3 text-slate-400" />
                                      <span>Marcar como resolvida</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                  {occurrenceFilter !== 'advertencias' &&
                    selectedRetrabalhos.map((ret) => {
                      const st = getReworkStatus(ret);
                      const sharedNames = getOccurrencePedreiroIds(ret)
                        .filter((id) => id !== selectedPedreiro.id)
                        .map((id) => {
                          const p = pedreiros.find((x) => x.id === id);
                          return p ? p.apelido || p.nome : 'Pedreiro removido';
                        });
                      return (
                        <div
                          key={ret.id}
                          className={`p-3.5 rounded-xl border flex items-start gap-3 ${
                            st === 'deixado_para_tras'
                              ? 'border-red-200 bg-red-50/40'
                              : st === 'concluido'
                                ? 'border-emerald-200 bg-emerald-50/30'
                                : 'border-amber-100 bg-amber-50/40'
                          }`}
                        >
                          {hasAttachedPhoto(ret) ? (
                            <ObraPhoto
                              fotoUrl={ret.fotoUrl}
                              fotoId={ret.fotoId}
                              alt="Foto do retrabalho"
                              className="w-16 h-16 rounded-xl border border-amber-200 shrink-0"
                              onClickResolved={(src) => setLightboxImage(src)}
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                              <Wrench className="w-4 h-4" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                                    st === 'deixado_para_tras'
                                      ? 'bg-red-100 text-red-700'
                                      : st === 'concluido'
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {st === 'deixado_para_tras'
                                    ? 'Deixado p/ trás'
                                    : st === 'concluido'
                                      ? 'Resolvido'
                                      : 'Pendente'}
                                </span>
                                <span className="text-[11px] font-mono text-slate-600">
                                  Pav. Tipo {String(ret.pavimentoNumero).padStart(2, '0')}
                                  {ret.paredeId ? ` · ${ret.paredeId}` : ''}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  {new Date(ret.criadoEm).toLocaleDateString('pt-BR')}
                                </span>
                              </div>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => removeRetrabalho(ret)}
                                  className="p-1 text-slate-400 hover:text-red-600 transition shrink-0"
                                  title="Excluir retrabalho"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <p className="text-xs text-slate-700 mt-1.5 leading-relaxed break-words">
                              {ret.descricao}
                            </p>
                            {sharedNames.length > 0 && (
                              <div className="text-[11px] text-slate-500 mt-1">
                                Em conjunto com:{' '}
                                <strong className="font-medium text-slate-700">
                                  {sharedNames.join(', ')}
                                </strong>
                              </div>
                            )}
                            {canEdit && (
                              <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                                {(
                                  [
                                    { id: 'pendente', label: 'Pendente' },
                                    { id: 'deixado_para_tras', label: 'Deixado p/ trás' },
                                    { id: 'concluido', label: 'Resolvido' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setRetrabalhoStatus(ret.id, opt.id)}
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition ${
                                      st === opt.id
                                        ? 'bg-slate-900 text-white'
                                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                  {((occurrenceFilter === 'todos' &&
                    selectedAdvertencias.length === 0 &&
                    selectedRetrabalhos.length === 0) ||
                    (occurrenceFilter === 'advertencias' && selectedAdvertencias.length === 0) ||
                    (occurrenceFilter === 'retrabalhos' && selectedRetrabalhos.length === 0)) && (
                    <div className="text-center py-6 text-xs text-slate-400">
                      Nenhum registro encontrado para este filtro.
                    </div>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      {/* Modal de Cadastro / Edição de Pedreiro */}
      <PedreiroFormModal
        open={formOpen}
        editing={editingPedreiro}
        onClose={() => setFormOpen(false)}
        onSave={async (data, photoFile) => {
          const saved = await upsertPedreiro(data, photoFile);
          setSelectedPedreiroId(saved.id);
          setFormOpen(false);
        }}
      />

      {/* Modal Rápido de Advertência / Retrabalho já pré-vinculado ao pedreiro */}
      <OccurrenceModal
        open={occurrenceModal.open}
        kind={occurrenceModal.kind}
        defaultPedreiroId={selectedPedreiro?.id ?? ''}
        onClose={() => setOccurrenceModal((prev) => ({ ...prev, open: false }))}
      />

      {/* Lightbox para ampliação de fotos de advertências e retrabalhos */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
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
    </div>
  );
}

function MeasurementCard({
  title,
  subtitle,
  accent,
  summary,
  precoM2,
  precoMLinear,
}: {
  title: string;
  subtitle: string;
  accent: 'blue' | 'emerald';
  summary: ReturnType<typeof calculatePedreiroMeasurement>;
  precoM2: number;
  precoMLinear: number;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 flex flex-col justify-between gap-4">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-mono font-semibold ${
              accent === 'emerald'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-blue-50 text-blue-700'
            }`}
          >
            {formatCurrencyBRL(summary.valorTotalAPagarReais)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <div className="text-[11px] text-slate-500">Elevação Alvenaria</div>
            <div className="text-lg font-mono font-semibold text-slate-900 mt-0.5">
              {formatNumberBR(summary.areaElevacaoM2)} <span className="text-xs font-normal text-slate-500">m²</span>
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-1">
              {formatCurrencyBRL(summary.valorElevacaoReais)}{' '}
              <span className="text-slate-400">({formatCurrencyBRL(precoM2)}/m²)</span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
            <div className="text-[11px] text-slate-500">Primeira Fiada</div>
            <div className="text-lg font-mono font-semibold text-slate-900 mt-0.5">
              {formatNumberBR(summary.metrosPrimeiraFiada)}{' '}
              <span className="text-xs font-normal text-slate-500">m</span>
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-1">
              {formatCurrencyBRL(summary.valorPrimeiraFiadaReais)}{' '}
              <span className="text-slate-400">({formatCurrencyBRL(precoMLinear)}/m)</span>
            </div>
          </div>
        </div>

        {summary.churrasqueirasUnidades > 0 && (
          <div className="mt-3 rounded-xl bg-orange-50/70 border border-orange-200/80 px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="text-orange-900 truncate">
              <span className="font-semibold">
                Churrasqueiras ({summary.churrasqueirasUnidades} un.)
              </span>
            </div>
            <span className="font-mono font-semibold text-orange-900 shrink-0">
              {summary.valorChurrasqueirasReais > 0
                ? formatCurrencyBRL(summary.valorChurrasqueirasReais)
                : 'Valor a definir'}
            </span>
          </div>
        )}

        {summary.valorAjudaCustoReais > 0 && (
          <div className="mt-3 rounded-xl bg-amber-50/70 border border-amber-200/80 px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="text-amber-900 truncate">
              <span className="font-semibold">
                + {summary.descricaoAjudaCusto || 'Ajuda de custo'}
              </span>{' '}
              <span className="text-[11px] text-amber-700">(por fora)</span>
            </div>
            <span className="font-mono font-semibold text-amber-900 shrink-0">
              {formatCurrencyBRL(summary.valorAjudaCustoReais)}
            </span>
          </div>
        )}
      </div>

      {/* Breakdown compacto por pavimento */}
      {summary.porPavimento.length > 0 ? (
        <div className="pt-3 border-t border-slate-100 space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Produção por pavimento
          </div>
          <div className="flex flex-wrap gap-1.5">
            {summary.porPavimento.map((pav) => (
              <span
                key={pav.pavimentoNumero}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70 text-[11px] font-mono text-slate-700"
              >
                <strong className="text-slate-900">
                  T{String(pav.pavimentoNumero).padStart(2, '0')}
                </strong>
                {pav.areaElevacaoM2 > 0 && <span>{formatNumberBR(pav.areaElevacaoM2, 1)}m²</span>}
                {pav.metrosPrimeiraFiada > 0 && (
                  <span className="text-blue-600">{formatNumberBR(pav.metrosPrimeiraFiada, 1)}m</span>
                )}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-400">
          Nenhuma parede finalizada registrada neste período.
        </div>
      )}
    </div>
  );
}

function PedreiroAvatar({
  pedreiro,
  size,
}: {
  pedreiro: Pedreiro;
  size: 'md' | 'lg';
}) {
  const initials = pedreiro.nome
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const dim = size === 'lg' ? 'w-14 h-14 text-base' : 'w-11 h-11 text-xs';

  if (pedreiro.fotoUrl) {
    return (
      <img
        src={pedreiro.fotoUrl}
        alt={pedreiro.nome}
        className={`${dim} rounded-full object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      className={`${dim} rounded-full bg-gradient-to-br from-blue-600 to-slate-800 text-white font-semibold flex items-center justify-center shrink-0`}
    >
      {initials || 'P'}
    </div>
  );
}

function PedreiroFormModal({
  open,
  editing,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: Pedreiro | null;
  onClose: () => void;
  onSave: (
    data: {
      id?: string;
      nome: string;
      apelido?: string;
      telefone?: string;
      chavePix?: string;
      fotoUrl?: string;
      fotoStoragePath?: string;
      createdAt?: string;
      ativo?: boolean;
    },
    photoFile?: File | null
  ) => Promise<void>;
}) {
  const [nome, setNome] = useState(editing?.nome ?? '');
  const [apelido, setApelido] = useState(editing?.apelido ?? '');
  const [telefone, setTelefone] = useState(editing?.telefone ?? '');
  const [chavePix, setChavePix] = useState(editing?.chavePix ?? '');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState(editing?.fotoUrl ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open) {
      setNome(editing?.nome ?? '');
      setApelido(editing?.apelido ?? '');
      setTelefone(editing?.telefone ?? '');
      setChavePix(editing?.chavePix ?? '');
      setPhotoFile(null);
      setPhotoPreview(editing?.fotoUrl ?? '');
      setError(null);
    }
  }, [open, editing]);

  if (!open) return null;

  const handlePickPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;
    setError(null);
    setSaving(true);
    try {
      await onSave(
        {
          id: editing?.id,
          nome,
          apelido,
          telefone,
          chavePix,
          fotoUrl: editing?.fotoUrl,
          fotoStoragePath: editing?.fotoStoragePath,
          createdAt: editing?.createdAt,
          ativo: editing?.ativo ?? true,
        },
        photoFile
      );
    } catch (err) {
      setError((err as Error).message || 'Não foi possível salvar o pedreiro. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-sm">
      <div className="w-full sm:max-w-md max-h-[92dvh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-floating overflow-hidden flex flex-col">
        <div className="shrink-0 px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {editing ? 'Editar Pedreiro' : 'Cadastrar Pedreiro'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4">
          {/* Upload de Foto de Perfil */}
          <div className="flex flex-col items-center">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handlePickPhoto}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="group relative w-24 h-24 rounded-full overflow-hidden border-2 border-dashed border-slate-300 hover:border-blue-500 bg-slate-50 flex items-center justify-center transition"
            >
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt="Foto de perfil"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center text-slate-400 group-hover:text-blue-600">
                  <Camera className="w-6 h-6" />
                  <span className="text-[10px] font-medium mt-1">Foto</span>
                </div>
              )}
              <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-[11px] font-medium">
                Alterar
              </div>
            </button>
            <span className="text-[11px] text-slate-400 mt-2">
              Toque para enviar foto de perfil (sincronizada na nuvem)
            </span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nome completo *
            </label>
            <input
              type="text"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: José Roberto Almeida"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Apelido (opcional)
              </label>
              <input
                type="text"
                value={apelido}
                onChange={(e) => setApelido(e.target.value)}
                placeholder="Ex.: Zé Beto"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Telefone (opcional)
              </label>
              <input
                type="tel"
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                placeholder="(49) 99999-0000"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Chave PIX (opcional)
            </label>
            <input
              type="text"
              value={chavePix}
              onChange={(e) => setChavePix(e.target.value)}
              placeholder="CPF, celular, e-mail ou chave aleatória"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold"
            >
              {saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Cadastrar pedreiro'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
