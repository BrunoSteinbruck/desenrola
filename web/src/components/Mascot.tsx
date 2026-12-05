import { useEffect, useState } from 'react';
import { IconPhone } from './ui';

export type Mood = 'parado' | 'ligando' | 'digitando';

/**
 * Quadros do mascote em web/src/assets/mascote. Basta soltar os arquivos na pasta:
 * - parado.webp: a pose de sempre;
 * - ligando-1.webp, ligando-2.webp…: tirando o celular do bolso até estar falando (toca uma vez e fica no último);
 * - digitando-1.webp, digitando-2.webp…: mexendo no celular (repete).
 * Enquanto não houver quadros de um estado, ele fica na pose de sempre com um sinal pequeno do lado.
 */
const files = import.meta.glob<string>('../assets/mascote/*.{webp,png}', { eager: true, import: 'default' });
const frames = (prefix: string) =>
  Object.entries(files)
    .filter(([path]) => new RegExp(`/${prefix}(-\\d+)?\\.(webp|png)$`).test(path))
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([, url]) => url);

const FRAMES: Record<Mood, string[]> = { parado: frames('parado'), ligando: frames('ligando'), digitando: frames('digitando') };
const STEP_MS: Record<Mood, number> = { parado: 0, ligando: 550, digitando: 380 };
export const MASCOT_HEAD = files['../assets/mascote/cabeca.webp'];

/** Fica no canto da tela inicial; quando a conversa começa, sobe pro topo, no meio. */
export function Mascot({ place, mood }: { place: 'canto' | 'topo'; mood: Mood }) {
  const own = FRAMES[mood];
  const list = own.length ? own : FRAMES.parado;
  const [i, setI] = useState(0);

  useEffect(() => {
    setI(0);
    if (own.length < 2) return;
    const t = setInterval(
      // ligando toca uma vez e para no último quadro (celular na orelha); digitando repete
      () => setI((n) => (mood === 'ligando' ? Math.min(n + 1, own.length - 1) : (n + 1) % own.length)),
      STEP_MS[mood],
    );
    return () => clearInterval(t);
  }, [mood, own.length]);

  // carrega todos os quadros de uma vez: trocar de estado não pisca
  useEffect(() => {
    for (const url of [...FRAMES.ligando, ...FRAMES.digitando]) new Image().src = url;
  }, []);

  return (
    <div className={`mascot ${place} ${mood}`} aria-hidden="true">
      <div className="m-sway">
        <div className="m-breathe">
          <img className="m-nod" src={list[Math.min(i, list.length - 1)]} alt="" draggable={false} />
        </div>
      </div>
      {!own.length && mood === 'ligando' && (
        <span className="m-badge ring">
          <IconPhone />
        </span>
      )}
      {!own.length && mood === 'digitando' && (
        <span className="m-badge dots">
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
  );
}
