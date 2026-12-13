'use strict';
const $ = (id) => document.getElementById(id);
const radio = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
const setRadio = (name, value) => { document.querySelector(`input[name="${name}"][value="${value}"]`).checked = true; };

const MAX_THUMB = 2 * 1024 * 1024;
let thumbFile = null;
let thumbUrl = null;
let port = null;

const EXAMPLE = () => {
  const d = new Date(Date.now() + 7 * 864e5);
  const p = (n) => String(n).padStart(2, '0');
  return {
    titulo: 'Título Obrigatório do Vídeo',
    descricao: 'Descrição do vídeo.\nPode conter quebras de linha e links.',
    tags: ['tag1', 'tag2', 'tag3'],
    monetizacao: 'ativado',
    adequacao_publicidade: true,
    visibilidade: { tipo: 'programado', data: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, hora: '18:00' },
  };
};

/* ---------- Normalização do JSON ---------- */
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const keyed = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [slug(k), v]));
const pick = (obj, ...keys) => keys.map((k) => obj[k]).find((v) => v !== undefined);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const truthy = (v) => v === true || ['true', 'sim', 'on', 'ativado', 'ativada', '1', 'yes'].includes(slug(v ?? ''));

function text(v, name) {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') throw new Error(`"${name}" deve ser um texto.`);
  return v.replace(/\r\n?/g, '\n');
}

function parseTags(v) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) && typeof v !== 'string') throw new Error('"tags" deve ser lista ou texto separado por vírgulas.');
  const list = (Array.isArray(v) ? v : [v]).flatMap((t) => String(t).split(','));
  return [...new Set(list.map((t) => t.trim()).filter(Boolean))];
}

function parseMonet(v) {
  if (v === true) return 'ativado';
  if (v === false) return 'desativado';
  const s = slug(v ?? '');
  if (['ativado', 'ativada', 'on', 'true', 'sim'].includes(s)) return 'ativado';
  if (['desativado', 'desativada', 'off', 'false', 'nao'].includes(s)) return 'desativado';
  if (['', 'embranco', 'deixarembranco', 'naoselecionar'].includes(s)) return '';
  throw new Error(`Valor de "monetizacao" não reconhecido: ${v}`);
}

function parseVisType(v) {
  const s = slug(v ?? '');
  const map = { '': '', naoalterar: '', publico: 'publico', public: 'publico', naolistado: 'nao_listado', unlisted: 'nao_listado',
    privado: 'privado', private: 'privado', programado: 'programado', programar: 'programado', agendado: 'programado', schedule: 'programado', scheduled: 'programado' };
  if (!(s in map)) throw new Error(`Visibilidade não reconhecida: ${v}`);
  return map[s];
}

function parseDate(v) {
  if (!v) return '';
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [, d, mo, y] = m;
  else throw new Error(`Data inválida: "${s}". Use AAAA-MM-DD ou DD/MM/AAAA.`);
  const date = new Date(+y, mo - 1, +d);
  if (date.getMonth() !== mo - 1 || date.getDate() !== +d) throw new Error(`Essa data não existe: ${s}`);
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseTime(v) {
  if (!v) return '';
  const m = String(v).trim().match(/^(\d{1,2})[:h](\d{2})$/i);
  if (!m || +m[1] > 23 || +m[2] > 59) throw new Error(`Hora inválida: "${v}". Use HH:mm.`);
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function normalize(raw) {
  if (!isObj(raw)) throw new Error('O JSON precisa ser um objeto { ... }.');
  const o = keyed(raw);
  let ad = pick(o, 'adequacaopublicidade', 'adequacaoparapublicidade', 'adequacao', 'adsuitability');
  if (isObj(ad)) {
    const a = keyed(ad);
    ad = truthy(a.nenhumadasopcoes) && truthy(a.enviarclassificacao ?? true);
  }
  let vis = pick(o, 'visibilidade', 'visibility');
  const v = isObj(vis) ? keyed(vis) : { tipo: vis };
  const tipo = parseVisType(pick(v, 'tipo', 'type'));
  return {
    titulo: text(pick(o, 'titulo', 'title'), 'titulo').replace(/\n/g, ' ').trim(),
    descricao: text(pick(o, 'descricao', 'description'), 'descricao'),
    tags: parseTags(o.tags),
    monetizacao: parseMonet(pick(o, 'monetizacao', 'monetization')),
    adequacao_publicidade: truthy(ad),
    visibilidade: {
      tipo,
      data: tipo === 'programado' ? parseDate(pick(v, 'data', 'date') ?? o.data) : '',
      hora: tipo === 'programado' ? parseTime(pick(v, 'hora', 'time') ?? o.hora) : '',
    },
  };
}

const tagsLength = (tags) => tags.reduce((n, t) => n + t.length + (/\s/.test(t) ? 2 : 0), 0) + Math.max(0, tags.length - 1);

function problems(cfg) {
  const out = [];
  const v = cfg.visibilidade;
  if (!cfg.titulo) out.push('O campo "titulo" é obrigatório.');
  if (cfg.titulo.length > 100) out.push('Título passa de 100 caracteres.');
  if (cfg.descricao.length > 5000) out.push('Descrição passa de 5000 caracteres.');
  if (/[<>]/.test(cfg.titulo + cfg.descricao)) out.push('O YouTube não aceita < ou > no título/descrição.');
  if (tagsLength(cfg.tags) > 500) out.push('As tags passam de 500 caracteres.');
  if (v.tipo === 'programado') {
    if (!v.data || !v.hora) out.push('Para "programado", informe data e hora.');
    else if (new Date(`${v.data}T${v.hora}`) <= new Date()) out.push('A data/hora programada precisa estar no futuro.');
  }
  return out;
}

/* ---------- Sincronização JSON <-> campos ---------- */
function message(el, type, msg) { el.className = `msg ${type}`; el.textContent = msg; }

function formConfig() {
  const tipo = radio('vis');
  return {
    titulo: $('titulo').value,
    descricao: $('descricao').value,
    tags: parseTags($('tags').value),
    monetizacao: radio('monet'),
    adequacao_publicidade: $('adequacao').checked,
    visibilidade: { tipo, data: tipo === 'programado' ? $('data').value : '', hora: tipo === 'programado' ? $('hora').value : '' },
  };
}

function toJson(cfg) {
  const v = cfg.visibilidade;
  const out = { ...cfg, visibilidade: v.tipo === 'programado' ? v : v.tipo };
  return JSON.stringify(out, null, 2);
}

function fillForm(cfg) {
  $('titulo').value = cfg.titulo;
  $('descricao').value = cfg.descricao;
  $('tags').value = cfg.tags.join(', ');
  setRadio('monet', cfg.monetizacao);
  $('adequacao').checked = cfg.adequacao_publicidade;
  setRadio('vis', cfg.visibilidade.tipo);
  $('data').value = cfg.visibilidade.data;
  $('hora').value = cfg.visibilidade.hora;
  showClock();
}

function refreshUi() {
  const cfg = formConfig();
  $('cTitulo').textContent = `${$('titulo').value.length}/100`;
  $('cDescricao').textContent = `${$('descricao').value.length}/5000`;
  $('cTags').textContent = `${tagsLength(cfg.tags)}/500`;
  $('titulo').classList.toggle('invalid', !cfg.titulo.trim());
  const monetOn = cfg.monetizacao === 'ativado';
  $('adequacao').disabled = !monetOn;
  $('adequacao').closest('fieldset').classList.toggle('disabled', !monetOn);
  $('adBadge').hidden = monetOn;
  $('schedule').hidden = cfg.visibilidade.tipo !== 'programado';
  renderPreview(cfg);
}

/* ---------- Prévia ao vivo ---------- */
const VIS_LABEL = { publico: 'Público', nao_listado: 'Não listado', privado: 'Privado', programado: 'Programado' };

function scheduleLabel({ tipo, data, hora }) {
  if (tipo !== 'programado' || !data || !hora) return VIS_LABEL[tipo] || '';
  const day = new Date(`${data}T12:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace(' de ', ' ').replace('.', '');
  return `${day}, ${hora}`;
}

function renderPreview(cfg) {
  const title = cfg.titulo.trim();
  $('pvTitle').textContent = title || 'O título do seu vídeo aparece aqui';
  $('pvTitle').classList.toggle('empty', !title);
  $('pvDesc').textContent = cfg.descricao;
  $('stageBadge').textContent = scheduleLabel(cfg.visibilidade);

  const items = [
    ['Título', !!title],
    ['Descrição', !!cfg.descricao],
    ['Thumbnail', !!thumbFile],
    [cfg.tags.length ? `${cfg.tags.length} ${cfg.tags.length > 1 ? 'tags' : 'tag'}` : 'Tags', !!cfg.tags.length],
    ['Monetização', !!cfg.monetizacao],
    ['Classificação', cfg.monetizacao === 'ativado' && cfg.adequacao_publicidade],
    ['Visibilidade', !!cfg.visibilidade.tipo],
  ];
  $('readiness').replaceChildren(...items.map(([label, on]) => Object.assign(document.createElement('li'),
    { textContent: label, className: on ? 'on' : '', title: on ? 'Será preenchido' : 'Será pulado' })));
  $('tagChips').replaceChildren(...cfg.tags.map((t) => Object.assign(document.createElement('span'), { textContent: t })));
}

const save = () => chrome.storage.local.set({ draft: $('json').value });

/** Lê o textarea; devolve a config normalizada ou null. */
function readJson() {
  const raw = $('json').value;
  $('json').classList.remove('invalid');
  if (!raw.trim()) { message($('jsonMsg'), '', ''); return null; }
  try {
    const cfg = normalize(JSON.parse(raw));
    const issues = problems(cfg);
    if (/"thumbnail"\s*:/i.test(raw)) issues.push('"thumbnail" no JSON é ignorada: use o botão "Escolher thumbnail".');
    message($('jsonMsg'), issues.length ? 'warn' : 'ok', issues.length ? issues.join('\n') : '✓ JSON válido');
    return cfg;
  } catch (err) {
    let detail = err.message;
    const pos = detail.match(/position (\d+)/);
    if (pos && !/line \d+/.test(detail)) detail += ` (linha ${raw.slice(0, +pos[1]).split('\n').length})`;
    message($('jsonMsg'), 'error', `Erro no JSON: ${detail}`);
    $('json').classList.add('invalid');
    return null;
  }
}

function fromJson() {
  const cfg = readJson();
  if (cfg) fillForm(cfg);
  else if (!$('json').value.trim()) fillForm(normalize({}));
  refreshUi();
  save();
}

function fromForm() {
  refreshUi();
  $('json').value = toJson(formConfig());
  readJson();
  save();
}

/* ---------- Thumbnail ---------- */
function renderThumb() {
  document.querySelectorAll('.thumb-preview').forEach((box) => {
    box.textContent = '';
    box.hidden = !thumbFile;
    if (!thumbFile) return;
    const img = Object.assign(document.createElement('img'), { src: thumbUrl, alt: 'Prévia da thumbnail' });
    const info = Object.assign(document.createElement('div'), { className: 'info' });
    info.textContent = `${thumbFile.name} (${(thumbFile.size / 1048576).toFixed(2)} MB)`;
    if (thumbFile.size > MAX_THUMB) {
      info.append(Object.assign(document.createElement('span'), { className: 'big', textContent: '⚠️ Acima de 2 MB: o YouTube pode recusar.' }));
    }
    const x = Object.assign(document.createElement('button'), { type: 'button', className: 'small', textContent: 'X', title: 'Remover thumbnail' });
    x.onclick = () => setThumb(null);
    box.append(img, info, x);
  });
}

function setThumb(file) {
  if (thumbUrl) URL.revokeObjectURL(thumbUrl);
  thumbFile = file;
  thumbUrl = file ? URL.createObjectURL(file) : null;
  $('thumbInput').value = '';
  renderThumb();
  $('stageImg').hidden = !file;
  $('stageRemove').hidden = !file;
  if (file) $('stageImg').src = thumbUrl;
  $('stage').classList.toggle('filled', !!file);
  refreshUi();
}

const toBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = () => reject(new Error('Não foi possível ler a thumbnail.'));
  reader.readAsDataURL(file);
});

/* ---------- Aba ativa e execução ---------- */
async function activeStudioTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.url?.startsWith('https://studio.youtube.com/') ? tab : null;
}

async function updateStatus() {
  const tab = await activeStudioTab();
  $('tabStatus').className = `status ${tab ? 'on' : 'off'}`;
  $('tabStatus').textContent = tab ? '● Studio conectado' : '● Abra o YouTube Studio';
}

const ICONS = { run: '⏳', ok: '✅', skip: '⏭️', warn: '⚠️', error: '❌', done: '🎉' };
function log(status, msg, id) {
  let li = id && $('log').querySelector(`[data-id="${id}"]`);
  if (!li) {
    li = document.createElement('li');
    if (id) li.dataset.id = id;
    $('log').append(li);
  }
  li.className = status;
  li.textContent = `${ICONS[status] || '•'} ${msg}`;
  li.scrollIntoView({ block: 'nearest' });
  if ($('btnRun').disabled) {
    const finished = $('log').querySelectorAll('li:not(.run)').length;
    setProgress(status === 'done' ? 100 : Math.min(94, (finished / 8) * 100));
  }
  if (status === 'done') celebrate();
}

const setProgress = (pct) => { $('bar').style.width = `${pct}%`; };

/** Uma única comemoração quando tudo dá certo. */
function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = $('confetti');
  const ctx = canvas.getContext('2d');
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const colors = ['#ff4d6d', '#5ce1e6', '#ffc857', '#a78bfa', '#ffffff'];
  const bits = Array.from({ length: 130 }, (_, i) => ({
    x: innerWidth / 2, y: innerHeight - 50,
    vx: (Math.random() - 0.5) * 11, vy: -Math.random() * 15 - 5,
    size: Math.random() * 6 + 4, spin: Math.random() * 6, color: colors[i % colors.length],
  }));
  const start = performance.now();
  (function frame(now) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (now - start > 2200) return;
    ctx.globalAlpha = Math.min(1, (2200 - (now - start)) / 600);
    for (const b of bits) {
      b.x += b.vx; b.y += b.vy; b.vy += 0.32; b.vx *= 0.99; b.spin += 0.18;
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x, b.y, b.size, b.size * Math.abs(Math.cos(b.spin)) + 1);
    }
    requestAnimationFrame(frame);
  })(start);
}

function setRunning(on) {
  $('btnRun').disabled = on;
  $('btnCancel').hidden = !on;
  $('btnCancel').disabled = false;
  $('runLabel').textContent = on ? 'Preenchendo…' : 'Preencher YouTube Studio';
  if (on) setProgress(4);
  else setTimeout(() => { if (!$('btnRun').disabled) setProgress(0); }, 1200);
}

async function ensureContentScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'PING' });
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  }
}

async function run() {
  if ($('btnRun').disabled) return;
  setRunning(true);
  $('log').textContent = '';
  try {
    if ($('json').value.trim() && !readJson()) throw new Error('Corrija o JSON antes de continuar.');
    const cfg = normalize(formConfig());
    const issues = problems(cfg);
    if (issues.length) throw new Error(issues.join(' '));
    const tab = await activeStudioTab();
    if (!tab) throw new Error('A aba ativa não é o studio.youtube.com.');

    const thumbnail = thumbFile ? { name: thumbFile.name, type: thumbFile.type, base64: await toBase64(thumbFile) } : null;
    await ensureContentScript(tab.id);

    port = chrome.tabs.connect(tab.id, { name: 'ytaf', frameId: 0 });
    let finished = false;
    port.onMessage.addListener((m) => {
      if (m.type === 'LOG') log(m.status, m.message, m.id);
      if (m.type === 'END') { finished = true; port.disconnect(); port = null; setRunning(false); }
    });
    port.onDisconnect.addListener(() => {
      if (!finished) log('error', 'Conexão com a página perdida (aba recarregada ou fechada).');
      port = null;
      setRunning(false);
    });
    port.postMessage({ type: 'RUN', config: cfg, thumbnail });
  } catch (err) {
    log('error', err.message);
    setRunning(false);
  }
}

/* ---------- Hora no formato 24h (independe do idioma do sistema) ---------- */
function buildClock() {
  for (const [id, total] of [['horaH', 24], ['horaM', 60]]) {
    for (let i = 0; i < total; i++) {
      const v = String(i).padStart(2, '0');
      $(id).add(new Option(v, v));
    }
    // 'input' no próprio select roda antes da sincronização delegada em #accBody.
    $(id).addEventListener('input', () => {
      if (id === 'horaH' && $('horaH').value && !$('horaM').value) $('horaM').value = '00';
      const h = $('horaH').value;
      const m = $('horaM').value;
      $('hora').value = h && m ? `${h}:${m}` : '';
    });
  }
}

function showClock() {
  const [h = '', m = ''] = $('hora').value.split(':');
  $('horaH').value = h;
  $('horaM').value = m;
}

/* ---------- Eventos ---------- */
buildClock();
$('json').addEventListener('input', fromJson);
$('accBody').addEventListener('input', (e) => { if (e.target.type !== 'file') fromForm(); });
$('accBody').addEventListener('change', (e) => { if (e.target.type !== 'file') fromForm(); });
$('accToggle').addEventListener('click', () => {
  const open = $('accBody').hidden;
  $('accBody').hidden = !open;
  $('accArrow').textContent = open ? '▼' : '▶';
  $('accToggle').setAttribute('aria-expanded', String(open));
});
$('btnExample').addEventListener('click', () => { $('json').value = JSON.stringify(EXAMPLE(), null, 2); fromJson(); });
$('btnFormat').addEventListener('click', () => {
  try { $('json').value = JSON.stringify(JSON.parse($('json').value), null, 2); } catch { /* o erro é exibido abaixo */ }
  fromJson();
});
$('btnClear').addEventListener('click', () => { $('json').value = ''; fromJson(); });
document.querySelectorAll('.pick-thumb').forEach((b) => b.addEventListener('click', () => $('thumbInput').click()));
function chooseThumb(file) {
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return log('error', 'Use uma imagem PNG, JPG ou WEBP.');
  setThumb(file);
}
$('thumbInput').addEventListener('change', () => chooseThumb($('thumbInput').files[0]));
$('stageRemove').addEventListener('click', () => setThumb(null));
// Arrastar e soltar em qualquer lugar do painel.
document.addEventListener('dragover', (e) => { e.preventDefault(); $('stage').classList.add('over'); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('stage').classList.remove('over'); });
document.addEventListener('drop', (e) => {
  e.preventDefault();
  $('stage').classList.remove('over');
  chooseThumb(e.dataTransfer.files[0]);
});
$('btnRun').addEventListener('click', run);
$('btnCancel').addEventListener('click', () => { $('btnCancel').disabled = true; port?.postMessage({ type: 'CANCEL' }); });
chrome.tabs.onActivated.addListener(updateStatus);
chrome.tabs.onUpdated.addListener(updateStatus);
chrome.windows?.onFocusChanged.addListener(updateStatus);

chrome.storage.local.get('draft').then(({ draft }) => {
  if (draft && !$('json').value) { $('json').value = draft; fromJson(); }
});
refreshUi();
updateStatus();
