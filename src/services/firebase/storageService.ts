import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import {
  DEFAULT_OBRA_ID,
  firebaseDb,
  firebaseStorage,
  isFirebaseConfigured,
} from './config';

export interface UploadedFileResult {
  url: string;
  storagePath: string;
  /** Preenchido quando a foto é salva sob demanda na subcoleção obras/{obraId}/fotos/{fotoId} */
  fotoId?: string;
}

const USE_FIREBASE_STORAGE_BUCKET =
  String(import.meta.env.VITE_USE_FIREBASE_STORAGE || '').toLowerCase() === 'true';

let storageBucketUnavailable = !USE_FIREBASE_STORAGE_BUCKET;

/** Cache em memória para evitar releituras repetidas da mesma foto durante a sessão */
const photoMemoryCache = new Map<string, string>();
const inFlightFetches = new Map<string, Promise<string | null>>();

/**
 * Redimensiona e comprime uma imagem no navegador para JPEG leve,
 * mantendo excelente nitidez para tablet/celular e PDFs com tamanho reduzido (~90-160 KB).
 */
async function compressImageToJpeg(
  file: File,
  maxDimension: number,
  initialQuality = 0.78,
  maxDataUrlChars = 210000
): Promise<{ dataUrl: string; blob: Blob }> {
  const img = await loadImageFromFile(file);

  let dim = maxDimension;
  let quality = initialQuality;
  let dataUrl = '';

  for (let attempt = 0; attempt < 5; attempt += 1) {
    let { width, height } = img;
    if (width > dim || height > dim) {
      if (width >= height) {
        height = Math.max(1, Math.round((height * dim) / width));
        width = dim;
      } else {
        width = Math.max(1, Math.round((width * dim) / height));
        height = dim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Não foi possível processar a imagem no navegador.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= maxDataUrlChars) {
      break;
    }

    quality = Math.max(0.45, quality - 0.12);
    dim = Math.round(dim * 0.78);
  }

  const blob = dataUrlToBlob(dataUrl);
  return { dataUrl, blob };
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou não suportado.'));
      img.onload = () => resolve(img);
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Storage upload timeout')), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function uploadObraImage(
  file: File,
  folder: 'pedreiros' | 'retrabalhos' | 'advertencias',
  entityId: string
): Promise<UploadedFileResult> {
  const fileName = `${entityId}-${Date.now()}.jpg`;
  const storagePath = `obras/${DEFAULT_OBRA_ID}/fotos/${folder}/${fileName}`;

  // 1. Se Firebase Storage dedicado estiver explicitamente habilitado, envia para o bucket
  if (isFirebaseConfigured && firebaseStorage && !storageBucketUnavailable) {
    try {
      const maxDim = folder === 'pedreiros' ? 480 : 1200;
      const { blob } = await compressImageToJpeg(file, maxDim, 0.82, 2_000_000);
      const storageRef = ref(firebaseStorage, storagePath);
      await withTimeout(uploadBytes(storageRef, blob, { contentType: 'image/jpeg' }), 4500);
      const url = await withTimeout(getDownloadURL(storageRef), 4500);
      return { url, storagePath };
    } catch {
      storageBucketUnavailable = true;
    }
  }

  // 2. Para Retrabalhos e Advertências no Cloud Firestore:
  // Salva a foto em subcoleção dedicada `obras/{obraId}/fotos/{fotoId}` (carregamento sob demanda!),
  // mantendo a lista principal ultraleve mesmo com milhares de fotos no plano gratuito Spark.
  if (isFirebaseConfigured && firebaseDb && folder !== 'pedreiros') {
    const { dataUrl } = await compressImageToJpeg(file, 840, 0.74, 200000);
    const fotoId = `foto-${folder.slice(0, 3)}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    await setDoc(doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'fotos', fotoId), {
      id: fotoId,
      folder,
      dataUrl,
      criadoEm: new Date().toISOString(),
    });

    photoMemoryCache.set(fotoId, dataUrl);
    return { url: '', storagePath: '', fotoId };
  }

  // 3. Fotos de perfil de pedreiros (pequenas, ~15-25 KB) ou Modo Local Demo
  const targetDim = folder === 'pedreiros' ? 280 : 800;
  const { dataUrl } = await compressImageToJpeg(file, targetDim, 0.74, 180000);

  if (isFirebaseConfigured) {
    return { url: dataUrl, storagePath: `inline://${storagePath}` };
  }

  return { url: dataUrl, storagePath: `local://${storagePath}` };
}

/**
 * Resolve uma foto de retrabalho/advertência sob demanda:
 * - Se já houver `fotoUrl` direta (Storage URL ou inline legado), retorna imediatamente;
 * - Se houver `fotoId`, busca no cache em memória ou carrega da subcoleção `obras/principal/fotos/{fotoId}`
 *   (também aproveitando o cache offline IndexedDB do Firestore).
 */
export async function resolveObraPhotoUrl(
  fotoUrl?: string,
  fotoId?: string
): Promise<string | null> {
  if (fotoUrl && fotoUrl.trim()) {
    return fotoUrl;
  }
  if (!fotoId) {
    return null;
  }

  const cached = photoMemoryCache.get(fotoId);
  if (cached) {
    return cached;
  }

  const pending = inFlightFetches.get(fotoId);
  if (pending) {
    return pending;
  }

  if (!isFirebaseConfigured || !firebaseDb) {
    return null;
  }

  const db = firebaseDb;
  const promise = (async () => {
    try {
      const snap = await getDoc(doc(db, 'obras', DEFAULT_OBRA_ID, 'fotos', fotoId));
      if (!snap.exists()) return null;
      const data = snap.data() as { dataUrl?: string };
      if (data.dataUrl) {
        photoMemoryCache.set(fotoId, data.dataUrl);
        return data.dataUrl;
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlightFetches.delete(fotoId);
    }
  })();

  inFlightFetches.set(fotoId, promise);
  return promise;
}

export function hasAttachedPhoto(record: { fotoUrl?: string; fotoId?: string }): boolean {
  return Boolean((record.fotoUrl && record.fotoUrl.trim()) || (record.fotoId && record.fotoId.trim()));
}

export async function uploadCustomSvgFile(
  svgContent: string,
  fileName: string
): Promise<UploadedFileResult | null> {
  if (!isFirebaseConfigured || !firebaseStorage || storageBucketUnavailable) {
    return null;
  }
  try {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `obras/${DEFAULT_OBRA_ID}/plantas/${Date.now()}-${safeName}`;
    const storageRef = ref(firebaseStorage, storagePath);
    const blob = new Blob([svgContent], { type: 'image/svg+xml' });
    await withTimeout(uploadBytes(storageRef, blob, { contentType: 'image/svg+xml' }), 4500);
    const url = await withTimeout(getDownloadURL(storageRef), 4500);
    return { url, storagePath };
  } catch {
    storageBucketUnavailable = true;
    return null;
  }
}

export async function deleteStoredFile(storagePath?: string, fotoId?: string): Promise<void> {
  if (fotoId) {
    photoMemoryCache.delete(fotoId);
    if (isFirebaseConfigured && firebaseDb) {
      try {
        await deleteDoc(doc(firebaseDb, 'obras', DEFAULT_OBRA_ID, 'fotos', fotoId));
      } catch {
        // Documento de foto já removido
      }
    }
  }

  if (
    !storagePath ||
    storagePath.startsWith('local://') ||
    storagePath.startsWith('inline://') ||
    storageBucketUnavailable
  ) {
    return;
  }
  if (!isFirebaseConfigured || !firebaseStorage) return;
  try {
    await deleteObject(ref(firebaseStorage, storagePath));
  } catch {
    // Arquivo já removido ou inexistente no Storage
  }
}
