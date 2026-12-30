import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { AppDatabase, todayLocalIso } from './src/db.mjs';
import { PushManager } from './src/push.mjs';
import {
  DEFAULT_INTERVALS,
  applyReview,
  evaluateMasteryPath,
  formatIntervalVi,
  isWordLearned,
  previewNextIntervalDays,
  sanitizeIntervals,
  stageLabelVi
} from './src/srs.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadCurriculum() {
  const localDataDir = path.join(__dirname, 'data');
  const fallbackDataDir = path.join(__dirname, '..', 'data');
  const dataDir = fs.existsSync(path.join(localDataDir, 'vocab_evu_elementary.json'))
    ? localDataDir
    : fallbackDataDir;

  const vocabEn = JSON.parse(fs.readFileSync(path.join(dataDir, 'vocab_evu_elementary.json'), 'utf8'));
  const grammarEn = JSON.parse(fs.readFileSync(path.join(dataDir, 'grammar_foundation.json'), 'utf8'));

  const koVocabPath = path.join(dataDir, 'vocab_korean_topik1.json');
  const koGrammarPath = path.join(dataDir, 'grammar_korean_topik1.json');
  const vocabKo = fs.existsSync(koVocabPath)
    ? JSON.parse(fs.readFileSync(koVocabPath, 'utf8'))
    : { curriculum: 'TOPIK I', units: [] };
  const grammarKo = fs.existsSync(koGrammarPath)
    ? JSON.parse(fs.readFileSync(koGrammarPath, 'utf8'))
    : { curriculum: 'TOPIK I Grammar', topics: [] };

  const wordMap = new Map();
  let enWordCount = 0;
  let koWordCount = 0;
  for (const unit of vocabEn.units || []) {
    for (const w of unit.words || []) {
      wordMap.set(w.id, { ...w, lang: 'en', unitId: unit.id, unitTitle: unit.title_en });
      enWordCount += 1;
    }
  }
  for (const unit of vocabKo.units || []) {
    for (const w of unit.words || []) {
      wordMap.set(w.id, { ...w, lang: 'ko', unitId: unit.id, unitTitle: unit.title_en });
      koWordCount += 1;
    }
  }

  return {
    vocab: vocabEn,
    grammar: grammarEn,
    vocabKo,
    grammarKo,
    enWordCount,
    koWordCount,
    wordMap
  };
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function setSessionCookie(req, res, token) {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.COOKIE_SECURE === '1';
  const attrs = [
    `ve_sid=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${30 * 86400}`
  ];
  if (isSecure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 've_sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

function buildDueSummary(wordProgressMap, settings, tzOffsetMinutes) {
  const todayStr = todayLocalIso(tzOffsetMinutes);
  const intervals = sanitizeIntervals(settings.srsIntervals || DEFAULT_INTERVALS);
  const stageCounts = new Array(intervals.length).fill(0);
  const dueWordIds = [];
  let learnedCount = 0;
  let dueToday = 0;

  for (const [wordId, p] of Object.entries(wordProgressMap)) {
    if (isWordLearned(p)) learnedCount += 1;
    const stage = Number(p.srsStage || 0);
    if (stage >= 1) {
      const idx = Math.min(stage - 1, stageCounts.length - 1);
      stageCounts[idx] += 1;
      const dueDate = (p.nextReviewAt || '').slice(0, 10);
      if (!dueDate || dueDate <= todayStr) {
        dueToday += 1;
        dueWordIds.push(wordId);
      }
    }
  }

  return {
    todayStr,
    learnedCount,
    dueToday,
    dueWordIds,
    intervals,
    stageCounts
  };
}

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function generateSrsIcs(user, wordProgressMap, allWordsMap, settings) {
  const [hh, mm] = (settings.reminderTime || '20:00').split(':');
  const hourStr = String(hh || '20').padStart(2, '0');
  const minStr = String(mm || '00').padStart(2, '0');

  const byDate = new Map();
  const todayStr = todayLocalIso(settings.tzOffsetMinutes);

  for (const [wordId, p] of Object.entries(wordProgressMap)) {
    if ((p.srsStage || 0) < 1) continue;
    let dateKey = (p.nextReviewAt || '').slice(0, 10);
    if (!dateKey || dateKey < todayStr) dateKey = todayStr;
    const w = allWordsMap.get(wordId);
    if (!w) continue;
    if (!byDate.has(dateKey)) byDate.set(dateKey, []);
    byDate.get(dateKey).push({
      word: w.word,
      meaning: w.meaning_vi,
      stage: stageLabelVi(p.srsStage, settings.srsIntervals)
    });
  }

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//VietEng Studio//SRS Reminder Calendar//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:VietEng Studio — Lịch ôn tập SRS (${escapeIcsText(user.displayName)})`,
    'X-WR-TIMEZONE:Asia/Ho_Chi_Minh'
  ];

  const dtstamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const sortedDates = Array.from(byDate.keys()).sort();

  for (const dateKey of sortedDates) {
    const items = byDate.get(dateKey);
    const ymd = dateKey.replace(/-/g, '');
    const preview = items.slice(0, 12).map((it) => `• ${it.word} (${it.meaning}) [${it.stage}]`).join('\n');
    const extra = items.length > 12 ? `\n... và ${items.length - 12} từ khác.` : '';
    lines.push(
      'BEGIN:VEVENT',
      `UID:vieteng-srs-${user.id}-${ymd}@vieteng.studio`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${ymd}T${hourStr}${minStr}00`,
      `DURATION:PT15M`,
      `SUMMARY:${escapeIcsText(`⏰ Ôn ${items.length} từ tiếng Anh (VietEng SRS)`)}`,
      `DESCRIPTION:${escapeIcsText(`Danh sách từ đến hạn ôn (1-3-7-14-30 ngày):\n${preview}${extra}`)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`Đến giờ ôn ${items.length} từ vựng VietEng Studio!`)}`,
      'TRIGGER:-PT5M',
      'END:VALARM',
      'END:VEVENT'
    );
  }

  if (sortedDates.length === 0) {
    const ymd = todayStr.replace(/-/g, '');
    lines.push(
      'BEGIN:VEVENT',
      `UID:vieteng-daily-${user.id}@vieteng.studio`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${ymd}T${hourStr}${minStr}00`,
      `DURATION:PT15M`,
      'RRULE:FREQ=DAILY;COUNT=30',
      `SUMMARY:${escapeIcsText('⏰ Học tiếng Anh 15 phút — VietEng Studio')}`,
      `DESCRIPTION:${escapeIcsText('Nhắc học từ vựng EVU & ngữ pháp nền tảng mỗi ngày.')}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:Đến giờ học tiếng Anh cùng VietEng Studio!',
      'TRIGGER:-PT5M',
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export async function createApp(options = {}) {
  const databaseUrl = options.databaseUrl ?? (options.dbPath ? '' : (process.env.DATABASE_URL || ''));
  const dbPath = options.dbPath || process.env.DB_PATH || path.join(__dirname, 'storage', 'vieteng_web.db');
  const appDb = new AppDatabase({ dbPath, databaseUrl });
  const curriculum = loadCurriculum();
  const pushManager = new PushManager(appDb);

  // Database init runs in the background with retries so the HTTP port binds instantly
  // (Render marks a service unhealthy / returns 502 if the port is not open quickly,
  // and Neon Free can take several seconds to wake from scale-to-zero).
  let dbReady = false;
  let lastInitError = '';
  const readyPromise = (async () => {
    const maxAttempts = 8;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        await appDb.init();
        await pushManager.init();
        dbReady = true;
        lastInitError = '';
        console.log(`[VietEng] Database ready (${appDb.dialect}) after ${attempt} attempt(s).`);
        return true;
      } catch (err) {
        lastInitError = String(err?.message || err);
        console.warn(`[VietEng] DB init attempt ${attempt}/${maxAttempts} failed: ${lastInitError}`);
        if (attempt === maxAttempts) throw err;
        await new Promise((r) => setTimeout(r, Math.min(2000 * attempt, 10000)));
      }
    }
    return false;
  })();
  readyPromise.catch(() => { /* surfaced via /api/health and 503 responses */ });

  if (options.waitForReady !== false) {
    await readyPromise;
  }

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // ---- Health (answers immediately, even while the database is still waking up) ----
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      dbReady,
      app: 'VietEng Studio WebApp',
      author: 'Lê Trí Dũng',
      dbDialect: appDb.dialect,
      units: (curriculum.vocab.units || []).length,
      words: curriculum.enWordCount,
      grammarTopics: (curriculum.grammar.topics || []).length,
      koUnits: (curriculum.vocabKo.units || []).length,
      koWords: curriculum.koWordCount,
      koGrammarTopics: (curriculum.grammarKo.topics || []).length,
      ...(dbReady ? {} : { initError: lastInitError ? 'Database is waking up' : undefined })
    });
  });

  // ---- Readiness gate: API calls wait (up to 25s) for the database instead of failing ----
  app.use(async (req, res, next) => {
    if (dbReady || !req.path.startsWith('/api/')) return next();
    try {
      await Promise.race([
        readyPromise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 25000))
      ]);
      return next();
    } catch {
      res.setHeader('Retry-After', '5');
      return res.status(503).json({ error: 'Máy chủ đang khởi động cơ sở dữ liệu, vui lòng thử lại sau vài giây.' });
    }
  });

  // Attach authenticated user if session cookie valid
  app.use(async (req, _res, next) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      req.sessionToken = cookies.ve_sid || '';
      req.user = req.sessionToken ? await appDb.getUserBySession(req.sessionToken) : null;
      next();
    } catch (err) {
      next(err);
    }
  });

  function requireAuth(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
    }
    return next();
  }


  // ---- Auth ----
  app.post('/api/auth/register', async (req, res) => {
    const { username, displayName, password } = req.body || {};
    const cleanUser = String(username || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    if (!/^[a-z0-9_.-]{3,32}$/.test(cleanUser)) {
      return res.status(400).json({ error: 'Tên đăng nhập phải dài 3–32 ký tự (chữ thường, số, _, ., -).' });
    }
    if (cleanPass.length < 6 || cleanPass.length > 128) {
      return res.status(400).json({ error: 'Mật khẩu phải có từ 6 ký tự trở lên.' });
    }
    const user = await appDb.createUser(cleanUser, String(displayName || cleanUser).slice(0, 60), cleanPass);
    if (!user) {
      return res.status(409).json({ error: 'Tên đăng nhập này đã được sử dụng.' });
    }
    const token = await appDb.createSession(user.id);
    setSessionCookie(req, res, token);
    return res.status(201).json({ user });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body || {};
    const user = await appDb.authenticateUser(String(username || ''), String(password || ''));
    if (!user) {
      return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' });
    }
    const token = await appDb.createSession(user.id);
    setSessionCookie(req, res, token);
    return res.json({ user });
  });

  app.post('/api/auth/logout', async (req, res) => {
    if (req.sessionToken) {
      await appDb.deleteSession(req.sessionToken);
    }
    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    return res.json({ user: req.user || null });
  });

  // ---- Curriculum (English + Korean) ----
  app.get('/api/curriculum', requireAuth, async (req, res) => {
    const allCustomWords = await appDb.getCustomWords(req.user.id);
    const customEn = allCustomWords.filter((w) => w.lang !== 'ko');
    const customKo = allCustomWords.filter((w) => w.lang === 'ko');

    const enUnits = [
      ...(curriculum.vocab.units || []),
      {
        id: 'custom_personal',
        order: (curriculum.vocab.units || []).length + 1,
        title_en: 'Unit Cá nhân · Sổ từ Tiếng Anh',
        title_vi: 'Từ vựng tự thêm (EN)',
        cefr: 'Custom',
        source: 'Sổ từ cá nhân đồng bộ đa thiết bị',
        description_vi: 'Các từ vựng tiếng Anh bạn tự thêm từ công việc, phim ảnh hoặc bài đọc — học đủ 8 chế độ và tự nhắc ôn SRS.',
        context_title: 'Your Personal English Notebook',
        context_en: customEn.length
          ? customEn.map((w) => w.example_en || `Remember the word ${w.word}.`).join(' ')
          : 'Add your own English words to build a personalized study deck.',
        context_vi: customEn.length
          ? 'Các câu ví dụ từ sổ từ tiếng Anh cá nhân của bạn.'
          : 'Hãy bấm "+ Thêm từ mới" để lưu từ vựng tiếng Anh bạn gặp hằng ngày.',
        isCustomUnit: true,
        words: customEn
      }
    ];

    const koUnits = [
      ...(curriculum.vocabKo.units || []),
      {
        id: 'custom_personal_ko',
        order: (curriculum.vocabKo.units || []).length + 1,
        title_en: 'Bài Cá nhân · 나의 한국어 단어장',
        title_vi: 'Sổ từ Tiếng Hàn tự thêm',
        cefr: 'Custom-KR',
        source: 'Sổ từ tiếng Hàn cá nhân đồng bộ đa thiết bị',
        description_vi: 'Các từ vựng tiếng Hàn (Hangul) bạn tự thêm từ phim Hàn, công việc hoặc bài đọc — học đủ 8 chế độ và nhắc ôn SRS.',
        context_title: '나의 한국어 단어장 (Sổ từ Tiếng Hàn của bạn)',
        context_en: customKo.length
          ? customKo.map((w) => w.example_en || `${w.word}.`).join(' ')
          : '새로운 한국어 단어를 추가해서 매일 복습해 보세요.',
        context_vi: customKo.length
          ? 'Các câu ví dụ từ sổ từ tiếng Hàn cá nhân của bạn.'
          : 'Hãy bấm "+ Thêm từ mới" để lưu từ vựng tiếng Hàn bạn gặp hằng ngày.',
        isCustomUnit: true,
        words: customKo
      }
    ];

    res.json({
      vocabCurriculum: curriculum.vocab.curriculum,
      grammarCurriculum: curriculum.grammar.curriculum,
      units: enUnits,
      grammarTopics: curriculum.grammar.topics || [],
      languages: {
        en: {
          code: 'en',
          label: 'Tiếng Anh',
          flag: '🇬🇧',
          vocabCurriculum: curriculum.vocab.curriculum,
          grammarCurriculum: curriculum.grammar.curriculum,
          units: enUnits,
          grammarTopics: curriculum.grammar.topics || []
        },
        ko: {
          code: 'ko',
          label: 'Tiếng Hàn',
          flag: '🇰🇷',
          vocabCurriculum: curriculum.vocabKo.curriculum,
          grammarCurriculum: curriculum.grammarKo.curriculum,
          units: koUnits,
          grammarTopics: curriculum.grammarKo.topics || []
        }
      }
    });
  });

  // ---- User State ----
  app.get('/api/state', requireAuth, async (req, res) => {
    const settings = await appDb.getSettings(req.user.id);
    const wordProgress = await appDb.getAllWordProgress(req.user.id);
    const grammarProgress = await appDb.getAllGrammarProgress(req.user.id);
    const dailyStats = await appDb.getDailyStats(req.user.id, 30);
    const dueSummary = buildDueSummary(wordProgress, settings, settings.tzOffsetMinutes);
    const streak = await appDb.computeStreak(req.user.id, dueSummary.todayStr);
    const todayStat = dailyStats.find((d) => d.study_date === dueSummary.todayStr) || {
      study_date: dueSummary.todayStr,
      words_studied: 0,
      reviews_completed: 0,
      grammar_answered: 0
    };
    const pushCount = (await appDb.getPushSubscriptions(req.user.id)).length;

    res.json({
      user: req.user,
      settings,
      wordProgress,
      grammarProgress,
      dailyStats,
      todayStat,
      streak,
      dueSummary,
      pushDevicesCount: pushCount
    });
  });

  // ---- Vocab Progress (Đường thuộc từ) ----
  app.post('/api/vocab/mode', requireAuth, async (req, res) => {
    const { wordId, mode } = req.body || {};
    if (!wordId || typeof wordId !== 'string') {
      return res.status(400).json({ error: 'Thiếu wordId.' });
    }
    const allowedModes = new Set(['flashcard', 'quiz', 'listen', 'typing', 'enroll']);
    if (!allowedModes.has(mode)) {
      return res.status(400).json({ error: 'Chế độ học không hợp lệ.' });
    }

    const settings = await appDb.getSettings(req.user.id);
    const current = await appDb.getWordProgress(req.user.id, wordId);
    const wasLearned = isWordLearned(current);

    let updated = { ...current };
    if (mode === 'flashcard') updated.flashcardDone = true;
    if (mode === 'quiz') updated.quizDone = true;
    if (mode === 'listen') updated.listenDone = true;
    if (mode === 'typing') updated.typingDone = true;
    if (mode === 'enroll') {
      updated.flashcardDone = true;
      updated.quizDone = true;
      updated.listenDone = true;
    }

    updated = evaluateMasteryPath(updated, settings.srsIntervals);
    await appDb.upsertWordProgress(req.user.id, updated);

    const todayStr = todayLocalIso(settings.tzOffsetMinutes);
    const newlyLearned = !wasLearned && isWordLearned(updated);
    await appDb.incrementDailyStat(req.user.id, todayStr, newlyLearned ? 1 : (mode === 'flashcard' ? 1 : 0), 0, 0);

    return res.json({ progress: updated, newlyLearned });
  });

  // ---- Vocab SRS Review ----
  app.post('/api/vocab/review', requireAuth, async (req, res) => {
    const { wordId, rating } = req.body || {};
    if (!wordId || typeof wordId !== 'string') {
      return res.status(400).json({ error: 'Thiếu wordId.' });
    }
    const validRatings = new Set(['again', 'hard', 'good', 'easy', 0, 1, 2, 3]);
    if (!validRatings.has(rating)) {
      return res.status(400).json({ error: 'Mức đánh giá SRS không hợp lệ.' });
    }

    const settings = await appDb.getSettings(req.user.id);
    const current = await appDb.getWordProgress(req.user.id, wordId);
    const updated = applyReview(current, rating, settings.srsIntervals);
    await appDb.upsertWordProgress(req.user.id, updated);

    const todayStr = todayLocalIso(settings.tzOffsetMinutes);
    await appDb.incrementDailyStat(req.user.id, todayStr, 0, 1, 0);

    return res.json({
      progress: updated,
      nextLabel: formatIntervalVi(updated.intervalDays),
      stageLabel: stageLabelVi(updated.srsStage, settings.srsIntervals)
    });
  });

  // ---- Custom Words CRUD ----
  app.post('/api/vocab/custom', requireAuth, async (req, res) => {
    const { word, ipa, pos, meaningVi, exampleEn, exampleVi, usageNoteVi, lang } = req.body || {};
    if (!word || !String(word).trim() || !meaningVi || !String(meaningVi).trim()) {
      return res.status(400).json({ error: 'Vui lòng nhập ít nhất Từ vựng và Nghĩa tiếng Việt.' });
    }
    const id = await appDb.addCustomWord(req.user.id, {
      lang: lang === 'ko' ? 'ko' : 'en',
      word: String(word).slice(0, 80),
      ipa: String(ipa || '').slice(0, 80),
      pos: String(pos || 'n.').slice(0, 20),
      meaningVi: String(meaningVi).slice(0, 200),
      exampleEn: String(exampleEn || '').slice(0, 300),
      exampleVi: String(exampleVi || '').slice(0, 300),
      usageNoteVi: String(usageNoteVi || '').slice(0, 300)
    });
    return res.status(201).json({ id });
  });

  app.delete('/api/vocab/custom/:id', requireAuth, async (req, res) => {
    await appDb.deleteCustomWord(req.user.id, req.params.id);
    return res.json({ ok: true });
  });

  // ---- Grammar Progress ----
  app.post('/api/grammar/progress', requireAuth, async (req, res) => {
    const { topicId, theoryCompleted, bestScore, totalQuestions, answeredDelta, incrementAttempts } = req.body || {};
    if (!topicId || typeof topicId !== 'string') {
      return res.status(400).json({ error: 'Thiếu topicId.' });
    }
    await appDb.upsertGrammarProgress(req.user.id, {
      topicId,
      theoryCompleted: Boolean(theoryCompleted),
      bestScore: Number(bestScore || 0),
      totalQuestions: Number(totalQuestions || 0),
      incrementAttempts: Boolean(incrementAttempts)
    });
    const delta = Math.max(0, Math.min(100, Number.parseInt(answeredDelta, 10) || 0));
    if (delta > 0 || theoryCompleted) {
      const settings = await appDb.getSettings(req.user.id);
      const todayStr = todayLocalIso(settings.tzOffsetMinutes);
      await appDb.incrementDailyStat(req.user.id, todayStr, 0, 0, Math.max(delta, theoryCompleted ? 1 : 0));
    }
    return res.json({ grammarProgress: await appDb.getAllGrammarProgress(req.user.id) });
  });

  // ---- Settings ----
  app.put('/api/settings', requireAuth, async (req, res) => {
    const saved = await appDb.saveSettings(req.user.id, req.body || {});
    return res.json({ settings: saved });
  });

  // ---- Push Notifications ----
  app.get('/api/push/vapid-public-key', requireAuth, (_req, res) => {
    res.json({ publicKey: pushManager.publicKey });
  });

  app.post('/api/push/subscribe', requireAuth, async (req, res) => {
    const sub = req.body;
    if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
      return res.status(400).json({ error: 'Đối tượng PushSubscription không hợp lệ.' });
    }
    await appDb.savePushSubscription(req.user.id, sub);
    const count = (await appDb.getPushSubscriptions(req.user.id)).length;
    return res.json({ ok: true, pushDevicesCount: count });
  });

  app.post('/api/push/test', requireAuth, async (req, res) => {
    const settings = await appDb.getSettings(req.user.id);
    const wp = await appDb.getAllWordProgress(req.user.id);
    const due = buildDueSummary(wp, settings, settings.tzOffsetMinutes);
    const sent = await pushManager.sendToUser(req.user.id, {
      title: '🔔 VietEng Studio — Thông báo thử thành công!',
      body: due.dueToday > 0
        ? `Thiết bị của ${req.user.displayName} đã sẵn sàng! Hiện có ${due.dueToday} từ đến hạn ôn SRS.`
        : `Thiết bị của ${req.user.displayName} đã kết nối nhắc học lúc ${settings.reminderTime} mỗi ngày.`,
      url: '/#review'
    });
    return res.json({ ok: sent > 0, sent });
  });

  // ---- Calendar .ics export ----
  app.get('/api/calendar/srs.ics', requireAuth, async (req, res) => {
    const settings = await appDb.getSettings(req.user.id);
    const wp = await appDb.getAllWordProgress(req.user.id);
    const allWords = new Map(curriculum.wordMap);
    for (const cw of await appDb.getCustomWords(req.user.id)) {
      allWords.set(cw.id, cw);
    }
    const ics = generateSrsIcs(req.user, wp, allWords, settings);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="vieteng-srs-reminders.ics"');
    return res.send(ics);
  });

  // ---- Backup & Reset ----
  app.get('/api/backup', requireAuth, async (req, res) => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'VietEng Studio WebApp',
      user: req.user,
      settings: await appDb.getSettings(req.user.id),
      wordProgress: await appDb.getAllWordProgress(req.user.id),
      customWords: await appDb.getCustomWords(req.user.id),
      grammarProgress: await appDb.getAllGrammarProgress(req.user.id),
      dailyStats: await appDb.getDailyStats(req.user.id, 365)
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="vieteng-backup-${req.user.username}.json"`);
    res.send(JSON.stringify(payload, null, 2));
  });

  app.post('/api/reset', requireAuth, async (req, res) => {
    await appDb.resetUserProgress(req.user.id);
    res.json({ ok: true });
  });

  // ---- SRS Preview ----
  app.post('/api/srs/preview', requireAuth, async (req, res) => {
    const { wordId } = req.body || {};
    const settings = await appDb.getSettings(req.user.id);
    const cur = await appDb.getWordProgress(req.user.id, String(wordId || ''));
    const ratings = ['again', 'hard', 'good', 'easy'];
    const previews = {};
    for (const r of ratings) {
      const d = previewNextIntervalDays(cur, r, settings.srsIntervals);
      previews[r] = { days: d, label: formatIntervalVi(d) };
    }
    res.json({ previews });
  });

  // ---- Optional External Cron Trigger (Render Free wake + Push check) ----
  const countDueForUser = async (userId) => {
    const s = await appDb.getSettings(userId);
    const wp = await appDb.getAllWordProgress(userId);
    return buildDueSummary(wp, s, s.tzOffsetMinutes).dueToday;
  };

  app.get('/api/cron/tick', async (req, res) => {
    const secret = process.env.CRON_SECRET || '';
    if (!secret || req.query.secret !== secret) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const sent = await pushManager.runReminderCheck(countDueForUser);
    return res.json({ ok: true, sent });
  });

  // ---- Static PWA Frontend ----
  const publicDir = path.join(__dirname, 'public');
  app.use(express.static(publicDir, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Service-Worker-Allowed', '/');
      } else if (filePath.endsWith('manifest.webmanifest')) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      }
    }
  }));

  app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API endpoint không tồn tại.' });
    const indexPath = path.join(publicDir, 'index.html');
    if (fs.existsSync(indexPath)) return res.sendFile(indexPath);
    return next();
  });

  // Express error handler
  app.use((err, _req, res, _next) => {
    console.error('[VietEng Error]', err);
    res.status(500).json({ error: 'Lỗi xử lý máy chủ.' });
  });

  if (!options.disableScheduler) {
    readyPromise.then(() => pushManager.startScheduler(countDueForUser)).catch(() => {});
  }

  return { app, appDb, pushManager, curriculum };
}

// Start server directly when run as main module
const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  process.on('unhandledRejection', (err) => {
    console.error('[VietEng UnhandledRejection]', err);
  });

  const port = Number.parseInt(process.env.PORT || '3000', 10);
  const host = process.env.HOST || '0.0.0.0';
  const { app, appDb } = await createApp({ waitForReady: false });
  app.listen(port, host, () => {
    console.log(`VietEng Studio WebApp (${appDb.dialect}) running at http://localhost:${port}`);
  });
}
