import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { DEFAULT_INTERVALS, sanitizeIntervals } from './srs.mjs';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function todayLocalIso(tzOffsetMinutes = -420) {
  // Default Vietnam UTC+7 (JS getTimezoneOffset = -420)
  const now = new Date();
  const localMs = now.getTime() - tzOffsetMinutes * 60 * 1000;
  return new Date(localMs).toISOString().slice(0, 10);
}

function toPgParams(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => {
    idx += 1;
    return `$${idx}`;
  });
}

class SqliteDriver {
  constructor(dbPath) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.dialect = 'sqlite';
  }
  async exec(sql) { this.db.exec(sql); }
  async get(sql, params = []) { return this.db.prepare(sql).get(...params) || null; }
  async all(sql, params = []) { return this.db.prepare(sql).all(...params); }
  async run(sql, params = []) { return this.db.prepare(sql).run(...params); }
  async close() { this.db.close(); }
}

class PostgresDriver {
  constructor(connectionString) {
    const cleanUrl = String(connectionString || '')
      .trim()
      .replace(/^psql\s+/i, '')
      .replace(/^['"]|['"]$/g, '');
    const useSsl = !/localhost|127\.0\.0\.1/i.test(cleanUrl);
    this.pool = new pg.Pool({
      connectionString: cleanUrl,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: 5,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 15000
    });
    // Critical for Neon Serverless: prevent process crash when Neon closes idle sockets on scale-to-zero
    this.pool.on('error', (err) => {
      console.warn('[PG Pool] Idle connection closed by server (auto-recovering):', err?.message || err);
    });
    this.dialect = 'postgres';
  }
  async _queryWithRetry(sql, params) {
    try {
      return await (params ? this.pool.query(sql, params) : this.pool.query(sql));
    } catch (err) {
      const code = err?.code || '';
      const msg = String(err?.message || '');
      const transient = code === '57P01' || code === '57P02' || code === '57P03' ||
        code === 'ECONNRESET' || code === 'ETIMEDOUT' ||
        /Connection terminated|terminating connection|timeout/i.test(msg);
      if (!transient) throw err;
      await new Promise((r) => setTimeout(r, 800));
      return params ? this.pool.query(sql, params) : this.pool.query(sql);
    }
  }
  async exec(sql) { await this._queryWithRetry(sql); }
  async get(sql, params = []) {
    const res = await this._queryWithRetry(toPgParams(sql), params);
    return res.rows[0] || null;
  }
  async all(sql, params = []) {
    const res = await this._queryWithRetry(toPgParams(sql), params);
    return res.rows;
  }
  async run(sql, params = []) {
    return this._queryWithRetry(toPgParams(sql), params);
  }
  async close() { await this.pool.end(); }
}

export class AppDatabase {
  constructor({ dbPath = '', databaseUrl = '' } = {}) {
    if (databaseUrl) {
      this.driver = new PostgresDriver(databaseUrl);
    } else {
      this.driver = new SqliteDriver(dbPath);
    }
    this.dialect = this.driver.dialect;
  }

  async init() {
    const serialPk = this.dialect === 'postgres' ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    const floatType = this.dialect === 'postgres' ? 'DOUBLE PRECISION' : 'REAL';

    await this.driver.exec(`
      CREATE TABLE IF NOT EXISTS server_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id ${serialPk},
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS word_progress (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        word_id TEXT NOT NULL,
        flashcard_done INTEGER NOT NULL DEFAULT 0,
        quiz_done INTEGER NOT NULL DEFAULT 0,
        listen_done INTEGER NOT NULL DEFAULT 0,
        typing_done INTEGER NOT NULL DEFAULT 0,
        srs_stage INTEGER NOT NULL DEFAULT 0,
        interval_days INTEGER NOT NULL DEFAULT 0,
        ease_factor ${floatType} NOT NULL DEFAULT 2.5,
        repetitions INTEGER NOT NULL DEFAULT 0,
        lapses INTEGER NOT NULL DEFAULT 0,
        last_review_at TEXT,
        next_review_at TEXT,
        PRIMARY KEY (user_id, word_id)
      );

      CREATE TABLE IF NOT EXISTS custom_words (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        word TEXT NOT NULL,
        ipa_uk TEXT DEFAULT '',
        ipa_us TEXT DEFAULT '',
        pos TEXT DEFAULT 'n.',
        cefr TEXT DEFAULT 'Custom',
        meaning_vi TEXT NOT NULL,
        definition_en TEXT DEFAULT '',
        example_en TEXT DEFAULT '',
        example_vi TEXT DEFAULT '',
        usage_note_vi TEXT DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS grammar_progress (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        topic_id TEXT NOT NULL,
        theory_completed INTEGER NOT NULL DEFAULT 0,
        best_score INTEGER NOT NULL DEFAULT 0,
        total_questions INTEGER NOT NULL DEFAULT 0,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_studied_at TEXT,
        PRIMARY KEY (user_id, topic_id)
      );

      CREATE TABLE IF NOT EXISTS daily_stats (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        study_date TEXT NOT NULL,
        words_studied INTEGER NOT NULL DEFAULT 0,
        reviews_completed INTEGER NOT NULL DEFAULT 0,
        grammar_answered INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, study_date)
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        daily_word_goal INTEGER NOT NULL DEFAULT 15,
        reminder_enabled INTEGER NOT NULL DEFAULT 1,
        reminder_time TEXT NOT NULL DEFAULT '20:00',
        tz_offset_minutes INTEGER NOT NULL DEFAULT -420,
        srs_intervals TEXT NOT NULL DEFAULT '1,3,7,14,30,60',
        tts_voice TEXT NOT NULL DEFAULT '',
        tts_rate ${floatType} NOT NULL DEFAULT 1.0,
        last_pushed_date TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id ${serialPk},
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        endpoint TEXT UNIQUE NOT NULL,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  async getMeta(key) {
    const row = await this.driver.get('SELECT value FROM server_meta WHERE key = ?', [key]);
    return row ? row.value : null;
  }

  async setMeta(key, value) {
    await this.driver.run(
      'INSERT INTO server_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, String(value)]
    );
  }

  // ---- Auth ----
  async createUser(username, displayName, password) {
    const cleanUser = username.trim().toLowerCase();
    const cleanName = (displayName || username).trim();
    const existing = await this.driver.get('SELECT id FROM users WHERE username = ?', [cleanUser]);
    if (existing) return null;

    const now = new Date().toISOString();
    let userId;
    if (this.dialect === 'postgres') {
      const row = await this.driver.get(
        'INSERT INTO users (username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?) RETURNING id',
        [cleanUser, cleanName, hashPassword(password), now]
      );
      userId = Number(row.id);
    } else {
      const res = await this.driver.run(
        'INSERT INTO users (username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?)',
        [cleanUser, cleanName, hashPassword(password), now]
      );
      userId = Number(res.lastInsertRowid);
    }

    await this.driver.run(
      'INSERT INTO user_settings (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING',
      [userId]
    );
    return { id: userId, username: cleanUser, displayName: cleanName };
  }

  async authenticateUser(username, password) {
    const cleanUser = username.trim().toLowerCase();
    const row = await this.driver.get(
      'SELECT id, username, display_name, password_hash FROM users WHERE username = ?',
      [cleanUser]
    );
    if (!row || !verifyPassword(password, row.password_hash)) return null;
    return { id: Number(row.id), username: row.username, displayName: row.display_name };
  }

  async createSession(userId, ttlDays = 30) {
    const token = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const exp = new Date(now.getTime() + ttlDays * 86400 * 1000);
    await this.driver.run(
      'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
      [token, userId, now.toISOString(), exp.toISOString()]
    );
    return token;
  }

  async getUserBySession(token) {
    if (!token) return null;
    const row = await this.driver.get(`
      SELECT u.id, u.username, u.display_name, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token = ?
    `, [token]);
    if (!row) return null;
    if (new Date(row.expires_at) < new Date()) {
      await this.deleteSession(token);
      return null;
    }
    return { id: Number(row.id), username: row.username, displayName: row.display_name };
  }

  async deleteSession(token) {
    if (!token) return;
    await this.driver.run('DELETE FROM sessions WHERE token = ?', [token]);
  }

  // ---- Settings ----
  async getSettings(userId) {
    await this.driver.run(
      'INSERT INTO user_settings (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING',
      [userId]
    );
    const r = await this.driver.get('SELECT * FROM user_settings WHERE user_id = ?', [userId]);
    const parsed = (r.srs_intervals || '1,3,7,14,30,60')
      .split(',')
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);
    return {
      dailyWordGoal: Number(r.daily_word_goal),
      reminderEnabled: Boolean(r.reminder_enabled),
      reminderTime: r.reminder_time || '20:00',
      tzOffsetMinutes: r.tz_offset_minutes ?? -420,
      srsIntervals: sanitizeIntervals(parsed.length ? parsed : DEFAULT_INTERVALS),
      ttsVoice: r.tts_voice || '',
      ttsRate: Number(r.tts_rate || 1.0),
      lastPushedDate: r.last_pushed_date || ''
    };
  }

  async saveSettings(userId, s) {
    const cleanIv = sanitizeIntervals(s.srsIntervals).join(',');
    const goal = Math.max(5, Math.min(200, Number.parseInt(s.dailyWordGoal, 10) || 15));
    const remTime = /^\d{2}:\d{2}$/.test(s.reminderTime || '') ? s.reminderTime : '20:00';
    const tz = Number.isFinite(Number(s.tzOffsetMinutes)) ? Number(s.tzOffsetMinutes) : -420;
    const rate = Math.max(0.5, Math.min(1.6, Number(s.ttsRate) || 1.0));

    await this.driver.run(`
      INSERT INTO user_settings (
        user_id, daily_word_goal, reminder_enabled, reminder_time,
        tz_offset_minutes, srs_intervals, tts_voice, tts_rate
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        daily_word_goal = excluded.daily_word_goal,
        reminder_enabled = excluded.reminder_enabled,
        reminder_time = excluded.reminder_time,
        tz_offset_minutes = excluded.tz_offset_minutes,
        srs_intervals = excluded.srs_intervals,
        tts_voice = excluded.tts_voice,
        tts_rate = excluded.tts_rate
    `, [userId, goal, s.reminderEnabled ? 1 : 0, remTime, tz, cleanIv, String(s.ttsVoice || ''), rate]);
    return this.getSettings(userId);
  }

  async markPushedToday(userId, dateStr) {
    await this.driver.run('UPDATE user_settings SET last_pushed_date = ? WHERE user_id = ?', [dateStr, userId]);
  }

  // ---- Word Progress ----
  async getWordProgress(userId, wordId) {
    const r = await this.driver.get(
      'SELECT * FROM word_progress WHERE user_id = ? AND word_id = ?',
      [userId, wordId]
    );
    if (!r) {
      return {
        wordId, flashcardDone: false, quizDone: false, listenDone: false, typingDone: false,
        srsStage: 0, intervalDays: 0, easeFactor: 2.5, repetitions: 0, lapses: 0,
        lastReviewAt: '', nextReviewAt: ''
      };
    }
    return this._mapWordRow(r);
  }

  async getAllWordProgress(userId) {
    const rows = await this.driver.all('SELECT * FROM word_progress WHERE user_id = ?', [userId]);
    const map = {};
    for (const r of rows) {
      map[r.word_id] = this._mapWordRow(r);
    }
    return map;
  }

  _mapWordRow(r) {
    return {
      wordId: r.word_id,
      flashcardDone: Boolean(r.flashcard_done),
      quizDone: Boolean(r.quiz_done),
      listenDone: Boolean(r.listen_done),
      typingDone: Boolean(r.typing_done),
      srsStage: Number(r.srs_stage),
      intervalDays: Number(r.interval_days),
      easeFactor: Number(r.ease_factor),
      repetitions: Number(r.repetitions),
      lapses: Number(r.lapses),
      lastReviewAt: r.last_review_at || '',
      nextReviewAt: r.next_review_at || ''
    };
  }

  async upsertWordProgress(userId, p) {
    await this.driver.run(`
      INSERT INTO word_progress (
        user_id, word_id, flashcard_done, quiz_done, listen_done, typing_done,
        srs_stage, interval_days, ease_factor, repetitions, lapses, last_review_at, next_review_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, word_id) DO UPDATE SET
        flashcard_done = excluded.flashcard_done,
        quiz_done = excluded.quiz_done,
        listen_done = excluded.listen_done,
        typing_done = excluded.typing_done,
        srs_stage = excluded.srs_stage,
        interval_days = excluded.interval_days,
        ease_factor = excluded.ease_factor,
        repetitions = excluded.repetitions,
        lapses = excluded.lapses,
        last_review_at = excluded.last_review_at,
        next_review_at = excluded.next_review_at
    `, [
      userId, p.wordId,
      p.flashcardDone ? 1 : 0, p.quizDone ? 1 : 0, p.listenDone ? 1 : 0, p.typingDone ? 1 : 0,
      p.srsStage || 0, p.intervalDays || 0, p.easeFactor || 2.5, p.repetitions || 0, p.lapses || 0,
      p.lastReviewAt || '', p.nextReviewAt || ''
    ]);
  }

  // ---- Custom Words ----
  async getCustomWords(userId) {
    const rows = await this.driver.all(
      'SELECT * FROM custom_words WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    );
    return rows.map((r) => ({
      id: r.id,
      word: r.word,
      ipa_uk: r.ipa_uk || '',
      ipa_us: r.ipa_us || r.ipa_uk || '',
      pos: r.pos || 'n.',
      cefr: r.cefr || 'Custom',
      meaning_vi: r.meaning_vi,
      definition_en: r.definition_en || '',
      example_en: r.example_en || '',
      example_vi: r.example_vi || '',
      collocations: [],
      synonyms: [],
      word_family: [],
      usage_note_vi: r.usage_note_vi || '',
      isCustom: true,
      lang: r.id.startsWith('custom_kr_') ? 'ko' : 'en'
    }));
  }

  async addCustomWord(userId, w) {
    const isKo = w.lang === 'ko';
    const id = `${isKo ? 'custom_kr_' : 'custom_'}${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    await this.driver.run(`
      INSERT INTO custom_words (
        id, user_id, word, ipa_uk, ipa_us, pos, cefr, meaning_vi,
        definition_en, example_en, example_vi, usage_note_vi, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)
    `, [
      id, userId, w.word.trim(), (w.ipa || '').trim(), (w.ipa || '').trim(),
      (w.pos || 'n.').trim(), isKo ? 'Custom-KR' : 'Custom', w.meaningVi.trim(),
      (w.exampleEn || '').trim(), (w.exampleVi || '').trim(), (w.usageNoteVi || '').trim(), now
    ]);
    return id;
  }

  async deleteCustomWord(userId, wordId) {
    await this.driver.run('DELETE FROM custom_words WHERE user_id = ? AND id = ?', [userId, wordId]);
    await this.driver.run('DELETE FROM word_progress WHERE user_id = ? AND word_id = ?', [userId, wordId]);
  }

  // ---- Grammar Progress ----
  async getAllGrammarProgress(userId) {
    const rows = await this.driver.all('SELECT * FROM grammar_progress WHERE user_id = ?', [userId]);
    const map = {};
    for (const r of rows) {
      map[r.topic_id] = {
        topicId: r.topic_id,
        theoryCompleted: Boolean(r.theory_completed),
        bestScore: Number(r.best_score),
        totalQuestions: Number(r.total_questions),
        attempts: Number(r.attempts),
        lastStudiedAt: r.last_studied_at || ''
      };
    }
    return map;
  }

  async upsertGrammarProgress(userId, gp) {
    const existing = await this.driver.get(
      'SELECT * FROM grammar_progress WHERE user_id = ? AND topic_id = ?',
      [userId, gp.topicId]
    );
    const theoryDone = Boolean(gp.theoryCompleted) || Boolean(existing?.theory_completed);
    const bestScore = Math.max(Number(gp.bestScore || 0), Number(existing?.best_score || 0));
    const totalQ = Math.max(Number(gp.totalQuestions || 0), Number(existing?.total_questions || 0));
    const attempts = Number(existing?.attempts || 0) + (gp.incrementAttempts ? 1 : 0);

    await this.driver.run(`
      INSERT INTO grammar_progress (
        user_id, topic_id, theory_completed, best_score, total_questions, attempts, last_studied_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, topic_id) DO UPDATE SET
        theory_completed = excluded.theory_completed,
        best_score = excluded.best_score,
        total_questions = excluded.total_questions,
        attempts = excluded.attempts,
        last_studied_at = excluded.last_studied_at
    `, [userId, gp.topicId, theoryDone ? 1 : 0, bestScore, totalQ, attempts, new Date().toISOString()]);
  }

  // ---- Daily Stats & Streaks ----
  async incrementDailyStat(userId, dateStr, wordsDelta = 0, reviewsDelta = 0, grammarDelta = 0) {
    await this.driver.run(`
      INSERT INTO daily_stats (user_id, study_date, words_studied, reviews_completed, grammar_answered)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, study_date) DO UPDATE SET
        words_studied = daily_stats.words_studied + excluded.words_studied,
        reviews_completed = daily_stats.reviews_completed + excluded.reviews_completed,
        grammar_answered = daily_stats.grammar_answered + excluded.grammar_answered
    `, [userId, dateStr, wordsDelta, reviewsDelta, grammarDelta]);
  }

  async getDailyStats(userId, days = 14) {
    return this.driver.all(
      'SELECT * FROM daily_stats WHERE user_id = ? ORDER BY study_date DESC LIMIT ?',
      [userId, days]
    );
  }

  async computeStreak(userId, todayStr) {
    const rows = await this.driver.all(
      'SELECT study_date, words_studied, reviews_completed, grammar_answered FROM daily_stats WHERE user_id = ?',
      [userId]
    );
    const active = new Set();
    for (const r of rows) {
      if ((Number(r.words_studied) + Number(r.reviews_completed) + Number(r.grammar_answered)) > 0) {
        active.add(r.study_date);
      }
    }
    let cursor = new Date(`${todayStr}T12:00:00Z`);
    const fmt = (d) => d.toISOString().slice(0, 10);
    if (!active.has(fmt(cursor))) {
      cursor.setUTCDate(cursor.getUTCDate() - 1);
      if (!active.has(fmt(cursor))) return 0;
    }
    let streak = 0;
    while (active.has(fmt(cursor)) && streak < 3650) {
      streak += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    return streak;
  }

  // ---- Push Subscriptions ----
  async savePushSubscription(userId, sub) {
    await this.driver.run(`
      INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET
        user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth
    `, [userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, new Date().toISOString()]);
  }

  async getPushSubscriptions(userId) {
    return this.driver.all(
      'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?',
      [userId]
    );
  }

  async deletePushSubscription(endpoint) {
    await this.driver.run('DELETE FROM push_subscriptions WHERE endpoint = ?', [endpoint]);
  }

  async getAllUsersWithReminders() {
    return this.driver.all(`
      SELECT u.id, u.display_name, s.reminder_time, s.tz_offset_minutes, s.last_pushed_date
      FROM users u
      JOIN user_settings s ON s.user_id = u.id
      WHERE s.reminder_enabled = 1
    `);
  }

  async resetUserProgress(userId) {
    await this.driver.run('DELETE FROM word_progress WHERE user_id = ?', [userId]);
    await this.driver.run('DELETE FROM grammar_progress WHERE user_id = ?', [userId]);
    await this.driver.run('DELETE FROM daily_stats WHERE user_id = ?', [userId]);
  }

  async close() {
    await this.driver.close();
  }
}
