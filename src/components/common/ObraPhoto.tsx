import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { resolveObraPhotoUrl } from '../../services/firebase/storageService';

interface ObraPhotoProps {
  fotoUrl?: string;
  fotoId?: string;
  alt: string;
  className?: string;
  onClickResolved?: (resolvedUrl: string) => void;
}

/**
 * Componente de imagem com carregamento sob demanda (IntersectionObserver + cache local):
 * só baixa a foto da subcoleção `obras/principal/fotos/{fotoId}` quando o card entra na tela,
 * permitindo armazenar milhares de fotos sem deixar a abertura do aplicativo lenta no 4G.
 */
export function ObraPhoto({
  fotoUrl,
  fotoId,
  alt,
  className = 'w-16 h-16 rounded-xl',
  onClickResolved,
}: ObraPhotoProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(fotoUrl || null);
  const [inView, setInView] = useState(Boolean(fotoUrl));
  const [loading, setLoading] = useState(!fotoUrl && Boolean(fotoId));

  useEffect(() => {
    if (fotoUrl) {
      setResolvedSrc(fotoUrl);
      setLoading(false);
      return;
    }
    setResolvedSrc(null);
    if (!fotoId) {
      setLoading(false);
      return;
    }

    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '140px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [fotoUrl, fotoId]);

  useEffect(() => {
    if (!inView || resolvedSrc || !fotoId) return;
    let active = true;
    setLoading(true);
    resolveObraPhotoUrl(fotoUrl, fotoId).then((src) => {
      if (!active) return;
      setResolvedSrc(src);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [inView, resolvedSrc, fotoUrl, fotoId]);

  const content = resolvedSrc ? (
    <img src={resolvedSrc} alt={alt} className="w-full h-full object-cover" />
  ) : (
    <div
      className={`w-full h-full flex items-center justify-center bg-slate-100 text-slate-400 ${
        loading ? 'animate-pulse' : ''
      }`}
    >
      <ImageIcon className="w-4 h-4" />
    </div>
  );

  if (onClickResolved && resolvedSrc) {
    return (
      <div ref={hostRef} className={`${className} overflow-hidden shrink-0`}>
        <button
          type="button"
          onClick={() => onClickResolved(resolvedSrc)}
          className="w-full h-full block hover:opacity-90 transition"
          title="Ampliar foto"
        >
          {content}
        </button>
      </div>
    );
  }

  return (
    <div ref={hostRef} className={`${className} overflow-hidden shrink-0`}>
      {content}
    </div>
  );
}
