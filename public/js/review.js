import { api } from './api.js';
import { speakEnglish, stopSpeech } from './speech.js';
import {
  escHtml,
  formatIntervalVi,
  normalizeAnswer,
  previewNextDays,
  showToast,
  stageLabelVi
} from './utils.js';

let reviewCleanup = null;
export function cleanupReviewTimers() {
  stopSpeech();
  if (reviewCleanup) {
    try { reviewCleanup(); } catch { /* ignore */ }
    reviewCleanup = null;
  }
}

export function renderReview(container, ctx) {
  cleanupReviewTimers();
  const { state, allLanguagesCurriculum, reviewState, refreshState, navigate } = ctx;
  const wordIndex = new Map();
  for (const [langCode, langObj] of Object.entries(allLanguagesCurriculum || {})) {
    for (const u of langObj.units || []) {
      for (const w of u.words || []) {
        wordIndex.set(w.id, { ...w, lang: langCode, unitTitle: `${langCode === 'ko' ? '🇰🇷' : '🇬🇧'} ${u.title_vi}` });
      }
    }
  }

  const wp = state.wordProgress || {};
  const intervals = state.dueSummary?.intervals || [1, 3, 7, 14, 30, 60];
  const stageCounts = state.dueSummary?.stageCounts || new Array(intervals.length).fill(0);
  const todayStr = state.dueSummary?.todayStr || new Date().toISOString().slice(0, 10);

  const scheduled = [];
  for (const [wordId, p] of Object.entries(wp)) {
    if ((p.srsStage || 0) < 1) continue;
    const w = wordIndex.get(wordId);
    if (!w) continue;
    const dueDate = (p.nextReviewAt || '').slice(0, 10) || todayStr;
    const isDue = dueDate <= todayStr;
    scheduled.push({ word: w, progress: p, dueDate, isDue });
  }
  scheduled.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const dueList = scheduled.filter((item) => item.isDue);

  // Active review session?
  if (reviewState.inSession && dueList.length > 0) {
    runSrsSession(container, dueList, intervals, reviewState.sessionMode || 'flashcard', async () => {
      cleanupReviewTimers();
      reviewState.inSession = false;
      await refreshState();
      renderReview(container, ctx);
    });
    return;
  }

  const filter = reviewState.filter || 'all';
  const filteredRows = scheduled.filter((item) => {
    if (filter === 'due') return item.isDue;
    if (filter === 'upcoming') return !item.isDue;
    return true;
  });

  container.innerHTML = `
    <div class="dash-hero" style="margin-bottom:18px">
      <div>
        <div class="tk-hero-chips">
          <span class="chip dark-accent">Spaced Repetition • Ebbinghaus</span>
          <span class="chip dark">Lịch chuẩn: ${intervals.join(' – ')} ngày</span>
        </div>
        <h2>🔔 Trung tâm Ôn tập SRS (${dueList.length} từ cần ôn hôm nay)</h2>
        <p>Hệ thống nhắc ôn tự động sau 1 ngày → 3 ngày → 1 tuần → 2 tuần → 1 tháng → 2 tháng. Bạn cũng có thể xuất thẳng vào Lịch iPhone / Google Calendar để chuông reo kể cả khi tắt máy tính.</p>
      </div>
      <div class="dash-actions">
        <button type="button" class="btn btn-dark-cta" id="rev-start-fc" ${dueList.length === 0 ? 'disabled' : ''}>▶ Ôn Flashcard (${dueList.length})</button>
        <button type="button" class="btn btn-dark-ghost" id="rev-start-type" ${dueList.length === 0 ? 'disabled' : ''}>⌨️ Ôn Gõ từ (${dueList.length})</button>
        <a href="/api/calendar/srs.ics" class="btn btn-dark-ghost" download="vieteng-srs-reminders.ics">📅 Xuất lịch .ics (iPhone/Google)</a>
      </div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <strong style="font-size:15.5px">📊 Phân bố trí nhớ theo 6 mốc nhắc học</strong>
      <div class="srs-milestones">
        ${intervals.map((d, idx) => `
          <div class="milestone-box ${stageCounts[idx] > 0 ? 'active' : ''}">
            <div class="milestone-day">Mốc ${idx + 1}</div>
            <div class="milestone-count">${stageCounts[idx] || 0}</div>
            <div class="milestone-sub">${escHtml(formatIntervalVi(d))}</div>
          </div>
        `).join('')}
      </div>
    </div>

    <div class="card">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px">
        <strong style="font-size:16px">📅 Danh sách từ đang theo dõi (${scheduled.length} từ)</strong>
        <div class="sd-wl-filters">
          <button type="button" class="pill-filter ${filter === 'all' ? 'active' : ''}" data-rf="all">Tất cả (${scheduled.length})</button>
          <button type="button" class="pill-filter ${filter === 'due' ? 'active' : ''}" data-rf="due">Cần ôn ngay (${dueList.length})</button>
          <button type="button" class="pill-filter ${filter === 'upcoming' ? 'active' : ''}" data-rf="upcoming">Sắp tới (${scheduled.length - dueList.length})</button>
        </div>
      </div>

      ${filteredRows.length === 0 ? `
        <div style="padding:32px 16px;text-align:center;color:var(--hsk-text-muted)">
          ${scheduled.length === 0
            ? 'Chưa có từ nào trong lịch ôn SRS. Hãy vào mục <strong>Từ vựng EVU</strong>, học Flashcard + 2 chế độ (hoặc bấm "Đưa thẳng vào SRS" ở Chi tiết từ)!'
            : 'Không có từ nào trong bộ lọc này.'}
          <div style="margin-top:12px">
            <button type="button" class="btn btn-primary btn-sm" id="rev-go-vocab">📘 Đi tới Từ vựng EVU</button>
          </div>
        </div>
      ` : `
        <div style="overflow-x:auto">
          <table class="wl-table">
            <thead>
              <tr>
                <th>Từ vựng</th>
                <th>Nghĩa tiếng Việt</th>
                <th>Bộ từ</th>
                <th>Mốc hiện tại</th>
                <th>Ngày ôn tới</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              ${filteredRows.map(({ word, progress, dueDate, isDue }) => `
                <tr>
                  <td>
                    <strong>${escHtml(word.word)}</strong>
                    <button type="button" class="icon-btn" style="width:26px;height:24px;margin-left:6px" data-rev-say="${escHtml(word.word)}">🔊</button>
                  </td>
                  <td>${escHtml(word.meaning_vi)}</td>
                  <td><span class="chip">${escHtml(word.unitTitle)}</span></td>
                  <td><span class="chip teal">${escHtml(stageLabelVi(progress.srsStage, intervals))}</span></td>
                  <td><strong>${escHtml(dueDate)}</strong></td>
                  <td>
                    <span class="chip ${isDue ? 'danger' : 'emerald'}">${isDue ? '⏰ Đến hạn hôm nay' : '✓ Đã lên lịch'}</span>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;

  container.querySelector('#rev-start-fc')?.addEventListener('click', () => {
    reviewState.inSession = true;
    reviewState.sessionMode = 'flashcard';
    renderReview(container, ctx);
  });
  container.querySelector('#rev-start-type')?.addEventListener('click', () => {
    reviewState.inSession = true;
    reviewState.sessionMode = 'typing';
    renderReview(container, ctx);
  });
  container.querySelector('#rev-go-vocab')?.addEventListener('click', () => navigate('vocab'));
  container.querySelectorAll('[data-rf]').forEach((b) => {
    b.addEventListener('click', () => {
      reviewState.filter = b.dataset.rf;
      renderReview(container, ctx);
    });
  });
  container.querySelectorAll('[data-rev-say]').forEach((b) => {
    b.addEventListener('click', () => speakEnglish(b.dataset.revSay));
  });
}

function runSrsSession(container, dueList, intervals, mode, onExit) {
  let idx = 0;
  let revealed = false;
  let typedFeedback = null;

  const submitRating = async (rating) => {
    const item = dueList[idx];
    try {
      const res = await api.reviewVocab(item.word.id, rating);
      showToast(`"${item.word.word}" → Hẹn ôn sau ${res.nextLabel}`, 'ok');
    } catch (err) {
      showToast(err.message, 'err');
    }
    idx += 1;
    revealed = false;
    typedFeedback = null;
    if (idx >= dueList.length) {
      showToast('🎉 Bạn đã hoàn thành toàn bộ phiên ôn SRS hôm nay!', 'ok');
      await onExit();
    } else {
      draw();
    }
  };

  const draw = () => {
    const { word, progress } = dueList[idx];
    const pAgain = formatIntervalVi(previewNextDays(progress, 'again', intervals));
    const pHard = formatIntervalVi(previewNextDays(progress, 'hard', intervals));
    const pGood = formatIntervalVi(previewNextDays(progress, 'good', intervals));
    const pEasy = formatIntervalVi(previewNextDays(progress, 'easy', intervals));

    container.innerHTML = `
      <div class="session-box">
        <div class="session-top">
          <div>
            <strong>🔔 Phiên ôn tập SRS (${idx + 1}/${dueList.length})</strong>
            <div style="font-size:12.5px;color:var(--hsk-text-muted)">${escHtml(stageLabelVi(progress.srsStage, intervals))} • Phím Space mở đáp án, 1–4 đánh giá</div>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="srs-exit">✕ Dừng ôn</button>
        </div>

        <div class="progress-track" style="margin-bottom:16px">
          <div class="progress-fill" style="width:${Math.round((idx / dueList.length) * 100)}%"></div>
        </div>

        ${mode === 'typing' && !revealed ? `
          <div class="card" style="text-align:center;margin-bottom:14px">
            <div class="fc-meaning">${escHtml(word.meaning_vi)}</div>
            <div style="font-size:13.5px;color:var(--hsk-text-muted);margin-bottom:12px">Gõ từ ${word.lang === 'ko' ? 'tiếng Hàn (Hangul)' : 'tiếng Anh'} tương ứng (hoặc bấm Space để xem đáp án):</div>
            <form id="srs-type-form" style="display:flex;gap:8px;max-width:460px;margin:0 auto">
              <input id="srs-type-inp" class="input" type="text" autocomplete="off" spellcheck="false" placeholder="${word.lang === 'ko' ? 'Nhập từ tiếng Hàn...' : 'Nhập từ tiếng Anh...'}" />
              <button type="submit" class="btn btn-primary">Kiểm tra</button>
            </form>
          </div>
        ` : `
          <div class="flashcard-stage ${revealed ? 'flipped' : ''}" id="srs-stage">
            <div class="fc-word">${escHtml(word.word)}</div>
            <div class="fc-ipa">${escHtml(word.ipa_uk || word.ipa_us || '')}</div>
            <button type="button" class="btn btn-soft btn-xs" id="srs-say" style="margin-bottom:10px">🔊 Phát âm</button>
            ${revealed ? `
              <div class="fc-meaning">${escHtml(word.meaning_vi)}</div>
              ${word.example_en ? `<div class="fc-example">“${escHtml(word.example_en)}”</div>` : ''}
              ${word.example_vi ? `<div style="font-size:13px;color:var(--hsk-text-muted);margin-top:4px">${escHtml(word.example_vi)}</div>` : ''}
              ${typedFeedback ? `<div class="ex-feedback ${typedFeedback.ok ? 'ok' : 'bad'}" style="margin-top:12px">${typedFeedback.msg}</div>` : ''}
            ` : `
              <div class="fc-hint">Nhớ lại nghĩa tiếng Việt, sau đó chạm thẻ hoặc nhấn Space để đối chiếu</div>
            `}
          </div>
        `}

        ${!revealed ? `
          <div style="text-align:center;margin-top:16px">
            <button type="button" class="btn btn-primary" id="srs-reveal">👁️ Hiện đáp án (Space)</button>
          </div>
        ` : `
          <div class="srs-rating-grid">
            <button type="button" class="srs-rate-btn again" data-rate="again"><strong>1 · Quên</strong><small>Ôn lại sau ${escHtml(pAgain)}</small></button>
            <button type="button" class="srs-rate-btn hard" data-rate="hard"><strong>2 · Khó</strong><small>Giữ mốc ${escHtml(pHard)}</small></button>
            <button type="button" class="srs-rate-btn good" data-rate="good"><strong>3 · Nhớ tốt</strong><small>Lên ${escHtml(pGood)}</small></button>
            <button type="button" class="srs-rate-btn easy" data-rate="easy"><strong>4 · Rất dễ</strong><small>Nhảy ${escHtml(pEasy)}</small></button>
          </div>
        `}
      </div>
    `;

    container.querySelector('#srs-exit').addEventListener('click', onExit);
    container.querySelector('#srs-say')?.addEventListener('click', (e) => { e.stopPropagation(); speakEnglish(word.word); });
    container.querySelector('#srs-stage')?.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      if (!revealed) { revealed = true; draw(); }
    });
    container.querySelector('#srs-reveal')?.addEventListener('click', () => {
      revealed = true;
      speakEnglish(word.word);
      draw();
    });

    const typeForm = container.querySelector('#srs-type-form');
    if (typeForm) {
      const inp = container.querySelector('#srs-type-inp');
      inp.focus();
      typeForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const ok = normalizeAnswer(inp.value) === normalizeAnswer(word.word);
        typedFeedback = {
          ok,
          msg: ok ? '✅ Gõ chính xác hoàn toàn!' : `Bạn gõ "${escHtml(inp.value || '(trống)')}" — Đáp án đúng là "${escHtml(word.word)}"`
        };
        revealed = true;
        speakEnglish(word.word);
        draw();
      });
    }

    container.querySelectorAll('[data-rate]').forEach((b) => {
      b.addEventListener('click', () => submitRating(b.dataset.rate));
    });
  };

  const onKey = (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space' && !revealed) {
      e.preventDefault();
      revealed = true;
      speakEnglish(dueList[idx].word);
      draw();
    } else if (revealed) {
      if (e.key === '1') submitRating('again');
      else if (e.key === '2') submitRating('hard');
      else if (e.key === '3') submitRating('good');
      else if (e.key === '4') submitRating('easy');
    }
  };
  window.addEventListener('keydown', onKey);
  reviewCleanup = () => window.removeEventListener('keydown', onKey);

  draw();
  if (mode === 'flashcard') speakEnglish(dueList[0].word);
}
