/* 노래가 사라지지 않게 돕는 판단 로직. 화면과 무관한 순수 함수만 둡니다. (브라우저와 Node 테스트에서 함께 사용) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Keep = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAY = 24 * 60 * 60 * 1000;
  const FIRST_BACKUP_SONGS = 5;   // 백업한 적이 없으면 이만큼 등록했을 때 알림
  const BACKUP_EVERY = 14 * DAY;  // 바뀐 내용이 있을 때 다시 알리는 간격
  const SNOOZE = { install: 14 * DAY, backup: 7 * DAY };

  /** 기기와 브라우저 종류. touchPoints는 데스크톱처럼 보이는 아이패드를 가려내는 데 쓴다. */
  function detect(ua, touchPoints = 0) {
    const os = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1) ? 'ios'
      : /Android/.test(ua) ? 'android' : 'other';
    const kakao = /KAKAOTALK/i.test(ua);
    const inApp = kakao || /NAVER\(inapp|DaumApps|Instagram|FBAN|FBAV|\bLine\/|; wv\)/i.test(ua);
    return { os, mobile: os !== 'other', kakao, inApp };
  }

  /** 앱 안 브라우저에서 Safari·Chrome으로 여는 주소. 방법이 없으면 null */
  function externalUrl(env, href) {
    if (env.kakao) return `kakaotalk://web/openExternal?url=${encodeURIComponent(href)}`;
    if (env.os === 'android' && href.startsWith('https://')) {
      return `intent://${href.slice('https://'.length).split('#')[0]}#Intent;scheme=https;package=com.android.chrome;end`;
    }
    return null;
  }

  const ownSongs = (state) => state.songs.filter((s) => !s.sample);

  /** 백업이 필요한 내용(직접 등록한 노래, 보관함)의 지문. 바뀌었는지 비교할 때 쓴다. */
  function fingerprint(state) {
    const text = JSON.stringify([ownSongs(state), state.saved]);
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = (h * 33 + text.charCodeAt(i)) | 0;
    return `${text.length}.${h}`;
  }

  function backupDue(state, meta, now) {
    if (now < (meta.backupSnooze || 0)) return false;
    if (!meta.backupAt) return ownSongs(state).length >= FIRST_BACKUP_SONGS || state.saved.length > 0;
    return now - meta.backupAt >= BACKUP_EVERY && fingerprint(state) !== meta.backupOf;
  }

  /** 지금 보여줄 안내 하나. 가장 위험한 상황부터 고른다. */
  function pickTip({ env, installed, state, meta, now, inAppClosed }) {
    if (env.inApp) return inAppClosed ? null : 'inapp';
    if (env.mobile && !installed && now >= (meta.installSnooze || 0)) return 'install';
    return backupDue(state, meta, now) ? 'backup' : null;
  }

  return { SNOOZE, detect, externalUrl, ownSongs, fingerprint, backupDue, pickTip };
});
