import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Box,
  Calendar,
  Check,
  CheckSquare,
  ClipboardCopy,
  Code2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Send,
  Square,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useObra } from '../../../contexts/ObraContext';
import {
  OccurrenceModal,
  type OccurrenceKind,
} from '../../../components/modals/OccurrenceModal';
import { OccurrencesByFloorPanel } from '../components/OccurrencesByFloorPanel';
import { buildObraAnalytics } from '../engine/analytics';
import {
  formatCurrencyBRL,
  formatMonthLabel,
  formatNumberBR,
  getCurrentMonthKey,
} from '../engine/calculations';
import {
  exportProducaoPedreirosPdf,
  exportProdutividadeCom3DPdf,
  exportProdutividadeVisualGraficosPdf,
  exportRetrabalhosPorPavimentoPdf,
} from '../reports/pdfReports';
import {
  GOOGLE_APPS_SCRIPT_TEMPLATE,
  buildGoogleSheetsPayload,
  copyProductivityTsvForGoogleSheets,
  downloadCsvForGoogleSheets,
  sendProductivityToGoogleSheets,
} from '../reports/googleSheetsExport';

export function RelatoriosView() {
  const { canEdit } = useAuth();
  const {
    floors,
    floorPlan,
    settings,
    pedreiros,
    retrabalhos,
    advertencias,
    googleSheetsWebhookUrl,
    updateGoogleSheetsWebhookUrl,
    setRetrabalhoStatus,
    setAdvertenciaResolvida,
    removeRetrabalho,
    removeAdvertencia,
    showToast,
  } = useObra();

  const [mesReferencia, setMesReferencia] = useState(getCurrentMonthKey());
  const [retrabalhoScope, setRetrabalhoScope] = useState<'todos' | 'mes'>('todos');
  const [busyReport, setBusyReport] = useState<string | null>(null);

  // Seleção de pedreiros para o PDF de Produção (todos ou escolhidos manualmente)
  const [pedreiroSelectionMode, setPedreiroSelectionMode] = useState<'todos' | 'custom'>('todos');
  const [customPedreiroIds, setCustomPedreiroIds] = useState<string[]>([]);

  // Google Planilhas
  const [webhookInput, setWebhookInput] = useState(googleSheetsWebhookUrl || '');
  const [sendingSheets, setSendingSheets] = useState(false);
  const [scriptModalOpen, setScriptModalOpen] = useState(false);
  const [scriptCopied, setScriptCopied] = useState(false);

  // Registro rápido de ocorrência direto na central
  const [occurrenceModal, setOccurrenceModal] = useState<{
    open: boolean;
    kind: OccurrenceKind;
    pavimentoNumero: number;
  }>({ open: false, kind: 'retrabalho', pavimentoNumero: 1 });

  useEffect(() => {
    setWebhookInput(googleSheetsWebhookUrl || '');
  }, [googleSheetsWebhookUrl]);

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

  const filteredRetrabalhos = useMemo(
    () =>
      retrabalhoScope === 'mes'
        ? retrabalhos.filter((r) => r.mesReferencia === mesReferencia)
        : retrabalhos,
    [retrabalhos, retrabalhoScope, mesReferencia]
  );

  const selectedPedreiroIdSet = useMemo(() => {
    if (pedreiroSelectionMode === 'todos') {
      return new Set(pedreiros.map((p) => p.id));
    }
    const validIds = new Set(pedreiros.map((p) => p.id));
    return new Set(customPedreiroIds.filter((id) => validIds.has(id)));
  }, [pedreiroSelectionMode, customPedreiroIds, pedreiros]);

  const selectedPedreirosList = useMemo(
    () => pedreiros.filter((p) => selectedPedreiroIdSet.has(p.id)),
    [pedreiros, selectedPedreiroIdSet]
  );

  const selectedTotalAPagarMes = useMemo(() => {
    return analytics.porPedreiro
      .filter((row) => selectedPedreiroIdSet.has(row.pedreiro.id))
      .reduce((sum, row) => sum + row.valorAPagarMensalReais, 0);
  }, [analytics.porPedreiro, selectedPedreiroIdSet]);

  const handleTogglePedreiroSelection = (pedreiroId: string) => {
    if (pedreiroSelectionMode === 'todos') {
      const allExcept = pedreiros.map((p) => p.id).filter((id) => id !== pedreiroId);
      setPedreiroSelectionMode('custom');
      setCustomPedreiroIds(allExcept);
      return;
    }
    setCustomPedreiroIds((prev) =>
      prev.includes(pedreiroId)
        ? prev.filter((id) => id !== pedreiroId)
        : [...prev, pedreiroId]
    );
  };

  const handleExportPdfProducaoPedreiros = async () => {
    if (selectedPedreirosList.length === 0) {
      showToast('Selecione ao menos um pedreiro para gerar o PDF.', 'info');
      return;
    }
    setBusyReport('pdf_pedreiros');
    try {
      await exportProducaoPedreirosPdf({
        pedreirosSelecionados: selectedPedreirosList,
        floors,
        floorPlan,
        settings,
        retrabalhos,
        mesReferencia,
      });
      showToast(
        selectedPedreirosList.length === 1
          ? `PDF de produção de ${selectedPedreirosList[0].nome} gerado.`
          : `PDF de produção gerado para ${selectedPedreirosList.length} pedreiros.`
      );
    } catch (err) {
      showToast((err as Error).message || 'Erro ao gerar PDF de produção.', 'error');
    } finally {
      setBusyReport(null);
    }
  };

  const handleExportPdf1 = async () => {
    setBusyReport('pdf1');
    try {
      await exportRetrabalhosPorPavimentoPdf({
        retrabalhos,
        pedreiros,
        mesFiltro: retrabalhoScope === 'mes' ? mesReferencia : undefined,
      });
      showToast('PDF de Retrabalhos por Pavimento gerado.');
    } catch (err) {
      showToast((err as Error).message || 'Erro ao gerar PDF de retrabalhos.', 'error');
    } finally {
      setBusyReport(null);
    }
  };

  const handleExportPdf2 = async () => {
    setBusyReport('pdf2');
    try {
      await exportProdutividadeCom3DPdf({
        analytics,
        floors,
        floorPlan,
        settings,
        mesReferencia,
      });
      showToast('PDF de Produtividade com Modelo 3D gerado.');
    } catch (err) {
      showToast((err as Error).message || 'Erro ao gerar PDF com modelo 3D.', 'error');
    } finally {
      setBusyReport(null);
    }
  };

  const handleExportPdf3 = async () => {
    setBusyReport('pdf3');
    try {
      await exportProdutividadeVisualGraficosPdf({
        analytics,
        mesReferencia,
      });
      showToast('PDF Visual de Produtividade (Gráficos) gerado.');
    } catch (err) {
      showToast((err as Error).message || 'Erro ao gerar PDF visual.', 'error');
    } finally {
      setBusyReport(null);
    }
  };

  const handleSaveWebhook = async () => {
    await updateGoogleSheetsWebhookUrl(webhookInput);
  };

  const handleSendToSheets = async () => {
    setSendingSheets(true);
    try {
      if (webhookInput.trim() !== (googleSheetsWebhookUrl || '').trim() && canEdit) {
        await updateGoogleSheetsWebhookUrl(webhookInput);
      }
      const payload = buildGoogleSheetsPayload({
        analytics,
        retrabalhos,
        pedreiros,
        mesReferencia,
      });
      await sendProductivityToGoogleSheets(webhookInput, payload);
      showToast('Dados enviados para o Google Planilhas com sucesso!');
    } catch (err) {
      showToast((err as Error).message || 'Erro ao enviar para Google Planilhas.', 'error');
    } finally {
      setSendingSheets(false);
    }
  };

  const handleCopyTsv = async () => {
    try {
      const payload = buildGoogleSheetsPayload({
        analytics,
        retrabalhos,
        pedreiros,
        mesReferencia,
      });
      await copyProductivityTsvForGoogleSheets(payload);
      showToast('Tabela copiada! Abra o Google Planilhas e pressione Ctrl+V.');
    } catch {
      showToast('Não foi possível acessar a área de transferência.', 'error');
    }
  };

  const handleDownloadCsv = () => {
    const payload = buildGoogleSheetsPayload({
      analytics,
      retrabalhos,
      pedreiros,
      mesReferencia,
    });
    downloadCsvForGoogleSheets(payload, mesReferencia);
    showToast('Arquivo CSV compatível com Google Planilhas baixado.');
  };

  const handleCopyAppsScript = async () => {
    try {
      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_TEMPLATE);
      setScriptCopied(true);
      window.setTimeout(() => setScriptCopied(false), 2500);
    } catch {
      showToast('Selecione e copie o código manualmente.', 'info');
    }
  };

  const maxPedreiroArea = Math.max(
    ...analytics.porPedreiro.map((p) => p.areaAcumuladaM2),
    1
  );

  return (
    <div className="max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-5 sm:space-y-6">
      {/* Cabeçalho + Seletor de Mês + Ações rápidas de Qualidade */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
            Relatórios & Google Planilhas
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Geração dos modelos de PDF e exportação de produtividade e retrabalhos
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 h-10 shadow-sm flex-1 sm:flex-initial min-w-0">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="month"
              value={mesReferencia}
              onChange={(e) => setMesReferencia(e.target.value)}
              className="text-xs font-medium text-slate-800 bg-transparent focus:outline-none w-full sm:w-auto sm:min-w-[168px]"
            />
          </div>

          {canEdit && (
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() =>
                  setOccurrenceModal({ open: true, kind: 'retrabalho', pavimentoNumero: 1 })
                }
                className="flex-1 sm:flex-initial h-10 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>+ Pendência</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setOccurrenceModal({ open: true, kind: 'advertencia', pavimentoNumero: 1 })
                }
                className="flex-1 sm:flex-initial h-10 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200/80 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>+ Advertência</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Painel Visual Rápido (Prévia ao vivo dos gráficos) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* KPIs + Avanço dos 14 Pavimentos */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                Visão Gráfica — 14 Pavimentos Tipo
              </h2>
              <p className="text-[11px] text-slate-500">
                {analytics.paredesFinalizadas} de {analytics.totalParedes} paredes finalizadas ·{' '}
                {formatNumberBR(analytics.areaExecutadaM2)} m² ·{' '}
                {formatCurrencyBRL(analytics.valorExecutadoReais)}
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-mono font-semibold shrink-0">
              {analytics.percentualGlobal}%
            </span>
          </div>

          <div className="overflow-x-auto -mx-1 px-1 pb-1">
            <div className="grid grid-cols-[repeat(14,minmax(0,1fr))] min-w-[400px] sm:min-w-0 gap-1.5 items-end h-28 pt-2">
              {analytics.porPavimento.map((p) => (
                <div key={p.pavimentoNumero} className="flex flex-col items-center gap-1 h-full justify-end">
                  <div className="w-full flex-1 bg-slate-100 rounded-md overflow-hidden flex items-end relative group">
                    <div
                      className={`w-full rounded-t-md transition-all duration-300 ${
                        p.percentualConcluido === 100
                          ? 'bg-emerald-500'
                          : p.percentualConcluido > 0
                            ? 'bg-blue-600'
                            : 'bg-slate-200'
                      }`}
                      style={{ height: `${Math.max(p.percentualConcluido, 4)}%` }}
                    />
                    {p.retrabalhosCount > 0 && (
                      <span
                        title={`${p.retrabalhosCount} retrabalho(s)`}
                        className="w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white absolute top-1 left-1/2 -translate-x-1/2"
                      />
                    )}
                  </div>
                  <span className="text-[9px] font-mono text-slate-500">
                    {String(p.pavimentoNumero).padStart(2, '0')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Ranking visual de Pedreiros */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Produtividade por Pedreiro</h2>
            <span className="text-[11px] text-slate-400">Acumulado (m²)</span>
          </div>

          {analytics.porPedreiro.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Cadastre pedreiros para acompanhar o comparativo visual.
            </div>
          ) : (
            <div className="space-y-2.5">
              {analytics.porPedreiro.slice(0, 5).map((row) => {
                const widthPct = Math.round((row.areaAcumuladaM2 / maxPedreiroArea) * 100);
                return (
                  <div key={row.pedreiro.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 truncate pr-2">
                        {row.pedreiro.nome}
                      </span>
                      <span className="font-mono text-[11px] text-slate-600 shrink-0">
                        {formatNumberBR(row.areaAcumuladaM2, 1)} m² ·{' '}
                        <strong className="text-slate-900">
                          {formatCurrencyBRL(row.valorAcumuladoReais)}
                        </strong>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${Math.max(widthPct, row.areaAcumuladaM2 > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modelos de Relatórios em PDF */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Modelos de Relatórios em PDF</h2>

        {/* PDF DESTAQUE: Produção Individual / Equipe por Pedreiro com Plantas em Verde */}
        <div className="bg-white rounded-2xl border border-emerald-200/90 shadow-card p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-semibold text-slate-900">
                    PDF de Produção por Pedreiro (Pagamento + Plantas Executadas)
                  </h3>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                    Plantas em verde
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Escolha 1 pedreiro, alguns específicos ou todos. Exibe logo no início o valor a
                  pagar (com ajuda de custo), metros executados no mês, retrabalhos pendentes e a
                  planta de cada pavimento com as paredes feitas em verde.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setPedreiroSelectionMode('todos')}
                className={`h-8 px-3 rounded-lg text-[11px] font-semibold transition ${
                  pedreiroSelectionMode === 'todos'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Todos ({pedreiros.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setPedreiroSelectionMode('custom');
                  setCustomPedreiroIds([]);
                }}
                className="h-8 px-3 rounded-lg text-[11px] font-medium bg-slate-100 text-slate-600 hover:bg-slate-200 transition"
              >
                Limpar
              </button>
            </div>
          </div>

          {pedreiros.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 text-center text-xs text-slate-400">
              Cadastre ao menos um pedreiro na aba Pedreiros para gerar o relatório de produção.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {pedreiros.map((p) => {
                const isChecked = selectedPedreiroIdSet.has(p.id);
                const row = analytics.porPedreiro.find((r) => r.pedreiro.id === p.id);
                const openReworks =
                  (row?.retrabalhosPendentesCount ?? 0) +
                  (row?.retrabalhosDeixadosParaTrasCount ?? 0);

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleTogglePedreiroSelection(p.id)}
                    className={`p-3 rounded-xl border text-left transition flex items-start gap-2.5 ${
                      isChecked
                        ? 'bg-emerald-50/50 border-emerald-400 ring-1 ring-emerald-500/20'
                        : 'bg-slate-50/60 border-slate-200/80 hover:bg-white'
                    }`}
                  >
                    <span className="mt-0.5 shrink-0">
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {p.nome}
                        </span>
                        <span className="text-xs font-mono font-bold text-emerald-700 shrink-0">
                          {formatCurrencyBRL(row?.valorAPagarMensalReais ?? 0)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 flex-wrap text-[11px] font-mono text-slate-500">
                        <span>{formatNumberBR(row?.areaMensalM2 ?? 0, 1)} m²</span>
                        {(row?.metrosMensalPrimeiraFiada ?? 0) > 0 && (
                          <span className="text-orange-600">
                            · {formatNumberBR(row?.metrosMensalPrimeiraFiada ?? 0, 1)} m 1ªF
                          </span>
                        )}
                        {(row?.churrasqueirasMensalUnidades ?? 0) > 0 && (
                          <span className="font-sans text-[10px] px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 font-medium">
                            {row?.churrasqueirasMensalUnidades} churr.
                          </span>
                        )}
                        {(row?.valorAjudaCustoMensalReais ?? 0) > 0 && (
                          <span className="font-sans text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                            +Ajuda
                          </span>
                        )}
                        {openReworks > 0 && (
                          <span className="font-sans text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-medium">
                            {openReworks} retr. pend.
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="text-xs text-slate-600">
              <strong className="text-slate-900">{selectedPedreirosList.length}</strong> de{' '}
              {pedreiros.length} pedreiro(s) selecionado(s) ·{' '}
              <span>{formatMonthLabel(mesReferencia)}</span> · Total a pagar:{' '}
              <strong className="font-mono text-emerald-700">
                {formatCurrencyBRL(selectedTotalAPagarMes)}
              </strong>
            </div>

            <button
              type="button"
              disabled={busyReport !== null || selectedPedreirosList.length === 0}
              onClick={handleExportPdfProducaoPedreiros}
              className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition shrink-0 shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>
                {busyReport === 'pdf_pedreiros'
                  ? 'Gerando plantas e PDF...'
                  : selectedPedreirosList.length === pedreiros.length && pedreiros.length > 1
                    ? 'Baixar PDF de Produção (Todos)'
                    : `Baixar PDF de Produção (${selectedPedreirosList.length})`}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* PDF 1: Retrabalhos por Pavimento Tipo com Fotos */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">
                  {filteredRetrabalhos.length} foto/reg.
                </span>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  1. Retrabalhos por Pavimento (com Fotos)
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Separa automaticamente todos os retrabalhos por Pavimento Tipo (01 a 14) exibindo
                  as fotos anexadas, parede e descrição.
                </p>
              </div>

              <div className="inline-flex bg-slate-100 p-0.5 rounded-lg w-full">
                <button
                  type="button"
                  onClick={() => setRetrabalhoScope('todos')}
                  className={`flex-1 py-1 rounded-md text-[11px] font-medium transition ${
                    retrabalhoScope === 'todos'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Obra completa
                </button>
                <button
                  type="button"
                  onClick={() => setRetrabalhoScope('mes')}
                  className={`flex-1 py-1 rounded-md text-[11px] font-medium transition ${
                    retrabalhoScope === 'mes'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Só {formatMonthLabel(mesReferencia).split(' ')[0]}
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={busyReport !== null}
              onClick={handleExportPdf1}
              className="w-full h-10 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition"
            >
              <Download className="w-4 h-4" />
              <span>{busyReport === 'pdf1' ? 'Gerando PDF...' : 'Baixar PDF de Retrabalhos'}</span>
            </button>
          </div>

          {/* PDF 2: Produtividade com Imagem do Modelo 3D */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Box className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                  3D Dinâmico
                </span>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  2. Produtividade com Modelo 3D da Torre
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Captura automaticamente a imagem 3D colorida pelo avanço real da torre de 14
                  andares junto ao resumo por pavimento e por pedreiro.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={busyReport !== null}
              onClick={handleExportPdf2}
              className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition"
            >
              <FileText className="w-4 h-4" />
              <span>{busyReport === 'pdf2' ? 'Renderizando 3D...' : 'Baixar PDF com 3D'}</span>
            </button>
          </div>

          {/* PDF 3: Produtividade Somente Visual e Gráficos */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                  100% Gráfico
                </span>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  3. Produtividade Visual e Gráficos
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Relatório executivo focado apenas em dados visuais: donut de avanço, evolução
                  mensal, barras dos 14 andares, ranking de pedreiros e retrabalhos.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={busyReport !== null}
              onClick={handleExportPdf3}
              className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition"
            >
              <BarChart3 className="w-4 h-4" />
              <span>{busyReport === 'pdf3' ? 'Desenhando gráficos...' : 'Baixar PDF Visual'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Integração e Exportação para Google Planilhas */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Enviar / Exportar para o Google Planilhas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Envia produtividade por pavimento, produtividade por pedreiro e quantidade de
                retrabalhos diretamente para a sua planilha do Google.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setScriptModalOpen(true)}
            className="h-9 px-3.5 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition self-start shrink-0"
          >
            <Code2 className="w-4 h-4 text-blue-600" />
            <span>Ver script Google Apps Script</span>
          </button>
        </div>

        {/* Envio direto via URL Webhook do Apps Script */}
        <div className="rounded-xl bg-slate-50/80 border border-slate-200/80 p-4 space-y-3">
          <label className="block text-xs font-medium text-slate-700">
            Envio direto em 1 clique — URL do Web App do Google Apps Script
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="url"
              value={webhookInput}
              onChange={(e) => setWebhookInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="flex-1 h-10 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
            {canEdit && webhookInput.trim() !== (googleSheetsWebhookUrl || '').trim() && (
              <button
                type="button"
                onClick={handleSaveWebhook}
                className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition shrink-0"
              >
                Salvar URL
              </button>
            )}
            <button
              type="button"
              disabled={sendingSheets || !webhookInput.trim()}
              onClick={handleSendToSheets}
              className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingSheets ? 'Enviando...' : 'Enviar para Google Planilhas'}</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Atualiza automaticamente 3 abas na sua planilha:{' '}
            <code className="font-mono text-slate-700">Produtividade_Pavimentos</code>,{' '}
            <code className="font-mono text-slate-700">Produtividade_Pedreiros</code> e{' '}
            <code className="font-mono text-slate-700">Retrabalhos_Detalhado</code>.
          </p>
        </div>

        {/* Alternativas instantâneas sem configuração prévia */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyTsv}
            className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-2 transition"
          >
            <ClipboardCopy className="w-4 h-4 text-emerald-600" />
            <span>Copiar tabela para colar no Google Planilhas (Ctrl+V)</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-2 transition"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Baixar CSV (UTF-8)</span>
          </button>

          <a
            href="https://sheets.new"
            target="_blank"
            rel="noreferrer"
            className="h-10 px-3.5 rounded-xl text-xs font-medium text-emerald-700 hover:bg-emerald-50 inline-flex items-center gap-1.5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir nova planilha Google</span>
          </a>
        </div>
      </section>

      {/* Painel interativo de Pendências (Retrabalhos) & Advertências por Pavimento */}
      <OccurrencesByFloorPanel
        title={`Pendências e Advertências por Pavimento (${filteredRetrabalhos.length + advertencias.length})`}
        subtitle="Clique no pavimento para conferir as miniaturas das fotos, descrição e marcar como resolvido antes de gerar o PDF"
        retrabalhos={filteredRetrabalhos}
        advertencias={advertencias}
        pedreiros={pedreiros}
        canEdit={canEdit}
        onSetRetrabalhoStatus={setRetrabalhoStatus}
        onSetAdvertenciaResolvida={setAdvertenciaResolvida}
        onRemoveRetrabalho={removeRetrabalho}
        onRemoveAdvertencia={removeAdvertencia}
        onOpenNewModal={(kind, pavimentoNumero) =>
          setOccurrenceModal({ open: true, kind, pavimentoNumero })
        }
      />

      {/* Modal com código pronto do Google Apps Script */}
      {scriptModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-floating overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Conectar sua Planilha Google (1 minuto)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure uma única vez para sincronizar produtividade e retrabalhos com 1 clique
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScriptModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <ol className="text-xs text-slate-600 space-y-1.5 list-decimal list-inside">
                <li>
                  Abra sua planilha no Google Planilhas e clique em{' '}
                  <strong className="text-slate-800">Extensões → Apps Script</strong>.
                </li>
                <li>Apague o conteúdo padrão e cole o código abaixo.</li>
                <li>
                  Clique em <strong className="text-slate-800">Implantar → Nova implantação</strong>,
                  escolha <strong className="text-slate-800">App da Web</strong>, defina acesso como{' '}
                  <strong className="text-slate-800">Qualquer pessoa</strong> e clique em Implantar.
                </li>
                <li>Copie a URL gerada e cole no campo de integração acima.</li>
              </ol>

              <div className="relative">
                <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-72 leading-relaxed">
                  {GOOGLE_APPS_SCRIPT_TEMPLATE}
                </pre>
                <button
                  type="button"
                  onClick={handleCopyAppsScript}
                  className="absolute top-2.5 right-2.5 h-8 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium inline-flex items-center gap-1.5 transition"
                >
                  {scriptCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copiado!</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-3.5 h-3.5" />
                      <span>Copiar script</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setScriptModalOpen(false)}
                className="h-9 px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal rápido de registro de retrabalho / advertência */}
      <OccurrenceModal
        open={occurrenceModal.open}
        kind={occurrenceModal.kind}
        defaultPavimento={occurrenceModal.pavimentoNumero}
        onClose={() => setOccurrenceModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
