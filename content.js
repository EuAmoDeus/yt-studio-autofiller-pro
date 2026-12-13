'use strict';
(() => {
  if (window.__ytafLoaded) return; // evita listeners duplicados em reinjeção
  window.__ytafLoaded = true;

  const TIMEOUT = 10000;
  let running = false;
  let cancelled = false;
  let port = null;
  let issues = 0;

  class Cancelled extends Error {}
  const check = () => { if (cancelled) throw new Cancelled(); };
  const sleep = async (ms) => { check(); await new Promise((r) => setTimeout(r, ms)); check(); };

  const log = (status, message, id) => {
    if (status === 'warn' || status === 'error') issues++;
    try { port?.postMessage({ type: 'LOG', status, message, id }); } catch { /* painel fechado */ }
  };

  /* ---------- Busca no DOM (inclui Shadow DOM) ---------- */
  const shadowOf = (el) => el.shadowRoot
    || (el.tagName.includes('-') && globalThis.chrome?.dom?.openOrClosedShadowRoot?.(el)) || null;

  function deepAll(selector, root = document) {
    const found = [...root.querySelectorAll(selector)];
    const walk = (node) => {
      for (const el of node.querySelectorAll('*')) {
        const shadow = shadowOf(el);
        if (shadow) { found.push(...shadow.querySelectorAll(selector)); walk(shadow); }
      }
    };
    if (!found.length) {
      const own = root.nodeType === 1 && shadowOf(root);
      if (own) { found.push(...own.querySelectorAll(selector)); walk(own); }
      walk(root);
    }
    return found;
  }

  const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

  /** Seletores em ordem de prioridade. */
  function find(selectors, { root = document, hidden = false } = {}) {
    for (const sel of selectors) {
      const el = deepAll(sel, root).find((e) => hidden || visible(e));
      if (el) return el;
    }
    return null;
  }

  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const labelOf = (el) => norm(`${el.getAttribute('aria-label') || ''} ${el.textContent || ''}`);
  const byText = (selector, pattern, root = document) =>
    deepAll(selector, root).find((el) => visible(el) && (pattern.test(labelOf(el)) || pattern.test(norm(el.textContent))));

  function waitFor(getter, desc, timeout = TIMEOUT) {
    return new Promise((resolve, reject) => {
      let done = false;
      let observer, interval, timer, pending;
      const finish = (fn, value) => {
        done = true;
        observer?.disconnect(); clearInterval(interval); clearTimeout(timer); clearTimeout(pending);
        fn(value);
      };
      const test = () => {
        if (done) return;
        if (cancelled) return finish(reject, new Cancelled());
        try { const v = getter(); if (v) finish(resolve, v); } catch (e) { finish(reject, e); }
      };
      // Agrupa rajadas de mutações para não varrer o DOM do Studio a cada alteração.
      observer = new MutationObserver(() => { if (!pending) pending = setTimeout(() => { pending = 0; test(); }, 100); });
      observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
      interval = setInterval(test, 250);
      timer = setTimeout(() => finish(reject, new Error(`Tempo esgotado (${timeout / 1000}s) esperando: ${desc}`)), timeout);
      test();
    });
  }

  const click = async (el) => {
    check();
    el.scrollIntoView({ block: 'center' });
    await sleep(100);
    el.click();
    await sleep(300);
  };

  const fire = (el, type, Ctor = Event, extra = {}) => el.dispatchEvent(new Ctor(type, { bubbles: true, composed: true, ...extra }));
  const pressEnter = (el) => ['keydown', 'keypress', 'keyup'].forEach((t) =>
    fire(el, t, KeyboardEvent, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13 }));

  const isDisabled = (el) => el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true'
    || !!el.querySelector('button[disabled], button[aria-disabled="true"]');

  function setInput(input, value) {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    fire(input, 'input');
    fire(input, 'change');
  }

  /* ---------- Contexto e etapas ---------- */
  const dialog = () => {
    const d = document.querySelector('ytcp-uploads-dialog');
    return d && find(['#next-button', '#done-button', '#title-textarea', 'ytcp-stepper', '#back-button'], { root: d }) ? d : null;
  };
  const scope = () => dialog() || document.querySelector('ytcp-video-metadata-editor') || document;

  const stepButtons = () => deepAll('ytcp-stepper [id^="step-badge"], ytcp-stepper [role="tab"]', dialog() || document);
  const STEP = {
    details: /detalhes|details/,
    monetization: /monetiz/,
    adsuitability: /adequacao|ad suitability/,
    elements: /elementos|elements/,
    checks: /verificac|checks/,
    visibility: /visibilidade|visibility/,
  };
  const stepButton = (name) => stepButtons().find((b) => STEP[name].test(labelOf(b)));
  const activeBadge = () => stepButtons().find((b) => b.getAttribute('aria-selected') === 'true'
    || b.getAttribute('aria-current') === 'step' || b.hasAttribute('active'));

  const CONTENT = [
    ['visibility', ['ytcp-video-visibility-select', 'tp-yt-paper-radio-button[name="PUBLIC"]']],
    ['adsuitability', ['ytpp-self-certification-questionnaire', 'ytcp-uploads-content-ratings', '#submit-questionnaire-button']],
    ['monetization', ['ytcp-video-monetization', 'ytcp-uploads-monetization']],
    ['details', ['#title-textarea']],
    ['elements', ['ytcp-uploads-video-elements']],
    ['checks', ['ytcp-uploads-checks']],
  ];
  function currentStep() {
    const root = dialog() || document;
    const byContent = CONTENT.find(([, sels]) => find(sels, { root }));
    if (byContent) return byContent[0];
    const badge = activeBadge();
    return (badge && Object.keys(STEP).find((k) => STEP[k].test(labelOf(badge)))) || 'unknown';
  }
  const stepSignature = () => `${currentStep()}|${stepButtons().indexOf(activeBadge())}`;

  async function clickNext() {
    const next = await waitFor(() => {
      const b = find(['#next-button'], { root: dialog() || document });
      return b && !isDisabled(b) ? b : null;
    }, 'botão "Avançar" habilitado', 30000);
    const before = stepSignature();
    await click(next);
    await waitFor(() => stepSignature() !== before,
      'a próxima etapa abrir (verifique campos obrigatórios pendentes, como "conteúdo para crianças")');
    await sleep(600);
  }

  async function advanceTo(target) {
    for (let i = 0; i < 8; i++) {
      if (currentStep() === target) return;
      await clickNext();
    }
    throw new Error(`Não encontrei a etapa "${target}".`);
  }

  /* ---------- Detalhes ---------- */
  const textOf = (el) => (el.innerText || el.textContent || '').replace(/ /g, ' ');
  const squash = (s) => s.replace(/\s+/g, '');

  async function setEditable(box, value) {
    box.scrollIntoView({ block: 'center' });
    box.focus();
    const selectAll = () => {
      const range = document.createRange();
      range.selectNodeContents(box);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    };
    selectAll();
    document.execCommand('delete');
    // Texto com quebras de linha: textContent preserva exatamente os "\n".
    if (value.includes('\n') || !document.execCommand('insertText', false, value) || squash(textOf(box)) !== squash(value)) {
      box.textContent = value;
    }
    fire(box, 'input', InputEvent, { inputType: 'insertText', data: value });
    fire(box, 'change');
    fire(box, 'keyup', KeyboardEvent);
    box.blur();
    fire(box, 'blur', FocusEvent);
    await sleep(500);
    if (squash(textOf(box)) !== squash(value)) throw new Error('O texto não ficou como esperado; confira o campo.');
  }

  const textbox = (containers) => waitFor(
    () => find(containers.flatMap((c) => [`${c} #textbox[contenteditable="true"]`, `${c} #textbox`]), { root: scope() }),
    `campo ${containers[0]}`);

  async function setThumbnail({ name, type, base64 }) {
    const input = await waitFor(() => find([
      'ytcp-thumb-editor input#file-loader',
      'ytcp-video-thumbnail-with-info input#file-loader',
      'ytcp-video-custom-still-editor input#file-loader',
      'ytcp-thumbnail-editor input[type="file"]',
      'input#file-loader[accept*="image"]',
    ], { root: scope(), hidden: true }), 'campo de upload da thumbnail');
    if (input.disabled) throw new Error('Upload de thumbnail desabilitado (o canal precisa estar verificado).');

    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], name, { type }));
    input.files = dt.files;
    fire(input, 'input');
    fire(input, 'change');
    const area = () => find(['ytcp-video-thumbnail-editor', 'ytcp-thumbnail-editor', 'ytcp-thumbnails-compact-editor', 'ytcp-video-thumbnail-with-info'], { root: scope() });
    try {
      await waitFor(() => area() && deepAll('img[src^="blob:"], img[src^="data:"]', area()).some(visible), 'prévia da thumbnail', 8000);
      return true;
    } catch (e) {
      if (e instanceof Cancelled) throw e;
      return false;
    }
  }

  const TAG_INPUT = [
    '#tags-container input#text-input',
    'ytcp-free-form-chip-bar input#text-input',
    'ytcp-free-form-tags input#text-input',
    'input[aria-label="Tags"]',
    'input[aria-label*="Tags" i]',
  ];

  async function setTags(tags) {
    const root = scope();
    let input = find(TAG_INPUT, { root });
    if (!input) {
      const more = find(['#toggle-button'], { root }) || byText('ytcp-button, button', /mostrar mais|show more/, root);
      if (!more) throw new Error('Botão "Mostrar mais" não encontrado.');
      await click(more);
      input = await waitFor(() => find(TAG_INPUT, { root: scope() }), 'campo de tags');
    }
    input.scrollIntoView({ block: 'center' });
    const bar = input.closest('ytcp-free-form-chip-bar, ytcp-chip-bar, #tags-container') || input.parentElement.parentElement;
    const chips = () => deepAll('ytcp-chip', bar).map((c) => norm(c.textContent));
    const has = (tag) => chips().some((c) => c === norm(tag));
    const missing = [];
    for (const tag of tags) {
      if (has(tag)) continue;
      setInput(input, tag);
      pressEnter(input);
      await sleep(150);
      if (!has(tag)) {
        setInput(input, `${tag},`);
        await sleep(150);
      }
      if (!has(tag)) missing.push(tag);
    }
    input.blur();
    if (missing.length) throw new Error(`Confira as tags; não confirmei: ${missing.join(', ')}`);
  }

  /* ---------- Monetização e Adequação ---------- */
  async function setMonetization(value) {
    const on = value === 'ativado';
    const radios = on
      ? ['tp-yt-paper-radio-button#radio-on', 'tp-yt-paper-radio-button[name="ON"]']
      : ['tp-yt-paper-radio-button#radio-off', 'tp-yt-paper-radio-button[name="OFF"]'];
    const pattern = on ? /^(ativad[ao]|on)\b/ : /^(desativad[ao]|off)\b/;
    const findRadio = () => find(radios) || byText('tp-yt-paper-radio-button', pattern);

    if (!findRadio()) {
      const trigger = await waitFor(() => find([
        'ytcp-video-monetization .dropdown-trigger',
        'ytcp-video-monetization ytcp-dropdown-trigger',
        'ytcp-video-monetization ytcp-icon-button',
        'ytcp-video-monetization #child-input',
        'ytcp-video-monetization',
        '#monetization-dropdown',
      ]), 'seletor de monetização');
      await click(trigger);
    }
    const option = await waitFor(findRadio, `opção de monetização "${value}"`);
    await click(option);

    // "Concluir" do popup: sobe a partir do radio, sem sair para o modal de upload.
    for (let node = option.parentElement; node && node.tagName !== 'YTCP-UPLOADS-DIALOG' && node !== document.body; node = node.parentElement) {
      const done = find(['#save-button'], { root: node }) || byText('ytcp-button', /^(concluir|concluido|done)\b/, node);
      if (done) {
        await waitFor(() => !isDisabled(done), 'botão "Concluir" da monetização');
        await click(done);
        break;
      }
    }
    await sleep(800);
  }

  async function adSuitability() {
    const NONE = /nenhuma das opcoes|nenhuma das anteriores|none of the above/;
    const box = await waitFor(() => find(['ytcp-checkbox-lit.all-none-checkbox', '.all-none-checkbox'])
      || byText('ytcp-checkbox-lit, tp-yt-paper-checkbox, [role="checkbox"]', NONE)
      || byText('label', NONE), 'caixa "Nenhuma das opções"', 20000);
    const isChecked = () => [box, ...box.querySelectorAll('[aria-checked], [checked]')]
      .some((e) => e.getAttribute('aria-checked') === 'true' || e.hasAttribute('checked') || e.checked === true);
    if (!isChecked()) {
      await click(box.querySelector('#checkbox') || box);
      await waitFor(isChecked, '"Nenhuma das opções" ficar marcada', 5000);
    }
    const submitButton = () => find(['#submit-questionnaire-button'])
      || byText('ytcp-button', /enviar classificacao|submit rating/);
    const submit = await waitFor(() => { const b = submitButton(); return b && !isDisabled(b) ? b : null; },
      'botão "Enviar classificação" habilitado', 15000);
    await click(submit);
    await waitFor(() => {
      const b = submitButton();
      return !b || isDisabled(b) || !!byText('span, div', /classificacao enviada|rating submitted/);
    }, 'confirmação do envio da classificação', 30000);
  }

  /* ---------- Visibilidade ---------- */
  const RADIO = {
    publico: ['PUBLIC', /^(publico|public)\b/],
    nao_listado: ['UNLISTED', /^(nao listado|unlisted)\b/],
    privado: ['PRIVATE', /^(privado|private)\b/],
  };
  const MONTHS = {
    pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  };
  const language = () => (document.documentElement.lang || navigator.language).toLowerCase().startsWith('pt') ? 'pt' : 'en';

  async function setSchedule(date, time) {
    const [y, m, d] = date.split('-').map(Number);
    const lang = language();
    const trigger = () => find(['#datepicker-trigger'], { root: dialog() || document });
    if (!trigger()) {
      const open = await waitFor(() => find([
        '#schedule-radio-button', 'tp-yt-paper-radio-button[name="SCHEDULE"]', '#second-container-expand-button',
      ]) || byText('tp-yt-paper-radio-button, ytcp-button, ytcp-icon-button', /^(programar|schedule)\b/), 'opção "Programar"');
      await click(open);
    }
    await click(await waitFor(trigger, 'seletor de data'));

    const dateInput = await waitFor(() => find([
      'ytcp-date-picker input', 'tp-yt-paper-dialog ytcp-form-input-container input',
    ]), 'campo de data');
    const month = MONTHS[lang][m - 1];
    const native = lang === 'pt' ? `${d} de ${month}. de ${y}` : `${month} ${d}, ${y}`;
    const numeric = lang === 'pt' ? `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}` : `${m}/${d}/${y}`;
    const current = dateInput.value;
    setInput(dateInput, /\d\/\d/.test(current) ? numeric : native);
    await sleep(200);
    pressEnter(dateInput);
    await sleep(700);
    const shown = norm(trigger()?.textContent);
    const dateOk = shown.includes(String(y)) && new RegExp(`(^|\\D)0?${d}(\\D|$)`).test(shown)
      && (shown.includes(norm(month)) || new RegExp(`/0?${m}/|^0?${m}/`).test(shown));
    if (!dateOk) log('warn', `Confira a data: o Studio mostra "${trigger()?.textContent.trim()}".`);

    const [h, min] = time.split(':').map(Number);
    const timeText = lang === 'pt' ? time : `${h % 12 || 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
    const timeInput = await waitFor(() => find([
      '#time-of-day-container input', 'ytcp-time-of-day-picker input', '#time-of-day-trigger input',
      'ytcp-datetime-picker input',
    ], { root: dialog() || document }), 'campo de hora');
    await click(timeInput);
    const item = byText('tp-yt-paper-item', new RegExp(`^${norm(timeText)}$`));
    if (item) await click(item);
    else { setInput(timeInput, timeText); pressEnter(timeInput); fire(timeInput, 'blur', FocusEvent); }
    await sleep(500);
    if (norm(timeInput.value) !== norm(timeText)) log('warn', `Confira a hora: o campo mostra "${timeInput.value}".`);
  }

  async function setVisibility({ tipo, data, hora }) {
    if (tipo === 'programado') return setSchedule(data, hora);
    const [name, pattern] = RADIO[tipo];
    const option = await waitFor(() => find([`tp-yt-paper-radio-button[name="${name}"]`])
      || byText('tp-yt-paper-radio-button', pattern), `opção de visibilidade ${tipo}`);
    await click(option);
    await waitFor(() => option.getAttribute('aria-checked') === 'true' || option.hasAttribute('checked'),
      'visibilidade ficar marcada', 5000);
  }

  /* ---------- Fluxo ---------- */
  let seq = 0;
  /** Executa uma ação; falhas não críticas são registradas e o fluxo continua. */
  async function step(label, fn, { fatal = false } = {}) {
    check();
    const id = `s${Date.now()}-${++seq}`;
    log('run', `${label}…`, id);
    try {
      const result = await fn();
      if (result === false) log('warn', `${label}: enviado, mas não confirmei na tela. Confira.`, id);
      else log('ok', label, id);
      return true;
    } catch (e) {
      if (e instanceof Cancelled) throw e;
      log('error', `${label}: ${e.message}`, id);
      if (fatal) throw new Error('Execução interrompida.');
      return false;
    }
  }

  async function run(cfg, thumbnail) {
    const inWizard = !!dialog();
    if (!inWizard && !find(['#title-textarea'])) {
      throw new Error('Nenhum formulário de vídeo aberto. Abra o upload (Criar > Enviar vídeos) ou os detalhes de um vídeo.');
    }
    if (inWizard && currentStep() !== 'details') {
      const badge = stepButton('details') || stepButtons()[0];
      if (badge) await click(badge);
      await waitFor(() => currentStep() === 'details', 'voltar para a etapa Detalhes');
    }

    await step('Título', async () => setEditable(await textbox(['#title-textarea', 'ytcp-video-title']), cfg.titulo), { fatal: true });
    if (cfg.descricao) await step('Descrição', async () => setEditable(await textbox(['#description-textarea', 'ytcp-video-description']), cfg.descricao));
    else log('skip', 'Descrição não informada');
    if (thumbnail) await step('Thumbnail', () => setThumbnail(thumbnail));
    else log('skip', 'Thumbnail não escolhida');
    if (cfg.tags.length) await step(`Tags (${cfg.tags.length})`, () => setTags(cfg.tags));
    else log('skip', 'Sem tags');

    if (!inWizard) {
      if (cfg.monetizacao || cfg.visibilidade.tipo) log('warn', 'Na tela de edição só preencho os Detalhes. Ajuste monetização e visibilidade manualmente.');
      return;
    }

    let monetized = false;
    if (!cfg.monetizacao) {
      log('skip', 'Monetização deixada em branco conforme configurado');
    } else if (!stepButton('monetization') && currentStep() !== 'monetization') {
      log('skip', 'Este canal/vídeo não tem a etapa Monetização');
    } else {
      monetized = await step(`Monetização: ${cfg.monetizacao}`, async () => {
        await advanceTo('monetization');
        await setMonetization(cfg.monetizacao);
      });
    }

    if (cfg.monetizacao !== 'ativado') log('skip', 'Adequação para publicidade pulada (Monetização não está ativada)');
    else if (!cfg.adequacao_publicidade) log('skip', 'Adequação para publicidade não solicitada');
    else if (!monetized) log('skip', 'Adequação para publicidade pulada (monetização não foi concluída)');
    else {
      await step('Adequação para publicidade', async () => {
        await clickNext();
        if (currentStep() !== 'adsuitability' && !/adequacao|ad suitability/.test(labelOf(activeBadge() || document.createElement('i')))) {
          throw new Error('A etapa não apareceu após a Monetização.');
        }
        await adSuitability();
      });
    }

    if (!cfg.visibilidade.tipo) return log('skip', 'Visibilidade não alterada');
    await step('Ir até Visibilidade', async () => {
      try {
        await advanceTo('visibility');
      } catch (e) {
        if (e instanceof Cancelled) throw e;
        const badge = stepButton('visibility'); // plano B: clicar direto na etapa
        if (!badge) throw e;
        await click(badge);
        await waitFor(() => currentStep() === 'visibility', 'etapa Visibilidade');
      }
    }, { fatal: true });
    const label = cfg.visibilidade.tipo === 'programado'
      ? `Programar para ${cfg.visibilidade.data} ${cfg.visibilidade.hora}`
      : `Visibilidade: ${cfg.visibilidade.tipo.replace('_', ' ')}`;
    await step(label, () => setVisibility(cfg.visibilidade));
    // O botão final (Publicar/Salvar/Programar) nunca é clicado.
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type === 'PING') reply({ ok: true });
  });

  chrome.runtime.onConnect.addListener((p) => {
    if (p.name !== 'ytaf') return;
    p.onDisconnect.addListener(() => { if (port === p) { cancelled = true; port = null; } });
    p.onMessage.addListener(async (msg) => {
      if (msg.type === 'CANCEL') { cancelled = true; return; }
      if (msg.type !== 'RUN') return;
      if (running) {
        p.postMessage({ type: 'LOG', status: 'error', message: 'Já existe um preenchimento em andamento.' });
        p.postMessage({ type: 'END' });
        return;
      }
      running = true; cancelled = false; issues = 0; port = p;
      try {
        await run(msg.config, msg.thumbnail);
        if (issues) log('warn', `Terminei com ${issues} pendência(s). Revise os itens acima antes de salvar/publicar.`);
        else log('done', 'Preenchimento concluído! Revise os dados e clique em Salvar/Publicar no YouTube Studio.');
      } catch (e) {
        log('error', e instanceof Cancelled ? 'Cancelado por você.' : e.message);
      } finally {
        running = false;
        try { p.postMessage({ type: 'END' }); } catch { /* painel fechado */ }
      }
    });
  });
})();
