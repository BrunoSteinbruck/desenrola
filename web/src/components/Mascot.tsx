import { useEffect, useRef, useState } from 'react';
import parado from '../assets/mascote/video/parado.mp4';
import digitando from '../assets/mascote/video/digitando.mp4';
import ligandoPega from '../assets/mascote/video/ligando-pega.mp4';
import ligando from '../assets/mascote/video/ligando.mp4';
import comemorando from '../assets/mascote/video/comemorando.mp4';

export type Mood = 'parado' | 'digitando' | 'ligando' | 'comemorando';

/** Cada vídeo do veinho. O "pega" toca uma vez (larga o martelo e pega o telefone) e passa pro "ligando", que repete. */
const CLIPS = {
  parado: { src: parado, loop: true },
  digitando: { src: digitando, loop: true },
  ligandoPega: { src: ligandoPega, loop: false },
  ligando: { src: ligando, loop: true },
  comemorando: { src: comemorando, loop: true },
} as const;
type Clip = keyof typeof CLIPS;

/**
 * O veinho em vídeo (feito no Muse a partir do desenho). Fica no canto da tela inicial; quando a conversa
 * começa, sobe pro topo, no meio. Os vídeos ficam todos carregados e a troca é um esmaecer rápido.
 * O fundo branco do vídeo some com mix-blend-mode: multiply (styles.css).
 */
export function Mascot({ place, mood }: { place: 'canto' | 'topo'; mood: Mood }) {
  const [clip, setClip] = useState<Clip>(mood === 'ligando' ? 'ligandoPega' : mood);
  const refs = useRef<Partial<Record<Clip, HTMLVideoElement | null>>>({});
  const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => setClip(mood === 'ligando' ? 'ligandoPega' : mood), [mood]);

  useEffect(() => {
    for (const [k, v] of Object.entries(refs.current) as [Clip, HTMLVideoElement | null][]) {
      if (!v) continue;
      if (k === clip) {
        if (!CLIPS[k].loop) v.currentTime = 0;
        if (!calm) void v.play().catch(() => {});
      } else v.pause();
    }
  }, [clip, calm]);

  return (
    <div className={`mascot ${place}`} aria-hidden="true">
      {(Object.keys(CLIPS) as Clip[]).map((k) => (
        <video
          key={k}
          ref={(el) => { refs.current[k] = el; }}
          className={k === clip ? 'on' : undefined}
          src={CLIPS[k].src}
          loop={CLIPS[k].loop}
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          onEnded={k === 'ligandoPega' ? () => setClip((c) => (c === 'ligandoPega' ? 'ligando' : c)) : undefined}
        />
      ))}
    </div>
  );
}
