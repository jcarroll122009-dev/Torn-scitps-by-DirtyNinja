// ==UserScript==
// @name         Torn Local Time + TCT
// @namespace    dirtyninja.torn.local-tct-clock
// @version      1.0.3
// @author       Dirtyninja [2837425]
// @updateURL    https://raw.githubusercontent.com/jcarroll122009-dev/Torn-scitps-by-DirtyNinja/main/local-time/torn-local-tct-clock.user.js
// @downloadURL  https://raw.githubusercontent.com/jcarroll122009-dev/Torn-scitps-by-DirtyNinja/main/local-time/torn-local-tct-clock.user.js
// @description  Shows your local time and Torn City Time together in a compact clock.
// @match        https://www.torn.com/*
// @match        https://torn.com/*
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const ID = 'dirtyninja-local-tct-clock';
  if (document.getElementById(ID)) return;

  const host = document.createElement('div');
  host.id = ID;
  host.style.cssText = 'position:fixed;bottom:12px;left:12px;z-index:2147483647;max-width:calc(100vw - 24px);';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      :host { color-scheme: dark; }
      section { box-sizing:border-box; background:#202428; color:#f4f4f4;
        border:1px solid #596168; border-radius:8px; padding:9px 12px;
        box-shadow:0 3px 12px #0006; font:12px/1.5 Arial,sans-serif;
        cursor:move; touch-action:none; user-select:none; }
      .row { display:flex; justify-content:space-between; gap:18px; white-space:nowrap; }
      .label { color:#bfc7cc; }
      time { font-size:14px; font-weight:bold; font-variant-numeric:tabular-nums; }
      button { display:block; margin:5px 0 0 auto; background:transparent; color:#bfc7cc;
        border:0; padding:3px; font:11px Arial,sans-serif; cursor:pointer; }
      button:hover, button:focus-visible { color:white; text-decoration:underline; }
      [hidden] { display:none; }
    </style>
    <section aria-label="Local time and Torn City Time" title="Drag the clock to move it">
      <div class="row"><span class="label">Local</span><time id="local"></time></div>
      <div class="row" id="tct-row"><span class="label">TCT</span><time id="tct"></time></div>
      <button type="button" aria-expanded="true" aria-controls="tct-row">Hide TCT</button>
    </section>`;

  const local = root.getElementById('local');
  const tct = root.getElementById('tct');
  const row = root.getElementById('tct-row');
  const button = root.querySelector('button');
  button.addEventListener('click', () => {
    row.hidden = !row.hidden;
    button.textContent = row.hidden ? 'Show TCT' : 'Hide TCT';
    button.setAttribute('aria-expanded', String(!row.hidden));
    keepOnScreen();
  });

  const positionKey = `${ID}-position`;
  let savedPosition = null;
  let drag = null;
  try {
    const value = JSON.parse(localStorage.getItem(positionKey));
    if (value && Number.isFinite(value.x) && Number.isFinite(value.y)) savedPosition = value;
  } catch (_) { /* The clock still works when storage is unavailable. */ }

  function place(x, y) {
    const rect = host.getBoundingClientRect();
    const position = {
      x:Math.max(0, Math.min(x, window.innerWidth - rect.width)),
      y:Math.max(0, Math.min(y, window.innerHeight - rect.height))
    };
    host.style.left = `${position.x}px`;
    host.style.top = `${position.y}px`;
    host.style.bottom = 'auto';
    return position;
  }
  function keepOnScreen() {
    const rect = host.getBoundingClientRect();
    place(rect.left, rect.top);
  }
  const panel = root.querySelector('section');
  panel.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
    const rect = host.getBoundingClientRect();
    drag = { id:event.pointerId, dx:event.clientX - rect.left, dy:event.clientY - rect.top };
    panel.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  panel.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    place(event.clientX - drag.dx, event.clientY - drag.dy);
  });
  function finishDrag(event) {
    if (!drag || drag.id !== event.pointerId) return;
    drag = null;
    const rect = host.getBoundingClientRect();
    savedPosition = place(rect.left, rect.top);
    try { localStorage.setItem(positionKey, JSON.stringify(savedPosition)); } catch (_) {}
  }
  panel.addEventListener('pointerup', finishDrag);
  panel.addEventListener('pointercancel', finishDrag);
  panel.addEventListener('lostpointercapture', finishDrag);
  window.addEventListener('resize', keepOnScreen);

  const options = { hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23' };
  const tctFormat = new Intl.DateTimeFormat('en-GB', { ...options, timeZone:'UTC' });
  function update() {
    // Re-read the device zone so timezone and daylight-saving changes are reflected.
    const now = new Date();
    local.textContent = new Intl.DateTimeFormat('en-US', {
      hour:'numeric', minute:'2-digit', hour12:true
    }).format(now).replace(/[\u00a0\u202f]/g, ' ');
    local.dateTime = now.toISOString();
    local.title = now.toLocaleString(undefined, { timeZoneName:'short' });
    tct.textContent = tctFormat.format(now);
    tct.dateTime = now.toISOString();
    tct.title = `${now.toISOString().slice(0, 10)} — TCT (UTC)`;
    // Restore the widget if Torn replaces its page body during navigation.
    if (!host.isConnected && document.body) document.body.appendChild(host);
  }
  update();
  if (savedPosition) place(savedPosition.x, savedPosition.y);
  else keepOnScreen();
  window.setInterval(update, 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) update();
  });
})();

