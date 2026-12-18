const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../js/keep.js');

const DAY = 864e5;
const NOW = 1_800_000_000_000;
const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
};
const songs = (n, extra) => Array.from({ length: n }, (_, i) => ({ id: 's' + i, title: 't' + i, ...extra }));
const base = { env: K.detect(UA.mac), installed: false, state: { songs: [], saved: [] }, meta: {}, now: NOW };

test('기기와 앱 안 브라우저를 구분한다', () => {
  assert.deepEqual([UA.iphone, UA.android, UA.mac].map((u) => K.detect(u).os), ['ios', 'android', 'other']);
  assert.equal(K.detect(UA.mac, 5).os, 'ios'); // 아이패드
  assert.ok(Object.values(UA).every((u) => !K.detect(u).inApp));
  for (const s of [' KAKAOTALK 10.8.5', ' NAVER(inapp; search; 1000; 12.0)', ' Instagram 300.0', ' [FBAN/FBIOS]']) {
    assert.ok(K.detect(UA.iphone + s).inApp, s);
  }
});
test('바깥 브라우저로 여는 주소', () => {
  const href = 'https://a.io/b/#songs';
  assert.equal(K.externalUrl(K.detect(UA.iphone + ' KAKAOTALK'), href), 'kakaotalk://web/openExternal?url=https%3A%2F%2Fa.io%2Fb%2F%23songs');
  assert.equal(K.externalUrl(K.detect(UA.android + ' Instagram'), href), 'intent://a.io/b/#Intent;scheme=https;package=com.android.chrome;end');
  assert.equal(K.externalUrl(K.detect(UA.iphone + ' Instagram'), href), null);
});
test('안내는 앱 안 브라우저 → 설치 → 백업 순으로 하나만', () => {
  const state = { songs: songs(5), saved: [] };
  const pick = (o) => K.pickTip({ ...base, state, ...o });
  assert.equal(pick({ env: K.detect(UA.iphone + ' KAKAOTALK') }), 'inapp');
  assert.equal(pick({ env: K.detect(UA.iphone + ' KAKAOTALK'), inAppClosed: true }), null);
  assert.equal(pick({ env: K.detect(UA.iphone) }), 'install');
  assert.equal(pick({ env: K.detect(UA.iphone), installed: true }), 'backup');
  assert.equal(pick({ env: K.detect(UA.iphone), meta: { installSnooze: NOW + DAY, backupSnooze: NOW + DAY } }), null);
  assert.equal(pick({}), 'backup'); // PC에는 설치 안내를 하지 않는다
});
test('백업 알림은 필요할 때만', () => {
  const state = { songs: songs(5), saved: [] };
  const done = { backupAt: NOW - 15 * DAY, backupOf: K.fingerprint(state) };
  assert.equal(K.backupDue({ songs: songs(4), saved: [] }, {}, NOW), false);
  assert.equal(K.backupDue({ songs: songs(20, { sample: true }), saved: [] }, {}, NOW), false); // 예시 노래는 제외
  assert.equal(K.backupDue(state, done, NOW), false);                                            // 바뀐 것 없음
  assert.equal(K.backupDue({ songs: songs(6), saved: [] }, done, NOW), true);
  assert.equal(K.backupDue({ songs: songs(6), saved: [] }, { ...done, backupAt: NOW - DAY }, NOW), false);
});
