import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_ALVENARIA_SETTINGS,
  TOTAL_PAVIMENTOS_TIPO,
  getCurrentMonthKey,
} from '../../modules/alvenaria/engine/calculations';
import { DEFAULT_FLOOR_PLAN } from '../../modules/alvenaria/data/defaultFloorPlan';
import type {
  AdvertenciaRecord,
  AlvenariaSettings,
  FloorData,
  FloorPlanConfig,
  Pedreiro,
  RetrabalhoRecord,
  ReworkStatus,
  WallExecution,
  WallTechnicalConfig,
} from '../../types/domain';
import { DEFAULT_OBRA_ID, firebaseDb, isFirebaseConfigured } from './config';

export interface ObraStateSnapshot {
  settings: AlvenariaSettings;
  floorPlan: FloorPlanConfig;
  floors: FloorData[];
  pedreiros: Pedreiro[];
  retrabalhos: RetrabalhoRecord[];
  advertencias: AdvertenciaRecord[];
  googleSheetsWebhookUrl: string;
}

const DEMO_STORE_KEY = 'obrapulse_demo_obra_v3_newlife';

/** Remove recursivamente chaves com valor `undefined` para compatibilidade estrita com Cloud Firestore */
function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        clean[k] = stripUndefinedDeep(v);
      }
    }
    return clean as T;
  }
  return value;
}

export function buildInitial14Floors(): FloorData[] {
  return Array.from({ length: TOTAL_PAVIMENTOS_TIPO }, (_, idx) => {
    const numero = idx + 1;
    return {
      id: `pav-${String(numero).padStart(2, '0')}`,
      numero,
      nome: `Pavimento Tipo ${String(numero).padStart(2, '0')}`,
      wallsConfig: {},
      alvenariaMedicoes: {},
    };
  });
}

function buildDemoSeedState(): ObraStateSnapshot {
  const mesAtual = getCurrentMonthKey();
  const [anoStr, mesStr] = mesAtual.split('-');
  const prevDate = new Date(Number(anoStr), Number(mesStr) - 2, 1);
  const mesAnterior = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

  const pedreiros: Pedreiro[] = [
    {
      id: 'ped-joao',
      nome: 'João da Silva',
      apelido: 'Elevação / Geral',
      telefone: '',
      ativo: true,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'ped-carlos',
      nome: 'Carlos Ferreira',
      apelido: '1ª Fiada',
      telefone: '',
      ativo: true,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'ped-antonio',
      nome: 'Antônio Oliveira',
      apelido: 'Alvenaria',
      telefone: '',
      ativo: true,
      createdAt: new Date().toISOString(),
    },
  ];

  const floors = buildInitial14Floors();

  // Exemplo inicial usando IDs reais do DWG NEW LIFE Studios (P-001 .. P-100):
  // - Pav. 01: paredes com 1ª fiada + levantamento (incluindo paredes com vãos de portas na 1ª fiada)
  const pav1Ambos = ['P-005', 'P-006', 'P-008', 'P-009', 'P-010', 'P-012', 'P-019', 'P-024'];
  pav1Ambos.forEach((wallId, idx) => {
    floors[0].alvenariaMedicoes[wallId] = {
      status: 'finalizado',
      mesExecucao: idx < 4 ? mesAnterior : mesAtual,
      pedreiroElevacaoId: idx % 2 === 0 ? 'ped-joao' : 'ped-antonio',
      primeiraFiadaStatus: 'finalizado',
      mesExecucaoPrimeiraFiada: mesAnterior,
      pedreiroPrimeiraFiadaId: 'ped-carlos',
      tipoPrimeiraFiadaId: 'tijolo-em-pe',
      updatedAt: new Date().toISOString(),
    };
  });

  // Levantamento finalizado SEM 1ª fiada (sem desconto de 1ª fiada e sem faixa laranja no 3D)
  ['P-001', 'P-013', 'P-014'].forEach((wallId) => {
    floors[0].alvenariaMedicoes[wallId] = {
      status: 'finalizado',
      mesExecucao: mesAtual,
      pedreiroElevacaoId: 'ped-joao',
      primeiraFiadaStatus: 'nao_iniciado',
      mesExecucaoPrimeiraFiada: mesAtual,
      pedreiroPrimeiraFiadaId: '',
      updatedAt: new Date().toISOString(),
    };
  });

  // Somente 1ª fiada concluída no Pav. 01 e Pav. 02 (aparece em LARANJA com vãos das portas na planta e no 3D!)
  ['P-015', 'P-018', 'P-020', 'P-021', 'P-025', 'P-026'].forEach((wallId) => {
    floors[0].alvenariaMedicoes[wallId] = {
      status: 'nao_iniciado',
      mesExecucao: mesAtual,
      pedreiroElevacaoId: '',
      primeiraFiadaStatus: 'finalizado',
      mesExecucaoPrimeiraFiada: mesAtual,
      pedreiroPrimeiraFiadaId: 'ped-carlos',
      tipoPrimeiraFiadaId: 'tijolo-em-pe',
      updatedAt: new Date().toISOString(),
    };
  });

  const pav2PrimeiraFiada = ['P-005', 'P-008', 'P-009', 'P-012', 'P-019', 'P-020', 'P-021', 'P-027'];
  pav2PrimeiraFiada.forEach((wallId) => {
    floors[1].alvenariaMedicoes[wallId] = {
      status: 'nao_iniciado',
      mesExecucao: mesAtual,
      pedreiroElevacaoId: '',
      primeiraFiadaStatus: 'finalizado',
      mesExecucaoPrimeiraFiada: mesAtual,
      pedreiroPrimeiraFiadaId: 'ped-carlos',
      tipoPrimeiraFiadaId: 'tijolo-em-pe',
      updatedAt: new Date().toISOString(),
    };
  });

  const retrabalhos: RetrabalhoRecord[] = [
    {
      id: 'ret-demo-1',
      servico: 'alvenaria',
      pavimentoNumero: 1,
      paredeId: 'P-012',
      pedreiroId: 'ped-antonio',
      status: 'pendente',
      descricao: 'Ajuste de prumo na parede de divisa interna (Tijolo 9 cm sob cubeta Atex). Aguardando correção.',
      mesReferencia: mesAtual,
      criadoEm: new Date().toISOString(),
      criadoPor: 'Administrador da Obra',
    },
    {
      id: 'ret-demo-2',
      servico: 'alvenaria',
      pavimentoNumero: 1,
      paredeId: 'P-008',
      pedreiroId: 'ped-joao',
      status: 'deixado_para_tras',
      descricao: 'Abertura de vão fora do esquadro deixada para trás ao subir para o Pavimento Tipo 02.',
      mesReferencia: mesAtual,
      criadoEm: new Date().toISOString(),
      criadoPor: 'Administrador da Obra',
    },
  ];

  const advertencias: AdvertenciaRecord[] = [
    {
      id: 'adv-demo-1',
      servico: 'alvenaria',
      pavimentoNumero: 1,
      pedreiroId: 'ped-antonio',
      descricao: 'Junta vertical sem preenchimento completo junto ao encontro com pilar P10.',
      mesReferencia: mesAtual,
      criadoEm: new Date().toISOString(),
      criadoPor: 'Administrador da Obra',
    },
  ];

  return {
    settings: DEFAULT_ALVENARIA_SETTINGS,
    floorPlan: DEFAULT_FLOOR_PLAN,
    floors,
    pedreiros,
    retrabalhos,
    advertencias,
    googleSheetsWebhookUrl: '',
  };
}

// Estado local reativo para o Modo Demonstração (quando .env Firebase não está configurado)
const demoListeners = new Set<(state: ObraStateSnapshot) => void>();

function loadDemoState(): ObraStateSnapshot {
  try {
    const raw = localStorage.getItem(DEMO_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ObraStateSnapshot;
      if (parsed && parsed.settings && Array.isArray(parsed.floors) && parsed.floors.length === TOTAL_PAVIMENTOS_TIPO) {
        return parsed;
      }
    }
  } catch {
    // fallback to seed
  }
  const seed = buildDemoSeedState();
  saveDemoState(seed);
  return seed;
}

function saveDemoState(next: ObraStateSnapshot): void {
  try {
    localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(next));
  } catch {
    // quota fallback silencioso
  }
  demoListeners.forEach((cb) => cb(next));
}

function updateDemoState(updater: (prev: ObraStateSnapshot) => ObraStateSnapshot): void {
  const prev = loadDemoState();
  const next = updater(prev);
  saveDemoState(next);
}

/**
 * Assina todos os dados da obra em tempo real (Firestore onSnapshot ou fallback local reativo).
 */
export function subscribeObraState(
  onUpdate: (state: ObraStateSnapshot) => void,
  onError?: (err: Error) => void
): () => void {
  if (isFirebaseConfigured && firebaseDb) {
    const db = firebaseDb;
    const state: ObraStateSnapshot = {
      settings: DEFAULT_ALVENARIA_SETTINGS,
      floorPlan: DEFAULT_FLOOR_PLAN,
      floors: buildInitial14Floors(),
      pedreiros: [],
      retrabalhos: [],
      advertencias: [],
      googleSheetsWebhookUrl: '',
    };

    const emit = () => onUpdate({ ...state, floors: [...state.floors] });

    const unsubs: Array<() => void> = [];

    // 1. Configurações de Alvenaria
    unsubs.push(
      onSnapshot(
        doc(db, 'obras', DEFAULT_OBRA_ID, 'servicos', 'alvenaria'),
        (snap) => {
          if (snap.exists()) {
            state.settings = {
              ...DEFAULT_ALVENARIA_SETTINGS,
              ...(snap.data() as Partial<AlvenariaSettings>),
            };
          } else {
            state.settings = DEFAULT_ALVENARIA_SETTINGS;
          }
          emit();
        },
        (err) => onError?.(err)
      )
    );

    // 2. Documento principal da obra (Planta SVG ativa + Webhook Google Planilhas)
    unsubs.push(
      onSnapshot(
        doc(db, 'obras', DEFAULT_OBRA_ID),
        (snap) => {
          const data = snap.data() as
            | { plantaAtiva?: FloorPlanConfig; googleSheetsWebhookUrl?: string }
            | undefined;
          // Sempre utiliza a planta padrão atualizada do bundle (com DWG 1ª fiada + vãos de portas)
          // quando não houver SVG customizado importado pelo usuário
          state.floorPlan =
            data?.plantaAtiva?.tipo === 'custom_svg'
              ? data.plantaAtiva
              : DEFAULT_FLOOR_PLAN;
          state.googleSheetsWebhookUrl = data?.googleSheetsWebhookUrl ?? '';
          emit();
        },
        (err) => onError?.(err)
      )
    );

    // 3. 14 Pavimentos Tipo
    unsubs.push(
      onSnapshot(
        collection(db, 'obras', DEFAULT_OBRA_ID, 'pavimentos'),
        (snap) => {
          const baseFloors = buildInitial14Floors();
          const mapById = new Map(baseFloors.map((f) => [f.id, f]));
          snap.docs.forEach((d) => {
            const raw = d.data() as Partial<FloorData>;
            const existing = mapById.get(d.id);
            if (existing) {
              mapById.set(d.id, {
                ...existing,
                ...raw,
                id: d.id,
                wallsConfig: raw.wallsConfig ?? {},
                alvenariaMedicoes: raw.alvenariaMedicoes ?? {},
              });
            }
          });
          state.floors = Array.from(mapById.values()).sort((a, b) => a.numero - b.numero);
          emit();
        },
        (err) => onError?.(err)
      )
    );

    // 4. Pedreiros
    unsubs.push(
      onSnapshot(
        collection(db, 'obras', DEFAULT_OBRA_ID, 'pedreiros'),
        (snap) => {
          state.pedreiros = snap.docs
            .map((d) => ({ ...(d.data() as Pedreiro), id: d.id }))
            .sort((a, b) => a.nome.localeCompare(b.nome));
          emit();
        },
        (err) => onError?.(err)
      )
    );

    // 5. Retrabalhos
    unsubs.push(
      onSnapshot(
        collection(db, 'obras', DEFAULT_OBRA_ID, 'retrabalhos'),
        (snap) => {
          state.retrabalhos = snap.docs
            .map((d) => ({ ...(d.data() as RetrabalhoRecord), id: d.id }))
            .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
          emit();
        },
        (err) => onError?.(err)
      )
    );

    // 6. Advertências
    unsubs.push(
      onSnapshot(
        collection(db, 'obras', DEFAULT_OBRA_ID, 'advertencias'),
        (snap) => {
          state.advertencias = snap.docs
            .map((d) => ({ ...(d.data() as AdvertenciaRecord), id: d.id }))
            .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
          emit();
        },
        (err) => onError?.(err)
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }

  // Modo Local / Demonstração
  demoListeners.add(onUpdate);
  onUpdate(loadDemoState());
  return () => {
    demoListeners.delete(onUpdate);
  };
}

export async function saveAlvenariaSettings(settings: AlvenariaSettings): Promise<void> {
  const payload: AlvenariaSettings = {
    ...settings,
    updatedAt: new Date().toISOString(),
  };

  if (isFirebaseConfigured && firebaseDb) {
    await setDoc(
      doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'servicos', 'alvenaria'),
      stripUndefinedDeep(payload),
      { merge: true }
    );
    return;
  }

  updateDemoState((prev) => ({ ...prev, settings: payload }));
}

export async function saveFloorPlanConfig(plan: FloorPlanConfig): Promise<void> {
  const payload: FloorPlanConfig = {
    ...plan,
    updatedAt: new Date().toISOString(),
  };

  if (isFirebaseConfigured && firebaseDb) {
    await setDoc(
      doc(firebaseDb, 'obras', DEFAULT_OBRA_ID),
      stripUndefinedDeep({
        nome: 'NEW LIFE Studios — 14 Pavimentos Tipo',
        totalPavimentos: TOTAL_PAVIMENTOS_TIPO,
        studiosPorPavimento: 7,
        servicosAtivos: ['alvenaria'],
        plantaAtiva: payload,
      }),
      { merge: true }
    );
    return;
  }

  updateDemoState((prev) => ({ ...prev, floorPlan: payload }));
}

export async function saveWallExecution(
  pavimentoNumero: number,
  wallId: string,
  execution: WallExecution,
  updatedBy: string
): Promise<void> {
  await saveWallExecutionsBatch(pavimentoNumero, { [wallId]: execution }, updatedBy);
}

export async function saveWallExecutionsBatch(
  pavimentoNumero: number,
  executionsByWallId: Record<string, WallExecution>,
  updatedBy: string
): Promise<void> {
  const entries = Object.entries(executionsByWallId);
  if (entries.length === 0) return;

  const floorId = `pav-${String(pavimentoNumero).padStart(2, '0')}`;
  const now = new Date().toISOString();
  const stamped: Record<string, WallExecution> = {};
  for (const [wallId, execution] of entries) {
    stamped[wallId] = {
      ...execution,
      updatedAt: now,
      updatedBy,
    };
  }

  if (isFirebaseConfigured && firebaseDb) {
    const floorRef = doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'pavimentos', floorId);
    await setDoc(
      floorRef,
      stripUndefinedDeep({
        numero: pavimentoNumero,
        nome: `Pavimento Tipo ${String(pavimentoNumero).padStart(2, '0')}`,
        alvenariaMedicoes: stamped,
      }),
      { merge: true }
    );
    return;
  }

  updateDemoState((prev) => ({
    ...prev,
    floors: prev.floors.map((f) =>
      f.numero === pavimentoNumero
        ? {
            ...f,
            alvenariaMedicoes: {
              ...f.alvenariaMedicoes,
              ...stamped,
            },
          }
        : f
    ),
  }));
}

export async function saveWallTechnicalConfig(
  pavimentoNumero: number,
  wallId: string,
  config: WallTechnicalConfig
): Promise<void> {
  const floorId = `pav-${String(pavimentoNumero).padStart(2, '0')}`;

  if (isFirebaseConfigured && firebaseDb) {
    const floorRef = doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'pavimentos', floorId);
    await setDoc(
      floorRef,
      stripUndefinedDeep({
        numero: pavimentoNumero,
        nome: `Pavimento Tipo ${String(pavimentoNumero).padStart(2, '0')}`,
        wallsConfig: {
          [wallId]: config,
        },
      }),
      { merge: true }
    );
    return;
  }

  updateDemoState((prev) => ({
    ...prev,
    floors: prev.floors.map((f) =>
      f.numero === pavimentoNumero
        ? {
            ...f,
            wallsConfig: {
              ...f.wallsConfig,
              [wallId]: config,
            },
          }
        : f
    ),
  }));
}

/**
 * Replica automaticamente a configuração técnica da parede (comprimento, viga,
 * tipo de primeira fiada, desconto de vãos e nervura de cubeta) para a mesma parede
 * em TODOS os 14 pavimentos tipo em uma única transação em lote (batch),
 * preservando integralmente os status de execução e pedreiros de cada andar.
 */
export async function replicateWallConfigToAllFloors(
  wallId: string,
  config: WallTechnicalConfig
): Promise<void> {
  if (isFirebaseConfigured && firebaseDb) {
    const batch = writeBatch(firebaseDb);
    for (let num = 1; num <= TOTAL_PAVIMENTOS_TIPO; num += 1) {
      const floorId = `pav-${String(num).padStart(2, '0')}`;
      const floorRef = doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'pavimentos', floorId);
      batch.set(
        floorRef,
        stripUndefinedDeep({
          numero: num,
          nome: `Pavimento Tipo ${String(num).padStart(2, '0')}`,
          wallsConfig: {
            [wallId]: config,
          },
        }),
        { merge: true }
      );
    }
    await batch.commit();
    return;
  }

  updateDemoState((prev) => ({
    ...prev,
    floors: prev.floors.map((f) => ({
      ...f,
      wallsConfig: {
        ...f.wallsConfig,
        [wallId]: { ...config },
      },
    })),
  }));
}

export async function savePedreiro(
  pedreiro: Omit<Pedreiro, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
): Promise<Pedreiro> {
  const id = pedreiro.id || `ped-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const payload: Pedreiro = {
    id,
    nome: pedreiro.nome.trim(),
    apelido: pedreiro.apelido?.trim() || '',
    telefone: pedreiro.telefone?.trim() || '',
    chavePix: pedreiro.chavePix?.trim() || '',
    fotoUrl: pedreiro.fotoUrl || '',
    fotoStoragePath: pedreiro.fotoStoragePath || '',
    ativo: pedreiro.ativo ?? true,
    createdAt: pedreiro.createdAt || new Date().toISOString(),
  };

  if (isFirebaseConfigured && firebaseDb) {
    await setDoc(doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'pedreiros', id), payload, {
      merge: true,
    });
    return payload;
  }

  updateDemoState((prev) => {
    const exists = prev.pedreiros.some((p) => p.id === id);
    return {
      ...prev,
      pedreiros: exists
        ? prev.pedreiros.map((p) => (p.id === id ? payload : p))
        : [...prev.pedreiros, payload].sort((a, b) => a.nome.localeCompare(b.nome)),
    };
  });
  return payload;
}

export async function removePedreiro(pedreiroId: string): Promise<void> {
  if (isFirebaseConfigured && firebaseDb) {
    await deleteDoc(doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'pedreiros', pedreiroId));
    return;
  }

  updateDemoState((prev) => ({
    ...prev,
    pedreiros: prev.pedreiros.filter((p) => p.id !== pedreiroId),
  }));
}

export async function createRetrabalho(
  record: Omit<RetrabalhoRecord, 'id' | 'criadoEm'>
): Promise<RetrabalhoRecord> {
  const id = `ret-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const payload: RetrabalhoRecord = {
    ...record,
    id,
    criadoEm: new Date().toISOString(),
  };

  if (isFirebaseConfigured && firebaseDb) {
    await setDoc(
      doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'retrabalhos', id),
      stripUndefinedDeep(payload)
    );
    return payload;
  }

  updateDemoState((prev) => ({
    ...prev,
    retrabalhos: [payload, ...prev.retrabalhos],
  }));
  return payload;
}

export async function updateRetrabalhoStatus(
  id: string,
  status: ReworkStatus
): Promise<void> {
  if (isFirebaseConfigured && firebaseDb) {
    await updateDoc(doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'retrabalhos', id), {
      status,
    });
    return;
  }

  updateDemoState((prev) => ({
    ...prev,
    retrabalhos: prev.retrabalhos.map((r) => (r.id === id ? { ...r, status } : r)),
  }));
}

export async function deleteRetrabalho(id: string): Promise<void> {
  if (isFirebaseConfigured && firebaseDb) {
    await deleteDoc(doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'retrabalhos', id));
    return;
  }
  updateDemoState((prev) => ({
    ...prev,
    retrabalhos: prev.retrabalhos.filter((r) => r.id !== id),
  }));
}

export async function createAdvertencia(
  record: Omit<AdvertenciaRecord, 'id' | 'criadoEm'>
): Promise<AdvertenciaRecord> {
  const id = `adv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const payload: AdvertenciaRecord = {
    ...record,
    id,
    criadoEm: new Date().toISOString(),
  };

  if (isFirebaseConfigured && firebaseDb) {
    await setDoc(
      doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'advertencias', id),
      stripUndefinedDeep(payload)
    );
    return payload;
  }

  updateDemoState((prev) => ({
    ...prev,
    advertencias: [payload, ...prev.advertencias],
  }));
  return payload;
}

export async function updateAdvertenciaResolvida(
  id: string,
  resolvido: boolean
): Promise<void> {
  if (isFirebaseConfigured && firebaseDb) {
    await updateDoc(doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'advertencias', id), {
      resolvido,
    });
    return;
  }

  updateDemoState((prev) => ({
    ...prev,
    advertencias: prev.advertencias.map((a) => (a.id === id ? { ...a, resolvido } : a)),
  }));
}

export async function deleteAdvertencia(id: string): Promise<void> {
  if (isFirebaseConfigured && firebaseDb) {
    await deleteDoc(doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'advertencias', id));
    return;
  }
  updateDemoState((prev) => ({
    ...prev,
    advertencias: prev.advertencias.filter((a) => a.id !== id),
  }));
}

export async function saveGoogleSheetsWebhookUrl(url: string): Promise<void> {
  const cleanUrl = url.trim();
  if (isFirebaseConfigured && firebaseDb) {
    await setDoc(
      doc(firebaseDb, 'obras', DEFAULT_OBRA_ID),
      { googleSheetsWebhookUrl: cleanUrl },
      { merge: true }
    );
    return;
  }

  updateDemoState((prev) => ({ ...prev, googleSheetsWebhookUrl: cleanUrl }));
}

export async function updateObraField(
  floorNumber: number,
  patch: Record<string, unknown>
): Promise<void> {
  if (!isFirebaseConfigured || !firebaseDb) return;
  const floorId = `pav-${String(floorNumber).padStart(2, '0')}`;
  await updateDoc(doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'pavimentos', floorId), patch);
}
