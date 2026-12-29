import { api } from './api.js';
import { speakEnglish, stopSpeech } from './speech.js';
import { escHtml, normalizeAnswer, showToast } from './utils.js';

export function renderGrammar(container, ctx) {
  stopSpeech();
  const { state, curriculum, grammarState, refreshState } = ctx;
  const topics = curriculum.grammarTopics || [];
  const gp = state.grammarProgress || {};

  const isKo = ctx.activeLang === 'ko';
  if (!grammarState.selectedTopicId) {
    renderRoadmap(container, topics, gp, grammarState, isKo, () => renderGrammar(container, ctx));
    return;
  }

  const idx = topics.findIndex((t) => t.id === grammarState.selectedTopicId);
  const topic = topics[idx >= 0 ? idx : 0];
  if (!topic) {
    grammarState.selectedTopicId = null;
    renderRoadmap(container, topics, gp, grammarState, isKo, () => renderGrammar(container, ctx));
    return;
  }

  const progress = gp[topic.id] || {};
  const questions = topic.questions || [];
  const tierFilter = grammarState.tier || 'all';
  const filteredQs = tierFilter === 'all' ? questions : questions.filter((q) => q.difficulty === tierFilter);

  container.innerHTML = `
    <section class="gd-hero">
      <div class="gd-hero-top no-print">
        <button type="button" class="btn btn-outline btn-sm" id="gr-back">← Quay về lộ trình</button>
        <div class="sd-setnav-switcher">
          <button type="button" class="icon-btn" id="gr-prev" ${idx <= 0 ? 'disabled' : ''}>‹</button>
          <select id="gr-jump" class="unit-select">
            ${topics.map((t, i) => `<option value="${escHtml(t.id)}" ${t.id === topic.id ? 'selected' : ''}>Bài ${i + 1}/${topics.length} · ${escHtml(t.cefr)} · ${escHtml(t.title_en)}</option>`).join('')}
          </select>
          <button type="button" class="icon-btn" id="gr-next" ${idx >= topics.length - 1 ? 'disabled' : ''}>›</button>
        </div>
      </div>

      <div class="tk-hero-chips" style="margin-bottom:8px">
        <span class="chip teal">Bài #${topic.order} • CEFR ${escHtml(topic.cefr)}</span>
        <span class="chip amber">${questions.length} câu bài tập 3 cấp độ</span>
        ${progress.theoryCompleted ? `<span class="chip emerald">✓ Đã học xong lý thuyết</span>` : ''}
        ${progress.totalQuestions ? `<span class="chip emerald">Điểm cao nhất: ${progress.bestScore}/${progress.totalQuestions}</span>` : ''}
      </div>
      <h1>${escHtml(topic.title_vi)}</h1>
      <div style="font-weight:700;color:var(--hsk-primary-hover);margin-bottom:6px">${escHtml(topic.title_en)}</div>
      <p class="gd-hero-sub">${escHtml(topic.summary_vi || '')}</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px" class="no-print">
        <button type="button" class="btn btn-primary btn-sm" id="gr-mark-done">
          ${progress.theoryCompleted ? '✓ Đã đánh dấu hoàn thành lý thuyết' : '✓ Đánh dấu đã học xong bài này'}
        </button>
        <button type="button" class="btn btn-outline btn-sm" id="gr-print-lesson">🖨️ In bài học / PDF</button>
        <button type="button" class="btn btn-amber btn-sm" id="gr-print-worksheet">📄 Phiếu bài tập PDF</button>
      </div>
    </section>

    <div class="vbg-sec no-print">
      <button type="button" class="vbg-tab active" data-scroll="sec-theory">📘 Lý thuyết</button>
      <button type="button" class="vbg-tab" data-scroll="sec-examples">💬 Ví dụ (${(topic.examples || []).length})</button>
      <button type="button" class="vbg-tab" data-scroll="sec-mistakes">⚠️ Lỗi thường gặp (${(topic.common_mistakes || []).length})</button>
      <button type="button" class="vbg-tab" data-scroll="sec-exercises">📝 Bài tập (${questions.length})</button>
    </div>

    <div class="gd-grid">
      <!-- LEFT Sticky Mục lục -->
      <aside class="gd-toc no-print">
        <h4>Mục lục bài học</h4>
        <a href="#sec-theory">1. Điểm cốt lõi</a>
        <a href="#sec-formulas">2. Công thức chuẩn</a>
        ${(topic.tables && topic.tables.length) ? '<a href="#sec-tables">3. Bảng tổng hợp</a>' : ''}
        <a href="#sec-examples">4. Ví dụ có phát âm</a>
        <a href="#sec-mistakes">5. Lỗi người Việt hay sai</a>
        <a href="#sec-exercises">6. Luyện bài tập 3 cấp độ</a>
      </aside>

      <!-- RIGHT Content -->
      <div class="gd-content">
        <section id="sec-theory" class="card theory-only">
          <h3 style="margin-top:0">📘 1. Điểm cốt lõi cần nhớ</h3>
          <div style="font-size:12.5px;color:var(--hsk-text-muted);margin-bottom:10px">${escHtml(topic.source || '')}</div>
          <ul style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:8px">
            ${(topic.key_points_vi || []).map((kp) => `<li>${escHtml(kp)}</li>`).join('')}
          </ul>
        </section>

        <section id="sec-formulas" class="card theory-only">
          <h3 style="margin-top:0">📐 2. Công thức &amp; Cấu trúc câu</h3>
          ${(topic.formulas || []).map((f) => `
            <div class="formula-card">
              <div style="font-size:12.5px;font-weight:700;color:var(--hsk-text-muted)">${escHtml(f.label_vi)}</div>
              <div class="formula-code">${escHtml(f.formula)}</div>
              ${f.note_vi ? `<div style="font-size:13px;color:var(--hsk-text-secondary);margin-bottom:6px">${escHtml(f.note_vi)}</div>` : ''}
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                <div>
                  <div style="font-weight:700">${escHtml(f.example_en)}</div>
                  <div style="font-size:13px;color:var(--hsk-text-muted)">${escHtml(f.example_vi)}</div>
                </div>
                <button type="button" class="btn btn-outline btn-xs no-print" data-gr-say="${escHtml(f.example_en)}">🔊 Nghe</button>
              </div>
            </div>
          `).join('')}
        </section>

        ${(topic.tables && topic.tables.length) ? `
          <section id="sec-tables" class="card theory-only">
            <h3 style="margin-top:0">📊 3. Bảng tổng hợp nhanh</h3>
            ${topic.tables.map((tb) => `
              <div style="margin-bottom:14px;overflow-x:auto">
                <div style="font-weight:700;margin-bottom:6px">${escHtml(tb.title_vi)}</div>
                <table class="grammar-table">
                  <thead><tr>${tb.headers.map((h) => `<th>${escHtml(h)}</th>`).join('')}</tr></thead>
                  <tbody>
                    ${tb.rows.map((row) => `<tr>${row.map((cell) => `<td>${escHtml(cell)}</td>`).join('')}</tr>`).join('')}
                  </tbody>
                </table>
              </div>
            `).join('')}
          </section>
        ` : ''}

        <section id="sec-examples" class="card theory-only">
          <h3 style="margin-top:0">💬 Ví dụ giao tiếp thực tế (Bấm loa để nghe)</h3>
          <div style="display:flex;flex-direction:column;gap:10px">
            ${(topic.examples || []).map((ex) => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px;border:1px solid var(--hsk-border);border-radius:11px">
                <div>
                  ${ex.tag ? `<span class="chip teal" style="margin-bottom:4px">${escHtml(ex.tag)}</span>` : ''}
                  <div style="font-weight:700;font-size:15px">${escHtml(ex.en)}</div>
                  <div style="font-size:13.5px;color:var(--hsk-text-muted)">${escHtml(ex.vi)}</div>
                </div>
                <button type="button" class="icon-btn no-print" data-gr-say="${escHtml(ex.en)}" title="Nghe câu ví dụ">🔊</button>
              </div>
            `).join('')}
          </div>
        </section>

        <section id="sec-mistakes" class="card theory-only">
          <h3 style="margin-top:0">⚠️ Lỗi thường gặp của người Việt</h3>
          ${(topic.common_mistakes || []).map((m) => `
            <div class="mistake-card">
              <div class="mistake-wrong">❌ ${escHtml(m.wrong_en)}</div>
              <div class="mistake-right">✅ ${escHtml(m.right_en)}</div>
              <div style="font-size:13.5px;color:var(--hsk-text-secondary);margin-top:5px">${escHtml(m.explanation_vi)}</div>
            </div>
          `).join('')}
        </section>

        <section id="sec-exercises" class="card">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px">
            <h3 style="margin:0">📝 Bài tập thực hành (${filteredQs.length} câu)</h3>
            <div class="sd-wl-filters no-print">
              <button type="button" class="pill-filter ${tierFilter === 'all' ? 'active' : ''}" data-tier="all">Tất cả</button>
              <button type="button" class="pill-filter ${tierFilter === 'basic' ? 'active' : ''}" data-tier="basic">Cơ bản</button>
              <button type="button" class="pill-filter ${tierFilter === 'intermediate' ? 'active' : ''}" data-tier="intermediate">Trung bình</button>
              <button type="button" class="pill-filter ${tierFilter === 'advanced' ? 'active' : ''}" data-tier="advanced">Nâng cao</button>
            </div>
          </div>

          <div id="gr-quiz-list">
            ${filteredQs.map((q, qIdx) => `
              <div class="ex-question-card" data-qid="${escHtml(q.id)}">
                <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:6px">
                  <span style="font-weight:800;color:var(--hsk-primary-hover)">Câu ${qIdx + 1}</span>
                  <span class="chip ${q.difficulty === 'advanced' ? 'danger' : q.difficulty === 'intermediate' ? 'amber' : 'teal'}">
                    ${q.difficulty === 'advanced' ? 'Nâng cao' : q.difficulty === 'intermediate' ? 'Trung bình' : 'Cơ bản'}
                  </span>
                </div>
                <div style="font-size:13.5px;color:var(--hsk-text-muted);margin-bottom:4px">${escHtml(q.prompt_vi || '')}</div>
                <div style="font-size:16px;font-weight:700;margin-bottom:10px">${escHtml(q.prompt_en)}</div>

                ${q.type === 'mcq' && Array.isArray(q.options) ? `
                  <div class="mcq-grid">
                    ${q.options.map((opt) => `
                      <label class="mcq-opt" style="display:flex;align-items:center;gap:8px;padding:10px 12px">
                        <input type="radio" name="q_${escHtml(q.id)}" value="${escHtml(opt)}" />
                        <span>${escHtml(opt)}</span>
                      </label>
                    `).join('')}
                  </div>
                ` : `
                  <input type="text" class="input" data-fill-q="${escHtml(q.id)}" placeholder="Nhập đáp án của bạn..." autocomplete="off" />
                `}
                <div class="ex-feedback hidden" data-fb="${escHtml(q.id)}"></div>
              </div>
            `).join('')}
          </div>

          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-top:16px" class="no-print">
            <button type="button" class="btn btn-primary" id="gr-submit-quiz">✅ Chấm điểm &amp; Lưu tiến độ</button>
            <div id="gr-score-banner" style="font-weight:800;color:var(--hsk-primary-hover)"></div>
          </div>
        </section>
      </div>
    </div>
  `;

  container.querySelector('#gr-back').addEventListener('click', () => {
    grammarState.selectedTopicId = null;
    renderGrammar(container, ctx);
  });
  container.querySelector('#gr-prev')?.addEventListener('click', () => {
    if (idx > 0) {
      grammarState.selectedTopicId = topics[idx - 1].id;
      grammarState.tier = 'all';
      renderGrammar(container, ctx);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
  container.querySelector('#gr-next')?.addEventListener('click', () => {
    if (idx < topics.length - 1) {
      grammarState.selectedTopicId = topics[idx + 1].id;
      grammarState.tier = 'all';
      renderGrammar(container, ctx);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
  container.querySelector('#gr-jump')?.addEventListener('change', (e) => {
    grammarState.selectedTopicId = e.target.value;
    grammarState.tier = 'all';
    renderGrammar(container, ctx);
  });

  container.querySelectorAll('[data-gr-say]').forEach((b) => {
    b.addEventListener('click', () => speakEnglish(b.dataset.grSay));
  });

  container.querySelectorAll('[data-scroll]').forEach((tab) => {
    tab.addEventListener('click', () => {
      container.querySelectorAll('.vbg-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(tab.dataset.scroll)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  container.querySelectorAll('[data-tier]').forEach((btn) => {
    btn.addEventListener('click', () => {
      grammarState.tier = btn.dataset.tier;
      renderGrammar(container, ctx);
    });
  });

  container.querySelector('#gr-mark-done').addEventListener('click', async () => {
    try {
      await api.saveGrammarProgress({ topicId: topic.id, theoryCompleted: true });
      await refreshState();
      showToast('Đã lưu trạng thái hoàn thành lý thuyết!', 'ok');
      renderGrammar(container, ctx);
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  container.querySelector('#gr-print-lesson').addEventListener('click', () => {
    document.body.classList.remove('print-worksheet');
    window.print();
  });
  container.querySelector('#gr-print-worksheet').addEventListener('click', () => {
    document.body.classList.add('print-worksheet');
    window.print();
    setTimeout(() => document.body.classList.remove('print-worksheet'), 400);
  });

  container.querySelector('#gr-submit-quiz').addEventListener('click', async () => {
    if (filteredQs.length === 0) return;
    let correct = 0;
    for (const q of filteredQs) {
      let userVal = '';
      if (q.type === 'mcq') {
        const checked = container.querySelector(`input[name="q_${CSS.escape(q.id)}"]:checked`);
        userVal = checked ? checked.value : '';
      } else {
        const inp = container.querySelector(`[data-fill-q="${CSS.escape(q.id)}"]`);
        userVal = inp ? inp.value : '';
      }
      const normUser = normalizeAnswer(userVal);
      const accepted = [q.correct_answer, ...(q.accepted_answers || [])].map(normalizeAnswer);
      const isRight = normUser.length > 0 && accepted.includes(normUser);
      if (isRight) correct += 1;

      const fb = container.querySelector(`[data-fb="${CSS.escape(q.id)}"]`);
      if (fb) {
        fb.classList.remove('hidden', 'ok', 'bad');
        fb.classList.add(isRight ? 'ok' : 'bad');
        fb.innerHTML = `
          <div><strong>${isRight ? '✅ Chính xác!' : `❌ Đáp án đúng: ${escHtml(q.correct_answer)}`}</strong></div>
          <div>${escHtml(q.explanation_vi || '')}</div>
        `;
      }
    }

    const banner = container.querySelector('#gr-score-banner');
    banner.textContent = `Kết quả: ${correct}/${filteredQs.length} (${Math.round((correct / filteredQs.length) * 100)}%)`;

    try {
      await api.saveGrammarProgress({
        topicId: topic.id,
        theoryCompleted: true,
        bestScore: correct,
        totalQuestions: filteredQs.length,
        answeredDelta: filteredQs.length,
        incrementAttempts: true
      });
      await refreshState();
      showToast(`Đã chấm & lưu điểm: ${correct}/${filteredQs.length}!`, 'ok');
    } catch (err) {
      showToast(err.message, 'err');
    }
  });
}

function renderRoadmap(container, topics, gp, grammarState, isKo, rerender) {
  const cefrFilter = grammarState.cefrFilter || 'ALL';
  const levels = isKo
    ? [
        { code: 'Hangul', label: 'Nhập môn — Bảng chữ cái Hangul & Phát âm', desc: 'Ghép âm, phụ âm cuối Batchim và quy tắc nối âm chuẩn Hàn.' },
        { code: 'TOPIK 1', label: 'TOPIK I (Sơ cấp 1) — Trật tự S-O-V, Tiểu từ & Thì', desc: 'Giới thiệu bản thân, tiểu từ 은/는/이/가/을/를/에/에서, chia đuôi hiện tại, quá khứ, tương lai, phủ định.' },
        { code: 'TOPIK 1–2', label: 'TOPIK I (Chuyển tiếp) — Giao tiếp thực chiến', desc: 'Mong muốn -고 싶다, nhờ vả -(으)세요 và rủ rê -(으)ㄹ까요?.' },
        { code: 'TOPIK 2', label: 'TOPIK I Cấp 2 — Liên từ & Bất quy tắc', desc: 'Nối câu tự nhiên (-고, -지만, -아/어서, -(으)니까), 4 bất quy tắc và định ngữ.' }
      ]
    : [
        { code: 'A1', label: 'A1 — Nền tảng (Beginner)', desc: 'Xây dựng câu chuẩn, thì cơ bản, mạo từ, giới từ & câu hỏi.' },
        { code: 'A2', label: 'A2 — Tiền trung cấp (Elementary)', desc: 'Quá khứ, tương lai, so sánh, động từ khuyết thiếu & hiện tại hoàn thành.' },
        { code: 'B1', label: 'B1 — Trung cấp (Intermediate)', desc: 'Câu điều kiện và câu bị động cho giao tiếp & IELTS/TOEIC.' }
      ];

  const filterCodes = ['ALL', ...levels.map((l) => l.code)];
  const doneCount = topics.filter((t) => gp[t.id]?.theoryCompleted).length;

  container.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px">
      <div>
        <h2 style="margin:0;font-size:22px;font-weight:800">${isKo ? '🇰🇷 Lộ trình Ngữ pháp Tiếng Hàn (Hangul & TOPIK I)' : '🇬🇧 Lộ trình Ngữ pháp Tiếng Anh (CEFR A1–B1)'}</h2>
        <div style="font-size:13.5px;color:var(--hsk-text-muted)">${isKo ? 'Chuẩn Sejong Korean 1–2 & TOPIK I' : 'Tổng hợp chuẩn Cambridge Grammar in Use & British Council'} • Đã hoàn thành ${doneCount}/${topics.length} bài</div>
      </div>
      <div class="sd-wl-filters">
        ${filterCodes.map((lv) => `
          <button type="button" class="pill-filter ${cefrFilter === lv ? 'active' : ''}" data-cefr="${escHtml(lv)}">${lv === 'ALL' ? 'Tất cả' : escHtml(lv)}</button>
        `).join('')}
      </div>
    </div>

    ${levels
      .filter((lv) => cefrFilter === 'ALL' || cefrFilter === lv.code)
      .map((lv) => {
        const list = topics.filter((t) => t.cefr === lv.code);
        if (list.length === 0) return '';
        return `
          <div class="cefr-group">
            <div class="cefr-head">
              <span class="chip ${lv.code === 'A1' || lv.code === 'Hangul' ? 'teal' : lv.code === 'A2' || lv.code === 'TOPIK 1' ? 'amber' : 'emerald'}">${escHtml(lv.code)}</span>
              <h3>${escHtml(lv.label)}</h3>
              <span style="font-size:13px;color:var(--hsk-text-muted)">(${list.length} bài)</span>
            </div>
            <div class="roadmap-grid">
              ${list.map((t) => {
                const p = gp[t.id] || {};
                return `
                  <div class="lesson-card" data-open-topic="${escHtml(t.id)}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                      <span class="chip teal">Bài ${t.order}</span>
                      ${p.theoryCompleted
                        ? `<span class="chip emerald">✓ Đã học ${p.totalQuestions ? `• ${p.bestScore}/${p.totalQuestions}` : ''}</span>`
                        : `<span class="chip">${(t.questions || []).length} câu bài tập</span>`}
                    </div>
                    <div style="font-size:16px;font-weight:800">${escHtml(t.title_vi)}</div>
                    <div style="font-size:13px;font-weight:600;color:var(--hsk-primary-hover)">${escHtml(t.title_en)}</div>
                    <div style="font-size:13px;color:var(--hsk-text-muted)">${escHtml((t.summary_vi || '').slice(0, 115))}...</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }).join('')}
  `;

  container.querySelectorAll('[data-cefr]').forEach((b) => {
    b.addEventListener('click', () => {
      grammarState.cefrFilter = b.dataset.cefr;
      rerender();
    });
  });
  container.querySelectorAll('[data-open-topic]').forEach((c) => {
    c.addEventListener('click', () => {
      grammarState.selectedTopicId = c.dataset.openTopic;
      grammarState.tier = 'all';
      rerender();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}
