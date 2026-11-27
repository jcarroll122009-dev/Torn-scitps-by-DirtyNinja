// ==UserScript==
// @name         Torn Scamming Response Helper
// @namespace    torn-scamming-response-helper
// @author       Dirtyninja [2837425]
// @version      0.1.3
// @updateURL    https://raw.githubusercontent.com/jcarroll122009-dev/Torn-scitps-by-DirtyNinja/main/scamming%20script/torn-scamming-helper.user.js
// @downloadURL  https://raw.githubusercontent.com/jcarroll122009-dev/Torn-scitps-by-DirtyNinja/main/scamming%20script/torn-scamming-helper.user.js
// @description  Highlights suggested scamming responses and estimates landing risks. Manual play only.
// @match        https://www.torn.com/*
// @match        https://torn.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // Community displacement data: Emforus [2535044], as tabulated by
  // Tentacles [3163623]: https://gist.github.com/vaguelyUsefulCode/734cb408dd126fc0caf615f526481f2f
  // Each entry: strong min/max, soft min/max, backwards min/max; rows = 0..5 boosts.
  const RANGES = {
    1: [[10,19,3,7,-4,-2],[15,29,5,11,-6,-3],[18,35,6,13,-7,-4],[21,39,6,14,-8,-4],[22,42,7,15,-9,-4],[23,44,7,16,-9,-5]],
    20: [[8,15,3,7,-4,-2],[12,23,5,11,-6,-3],[15,28,6,13,-7,-4],[16,31,6,14,-8,-4],[18,33,7,15,-9,-4],[18,35,7,16,-9,-5]],
    40: [[7,13,3,6,-4,-2],[11,20,5,9,-6,-3],[13,24,6,11,-7,-4],[14,27,6,12,-8,-4],[15,29,7,13,-9,-4],[16,30,7,14,-9,-5]],
    60: [[6,11,2,4,-4,-2],[9,17,3,6,-5,-3],[11,20,4,7,-7,-4],[12,23,4,8,-8,-4],[13,24,4,9,-9,-4],[14,25,5,9,-9,-5]],
    80: [[5,9,2,3,-3,-2],[8,14,3,5,-5,-3],[9,17,4,6,-6,-4],[10,19,4,6,-6,-4],[11,20,4,7,-7,-4],[12,21,5,7,-7,-5]]
  };
  const LEVELS = {prize:1, delivery:1, family:1, charity:20, 'tech support':20,
    vacation:40, tax:40, 'advance-fee':60, job:60, romance:80, investment:80};
  const REWARD = {low:90, medium:150, high:220};
  const SAFE = new Set(['neutral', 'low', 'medium', 'high']);

  function classNumber(element, prefix) {
    for (const name of element?.classList || []) {
      const match = name.match(new RegExp('^' + prefix + '-(\\d+)___'));
      if (match) return Number(match[1]);
    }
    return null;
  }
  function acceleration(label) {
    const match = label.match(/\bused\s+(once|twice|one|two|three|four|five|[0-5])\b/i);
    if (match) return ({once:1,twice:2,one:1,two:2,three:3,four:4,five:5})[match[1].toLowerCase()] ?? Number(match[1]);
    // An unfamiliar label must not silently be treated as zero boosts.
    return /\bused\b|\bstack|\bboost/i.test(label) ? null : 0;
  }
  function zoneType(label) {
    const match = label.replace(/^Current state\s+/i, '').match(/^(Neutral|Low reward|Medium reward|High reward|Temptation|Sensitivity|Hesitation|Concern|Failure)\b/i);
    return match ? match[1].toLowerCase().replace(' reward', '').replace('failure', 'fail') : null;
  }
  function readRow(row, report = () => {}) {
    const unavailable = reason => { report(reason); return null; };
    const bar = row.querySelector('[class*="persuasionBar___"]');
    const buttons = [...row.querySelectorAll('.response-type-button')];
    if (!bar) return unavailable('Waiting for a target bar — click Read on a target');
    if (buttons.length !== 5) return unavailable('Response layout not recognized (' + buttons.length + ' buttons)');
    const level = LEVELS[row.querySelector('[class*="scamMethod___"]')?.textContent.trim().toLowerCase()];
    const pip = classNumber(bar.querySelector('[class*="pipPosition___"]'), 'state');
    const cells = Array(50).fill(null);
    for (const zone of bar.querySelectorAll('[class*="zone___"][aria-label]')) {
      const start = classNumber(zone, 'start'), size = classNumber(zone, 'size');
      const type = zoneType(zone.getAttribute('aria-label'));
      if (start === null || size === null || !type || start + size > 50) return unavailable('Colored zone layout not recognized');
      for (let i = start; i < start + size; i++) cells[i] = type;
    }
    const boost = acceleration(buttons[3].getAttribute('aria-label') || '');
    if (!level) return unavailable('Scam method not recognized');
    if (pip === null || pip > 49) return unavailable('Cursor position not recognized');
    if (cells.some(c => !c)) return unavailable('Waiting for all 50 bar cells');
    if (boost === null) return unavailable('Boost label not recognized: ' + buttons[3].getAttribute('aria-label'));
    return {cells, pip, boost, level, buttons};
  }

  function landing(cells, position) {
    // Out-of-bar outcomes are conservatively penalized instead of assuming a safe clamp.
    if (position < 0 || position >= cells.length) return {position, type:'fail', edge:true};
    let type = cells[position];
    if (type === 'temptation') {
      while (++position < cells.length) if (SAFE.has(cells[position])) return {position, type:cells[position]};
      return {position, type:'fail'};
    }
    if (type === 'sensitivity') {
      while (--position >= 0) if (cells[position] === 'neutral') return {position, type:'sensitivity'};
      return {position, type:'fail'};
    }
    return {position, type};
  }
  function outcomes(cells, level, pip, boost, action) {
    const range = RANGES[level][boost], result = [];
    for (let step = range[action * 2]; step <= range[action * 2 + 1]; step++) result.push(landing(cells, pip + step));
    return result;
  }
  function analyze(state) {
    const {cells, level, pip, boost} = state;
    const memo = new Map();
    function evaluate(position, stacks, depth) {
      const key = [position, stacks, depth].join(':');
      if (memo.has(key)) return memo.get(key);
      if (depth === 0) {
        const rewards = cells.flatMap((type, index) => REWARD[type] ? [index] : []);
        const distance = rewards.length ? Math.min(...rewards.map(i => Math.abs(i-position))) : 50;
        return (REWARD[cells[position]] || 0) - distance * 2;
      }
      const scores = [0,1,2].map(action => moveScore(position, stacks, action, depth));
      if (stacks < 5) scores.push(evaluate(position, stacks + 1, depth - 1) - 12);
      if (REWARD[cells[position]]) scores.push(REWARD[cells[position]]);
      const value = Math.max(...scores);
      memo.set(key, value);
      return value;
    }
    function moveScore(position, stacks, action, depth) {
      const results = outcomes(cells, level, position, stacks, action);
      return results.reduce((sum, result) => {
        if (result.type === 'fail') return sum - 10000;
        const penalty = result.type === 'concern' ? 100 : result.type === 'hesitation' ? 70 : result.type === 'sensitivity' ? 45 : 0;
        return sum + evaluate(result.position, 0, depth - 1) - penalty - 8;
      }, 0) / results.length;
    }
    const options = [0,1,2].map(action => {
      const results = outcomes(cells, level, pip, boost, action);
      return {action, score:moveScore(pip, boost, action, 3),
        fail:results.filter(r => r.type === 'fail').length / results.length,
        hazard:results.filter(r => ['concern','hesitation','sensitivity'].includes(r.type)).length / results.length,
        edge:results.some(r => r.edge)};
    });
    if (boost < 5) options.push({action:3,score:evaluate(pip, boost + 1, 2) - 12,fail:0,hazard:0});
    if (REWARD[cells[pip]]) options.push({action:4,score:REWARD[cells[pip]],fail:0,hazard:0});
    const available = options.filter(o => !state.buttons || enabled(state.buttons[o.action]));
    return {options, best:available.sort((a,b) => b.score - a.score)[0]};
  }
  function enabled(button) {
    return button && !button.disabled && button.getAttribute('aria-disabled') !== 'true';
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = {RANGES, classNumber, acceleration, zoneType, readRow, landing, outcomes, analyze};
  if (typeof document === 'undefined') return;
  if (document.getElementById('tsh-style')) return;

  const style = document.createElement('style');
  style.id = 'tsh-style';
  style.textContent = `
    .tsh-best { outline:3px solid #72e596 !important; outline-offset:1px; box-shadow:0 0 9px #72e596 !important; }
    .tsh-risky { outline-color:#ffbc57 !important; box-shadow:0 0 9px #ffbc57 !important; }
    .tsh-note { display:block; font:11px/1.4 Arial,sans-serif; color:#d5e9dc; margin-top:5px; white-space:normal; }
  `;
  document.head.appendChild(style);
  const signatures = new WeakMap();
  const savedTitles = new WeakMap();
  function setTitle(button, value) {
    if (!savedTitles.has(button)) savedTitles.set(button, button.getAttribute('title'));
    if (button.getAttribute('title') !== value) button.setAttribute('title', value);
  }
  function clear(row) {
    row.querySelectorAll('.tsh-best,.tsh-risky').forEach(b => b.classList.remove('tsh-best','tsh-risky'));
    row.querySelector('.tsh-note')?.remove();
    row.querySelectorAll('.response-type-button').forEach(b => {
      if (!savedTitles.has(b)) return;
      const original = savedTitles.get(b);
      if (original === null) b.removeAttribute('title'); else b.setAttribute('title', original);
      savedTitles.delete(b);
    });
  }
  function refresh() {
    const rows = [...document.querySelectorAll('.crime-option-sections')];
    for (const row of rows) {
      const state = readRow(row);
      if (!state) { clear(row); signatures.delete(row); continue; }
      const commit = row.querySelector('.commit-button');
      if (commit && !/respond/i.test(commit.textContent)) { clear(row); signatures.delete(row); continue; }
      const signature = JSON.stringify([state.cells,state.pip,state.boost,state.level,state.buttons.map(b => [b.getAttribute('aria-label'),enabled(b)])]);
      const prior = signatures.get(row);
      if (prior?.signature === signature && state.buttons.every((b,i) => b === prior.buttons[i]) && row.querySelector('.tsh-note')) continue;
      clear(row);
      signatures.set(row, {signature,buttons:state.buttons});
      const {options,best} = analyze(state);
      if (!best) continue;
      const percent = n => (n*100).toFixed(0) + '%';
      options.forEach(option => {
        if (option.action > 2) return;
        setTitle(state.buttons[option.action], `Estimated red/failure: ${percent(option.fail)}; other hazards: ${percent(option.hazard)}.${option.edge ? ' Includes conservative edge penalty.' : ''} Uses community ranges; future suspicion is not modeled.`);
      });
      const button = state.buttons[best.action];
      button.classList.add('tsh-best');
      if (best.fail || best.hazard) button.classList.add('tsh-risky');
      const note = document.createElement('span');
      note.className = 'tsh-note';
      const name = button.getAttribute('aria-label') || ['Strong','Soft','Back','Accelerate','Capitalize'][best.action];
      note.textContent = `Suggested: ${name} · ${best.action === 3 ? 'boost, then reassess' : best.action === 4 ? 'take current reward' : 'est. red risk ' + percent(best.fail) + ', hazards ' + percent(best.hazard)} · boost ${state.boost}/5`;
      note.title = 'Three-action estimate using the current bar. Future suspicion and board changes are not modeled. Green means preferred; it does not guarantee success. Hover response buttons for risk estimates.';
      row.querySelector('[class*="mainSection___"]')?.appendChild(note);
    }
  }
  let timer;
  // Do not reset the timer for every mutation: animated/live pages can otherwise
  // postpone refresh indefinitely.
  const schedule = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      try { refresh(); } catch (error) {
        console.error('[Scam Helper]', error);
      }
    }, 120);
  };
  new MutationObserver(schedule).observe(document.body, {subtree:true,childList:true,attributes:true,
    attributeFilter:['class','aria-label','aria-disabled','disabled']});
  window.addEventListener('hashchange', schedule);
  schedule();
})();
