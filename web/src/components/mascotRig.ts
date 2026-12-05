// O veinho em recorte: tronco, cabeça e um braço em três peças, mexidos por molas.
// Coordenadas: as do tronco na folha de peças original (as imagens em pecas/ estão na metade do tamanho).
// O braço é resolvido por IK de dois ossos: cada pose diz só onde fica o pulso e o giro da mão.

export type Mood = 'parado' | 'ligando' | 'digitando';
type Pt = readonly [number, number];
type Hand = 'martelo' | 'aberta' | 'fone' | 'digitando';
type Step =
  | { pt: Pt; a: number; tol: number; stop?: boolean; max?: number }
  | { swap: Hand; a: number }
  | { done: Mood };

const files = import.meta.glob<string>('../assets/mascote/pecas/*.webp', { eager: true, import: 'default' });
const PARTS = ['tronco', 'cabeca', 'boca-falando', 'braco', 'antebraco', 'mao-martelo', 'mao-aberta', 'mao-fone', 'mao-digitando'] as const;
type Part = (typeof PARTS)[number];
/** As peças estão na metade do tamanho da folha original */
const SCALE = 2;

export const RIG = {
  view: { x: -290, y: -545, w: 980, h: 1045 }, // o que aparece, em coordenadas do tronco
  base: [332, 491] as Pt, // pé do tronco: centro da balançada e da respiração
  neck: [292, 22] as Pt, // onde a cabeça encaixa no tronco
  head: { pivot: [245, 492] as Pt, mouth: [247, 393] as Pt },
  shoulder: [92, 150] as Pt,
  upper: { pivot: [95, 45] as Pt, end: [110, 362] as Pt },
  fore: { pivot: [92, 32] as Pt, end: [56, 332] as Pt },
  hands: { martelo: [72, 338], aberta: [96, 18], fone: [70, 342], digitando: [22, 268] } as Record<Hand, Pt>,
  // pontos de passagem do pulso: por fora do corpo e no cinto, onde ficam o martelo e o celular
  points: { side: [-60, 230] as Pt, belt: [40, 400] as Pt },
  poses: {
    martelo: { pt: [-15, 195] as Pt, ang: -8 },
    orelha: { pt: [-30, 30] as Pt, ang: 10 },
    digitando: { pt: [20, 285] as Pt, ang: -6 },
  },
};

const NEEDS: Record<Mood, Hand> = { parado: 'martelo', ligando: 'fone', digitando: 'digitando' };
const POSE: Record<Mood, keyof typeof RIG.poses> = { parado: 'martelo', ligando: 'orelha', digitando: 'digitando' };
const rad = (d: number) => (d * Math.PI) / 180;
const len = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const ang = (a: Pt, b: Pt) => Math.atan2(b[1] - a[1], b[0] - a[0]);

class Spring {
  v = 0;
  t: number;
  constructor(
    public x: number,
    private k = 150,
    private z = 0.62,
  ) {
    this.t = x;
  }
  step(dt: number) {
    const c = 2 * Math.sqrt(this.k) * this.z;
    this.v += (this.k * (this.t - this.x) - c * this.v) * dt;
    this.x += this.v * dt;
  }
}

let loading: Promise<Record<Part, HTMLImageElement>> | null = null;
export function loadParts() {
  loading ??= Promise.all(
    PARTS.map(
      (n) =>
        new Promise<[Part, HTMLImageElement]>((res, rej) => {
          const i = new Image();
          i.onload = () => res([n, i]);
          i.onerror = rej;
          i.src = files[`../assets/mascote/pecas/${n}.webp`];
        }),
    ),
  ).then((list) => Object.fromEntries(list) as Record<Part, HTMLImageElement>);
  return loading;
}

export class MascotRig {
  private ctx: CanvasRenderingContext2D;
  private L1 = len(RIG.upper.pivot, RIG.upper.end);
  private L2 = len(RIG.fore.pivot, RIG.fore.end);
  private psi1 = ang(RIG.upper.pivot, RIG.upper.end);
  private psi2 = ang(RIG.fore.pivot, RIG.fore.end);
  private hx = new Spring(RIG.poses.martelo.pt[0], 360, 0.68);
  private hy = new Spring(RIG.poses.martelo.pt[1], 360, 0.68);
  private ha = new Spring(RIG.poses.martelo.ang, 300, 0.62);
  private headRot = new Spring(0, 60, 0.5);
  private headY = new Spring(0, 80, 0.6);
  private hand: Hand = 'martelo';
  private mood: Mood = 'parado';
  private want: Mood = 'parado';
  private plan: Step[] = [];
  private stepT = 0;
  private talk = false;
  private mouthOpen = false;
  private nextMouth = 0;
  private nextGlance = 1.5;
  private glance = 0;
  private glanceUntil = 0;
  private nextLaugh = 6;
  private laughUntil = 0;
  private tap = 0;
  private nextTap = 0;
  private elbow: Pt | null = null;
  private t = 0;
  private last = 0;
  private raf = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private img: Record<Part, HTMLImageElement>,
    private calm = false, // prefers-reduced-motion: sem balanço nem olhadas
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  start() {
    this.last = performance.now();
    const loop = (now: number) => {
      this.tick(Math.min(0.033, (now - this.last) / 1000));
      this.last = now;
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() {
    cancelAnimationFrame(this.raf);
  }
  tick(dt: number) {
    this.t += dt;
    this.update(dt);
    this.draw();
  }

  setMood(m: Mood) {
    if (m === this.want) return;
    this.want = m;
    this.plan = this.buildPlan(m);
    this.stepT = 0;
    this.talk = false;
  }

  private swap(hand: Hand, a: number) {
    this.hand = hand;
    this.ha.x = this.ha.t = a;
    this.ha.v = 0;
  }

  /** Martelo e celular ficam no cinto: toda troca é a mão descendo por fora, trocando e subindo. */
  private buildPlan(target: Mood): Step[] {
    const P = RIG.points;
    const want = NEEDS[target];
    const plan: Step[] = [];
    if (this.hand === 'fone') plan.push({ pt: P.side, a: 30, tol: 90 }); // sai da orelha por fora, sem passar pelo rosto
    if (this.hand !== want) {
      plan.push({ pt: P.belt, a: 10, tol: 45 });
      plan.push({ swap: want, a: want === 'martelo' ? 10 : 25 });
      if (want === 'fone') plan.push({ pt: P.side, a: 25, tol: 90 });
    }
    const pose = RIG.poses[POSE[target]];
    plan.push({ pt: pose.pt, a: pose.ang, tol: 18, stop: true, max: 0.9 });
    plan.push({ done: target });
    return plan;
  }

  private runPlan(dt: number) {
    while (this.plan.length) {
      const s = this.plan[0];
      if ('swap' in s) {
        this.swap(s.swap, s.a);
        this.plan.shift();
        this.stepT = 0;
        continue;
      }
      if ('done' in s) {
        this.mood = s.done;
        this.talk = s.done === 'ligando';
        this.plan.shift();
        continue;
      }
      this.hx.t = s.pt[0];
      this.hy.t = s.pt[1];
      this.ha.t = s.a;
      this.stepT += dt;
      const d = Math.hypot(this.hx.t - this.hx.x, this.hy.t - this.hy.x);
      const v = Math.hypot(this.hx.v, this.hy.v);
      if ((d < s.tol && (!s.stop || v < 200)) || this.stepT > (s.max ?? 0.6)) {
        this.plan.shift();
        this.stepT = 0;
        continue;
      }
      return;
    }
  }

  private update(dt: number) {
    const t = this.t;
    const settled = this.mood === this.want && !this.plan.length;
    // olhadas de vez em quando: a cabeça inclina e volta (a mola faz o resto)
    if (t > this.nextGlance && !this.calm) {
      this.glance = (Math.random() * 2 - 1) * 5;
      this.nextGlance = t + 2.2 + Math.random() * 3.5;
      this.glanceUntil = t + 0.7 + Math.random() * 0.9;
    }
    if (t > this.glanceUntil) this.glance = 0;
    let headRot = this.glance + (this.calm ? 0 : Math.sin(t * 0.7) * 1.2);
    let headY = 0;
    if (settled && this.mood === 'ligando') headRot = -6 + Math.sin(t * 1.3) * 2; // inclina pro telefone
    if (this.want === 'digitando') {
      headRot = 3 + Math.sin(t * 0.9);
      headY = 10; // olha pra tela
    }
    this.headRot.t = headRot;
    this.headY.t = headY;

    // falando ao telefone: a boca abre e fecha em ritmo de fala, com pausas pra escutar
    if (this.talk && t > this.nextMouth) {
      this.mouthOpen = !this.mouthOpen;
      this.nextMouth = t + (this.mouthOpen ? 0.09 + Math.random() * 0.16 : 0.07 + Math.random() * 0.3);
      if (Math.random() < 0.08) this.nextMouth += 0.5;
    }
    if (!this.talk && t > this.laughUntil) this.mouthOpen = false;
    // parado: de vez em quando dá uma risadinha
    if (settled && this.mood === 'parado' && t > this.nextLaugh && !this.calm) {
      this.nextLaugh = t + 9 + Math.random() * 8;
      this.laughUntil = t + 0.55;
      this.mouthOpen = true;
      this.headY.v -= 90;
      this.headRot.v += 40;
    }

    // digitando: o polegar bate na tela
    if (settled && this.mood === 'digitando' && t > this.nextTap) {
      this.tap = this.tap ? 0 : 1;
      this.nextTap = t + (this.tap ? 0.07 : 0.1 + Math.random() * 0.22);
      const p = RIG.poses.digitando;
      this.hy.t = p.pt[1] + this.tap * 7;
      this.ha.t = p.ang + this.tap * 2.5;
    }
    // parado: o martelo balança de leve
    if (settled && this.mood === 'parado' && !this.calm) {
      const p = RIG.poses.martelo;
      this.hx.t = p.pt[0] + Math.sin(t * 1.1) * 4;
      this.hy.t = p.pt[1] + Math.sin(t * 0.8 + 1) * 5;
      this.ha.t = p.ang + Math.sin(t * 1.4) * 3;
    }
    this.runPlan(dt);
    for (const s of [this.hx, this.hy, this.ha, this.headRot, this.headY]) s.step(dt);
  }

  private draw() {
    const { ctx, canvas, img } = this;
    const v = RIG.view;
    const t = this.t;
    const k = canvas.width / v.w;
    const put = (im: HTMLImageElement, x: number, y: number) => ctx.drawImage(im, x, y, im.width * SCALE, im.height * SCALE);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(k, 0, 0, k, -v.x * k, -v.y * k);

    // tronco: respira e balança a partir do pé; inclina um pouco contra o movimento do braço
    const breath = Math.sin((t * Math.PI * 2) / 3.6);
    const react = Math.max(-2.2, Math.min(2.2, -this.hx.v * 0.0045));
    const sway = rad((this.calm ? 0 : Math.sin(t * 0.9) * 0.9 + Math.sin(t * 2.3 + 1) * 0.3) + react);
    const [bx, by] = RIG.base;
    ctx.translate(bx, by);
    ctx.rotate(sway);
    ctx.scale(1 + breath * 0.004, 1 + breath * 0.012);
    ctx.translate(-bx, -by);
    put(img.tronco, 0, 0);

    // cabeça: presa no pescoço, atrasa um pouco em relação ao corpo
    ctx.save();
    ctx.translate(RIG.neck[0], RIG.neck[1] + this.headY.x - breath * 2);
    ctx.rotate(rad(this.headRot.x) - sway * 0.6);
    ctx.translate(-RIG.head.pivot[0], -RIG.head.pivot[1]);
    put(img.cabeca, 0, 0);
    if (this.mouthOpen) {
      const m = img['boca-falando'];
      const w = m.width * SCALE * 0.72, h = m.height * SCALE * 0.72;
      ctx.drawImage(m, RIG.head.mouth[0] - w / 2, RIG.head.mouth[1] - h / 2, w, h);
    }
    ctx.restore();

    // braço: IK de dois ossos do ombro até o pulso
    const S = RIG.shoulder;
    const T: Pt = [this.hx.x, this.hy.x];
    const d = Math.max(Math.abs(this.L1 - this.L2) + 1, Math.min(this.L1 + this.L2 - 1, len(S, T)));
    const phi = ang(S, T);
    const alpha = Math.acos((this.L1 ** 2 + d ** 2 - this.L2 ** 2) / (2 * this.L1 * d));
    const pick = (s: number): Pt => [S[0] + this.L1 * Math.cos(phi + s * alpha), S[1] + this.L1 * Math.sin(phi + s * alpha)];
    const e1 = pick(1);
    const e2 = pick(-1);
    // cotovelo pra baixo; só quando as duas opções estão quase na mesma altura vale o lado anterior (sem pular)
    const low = e1[1] > e2[1] ? e1 : e2;
    const high = low === e1 ? e2 : e1;
    const prev = this.elbow;
    const E = prev && low[1] - high[1] < 80 ? (len(prev, e1) <= len(prev, e2) ? e1 : e2) : low;
    this.elbow = E;
    const toT = ang(E, T);
    const W: Pt = [E[0] + this.L2 * Math.cos(toT), E[1] + this.L2 * Math.sin(toT)];
    const piece = (im: HTMLImageElement, at: Pt, pivot: Pt, r: number) => {
      ctx.save();
      ctx.translate(at[0], at[1]);
      ctx.rotate(r);
      put(im, -pivot[0], -pivot[1]);
      ctx.restore();
    };
    piece(img.braco, S, RIG.upper.pivot, ang(S, E) - this.psi1);
    piece(img.antebraco, E, RIG.fore.pivot, ang(E, W) - this.psi2);
    piece(img[`mao-${this.hand}`], W, RIG.hands[this.hand], rad(this.ha.x));
  }
}
