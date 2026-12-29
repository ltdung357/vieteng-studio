// Exact Ebbinghaus / Leitner SRS Engine matching C++ SrsEngine
export const DEFAULT_INTERVALS = [1, 3, 7, 14, 30, 60];

export function sanitizeIntervals(intervals) {
  if (!Array.isArray(intervals) || intervals.length < 4) {
    return [...DEFAULT_INTERVALS];
  }
  const out = [];
  let prev = 0;
  for (const raw of intervals) {
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) continue;
    const clamped = Math.max(prev + 1, Math.min(n, 365));
    out.push(clamped);
    prev = clamped;
  }
  return out.length >= 4 ? out : [...DEFAULT_INTERVALS];
}

export function formatIntervalVi(days) {
  if (days <= 0) return 'Ngay bây giờ';
  if (days === 7) return '7 ngày (1 tuần)';
  if (days === 14) return '14 ngày (2 tuần)';
  if (days === 30) return '30 ngày (1 tháng)';
  if (days === 60) return '60 ngày (2 tháng)';
  if (days === 90) return '90 ngày (3 tháng)';
  return `${days} ngày`;
}

export function stageLabelVi(stage, intervals = DEFAULT_INTERVALS) {
  const clean = sanitizeIntervals(intervals);
  if (stage <= 0) return 'Chưa học';
  if (stage >= clean.length) return `Thành thạo (${formatIntervalVi(clean[clean.length - 1])})`;
  return `Mốc ${formatIntervalVi(clean[stage - 1])}`;
}

export function practiceModesCompleted(p) {
  return (p.quizDone ? 1 : 0) + (p.listenDone ? 1 : 0) + (p.typingDone ? 1 : 0);
}

export function isWordLearned(p) {
  if (!p) return false;
  return (p.srsStage || 0) >= 1 || (Boolean(p.flashcardDone) && practiceModesCompleted(p) >= 2);
}

export function previewNextIntervalDays(current, rating, intervals = DEFAULT_INTERVALS) {
  const clean = sanitizeIntervals(intervals);
  const maxStage = clean.length;
  const curStage = Math.max(0, Math.min(current?.srsStage || 0, maxStage));

  if (rating === 'again' || rating === 0) return clean[0];
  if (rating === 'hard' || rating === 1) {
    const target = Math.max(1, curStage === 0 ? 1 : curStage);
    return clean[target - 1];
  }
  if (rating === 'good' || rating === 2) {
    const nextStage = Math.min(maxStage, curStage + 1);
    return clean[nextStage - 1];
  }
  if (rating === 'easy' || rating === 3) {
    const nextStage = Math.min(maxStage, curStage + 2);
    return clean[nextStage - 1];
  }
  return clean[0];
}

function addDaysIsoDate(baseDate, days) {
  const d = new Date(baseDate.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  // Schedule due at 06:00 local-friendly ISO
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}T06:00:00`;
}

export function applyReview(current, rating, intervals = DEFAULT_INTERVALS, now = new Date()) {
  const clean = sanitizeIntervals(intervals);
  const maxStage = clean.length;
  const curStage = Math.max(0, Math.min(current?.srsStage || 0, maxStage));

  const next = {
    wordId: current.wordId,
    flashcardDone: true,
    quizDone: Boolean(current.quizDone),
    listenDone: Boolean(current.listenDone),
    typingDone: Boolean(current.typingDone),
    srsStage: curStage,
    intervalDays: current.intervalDays || 0,
    easeFactor: Number(current.easeFactor || 2.5),
    repetitions: Number(current.repetitions || 0),
    lapses: Number(current.lapses || 0),
    lastReviewAt: now.toISOString(),
    nextReviewAt: ''
  };

  if (rating === 'again' || rating === 0) {
    next.srsStage = 1;
    next.intervalDays = clean[0];
    next.lapses += 1;
    next.repetitions = 0;
    next.easeFactor = Math.max(1.3, next.easeFactor - 0.2);
  } else if (rating === 'hard' || rating === 1) {
    next.srsStage = Math.max(1, curStage === 0 ? 1 : curStage);
    next.intervalDays = clean[next.srsStage - 1];
    next.repetitions += 1;
    next.easeFactor = Math.max(1.3, next.easeFactor - 0.1);
  } else if (rating === 'easy' || rating === 3) {
    next.srsStage = Math.min(maxStage, curStage + 2);
    next.intervalDays = clean[next.srsStage - 1];
    next.repetitions += 1;
    next.easeFactor = Math.min(3.0, next.easeFactor + 0.15);
  } else {
    next.srsStage = Math.min(maxStage, curStage + 1);
    next.intervalDays = clean[next.srsStage - 1];
    next.repetitions += 1;
    next.easeFactor = Math.min(3.0, next.easeFactor + 0.05);
  }

  next.nextReviewAt = addDaysIsoDate(now, next.intervalDays);
  return next;
}

export function evaluateMasteryPath(current, intervals = DEFAULT_INTERVALS, now = new Date()) {
  const next = { ...current };
  if ((next.srsStage || 0) === 0 && next.flashcardDone && practiceModesCompleted(next) >= 2) {
    const clean = sanitizeIntervals(intervals);
    next.srsStage = 1;
    next.intervalDays = clean[0];
    next.repetitions = Math.max(1, next.repetitions || 0);
    next.lastReviewAt = now.toISOString();
    next.nextReviewAt = addDaysIsoDate(now, clean[0]);
  }
  return next;
}
