export const DEFAULT_INTERVALS = [1, 3, 7, 14, 30, 60];

export function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeAnswer(str) {
  return String(str ?? '')
    .replace(/[\u2018\u2019\u201A\u201B\u2032`]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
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
  const clean = Array.isArray(intervals) && intervals.length >= 4 ? intervals : DEFAULT_INTERVALS;
  if (!stage || stage <= 0) return 'Chưa học';
  if (stage >= clean.length) return `Thành thạo (${formatIntervalVi(clean[clean.length - 1])})`;
  return `Mốc ${formatIntervalVi(clean[stage - 1])}`;
}

export function practiceCount(p) {
  if (!p) return 0;
  return (p.quizDone ? 1 : 0) + (p.listenDone ? 1 : 0) + (p.typingDone ? 1 : 0);
}

export function isWordLearned(p) {
  if (!p) return false;
  return (p.srsStage || 0) >= 1 || (Boolean(p.flashcardDone) && practiceCount(p) >= 2);
}

export function previewNextDays(p, rating, intervals = DEFAULT_INTERVALS) {
  const clean = Array.isArray(intervals) && intervals.length >= 4 ? intervals : DEFAULT_INTERVALS;
  const maxStage = clean.length;
  const curStage = Math.max(0, Math.min(p?.srsStage || 0, maxStage));
  if (rating === 'again') return clean[0];
  if (rating === 'hard') return clean[Math.max(1, curStage === 0 ? 1 : curStage) - 1];
  if (rating === 'easy') return clean[Math.min(maxStage, curStage + 2) - 1];
  return clean[Math.min(maxStage, curStage + 1) - 1];
}

export function showToast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 3200);
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
