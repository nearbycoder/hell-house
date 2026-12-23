// Plays the frame-rate keeper against pretend machines. usage: node tools/pace.mjs
import { createPace, LADDER } from '../docs/play/pace.js';
const cost = { high: [0.86, 0.25], medium: [0.56, 0.2], low: [0.35, 0.15] }; let bad = 0;
/** `slow` is how many ms the finest picture takes; `load(t)` how much harder than usual the view is at t seconds. */
async function play(name, { slow, mp = 2.07, load = () => 1, blind = false, cpu = 0, choice = 'auto', hz = 60, model = 1, secs = 90 }, check) {
  let tier = 'high', cap = 4; const gpu = { set cap(v) { cap = v / 1e6; }, setTier(t) { tier = t; } };
  // `model` bends the machine away from what the keeper believes about costs
  const ms = t => slow * (cost[tier][0] * Math.min(cap, mp) + cost[tier][1] * model) / (cost.high[0] * mp + cost.high[1] * model) * load(t) * (0.95 + Math.random() * 0.1);
  const pace = createPace(gpu, () => mp * 1e6, choice, 2);
  const guess = await pace.probe(async () => blind ? 1 : ms(0) / 1.35), first = pace.rung, seen = [first]; let t = 0, late = 0, n = 0, changes = 0;
  while (t < secs) {
    const m = ms(t), tickms = 1000 / hz, gap = Math.max(1, Math.ceil((Math.max(m, cpu) - 0.3) / tickms)) * tickms; t += gap / 1000;
    if (!blind) pace.drew(m); const was = pace.rung; pace.tick(gap); if (pace.rung !== was) { changes++; seen.push(pace.rung); }
    if (t > 10) { n++; if (gap > 17.5) late++; }
  }
  const r = { first, last: pace.rung, late: late / n, changes }, ok = check(r); if (!ok) bad++;
  console.log(ok ? 'ok ' : 'BAD', name.padEnd(38), `starts ${LADDER[first].tier} ${LADDER[first].mp}`.padEnd(20), `ends ${LADDER[r.last].tier} ${LADDER[r.last].mp}`.padEnd(18), `${(late / n * 100).toFixed(0)}% late`.padEnd(10), `path ${seen.join('>')}`);
}
await play('a gaming machine', { slow: 3 }, r => r.last <= 1 && r.late < 0.01);
await play('a good laptop', { slow: 12 }, r => r.last <= 2 && r.late < 0.05 && r.changes < 4);
await play('an ordinary laptop', { slow: 30 }, r => r.late < 0.05 && r.changes < 4);
await play('an old laptop', { slow: 60 }, r => r.late < 0.05 && r.changes < 4);
await play('a very old laptop', { slow: 90 }, r => r.late < 0.1);
await play('hopeless', { slow: 400 }, r => r.last === LADDER.length - 1 && r.changes < 6);
await play('costs more geometry than expected', { slow: 40, model: 4 }, r => r.late < 0.1 && r.changes < 5);
await play('one hard room', { slow: 22, load: t => t > 30 && t < 45 ? 1.8 : 1 }, r => r.late < 0.12 && r.changes < 6);
await play('gets hot after a minute', { slow: 20, load: t => t > 45 ? 1.7 : 1 }, r => r.late < 0.1 && r.changes < 6);
await play('starts slow, then recovers', { slow: 12, load: t => t < 8 ? 5 : 1, secs: 180 }, r => r.last <= 2 && r.late < 0.1);
await play('browser cannot time the card, fast', { slow: 5, blind: true }, r => r.late < 0.01);
await play('browser cannot time the card, slow', { slow: 45, blind: true }, r => r.late < 0.25);
await play('slow processor, fast card', { slow: 4, cpu: 25 }, r => r.last <= 2);
await play('120 Hz screen', { slow: 14, hz: 120 }, r => r.last <= 2 && r.changes < 4);
await play('told to stay on high', { slow: 40, choice: 'high' }, r => LADDER[r.last].tier === 'high');
await play('told to stay on low', { slow: 3, choice: 'low' }, r => LADDER[r.last].tier === 'low');
process.exit(bad ? 1 : 0);
