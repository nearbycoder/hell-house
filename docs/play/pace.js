// Keeps the game smooth: picks how finely to draw the house, and changes its mind as the machine speeds up or slows down.

/** From the finest to the fastest: level of detail, most pixels in millions, and roughly what a frame costs next to the others. */
const cost = { high: [0.86, 0.25], medium: [0.56, 0.2], low: [0.35, 0.15] };
export const LADDER = [['high', 4], ['high', 2.1], ['medium', 2.1], ['medium', 1.4], ['low', 1.4], ['low', 0.92], ['low', 0.58], ['low', 0.36]].map(([tier, mp]) => ({ tier, mp }));
const FULL = 1000 / 60, AIM = 11.5, OVER = 14.5, IDLE = 7;

/**
 * `gpu` draws; `pixels()` says how many the window has; `choice` is auto, high, medium or low; `start` a rung to begin on.
 * Holding a level of detail still lets sharpness go, just not detail.
 */
export function createPace(gpu, pixels, choice = 'auto', start = 2) {
  let at = 0, busy = [], late = 0, frames = 0, calm = 0, wait = 0, clock = 0, tripped = new Map(), last = 0, lateRuns = 0;
  const price = r => { const [k, fixed] = cost[r.tier]; return k * Math.min(r.mp, pixels() / 1e6) + fixed; };
  const rungs = () => LADDER.map((r, i) => i).filter(i => choice === 'auto' || LADDER[i].tier === choice);
  function go(i) { at = i; const r = LADDER[i]; gpu.cap = r.mp * 1e6; busy = []; late = frames = calm = lateRuns = 0; wait = 20; return gpu.setTier(r.tier); }
  const nearest = i => rungs().reduce((a, b) => Math.abs(b - i) < Math.abs(a - i) ? b : a);
  /** The finest rung that ought to take no longer than `aim`, if this one takes `ms`. */
  const fits = (ms, aim) => { const list = rungs(), here = price(LADDER[at]); return list.find(i => ms * price(LADDER[i]) / here <= aim) ?? list.at(-1); };
  return {
    get rung() { return at; },
    choose(c) { if (c === choice) return; choice = c; tripped.clear(); return go(c === 'auto' ? Math.max(at, 1) : rungs()[0]); },
    /** Before the door opens: time a few frames, and start somewhere sensible. `frame` draws one and waits for it. */
    async probe(frame) {
      await go(nearest(start));
      for (let i = 0; i < 3; i++) if (await frame() > 400) break;
      const t = []; for (let i = 0, a = performance.now(); i < 12 && (i < 3 || performance.now() - a < 700); i++) t.push(await frame());
      const ms = t.sort((a, b) => a - b)[t.length >> 1];
      // the hall is one of the easier rooms, so leave some room
      await go(fits(ms * 1.35, AIM)); return ms;
    },
    /** The graphics card took `ms` over a frame. */
    drew(ms) { if (busy.length < 90) busy.push(ms); },
    /** Another frame, `gap` ms after the one before. */
    tick(gap) {
      if (gap > 250) { wait = 20; return; } // away, or loading
      clock += gap; if (wait > 0) { wait--; busy = []; return; }
      frames++; if (gap > FULL * 1.3) late++;
      if (frames < 45) return;
      const ms = busy.length > 10 ? busy.sort((a, b) => a - b)[Math.floor(busy.length * 0.7)] : NaN, behind = late / frames; busy = []; late = frames = 0;
      // some browsers can't say how long the card took, so running late for a while counts too
      lateRuns = behind > 0.5 ? lateRuns + 1 : 0;
      const list = rungs(), i = list.indexOf(at);
      if (ms > OVER || lateRuns >= 3 && !(ms < IDLE)) {
        if (i === list.length - 1) return;
        tripped.set(at, clock); last = clock; go(Math.max(list[i + 1], ms > OVER ? fits(ms, AIM) : 0)); return;
      }
      if (i <= 0 || behind > 0.1 || !(ms < OVER)) { calm = 0; return; }
      // a better rung has to look affordable for a few seconds, and not have failed lately
      const up = list[i - 1], then = ms * price(LADDER[up]) / price(LADDER[at]);
      if (then < AIM && clock - (tripped.get(up) ?? -1e9) > 120000 && clock - last > 8000) { if (++calm >= 5) { last = clock; go(up); } } else calm = 0;
    },
  };
}
