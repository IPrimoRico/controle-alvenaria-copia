import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Check, Wrench, X } from 'lucide-react';
import { useObra } from '../../contexts/ObraContext';
import {
  TOTAL_PAVIMENTOS_TIPO,
  getCurrentMonthKey,
} from '../../modules/alvenaria/engine/calculations';
import type { ReworkStatus } from '../../types/domain';

export type OccurrenceKind = 'retrabalho' | 'advertencia';

interface OccurrenceModalProps {
  open: boolean;
  kind: OccurrenceKind;
  defaultPavimento?: number;
  defaultPedreiroId?: string;
  defaultParedeId?: string;
  onClose: () => void;
}

export function OccurrenceModal({
  open,
  kind,
  defaultPavimento = 1,
  defaultPedreiroId = '',
  defaultParedeId = '',
  onClose,
}: OccurrenceModalProps) {
  const { pedreiros, addRetrabalho, addAdvertencia } = useObra();
  const [pavimentoNumero, setPavimentoNumero] = useState(defaultPavimento);
  const [selectedPedreiroIds, setSelectedPedreiroIds] = useState<string[]>(() =>
    defaultPedreiroId ? [defaultPedreiroId] : []
  );
  const [paredeId, setParedeId] = useState(defaultParedeId);
  const [reworkStatus, setReworkStatus] = useState<ReworkStatus>('pendente');
  const [advResolvida, setAdvResolvida] = useState(false);
  const [descricao, setDescricao] = useState('');
  const [mesReferencia, setMesReferencia] = useState(getCurrentMonthKey());
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setPavimentoNumero(defaultPavimento);
      setSelectedPedreiroIds(defaultPedreiroId ? [defaultPedreiroId] : []);
      setParedeId(defaultParedeId);
      setReworkStatus('pendente');
      setAdvResolvida(false);
      setDescricao('');
      setMesReferencia(getCurrentMonthKey());
      setPhotoFile(null);
      setPhotoPreview('');
      setError(null);
    }
  }, [open, defaultPavimento, defaultPedreiroId, defaultParedeId, kind]);

  if (!open) return null;

  const isAdvertencia = kind === 'advertencia';

  const togglePedreiro = (id: string) => {
    setSelectedPedreiroIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    const url = URL.createObjectURL(file);
    setPhotoPreview(url);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isAdvertencia && selectedPedreiroIds.length === 0) {
      setError('Selecione ao menos um pedreiro para vincular a advertência.');
      return;
    }
    if (!descricao.trim()) {
      setError('Informe uma descrição curta do ocorrido.');
      return;
    }

    setSaving(true);
    try {
      if (isAdvertencia) {
        await addAdvertencia(
          {
            pavimentoNumero,
            pedreiroId: selectedPedreiroIds[0],
            pedreiroIds: selectedPedreiroIds,
            resolvido: advResolvida,
            descricao,
            mesReferencia,
          },
          photoFile
        );
      } else {
        await addRetrabalho(
          {
            pavimentoNumero,
            paredeId: paredeId.trim() || undefined,
            pedreiroId: selectedPedreiroIds[0] || undefined,
            pedreiroIds: selectedPedreiroIds,
            status: reworkStatus,
            descricao,
            mesReferencia,
          },
          photoFile
        );
      }
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Erro ao salvar registro.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-sm">
      <div className="w-full sm:max-w-md max-h-[92dvh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-floating overflow-hidden flex flex-col">
        {/* Cabeçalho fixo */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isAdvertencia
                  ? 'bg-red-50 text-red-600'
                  : 'bg-amber-50 text-amber-600'
              }`}
            >
              {isAdvertencia ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <Wrench className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 truncate">
                {isAdvertencia ? 'Registrar Advertência' : 'Registrar Pendência / Retrabalho'}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                {isAdvertencia
                  ? 'Selecione 1 ou mais pedreiros e anexe foto opcional'
                  : 'Registro por pavimento com foto, status e 1 ou mais pedreiros'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo com rolagem própria */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Pavimento Tipo
                </label>
                <select
                  value={pavimentoNumero}
                  onChange={(e) => setPavimentoNumero(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                >
                  {Array.from({ length: TOTAL_PAVIMENTOS_TIPO }, (_, i) => i + 1).map((num) => (
                    <option key={num} value={num}>
                      Pavimento Tipo {String(num).padStart(2, '0')}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mês de referência
                </label>
                <input
                  type="month"
                  value={mesReferencia}
                  onChange={(e) => setMesReferencia(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
            </div>

            {/* Seleção múltipla de pedreiros */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Pedreiros {isAdvertencia ? '* (marque 1 ou mais)' : '(opcional · 1 ou mais)'}
                </label>
                <div className="flex items-center gap-2">
                  {selectedPedreiroIds.length > 0 && (
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        isAdvertencia
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {selectedPedreiroIds.length} selecionado
                      {selectedPedreiroIds.length > 1 ? 's' : ''}
                    </span>
                  )}
                  {pedreiros.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPedreiroIds(
                          selectedPedreiroIds.length === pedreiros.length
                            ? []
                            : pedreiros.map((p) => p.id)
                        )
                      }
                      className="text-[11px] font-medium text-blue-600 hover:underline"
                    >
                      {selectedPedreiroIds.length === pedreiros.length ? 'Limpar' : 'Todos'}
                    </button>
                  )}
                </div>
              </div>

              {pedreiros.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-400">
                  Nenhum pedreiro cadastrado na obra.
                </div>
              ) : (
                <div className="max-h-36 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-slate-50/40 divide-y divide-slate-100">
                  {pedreiros.map((p) => {
                    const checked = selectedPedreiroIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePedreiro(p.id)}
                        className={`w-full px-3 py-2 text-left flex items-center gap-2.5 transition ${
                          checked
                            ? isAdvertencia
                              ? 'bg-red-50/80 text-red-950'
                              : 'bg-amber-50/80 text-amber-950'
                            : 'hover:bg-white text-slate-700'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition ${
                            checked
                              ? isAdvertencia
                                ? 'bg-red-600 border-red-600 text-white'
                                : 'bg-amber-600 border-amber-600 text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span className="text-xs font-medium truncate flex-1">
                          {p.nome}
                          {p.apelido ? (
                            <span className="text-slate-400 font-normal"> ({p.apelido})</span>
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {isAdvertencia ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Situação da advertência
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setAdvResolvida(false)}
                    className={`h-8 rounded-lg text-xs font-semibold transition ${
                      !advResolvida
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Em aberto
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdvResolvida(true)}
                    className={`h-8 rounded-lg text-xs font-semibold transition ${
                      advResolvida
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Resolvida
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Situação da pendência / retrabalho
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setReworkStatus('pendente')}
                      className={`h-8 rounded-lg text-[11px] font-semibold transition ${
                        reworkStatus === 'pendente'
                          ? 'bg-amber-500 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Pendente
                    </button>
                    <button
                      type="button"
                      onClick={() => setReworkStatus('deixado_para_tras')}
                      className={`h-8 rounded-lg text-[11px] font-semibold transition ${
                        reworkStatus === 'deixado_para_tras'
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Deixado p/ trás
                    </button>
                    <button
                      type="button"
                      onClick={() => setReworkStatus('concluido')}
                      className={`h-8 rounded-lg text-[11px] font-semibold transition ${
                        reworkStatus === 'concluido'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Resolvido
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Parede / Referência (opcional)
                  </label>
                  <input
                    type="text"
                    value={paredeId}
                    onChange={(e) => setParedeId(e.target.value)}
                    placeholder="Ex.: P-012 ou Studio 02"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Descrição curta *
              </label>
              <textarea
                rows={3}
                required
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder={
                  isAdvertencia
                    ? 'Descreva o motivo da advertência de forma objetiva...'
                    : 'Ex.: Desaprumo na parede do BWC, bloco quebrado, junta irregular...'
                }
                className="w-full p-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Foto do canteiro
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />
              {photoPreview ? (
                <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                  <img
                    src={photoPreview}
                    alt="Prévia da foto"
                    className="w-full h-36 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoFile(null);
                      setPhotoPreview('');
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-slate-900/75 text-white text-xs font-medium hover:bg-slate-900"
                  >
                    Trocar foto
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-20 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-100/70 hover:border-slate-400 transition flex flex-col items-center justify-center gap-1 text-slate-500"
                >
                  <Camera className="w-5 h-5 text-slate-400" />
                  <span className="text-xs font-medium">Tirar foto ou anexar da galeria</span>
                </button>
              )}
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}
          </div>

          {/* Rodapé fixo sempre visível no celular */}
          <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-200/70 transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`h-10 px-5 rounded-xl text-xs font-semibold text-white transition disabled:opacity-60 ${
                isAdvertencia
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {saving ? 'Salvando...' : isAdvertencia ? 'Salvar Advertência' : 'Salvar Pendência'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
