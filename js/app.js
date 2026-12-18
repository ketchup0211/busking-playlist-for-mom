(function () {
  'use strict';
  const R = window.Recommend;
  const O = R.OPTIONS;
  const K = window.Keep;
  const KEY = 'busking.v1';
  const META_KEY = 'busking.meta'; // 이 기기에서만 쓰는 안내 기록 (백업 파일에는 넣지 않음)
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD (현지 날짜)

  /* ---------- 저장 데이터 ---------- */
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const oneOf = (v, list) => (list.includes(v) ? v : null);
  const someOf = (v, list) => (Array.isArray(v) ? list.filter((x) => v.includes(x)) : []);
  const values = (list) => list.map((x) => x.value);
  const array = (v) => (Array.isArray(v) ? v : []);

  function cleanSong(s) {
    const title = text(s?.title, 60);
    if (!title) return null;
    return {
      id: text(s.id, 40) || uid(), title, artist: text(s.artist, 40),
      genre: oneOf(s.genre, O.genres), era: oneOf(s.era, values(O.eras)),
      moods: someOf(s.moods, O.moods), energy: oneOf(s.energy, [1, 2, 3, 4, 5]),
      season: oneOf(s.season, O.seasons), minutes: oneOf(s.minutes, [2, 3, 4, 5, 6, 7]),
      confidence: oneOf(s.confidence, [1, 2, 3]), sample: s.sample === true,
    };
  }
  const { min: MIN_DURATION, max: MAX_DURATION, step: DURATION_STEP } = O.durationRange;
  const cleanDuration = (v) => (Number.isFinite(v) && v > 0 ? Math.max(MIN_DURATION, Math.min(MAX_DURATION, Math.round(v))) : null);
  function cleanGig(g) {
    return {
      date: /^\d{4}-\d{2}-\d{2}$/.test(g?.date) ? g.date : '',
      place: oneOf(g?.place, values(O.places)), situation: oneOf(g?.situation, values(O.situations)),
      ages: someOf(g?.ages, values(O.ages)), moods: someOf(g?.moods, O.moods),
      duration: cleanDuration(g?.duration) || 30,
    };
  }
  function cleanItems(items) {
    const seen = new Set();
    return array(items).flatMap((it) => {
      const song = cleanSong(it?.song);
      if (!song || seen.has(song.id)) return [];
      seen.add(song.id);
      return [{ song, locked: it.locked === true }];
    });
  }
  function cleanState(raw) {
    const ids = new Set();
    const songs = array(raw?.songs).map(cleanSong).filter((s) => s && !ids.has(s.id) && ids.add(s.id));
    const saved = array(raw?.saved).flatMap((p) => {
      const title = text(p?.title, 40);
      if (!title) return [];
      return [{
        id: text(p.id, 40) || uid(), title, situation: text(p.situation, 120),
        gig: cleanGig(p.gig), items: cleanItems(p.items), savedAt: text(p.savedAt, 10),
      }];
    });
    const p = raw?.playlist;
    const playlist = p ? { gig: cleanGig(p.gig), items: cleanItems(p.items), savedId: oneOf(p.savedId, saved.map((x) => x.id)) } : null;
    return { songs, gig: cleanGig(raw?.gig), playlist, saved };
  }

  let state;
  try { state = cleanState(JSON.parse(localStorage.getItem(KEY))); } catch { state = cleanState(null); }
  // 지난 공연 날짜가 남아 계절이 틀어지지 않도록 오늘로 맞춘다
  if (!state.gig.date || state.gig.date < today()) state.gig.date = today();

  function persist() {
    if ($('#toast button')) $('#toast').replaceChildren(); // 이후에 바꾼 내용까지 되돌리지 않도록 이전 되돌리기는 닫는다
    try { localStorage.setItem(KEY, JSON.stringify(state)); askToKeep(); return true; } catch {
      toast('저장하지 못했어요. 브라우저의 저장 공간이나 비공개 모드를 확인해 주세요.');
      return false;
    }
  }
  /** 바꾸고, 저장하고, 되돌리기 안내까지 한 번에 */
  function change(fn, message) {
    const before = JSON.stringify(state);
    fn();
    const ok = persist();
    render();
    if (ok && message) toast(message, () => { state = JSON.parse(before); persist(); fillGigForm(); render(); });
  }

  let toastTimer;
  function toast(message, undo) {
    const box = $('#toast');
    clearTimeout(toastTimer);
    box.innerHTML = `<span>${esc(message)}</span>`;
    if (undo) {
      const b = document.createElement('button');
      b.textContent = '되돌리기';
      b.onclick = () => { box.replaceChildren(); undo(); };
      box.append(b);
    }
    toastTimer = setTimeout(() => box.replaceChildren(), undo ? 9000 : 5000);
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const announce = (m) => { $('#announce').textContent = m; };

  /* ---------- 선택 버튼 ---------- */
  function chips(name, label, options, { multi = false, hint = '' } = {}) {
    const items = options.map((o) => (typeof o === 'object' ? o : { value: o, label: o }));
    return `<fieldset class="field"><legend class="legend">${label}${hint ? ` <small>${hint}</small>` : ''}</legend><div class="chips">${
      items.map((o) => `<label class="chip"><input type="${multi ? 'checkbox' : 'radio'}" name="${name}" value="${esc(o.value)}"><span>${esc(o.label || o.value)}</span></label>`).join('')
    }</div></fieldset>`;
  }
  const setChips = (form, name, value) => $$(`input[name="${name}"]`, form).forEach((i) => {
    i.checked = [].concat(value ?? []).map(String).includes(i.value);
  });
  const getOne = (form, name) => $(`input[name="${name}"]:checked`, form)?.value ?? null;
  const getMany = (form, name) => $$(`input[name="${name}"]:checked`, form).map((i) => i.value);

  // 이미 고른 라디오 버튼을 다시 누르면 선택 해제 (공연 길이는 항상 하나 필요)
  let wasChecked = null;
  const radioIn = (t) => { const i = t.closest?.('.chip')?.querySelector('input[type=radio]'); return i && i.name !== 'duration' ? i : null; };
  document.addEventListener('pointerdown', (e) => { const i = radioIn(e.target); wasChecked = i?.checked ? i : null; });
  document.addEventListener('click', (e) => {
    if (e.target.type === 'radio' && e.target === wasChecked) {
      e.target.checked = false; wasChecked = null;
      e.target.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });

  $('#song-fields').innerHTML =
    chips('energy', '얼마나 신나는 곡인가요?', [{ value: 1, label: '아주 잔잔' }, { value: 2, label: '잔잔' }, { value: 3, label: '보통' }, { value: 4, label: '신남' }, { value: 5, label: '아주 신남' }])
    + chips('moods', '분위기는요?', O.moods, { multi: true, hint: '여러 개 가능' })
    + chips('era', '언제 나온 곡인가요?', O.eras);
  $('#song-fields-more').innerHTML =
    chips('genre', '장르', O.genres)
    + chips('confidence', '얼마나 자신 있으세요?', [{ value: 1, label: '연습 중' }, { value: 2, label: '괜찮음' }, { value: 3, label: '자신 있음' }])
    + chips('season', '어울리는 계절', O.seasons)
    + chips('minutes', '곡 길이', [2, 3, 4, 5, 6, 7].map((m) => ({ value: m, label: m + '분' })), { hint: '모르면 4분으로 계산해요' });

  // 공연 정보: 질문을 하나씩 펼친다
  const dateLabel = (d) => (d ? `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일` : '');
  const timeLabel = (m) => [m >= 60 && `${Math.floor(m / 60)}시간`, m % 60 && `${m % 60}분`].filter(Boolean).join(' ');
  const QUESTIONS = [
    { key: 'place', label: '장소', ask: '어디서 부르세요?', options: O.places },
    { key: 'situation', label: '상황', ask: '어떤 자리인가요?', options: O.situations },
    { key: 'ages', label: '청중 연령대', ask: '주로 누가 듣나요?', options: O.ages, multi: true, hint: '여러 개 가능' },
    { key: 'moods', label: '분위기', ask: '어떤 분위기가 좋을까요?', options: O.moods, multi: true, hint: '여러 개 가능' },
    { key: 'duration', label: '공연 길이', ask: '얼마나 부르세요?', options: O.durations.map((m) => ({ value: m, label: timeLabel(m) })), hint: '곡 사이 멘트 1분씩 포함' },
    { key: 'date', label: '날짜', ask: '언제 부르세요?' },
  ];
  const answer = ({ key, multi }) => {
    const v = state.gig[key];
    if (key === 'duration') return timeLabel(v);
    if (key === 'date') return v === today() ? `오늘, ${dateLabel(v)}` : dateLabel(v);
    return multi ? v.join(', ') : v || '';
  };
  $('#gig-fields').innerHTML = QUESTIONS.map((q) => `<section class="q" data-q="${q.key}">
    <h2><button type="button" class="q-head" data-action="toggle-q" aria-controls="q-${q.key}"><span>${q.label}</span><span class="q-value"></span></button></h2>
    <div class="q-panel" id="q-${q.key}">${q.options ? chips(q.key, q.ask, q.options, q)
    : `<div class="field"><label class="legend" for="gig-date">${q.ask}</label><input id="gig-date" name="date" type="date"></div>`}
      ${q.key === 'duration' ? `<div class="stepper"><label for="gig-minutes">직접 맞추기</label>
        <button type="button" data-action="less-time" aria-label="${DURATION_STEP}분 줄이기">−</button>
        <span class="minutes"><input id="gig-minutes" type="number" inputmode="numeric" min="${MIN_DURATION}" max="${MAX_DURATION}">분</span>
        <button type="button" data-action="more-time" aria-label="${DURATION_STEP}분 늘리기">+</button></div>` : ''}
      ${q.multi ? '<button type="button" class="btn q-next" data-action="next-q">다 골랐어요</button>' : ''}</div></section>`).join('');

  /* ---------- 내 노래 ---------- */
  const eraLabel = (era) => O.eras.find((e) => e.value === era)?.label;
  const songMeta = (s) => [s.artist, eraLabel(s.era), s.genre].filter(Boolean).join(' · ');
  const findSong = (id) => state.songs.find((s) => s.id === id);
  const songRow = (s, action, label) => `<li><button class="song-row" data-action="${action}" data-id="${esc(s.id)}"><span><b>${esc(s.title)}</b><small>${esc(songMeta(s)) || '특징을 아직 고르지 않았어요'}</small></span><span class="go${label ? '' : ' arrow'}">${label}</span></button></li>`;

  function renderSongs() {
    const q = $('#song-search').value.trim().toLowerCase();
    $('#song-count').textContent = state.songs.length ? `${state.songs.length}곡` : '';
    $('#song-tools').hidden = !state.songs.length;
    const box = $('#song-list');
    if (!state.songs.length) {
      box.innerHTML = '<div class="empty"><h2>부를 수 있는 노래를<br>등록해 주세요</h2><p>제목만 적어도 돼요. 먼저 둘러보고 싶다면 예시 노래를 넣어 보세요.</p><button class="btn" data-action="add-samples">예시 노래 넣어 보기</button></div>';
      return;
    }
    const found = state.songs.filter((s) => `${s.title} ${s.artist}`.toLowerCase().includes(q))
      .sort((a, b) => a.title.localeCompare(b.title, 'ko'));
    const samples = state.songs.filter((s) => s.sample).length;
    box.innerHTML = (samples ? `<div class="notice"><span>예시 노래 ${samples}곡이 들어 있어요</span><button class="link" data-action="remove-samples">모두 지우기</button></div>` : '')
      + (found.length ? `<ul class="songs">${found.map((s) => songRow(s, 'edit-song', '')).join('')}</ul>`
        : `<div class="empty"><h2>찾는 노래가 없어요</h2><p>다른 제목이나 가수로 찾아보세요.</p></div>`);
  }

  let editingId = null;
  function openSong(song) {
    editingId = song?.id ?? null;
    const form = $('#song-form');
    $('#song-dialog-title').textContent = song ? '노래 수정' : '노래 등록';
    form.title.value = song?.title ?? '';
    form.artist.value = song?.artist ?? '';
    $('#song-more').open = false;
    ['energy', 'moods', 'era', 'genre', 'confidence', 'season', 'minutes'].forEach((n) => setChips(form, n, song?.[n]));
    setError('song', '');
    $('#song-delete').hidden = !song;
    $('#song-dialog').showModal();
    $('.dialog-body', form).scrollTop = 0;
    if (!song) form.title.focus();
  }
  function setError(prefix, message) {
    $(`#${prefix}-error`).textContent = message;
    const input = $(`#${prefix}-title`);
    input.toggleAttribute('aria-invalid', false);
    if (message) { input.setAttribute('aria-invalid', 'true'); input.focus(); }
  }
  $('#song-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const num = (n) => Number(getOne(f, n)) || null;
    const song = cleanSong({
      id: editingId || uid(), title: f.title.value, artist: f.artist.value, genre: getOne(f, 'genre'),
      era: num('era'), moods: getMany(f, 'moods'), energy: num('energy'), season: getOne(f, 'season'),
      minutes: num('minutes'), confidence: num('confidence'),
    });
    if (!song) return setError('song', '노래 제목을 적어 주세요.');
    const key = (s) => `${s.title}|${s.artist}`.replace(/\s/g, '').toLowerCase();
    if (state.songs.some((s) => s.id !== editingId && key(s) === key(song))) return setError('song', '이미 등록한 노래예요.');
    const editing = editingId;
    $('#song-dialog').close();
    change(() => {
      if (!editing) return state.songs.push(song);
      state.songs = state.songs.map((s) => (s.id === editing ? song : s));
      state.playlist?.items.forEach((it) => { if (it.song.id === editing) it.song = song; });
    });
    toast(editing ? `‘${song.title}’ 수정했어요.` : `‘${song.title}’ 등록했어요.`);
  });

  const removeSongs = (test) => {
    state.songs = state.songs.filter((s) => !test(s));
    if (state.playlist) state.playlist.items = state.playlist.items.filter((it) => !test(it.song));
  };

  const SAMPLES = [
    ['남행열차', '김수희', '트로트', 1980, ['신나는', '추억의'], 5, '사계절', 3],
    ['아모르 파티', '김연자', '트로트', 2010, ['신나는'], 5, '사계절', 2],
    ['여행을 떠나요', '조용필', '가요', 1980, ['신나는', '추억의'], 5, '여름', 3],
    ['붉은 노을', '이문세', '가요', 1980, ['신나는', '추억의'], 5, '사계절', 2],
    ['어머나', '장윤정', '트로트', 2000, ['신나는', '사랑스러운'], 4, '사계절', 3],
    ['개똥벌레', '신형원', '포크', 1980, ['추억의', '따뜻한'], 3, '사계절', 3],
    ['바람이 불어오는 곳', '김광석', '포크', 1990, ['따뜻한', '추억의'], 3, '봄', 3],
    ['제주도의 푸른 밤', '최성원', '가요', 1980, ['따뜻한', '추억의'], 3, '여름', 2],
    ['벚꽃 엔딩', '버스커 버스커', '가요', 2010, ['사랑스러운', '따뜻한'], 3, '봄', 2],
    ['가을이 오면', '이문세', '발라드', 1980, ['사랑스러운', '추억의'], 2, '가을', 3],
    ['광화문 연가', '이문세', '발라드', 1980, ['쓸쓸한', '추억의'], 2, '겨울', 2],
    ['아침이슬', '양희은', '포크', 1970, ['감동적인', '추억의'], 2, '사계절', 3],
    ['사랑으로', '해바라기', '포크', 1980, ['감동적인', '따뜻한'], 2, '사계절', 3],
    ['걱정말아요 그대', '전인권', '가요', 2000, ['감동적인', '따뜻한'], 2, '사계절', 3],
  ];

  /* ---------- 공연 정보 ---------- */
  let openQ = QUESTIONS.find((q) => !answer(q))?.key ?? null;
  const wide = matchMedia('(min-width: 1024px)'); // 넓은 화면에서는 질문을 모두 펼쳐 보여준다
  function renderQuestions() {
    QUESTIONS.forEach((q) => {
      const box = $(`.q[data-q=${q.key}]`);
      const open = wide.matches || openQ === q.key;
      const value = answer(q);
      box.classList.toggle('open', open);
      $('.q-value', box).textContent = value || (open ? '' : '선택하기');
      $('.q-value', box).classList.toggle('todo', !value);
      $('.q-head', box).setAttribute('aria-expanded', open);
      $('.q-head', box).disabled = wide.matches;
    });
  }
  function nextQuestion(from) {
    const at = QUESTIONS.findIndex((q) => q.key === from);
    openQ = QUESTIONS.slice(at + 1).find((q) => !answer(q))?.key ?? null;
    renderQuestions();
    return showQuestion(openQ || from);
  }
  function showQuestion(key) { // 아래 고정 버튼에 가리지 않게
    const box = $(`.q[data-q=${key}]`);
    box.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
    return box;
  }
  wide.addEventListener('change', renderQuestions);
  // 하나만 고르는 질문은 누르는 즉시 다음으로 (키보드 화살표로 훑을 때는 제외)
  $('#gig-fields').addEventListener('click', (e) => {
    if (wide.matches || e.target.type !== 'radio' || !e.detail || !e.target.checked) return;
    setTimeout(() => nextQuestion(e.target.name), 180);
  });

  function showDuration() {
    const v = state.gig.duration;
    setChips($('#gig-form'), 'duration', v);
    $('#gig-minutes').value = v;
    $('[data-action=less-time]').disabled = v <= MIN_DURATION;
    $('[data-action=more-time]').disabled = v >= MAX_DURATION;
  }
  /** 5분 단위로 맞춰 늘리고 줄인다 (32분 → 35분 / 30분) */
  function stepDuration(dir) {
    const at = state.gig.duration / DURATION_STEP;
    state.gig.duration = cleanDuration((dir > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1) * DURATION_STEP) || MIN_DURATION;
    persist();
    showDuration();
    renderQuestions();
    announce(timeLabel(state.gig.duration));
  }

  function fillGigForm() {
    const f = $('#gig-form');
    f.date.value = state.gig.date;
    ['place', 'situation', 'ages', 'moods', 'duration'].forEach((n) => setChips(f, n, state.gig[n]));
    showDuration();
    renderQuestions();
  }
  $('#gig-form').addEventListener('change', (e) => {
    const f = e.currentTarget;
    const typed = e.target.name === 'duration' ? Number(e.target.value) : cleanDuration(Number($('#gig-minutes').value));
    state.gig = cleanGig({
      date: f.date.value, place: getOne(f, 'place'), situation: getOne(f, 'situation'),
      ages: getMany(f, 'ages'), moods: getMany(f, 'moods'), duration: typed || state.gig.duration,
    });
    persist();
    showDuration();
    renderQuestions();
  });
  $('#gig-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!state.songs.length) { location.hash = 'songs'; return toast('먼저 부를 수 있는 노래를 등록해 주세요.'); }
    const had = state.playlist?.items.length;
    change(() => {
      const gig = cleanGig(state.gig);
      state.playlist = { gig, savedId: null, items: R.suggest(state.songs, gig).map((song) => ({ song, locked: false })) };
    }, had ? '새로 제안했어요.' : '');
    location.hash = 'playlist';
  });

  function gigSummary(g) {
    const d = dateLabel(g.date);
    return [d, g.place, g.situation, g.ages.join(', '), g.moods.join(', ')].filter(Boolean).join(' · ');
  }

  /* ---------- 플레이리스트 ---------- */
  function renderPlaylist() {
    const view = $('#view-playlist');
    const p = state.playlist;
    if (!p) {
      view.innerHTML = '<header class="head"><h1 tabindex="-1">플레이리스트</h1></header><div class="empty"><h2>아직 제안받은<br>목록이 없어요</h2><p>공연 정보를 고르면 노래와 순서를 제안해 드려요.</p></div><div class="cta"><a class="btn primary big" href="#gig">공연 정보 고르기</a></div>';
      return;
    }
    const songs = p.items.map((it) => it.song);
    const n = songs.length;
    const total = R.totalMinutes(songs);
    const saved = state.saved.find((s) => s.id === p.savedId);
    let notice = '';
    if (!n) notice = '곡이 없어요. 곡을 추가하거나 다시 제안받아 보세요.';
    else if (total > p.gig.duration) notice = `공연 길이 ${timeLabel(p.gig.duration)}보다 ${timeLabel(total - p.gig.duration)} 길어요.`;
    else if (total < p.gig.duration - 6) {
      notice = `공연 길이 ${timeLabel(p.gig.duration)}까지 ${timeLabel(p.gig.duration - total)} 남아요. ${n >= state.songs.length ? '노래를 더 등록하면' : '곡을 추가하면'} 채울 수 있어요.`;
    }
    const same = saved && JSON.stringify(saved.items.map(pick)) === JSON.stringify(p.items.map(pick));
    view.innerHTML = `<div class="pl">
      <div class="pl-side">
        <header class="head"><h1 tabindex="-1">${saved ? esc(saved.title) : n ? '이 순서 어때요?' : '플레이리스트'}</h1>
          <p>${esc(saved ? saved.situation : gigSummary(p.gig))}</p></header>
        ${n ? `<div class="flow"><p class="flow-total"><b>${n}곡</b><b>약 ${timeLabel(total) || '0분'}</b></p>
          <div class="flow-bars" role="img" aria-label="곡 순서에 따른 신나는 정도: ${songs.map(R.energyOf).join(', ')}">${songs.map((s) => `<i class="e${R.energyOf(s)}"></i>`).join('')}</div>
          <p class="meta">막대가 높을수록 신나는 곡이에요</p></div>` : ''}
        ${notice ? `<p class="notice">${notice}</p>` : ''}
        <div class="row even"><button class="btn" data-action="open-add">곡 추가</button><button class="btn" data-action="resuggest">다시 제안받기</button></div>
        ${n && !same ? `<div class="cta"><button class="btn primary big" data-action="open-save">${saved ? '바뀐 내용 저장하기' : '보관함에 저장하기'}</button></div>` : ''}
      </div>
      <div class="pl-main">
        ${n ? '<p class="hint"><span class="lines" aria-hidden="true"></span> 끌어서 순서 바꾸기, 노래 눌러서 메뉴 열기</p>' : ''}
        <ol class="blocks" id="blocks">${p.items.map((it, i) => block(it, i, n, p.gig)).join('')}</ol>
      </div></div>`;
  }
  const pick = (it) => [it.song.id, it.locked];
  let openBlock = null; // 메뉴를 펼친 곡
  function block({ song, locked }, i, n, gig) {
    const why = R.reasons(song, gig, i, n);
    const t = esc(song.title);
    const open = openBlock === song.id;
    return `<li class="block${locked ? ' locked' : ''}${open ? ' open' : ''}" data-id="${esc(song.id)}">
      <button class="info" data-action="toggle-block" aria-expanded="${open}"><b>${t}${locked ? ' <span class="pin">고정</span>' : ''}</b>
        <span class="meta">${esc([song.artist, R.minutesOf(song) + '분'].filter(Boolean).join(' · '))}</span>
        <span class="why"><strong>${R.roleAt(i, n)}</strong>${why.length ? ` ${esc((open ? why : why.slice(0, 1)).join(', '))}` : ''}</span></button>
      <div class="grip" aria-hidden="true"><span class="lines"></span></div>
      ${open ? `<div class="tools"><button data-action="up" ${i ? '' : 'disabled'}>위로</button><button data-action="down" ${i < n - 1 ? '' : 'disabled'}>아래로</button><button data-action="lock" aria-pressed="${locked}">${locked ? '고정 풀기' : '고정'}</button><button class="remove" data-action="remove">빼기</button></div>` : ''}
    </li>`;
  }
  const indexOfItem = (id) => state.playlist.items.findIndex((it) => it.song.id === id);
  function move(id, step) {
    const items = state.playlist.items;
    const from = indexOfItem(id);
    const to = from + step;
    if (to < 0 || to >= items.length) return;
    items.splice(to, 0, items.splice(from, 1)[0]);
    persist();
    renderPlaylist();
    const li = $$('.block').find((b) => b.dataset.id === id);
    const btn = $(`[data-action=${step < 0 ? 'up' : 'down'}]`, li);
    (btn.disabled ? $('.tools button:not(:disabled)', li) : btn)?.focus({ preventScroll: true });
    li.scrollIntoView({ block: 'nearest' });
    announce(`${items[to].song.title}, ${to + 1}번째`);
  }

  /* 끌어서 순서 바꾸기: 끄는 블록은 그대로 두고 지나친 이웃을 옮긴다 (터치가 끊기지 않도록) */
  let drag = null;
  let justDragged = false;
  $('#view-playlist').addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.block');
    if (!el || drag || e.button || !e.isPrimary || e.target.closest('.tools')) return;
    const grip = e.target.closest('.grip');
    if (e.pointerType !== 'mouse' && !grip) return; // 터치는 손잡이만, 나머지는 화면 스크롤
    if (grip) e.preventDefault();
    drag = { el, list: el.parentElement, id: e.pointerId, y: e.clientY, grab: e.clientY - el.getBoundingClientRect().top, order: ids(el.parentElement).join(), startY: e.clientY, active: false };
    if (grip) startDrag();
  });
  function startDrag() {
    drag.active = true;
    drag.el.classList.add('dragging');
    $('#toast').replaceChildren(); // 끄는 블록을 안내 문구가 가리지 않도록
    drag.frame = requestAnimationFrame(autoScroll);
  }
  const ids = (list) => [...list.children].map((c) => c.dataset.id);
  function follow() {
    const { el, list, y, grab } = drag;
    const top = Math.max(-20, Math.min(list.offsetHeight - el.offsetHeight + 20, y - grab - list.getBoundingClientRect().top));
    const center = top + el.offsetHeight / 2;
    const mid = (n) => n.offsetTop + n.offsetHeight / 2;
    let n;
    while ((n = el.nextElementSibling) && center > mid(n)) shift(n, () => list.insertBefore(n, el));
    while ((n = el.previousElementSibling) && center < mid(n)) shift(n, () => list.insertBefore(n, el.nextElementSibling));
    el.style.transform = `translateY(${top - el.offsetTop}px)`;
  }
  function shift(node, act) {
    const before = node.offsetTop;
    act();
    if (!calm.matches) node.animate([{ transform: `translateY(${before - node.offsetTop}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
  }
  function autoScroll() {
    if (!drag) return;
    const edge = 56;
    const bottom = innerHeight - (wide.matches ? 0 : $('.tabs').offsetHeight + ($('#view-playlist .cta')?.offsetHeight || 0));
    const speed = drag.y < edge ? (drag.y - edge) / 5 : drag.y > bottom - edge ? (drag.y - bottom + edge) / 5 : 0;
    if (speed) { scrollBy(0, Math.max(-10, Math.min(10, speed))); follow(); }
    drag.frame = requestAnimationFrame(autoScroll);
  }
  addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.id) {
    drag.y = e.clientY;
    if (!drag.active && Math.abs(drag.y - drag.startY) > 6) startDrag();
    if (drag.active) follow();
  } });
  function drop(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.active) { drag = null; return; }
    const { list, frame, order, el } = drag;
    justDragged = true; // 끌고 난 직후의 클릭으로 메뉴가 열리지 않게
    setTimeout(() => { justDragged = false; }, 50);
    const next = ids(list);
    cancelAnimationFrame(frame);
    drag = null;
    if (e.type !== 'pointercancel' && next.join() !== order) {
      state.playlist.items = next.map((id) => state.playlist.items[indexOfItem(id)]);
      persist();
      announce(`${state.playlist.items[next.indexOf(el.dataset.id)].song.title}, ${next.indexOf(el.dataset.id) + 1}번째`);
    }
    renderPlaylist();
  }
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);

  function renderAddList() {
    const used = new Set(state.playlist.items.map((it) => it.song.id));
    const rest = state.songs.filter((s) => !used.has(s.id))
      .sort((a, b) => R.scoreSong(b, state.playlist.gig) - R.scoreSong(a, state.playlist.gig));
    $('#add-list').innerHTML = rest.length
      ? `<p class="lead">이 공연에 잘 맞는 순서로 보여드려요</p><ul class="songs">${rest.map((s) => songRow(s, 'add-item', '추가')).join('')}</ul>`
      : '<p>등록한 노래가 모두 목록에 있어요. ‘내 노래’에서 더 등록할 수 있어요.</p>';
  }

  /* ---------- 보관함 ---------- */
  let saveMode = null; // { edit: 보관함 id } 또는 { } (현재 목록 저장)
  function openSave(entry) {
    const p = state.playlist;
    const current = entry || state.saved.find((s) => s.id === p.savedId);
    saveMode = { edit: entry?.id };
    $('#save-dialog-title').textContent = entry ? '제목과 상황을 고쳐주세요' : '어떤 공연인지 적어주세요';
    $('#save-title').value = current?.title ?? '';
    $('#save-situation').value = current ? current.situation : gigSummary(p.gig);
    $('#save-buttons').innerHTML = !entry && current
      ? '<button class="btn primary big" value="update">덮어쓰기</button><button class="btn big" value="new">새 목록으로 저장하기</button>'
      : '<button class="btn primary big" value="new">저장하기</button>';
    setError('save', '');
    $('#save-dialog').showModal();
    if (!current) $('#save-title').focus();
  }
  $('#save-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = text($('#save-title').value, 40);
    const situation = text($('#save-situation').value, 120);
    if (!title) return setError('save', '목록 제목을 적어 주세요.');
    const { edit } = saveMode;
    const p = state.playlist;
    const overwrite = e.submitter?.value === 'update';
    $('#save-dialog').close();
    change(() => {
      if (edit) return Object.assign(state.saved.find((s) => s.id === edit), { title, situation });
      const data = { title, situation, gig: p.gig, items: structuredClone(p.items), savedAt: today() };
      if (overwrite) return Object.assign(state.saved.find((s) => s.id === p.savedId), data);
      const id = uid();
      state.saved.unshift({ id, ...data });
      p.savedId = id;
    }, edit ? '수정했어요.' : `‘${title}’ 저장했어요.`);
  });

  function renderSaved() {
    $('#view-saved').innerHTML = `<header class="head"><h1 tabindex="-1">보관함 ${state.saved.length ? `<span class="count">${state.saved.length}개</span>` : ''}</h1></header>${
      state.saved.length ? `<ul class="saved-list">${state.saved.map((s) => {
        const songs = s.items.map((it) => it.song);
        return `<li><button class="saved-open" data-action="open-saved" data-id="${esc(s.id)}"><b class="arrow">${esc(s.title)}</b>
            ${s.situation ? `<span class="situation">${esc(s.situation)}</span>` : ''}
            <span class="meta">${songs.length}곡 · 약 ${timeLabel(R.totalMinutes(songs)) || '0분'}</span>
            <span class="preview">${songs.slice(0, 3).map((x) => esc(x.title)).join(', ')}${songs.length > 3 ? ` 외 ${songs.length - 3}곡` : ''}</span></button>
          <div class="saved-tools"><button class="link" data-action="edit-saved" data-id="${esc(s.id)}" aria-label="${esc(s.title)} 제목과 상황 수정">수정</button><button class="link remove" data-action="delete-saved" data-id="${esc(s.id)}" aria-label="${esc(s.title)} 삭제">삭제</button></div></li>`;
      }).join('')}</ul>` : '<div class="empty"><h2>저장한 목록이<br>아직 없어요</h2><p>마음에 드는 플레이리스트를 저장하면 여기에 모여요.</p></div>'}`;
  }

  /* ---------- 버튼 동작 ---------- */
  const actions = {
    'new-song': () => openSong(),
    'edit-song': (b) => openSong(findSong(b.dataset.id)),
    'delete-song': () => {
      const id = editingId;
      const { title } = findSong(id);
      $('#song-dialog').close();
      change(() => removeSongs((s) => s.id === id), `‘${title}’ 삭제했어요.`);
    },
    'add-samples': () => change(() => {
      state.songs.push(...SAMPLES.map(([title, artist, genre, era, moods, energy, season, confidence]) => (
        cleanSong({ id: uid(), title, artist, genre, era, moods, energy, season, confidence, minutes: 4, sample: true }))));
    }, '예시 노래를 넣었어요.'),
    'remove-samples': () => change(() => removeSongs((s) => s.sample), '예시 노래를 지웠어요.'),
    'close-dialog': (b) => b.closest('dialog').close(),
    'less-time': () => stepDuration(-1),
    'more-time': () => stepDuration(1),
    'toggle-q': (b) => {
      const { q } = b.closest('.q').dataset;
      openQ = openQ === q ? null : q;
      renderQuestions();
      if (openQ) showQuestion(openQ);
    },
    'next-q': (b) => { const next = nextQuestion(b.closest('.q').dataset.q); $('.q-head', next).focus({ preventScroll: true }); },
    'toggle-block': (b) => {
      if (justDragged) return;
      const { id } = b.closest('.block').dataset;
      openBlock = openBlock === id ? null : id;
      renderPlaylist();
      const li = $$('.block').find((x) => x.dataset.id === id);
      $('.info', li).focus({ preventScroll: true });
      li.scrollIntoView({ block: 'nearest' });
    },
    up: (b) => move(b.closest('.block').dataset.id, -1),
    down: (b) => move(b.closest('.block').dataset.id, 1),
    lock: (b) => {
      const id = b.closest('.block').dataset.id;
      const it = state.playlist.items[indexOfItem(id)];
      it.locked = !it.locked;
      persist();
      renderPlaylist();
      $('[data-action=lock]', $$('.block').find((x) => x.dataset.id === id)).focus({ preventScroll: true });
    },
    remove: (b) => {
      const i = indexOfItem(b.closest('.block').dataset.id);
      change(() => state.playlist.items.splice(i, 1), `‘${state.playlist.items[i].song.title}’ 뺐어요.`);
    },
    resuggest: () => {
      const p = state.playlist;
      if (!state.songs.length) return toast('먼저 부를 수 있는 노래를 등록해 주세요.');
      change(() => {
        const locked = new Set(p.items.filter((it) => it.locked).map((it) => it.song.id));
        const before = p.items.map((it) => it.song.id).join();
        let songs;
        for (let i = 0; i < 8; i++) { // 직전과 똑같은 목록이면 몇 번 더 시도
          songs = R.suggest(state.songs, p.gig, { previous: p.items, shuffle: true });
          if (songs.map((s) => s.id).join() !== before) break;
        }
        p.items = songs.map((song) => ({ song, locked: locked.has(song.id) }));
      }, '다시 제안했어요.');
      scrollTo(0, 0);
    },
    'open-add': () => { renderAddList(); $('#add-dialog').showModal(); },
    'add-item': (b) => {
      const song = findSong(b.dataset.id);
      state.playlist.items.push({ song, locked: false });
      persist(); renderPlaylist(); renderAddList();
      announce(`${song.title} 추가했어요.`);
      ($('#add-list button') || $('#add-dialog button')).focus({ preventScroll: true });
    },
    'open-save': () => openSave(),
    'edit-saved': (b) => openSave(state.saved.find((s) => s.id === b.dataset.id)),
    'delete-saved': (b) => {
      const s = state.saved.find((x) => x.id === b.dataset.id);
      change(() => {
        state.saved = state.saved.filter((x) => x !== s);
        if (state.playlist?.savedId === s.id) state.playlist.savedId = null;
      }, `‘${s.title}’ 삭제했어요.`);
    },
    'open-saved': (b) => {
      const s = state.saved.find((x) => x.id === b.dataset.id);
      change(() => {
        state.playlist = {
          gig: cleanGig(s.gig), savedId: s.id,
          // 그 사이 노래 정보를 고쳤다면 최신 정보로, 삭제했다면 저장 당시 정보로
          items: s.items.map((it) => ({ song: findSong(it.song.id) || structuredClone(it.song), locked: it.locked })),
        };
      }, `‘${s.title}’ 열었어요.`);
      location.hash = 'playlist';
    },
    export: sendBackup,
    'show-install': showInstall,
    'open-outside': openOutside,
    'copy-link': async () => {
      try { await navigator.clipboard.writeText(appUrl()); toast('주소를 복사했어요. Safari나 Chrome에 붙여 넣어 주세요.'); }
      catch { toast(`이 주소를 Safari나 Chrome에 적어 주세요: ${appUrl()}`); }
    },
    'close-tip': () => {
      if (shownTip === 'inapp') inAppClosed = true;
      else saveMeta({ [`${shownTip}Snooze`]: Date.now() + K.SNOOZE[shownTip] });
      renderTip();
    },
    import: () => $('#import-file').click(),
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (b) actions[b.dataset.action](b);
  });
  $$('dialog').forEach((d) => d.addEventListener('click', (e) => {
    // 입력 중인 내용이 사라지지 않도록, 곡 추가 창만 바깥을 눌러 닫는다
    if (e.target === d && d.id === 'add-dialog') d.close();
  }));
  $('#import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      if (raw?.app !== 'busking' || !Array.isArray(raw.songs)) throw new Error('not a backup');
      change(() => { state = cleanState(raw); if (!state.gig.date) state.gig.date = today(); }, '백업 내용으로 바꿨어요.');
      markBackup();
      fillGigForm();
    } catch { toast('백업 파일이 아니에요. 이 앱에서 만든 파일을 골라 주세요.'); }
  });
  $('#song-search').addEventListener('input', renderSongs);
  $('.tabs').addEventListener('click', (e) => { if (e.target.closest('a')) $('#toast').replaceChildren(); });

  /* ---------- 노래가 사라지지 않게 ---------- */
  const env = K.detect(navigator.userAgent, navigator.maxTouchPoints);
  const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const appUrl = () => location.href.split('#')[0];
  let meta = {};
  try { meta = JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch { /* 처음 쓰는 기기 */ }
  function saveMeta(patch) {
    Object.assign(meta, patch);
    try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch { /* 안내 기록은 없어도 된다 */ }
  }

  /** 브라우저에 자동으로 지우지 말아 달라고 요청한다. 받아들일지는 브라우저가 정한다. */
  let asked = false;
  async function askToKeep() {
    if (asked || !state.songs.length || !navigator.storage?.persist) return;
    asked = true;
    try {
      const kept = await navigator.storage.persisted() || await navigator.storage.persist();
      $('#keep-status').textContent = kept ? '이 브라우저는 공간이 부족해도 노래를 자동으로 지우지 않아요.' : '';
    } catch { /* 지원하지 않는 브라우저 */ }
  }

  const markBackup = () => { saveMeta({ backupAt: Date.now(), backupOf: K.fingerprint(state) }); renderTip(); };
  async function sendBackup() {
    const body = JSON.stringify({ app: 'busking', version: 1, ...state }, null, 2);
    const name = `버스킹-백업-${today()}`;
    if (env.mobile && navigator.canShare) {
      // 안드로이드 Chrome은 .json 공유를 막아서 .txt로 보낸다 (불러오기는 둘 다 가능)
      const file = new File([body], `${name}.txt`, { type: 'text/plain' });
      if (navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          markBackup();
          return toast('백업 파일을 보냈어요.');
        } catch (e) {
          if (e.name === 'AbortError') return; // 보내기를 취소함
        }
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
    a.download = `${name}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    if (env.inApp) return toast('파일이 생기지 않으면 Safari나 Chrome에서 열어 주세요.'); // 앱 안 브라우저는 내려받기를 막기도 한다
    markBackup();
    toast('백업 파일을 만들었어요. 내려받은 파일을 확인해 주세요.');
  }

  let installPrompt = null; // 안드로이드 Chrome이 주는 설치 창
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
  addEventListener('appinstalled', () => { installPrompt = null; saveMeta({ installSnooze: Number.MAX_SAFE_INTEGER }); toast('홈 화면에 추가했어요. 이제 그 아이콘으로 열어 주세요.'); renderTip(); });
  async function showInstall() {
    if (installPrompt) {
      const p = installPrompt;
      installPrompt = null;
      try { await p.prompt(); return; } catch { /* 설치 창이 안 뜨면 아래 방법을 안내한다 */ }
    }
    const n = K.ownSongs(state).length;
    const steps = env.os === 'ios'
      ? ['화면 아래나 위의 <b>공유 버튼</b>(네모에서 화살표가 나온 모양)을 누르세요. 안 보이면 <b>⋯</b>를 먼저 누르세요.', '목록을 내려 <b>홈 화면에 추가</b>를 누르세요.', '오른쪽 위 <b>추가</b>를 누르세요.', '앞으로는 홈 화면의 <b>버스킹</b> 아이콘으로 여세요.']
      : ['오른쪽 위 <b>⋮</b> 메뉴를 누르세요.', '<b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 누르세요.', '앞으로는 홈 화면의 <b>버스킹</b> 아이콘으로 여세요.'];
    // 아이폰은 Safari와 홈 화면 앱의 저장 공간이 나뉘어 있다
    const carry = env.os === 'ios' && (n || state.saved.length)
      ? `<div class="carry"><p>지금 등록한 ${n ? `${n}곡은` : '목록은'} 홈 화면 앱으로 저절로 옮겨지지 않아요. 먼저 백업 파일을 보내 두고, 홈 화면 앱에서 <b>백업 불러오기</b>를 눌러 주세요.</p><button class="btn" data-action="export">백업 파일 보내기</button></div>` : '';
    $('#install-steps').innerHTML = `${carry}<ol class="steps">${steps.map((t) => `<li><span>${t}</span></li>`).join('')}</ol>`;
    $('#install-dialog').showModal();
  }
  function openOutside() {
    location.href = K.externalUrl(env, appUrl());
  }

  let shownTip = null;
  let inAppClosed = false;
  function renderTip() {
    shownTip = K.pickTip({ env, installed: installed(), state, meta, now: Date.now(), inAppClosed });
    const browser = env.os === 'ios' ? 'Safari' : 'Chrome';
    const tips = {
      inapp: () => ({
        title: `${browser}에서 열어 주세요`,
        text: `여기서 등록한 노래는 ${browser}에서 보이지 않아요.${K.ownSongs(state).length ? ' 이미 등록한 노래는 아래 ‘백업과 복원’에서 파일로 먼저 보내 주세요.' : ''}`,
        action: K.externalUrl(env, appUrl()) ? ['open-outside', '다른 브라우저로 열기'] : ['copy-link', '주소 복사하기'],
      }),
      install: () => ({ title: '홈 화면에 추가해 주세요', text: '앱처럼 바로 열 수 있고, 노래도 더 안전하게 남아요.', action: ['show-install', '추가하는 방법'] }),
      backup: () => ({
        title: '노래를 백업해 두세요',
        text: '휴대폰을 바꾸거나 잃어버려도 다시 불러올 수 있어요.',
        action: ['export', env.mobile ? '백업 파일 보내기' : '백업 파일 만들기'],
      }),
    };
    const box = $('#tip');
    // 앱 안 브라우저 안내는 모든 화면에, 나머지는 ‘내 노래’에서만
    box.hidden = !shownTip || (shownTip !== 'inapp' && currentView() !== 'songs');
    if (box.hidden) return box.replaceChildren();
    const { title, text: body, action } = tips[shownTip]();
    box.innerHTML = `<b>${title}</b><p>${body}</p><div class="row"><button class="btn" data-action="${action[0]}">${action[1]}</button><button class="link" data-action="close-tip">나중에</button></div>`;
  }
  $('#export-button').textContent = env.mobile ? '백업 파일 보내기' : '백업 파일 만들기';
  $('#install-button').hidden = !env.mobile || env.inApp || installed();

  /* ---------- 화면 전환 ---------- */
  const views = ['songs', 'gig', 'playlist', 'saved'];
  const currentView = () => oneOf(location.hash.slice(1), views) || (state.playlist ? 'playlist' : 'songs');
  function render() {
    const view = currentView();
    views.forEach((v) => { $(`#view-${v}`).hidden = v !== view; });
    $$('.tabs a').forEach((a) => (a.hash === `#${view}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    ({ songs: renderSongs, gig() {}, playlist: renderPlaylist, saved: renderSaved })[view]();
    renderTip();
  }
  addEventListener('hashchange', () => { render(); scrollTo(0, 0); $(`#view-${currentView()} h1`).focus({ preventScroll: true }); });
  // 다른 창에서 바꾼 내용을 덮어쓰지 않도록 맞춘다
  addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) { state = cleanState(JSON.parse(e.newValue)); fillGigForm(); render(); } });

  fillGigForm();
  render();
  askToKeep();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
