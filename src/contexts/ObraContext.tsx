import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEFAULT_ALVENARIA_SETTINGS } from '../modules/alvenaria/engine/calculations';
import { DEFAULT_FLOOR_PLAN } from '../modules/alvenaria/data/defaultFloorPlan';
import {
  buildInitial14Floors,
  createAdvertencia,
  createRetrabalho,
  deleteAdvertencia,
  deleteRetrabalho,
  removePedreiro,
  replicateWallConfigToAllFloors,
  saveAlvenariaSettings,
  saveFloorPlanConfig,
  saveGoogleSheetsWebhookUrl,
  savePedreiro,
  saveWallExecution,
  saveWallExecutionsBatch,
  saveWallTechnicalConfig,
  subscribeObraState,
  updateAdvertenciaResolvida,
  updateRetrabalhoStatus,
  type ObraStateSnapshot,
} from '../services/firebase/obraRepository';
import {
  deleteStoredFile,
  uploadCustomSvgFile,
  uploadObraImage,
} from '../services/firebase/storageService';
import type {
  AdvertenciaRecord,
  AlvenariaSettings,
  FloorPlanConfig,
  Pedreiro,
  RetrabalhoRecord,
  ReworkStatus,
  WallExecution,
  WallTechnicalConfig,
} from '../types/domain';
import { useAuth } from './AuthContext';

export interface ToastNotice {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'error';
}

interface ObraContextValue extends ObraStateSnapshot {
  loading: boolean;
  syncError: string | null;
  toast: ToastNotice | null;
  showToast: (message: string, tone?: ToastNotice['tone']) => void;
  updateSettings: (next: AlvenariaSettings) => Promise<void>;
  updateFloorPlan: (plan: FloorPlanConfig) => Promise<void>;
  resetFloorPlanToDefault: () => Promise<void>;
  updateWallExecution: (
    pavimentoNumero: number,
    wallId: string,
    execution: WallExecution
  ) => Promise<void>;
  updateWallExecutionsBatch: (
    pavimentoNumero: number,
    executionsByWallId: Record<string, WallExecution>
  ) => Promise<void>;
  updateWallConfig: (
    pavimentoNumero: number,
    wallId: string,
    config: WallTechnicalConfig
  ) => Promise<void>;
  replicateWallConfig: (wallId: string, config: WallTechnicalConfig) => Promise<void>;
  upsertPedreiro: (
    data: {
      id?: string;
      nome: string;
      apelido?: string;
      telefone?: string;
      chavePix?: string;
      ativo?: boolean;
      fotoUrl?: string;
      fotoStoragePath?: string;
      createdAt?: string;
    },
    newPhotoFile?: File | null
  ) => Promise<Pedreiro>;
  deletePedreiroById: (pedreiro: Pedreiro) => Promise<void>;
  addRetrabalho: (
    input: {
      pavimentoNumero: number;
      paredeId?: string;
      pedreiroId?: string;
      pedreiroIds?: string[];
      status?: ReworkStatus;
      descricao: string;
      mesReferencia: string;
    },
    photoFile?: File | null
  ) => Promise<void>;
  setRetrabalhoStatus: (id: string, status: ReworkStatus) => Promise<void>;
  removeRetrabalho: (record: RetrabalhoRecord) => Promise<void>;
  addAdvertencia: (
    input: {
      pavimentoNumero: number;
      pedreiroId?: string;
      pedreiroIds: string[];
      resolvido?: boolean;
      descricao: string;
      mesReferencia: string;
    },
    photoFile?: File | null
  ) => Promise<void>;
  setAdvertenciaResolvida: (id: string, resolvido: boolean) => Promise<void>;
  removeAdvertencia: (record: AdvertenciaRecord) => Promise<void>;
  updateGoogleSheetsWebhookUrl: (url: string) => Promise<void>;
}

const ObraContext = createContext<ObraContextValue | null>(null);

export function ObraProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [state, setState] = useState<ObraStateSnapshot>({
    settings: DEFAULT_ALVENARIA_SETTINGS,
    floorPlan: DEFAULT_FLOOR_PLAN,
    floors: buildInitial14Floors(),
    pedreiros: [],
    retrabalhos: [],
    advertencias: [],
    googleSheetsWebhookUrl: '',
  });
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const showToast = useCallback((message: string, tone: ToastNotice['tone'] = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3400);
  }, []);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setSyncError(null);
    const unsub = subscribeObraState(
      (snapshot) => {
        setState(snapshot);
        setLoading(false);
      },
      (err) => {
        setSyncError(err.message);
        setLoading(false);
      }
    );

    return unsub;
  }, [user]);

  const updateSettings = async (next: AlvenariaSettings) => {
    await saveAlvenariaSettings(next);
    showToast('Configurações de alvenaria salvas.');
  };

  const updateFloorPlan = async (plan: FloorPlanConfig) => {
    let enriched = plan;
    if (plan.tipo === 'custom_svg' && plan.svgContent && plan.nomeArquivo) {
      const uploaded = await uploadCustomSvgFile(plan.svgContent, plan.nomeArquivo);
      if (uploaded) {
        enriched = { ...plan, svgStorageUrl: uploaded.url };
      }
    }
    await saveFloorPlanConfig(enriched);
    showToast(`Planta "${plan.nomeArquivo || 'SVG'}" aplicada aos 14 pavimentos.`);
  };

  const resetFloorPlanToDefault = async () => {
    await saveFloorPlanConfig(DEFAULT_FLOOR_PLAN);
    showToast('Planta real NEW LIFE Studios restaurada.');
  };

  const updateWallExecution = async (
    pavimentoNumero: number,
    wallId: string,
    execution: WallExecution
  ) => {
    await saveWallExecution(pavimentoNumero, wallId, execution, user?.nome || user?.email || 'Sistema');
  };

  const updateWallExecutionsBatch = async (
    pavimentoNumero: number,
    executionsByWallId: Record<string, WallExecution>
  ) => {
    const count = Object.keys(executionsByWallId).length;
    if (count === 0) return;
    await saveWallExecutionsBatch(
      pavimentoNumero,
      executionsByWallId,
      user?.nome || user?.email || 'Sistema'
    );
    showToast(`${count} ${count === 1 ? 'parede atualizada' : 'paredes atualizadas'} em lote.`);
  };

  const updateWallConfig = async (
    pavimentoNumero: number,
    wallId: string,
    config: WallTechnicalConfig
  ) => {
    await saveWallTechnicalConfig(pavimentoNumero, wallId, config);
    showToast(`Configuração da parede ${wallId} salva neste pavimento.`);
  };

  const replicateWallConfig = async (wallId: string, config: WallTechnicalConfig) => {
    await replicateWallConfigToAllFloors(wallId, config);
    showToast(`Configuração da parede ${wallId} replicada para todos os 14 pavimentos tipo.`);
  };

  const upsertPedreiro = async (
    data: {
      id?: string;
      nome: string;
      apelido?: string;
      telefone?: string;
      chavePix?: string;
      ativo?: boolean;
      fotoUrl?: string;
      fotoStoragePath?: string;
      createdAt?: string;
    },
    newPhotoFile?: File | null
  ): Promise<Pedreiro> => {
    const tempId = data.id || `ped-${Date.now()}`;
    let fotoUrl = data.fotoUrl || '';
    let fotoStoragePath = data.fotoStoragePath || '';

    if (newPhotoFile) {
      const uploaded = await uploadObraImage(newPhotoFile, 'pedreiros', tempId);
      if (fotoStoragePath && fotoStoragePath !== uploaded.storagePath) {
        await deleteStoredFile(fotoStoragePath);
      }
      fotoUrl = uploaded.url;
      fotoStoragePath = uploaded.storagePath;
    }

    const saved = await savePedreiro({
      ...data,
      id: data.id || tempId,
      ativo: data.ativo ?? true,
      fotoUrl,
      fotoStoragePath,
    });
    showToast(data.id ? 'Cadastro do pedreiro atualizado.' : 'Pedreiro cadastrado com sucesso.');
    return saved;
  };

  const deletePedreiroById = async (pedreiro: Pedreiro) => {
    await removePedreiro(pedreiro.id);
    if (pedreiro.fotoStoragePath) {
      await deleteStoredFile(pedreiro.fotoStoragePath);
    }
    showToast('Pedreiro removido.', 'info');
  };

  const addRetrabalho = async (
    input: {
      pavimentoNumero: number;
      paredeId?: string;
      pedreiroId?: string;
      pedreiroIds?: string[];
      status?: ReworkStatus;
      descricao: string;
      mesReferencia: string;
    },
    photoFile?: File | null
  ) => {
    const cleanPedreiroIds = Array.from(
      new Set(
        (input.pedreiroIds && input.pedreiroIds.length > 0
          ? input.pedreiroIds
          : input.pedreiroId
            ? [input.pedreiroId]
            : []
        )
          .map((id) => id.trim())
          .filter(Boolean)
      )
    );

    let fotoUrl = '';
    let fotoStoragePath = '';
    let fotoId: string | undefined;
    if (photoFile) {
      const uploaded = await uploadObraImage(
        photoFile,
        'retrabalhos',
        `pav${input.pavimentoNumero}`
      );
      fotoUrl = uploaded.url;
      fotoStoragePath = uploaded.storagePath;
      fotoId = uploaded.fotoId;
    }

    await createRetrabalho({
      servico: 'alvenaria',
      pavimentoNumero: input.pavimentoNumero,
      paredeId: input.paredeId,
      pedreiroId: cleanPedreiroIds[0] || undefined,
      pedreiroIds: cleanPedreiroIds.length > 0 ? cleanPedreiroIds : undefined,
      status: input.status ?? 'pendente',
      descricao: input.descricao.trim(),
      mesReferencia: input.mesReferencia,
      fotoUrl,
      fotoId,
      fotoStoragePath,
      criadoPor: user?.nome || user?.email || '',
    });
    showToast(`Retrabalho registrado no Pav. Tipo ${String(input.pavimentoNumero).padStart(2, '0')}.`);
  };

  const setRetrabalhoStatus = async (id: string, status: ReworkStatus) => {
    await updateRetrabalhoStatus(id, status);
    const labels: Record<ReworkStatus, string> = {
      pendente: 'Retrabalho marcado como Pendente.',
      deixado_para_tras: 'Retrabalho marcado como Deixado para trás.',
      concluido: 'Retrabalho marcado como Resolvido.',
    };
    showToast(labels[status], status === 'concluido' ? 'success' : 'info');
  };

  const removeRetrabalho = async (record: RetrabalhoRecord) => {
    await deleteRetrabalho(record.id);
    if (record.fotoStoragePath || record.fotoId) {
      await deleteStoredFile(record.fotoStoragePath, record.fotoId);
    }
    showToast('Retrabalho removido.', 'info');
  };

  const addAdvertencia = async (
    input: {
      pavimentoNumero: number;
      pedreiroId?: string;
      pedreiroIds: string[];
      resolvido?: boolean;
      descricao: string;
      mesReferencia: string;
    },
    photoFile?: File | null
  ) => {
    const cleanPedreiroIds = Array.from(
      new Set(
        (input.pedreiroIds.length > 0
          ? input.pedreiroIds
          : input.pedreiroId
            ? [input.pedreiroId]
            : []
        )
          .map((id) => id.trim())
          .filter(Boolean)
      )
    );
    if (cleanPedreiroIds.length === 0) {
      throw new Error('Selecione ao menos um pedreiro para a advertência.');
    }

    let fotoUrl = '';
    let fotoStoragePath = '';
    let fotoId: string | undefined;
    if (photoFile) {
      const uploaded = await uploadObraImage(
        photoFile,
        'advertencias',
        `${cleanPedreiroIds[0]}-pav${input.pavimentoNumero}`
      );
      fotoUrl = uploaded.url;
      fotoStoragePath = uploaded.storagePath;
      fotoId = uploaded.fotoId;
    }

    await createAdvertencia({
      servico: 'alvenaria',
      pavimentoNumero: input.pavimentoNumero,
      pedreiroId: cleanPedreiroIds[0],
      pedreiroIds: cleanPedreiroIds,
      resolvido: Boolean(input.resolvido),
      descricao: input.descricao.trim(),
      mesReferencia: input.mesReferencia,
      fotoUrl,
      fotoId,
      fotoStoragePath,
      criadoPor: user?.nome || user?.email || '',
    });
    showToast(
      cleanPedreiroIds.length > 1
        ? `Advertência registrada para ${cleanPedreiroIds.length} pedreiros.`
        : 'Advertência registrada e vinculada ao pedreiro.'
    );
  };

  const setAdvertenciaResolvida = async (id: string, resolvido: boolean) => {
    await updateAdvertenciaResolvida(id, resolvido);
    showToast(
      resolvido ? 'Advertência marcada como Resolvida.' : 'Advertência reaberta como Pendente.',
      resolvido ? 'success' : 'info'
    );
  };

  const removeAdvertencia = async (record: AdvertenciaRecord) => {
    await deleteAdvertencia(record.id);
    if (record.fotoStoragePath || record.fotoId) {
      await deleteStoredFile(record.fotoStoragePath, record.fotoId);
    }
    showToast('Advertência removida.', 'info');
  };

  const updateGoogleSheetsWebhookUrl = async (url: string) => {
    await saveGoogleSheetsWebhookUrl(url);
    showToast('URL do Google Planilhas salva.');
  };

  return (
    <ObraContext.Provider
      value={{
        ...state,
        loading,
        syncError,
        toast,
        showToast,
        updateSettings,
        updateFloorPlan,
        resetFloorPlanToDefault,
        updateWallExecution,
        updateWallExecutionsBatch,
        updateWallConfig,
        replicateWallConfig,
        upsertPedreiro,
        deletePedreiroById,
        addRetrabalho,
        setRetrabalhoStatus,
        removeRetrabalho,
        addAdvertencia,
        setAdvertenciaResolvida,
        removeAdvertencia,
        updateGoogleSheetsWebhookUrl,
      }}
    >
      {children}
    </ObraContext.Provider>
  );
}

export function useObra(): ObraContextValue {
  const ctx = useContext(ObraContext);
  if (!ctx) {
    throw new Error('useObra deve ser utilizado dentro de ObraProvider.');
  }
  return ctx;
}
