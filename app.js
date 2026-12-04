'use strict';
/*
 * Lector Test — PWA para iPhone
 * Izquierda: cámara entera. Derecha: pregunta + respuesta.
 * 1) Un modelo rápido LEE la imagen y transcribe las preguntas (sin responder).
 * 2) Si la pregunta ya está en memoria, se muestra la respuesta guardada.
 * 3) Si es nueva, un modelo más listo la RAZONA (solo texto) y elige la opción buena.
 */

// =================== Utilidades puras ===================
function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function tokens(s) {
  const n = norm(s);
  return n ? n.split(' ').filter(t => t.length >= 2 || /\d/.test(t)) : [];
}
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}
function normLabel(l) {
  const m = String(l || '').trim().toLowerCase().match(/[a-z0-9]/);
  return m ? m[0] : '';
}
function parseJSON(text) {
  const s = String(text || '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('La IA no devolvió JSON');
  return JSON.parse(s.slice(a, b + 1));
}
function questionKey(q) {
  return new Set(tokens(q.question + ' ' + (q.options || []).map(o => o.text).join(' ')));
}
// Palabras que cambian el sentido de una pregunta: si difieren, NO es la misma pregunta.
const CRITICAL = new Set(('no not nunca never excepto except salvo incorrecta incorrecto incorrect falsa falso false ' +
  'verdadera verdadero true correcta correcto correct mayor menor greater less maximo minimo max min ' +
  'primero primera ultimo ultima first last antes despues before after siempre always todas ninguna all none').split(' '));
function criticalSig(text) {
  return tokens(text).filter(t => /\d/.test(t) || CRITICAL.has(t)).sort().join(' ');
}
function digitSig(options) {
  return tokens((options || []).map(o => o.text).join(' ')).filter(t => /\d/.test(t)).sort().join(' ');
}
// Devuelve la entrada de la memoria que es "la misma pregunta", o null.
// Mejor volver a razonar una pregunta que reutilizar la respuesta de otra distinta.
function findSame(cache, q) {
  const stem = new Set(tokens(q.question));
  const opts = new Set(tokens((q.options || []).map(o => o.text).join(' ')));
  const crit = criticalSig(q.question), dig = digitSig(q.options);
  let best = null, bestS = 0;
  for (const e of cache) {
    if (!e.sig) e.sig = { stem: new Set(tokens(e.question)), opts: new Set(tokens(e.options.map(o => o.text).join(' '))),
                          crit: criticalSig(e.question), dig: digitSig(e.options) };
    if (e.sig.crit !== crit || e.sig.dig !== dig) continue;
    const sStem = jaccard(stem, e.sig.stem);
    const sOpts = opts.size && e.sig.opts.size ? jaccard(opts, e.sig.opts) : 1;
    if (sStem >= 0.85 && sOpts >= 0.6 && sStem + sOpts > bestS) { bestS = sStem + sOpts; best = e; }
  }
  return best;
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const READ_PROMPT = `This is a photo taken with a phone camera. Transcribe every multiple-choice question that appears in it (each one usually has 4 options labeled a/b/c/d, A/B/C/D or 1-4).
Rules:
- Copy the question and each option exactly as written, in their original language. Write formulas in plain text (e.g. x^2, sqrt(3), 3/4).
- Do NOT answer the questions.
- If a question depends on a figure, table, graph or diagram, describe what it shows (values, labels, shapes) in "context". Otherwise leave "context" empty.
- Set "complete" to false if any part of the question or of an option is cut off, blurry or unreadable.
- List the questions in reading order.
Reply with JSON only, no markdown:
{"questions":[{"question":"...","context":"","options":[{"label":"a","text":"..."}],"complete":true}]}
If there is no multiple-choice question in the photo, reply {"questions":[]}.`;

function solvePrompt(e) {
  return `Answer this multiple-choice question. Exactly one option is correct.

Question: ${e.question}
${e.context ? `Context (figure/table described): ${e.context}\n` : ''}Options:
${e.options.map(o => `${o.label}) ${o.text}`).join('\n')}

Think it through carefully, then choose.
Also estimate, for a well-prepared student taking an exam:
- "difficulty": "easy", "medium" or "hard"
- "time_seconds": how many seconds it should take to answer (reading + solving)
- "needs_calculation": true if it requires doing calculations (numbers, formulas, operations), false if it is pure knowledge or reasoning
Reply with JSON only, no markdown:
{"reasoning":"1-2 short sentences","correct":"<label of the correct option>","confidence":0.0,"difficulty":"medium","time_seconds":30,"needs_calculation":false}`;
}

if (typeof module !== 'undefined') {
  module.exports = { norm, tokens, jaccard, normLabel, parseJSON, questionKey, findSame, solvePrompt };
}

// =================== App ===================
if (typeof document !== 'undefined') main();

function main() {
  const $ = s => document.querySelector(s);
  const video = $('#video'), statusEl = $('#status'), currentEl = $('#current');
  const historyEl = $('#history'), histCount = $('#histCount');

  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } },
  };

  const cfg = {
    apiKey: LS.get('apiKey', ''),
    reader: LS.get('reader', 'claude-haiku-5-5'),
    solver: LS.get('solver', 'claude-opus-5-5'),
    effort: LS.get('effort', 'high'),
    auto: LS.get('auto', '1') === '1',
  };
  if (LS.get('cfgv', '') !== '2') { // v2: el que razona pasa a Opus 5.5 con esfuerzo alto
    cfg.solver = 'claude-opus-5-5'; cfg.effort = 'high';
    LS.set('solver', cfg.solver); LS.set('effort', cfg.effort); LS.set('cfgv', '2');
  }

  const st = {
    running: false, frozen: false, reading: false,
    lastReadAt: 0, readThumb: null, prevThumb: null, stableSince: Date.now(),
    current: [],      // lo que se ve ahora a la derecha
    cache: loadCache(), // preguntas ya respondidas
    stream: null, wakeLock: null,
  };

  // ---------- Memoria de preguntas ----------
  function loadCache() {
    try {
      const arr = JSON.parse(LS.get('cache', '[]'));
      return Array.isArray(arr) ? arr.filter(e => e && e.status === 'done') : [];
    } catch (e) { return []; }
  }
  function saveCache() {
    const keep = st.cache.filter(e => e.status === 'done').slice(0, 300)
      .map(({ sig, ...rest }) => rest);
    LS.set('cache', JSON.stringify(keep));
  }

  // ---------- UI básica ----------
  function setStatus(msg, kind) { statusEl.textContent = msg; statusEl.className = 'pill ' + (kind || ''); }
  function syncButtons() {
    $('#btnAuto').classList.toggle('on', cfg.auto);
    $('#btnFreeze').classList.toggle('on', st.frozen);
    $('#btnFreeze').textContent = st.frozen ? '▶' : '❚❚';
  }

  // ---------- Cámara ----------
  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
      throw new Error('Este navegador no permite usar la cámara (abre la web con Safari y https).');
    if (st.stream) st.stream.getTracks().forEach(t => t.stop());
    // De más exigente a más simple: la app instalada en iOS a veces rechaza las restricciones de resolución
    const tries = [
      { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } },
      { audio: false, video: { facingMode: 'environment' } },
      { audio: false, video: true },
    ];
    let lastErr = null;
    st.stream = null;
    for (const c of tries) {
      try { st.stream = await navigator.mediaDevices.getUserMedia(c); break; }
      catch (e) { lastErr = e; if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) break; }
    }
    if (!st.stream) throw lastErr || new Error('No se pudo abrir la cámara');
    video.muted = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.srcObject = st.stream;
    st.running = true;
    try { await video.play(); }
    catch (e) { // la cámara SÍ está abierta; solo falta un toque para reproducir
      setStatus('Toca la imagen para ver la cámara', 'err');
      const once = () => { video.play().catch(() => { }); setStatus('Listo · apunta a una pregunta', 'ok'); };
      $('#camPane').addEventListener('click', once, { once: true });
    }
    keepAwake();
  }
  function cameraErrorText(e) {
    const name = (e && e.name) || '';
    const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    if (name === 'NotAllowedError' || name === 'SecurityError')
      return 'Permiso de cámara denegado. En el iPhone ve a Ajustes › Apps › Safari › Cámara y pon «Preguntar» o «Permitir».' +
        (standalone ? ' Después borra el icono de la pantalla de inicio y vuelve a añadirlo desde Safari.' : '');
    if (name === 'NotReadableError' || name === 'AbortError')
      return 'La cámara está ocupada por otra app (o por Safari). Cierra las demás apps que usen la cámara y pulsa de nuevo.';
    if (name === 'NotFoundError' || name === 'OverconstrainedError')
      return 'No se encontró ninguna cámara compatible.';
    return 'No se pudo abrir la cámara.';
  }
  async function keepAwake() {
    try { if ('wakeLock' in navigator) st.wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { }
  }
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !st.running) return;
    const tr = st.stream && st.stream.getVideoTracks()[0];
    try {
      if (!tr || tr.readyState === 'ended') await startCamera();
      else if (!st.frozen) await video.play();
      keepAwake();
    } catch (e) { setStatus('Cámara: ' + e.message, 'err'); }
  });

  function grabFrame(maxSide) {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return null;
    const s = Math.min(1, maxSide / Math.max(vw, vh));
    const c = document.createElement('canvas');
    c.width = Math.round(vw * s); c.height = Math.round(vh * s);
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    return c;
  }

  // Miniatura 32x24 en grises para detectar movimiento / cambio de escena
  const tcan = document.createElement('canvas'); tcan.width = 32; tcan.height = 24;
  const tctx = tcan.getContext('2d', { willReadFrequently: true });
  function thumb() {
    if (!video.videoWidth) return null;
    tctx.drawImage(video, 0, 0, 32, 24);
    const d = tctx.getImageData(0, 0, 32, 24).data, g = new Uint8Array(768);
    for (let i = 0; i < 768; i++) g[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) | 0;
    return g;
  }
  function tdiff(a, b) {
    if (!a || !b) return 255;
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return s / a.length;
  }

  // Bucle de movimiento: lee solo cuando la imagen está quieta y ha cambiado respecto a la última lectura
  setInterval(() => {
    if (!st.running) return;
    const now = Date.now(), cur = thumb();
    if (!cur) return;
    if (tdiff(cur, st.prevThumb) > 5) st.stableSince = now;
    st.prevThumb = cur;
    if (!cfg.auto || st.frozen || st.reading || !cfg.apiKey) return;
    if (now - st.lastReadAt < 1500) return;          // como mucho 1 lectura cada 1,5 s
    if (now - st.stableSince < 600) return;          // espera a que la imagen esté quieta (sin borrones)
    if (st.readThumb && tdiff(cur, st.readThumb) < 9) return; // misma escena que la última vez → no gastes
    readFrame();
  }, 200);

  // ---------- API de Claude ----------
  async function callClaude(model, content, maxTokens, effort) {
    let res;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': cfg.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify(Object.assign(
          { model, max_tokens: maxTokens, messages: [{ role: 'user', content }] },
          effort ? { output_config: { effort } } : {})),
      });
    } catch (e) { throw new Error('Sin conexión con la IA'); }
    let j = null;
    try { j = await res.json(); } catch (e) { }
    if (!res.ok) {
      const m = (j && j.error && j.error.message) || '';
      if (res.status === 401) throw new Error('API key no válida');
      if (/credit|balance|billing/i.test(m)) throw new Error('Sin saldo en la cuenta de Anthropic');
      if (res.status === 404 || /model/i.test(m)) throw new Error('Modelo no válido: ' + model);
      if (res.status === 429) throw new Error('Demasiadas peticiones, espera un poco');
      if (res.status === 529 || res.status >= 500) throw new Error('La IA está saturada, reintentando…');
      throw new Error(`Error ${res.status}: ${m.slice(0, 80)}`);
    }
    return (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  }

  // ---------- Paso 1: leer la imagen ----------
  async function readFrame() {
    if (st.reading) return;
    if (!cfg.apiKey) { openSettings(); return; }
    const c = grabFrame(1568);
    if (!c) return;
    st.reading = true;
    st.lastReadAt = Date.now();
    st.readThumb = thumb();
    setStatus('Leyendo…', 'busy');
    const t0 = performance.now();
    try {
      const b64 = c.toDataURL('image/jpeg', 0.85).split(',')[1];
      const txt = await callClaude(cfg.reader, [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } },
        { type: 'text', text: READ_PROMPT },
      ], 2500);
      const qs = (parseJSON(txt).questions || []).filter(q =>
        q && typeof q.question === 'string' && Array.isArray(q.options) && q.options.length >= 2);

      const visible = [];
      let nuevas = 0, repetidas = 0;
      for (const raw of qs) {
        const q = {
          question: raw.question.trim(),
          context: (raw.context || '').trim(),
          options: raw.options.map((o, i) => ({ label: String(o.label || 'abcd'[i] || i + 1).trim(), text: String(o.text || '').trim() })),
        };
        let e = findSame(st.cache, q);
        if (e) {
          repetidas++;
          e.hits = (e.hits || 1) + 1;
          e.seenAt = Date.now();
          if (e.status === 'error') solve(e);           // si falló antes, reintenta
          if (!visible.includes(e)) visible.push(e);
        } else if (raw.complete === false) {
          visible.push({ incomplete: true, question: q.question });
        } else {
          nuevas++;
          e = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), ...q,
                status: 'pending', hits: 1, seenAt: Date.now() };
          st.cache.unshift(e);
          visible.push(e);
          solve(e);
        }
      }
      const secs = ((performance.now() - t0) / 1000).toFixed(1);
      if (visible.length) {
        st.current = visible;
        const parts = [];
        if (nuevas) parts.push(`${nuevas} nueva${nuevas > 1 ? 's' : ''}`);
        if (repetidas) parts.push(`${repetidas} ya respondida${repetidas > 1 ? 's' : ''}`);
        setStatus(`✓ ${parts.join(' · ') || 'pregunta cortada'} · ${secs}s`, 'ok');
      } else {
        setStatus('No veo ninguna pregunta', '');
      }
      render();
    } catch (err) {
      setStatus(err.message, 'err');
      st.readThumb = null; // permite reintentar en la siguiente vuelta
    } finally {
      st.reading = false;
    }
  }

  // ---------- Paso 2: razonar la respuesta (solo preguntas nuevas) ----------
  async function solve(e) {
    e.status = 'pending'; e.error = '';
    render();
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const txt = await callClaude(cfg.solver, [{ type: 'text', text: solvePrompt(e) }], 32000, cfg.effort || undefined);
        const r = parseJSON(txt);
        let idx = e.options.findIndex(o => normLabel(o.label) === normLabel(r.correct));
        if (idx < 0) { // por si devuelve el texto en vez de la letra
          const want = norm(r.correct);
          idx = e.options.findIndex(o => norm(o.text) === want);
        }
        if (idx < 0) throw new Error('Respuesta no reconocida');
        e.correctIdx = idx;
        e.difficulty = ['easy', 'medium', 'hard'].includes(r.difficulty) ? r.difficulty : null;
        e.time = Number.isFinite(+r.time_seconds) && +r.time_seconds > 0 ? Math.round(+r.time_seconds) : null;
        e.calc = typeof r.needs_calculation === 'boolean' ? r.needs_calculation : null;
        e.confidence = typeof r.confidence === 'number' ? r.confidence : null;
        e.status = 'done';
        saveCache();
        render();
        return;
      } catch (err) {
        e.status = 'error'; e.error = err.message;
        if (!/saturada|conexión/.test(err.message)) break;
        await new Promise(r => setTimeout(r, 1500));
      }
    }
    render();
  }

  // ---------- Pintar el panel derecho ----------
  function fmtTime(sec) {
    if (sec < 60) return `~${sec} s`;
    const m = Math.floor(sec / 60), r = Math.round((sec % 60) / 15) * 15;
    return r ? `~${m} min ${r} s` : `~${m} min`;
  }
  function metaHTML(e) {
    const chips = [];
    if (e.difficulty) {
      const t = { easy: 'Fácil', medium: 'Media', hard: 'Difícil' }[e.difficulty];
      chips.push(`<span class="chip d-${e.difficulty}">Dificultad: ${t}</span>`);
    }
    if (e.time) chips.push(`<span class="chip">⏱ ${fmtTime(e.time)}</span>`);
    if (e.calc != null) chips.push(`<span class="chip ${e.calc ? 'calc' : ''}">${e.calc ? '🧮 Necesita cálculos' : 'Sin cálculos'}</span>`);
    return chips.length ? `<div class="meta">${chips.join('')}</div>` : '';
  }

  function cardHTML(e, i, total) {
    if (e.incomplete) {
      return `<article class="q"><div class="qhead">Pregunta ${total > 1 ? i + 1 : ''}<span class="badge warn">cortada</span></div>
        <p class="qtext">${esc(e.question)}</p>
        <p class="incomplete">Encuadra la pregunta entera (con las 4 opciones) para responderla.</p></article>`;
    }
    const repeated = e.hits > 1 && e.status === 'done';
    let ans;
    if (e.status === 'done') {
      const op = e.options[e.correctIdx];
      const conf = e.confidence != null ? `<span class="conf">${Math.round(e.confidence * 100)}%</span>` : '';
      ans = `<div class="answer"><span class="lbl">${esc(op.label)})</span> ${esc(op.text)}${conf}</div>${metaHTML(e)}`;
    } else if (e.status === 'error') {
      ans = `<div class="answer error" data-retry="${esc(e.id)}">⚠︎ ${esc(e.error)} — toca para reintentar</div>`;
    } else {
      ans = `<div class="answer pending">Pensando la respuesta… <span class="conf">(${esc(cfg.solver.replace('claude-', ''))}, esfuerzo ${esc(cfg.effort || 'normal')})</span></div>`;
    }
    const opts = `<ol class="opts">${e.options.map((o, k) =>
      `<li class="${e.status === 'done' && k === e.correctIdx ? 'ok' : ''}">${esc(o.label)}) ${esc(o.text)}</li>`).join('')}</ol>`;
    return `<article class="q">
      <div class="qhead">Pregunta${total > 1 ? ' ' + (i + 1) : ''}${repeated ? '<span class="badge">ya respondida</span>' : ''}</div>
      <p class="qtext">${esc(e.question)}</p>
      ${e.context ? `<p class="ctx">${esc(e.context)}</p>` : ''}
      ${ans}
      ${opts}
    </article>`;
  }

  function render() {
    if (st.current.length) {
      currentEl.innerHTML = st.current.map((e, i) => cardHTML(e, i, st.current.length)).join('');
    }
    const done = st.cache.filter(e => e.status === 'done');
    histCount.textContent = done.length;
    historyEl.innerHTML = done.slice(0, 100).map(e => {
      const op = e.options[e.correctIdx] || {};
      return `<div class="h"><div class="hq">${esc(e.question)}</div><div class="ha">${esc(op.label)}) ${esc(op.text)}</div></div>`;
    }).join('');
  }

  currentEl.addEventListener('click', ev => {
    const el = ev.target.closest('[data-retry]');
    if (!el) return;
    const e = st.cache.find(x => x.id === el.dataset.retry);
    if (e) solve(e);
  });

  // ---------- Ajustes ----------
  function openSettings() {
    $('#inKey').value = cfg.apiKey;
    $('#inReader').value = cfg.reader;
    $('#inSolver').value = cfg.solver;
    $('#inEffort').value = cfg.effort;
    $('#settings').classList.add('open');
  }
  function closeSettings() { $('#settings').classList.remove('open'); }
  $('#btnSettings').onclick = openSettings;
  $('#btnCloseSettings').onclick = closeSettings;
  $('#btnSaveSettings').onclick = () => {
    cfg.apiKey = $('#inKey').value.trim();
    cfg.reader = $('#inReader').value.trim() || 'claude-haiku-5-5';
    cfg.solver = $('#inSolver').value.trim() || 'claude-opus-5-5';
    cfg.effort = $('#inEffort').value;
    LS.set('apiKey', cfg.apiKey); LS.set('reader', cfg.reader); LS.set('solver', cfg.solver); LS.set('effort', cfg.effort);
    closeSettings();
    st.readThumb = null;
    setStatus(cfg.apiKey ? 'Listo · apunta a una pregunta' : 'Falta la API key', cfg.apiKey ? 'ok' : 'err');
  };

  // ---------- Botones ----------
  $('#btnAuto').onclick = () => {
    cfg.auto = !cfg.auto; LS.set('auto', cfg.auto ? '1' : '0'); syncButtons();
    setStatus(cfg.auto ? 'Lectura automática activada' : 'Automático desactivado · usa el botón blanco', '');
  };
  $('#btnRead').onclick = () => { st.readThumb = null; readFrame(); };
  $('#btnFreeze').onclick = () => {
    st.frozen = !st.frozen;
    if (st.frozen) video.pause(); else video.play().catch(() => { });
    syncButtons();
    setStatus(st.frozen ? 'Imagen congelada' : 'En directo', '');
  };
  $('#btnClear').onclick = () => {
    if (!confirm('¿Borrar todas las preguntas guardadas?')) return;
    st.cache = []; st.current = []; saveCache();
    currentEl.innerHTML = '<div class="empty">Historial borrado.</div>';
    render();
  };

  $('#btnStart').onclick = async () => {
    $('#startErr').textContent = '';
    try {
      await startCamera();
      $('#start').style.display = 'none';
      if (!cfg.apiKey) { openSettings(); setStatus('Falta la API key', 'err'); }
      else setStatus('Listo · apunta a una pregunta', 'ok');
    } catch (e) {
      $('#startErr').textContent = cameraErrorText(e) + ` [${(e && e.name) || 'Error'}: ${(e && e.message) || ''}]`;
      $('#btnStart').textContent = 'Reintentar';
    }
  };

  syncButtons();
  render();
}
