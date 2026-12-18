/* 선곡·순서 추천 로직. 화면과 무관한 순수 함수만 둡니다. (브라우저와 Node 테스트에서 함께 사용) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Recommend = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const OPTIONS = {
    genres: ['가요', '발라드', '트로트', '포크', '댄스', '팝송', 'OST', '동요·민요'],
    eras: [
      { value: 1960, label: '60년대 이전' }, { value: 1970, label: '70년대' },
      { value: 1980, label: '80년대' }, { value: 1990, label: '90년대' },
      { value: 2000, label: '2000년대' }, { value: 2010, label: '2010년대' },
      { value: 2020, label: '2020년대' },
    ],
    moods: ['신나는', '따뜻한', '잔잔한', '감동적인', '추억의', '사랑스러운', '쓸쓸한'],
    seasons: ['사계절', '봄', '여름', '가을', '겨울'],
    // age: 그 연령대를 대표하는 나이
    ages: [
      { value: '어린이', age: 8 }, { value: '10대', age: 15 }, { value: '20대', age: 25 },
      { value: '30대', age: 35 }, { value: '40대', age: 45 }, { value: '50대', age: 55 },
      { value: '60대', age: 65 }, { value: '70대 이상', age: 75 },
    ],
    // energy: 그 장소·상황에 어울리는 신나는 정도(1~5)
    places: [
      { value: '공원', energy: 3 }, { value: '거리·역 앞', energy: 3.5 },
      { value: '시장', energy: 4.5 }, { value: '축제 무대', energy: 4.5 },
      { value: '바닷가', energy: 3.5 }, { value: '산책로', energy: 2 },
      { value: '카페', energy: 2 }, { value: '복지관·요양원', energy: 3 },
    ],
    situations: [
      { value: '낮 버스킹', energy: 3.5 }, { value: '저녁 버스킹', energy: 2 },
      { value: '축제·행사', energy: 4.5 }, { value: '잔치·생일', energy: 4.5 },
      { value: '위문·봉사', energy: 3 }, { value: '연말 모임', energy: 3.5 },
    ],
    durations: [10, 20, 30, 40, 50, 60, 90, 120], // 바로 고르는 버튼. 그 밖의 시간은 직접 입력
    durationRange: { min: 5, max: 300, step: 5 },
  };

  const WEIGHTS = { age: 30, mood: 25, energy: 20, confidence: 15, season: 10 };
  const TALK_MINUTES = 1;      // 곡 사이 멘트 시간
  const DEFAULT_MINUTES = 4;   // 곡 길이를 모를 때
  const NEUTRAL = 0.5;         // 정보가 없을 때의 중간 점수
  const ENDING_MOODS = ['감동적인', '추억의', '따뜻한'];

  const energyOf = (s) => s.energy || 3;
  const confidenceOf = (s) => s.confidence || 2;
  const minutesOf = (s) => s.minutes || DEFAULT_MINUTES;
  const clamp01 = (n) => Math.max(0, Math.min(1, n));
  const closeness = (a, b) => clamp01(1 - Math.abs(a - b) / 4);

  function totalMinutes(songs) {
    if (!songs.length) return 0;
    return songs.reduce((sum, s) => sum + minutesOf(s), 0) + (songs.length - 1) * TALK_MINUTES;
  }

  function seasonOf(date) {
    const m = Number(String(date || '').split('-')[1]);
    if (!m) return null;
    return m >= 3 && m <= 5 ? '봄' : m >= 6 && m <= 8 ? '여름' : m >= 9 && m <= 11 ? '가을' : '겨울';
  }

  /** 노래가 나온 때에 청중이 12~29세였으면 1점, 멀어질수록 낮아짐 */
  function eraFit(era, age, year) {
    const ageThen = era + 5 - (year - age);
    const gap = ageThen < 12 ? 12 - ageThen : ageThen > 29 ? ageThen - 29 : 0;
    return clamp01(1 - gap / 20);
  }

  function ageFit(song, gig) {
    const year = Number(String(gig.date || '').slice(0, 4)) || new Date().getFullYear();
    const wanted = OPTIONS.ages.filter((a) => (gig.ages || []).includes(a.value));
    const known = song.era || song.genre === '동요·민요';
    if (!wanted.length || !known) return { value: NEUTRAL, best: [] };
    const fits = wanted.map((a) => {
      const byEra = song.era ? eraFit(song.era, a.age, year) : NEUTRAL;
      return { label: a.value, fit: a.value === '어린이' && song.genre === '동요·민요' ? 1 : byEra };
    });
    return {
      value: fits.reduce((sum, f) => sum + f.fit, 0) / fits.length,
      best: fits.filter((f) => f.fit >= 0.9).map((f) => f.label),
    };
  }

  function moodFit(song, gig) {
    const wanted = gig.moods || [];
    const has = song.moods || [];
    if (!wanted.length || !has.length) return { value: NEUTRAL, hits: [] };
    const hits = wanted.filter((m) => has.includes(m));
    return { value: hits.length ? 0.7 + 0.3 * (hits.length / wanted.length) : 0, hits };
  }

  function targetEnergy(gig) {
    const found = [
      OPTIONS.places.find((p) => p.value === gig.place),
      OPTIONS.situations.find((s) => s.value === gig.situation),
    ].filter(Boolean);
    return found.length ? found.reduce((sum, x) => sum + x.energy, 0) / found.length : null;
  }

  function seasonFit(song, gig) {
    const now = seasonOf(gig.date);
    if (!now || !song.season || song.season === '사계절') return NEUTRAL;
    if (song.season === now) return 1;
    const order = ['봄', '여름', '가을', '겨울'];
    const opposite = Math.abs(order.indexOf(song.season) - order.indexOf(now)) === 2;
    return opposite ? 0 : 0.3;
  }

  /** 오늘 공연에 얼마나 어울리는지 0~100점 */
  function scoreSong(song, gig) {
    const target = targetEnergy(gig);
    return WEIGHTS.age * ageFit(song, gig).value
      + WEIGHTS.mood * moodFit(song, gig).value
      + WEIGHTS.energy * (target === null ? NEUTRAL : closeness(energyOf(song), target))
      + WEIGHTS.confidence * ((confidenceOf(song) - 1) / 2)
      + WEIGHTS.season * seasonFit(song, gig);
  }

  /** 공연 시간만큼 고르기. 같은 가수·장르가 몰리면 감점 */
  function selectSongs(songs, gig, locked, jitter) {
    const chosen = locked.slice();
    const pool = songs
      .filter((s) => !locked.some((l) => l.id === s.id))
      .map((song) => ({ song, score: scoreSong(song, gig) + jitter() }));
    const limit = gig.duration || 30;
    for (;;) {
      let best = null;
      for (const c of pool) {
        if (totalMinutes([...chosen, c.song]) > limit) continue;
        const same = (key) => chosen.filter((s) => c.song[key] && s[key] === c.song[key]).length;
        const adjusted = c.score - 12 * same('artist') - 3 * same('genre');
        if (!best || adjusted > best.adjusted) best = { c, adjusted };
      }
      if (!best) return chosen;
      chosen.push(best.c.song);
      pool.splice(pool.indexOf(best.c), 1);
    }
  }

  /** 위치별 역할: 오프닝 → 중반 → 절정 → 엔딩 */
  function roleAt(index, count) {
    if (index === 0) return '오프닝';
    if (index === count - 1) return '엔딩';
    const climax = Math.ceil((count - 2) * 0.4);
    return index >= count - 1 - climax ? '절정' : '중반';
  }

  function takeBest(list, value) {
    let at = 0;
    list.forEach((s, i) => { if (value(s) > value(list[at])) at = i; });
    return list.splice(at, 1)[0];
  }

  /** lockedAt: Map(위치 → 노래). 고정한 곡은 그 자리에 둔다. */
  function arrange(songs, gig, lockedAt, jitter) {
    const n = songs.length;
    const slots = new Array(n).fill(null);
    for (const [index, song] of [...lockedAt].sort((a, b) => a[0] - b[0])) {
      let i = Math.min(index, n - 1);
      while (i >= 0 && slots[i]) i--;
      if (i < 0) i = slots.indexOf(null);
      slots[i] = song;
    }
    const rest = songs.filter((s) => !slots.includes(s));
    const noise = new Map(rest.map((s) => [s, jitter() / 20]));
    const free = (role) => slots.map((s, i) => i).filter((i) => !slots[i] && roleAt(i, n) === role);

    if (free('오프닝').length) {
      slots[0] = takeBest(rest, (s) => confidenceOf(s) / 3 + closeness(energyOf(s), 3.5) + noise.get(s));
    }
    if (free('엔딩').length) {
      slots[n - 1] = takeBest(rest, (s) => scoreSong(s, gig) / 100
        + ((s.moods || []).some((m) => ENDING_MOODS.includes(m)) ? 0.5 : 0) + noise.get(s));
    }
    const byEnergy = (a, b) => energyOf(a) + noise.get(a) - energyOf(b) - noise.get(b);
    rest.sort(byEnergy);
    const climaxSlots = free('절정');
    const climax = climaxSlots.length ? rest.splice(-climaxSlots.length) : [];
    climaxSlots.forEach((slot, i) => { slots[slot] = climax[i]; });
    rest.reverse();
    free('중반').forEach((slot, i) => { slots[slot] = rest[i]; });

    // 같은 가수가 연달아 나오면 같은 역할 안에서 자리 바꾸기
    const sameArtist = (i) => i > 0 && i < n && slots[i].artist && slots[i].artist === slots[i - 1].artist;
    const clashes = () => slots.filter((_, i) => sameArtist(i)).length;
    for (let i = 1; i < n; i++) {
      if (!sameArtist(i)) continue;
      for (let j = 1; j < n - 1; j++) {
        if (j === i || lockedAt.size && [...lockedAt.values()].some((s) => s === slots[i] || s === slots[j])) continue;
        if (roleAt(i, n) !== roleAt(j, n)) continue;
        const before = clashes();
        [slots[i], slots[j]] = [slots[j], slots[i]];
        if (clashes() < before) break;
        [slots[i], slots[j]] = [slots[j], slots[i]];
      }
    }
    return slots;
  }

  /**
   * @param songs  등록된 노래 전체
   * @param gig    공연 정보
   * @param opts   previous: [{song, locked}] 직전 목록 / shuffle: 조금 다른 결과를 원할 때 / random: 테스트용
   */
  function suggest(songs, gig, opts = {}) {
    const random = opts.random || Math.random;
    const jitter = opts.shuffle ? () => (random() - 0.5) * 24 : () => 0;
    const lockedAt = new Map();
    (opts.previous || []).forEach((item, i) => { if (item.locked) lockedAt.set(i, item.song); });
    const chosen = selectSongs(songs, gig, [...lockedAt.values()], jitter);
    return arrange(chosen, gig, lockedAt, jitter);
  }

  /** 지금 위치 기준으로 고른 이유. 순서를 바꾸면 이유도 함께 바뀐다. */
  function reasons(song, gig, index, count) {
    const out = [];
    const role = roleAt(index, count);
    const energy = song.energy || 0;
    const moods = song.moods || [];
    if (role === '오프닝' && song.confidence === 3 && energy >= 3) out.push('자신 있는 곡으로 시작');
    else if (role === '오프닝' && (energy === 3 || energy === 4)) out.push('발길 잡기 좋은 곡');
    if (role === '중반' && energy && energy <= 2) out.push('쉬어 가는 잔잔한 곡');
    if (role === '절정' && energy >= 4) out.push('분위기를 올리는 곡');
    if (role === '엔딩' && moods.some((m) => ENDING_MOODS.includes(m))) out.push('여운이 남는 마무리');

    const age = ageFit(song, gig);
    if (age.best.length) out.push(`${age.best.join('·')}에게 익숙한 곡`);
    const mood = moodFit(song, gig);
    if (mood.hits.length) out.push(`${mood.hits.join('·')} 분위기`);
    const season = seasonOf(gig.date);
    if (season && song.season === season) out.push(`${season}에 어울림`);
    const target = targetEnergy(gig);
    if (energy && target !== null && Math.abs(energy - target) <= 0.75) {
      out.push(`${gig.place || gig.situation}에 어울림`);
    }
    if (song.confidence === 3 && role !== '오프닝') out.push('자신 있는 곡');
    return out.slice(0, 3);
  }

  return { OPTIONS, suggest, scoreSong, reasons, roleAt, totalMinutes, seasonOf, minutesOf, energyOf };
});
