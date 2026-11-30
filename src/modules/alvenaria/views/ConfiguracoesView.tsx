import React, { useEffect, useState } from 'react';
import {
  Check,
  FileCode2,
  HandCoins,
  KeyRound,
  Plus,
  Ruler,
  Save,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useObra } from '../../../contexts/ObraContext';
import { SvgImportModal } from '../../../components/modals/SvgImportModal';
import { NEW_LIFE_PROJECT_META } from '../data/defaultFloorPlan';
import { formatCurrencyBRL } from '../engine/calculations';
import {
  adminCreateUser,
  adminToggleUserActive,
  changeCurrentUserPassword,
  subscribeManagedUsers,
} from '../../../services/firebase/authService';
import type {
  AlvenariaSettings,
  FirstCourseType,
  UserProfile,
  UserRole,
} from '../../../types/domain';

export function ConfiguracoesView() {
  const { user, isAdmin, canEdit, isCloudConnected } = useAuth();
  const { settings, floorPlan, pedreiros, updateSettings, showToast } = useObra();

  const [draft, setDraft] = useState<AlvenariaSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [svgModalOpen, setSvgModalOpen] = useState(false);

  // Novo tipo de primeira fiada
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeHeightCm, setNewTypeHeightCm] = useState('19');

  // Gestão de usuários (Admin-only)
  const [managedUsers, setManagedUsers] = useState<UserProfile[]>([]);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('engenheiro');
  const [creatingUser, setCreatingUser] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);

  // Alterar própria senha
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (!isAdmin || !user) return;
    return subscribeManagedUsers(user, setManagedUsers);
  }, [isAdmin, user]);

  const isDirty = JSON.stringify(draft) !== JSON.stringify(settings);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSavingSettings(true);
    try {
      await updateSettings(draft);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddFirstCourseType = () => {
    const nome = newTypeName.trim();
    const alturaCm = parseFloat(newTypeHeightCm.replace(',', '.'));
    if (!nome || !Number.isFinite(alturaCm) || alturaCm <= 0) return;

    const id =
      nome
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') +
      '-' +
      Date.now().toString(36).slice(-3);

    const newItem: FirstCourseType = {
      id,
      nome,
      alturaCm: Math.round(alturaCm * 10) / 10,
      ativo: true,
    };

    setDraft((prev) => ({
      ...prev,
      tiposPrimeiraFiada: [...prev.tiposPrimeiraFiada, newItem],
    }));
    setNewTypeName('');
    setNewTypeHeightCm('19');
  };

  const handleUpdateFirstCourseType = (
    id: string,
    patch: Partial<FirstCourseType>
  ) => {
    setDraft((prev) => ({
      ...prev,
      tiposPrimeiraFiada: prev.tiposPrimeiraFiada.map((t) =>
        t.id === id ? { ...t, ...patch } : t
      ),
    }));
  };

  const handleRemoveFirstCourseType = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      tiposPrimeiraFiada: prev.tiposPrimeiraFiada.filter((t) => t.id !== id),
    }));
  };

  const handleUpdateAjudaCusto = (
    pedreiroId: string,
    patch: { valorMensal?: number; descricao?: string }
  ) => {
    setDraft((prev) => {
      const currentMap = { ...(prev.ajudasCustoPorPedreiro ?? {}) };
      const existing = currentMap[pedreiroId] ?? { valorMensal: 0, descricao: '' };
      const nextValor =
        patch.valorMensal !== undefined
          ? Math.max(0, Math.round((patch.valorMensal + Number.EPSILON) * 100) / 100)
          : existing.valorMensal;
      const nextDesc =
        patch.descricao !== undefined ? patch.descricao : existing.descricao ?? '';

      if (nextValor <= 0 && !nextDesc.trim()) {
        delete currentMap[pedreiroId];
      } else {
        currentMap[pedreiroId] = {
          valorMensal: nextValor,
          descricao: nextDesc,
        };
      }

      return {
        ...prev,
        ajudasCustoPorPedreiro: currentMap,
      };
    });
  };

  const totalAjudasCustoMensal = pedreiros.reduce((sum, p) => {
    const val = Number(draft.ajudasCustoPorPedreiro?.[p.id]?.valorMensal) || 0;
    return sum + (val > 0 ? val : 0);
  }, 0);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setUserError(null);
    setCreatingUser(true);
    try {
      await adminCreateUser(
        {
          nome: newUserName,
          email: newUserEmail,
          senha: newUserPassword,
          role: newUserRole,
        },
        user
      );
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserRole('engenheiro');
      showToast('Novo usuário cadastrado com sucesso.');
    } catch (err) {
      setUserError((err as Error).message);
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleUser = async (target: UserProfile) => {
    if (!user || !isAdmin) return;
    try {
      await adminToggleUserActive(target.uid, !target.ativo, user);
      showToast(
        target.ativo ? `Acesso de ${target.nome} desativado.` : `Acesso de ${target.nome} reativado.`,
        'info'
      );
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError(null);
    if (newPass.length < 6) {
      setPassError('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }
    if (newPass !== confirmPass) {
      setPassError('A confirmação da nova senha não confere.');
      return;
    }
    setChangingPass(true);
    try {
      await changeCurrentUserPassword(currentPass, newPass);
      setCurrentPass('');
      setNewPass('');
      setConfirmPass('');
      showToast('Sua senha foi alterada com sucesso!');
    } catch (err) {
      setPassError((err as Error).message);
    } finally {
      setChangingPass(false);
    }
  };

  const roleLabels: Record<UserRole, string> = {
    admin: 'Administrador',
    engenheiro: 'Engenharia',
    mestre: 'Mestre de Obras',
    visualizador: 'Visualizador',
  };

  return (
    <div className="max-w-5xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Configurações — Alvenaria
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Regras de cálculo, preços unitários, alturas de primeira fiada, planta SVG e acessos.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            disabled={!isDirty || savingSettings}
            onClick={handleSaveSettings}
            className={`h-10 px-5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition ${
              isDirty
                ? 'bg-slate-900 hover:bg-slate-800 text-white shadow-sm'
                : 'bg-slate-100 text-slate-400 cursor-default'
            }`}
          >
            {savingSettings ? (
              <span>Salvando...</span>
            ) : isDirty ? (
              <>
                <Save className="w-4 h-4" />
                <span>Salvar alterações</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                <span className="text-slate-600">Tudo salvo</span>
              </>
            )}
          </button>
        )}
      </div>

      <form onSubmit={handleSaveSettings} className="space-y-6">
        {/* Bloco 1: Preços Unitários & Geometria Padrão */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Preços Unitários */}
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Valores Unitários</h2>
                <p className="text-xs text-slate-500">
                  Base de remuneração aplicada às medições de alvenaria
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Elevação de alvenaria (R$ / m²)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
                    R$
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!canEdit}
                    value={draft.precoM2Elevacao}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        precoM2Elevacao: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                    className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-200 text-sm font-mono font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Padrão de obra: R$ 16,00/m²</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Primeira fiada / marcação (R$ / m)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
                    R$
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!canEdit}
                    value={draft.precoMLinearPrimeiraFiada}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        precoMLinearPrimeiraFiada: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                    className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-200 text-sm font-mono font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Padrão de obra: R$ 10,00/m linear</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Churrasqueira (R$ / unidade)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
                    R$
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!canEdit}
                    value={
                      draft.precoUnidadeChurrasqueira && draft.precoUnidadeChurrasqueira > 0
                        ? draft.precoUnidadeChurrasqueira
                        : ''
                    }
                    placeholder="A definir"
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      setDraft((prev) => ({
                        ...prev,
                        precoUnidadeChurrasqueira:
                          raw === '' ? 0 : Math.max(0, parseFloat(raw) || 0),
                      }));
                    }}
                    className="w-full h-11 pl-9 pr-3 rounded-xl border border-amber-200 bg-amber-50/30 text-sm font-mono font-medium text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  7 un./andar (duplas nas pontas = 2 un.)
                </p>
              </div>
            </div>
          </section>

          {/* Parâmetros Geométricos e Regras de Desconto */}
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Ruler className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Parâmetros de Cálculo da Parede
                </h2>
                <p className="text-xs text-slate-500">
                  Pé-direito, nervura de cubeta e regra global de vãos
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Pé-direito padrão (m)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  disabled={!canEdit}
                  value={draft.peDireitoPadraoM}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      peDireitoPadraoM: Math.max(0, parseFloat(e.target.value) || 0),
                    }))
                  }
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-mono font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Fundo da laje (NEW LIFE: 2,85 m)
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nervura de cubeta (cm)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    disabled={!canEdit}
                    value={draft.alturaNervuraCubetaCm}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        alturaNervuraCubetaCm: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                    className="w-full h-11 pl-3 pr-10 rounded-xl border border-slate-200 text-sm font-mono font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    cm
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Soma ao pé-direito (padrão: 24 cm)
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Acréscimo Tipo 14 (cm)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    disabled={!canEdit}
                    value={draft.acrescimoTipo14Cm ?? 8}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        acrescimoTipo14Cm: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                    className="w-full h-11 pl-3 pr-10 rounded-xl border border-slate-200 text-sm font-mono font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    cm
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  IFC TQS Tipo 14 (+8 cm)
                </p>
              </div>
            </div>

            <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  Descontar vãos de portas e janelas globalmente
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Desativado por padrão. Cada parede também permite sobrescrever na engrenagem.
                </p>
              </div>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={draft.descontarVaosGlobal}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, descontarVaosGlobal: e.target.checked }))
                }
                className="w-5 h-5 rounded accent-blue-600 shrink-0"
              />
            </label>
          </section>
        </div>

        {/* Bloco 2: Tipos Pré-configurados de Altura de Primeira Fiada */}
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Tipos de Primeira Fiada (Marcação Prévia)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Alturas descontadas automaticamente da elevação quando houver marcação prévia na
                parede.
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
            {draft.tiposPrimeiraFiada.map((tipo) => (
              <div
                key={tipo.id}
                className="flex flex-wrap sm:flex-nowrap items-center gap-3 px-4 py-3 bg-white hover:bg-slate-50/60 transition"
              >
                <input
                  type="text"
                  disabled={!canEdit}
                  value={tipo.nome}
                  onChange={(e) =>
                    handleUpdateFirstCourseType(tipo.id, { nome: e.target.value })
                  }
                  className="flex-1 min-w-0 w-full sm:w-auto sm:min-w-[180px] h-9 px-3 rounded-lg border border-transparent hover:border-slate-200 focus:border-blue-500 focus:bg-white bg-transparent text-xs font-medium text-slate-800 focus:outline-none"
                />

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] text-slate-400">Altura:</span>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    disabled={!canEdit}
                    value={tipo.alturaCm}
                    onChange={(e) =>
                      handleUpdateFirstCourseType(tipo.id, {
                        alturaCm: Math.max(0, parseFloat(e.target.value) || 0),
                      })
                    }
                    className="w-20 h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-mono text-right text-slate-900 focus:outline-none focus:border-blue-500"
                  />
                  <span className="text-xs text-slate-500">cm</span>
                </div>

                {canEdit && (
                  <button
                    type="button"
                    disabled={draft.tiposPrimeiraFiada.length <= 1}
                    onClick={() => handleRemoveFirstCourseType(tipo.id)}
                    title="Remover tipo"
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {canEdit && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
              <input
                type="text"
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                placeholder="Novo tipo (ex.: Bloco de Concreto 14x19x39)"
                className="flex-1 h-10 px-3.5 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
              <div className="flex items-center gap-2">
                <div className="relative w-28">
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={newTypeHeightCm}
                    onChange={(e) => setNewTypeHeightCm(e.target.value)}
                    className="w-full h-10 pl-3 pr-9 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-blue-500"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                    cm
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAddFirstCourseType}
                  className="h-10 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Adicionar</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Bloco 2B: Ajuda de Custo por Pedreiro (Valores Extras Mensais por Fora) */}
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <HandCoins className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Ajuda de Custo por Pedreiro (Valor Extra por Fora)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Defina se algum pedreiro recebe ajuda de custo mensal (ex.: transporte,
                  alimentação ou moradia). O valor entra automaticamente no fechamento mensal e no
                  PDF de produção.
                </p>
              </div>
            </div>

            {totalAjudasCustoMensal > 0 && (
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-mono font-semibold self-start shrink-0">
                Total: {formatCurrencyBRL(totalAjudasCustoMensal)}/mês
              </span>
            )}
          </div>

          {pedreiros.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 text-xs text-slate-500">
              Nenhum pedreiro cadastrado ainda. Cadastre os profissionais na aba{' '}
              <strong className="text-slate-700">Pedreiros</strong> para configurar ajuda de custo
              individual.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
              {pedreiros.map((p) => {
                const entry = draft.ajudasCustoPorPedreiro?.[p.id];
                const valor = entry?.valorMensal ?? 0;
                const descricao = entry?.descricao ?? '';

                return (
                  <div
                    key={p.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3 bg-white hover:bg-slate-50/60 transition"
                  >
                    <div className="min-w-0 sm:w-52 shrink-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {p.nome}
                      </div>
                      {p.apelido && (
                        <div className="text-[11px] text-slate-400 truncate">"{p.apelido}"</div>
                      )}
                    </div>

                    <input
                      type="text"
                      disabled={!canEdit}
                      value={descricao}
                      onChange={(e) =>
                        handleUpdateAjudaCusto(p.id, { descricao: e.target.value })
                      }
                      placeholder="Motivo (ex.: Transporte, Alimentação, Aluguel)"
                      className="flex-1 h-9 px-3 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                    />

                    <div className="relative w-full sm:w-36 shrink-0">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
                        R$
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={!canEdit}
                        value={valor > 0 ? valor : ''}
                        placeholder="0,00"
                        onChange={(e) =>
                          handleUpdateAjudaCusto(p.id, {
                            valorMensal: parseFloat(e.target.value) || 0,
                          })
                        }
                        className={`w-full h-9 pl-9 pr-3 rounded-lg border text-xs font-mono font-semibold text-right focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 ${
                          valor > 0
                            ? 'border-emerald-300 bg-emerald-50/40 text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-800'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </form>

      {/* Bloco 3: Planta Baixa Interativa (SVG) */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <FileCode2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              Planta Baixa SVG — {NEW_LIFE_PROJECT_META.projeto}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 break-words">
              Ativa: <strong className="text-slate-700">{floorPlan.nomeArquivo}</strong> ·{' '}
              {floorPlan.walls.length} paredes mapeadas · Aplicada aos 14 pavimentos tipo.
            </p>
            <p className="text-[11px] text-slate-400 mt-1 break-words">
              Base estrutural: {NEW_LIFE_PROJECT_META.especificacaoEstrutural.lajeModelo} ({NEW_LIFE_PROJECT_META.arquivosOrigem.dwg} · {NEW_LIFE_PROJECT_META.arquivosOrigem.ifcEstrutural})
            </p>
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setSvgModalOpen(true)}
            className="h-10 px-4 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-2 transition shrink-0"
          >
            <Upload className="w-4 h-4 text-blue-600" />
            <span>Importar meu arquivo SVG</span>
          </button>
        )}
      </section>

      {/* Bloco 4: Controle de Acesso e Cadastro de Usuários (EXCLUSIVO ADMIN) */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Controle de Acesso & Usuários
              </h2>
              <p className="text-xs text-slate-500">
                Apenas a conta de Administrador pode cadastrar ou desativar usuários no Firebase Auth
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium self-start ${
              isCloudConnected
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}
          >
            {isCloudConnected ? 'Firebase Authentication ativo' : 'Simulador Local (Configure .env)'}
          </span>
        </div>

        {!isAdmin ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 text-xs text-slate-600">
            Você está conectado com perfil <strong>{roleLabels[user?.role || 'visualizador']}</strong>.
            Somente o administrador principal da obra pode cadastrar novos usuários.
          </div>
        ) : (
          <div className="space-y-5">
            {/* Form criar usuário */}
            <form
              onSubmit={handleCreateUser}
              className="rounded-xl bg-slate-50/80 border border-slate-200/80 p-4 space-y-3"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <UserPlus className="w-4 h-4 text-blue-600" />
                <span>Cadastrar novo usuário</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Nome completo"
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="email@obra.com"
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Senha inicial (mín. 6)"
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                  className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                >
                  <option value="engenheiro">Engenharia (Edição)</option>
                  <option value="mestre">Mestre de Obras (Medição)</option>
                  <option value="visualizador">Visualizador (Somente leitura)</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>

              {userError && (
                <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {userError}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{creatingUser ? 'Cadastrando...' : 'Criar acesso'}</span>
                </button>
              </div>
            </form>

            {/* Lista de usuários cadastrados */}
            <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
              {managedUsers.map((u) => {
                const isSelf = u.uid === user?.uid;
                return (
                  <div
                    key={u.uid}
                    className="px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 bg-white"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {u.nome}
                        </span>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          {roleLabels[u.role]}
                        </span>
                        {!u.ativo && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-red-50 text-red-600">
                            Inativo
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">{u.email}</div>
                    </div>

                    {!isSelf ? (
                      <button
                        type="button"
                        onClick={() => handleToggleUser(u)}
                        className={`h-8 px-3 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 transition ${
                          u.ativo
                            ? 'text-red-600 hover:bg-red-50'
                            : 'text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {u.ativo ? (
                          <>
                            <UserX className="w-3.5 h-3.5" />
                            <span>Desativar</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Reativar</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">Sua conta</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Bloco 5: Alterar minha senha */}
      {isCloudConnected && (
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Alterar Minha Senha</h2>
              <p className="text-xs text-slate-500">
                Troque sua senha de acesso diretamente aqui ({user?.email})
              </p>
            </div>
          </div>

          <form onSubmit={handleChangeOwnPassword} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="password"
                required
                value={currentPass}
                onChange={(e) => setCurrentPass(e.target.value)}
                placeholder="Senha atual"
                className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
              <input
                type="password"
                required
                minLength={6}
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                placeholder="Nova senha (mín. 6)"
                className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
              <input
                type="password"
                required
                minLength={6}
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                placeholder="Confirmar nova senha"
                className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>

            {passError && (
              <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {passError}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={changingPass}
                className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition"
              >
                {changingPass ? 'Atualizando...' : 'Salvar nova senha'}
              </button>
            </div>
          </form>
        </section>
      )}

      <SvgImportModal open={svgModalOpen} onClose={() => setSvgModalOpen(false)} />
    </div>
  );
}
