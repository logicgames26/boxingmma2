/**
 * career_ui.js — M9: the career dashboard that consumes the engine's career
 * layer (vendor/sim/sim.js barrel). All policy lives in the engine module
 * (career.ts); this file is only state transitions + DOM + localStorage.
 *
 * Flow: menu CAREER MODE → dashboard (train / rest / fight) → the game's
 * startFight with a career plan → finishScreen calls onFightEnd(simResult)
 * → aftermath on the result screen → back to the dashboard.
 */
import * as SIM from '/vendor/sim/sim.js';

const SAVE_KEY = 'boxingmma_career_v1';

let hooks = null; // { startFight(plan), showMenu() }
let state = null; // CareerState
let plan = null; // the active fight plan (opponent snapshot for recording)

function $(id) { return document.getElementById(id); }

function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch { /* private mode: career just won't persist */ }
}

function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (typeof s.seed !== 'number' || !s.base) return null;
    return s;
  } catch { return null; }
}

function composedMods(s) {
  // The same composition the engine's playerEffectiveStats uses — here so
  // the bridge gets the exact mods that produced the dashboard's preview.
  const parts = [s.trainingMods, SIM.ageMods(s.age), SIM.freshnessMods(s.freshness), SIM.injuryMods(s.injuries)];
  const out = { power: 0, speed: 0, chin: 0, stamina: 0, footwork: 0, guard: 0 };
  for (const p of parts) for (const k of Object.keys(out)) out[k] += p[k] || 0;
  return out;
}

function rankLabel(s) {
  if (s.isChampion) return `CHAMPION · ${s.titleDefenses} defense${s.titleDefenses === 1 ? '' : 's'}`;
  const rank = SIM.LADDER.length - s.ladderIndex;
  return `#${rank} contender — ${SIM.LADDER.length - s.ladderIndex - 1} win${SIM.LADDER.length - s.ladderIndex === 2 ? '' : 's'} to the title`;
}

function render() {
  const s = state;
  if (!s) return;
  $('cr-name').textContent = s.name.toUpperCase();
  $('cr-record').textContent = `${s.record.win}–${s.record.loss}–${s.record.draw} (${s.record.ko} KO)`;
  $('cr-age').textContent = `Age ${s.age} · Week ${s.week}`;
  $('cr-status').textContent = rankLabel(s);

  const fresh = Math.round(s.freshness);
  $('cr-fresh').textContent = `Freshness ${fresh}%`;
  $('cr-fresh-fill').style.width = `${fresh}%`;
  const inj = s.injuries.filter(i => i.weeksLeft > 0);
  $('cr-injuries').textContent = inj.length
    ? `Injured: ${inj.map(i => `${i.kind} (${i.weeksLeft}w)`).join(', ')}`
    : 'No injuries';

  const retired = !!s.retired;
  $('career-retired').classList.toggle('hidden', !retired);
  if (retired) {
    $('career-retired').textContent =
      `RETIRED AT ${s.age} — final record ${s.record.win}–${s.record.loss}–${s.record.draw} ` +
      `(${s.record.ko} KO)${s.isChampion ? ' · LEFT THE SPORT AS CHAMPION' : ''}`;
  }

  const weeksAway = Math.max(0, s.nextFightWeek - s.week);
  const canFight = !retired && weeksAway === 0;
  const opp = canFight ? SIM.nextOpponent(s) : null;
  $('cn-title').textContent = retired ? 'THE LADDER GOES ON' : (opp && opp.isDefense ? 'TITLE DEFENSE' : opp && opp.isTitleShot ? 'TITLE FIGHT' : 'NEXT FIGHT');
  $('cn-name').textContent = retired ? '—' : opp ? opp.entry.name : 'Training camp';
  $('cn-meta').textContent = retired
    ? 'A new prospect takes your place.'
    : opp
      ? `${opp.entry.style} style · camp ${opp.isDefense ? `+${Math.min(6, s.titleDefenses)} ramp` : 'no special prep'}`
      : 'Recovering between fights';
  $('cn-weeks').textContent = retired ? '' : (weeksAway > 0 ? `Fight night in ${weeksAway} week${weeksAway === 1 ? '' : 's'}` : 'Fight night is HERE');

  $('career-fight-btn').disabled = !canFight;
  $('career-fight-btn').textContent = retired ? 'THE BELT IS VACATED' : canFight ? (opp.isDefense || opp.isTitleShot ? 'FIGHT FOR THE TITLE' : 'TAKE THE FIGHT') : 'IN TRAINING CAMP';
  $('career-advance-btn').classList.toggle('hidden', retired || weeksAway === 0);
  $('career-rest-btn').classList.toggle('hidden', retired);
  $('career-fight-btn').classList.toggle('hidden', retired);
  $('career-new-btn').textContent = retired ? 'NEW CAREER' : 'NEW CAREER';

  // Training camp
  $('ct-pts').textContent = s.pendingTrainingPts;
  const mods = composedMods(s);
  document.querySelectorAll('.ct-btn').forEach((b) => {
    const stat = b.dataset.stat;
    const cur = mods[stat] || 0;
    b.querySelector('.ct-cur').textContent = `${cur >= 0 ? '+' : ''}${cur}`;
    b.disabled = s.pendingTrainingPts <= 0 || retired || cur >= SIM.TRAIN_CAP_PER_STAT;
  });

  // Recent history (last 6, newest first)
  const h = s.history.slice(-6).reverse();
  $('career-history').innerHTML = h.length
    ? '<div class="cc-title">FIGHT HISTORY</div>' + h.map(f =>
      `<div class="ch-row"><span class="${f.won ? 'ch-win' : 'ch-loss'}">${f.won ? 'W' : f.method === 'DRAW' ? 'D' : 'L'} · ${f.method}</span>` +
      ` — vs ${f.opponentId.replace(/_/g, ' ')} (week ${f.week}, age ${f.age})` +
      `${f.titleShot ? ' <span class="ch-title">· TITLE</span>' : ''}${f.titleDefense ? ' <span class="ch-title">· DEFENSE</span>' : ''}</div>`
    ).join('')
    : '';
}

function show() {
  $('menu').classList.add('hidden');
  $('result').classList.add('hidden');
  document.getElementById('career').classList.remove('hidden');
  render();
}

export const careerUI = {
  init(hookFns) {
    if (!$('career')) return; // Career markup is optional; exhibition must still boot.
    hooks = hookFns;
    $('career-btn').onclick = () => { state = SIM.createCareer(((Date.now() ^ (Math.random() * 1e9)) >>> 0) || 1); save(); show(); };
    $('career-continue-btn').onclick = () => { state = load(); if (state) show(); };
    $('career-fight-btn').onclick = () => this.fight();
    $('career-rest-btn').onclick = () => { state = SIM.advanceWeeks(state, 1); save(); render(); };
    $('career-advance-btn').onclick = () => {
      const gap = Math.max(0, state.nextFightWeek - state.week);
      state = SIM.advanceWeeks(state, gap); save(); render();
    };
    $('career-new-btn').onclick = () => { state = SIM.createCareer(((Date.now() ^ (Math.random() * 1e9)) >>> 0) || 1); save(); render(); };
    $('career-menu-btn').onclick = () => { $('career').classList.add('hidden'); hooks.showMenu(); };
    $('career-after-btn').onclick = () => { $('result').classList.add('hidden'); show(); };
    document.querySelectorAll('.ct-btn').forEach((b) => {
      b.onclick = () => { state = SIM.trainPlayer(state, b.dataset.stat, 1); save(); render(); };
    });
    // Menu CONTINUE visibility
    $('career-continue-btn').classList.toggle('hidden', !load());
  },

  /** Build the fight plan and hand it to the game's startFight. */
  fight() {
    const opp = SIM.nextOpponent(state);
    const rounds = SIM.careerRules(state).rounds;
    plan = { opp, seed: SIM.fightSeed(state) };
    hooks.startFight({
      career: true,
      playerName: state.name,
      opponentId: opp.entry.id,
      seed: plan.seed,
      rounds,
      statsOverride: [state.base, null],
      fighterMods: [composedMods(state), opp.mods],
    });
  },

  /** finishScreen hook: record the raw SimResult into the career. */
  onFightEnd(simResult) {
    if (!plan || !state) return null;
    const out = SIM.finishCareerFight(state, simResult, 'red', plan.opp, plan.seed);
    state = out.state;
    save();
    const line = $('career-line');
    const s = state;
    const inj = out.newInjuries.length
      ? ` · INJURED: ${out.newInjuries.map(i => `${i.kind} ${i.weeksOut}w`).join(', ')}`
      : '';
    const titleBit = plan.opp.isTitleShot && s.isChampion
      ? ' · NEW CHAMPION'
      : plan.opp.isDefense && out.adapted.winner === 'player'
        ? ` · DEFENSE ${s.titleDefenses}`
        : '';
    line.textContent = `CAREER: ${s.record.win}–${s.record.loss}–${s.record.draw} (${s.record.ko} KO)` +
      `${titleBit} · +${SIM.TRAINING_POINTS_PER_FIGHT} training points${inj}`;
    line.classList.remove('hidden');
    $('rematch-btn').classList.add('hidden');
    $('career-after-btn').classList.remove('hidden');
    $('career-continue-btn').classList.remove('hidden'); // menu CONTINUE now exists
    plan = null;
    return out;
  },

  /** Result screen or fight path cleanup when the player leaves to a menu. */
  exit() {
    plan = null;
  },

  refreshMenuButtons() {
    if ($('career')) $('career-continue-btn').classList.toggle('hidden', !load());
  },
};
