import { escHtml, formatIntervalVi, isWordLearned } from './utils.js';

export function renderDashboard(container, ctx) {
  const { state, curriculum, activeLang, setLanguage, navigate } = ctx;
  const isKo = activeLang === 'ko';
  const user = state.user;
  const units = curriculum.units || [];
  const topics = curriculum.grammarTopics || [];
  const totalWords = units.reduce((acc, u) => acc + (u.words?.length || 0), 0);

  const langWordIds = new Set(units.flatMap((u) => (u.words || []).map((w) => w.id)));
  const langTopicIds = new Set(topics.map((t) => t.id));

  let learnedWords = 0;
  for (const [wid, p] of Object.entries(state.wordProgress || {})) {
    if (langWordIds.has(wid) && isWordLearned(p)) learnedWords += 1;
  }
  const grammarDone = Object.entries(state.grammarProgress || {})
    .filter(([tid, g]) => langTopicIds.has(tid) && g.theoryCompleted).length;

  const dueToday = state.dueSummary?.dueToday || 0;
  const goal = state.settings?.dailyWordGoal || 15;
  const todayActions = (state.todayStat?.words_studied || 0) + (state.todayStat?.reviews_completed || 0);
  const goalPct = Math.min(100, Math.round((todayActions / Math.max(1, goal)) * 100));

  const intervals = state.dueSummary?.intervals || [1, 3, 7, 14, 30, 60];
  const stageCounts = state.dueSummary?.stageCounts || new Array(intervals.length).fill(0);

  container.innerHTML = `
    <div class="dash-hero">
      <div>
        <div class="tk-hero-chips">
          <span class="chip dark-accent">${isKo ? '🇰🇷 Tiếng Hàn TOPIK I • Sejong 1–2' : '🇬🇧 Cambridge EVU Elementary • 14 Units'}</span>
          <span class="chip dark">${isKo ? '10 bài Hangul & Ngữ pháp Sơ cấp' : '14 bài Ngữ pháp A1–B1'}</span>
          <span class="chip dark">Tài khoản: ${escHtml(user.username)}</span>
        </div>
        <h2>Xin chào, ${escHtml(user.displayName)}! 👋</h2>
        <p>${dueToday > 0
          ? `Hôm nay bạn có <strong>${dueToday} từ vựng</strong> (Anh + Hàn) đến hạn ôn theo lịch Ebbinghaus (1–3–7–14–30 ngày). Ôn ngay để giữ trí nhớ dài hạn!`
          : isKo
            ? 'Chào mừng đến phân hệ Tiếng Hàn 🇰🇷! Bắt đầu từ Bảng chữ cái Hangul, 150 từ TOPIK I và 10 bài ngữ pháp sơ cấp chuẩn Sejong.'
            : 'Không có từ tồn đọng hôm nay. Hãy học thêm từ mới trong bộ EVU Elementary, chuyển sang Tiếng Hàn 🇰🇷 hoặc chinh phục 1 bài Ngữ pháp nhé!'}
        </p>
      </div>
      <div class="dash-actions">
        ${dueToday > 0
          ? `<button type="button" class="btn btn-dark-cta" id="dash-go-review">🔔 Ôn ${dueToday} từ ngay</button>`
          : `<button type="button" class="btn btn-dark-cta" id="dash-go-vocab">${isKo ? '🇰🇷 Học Từ vựng TOPIK I' : '🇬🇧 Học Từ vựng EVU'}</button>`}
        <button type="button" class="btn btn-dark-ghost" id="dash-go-grammar">${isKo ? '🧭 Hangul & Ngữ pháp Hàn' : '🧭 Lộ trình Ngữ pháp Anh'}</button>
        <button type="button" class="btn btn-dark-ghost" id="dash-switch-lang">${isKo ? '🇬🇧 Đổi sang Tiếng Anh' : '🇰🇷 Học Tiếng Hàn ngay'}</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">🔥 Chuỗi ngày học (Streak)</div>
        <div class="kpi-val">${state.streak || 0} ngày</div>
        <div class="kpi-sub">Tính chung Tiếng Anh &amp; Tiếng Hàn</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">🔔 Cần ôn hôm nay (SRS)</div>
        <div class="kpi-val" style="color:${dueToday > 0 ? '#DC2626' : '#059669'}">${dueToday} từ</div>
        <div class="kpi-sub">Nhắc tự động 1–3–7–14–30–60 ngày</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${isKo ? '🇰🇷 Từ tiếng Hàn đã thuộc' : '🇬🇧 Từ tiếng Anh đã thuộc'}</div>
        <div class="kpi-val">${learnedWords} / ${totalWords}</div>
        <div class="kpi-sub">${Math.round((learnedWords / Math.max(1, totalWords)) * 100)}% lộ trình ${isKo ? 'TOPIK I' : 'EVU'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${isKo ? '🧭 Ngữ pháp Hàn hoàn thành' : '🧭 Ngữ pháp Anh hoàn thành'}</div>
        <div class="kpi-val">${grammarDone} / ${topics.length}</div>
        <div class="kpi-sub">${isKo ? 'Hangul → TOPIK 1 → TOPIK 2' : 'CEFR A1 → A2 → B1'}</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px">
        <div>
          <strong style="font-size:16px">🎯 Mục tiêu hôm nay</strong>
          <div style="font-size:13px;color:var(--hsk-text-muted)">
            Đã hoàn thành <strong>${todayActions} / ${goal}</strong> lượt từ vựng • ${state.todayStat?.grammar_answered || 0} câu ngữ pháp
          </div>
        </div>
        <span class="chip ${goalPct >= 100 ? 'emerald' : 'teal'}">${goalPct}%</span>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${goalPct}%"></div></div>
    </div>

    <div class="card">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
        <div>
          <strong style="font-size:16px">🧠 6 Mốc ghi nhớ Ebbinghaus (Tiếng Anh + Tiếng Hàn)</strong>
          <div style="font-size:13px;color:var(--hsk-text-muted)">Từ đã thuộc qua Đường thuộc từ tự động vào lịch nhắc 1 ngày → 3 ngày → 1 tuần → 2 tuần → 1 tháng → 2 tháng</div>
        </div>
        <button type="button" class="btn btn-soft btn-sm" id="dash-open-srs-table">Xem lịch ôn chi tiết →</button>
      </div>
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
  `;

  container.querySelector('#dash-go-review')?.addEventListener('click', () => navigate('review'));
  container.querySelector('#dash-go-vocab')?.addEventListener('click', () => navigate('vocab'));
  container.querySelector('#dash-go-grammar')?.addEventListener('click', () => navigate('grammar'));
  container.querySelector('#dash-switch-lang')?.addEventListener('click', () => setLanguage(isKo ? 'en' : 'ko'));
  container.querySelector('#dash-open-srs-table')?.addEventListener('click', () => navigate('review'));
}
