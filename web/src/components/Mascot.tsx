import { useEffect, useRef } from 'react';
import { loadParts, MascotRig, RIG, type Mood } from './mascotRig';

export type { Mood };

const files = import.meta.glob<string>('../assets/mascote/busto.webp', { eager: true, import: 'default' });
export const MASCOT_BUST = files['../assets/mascote/busto.webp'];

/** Resolução interna do desenho: basta pro tamanho do canto em tela de alta densidade. */
const W = 490;
const H = Math.round((W * RIG.view.h) / RIG.view.w);

/**
 * O veinho em recorte, animado por molas (mascotRig.ts). Fica no canto da tela inicial; quando a
 * conversa começa, sobe pro topo, no meio. Parado ele respira, olha em volta e balança o martelo;
 * procurando profissional, guarda o martelo e liga; escrevendo, mexe no celular.
 */
export function Mascot({ place, mood }: { place: 'canto' | 'topo'; mood: Mood }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const rig = useRef<MascotRig | null>(null);
  const moodRef = useRef(mood);
  moodRef.current = mood;

  useEffect(() => {
    let alive = true;
    void loadParts().then((img) => {
      if (!alive || !canvas.current) return;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      rig.current = new MascotRig(canvas.current, img, calm);
      rig.current.setMood(moodRef.current);
      rig.current.start();
    });
    return () => {
      alive = false;
      rig.current?.stop();
      rig.current = null;
    };
  }, []);

  useEffect(() => rig.current?.setMood(mood), [mood]);

  return (
    <div className={`mascot ${place}`} aria-hidden="true">
      <canvas ref={canvas} width={W} height={H} />
    </div>
  );
}
