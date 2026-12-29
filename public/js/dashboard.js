import { escHtml, formatIntervalVi, isWordLearned } from './utils.js';

export function renderDashboard(container, ctx) {
  const { state, curriculum, navigate } = ctx;
  const user = state.user;
  const units = curriculum.units || [];
  const topics = curriculum.grammarTopics || [];
  const totalWords = units.reduce((acc, u) => acc + (u.words?.length || 0), 0);

  let learnedWords = 0;
  for (const p of Object.values(state.wordProgress || {})) {
    if (isWordLearned(p)) learnedWords += 1;
  }
  const grammarDone = Object.values(state.grammarProgress || {}).filter((g) => g.theoryCompleted).length;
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
          <span class="chip dark-accent">Cambridge EVU Elementary • 14 Units</span>
          <span class="chip dark">Lộ trình Ngữ pháp A1–B1</span>
          <span class="chip dark">Đồng bộ tài khoản: ${escHtml(user.username)}</span>
        </div>
        <h2>Xin chào, ${escHtml(user.displayName)}! 👋</h2>
        <p>${dueToday > 0
          ? `Hôm nay bạn có <strong>${dueToday} từ vựng</strong> đến hạn ôn theo lịch Ebbinghaus (1–3–7–14–30 ngày). Ôn ngay để giữ trí nhớ dài hạn!`
          : 'Không có từ tồn đọng hôm nay. Hãy học thêm từ mới trong bộ EVU Elementary hoặc chinh phục 1 bài Ngữ pháp nhé!'}
        </p>
      </div>
      <div class="dash-actions">
        ${dueToday > 0
          ? `<button type="button" class="btn btn-dark-cta" id="dash-go-review">🔔 Ôn ${dueToday} từ ngay</button>`
          : `<button type="button" class="btn btn-dark-cta" id="dash-go-vocab">📘 Học Từ vựng EVU</button>`}
        <button type="button" class="btn btn-dark-ghost" id="dash-go-grammar">🧭 Lộ trình Ngữ pháp</button>
        <button type="button" class="btn btn-dark-ghost" id="dash-go-push">⏰ Cài nhắc điện thoại</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">🔥 Chuỗi ngày học (Streak)</div>
        <div class="kpi-val">${state.streak || 0} ngày</div>
        <div class="kpi-sub">Học mỗi ngày để giữ nhịp</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">🔔 Cần ôn hôm nay (SRS)</div>
        <div class="kpi-val" style="color:${dueToday > 0 ? '#DC2626' : '#059669'}">${dueToday} từ</div>
        <div class="kpi-sub">Nhắc tự động 1–3–7–14–30–60 ngày</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">📘 Từ vựng đã thuộc</div>
        <div class="kpi-val">${learnedWords} / ${totalWords}</div>
        <div class="kpi-sub">${Math.round((learnedWords / Math.max(1, totalWords)) * 100)}% lộ trình EVU</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">🧭 Ngữ pháp hoàn thành</div>
        <div class="kpi-val">${grammarDone} / ${topics.length}</div>
        <div class="kpi-sub">CEFR A1 → A2 → B1</div>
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
          <strong style="font-size:16px">🧠 6 Mốc ghi nhớ Ebbinghaus (Spaced Repetition)</strong>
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
  container.querySelector('#dash-go-push')?.addEventListener('click', () => navigate('settings'));
  container.querySelector('#dash-open-srs-table')?.addEventListener('click', () => navigate('review'));
}
