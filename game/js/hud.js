// SKYFALL's interface: the shard and score panels, the hearts, the flip
// countdown ring, the hotbar, transient banners and toasts, and the title,
// win and lose screens. All DOM; the 3D view never draws text.

import { GOAL_SHARDS } from './worldgen.js';
import { FLIP_SECONDS } from './flip.js';

const RING_LENGTH = 2 * Math.PI * 30;

export function createHud() {
  const el = {
    hud: document.getElementById('hud'),
    delivered: document.getElementById('delivered'),
    pips: document.getElementById('pips'),
    carried: document.getElementById('carried'),
    score: document.getElementById('score'),
    hearts: document.getElementById('hearts'),
    flipTotal: document.getElementById('flipTotal'),
    flipCount: document.getElementById('flipCount'),
    flipSeconds: document.getElementById('flipSeconds'),
    ring: document.getElementById('ring'),
    arc: document.getElementById('arc'),
    edge: document.getElementById('edge'),
    crosshair: document.getElementById('crosshair'),
    hotbar: document.getElementById('hotbar'),
    toast: document.getElementById('toast'),
    banner: document.getElementById('banner'),
    lockHint: document.getElementById('lockHint'),
    title: document.getElementById('title'),
    end: document.getElementById('end'),
    endKicker: document.getElementById('endKicker'),
    endTitle: document.getElementById('endTitle'),
    endScore: document.getElementById('endScore'),
    endBreakdown: document.getElementById('endBreakdown'),
  };

  // Six shard pips and three hearts, built once.
  const pips = [];
  for (let i = 0; i < GOAL_SHARDS; i++) {
    const pip = document.createElement('i');
    el.pips.appendChild(pip);
    pips.push(pip);
  }
  const hearts = [];
  for (let i = 0; i < 3; i++) {
    const heart = document.createElement('span');
    heart.textContent = '♥';
    el.hearts.appendChild(heart);
    hearts.push(heart);
  }

  // The hotbar's five slots, built once and then only edited.
  const slots = [];
  for (let i = 0; i < 5; i++) {
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.innerHTML = '<div class="swatch"></div><div class="sname"></div><div class="snum"></div><div class="scount"></div>';
    el.hotbar.appendChild(slot);
    slots.push({
      root: slot,
      swatch: slot.querySelector('.swatch'),
      name: slot.querySelector('.sname'),
      num: slot.querySelector('.snum'),
      count: slot.querySelector('.scount'),
    });
  }

  let toastTimer = 0;
  let bannerTimer = 0;

  function setPlaying(playing) {
    el.hud.style.opacity = playing ? '1' : '0';
    el.crosshair.style.opacity = playing ? '1' : '0';
    if (!playing) el.hotbar.style.opacity = '0';
    else el.hotbar.style.opacity = '1';
  }
  setPlaying(false);

  function update(state) {
    el.delivered.textContent = String(state.delivered);
    for (let i = 0; i < pips.length; i++) pips[i].className = i < state.delivered ? 'on' : '';
    el.carried.textContent = state.carried > 0
      ? `carrying ${state.carried} sunshard${state.carried === 1 ? '' : 's'} — bring it to the beacon`
      : state.delivered >= GOAL_SHARDS ? 'beacon fed' : 'hands empty';

    el.score.textContent = String(state.score).padStart(4, '0');
    for (let i = 0; i < hearts.length; i++) hearts[i].className = i < state.hearts ? '' : 'gone';
    el.flipTotal.textContent = `FLIPS ${state.flips}`;

    const remaining = Math.max(0, state.remaining);
    const ratio = state.rolling ? 1 : Math.max(0, Math.min(1, remaining / FLIP_SECONDS));
    el.arc.style.strokeDasharray = `${RING_LENGTH}`;
    el.arc.style.strokeDashoffset = `${RING_LENGTH * (1 - ratio)}`;
    el.flipSeconds.textContent = state.rolling ? '0' : String(Math.ceil(remaining));
    el.flipCount.textContent = state.gravitySign < 0 ? 'GRAVITY DOWN' : 'GRAVITY UP';

    const warn = state.warning || state.rolling;
    el.ring.classList.toggle('warn', warn);
    el.ring.classList.toggle('flash', state.warning && !state.rolling);
    el.edge.classList.toggle('hot', warn);
    el.edge.classList.toggle('blink', state.warning && !state.rolling);

    for (let i = 0; i < slots.length; i++) {
      const item = state.slots[i];
      if (!item) continue;
      const slot = slots[i];
      const count = state.inventory[item.id] ?? 0;
      slot.swatch.style.background = item.color;
      slot.name.textContent = item.name.toUpperCase();
      slot.num.textContent = String(i + 1);
      slot.count.textContent = count > 0 ? String(count) : '0';
      slot.root.classList.toggle('sel', i === state.selected);
      slot.root.classList.toggle('empty', count <= 0);
    }
  }

  // In a staged screenshot scene the page is captured within a second; leaving
  // these up keeps the exact frame the scene asked for.
  const staged = document.documentElement.classList.contains('shotmode');

  function toast(text) {
    el.toast.textContent = text;
    el.toast.classList.add('on');
    window.clearTimeout(toastTimer);
    if (!staged) toastTimer = window.setTimeout(() => el.toast.classList.remove('on'), 2400);
  }

  function setBanner(main, sub, kind = '') {
    el.banner.querySelector('.bannerMain').textContent = main;
    el.banner.querySelector('.bannerSub').textContent = sub;
    el.banner.className = kind ? kind : '';
    el.banner.classList.add('on');
    window.clearTimeout(bannerTimer);
    if (!staged) bannerTimer = window.setTimeout(() => el.banner.classList.remove('on'), 2600);
  }

  function clearBanner() {
    window.clearTimeout(bannerTimer);
    el.banner.classList.remove('on');
  }

  function setLockHint(visible) {
    el.lockHint.classList.toggle('on', visible);
  }

  function pulseCrosshair() {
    el.crosshair.classList.add('hit');
    window.setTimeout(() => el.crosshair.classList.remove('hit'), 90);
  }

  function showTitle(visible) {
    el.title.classList.toggle('on', visible);
  }

  /** kind is 'won' or 'lost'; breakdown is a list of {label, value}. */
  function showEnd(kind, { score, breakdown }) {
    el.end.classList.toggle('on', true);
    el.end.classList.toggle('lose', kind === 'lost');
    el.endKicker.textContent = kind === 'won' ? 'BEACON FED — SKYFELL' : 'HEARTS SPENT';
    el.endTitle.textContent = kind === 'won' ? 'SKYLAND CLEARED' : 'DOWN YOU GO';
    el.endScore.textContent = String(score);
    el.endBreakdown.innerHTML = breakdown
      .map((b) => `<div><b>${b.value}</b>${b.label}</div>`)
      .join('');
  }

  function hideEnd() {
    el.end.classList.remove('on');
  }

  return {
    update,
    setPlaying,
    toast,
    setBanner,
    clearBanner,
    setLockHint,
    pulseCrosshair,
    showTitle,
    showEnd,
    hideEnd,
  };
}
