(function () {
  const DATA = window.TOEIC_DATA;
  const TOTAL = DATA.length;
  const PARTS = { 1: '사진 묘사', 2: '질의응답', 3: '비즈니스 대화', 4: '안내방송·공지' };
  const KEY = 'toeic-lt-v1';
  const $ = id => document.getElementById(id);

  /* ---------- 저장 ---------- */
  const fresh = () => ({
    plays: {}, studied: {}, dict: {},
    last: { index: 0, part: 0, mode: 'normal' },
    settings: { rate: 1, accent: 'en-US', voices: {}, theme: 'auto', repeat: 2, gap: 2, autoShow: true, navPlay: true },
  });
  function load() {
    const base = fresh();
    try {
      const s = JSON.parse(localStorage.getItem(KEY)) || {};
      return { plays: s.plays || {}, studied: s.studied || {}, dict: s.dict || {},
        last: { ...base.last, ...s.last }, settings: { ...base.settings, ...s.settings } };
    } catch (e) { return base; }
  }
  const store = load();
  let storageWarned = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); }
    catch (e) { if (!storageWarned) { storageWarned = true; note('이 브라우저에서는 학습 기록을 저장할 수 없습니다.', true); } }
  }

  /* ---------- 상태 ---------- */
  let index = Math.min(Math.max(store.last.index | 0, 0), TOTAL - 1);
  let part = store.last.part | 0;
  let mode = ['normal', 'blind', 'dictation', 'auto'].includes(store.last.mode) ? store.last.mode : 'normal';
  if (part && DATA[index].part !== part) part = 0;
  let revealed = false, result = null, inputs = [], loop = false, auto = null, waitTimer = null, playingLine = null, wakeLock = null;

  const item = () => DATA[index];
  const range = () => DATA.map((d, i) => i).filter(i => !part || DATA[i].part === part);

  function note(text, error) {
    const el = $('status');
    el.textContent = text || '';
    el.classList.toggle('error', !!error);
  }

  /* ---------- 화면 ---------- */
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const pressed = (container, attr, value) => container.querySelectorAll('button').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset[attr] === String(value))));

  function englishVisible() {
    if (revealed) return true;
    if (mode === 'normal') return true;
    if (mode === 'auto') return store.settings.autoShow;
    return false;
  }

  function renderHeader() {
    const d = item(), list = range();
    $('partName').textContent = `Part ${d.part} ${PARTS[d.part]}`;
    $('counter').textContent = `${d.order}번 / ${TOTAL}` + (part ? ` · 이 Part ${list.indexOf(index) + 1}/${list.length}` : '');
    const done = Object.keys(store.studied).length;
    $('progressFill').style.width = (done / TOTAL * 100) + '%';
    $('progressText').textContent = `학습 ${done}/${TOTAL} (${Math.round(done / TOTAL * 100)}%)`;
  }

  function resultView(line, r) {
    const box = el('div', 'result');
    box.append(el('div', 'score', `정답률 ${r.accuracy}%`));
    const marked = el('p', 'marked');
    r.ops.forEach(o => {
      const w = el('span', 'w ' + o.type);
      if (o.type === 'wrong') w.append(el('s', '', o.typed), document.createTextNode(o.ref));
      else w.textContent = o.type === 'extra' ? o.typed : o.ref;
      marked.append(w, ' ');
    });
    box.append(marked);
    const list = (type, fn) => r.ops.filter(o => o.type === type).map(fn).join(', ');
    box.append(
      el('p', 'detail', `정확히 입력: ${r.correct}단어`),
      el('p', 'detail', `틀린 단어: ${list('wrong', o => `${o.typed} → ${o.ref}`) || '없음'}`),
      el('p', 'detail', `누락한 단어: ${list('missing', o => o.ref) || '없음'}`));
    const extra = list('extra', o => o.typed);
    if (extra) box.append(el('p', 'detail', `더 쓴 단어: ${extra}`));
    box.append(el('p', 'detail', '정답 문장'), el('p', 'en', line.en), el('p', 'ko', line.ko));
    return box;
  }

  function renderCard() {
    const card = $('card'), d = item();
    card.textContent = '';
    inputs = [];
    d.lines.forEach((line, i) => {
      const row = el('div', 'line' + (playingLine === i ? ' playing' : ''));
      row.dataset.line = i;
      const say = el('button', 'say');
      say.type = 'button';
      say.setAttribute('aria-label', line.role ? `${line.role === 'Q' ? '질문' : '답변'}만 듣기` : '이 문장 듣기');
      say.append(el('span', 'ico ico-play'));
      say.onclick = () => playLine(i);
      const body = el('div', 'line-body');
      if (line.role) body.append(el('span', 'role', line.role === 'Q' ? '질문' : '답변'));
      if (mode === 'dictation') {
        if (result) body.append(resultView(line, result[i]));
        else {
          const t = el('textarea');
          t.id = 'dictInput' + i;
          t.lang = 'en';
          t.placeholder = '들리는 대로 영어로 입력하세요';
          t.setAttribute('aria-label', (line.role ? line.role + ' ' : '') + '받아쓰기 입력');
          t.autocomplete = 'off'; t.spellcheck = false;
          t.setAttribute('autocorrect', 'off'); t.setAttribute('autocapitalize', 'off');
          inputs.push(t);
          body.append(t);
          if (revealed) body.append(el('p', 'en', line.en), el('p', 'ko', line.ko));
        }
      } else if (englishVisible()) {
        body.append(el('p', 'en', line.en));
        if (revealed) body.append(el('p', 'ko', line.ko));
      } else {
        body.append(el('p', 'masked', '문장이 숨겨져 있습니다'));
      }
      row.append(say, body);
      card.append(row);
    });
    if (mode === 'dictation') {
      const b = el('button', 'btn primary', result ? '다시 쓰기' : '제출하고 채점');
      b.type = 'button';
      b.id = 'submitBtn';
      b.onclick = () => { if (result) { result = null; revealed = false; renderCard(); renderButtons(); } else submit(); };
      card.append(b);
    }
  }

  function renderButtons() {
    pressed($('modeTabs'), 'mode', mode);
    pressed($('partTabs'), 'part', part);
    pressed($('rateTabs'), 'rate', store.settings.rate);
    pressed($('accentTabs'), 'accent', store.settings.accent);
    $('autoPanel').hidden = mode !== 'auto';
    $('playPartBtn').textContent = `Part ${item().part} 전체 재생`;
    $('loopBtn').setAttribute('aria-pressed', String(loop));
    $('dictBtn').setAttribute('aria-pressed', String(mode === 'dictation'));
    $('answerBtn').setAttribute('aria-pressed', String(revealed));
    const list = range(), at = list.indexOf(index);
    $('prevBtn').disabled = at <= 0;
    $('nextBtn').disabled = at >= list.length - 1;
    const playing = Speech.state === 'playing' || waitTimer !== null;
    $('playIco').className = 'ico ' + (playing ? 'ico-pause' : 'ico-play');
    $('playBtn').setAttribute('aria-label', playing ? '일시정지' : Speech.state === 'paused' ? '이어 듣기' : '재생');
  }

  function render() { renderHeader(); renderCard(); renderButtons(); }

  /* ---------- 재생 ---------- */
  function markLine(i) {
    playingLine = i;
    $('card').querySelectorAll('.line').forEach(r => r.classList.toggle('playing', Number(r.dataset.line) === i));
  }
  const speechLines = () => item().lines.map((l, i) => ({ text: l.en, line: i }));

  function countPlay() {
    const id = item().id;
    store.plays[id] = (store.plays[id] || 0) + 1;
    store.studied[id] = true;
    save(); renderHeader();
  }

  function clearWait() { clearTimeout(waitTimer); waitTimer = null; }
  function releaseWake() { if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }
  function requestWake() {
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (auto) wakeLock = l; else l.release(); }).catch(() => {});
  }

  /* 재생, 대기 타이머, 자동 재생을 모두 끝낸다 */
  function stopAll() {
    clearWait(); auto = null; releaseWake();
    Speech.stop(); markLine(null); note('');
    renderButtons();
  }

  function playSet() {
    clearWait(); note('');
    Speech.play(speechLines(), {
      onLine: markLine,
      onDone: () => {
        markLine(null); countPlay();
        if (loop) wait(1000, playSet);
        renderButtons();
      },
      onError: () => { loop = false; renderButtons(); },
    });
    renderButtons();
  }

  function playLine(i) {
    stopAll();
    Speech.play([{ text: item().lines[i].en, line: i }], { onLine: markLine, onDone: () => markLine(null) });
  }

  /* 일시정지 가능한 대기 */
  let pending = null;
  function wait(ms, fn) {
    clearWait();
    pending = { ms, fn };
    waitTimer = setTimeout(() => { waitTimer = null; pending = null; fn(); }, ms);
    renderButtons();
  }

  /* ---------- 자동 재생 ---------- */
  function startAuto(queue, from) {
    stopAll();
    loop = false;
    auto = { queue, pos: from, round: 1, paused: false };
    requestWake();
    autoStep();
  }
  function autoStep() {
    if (!auto) return;
    const target = auto.queue[auto.pos];
    if (target !== index) show(target);
    const label = `자동 재생 ${auto.pos + 1}/${auto.queue.length} · 반복 ${auto.round}/${store.settings.repeat}`;
    note(label);
    Speech.play(speechLines(), {
      onLine: markLine,
      onDone: () => {
        if (!auto) return;
        markLine(null); countPlay();
        if (auto.round < store.settings.repeat) auto.round++;
        else if (auto.pos < auto.queue.length - 1) { auto.pos++; auto.round = 1; }
        else { stopAll(); note('자동 재생이 끝났습니다.'); return; }
        wait(store.settings.gap * 1000, autoStep);
      },
      onError: () => { auto = null; clearWait(); releaseWake(); renderButtons(); },
    });
    renderButtons();
  }

  function togglePlay() {
    if (waitTimer !== null) {               // 대기 중 → 일시정지
      clearWait();
      if (auto) auto.paused = true;
      note('일시정지'); renderButtons();
    } else if (Speech.state === 'playing') {
      Speech.pause(); if (auto) auto.paused = true; note('일시정지');
    } else if (Speech.state === 'paused') {
      note(''); if (auto) auto.paused = false; Speech.resume();
    } else if (pending && (auto || loop)) {  // 대기 중에 멈췄던 것 이어서
      const p = pending; pending = null; if (auto) auto.paused = false; p.fn();
    } else if (mode === 'auto') {
      const list = range();
      startAuto(list, list.indexOf(index));
    } else playSet();
    renderButtons();
  }

  /* ---------- 이동 ---------- */
  function show(i) {
    index = i; revealed = false; result = null; playingLine = null;
    store.last = { index, part, mode };
    save(); render();
  }
  function go(step) {
    const list = range(), at = list.indexOf(index) + step;
    if (at < 0 || at >= list.length) return;
    const running = auto;
    clearWait(); pending = null;
    Speech.stop(); note('');
    if (running) {
      const q = running.queue.indexOf(list[at]);
      if (q >= 0) { running.pos = q; running.round = 1; running.paused = false; autoStep(); return; }
      stopAll();
    }
    show(list[at]);
    if (store.settings.navPlay && mode !== 'auto') playSet();
  }

  function setMode(m) {
    stopAll(); pending = null; loop = false;
    mode = m;
    show(index);
  }

  function submit() {
    if (!inputs.some(t => t.value.trim())) { note('받아쓴 문장을 먼저 입력해 주세요.', true); return; }
    const d = item();
    stopAll(); loop = false;
    result = d.lines.map((l, i) => Score.compare(l.en, inputs[i].value));
    const correct = result.reduce((s, r) => s + r.correct, 0), total = result.reduce((s, r) => s + r.total, 0);
    const accuracy = Math.floor(correct / total * 100);
    const prev = store.dict[d.id] || { n: 0, best: 0 };
    store.dict[d.id] = { n: prev.n + 1, last: accuracy, best: Math.max(prev.best, accuracy) };
    store.studied[d.id] = true;
    save(); render();
    note(`채점 결과 ${accuracy}%`);
  }

  /* ---------- 기록 화면 ---------- */
  function renderRecords() {
    const done = Object.keys(store.studied).length;
    const plays = Object.values(store.plays).reduce((a, b) => a + b, 0);
    const scores = Object.values(store.dict).map(d => d.last);
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) + '%' : '-';
    const stats = $('stats');
    stats.textContent = '';
    [['학습한 문장', `${done} / ${TOTAL}`], ['학습 완료율', Math.round(done / TOTAL * 100) + '%'],
     ['총 반복 횟수', plays + '회'], [`받아쓰기 평균 (${scores.length}문장)`, avg],
     ['마지막 학습 위치', `Part ${item().part} · ${item().order}번`]].forEach(([k, v]) => {
      const box = el('div');
      box.append(el('dt', '', k), el('dd', '', v));
      stats.append(box);
    });
    const list = $('recList');
    list.textContent = '';
    DATA.forEach((d, i) => {
      const li = el('li'), b = el('button', store.studied[d.id] ? 'done' : '');
      b.type = 'button';
      const s = store.dict[d.id];
      // 받아쓰기나 블라인드 연습을 위해 아직 학습하지 않은 문장은 내용을 가린다
      b.append(el('span', 'no', d.order),
        el('span', 'txt', store.studied[d.id] ? d.lines[0].en : `Part ${d.part} ${PARTS[d.part]}`),
        el('span', 'meta', `${store.plays[d.id] || 0}회` + (s ? ` · ${s.last}%` : '')));
      b.onclick = () => { part = 0; toggleRecords(false); show(i); };
      li.append(b);
      list.append(li);
    });
  }
  function toggleRecords(open) {
    if (open) { stopAll(); pending = null; renderRecords(); }
    $('recordsView').hidden = !open;
    $('studyView').hidden = open;
    $('dock').hidden = open;
    $('resetConfirm').hidden = true;
    $('resetBtn').hidden = false;
    window.scrollTo(0, 0);
  }

  /* ---------- 설정 ---------- */
  const THEMES = { auto: '자동', light: '밝게', dark: '어둡게' };
  const hostTheme = document.documentElement.getAttribute('data-theme');
  function applyTheme() {
    const t = store.settings.theme, root = document.documentElement;
    if (t === 'auto') { if (hostTheme) root.setAttribute('data-theme', hostTheme); else root.removeAttribute('data-theme'); }
    else root.setAttribute('data-theme', t);
    $('themeBtn').textContent = '테마: ' + THEMES[t];
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim();
  }

  const ACCENTS = { 'en-US': '미국', 'en-GB': '영국', 'en-AU': '호주' };
  let deviceVoices = [];
  // 체험 페이지는 외부 음성 주소를 막으므로 설치용 앱에서만 온라인 음성을 쓴다
  const hosted = !!document.querySelector('link[rel="manifest"]');
  const HQ = /natural|premium|enhanced|neural/i;
  // 이전 버전에서 저장한 API 키와 음성 파일은 지운다
  try { localStorage.removeItem('toeic-lt-aikey'); } catch (e) {}
  if (window.caches) caches.delete('toeic-tts').catch(() => {});

  function fillVoices() {
    const sel = $('voiceSel'), accent = store.settings.accent;
    sel.textContent = '';
    const group = (label, options) => {
      if (!options.length) return;
      const g = el('optgroup');
      g.label = label;
      options.forEach(([value, text]) => { const o = el('option', '', text); o.value = value; g.append(o); });
      sel.append(g);
    };
    const device = deviceVoices.filter(v => v.lang.replace('_', '-').toLowerCase() === accent.toLowerCase());
    if (hosted) group('온라인 (무료)', [['online', `온라인 AI 음성 (${ACCENTS[accent]})`]]);
    const options = list => list.map(v => [v.voiceURI, v.name.replace(/^Microsoft |\s*Online|\s*-\s*English.*$/g, '')]);
    const best = device.filter(v => HQ.test(v.name + v.voiceURI));
    group('AI·고품질 음성 (무료)', options(best));
    group('기본 음성', options(device.filter(v => !best.includes(v))));
    if (!device.length && !hosted) group('기본 음성', [['', `${ACCENTS[accent]} 기본 음성`]]);
    const saved = store.settings.voices[accent];
    sel.value = [...sel.options].some(o => o.value === saved) ? saved : sel.options[0].value;
    Speech.setAccent(accent);
    Speech.setVoice(sel.value);
    // 기기 음성을 골랐는데 해당 발음이 없으면 알려 준다
    $('accentHint').textContent = sel.value !== 'online' && deviceVoices.length && !device.length
      ? `이 기기에서 ${ACCENTS[accent]} 음성을 찾지 못했습니다. 다른 발음으로 들릴 수 있습니다.` : '';
  }

  /* 설정을 바꾸면 재생 중인 음성은 새 설정으로 처음부터 */
  function restartIfPlaying() {
    if (Speech.state === 'idle') return;
    if (auto) autoStep(); else playSet();
  }

  /* ---------- 이벤트 ---------- */
  const onTab = (id, fn) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) fn(b.dataset); });
  onTab('modeTabs', d => setMode(d.mode));
  onTab('partTabs', d => {
    stopAll(); pending = null;
    part = Number(d.part);
    show(part && item().part !== part ? DATA.findIndex(x => x.part === part) : index);
  });
  onTab('rateTabs', d => {
    store.settings.rate = Number(d.rate);
    Speech.setRate(store.settings.rate);
    save(); renderButtons(); restartIfPlaying();
  });
  $('voiceSel').onchange = e => { store.settings.voices[store.settings.accent] = e.target.value; save(); fillVoices(); restartIfPlaying(); };
  onTab('accentTabs', d => {
    store.settings.accent = d.accent;
    save(); fillVoices(); renderButtons(); restartIfPlaying();
  });
  $('playBtn').onclick = togglePlay;
  $('stopBtn').onclick = () => { loop = false; pending = null; stopAll(); };
  $('replayBtn').onclick = () => {
    if (auto) { clearWait(); pending = null; auto.paused = false; autoStep(); }
    else playSet();
  };
  $('prevBtn').onclick = () => go(-1);
  $('nextBtn').onclick = () => go(1);
  $('loopBtn').onclick = () => {
    const on = !loop;
    pending = null; stopAll();
    loop = on;
    if (on) { playSet(); note('이 문장을 반복 재생합니다.'); }
    renderButtons();
  };
  $('dictBtn').onclick = () => setMode(mode === 'dictation' ? 'normal' : 'dictation');
  $('answerBtn').onclick = () => {
    if (mode === 'dictation' && !result && inputs.some(t => t.value.trim())) { submit(); revealed = false; return; }
    const typed = inputs.map(t => t.value);
    revealed = !revealed;
    renderCard(); renderButtons();
    inputs.forEach((t, i) => { t.value = typed[i] || ''; });
  };
  $('playAllBtn').onclick = () => { part = 0; startAuto(range(), 0); };
  $('playPartBtn').onclick = () => { part = item().part; startAuto(range(), 0); };
  $('repeatSel').onchange = e => { store.settings.repeat = Number(e.target.value); save(); };
  $('gapSel').onchange = e => { store.settings.gap = Number(e.target.value); save(); };
  $('autoShow').onchange = e => { store.settings.autoShow = e.target.checked; save(); renderCard(); };
  $('navPlay').onchange = e => { store.settings.navPlay = e.target.checked; save(); };
  $('themeBtn').onclick = () => {
    const order = Object.keys(THEMES);
    store.settings.theme = order[(order.indexOf(store.settings.theme) + 1) % order.length];
    save(); applyTheme();
  };
  $('recordsBtn').onclick = () => toggleRecords($('recordsView').hidden);
  $('closeRecords').onclick = () => toggleRecords(false);
  $('resetBtn').onclick = () => { $('resetConfirm').hidden = false; $('resetBtn').hidden = true; };
  $('resetNo').onclick = () => { $('resetConfirm').hidden = true; $('resetBtn').hidden = false; };
  $('resetYes').onclick = () => {
    const blank = fresh();
    store.plays = blank.plays; store.studied = blank.studied; store.dict = blank.dict;
    part = 0; toggleRecords(false); show(0);
  };
  document.addEventListener('keydown', e => {
    if (e.target.closest('textarea,select,input')) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && mode === 'dictation') submit();
      return;
    }
    if ($('studyView').hidden) return;
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
    else if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); togglePlay(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && auto) requestWake(); });

  Speech.on('state', () => renderButtons());
  Speech.on('error', msg => { markLine(null); note(msg, true); });
  Speech.on('voices', v => { deviceVoices = v; fillVoices(); });
  fillVoices();
  Speech.setRate(store.settings.rate);
  $('repeatSel').value = store.settings.repeat;
  $('gapSel').value = store.settings.gap;
  $('autoShow').checked = store.settings.autoShow;
  $('navPlay').checked = store.settings.navPlay;
  applyTheme();
  render();
  if (!Speech.supported && !hosted) note('이 브라우저는 음성 합성을 지원하지 않습니다.', true);

  if ('serviceWorker' in navigator && document.querySelector('link[rel="manifest"]'))
    navigator.serviceWorker.register('sw.js').catch(() => {});
})();
