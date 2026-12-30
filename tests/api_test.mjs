import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.mjs';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vieteng-test-'));
const dbPath = path.join(tmpDir, 'test.db');

const { app, appDb } = await createApp({ dbPath, disableScheduler: true });
const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

class Client {
  constructor() { this.cookie = ''; }
  async req(method, urlPath, body) {
    const headers = {};
    if (this.cookie) headers.Cookie = this.cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${base}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const m = setCookie.match(/ve_sid=([^;]+)/);
      if (m) this.cookie = m[1] ? `ve_sid=${m[1]}` : '';
    }
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.text();
    return { status: res.status, headers: res.headers, data };
  }
}

try {
  const a = new Client();
  const b = new Client();

  // 1. Health & curriculum counts (English + Korean)
  const health = await a.req('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.dbReady, true);
  assert.equal(health.data.author, 'Lê Trí Dũng');
  assert.equal(health.data.dbDialect, 'sqlite');
  assert.equal(health.data.units, 14);
  assert.equal(health.data.words, 178);
  assert.equal(health.data.grammarTopics, 14);
  assert.equal(health.data.koUnits, 10);
  assert.equal(health.data.koWords, 150);
  assert.equal(health.data.koGrammarTopics, 10);
  console.log('[PASS] Health & EN+KO curriculum integrity (EN: 14u/178w/14g, KO: 10u/150w/10g)');

  // 1b. Cron tick security check
  process.env.CRON_SECRET = 'test_secret_123';
  const cronDenied = await a.req('GET', '/api/cron/tick?secret=wrong');
  assert.equal(cronDenied.status, 403);
  const cronOk = await a.req('GET', '/api/cron/tick?secret=test_secret_123');
  assert.equal(cronOk.status, 200);
  assert.equal(cronOk.data.ok, true);
  console.log('[PASS] Cron tick endpoint protected by CRON_SECRET');

  // 2. Protected route rejects unauthenticated access
  const unauth = await a.req('GET', '/api/state');
  assert.equal(unauth.status, 401);
  console.log('[PASS] Unauthenticated request properly rejected (401)');

  // 3. Auth validation, registration, duplicate rejection, wrong password, login
  const weakPw = await a.req('POST', '/api/auth/register', { username: 'alice', password: '123' });
  assert.equal(weakPw.status, 400);

  const regA = await a.req('POST', '/api/auth/register', { username: 'alice', displayName: 'Alice VN', password: 'Password123' });
  assert.equal(regA.status, 201);
  assert.equal(regA.data.user.username, 'alice');
  assert.ok(a.cookie.startsWith('ve_sid='));

  const dup = await b.req('POST', '/api/auth/register', { username: 'alice', password: 'Password123' });
  assert.equal(dup.status, 409);

  const wrongPw = await b.req('POST', '/api/auth/login', { username: 'alice', password: 'WrongPassword' });
  assert.equal(wrongPw.status, 401);

  const regB = await b.req('POST', '/api/auth/register', { username: 'bob', displayName: 'Bob VN', password: 'Password456' });
  assert.equal(regB.status, 201);
  console.log('[PASS] Auth register, duplicate guard, password hashing & cookie session');

  // 4. Curriculum load & custom word CRUD + multi-user isolation
  const addCustom = await a.req('POST', '/api/vocab/custom', {
    word: 'resilient',
    ipa: '/rɪˈzɪl.jənt/',
    pos: 'adj.',
    meaningVi: 'kiên cường, bền bỉ',
    exampleEn: 'She is very resilient under pressure.'
  });
  assert.equal(addCustom.status, 201);
  const customId = addCustom.data.id;

  const curA = await a.req('GET', '/api/curriculum');
  const curB = await b.req('GET', '/api/curriculum');
  const customUnitA = curA.data.units.find((u) => u.id === 'custom_personal');
  const customUnitB = curB.data.units.find((u) => u.id === 'custom_personal');
  assert.equal(customUnitA.words.length, 1);
  assert.equal(customUnitA.words[0].word, 'resilient');
  assert.equal(customUnitB.words.length, 0);

  // 4b. Korean curriculum, Korean custom word & Korean SRS + grammar
  assert.ok(curA.data.languages && curA.data.languages.ko);
  assert.equal(curA.data.languages.ko.units.length, 11); // 10 TOPIK I units + custom_personal_ko
  assert.equal(curA.data.languages.ko.grammarTopics.length, 10);
  const koQTotal = curA.data.languages.ko.grammarTopics.reduce((acc, t) => acc + t.questions.length, 0);
  assert.equal(koQTotal, 50);

  const addCustomKo = await a.req('POST', '/api/vocab/custom', {
    lang: 'ko',
    word: '사랑하다',
    ipa: '[sa-rang-ha-da]',
    pos: 'v.',
    meaningVi: 'yêu thương',
    exampleEn: '가족을 사랑해요.'
  });
  assert.equal(addCustomKo.status, 201);
  assert.ok(addCustomKo.data.id.startsWith('custom_kr_'));

  const curA2 = await a.req('GET', '/api/curriculum');
  const customKoA = curA2.data.languages.ko.units.find((u) => u.id === 'custom_personal_ko');
  const customEnA2 = curA2.data.languages.en.units.find((u) => u.id === 'custom_personal');
  assert.equal(customKoA.words.length, 1);
  assert.equal(customKoA.words[0].word, '사랑하다');
  assert.equal(customEnA2.words.length, 1); // EN and KO custom decks stay cleanly separated

  const koEnroll = await a.req('POST', '/api/vocab/mode', { wordId: 'kr01_01', mode: 'enroll' });
  assert.equal(koEnroll.status, 200);
  assert.equal(koEnroll.data.progress.srsStage, 1);

  const koGp = await a.req('POST', '/api/grammar/progress', {
    topicId: 'kr_gt_1',
    theoryCompleted: true,
    bestScore: 5,
    totalQuestions: 5,
    answeredDelta: 5,
    incrementAttempts: true
  });
  assert.equal(koGp.status, 200);
  assert.equal(koGp.data.grammarProgress.kr_gt_1.bestScore, 5);
  console.log('[PASS] Korean TOPIK I curriculum (10u/150w/10g/50q), KO custom deck, KO SRS & KO grammar');

  // 5. Đường thuộc từ -> SRS auto-enrollment (Flashcard + 2 of 3 modes)
  const wordId = 'evu01_13'; // mother
  let r1 = await a.req('POST', '/api/vocab/mode', { wordId, mode: 'flashcard' });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.progress.srsStage, 0);

  let r2 = await a.req('POST', '/api/vocab/mode', { wordId, mode: 'quiz' });
  assert.equal(r2.data.progress.srsStage, 0);

  let r3 = await a.req('POST', '/api/vocab/mode', { wordId, mode: 'listen' });
  assert.equal(r3.data.newlyLearned, true);
  assert.equal(r3.data.progress.srsStage, 1);
  assert.equal(r3.data.progress.intervalDays, 1);
  console.log('[PASS] Mastery Path (Flashcard + 2/3 modes -> auto SRS stage 1 / 1 day)');

  // 6. SRS full 1 -> 3 -> 7 -> 14 -> 30 -> 60d progression + lapse
  const expectedDays = [3, 7, 14, 30, 60, 60];
  for (const exp of expectedDays) {
    const rev = await a.req('POST', '/api/vocab/review', { wordId, rating: 'good' });
    assert.equal(rev.status, 200);
    assert.equal(rev.data.progress.intervalDays, exp);
  }
  const lapse = await a.req('POST', '/api/vocab/review', { wordId, rating: 'again' });
  assert.equal(lapse.data.progress.srsStage, 1);
  assert.equal(lapse.data.progress.intervalDays, 1);
  assert.equal(lapse.data.progress.lapses, 1);
  console.log('[PASS] SRS Ebbinghaus progression (1->3->7->14->30->60d) & lapse reset');

  // 7. Grammar progress & state sync
  const gp = await a.req('POST', '/api/grammar/progress', {
    topicId: 'gt_1',
    theoryCompleted: true,
    bestScore: 5,
    totalQuestions: 5,
    answeredDelta: 5,
    incrementAttempts: true
  });
  assert.equal(gp.status, 200);
  assert.equal(gp.data.grammarProgress.gt_1.bestScore, 5);

  const stateA = await a.req('GET', '/api/state');
  const stateB = await b.req('GET', '/api/state');
  assert.equal(stateA.data.grammarProgress.gt_1.bestScore, 5);
  assert.equal(stateB.data.grammarProgress.gt_1, undefined);
  assert.ok(stateA.data.streak >= 1);
  console.log('[PASS] Grammar progress persistence, streak tracking & user isolation');

  // 8. Settings sanitization
  const setRes = await a.req('PUT', '/api/settings', {
    dailyWordGoal: 25,
    reminderTime: '21:30',
    reminderEnabled: true,
    tzOffsetMinutes: -420,
    srsIntervals: [1, 3, 7, 14, 30, 60],
    ttsRate: 0.95
  });
  assert.equal(setRes.status, 200);
  assert.equal(setRes.data.settings.dailyWordGoal, 25);
  assert.equal(setRes.data.settings.reminderTime, '21:30');
  console.log('[PASS] User settings save & validation');

  // 9. Calendar .ics export & VAPID public key
  const ics = await a.req('GET', '/api/calendar/srs.ics');
  assert.equal(ics.status, 200);
  assert.ok(ics.data.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.data.includes('BEGIN:VEVENT'));
  assert.ok(ics.data.includes('BEGIN:VALARM'));
  assert.ok(ics.data.includes('mother'));
  assert.ok(ics.data.includes('안녕하세요'));
  assert.ok(ics.data.includes('END:VCALENDAR'));

  const vapid = await a.req('GET', '/api/push/vapid-public-key');
  assert.equal(vapid.status, 200);
  assert.ok(typeof vapid.data.publicKey === 'string' && vapid.data.publicKey.length > 40);
  console.log('[PASS] Calendar .ics export with VALARM & VAPID Web Push key generation');

  // 10. Backup, delete custom word, reset, logout
  const backup = await a.req('GET', '/api/backup');
  assert.equal(backup.status, 200);
  assert.equal(backup.data.user.username, 'alice');
  assert.equal(backup.data.customWords.length, 2);

  const delC = await a.req('DELETE', `/api/vocab/custom/${customId}`);
  assert.equal(delC.status, 200);

  const rst = await a.req('POST', '/api/reset');
  assert.equal(rst.status, 200);
  const stateAfterReset = await a.req('GET', '/api/state');
  assert.equal(Object.keys(stateAfterReset.data.wordProgress).length, 0);

  await a.req('POST', '/api/auth/logout');
  const afterLogout = await a.req('GET', '/api/state');
  assert.equal(afterLogout.status, 401);
  console.log('[PASS] Backup export, custom word delete, reset & logout session revocation');

  // 11. Static PWA assets check
  const assets = [
    '/index.html',
    '/styles.css',
    '/manifest.webmanifest',
    '/sw.js',
    '/favicon.png',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/js/app.js',
    '/js/vocab.js',
    '/js/grammar.js',
    '/js/review.js',
    '/js/settings.js'
  ];
  for (const asset of assets) {
    const r = await fetch(`${base}${asset}`);
    assert.equal(r.status, 200, `Asset ${asset} must return 200`);
  }
  console.log(`[PASS] All ${assets.length} PWA static assets served cleanly (200 OK)`);

  console.log('\nALL E2E API & PWA TESTS PASSED!');
} finally {
  server.close();
  await appDb.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
