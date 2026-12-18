const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/recommend.js');

const gig = { date: '2026-10-10', ages: ['60대'], moods: ['추억의'], place: '공원', situation: '낮 버스킹', duration: 30 };
const song = (id, extra) => ({ id, title: id, moods: [], ...extra });
const library = Array.from({ length: 14 }, (_, i) => song('s' + i, {
  artist: 'a' + (i % 5), genre: R.OPTIONS.genres[i % 4], era: 1970 + (i % 5) * 10,
  energy: 1 + (i % 5), confidence: 1 + (i % 3), moods: [R.OPTIONS.moods[i % 7]], minutes: 3 + (i % 3),
}));
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test('60대 청중에게는 80년대 곡이 2020년대 곡보다 점수가 높다', () => {
  assert.ok(R.scoreSong(song('a', { era: 1980 }), gig) > R.scoreSong(song('b', { era: 2020 }), gig));
});
test('계절이 맞는 곡 > 사계절 > 반대 계절', () => {
  const at = (season) => R.scoreSong(song('a', { season }), gig);
  assert.ok(at('가을') > at('사계절') && at('사계절') > at('봄'));
});
test('공연 시간을 넘지 않고 중복이 없다', () => {
  for (let i = 0; i < 300; i++) {
    const duration = 5 + (i % 60) * 5;
    const list = R.suggest(library, { ...gig, duration }, { shuffle: true, random });
    assert.ok(list.length && R.totalMinutes(list) <= duration);
    assert.equal(new Set(list.map((s) => s.id)).size, list.length);
  }
});
test('고정한 곡은 같은 자리에 남는다', () => {
  const first = R.suggest(library, gig);
  for (let i = 0; i < 300; i++) {
    const at = i % first.length;
    const previous = first.map((s, j) => ({ song: s, locked: j === at }));
    const next = R.suggest(library, gig, { previous, shuffle: true, random });
    assert.equal(next.filter((s) => s.id === first[at].id).length, 1);
    assert.ok(next.every(Boolean));
    if (at < next.length) assert.equal(next[at].id, first[at].id);
  }
});
test('고정한 곡이 공연 시간보다 길어도 모두 남는다', () => {
  const previous = library.map((s) => ({ song: s, locked: true }));
  assert.deepEqual(R.suggest(library, gig, { previous }).map((s) => s.id), library.map((s) => s.id));
});
test('절정이 중반보다 신난다', () => {
  const list = R.suggest(library, { ...gig, duration: 60 });
  const of = (role) => list.filter((_, i) => R.roleAt(i, list.length) === role).map(R.energyOf);
  assert.ok(Math.min(...of('절정')) >= Math.max(...of('중반')));
});
test('제목만 있는 노래와 빈 목록도 처리한다', () => {
  assert.deepEqual(R.suggest([], gig), []);
  assert.equal(R.suggest([{ id: 'x', title: 'x' }], {}).length, 1);
  assert.deepEqual(R.reasons({ id: 'x', title: 'x' }, gig, 0, 1), []);
});
