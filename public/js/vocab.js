import { api } from './api.js';
import { speakEnglish, stopSpeech } from './speech.js';
import { escHtml, isWordLearned, normalizeAnswer, practiceCount, showToast, shuffle } from './utils.js';

let activeCleanup = null;
export function cleanupVocabTimers() {
  stopSpeech();
  if (activeCleanup) {
    try { activeCleanup(); } catch { /* ignore */ }
    activeCleanup = null;
  }
}

export function renderVocab(container, ctx) {
  cleanupVocabTimers();
  const { state, curriculum, refreshState, refreshCurriculum, vocabState } = ctx;
  const units = curriculum.units || [];
  const allWords = units.flatMap((u) => u.words || []);

  if (!vocabState.selectedUnitId && units.length) {
    vocabState.selectedUnitId = units[0].id;
  }

  // Folder Grid View
  const isKo = ctx.activeLang === 'ko';
  if (vocabState.view === 'folder') {
    renderFolderGrid(container, units, state, vocabState, isKo, () => renderVocab(container, ctx));
    return;
  }

  const unitIdx = Math.max(0, units.findIndex((u) => u.id === vocabState.selectedUnitId));
  const unit = units[unitIdx] || units[0];
  if (!unit) {
    container.innerHTML = `<div class="card">Chưa có bộ từ vựng nào.</div>`;
    return;
  }

  // Active Interactive Study Mode?
  if (vocabState.mode) {
    renderStudyMode(container, unit, allWords, vocabState, ctx);
    return;
  }

  // 2-Column NavsEnglish .sd-shell Detail View
  const words = unit.words || [];
  const wp = state.wordProgress || {};
  const learnedInUnit = words.filter((w) => isWordLearned(wp[w.id])).length;
  const fcDoneCount = words.filter((w) => wp[w.id]?.flashcardDone).length;
  const prac2DoneCount = words.filter((w) => practiceCount(wp[w.id]) >= 2).length;
  const pct = words.length ? Math.round((learnedInUnit / words.length) * 100) : 0;

  const filterMode = vocabState.filter || 'all';
  const query = (vocabState.search || '').trim().toLowerCase();
  const filteredWords = words.filter((w) => {
    const learned = isWordLearned(wp[w.id]);
    if (filterMode === 'unlearned' && learned) return false;
    if (filterMode === 'learned' && !learned) return false;
    if (query) {
      const hay = `${w.word} ${w.meaning_vi} ${w.example_en || ''}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  container.innerHTML = `
    <div class="sd-shell">
      <!-- LEFT COLUMN (~44%) -->
      <div class="sd-left">
        <div class="sd-setnav">
          <button type="button" class="btn btn-outline btn-sm" id="btn-back-folder">← ${isKo ? 'Quay lại TOPIK I (Hàn)' : 'Quay lại EVU Elementary'}</button>
          <div class="sd-setnav-switcher">
            <button type="button" class="icon-btn" id="btn-prev-unit" ${unitIdx <= 0 ? 'disabled' : ''} title="Bộ trước">‹</button>
            <select id="sel-unit-jump" class="unit-select" aria-label="Chọn bộ từ">
              ${units.map((u, idx) => `<option value="${escHtml(u.id)}" ${u.id === unit.id ? 'selected' : ''}>Bộ ${idx + 1}/${units.length} · ${escHtml(u.title_vi)}</option>`).join('')}
            </select>
            <button type="button" class="icon-btn" id="btn-next-unit" ${unitIdx >= units.length - 1 ? 'disabled' : ''} title="Bộ sau">›</button>
          </div>
        </div>

        <section class="tk-hero">
          <div class="tk-hero-chips">
            <span class="chip dark-accent">${words.length} từ</span>
            <span class="chip dark">${escHtml(unit.cefr || 'A1')}</span>
            <span class="chip dark">${learnedInUnit}/${words.length} đã thuộc (${pct}%)</span>
          </div>
          <h1>${escHtml(unit.title_en)}</h1>
          <div class="tk-hero-vi">${escHtml(unit.title_vi)}</div>
          <p class="tk-hero-desc">${escHtml(unit.description_vi || unit.source || '')}</p>
          <div class="tk-hero-ctas">
            <button type="button" class="btn btn-dark-cta" data-start-mode="flashcard">▶ Học Flashcard ngay</button>
            <button type="button" class="btn btn-dark-ghost" data-start-mode="handsfree">🎧 Nghe rảnh tay</button>
          </div>
        </section>

        <!-- Đường thuộc từ (.vm) -->
        <section class="vm-card">
          <div class="vm-title">
            <h3>🛣️ Đường thuộc từ (Mastery Path)</h3>
            <span class="chip teal">${learnedInUnit}/${words.length} vào SRS</span>
          </div>

          <div class="vm-step">
            <div class="vm-num ${fcDoneCount >= words.length && words.length > 0 ? 'done' : ''}">1</div>
            <div class="vm-body">
              <h4>Flashcard làm quen (${fcDoneCount}/${words.length})</h4>
              <p>Lật thẻ xem nghĩa, phát âm chuẩn IPA UK/US và câu ví dụ thực tế.</p>
              <button type="button" class="btn btn-soft btn-sm" data-start-mode="flashcard">🃏 Mở Flashcard</button>
            </div>
          </div>

          <div class="vm-step">
            <div class="vm-num ${prac2DoneCount >= words.length && words.length > 0 ? 'done' : ''}">2</div>
            <div class="vm-body">
              <h4>Luyện ít nhất 2 trong 3 chế độ (${prac2DoneCount}/${words.length})</h4>
              <p>Vượt qua Trắc nghiệm, Nghe hoặc Gõ từ để chứng minh bạn đã nhớ sâu.</p>
              <div class="vm-modes">
                <button type="button" class="btn btn-outline btn-sm" data-start-mode="quiz">✅ Trắc nghiệm</button>
                <button type="button" class="btn btn-outline btn-sm" data-start-mode="listen">🎧 Nghe chọn từ</button>
                <button type="button" class="btn btn-outline btn-sm" data-start-mode="typing">⌨️ Gõ từ</button>
              </div>
            </div>
          </div>

          <div class="vm-step">
            <div class="vm-num ${learnedInUnit >= words.length && words.length > 0 ? 'done' : ''}">3</div>
            <div class="vm-body">
              <h4>Đã thuộc → Tự vào lịch Ôn tập 1–3–7–14–30 ngày</h4>
              <p>Hệ thống SRS tự tính ngày ôn tiếp theo và gửi thông báo về điện thoại.</p>
            </div>
          </div>
        </section>

        <!-- Luyện thêm -->
        <section class="vm-card">
          <div class="vm-title">
            <h3>⚡ Luyện thêm (Đủ 8 chế độ NavsEnglish)</h3>
          </div>
          <div class="more-grid">
            <button type="button" class="mode-tile" data-start-mode="fill">
              <span>✏️</span><div><strong>Điền vào câu</strong><small>Ngữ cảnh thực tế</small></div>
            </button>
            <button type="button" class="mode-tile" data-start-mode="sprint">
              <span>⏱️</span><div><strong>Phản xạ 60 giây</strong><small>Đua tốc độ ghi nhớ</small></div>
            </button>
            <button type="button" class="mode-tile" data-start-mode="table">
              <span>📋</span><div><strong>Bảng từ tự kiểm</strong><small>Ẩn/hiện nghĩa nhanh</small></div>
            </button>
            <button type="button" class="mode-tile" data-start-mode="context">
              <span>📖</span><div><strong>Đoạn văn &amp; Dictation</strong><small>Nghe đọc theo bài</small></div>
            </button>
            <button type="button" class="mode-tile" data-start-mode="unlearned">
              <span>🎯</span><div><strong>Ôn từ chưa thuộc</strong><small>Tập trung từ yếu</small></div>
            </button>
            <button type="button" class="mode-tile" id="btn-add-custom-word">
              <span>➕</span><div><strong>Thêm từ mới</strong><small>Lưu vào Sổ từ cá nhân</small></div>
            </button>
          </div>
        </section>
      </div>

      <!-- RIGHT COLUMN (~56%) Sticky Word Table (.sd-wordlist) -->
      <section class="sd-wordlist">
        <div class="sd-wl-head">
          <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:180px">
            <input type="search" id="wl-search" class="input" style="padding:7px 11px;font-size:13.5px" placeholder="Tìm từ trong bộ này..." value="${escHtml(vocabState.search || '')}" />
          </div>
          <div class="sd-wl-filters">
            <button type="button" class="pill-filter ${filterMode === 'all' ? 'active' : ''}" data-wl-filter="all">Tất cả (${words.length})</button>
            <button type="button" class="pill-filter ${filterMode === 'unlearned' ? 'active' : ''}" data-wl-filter="unlearned">Chưa thuộc (${words.length - learnedInUnit})</button>
            <button type="button" class="pill-filter ${filterMode === 'learned' ? 'active' : ''}" data-wl-filter="learned">Đã thuộc (${learnedInUnit})</button>
          </div>
        </div>

        <div class="sd-wl-scroll">
          ${filteredWords.length === 0 ? `
            <div style="padding:36px 20px;text-align:center;color:var(--hsk-text-muted)">
              ${unit.isCustomUnit && words.length === 0
                ? 'Sổ từ cá nhân đang trống. Bấm <strong>➕ Thêm từ mới</strong> để lưu từ tiếng Anh của riêng bạn!'
                : 'Không tìm thấy từ nào khớp bộ lọc hiện tại.'}
            </div>
          ` : `
            <table class="wl-table">
              <thead>
                <tr>
                  <th style="width:27%">Từ vựng</th>
                  <th style="width:11%">Loại</th>
                  <th style="width:48%">Nghĩa &amp; ví dụ</th>
                  <th style="width:14%">Thuộc</th>
                </tr>
              </thead>
              <tbody>
                ${filteredWords.map((w) => {
                  const p = wp[w.id];
                  const learned = isWordLearned(p);
                  const pc = practiceCount(p);
                  const expanded = vocabState.expandedWordId === w.id;
                  return `
                    <tr>
                      <td>
                        <div class="wl-word">${escHtml(w.word)}</div>
                        <div class="wl-ipa">${escHtml(w.ipa_uk || w.ipa_us || '')}</div>
                        <div class="wl-audio-row">
                          <button type="button" class="icon-btn audio-btn" data-speak="${escHtml(w.word)}" title="Nghe chuẩn">🔊</button>
                          <button type="button" class="icon-btn audio-btn" data-speak-slow="${escHtml(w.word)}" title="Nghe chậm">🐢</button>
                        </div>
                      </td>
                      <td><span class="chip">${escHtml(w.pos || 'n.')}</span></td>
                      <td>
                        <div class="wl-meaning">${escHtml(w.meaning_vi)}</div>
                        ${w.example_en ? `<div class="wl-ex">${escHtml(w.example_en)}</div>` : ''}
                        ${w.example_vi ? `<div class="wl-ex-vi">${escHtml(w.example_vi)}</div>` : ''}
                        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">
                          <button type="button" class="btn btn-outline btn-xs" data-toggle-detail="${escHtml(w.id)}">Chi tiết ${expanded ? '▴' : '▾'}</button>
                          ${w.example_en ? `<button type="button" class="btn btn-soft btn-xs" data-speak="${escHtml(w.example_en)}">🔊 Nghe câu</button>` : ''}
                          ${w.isCustom ? `<button type="button" class="btn btn-danger btn-xs" data-del-custom="${escHtml(w.id)}">🗑️ Xóa</button>` : ''}
                        </div>
                        ${expanded ? `
                          <div class="wl-detail-box">
                            ${w.definition_en ? `<div><strong>Định nghĩa EN:</strong> ${escHtml(w.definition_en)}</div>` : ''}
                            ${w.ipa_us && w.ipa_us !== w.ipa_uk ? `<div><strong>IPA US:</strong> ${escHtml(w.ipa_us)}</div>` : ''}
                            ${(w.collocations && w.collocations.length) ? `<div><strong>Cụm từ hay gặp:</strong> ${escHtml(w.collocations.join(' • '))}</div>` : ''}
                            ${(w.synonyms && w.synonyms.length) ? `<div><strong>Đồng nghĩa:</strong> ${escHtml(w.synonyms.join(', '))}</div>` : ''}
                            ${(w.word_family && w.word_family.length) ? `<div><strong>Họ từ:</strong> ${escHtml(w.word_family.join(', '))}</div>` : ''}
                            ${w.usage_note_vi ? `<div><strong>💡 Mẹo ghi nhớ:</strong> ${escHtml(w.usage_note_vi)}</div>` : ''}
                            <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
                              <button type="button" class="btn btn-emerald btn-xs" data-enroll-word="${escHtml(w.id)}">✓ Đưa thẳng vào lịch ôn SRS</button>
                            </div>
                          </div>
                        ` : ''}
                      </td>
                      <td>
                        <span class="wl-status-badge ${learned ? 'ok' : 'prog'}" title="Flashcard + 2/3 chế độ luyện">
                          ${learned ? '✓ Thuộc' : `${pc}/3`}
                        </span>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          `}
        </div>
      </section>
    </div>
  `;

  // Bind navigation & filters
  container.querySelector('#btn-back-folder')?.addEventListener('click', () => {
    vocabState.view = 'folder';
    renderVocab(container, ctx);
  });
  container.querySelector('#btn-prev-unit')?.addEventListener('click', () => {
    if (unitIdx > 0) {
      vocabState.selectedUnitId = units[unitIdx - 1].id;
      vocabState.expandedWordId = null;
      renderVocab(container, ctx);
    }
  });
  container.querySelector('#btn-next-unit')?.addEventListener('click', () => {
    if (unitIdx < units.length - 1) {
      vocabState.selectedUnitId = units[unitIdx + 1].id;
      vocabState.expandedWordId = null;
      renderVocab(container, ctx);
    }
  });
  container.querySelector('#sel-unit-jump')?.addEventListener('change', (e) => {
    vocabState.selectedUnitId = e.target.value;
    vocabState.expandedWordId = null;
    renderVocab(container, ctx);
  });

  const searchInput = container.querySelector('#wl-search');
  searchInput?.addEventListener('input', (e) => {
    vocabState.search = e.target.value;
    const pos = e.target.selectionStart;
    renderVocab(container, ctx);
    const nextInp = container.querySelector('#wl-search');
    if (nextInp) {
      nextInp.focus();
      try { nextInp.setSelectionRange(pos, pos); } catch { /* ignore */ }
    }
  });

  container.querySelectorAll('[data-wl-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      vocabState.filter = btn.dataset.wlFilter;
      renderVocab(container, ctx);
    });
  });

  container.querySelectorAll('[data-speak]').forEach((btn) => {
    btn.addEventListener('click', () => speakEnglish(btn.dataset.speak, { slow: false }));
  });
  container.querySelectorAll('[data-speak-slow]').forEach((btn) => {
    btn.addEventListener('click', () => speakEnglish(btn.dataset.speakSlow, { slow: true }));
  });
  container.querySelectorAll('[data-toggle-detail]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleDetail;
      vocabState.expandedWordId = vocabState.expandedWordId === id ? null : id;
      renderVocab(container, ctx);
    });
  });

  container.querySelectorAll('[data-enroll-word]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api.recordVocabMode(btn.dataset.enrollWord, 'enroll');
        await refreshState();
        showToast('Đã đưa từ vào lịch ôn SRS (1–3–7–14–30 ngày)!', 'ok');
        renderVocab(container, ctx);
      } catch (err) {
        showToast(err.message, 'err');
      }
    });
  });

  container.querySelectorAll('[data-del-custom]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Xóa từ này khỏi Sổ từ cá nhân?')) return;
      try {
        await api.deleteCustomWord(btn.dataset.delCustom);
        await refreshCurriculum();
        await refreshState();
        showToast('Đã xóa từ khỏi Sổ từ cá nhân.', 'ok');
        renderVocab(container, ctx);
      } catch (err) {
        showToast(err.message, 'err');
      }
    });
  });

  container.querySelectorAll('[data-start-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.startMode;
      if (words.length === 0) {
        showToast('Bộ từ hiện tại đang trống. Hãy thêm từ trước khi luyện tập!', 'err');
        return;
      }
      vocabState.mode = mode;
      renderVocab(container, ctx);
    });
  });

  container.querySelector('#btn-add-custom-word')?.addEventListener('click', () => {
    ctx.openAddWordModal(async () => {
      await refreshCurriculum();
      await refreshState();
      vocabState.selectedUnitId = isKo ? 'custom_personal_ko' : 'custom_personal';
      renderVocab(container, ctx);
    });
  });
}

function renderFolderGrid(container, units, state, vocabState, isKo, rerender) {
  const wp = state.wordProgress || {};
  container.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px">
      <div>
        <h2 style="margin:0;font-size:22px;font-weight:800">${isKo ? '🇰🇷 Thư mục Từ vựng Tiếng Hàn (TOPIK I • Sejong 1–2)' : '🇬🇧 Thư mục EVU Elementary (A1–A2)'}</h2>
        <div style="font-size:13.5px;color:var(--hsk-text-muted)">${isKo ? '150 từ vựng cốt lõi tiếng Hàn có phiên âm đọc & phát âm chuẩn Hàn Quốc • Đủ 8 chế độ học' : 'Cambridge English Vocabulary in Use • Chọn bộ từ để học 8 chế độ chuẩn NavsEnglish'}</div>
      </div>
      <span class="chip teal">${units.length} bộ từ</span>
    </div>
    <div class="folder-grid">
      ${units.map((u, idx) => {
        const ws = u.words || [];
        const learned = ws.filter((w) => isWordLearned(wp[w.id])).length;
        const pct = ws.length ? Math.round((learned / ws.length) * 100) : 0;
        return `
          <div class="unit-card" data-pick-unit="${escHtml(u.id)}">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="chip ${u.isCustomUnit ? 'amber' : 'teal'}">Bộ ${idx + 1} · ${escHtml(u.cefr || 'A1')}</span>
              <span style="font-size:12.5px;font-weight:700;color:var(--hsk-text-muted)">${learned}/${ws.length} từ</span>
            </div>
            <div style="font-size:16.5px;font-weight:800">${escHtml(u.title_en)}</div>
            <div style="font-size:13.5px;font-weight:600;color:var(--hsk-primary-hover)">${escHtml(u.title_vi)}</div>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          </div>
        `;
      }).join('')}
    </div>
  `;
  container.querySelectorAll('[data-pick-unit]').forEach((card) => {
    card.addEventListener('click', () => {
      vocabState.selectedUnitId = card.dataset.pickUnit;
      vocabState.view = 'detail';
      vocabState.mode = null;
      rerender();
    });
  });
}

// =====================================================================
// ALL 8 INTERACTIVE STUDY MODES
// =====================================================================
function renderStudyMode(container, unit, allWords, vocabState, ctx) {
  const mode = vocabState.mode;
  const wp = ctx.state.wordProgress || {};
  let deck = [...(unit.words || [])];

  if (mode === 'unlearned') {
    const unl = deck.filter((w) => !isWordLearned(wp[w.id]));
    if (unl.length === 0) {
      showToast('Tuyệt vời! Bạn đã thuộc tất cả các từ trong bộ này!', 'ok');
      vocabState.mode = null;
      renderVocab(container, ctx);
      return;
    }
    deck = unl;
  }

  const exitMode = async () => {
    cleanupVocabTimers();
    vocabState.mode = null;
    await ctx.refreshState();
    renderVocab(container, ctx);
  };

  if (mode === 'flashcard' || mode === 'unlearned') {
    runFlashcardMode(container, unit, deck, mode === 'unlearned' ? 'Ôn từ chưa thuộc' : 'Flashcard', exitMode, ctx);
  } else if (mode === 'handsfree') {
    runHandsFreeMode(container, unit, deck, exitMode);
  } else if (mode === 'quiz' || mode === 'listen') {
    runQuizOrListenMode(container, unit, deck, allWords, mode, exitMode, ctx);
  } else if (mode === 'typing' || mode === 'fill') {
    runTypingOrFillMode(container, unit, deck, mode, exitMode, ctx);
  } else if (mode === 'sprint') {
    runSprint60Mode(container, unit, deck, allWords, exitMode, ctx);
  } else if (mode === 'table') {
    runSelfTestTableMode(container, unit, deck, exitMode);
  } else if (mode === 'context') {
    runContextDictationMode(container, unit, exitMode);
  } else {
    exitMode();
  }
}

function runFlashcardMode(container, unit, deck, title, onExit, ctx) {
  let idx = 0;
  let flipped = false;

  const draw = () => {
    const w = deck[idx];
    container.innerHTML = `
      <div class="session-box">
        <div class="session-top">
          <div>
            <strong>🃏 ${escHtml(title)} — ${escHtml(unit.title_en)}</strong>
            <div style="font-size:12.5px;color:var(--hsk-text-muted)">Thẻ ${idx + 1} / ${deck.length} • Phím Space để lật, ←/→ để chuyển</div>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="fc-exit">✕ Thoát</button>
        </div>

        <div class="progress-track" style="margin-bottom:16px">
          <div class="progress-fill" style="width:${Math.round(((idx + 1) / deck.length) * 100)}%"></div>
        </div>

        <div class="flashcard-stage ${flipped ? 'flipped' : ''}" id="fc-stage">
          ${!flipped ? `
            <span class="chip teal" style="margin-bottom:12px">${escHtml(w.pos || 'n.')} • ${escHtml(w.cefr || 'A1')}</span>
            <div class="fc-word">${escHtml(w.word)}</div>
            <div class="fc-ipa">${escHtml(w.ipa_uk || w.ipa_us || '')}</div>
            <div style="display:flex;gap:8px;margin-top:6px">
              <button type="button" class="btn btn-soft btn-sm" id="fc-say">🔊 Phát âm</button>
              <button type="button" class="btn btn-outline btn-sm" id="fc-say-slow">🐢 Chậm</button>
            </div>
            <div class="fc-hint">Chạm vào thẻ hoặc nhấn Space để xem nghĩa tiếng Việt</div>
          ` : `
            <div class="fc-meaning">${escHtml(w.meaning_vi)}</div>
            <div style="font-size:15px;font-weight:700;color:var(--hsk-text-muted);margin-bottom:10px">${escHtml(w.word)} ${escHtml(w.ipa_uk || '')}</div>
            ${w.example_en ? `<div class="fc-example">“${escHtml(w.example_en)}”</div>` : ''}
            ${w.example_vi ? `<div style="font-size:13.5px;color:var(--hsk-text-muted);margin-top:4px">${escHtml(w.example_vi)}</div>` : ''}
            ${w.usage_note_vi ? `<div class="wl-detail-box" style="margin-top:12px;text-align:left;max-width:540px">💡 ${escHtml(w.usage_note_vi)}</div>` : ''}
          `}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:18px;flex-wrap:wrap">
          <button type="button" class="btn btn-outline" id="fc-prev" ${idx === 0 ? 'disabled' : ''}>← Trước</button>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-soft" id="fc-flip">🔄 Lật thẻ</button>
            <button type="button" class="btn btn-primary" id="fc-next">
              ${idx === deck.length - 1 ? '✓ Hoàn thành bộ Flashcard' : 'Đã xem & Tiếp →'}
            </button>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#fc-exit').addEventListener('click', onExit);
    container.querySelector('#fc-stage').addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      flipped = !flipped;
      draw();
    });
    container.querySelector('#fc-flip').addEventListener('click', () => { flipped = !flipped; draw(); });
    container.querySelector('#fc-say')?.addEventListener('click', (e) => { e.stopPropagation(); speakEnglish(w.word); });
    container.querySelector('#fc-say-slow')?.addEventListener('click', (e) => { e.stopPropagation(); speakEnglish(w.word, { slow: true }); });
    container.querySelector('#fc-prev').addEventListener('click', () => {
      if (idx > 0) { idx -= 1; flipped = false; draw(); }
    });
    container.querySelector('#fc-next').addEventListener('click', async () => {
      try {
        await api.recordVocabMode(w.id, 'flashcard');
      } catch { /* ignore */ }
      if (idx < deck.length - 1) {
        idx += 1;
        flipped = false;
        draw();
        speakEnglish(deck[idx].word);
      } else {
        showToast('Hoàn thành bước ① Flashcard! Hãy luyện 2/3 chế độ để vào lịch SRS.', 'ok');
        await onExit();
      }
    });
  };

  const onKey = (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.code === 'Space') { e.preventDefault(); flipped = !flipped; draw(); }
    else if (e.code === 'ArrowRight') { container.querySelector('#fc-next')?.click(); }
    else if (e.code === 'ArrowLeft') { container.querySelector('#fc-prev')?.click(); }
  };
  window.addEventListener('keydown', onKey);
  activeCleanup = () => window.removeEventListener('keydown', onKey);
  draw();
  speakEnglish(deck[0].word);
}

function runHandsFreeMode(container, unit, deck, onExit) {
  let idx = 0;
  let playing = true;
  let timer = null;

  const stopAll = () => {
    playing = false;
    clearTimeout(timer);
    stopSpeech();
  };
  activeCleanup = stopAll;

  const playCurrent = () => {
    if (!playing) return;
    const w = deck[idx];
    draw();
    speakEnglish(w.word, {
      onEnd: () => {
        if (!playing) return;
        timer = setTimeout(() => {
          if (!playing) return;
          const finishWord = () => {
            if (!playing) return;
            timer = setTimeout(() => {
              if (!playing) return;
              idx = (idx + 1) % deck.length;
              playCurrent();
            }, 1400);
          };
          if (w.example_en) speakEnglish(w.example_en, { onEnd: finishWord });
          else finishWord();
        }, 700);
      }
    });
  };

  const draw = () => {
    const w = deck[idx];
    container.innerHTML = `
      <div class="session-box" style="text-align:center">
        <div class="session-top">
          <strong>🎧 Nghe rảnh tay — ${escHtml(unit.title_en)}</strong>
          <button type="button" class="btn btn-outline btn-sm" id="hf-exit">✕ Dừng &amp; Thoát</button>
        </div>
        <div class="chip teal" style="margin-bottom:14px">Từ ${idx + 1} / ${deck.length} • ${playing ? 'Đang phát tự động' : 'Đang tạm dừng'}</div>
        <div class="fc-word">${escHtml(w.word)}</div>
        <div class="fc-ipa">${escHtml(w.ipa_uk || w.ipa_us || '')}</div>
        <div class="fc-meaning" style="font-size:21px">${escHtml(w.meaning_vi)}</div>
        ${w.example_en ? `<div class="fc-example" style="margin:10px auto">“${escHtml(w.example_en)}”</div>` : ''}
        <div style="display:flex;justify-content:center;gap:10px;margin-top:22px">
          <button type="button" class="btn btn-outline" id="hf-prev">← Trước</button>
          <button type="button" class="btn btn-primary" id="hf-toggle">${playing ? '⏸ Tạm dừng' : '▶ Tiếp tục'}</button>
          <button type="button" class="btn btn-outline" id="hf-next">Tiếp →</button>
        </div>
      </div>
    `;
    container.querySelector('#hf-exit').addEventListener('click', onExit);
    container.querySelector('#hf-toggle').addEventListener('click', () => {
      if (playing) { stopAll(); draw(); }
      else { playing = true; playCurrent(); }
    });
    container.querySelector('#hf-prev').addEventListener('click', () => {
      clearTimeout(timer); stopSpeech();
      idx = (idx - 1 + deck.length) % deck.length;
      if (playing) playCurrent(); else draw();
    });
    container.querySelector('#hf-next').addEventListener('click', () => {
      clearTimeout(timer); stopSpeech();
      idx = (idx + 1) % deck.length;
      if (playing) playCurrent(); else draw();
    });
  };

  playCurrent();
}

function runQuizOrListenMode(container, unit, deck, allWords, mode, onExit, ctx) {
  const isListen = mode === 'listen';
  const queue = shuffle(deck);
  let idx = 0;
  let score = 0;
  let answered = false;
  let options = [];

  const buildOptions = (target) => {
    const pool = shuffle(allWords.filter((w) => w.id !== target.id && w.meaning_vi !== target.meaning_vi));
    const distractors = pool.slice(0, 3);
    return shuffle([target, ...distractors]);
  };

  const draw = () => {
    if (idx >= queue.length) {
      container.innerHTML = `
        <div class="session-box" style="text-align:center">
          <h2>🎉 Hoàn thành ${isListen ? 'Nghe chọn từ' : 'Trắc nghiệm'}!</h2>
          <p style="font-size:18px;font-weight:800;color:var(--hsk-primary-hover)">Điểm số: ${score} / ${queue.length}</p>
          <p style="color:var(--hsk-text-muted)">Các từ trả lời đúng đã được ghi nhận vào Đường thuộc từ &amp; lịch ôn SRS.</p>
          <button type="button" class="btn btn-primary" id="qz-done">Quay lại bộ từ</button>
        </div>
      `;
      container.querySelector('#qz-done').addEventListener('click', onExit);
      return;
    }

    const target = queue[idx];
    if (!answered) options = buildOptions(target);

    container.innerHTML = `
      <div class="session-box">
        <div class="session-top">
          <strong>${isListen ? '🎧 Nghe chọn từ' : '✅ Trắc nghiệm'} — ${escHtml(unit.title_en)}</strong>
          <button type="button" class="btn btn-outline btn-sm" id="qz-exit">✕ Thoát</button>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:13px;color:var(--hsk-text-muted);margin-bottom:8px">
          <span>Câu ${idx + 1}/${queue.length}</span><span>Đúng: ${score}</span>
        </div>
        <div class="progress-track" style="margin-bottom:18px">
          <div class="progress-fill" style="width:${Math.round((idx / queue.length) * 100)}%"></div>
        </div>

        <div style="text-align:center;padding:18px 10px">
          ${isListen ? `
            <p style="margin:0 0 12px;color:var(--hsk-text-muted)">Nghe phát âm và chọn đúng từ tiếng Anh:</p>
            <div style="display:flex;justify-content:center;gap:10px">
              <button type="button" class="btn btn-primary" id="qz-play">🔊 Nghe lại</button>
              <button type="button" class="btn btn-outline" id="qz-play-slow">🐢 Nghe chậm</button>
            </div>
          ` : `
            <div class="fc-word" style="font-size:32px">${escHtml(target.word)}</div>
            <div class="fc-ipa">${escHtml(target.ipa_uk || '')} <button type="button" class="icon-btn" id="qz-play" style="margin-left:6px">🔊</button></div>
            <p style="color:var(--hsk-text-muted);margin:0">Chọn nghĩa tiếng Việt đúng nhất:</p>
          `}
        </div>

        <div class="mcq-grid">
          ${options.map((opt, i) => `
            <button type="button" class="mcq-opt" data-opt-idx="${i}">
              ${isListen ? `<strong>${escHtml(opt.word)}</strong> <small style="color:var(--hsk-text-muted)">(${escHtml(opt.meaning_vi)})</small>` : escHtml(opt.meaning_vi)}
            </button>
          `).join('')}
        </div>
        <div id="qz-feedback" style="margin-top:14px"></div>
      </div>
    `;

    container.querySelector('#qz-exit').addEventListener('click', onExit);
    container.querySelector('#qz-play')?.addEventListener('click', () => speakEnglish(target.word));
    container.querySelector('#qz-play-slow')?.addEventListener('click', () => speakEnglish(target.word, { slow: true }));

    container.querySelectorAll('[data-opt-idx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (answered) return;
        answered = true;
        const picked = options[Number(btn.dataset.optIdx)];
        const isRight = picked.id === target.id;
        container.querySelectorAll('[data-opt-idx]').forEach((b, i) => {
          b.disabled = true;
          if (options[i].id === target.id) b.classList.add('correct');
          else if (b === btn && !isRight) b.classList.add('wrong');
        });
        if (isRight) {
          score += 1;
          try {
            const res = await api.recordVocabMode(target.id, isListen ? 'listen' : 'quiz');
            if (res.newlyLearned) showToast(`🎉 Đã thuộc "${target.word}" → tự vào lịch ôn SRS!`, 'ok');
          } catch { /* ignore */ }
        }
        const fb = container.querySelector('#qz-feedback');
        fb.innerHTML = `
          <div class="ex-feedback ${isRight ? 'ok' : 'bad'}">
            ${isRight ? '✅ Chính xác!' : `❌ Chưa đúng. Đáp án là <strong>${escHtml(target.word)}</strong> (${escHtml(target.meaning_vi)}).`}
          </div>
          <div style="text-align:right;margin-top:10px">
            <button type="button" class="btn btn-primary btn-sm" id="qz-next">Câu tiếp →</button>
          </div>
        `;
        fb.querySelector('#qz-next').addEventListener('click', () => {
          idx += 1;
          answered = false;
          draw();
        });
      });
    });

    if (isListen) speakEnglish(target.word);
  };

  draw();
}

function runTypingOrFillMode(container, unit, deck, mode, onExit, ctx) {
  const isFill = mode === 'fill';
  const isKo = ctx.activeLang === 'ko';
  const queue = shuffle(deck);
  let idx = 0;
  let score = 0;

  const makeBlankSentence = (w) => {
    if (!w.example_en) return `Nghĩa: "${w.meaning_vi}" → Gõ từ tương ứng: ___`;
    const escaped = w.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const isAscii = /^[a-z0-9\s'-]+$/i.test(w.word);
    const re = isAscii ? new RegExp(`\\b${escaped}\\b`, 'i') : new RegExp(escaped, 'i');
    return re.test(w.example_en) ? w.example_en.replace(re, '______') : `${w.example_en} (Từ cần điền: ______)`;
  };

  const draw = () => {
    if (idx >= queue.length) {
      container.innerHTML = `
        <div class="session-box" style="text-align:center">
          <h2>🎉 Hoàn thành ${isFill ? 'Điền vào câu' : 'Gõ từ chính tả'}!</h2>
          <p style="font-size:18px;font-weight:800;color:var(--hsk-primary-hover)">Chính xác: ${score} / ${queue.length}</p>
          <button type="button" class="btn btn-primary" id="tp-done">Quay lại bộ từ</button>
        </div>
      `;
      container.querySelector('#tp-done').addEventListener('click', onExit);
      return;
    }

    const w = queue[idx];
    container.innerHTML = `
      <div class="session-box">
        <div class="session-top">
          <strong>${isFill ? '✏️ Điền vào câu' : '⌨️ Gõ từ'} — ${escHtml(unit.title_en)}</strong>
          <button type="button" class="btn btn-outline btn-sm" id="tp-exit">✕ Thoát</button>
        </div>
        <div style="font-size:13px;color:var(--hsk-text-muted);margin-bottom:12px">Từ ${idx + 1}/${queue.length} • Đúng: ${score}</div>

        <div class="card" style="background:var(--hsk-primary-soft);border-color:#CCFBF1;margin-bottom:14px">
          <div style="font-size:18px;font-weight:800;color:#0F766E;margin-bottom:6px">${escHtml(w.meaning_vi)}</div>
          ${isFill
            ? `<div style="font-size:15.5px;font-weight:600">${escHtml(makeBlankSentence(w))}</div>
               ${w.example_vi ? `<div style="font-size:13px;color:var(--hsk-text-muted);margin-top:4px">${escHtml(w.example_vi)}</div>` : ''}`
            : `<div style="font-size:13.5px;color:var(--hsk-text-muted)">Loại từ: <strong>${escHtml(w.pos)}</strong> • Gợi ý chữ đầu: <strong>${escHtml(w.word.slice(0, 1))}...</strong> (${w.word.length} ký tự)</div>`
          }
          <button type="button" class="btn btn-outline btn-xs" id="tp-say" style="margin-top:10px">🔊 Nghe gợi ý phát âm</button>
        </div>

        <form id="tp-form" style="display:flex;gap:8px">
          <input id="tp-input" class="input" type="text" autocomplete="off" spellcheck="false" placeholder="${isKo ? 'Nhập từ tiếng Hàn (Hangul)...' : 'Nhập từ tiếng Anh...'}" autofocus />
          <button type="submit" class="btn btn-primary">Kiểm tra</button>
        </form>
        <div id="tp-fb"></div>
      </div>
    `;

    container.querySelector('#tp-exit').addEventListener('click', onExit);
    container.querySelector('#tp-say').addEventListener('click', () => speakEnglish(w.word));
    const inp = container.querySelector('#tp-input');
    inp.focus();

    let checked = false;
    container.querySelector('#tp-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (checked) {
        idx += 1;
        draw();
        return;
      }
      checked = true;
      const isRight = normalizeAnswer(inp.value) === normalizeAnswer(w.word);
      if (isRight) {
        score += 1;
        try {
          const res = await api.recordVocabMode(w.id, 'typing');
          if (res.newlyLearned) showToast(`🎉 Đã thuộc "${w.word}" → tự vào lịch ôn SRS!`, 'ok');
        } catch { /* ignore */ }
      }
      speakEnglish(w.word);
      container.querySelector('#tp-fb').innerHTML = `
        <div class="ex-feedback ${isRight ? 'ok' : 'bad'}">
          ${isRight ? '✅ Chuẩn chính tả!' : `❌ Đáp án đúng: <strong>${escHtml(w.word)}</strong> ${escHtml(w.ipa_uk || '')}`}
        </div>
        <div style="text-align:right;margin-top:10px">
          <button type="button" class="btn btn-primary btn-sm" id="tp-next">Từ tiếp theo (Enter) →</button>
        </div>
      `;
      container.querySelector('#tp-next').addEventListener('click', () => { idx += 1; draw(); });
    });
  };

  draw();
}

function runSprint60Mode(container, unit, deck, allWords, onExit, ctx) {
  let timeLeft = 60;
  let score = 0;
  let streak = 0;
  let finished = false;
  let timerId = null;

  const stopTimer = () => {
    if (timerId) { clearInterval(timerId); timerId = null; }
  };
  activeCleanup = stopTimer;

  const nextQuestion = () => {
    if (finished) return;
    const target = deck[Math.floor(Math.random() * deck.length)];
    const pool = shuffle(allWords.filter((w) => w.id !== target.id && w.meaning_vi !== target.meaning_vi)).slice(0, 3);
    const opts = shuffle([target, ...pool]);

    container.innerHTML = `
      <div class="session-box">
        <div class="session-top">
          <strong>⏱️ Phản xạ 60 giây — ${escHtml(unit.title_en)}</strong>
          <button type="button" class="btn btn-outline btn-sm" id="sp-exit">✕ Thoát</button>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
          <span class="chip ${timeLeft <= 10 ? 'danger' : 'amber'}" id="sp-timer">⏱️ ${timeLeft}s</span>
          <span class="chip emerald">Điểm: ${score} • Combo: ${streak}🔥</span>
        </div>
        <div style="text-align:center;padding:16px 0">
          <div class="fc-word" style="font-size:32px">${escHtml(target.word)}</div>
          <div class="fc-ipa">${escHtml(target.ipa_uk || '')}</div>
        </div>
        <div class="mcq-grid">
          ${opts.map((o, i) => `<button type="button" class="mcq-opt" data-sp-opt="${i}">${escHtml(o.meaning_vi)}</button>`).join('')}
        </div>
      </div>
    `;
    container.querySelector('#sp-exit').addEventListener('click', onExit);
    container.querySelectorAll('[data-sp-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = opts[Number(btn.dataset.spOpt)];
        if (picked.id === target.id) {
          score += 1;
          streak += 1;
          api.recordVocabMode(target.id, 'quiz').catch(() => {});
        } else {
          streak = 0;
        }
        nextQuestion();
      });
    });
  };

  timerId = setInterval(() => {
    timeLeft -= 1;
    const el = container.querySelector('#sp-timer');
    if (el) el.textContent = `⏱️ ${timeLeft}s`;
    if (timeLeft <= 0) {
      stopTimer();
      finished = true;
      container.innerHTML = `
        <div class="session-box" style="text-align:center">
          <h2>🏁 Hết giờ 60 giây!</h2>
          <p style="font-size:24px;font-weight:800;color:var(--hsk-primary-hover)">Bạn trả lời đúng ${score} từ!</p>
          <div style="display:flex;justify-content:center;gap:10px;margin-top:16px">
            <button type="button" class="btn btn-primary" id="sp-retry">Chơi lại</button>
            <button type="button" class="btn btn-outline" id="sp-back">Quay lại bộ từ</button>
          </div>
        </div>
      `;
      container.querySelector('#sp-retry').addEventListener('click', () => runSprint60Mode(container, unit, deck, allWords, onExit, ctx));
      container.querySelector('#sp-back').addEventListener('click', onExit);
    }
  }, 1000);

  nextQuestion();
}

function runSelfTestTableMode(container, unit, deck, onExit) {
  let hideMeaning = true;
  let hideWord = false;
  const revealed = new Set();

  const draw = () => {
    container.innerHTML = `
      <div class="session-box" style="max-width:960px">
        <div class="session-top">
          <strong>📋 Bảng từ tự kiểm — ${escHtml(unit.title_en)}</strong>
          <button type="button" class="btn btn-outline btn-sm" id="tbl-exit">✕ Thoát</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
          <button type="button" class="btn ${hideMeaning ? 'btn-primary' : 'btn-outline'} btn-sm" id="tbl-hide-vi">${hideMeaning ? '🙈 Đang che nghĩa VI' : '👁️ Hiện nghĩa VI'}</button>
          <button type="button" class="btn ${hideWord ? 'btn-primary' : 'btn-outline'} btn-sm" id="tbl-hide-en">${hideWord ? '🙈 Đang che từ EN' : '👁️ Hiện từ EN'}</button>
        </div>
        <table class="wl-table">
          <thead><tr><th>Từ tiếng Anh</th><th>IPA</th><th>Nghĩa tiếng Việt</th><th>Kiểm tra</th></tr></thead>
          <tbody>
            ${deck.map((w) => {
              const show = revealed.has(w.id);
              return `
                <tr>
                  <td><strong>${hideWord && !show ? '••••••' : escHtml(w.word)}</strong></td>
                  <td>${escHtml(w.ipa_uk || '')}</td>
                  <td>${hideMeaning && !show ? '<span style="color:var(--hsk-text-muted)">(Chạm "Xem" để mở)</span>' : escHtml(w.meaning_vi)}</td>
                  <td style="display:flex;gap:6px">
                    <button type="button" class="btn btn-soft btn-xs" data-rev="${escHtml(w.id)}">${show ? 'Che' : 'Xem'}</button>
                    <button type="button" class="icon-btn audio-btn" data-say="${escHtml(w.word)}">🔊</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
    container.querySelector('#tbl-exit').addEventListener('click', onExit);
    container.querySelector('#tbl-hide-vi').addEventListener('click', () => { hideMeaning = !hideMeaning; revealed.clear(); draw(); });
    container.querySelector('#tbl-hide-en').addEventListener('click', () => { hideWord = !hideWord; revealed.clear(); draw(); });
    container.querySelectorAll('[data-rev]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.rev;
      if (revealed.has(id)) revealed.delete(id); else revealed.add(id);
      draw();
    }));
    container.querySelectorAll('[data-say]').forEach((b) => b.addEventListener('click', () => speakEnglish(b.dataset.say)));
  };
  draw();
}

function runContextDictationMode(container, unit, onExit) {
  let showVi = false;
  container.innerHTML = `
    <div class="session-box" style="max-width:860px">
      <div class="session-top">
        <strong>📖 Đoạn văn &amp; Dictation — ${escHtml(unit.context_title || unit.title_en)}</strong>
        <button type="button" class="btn btn-outline btn-sm" id="ctx-exit">✕ Thoát</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
        <button type="button" class="btn btn-primary btn-sm" id="ctx-play">🔊 Nghe cả đoạn</button>
        <button type="button" class="btn btn-outline btn-sm" id="ctx-play-slow">🐢 Nghe chậm (Dictation)</button>
        <button type="button" class="btn btn-outline btn-sm" id="ctx-stop">⏹ Dừng đọc</button>
        <button type="button" class="btn btn-soft btn-sm" id="ctx-toggle-vi">🇻🇳 Hiện/Ẩn bản dịch</button>
      </div>
      <div class="card" style="background:#F8FAFC;line-height:1.8;font-size:15.5px;margin-bottom:14px">
        ${escHtml(unit.context_en || '')}
      </div>
      <div id="ctx-vi" class="card hidden" style="background:var(--hsk-primary-soft);border-color:#CCFBF1;margin-bottom:14px">
        <strong>Bản dịch tiếng Việt:</strong><br/>${escHtml(unit.context_vi || '')}
      </div>
      <div class="form-group">
        <label for="ctx-dict-box">✍️ Luyện nghe chép chính tả (Dictation — gõ những gì bạn nghe được):</label>
        <textarea id="ctx-dict-box" class="input" rows="4" placeholder="Bấm 'Nghe chậm' rồi chép lại đoạn văn tại đây..."></textarea>
      </div>
      <button type="button" class="btn btn-emerald btn-sm" id="ctx-grade">Chấm độ chính xác</button>
      <div id="ctx-result" style="margin-top:10px"></div>
    </div>
  `;

  container.querySelector('#ctx-exit').addEventListener('click', onExit);
  container.querySelector('#ctx-play').addEventListener('click', () => speakEnglish(unit.context_en));
  container.querySelector('#ctx-play-slow').addEventListener('click', () => speakEnglish(unit.context_en, { slow: true }));
  container.querySelector('#ctx-stop').addEventListener('click', stopSpeech);
  container.querySelector('#ctx-toggle-vi').addEventListener('click', () => {
    showVi = !showVi;
    container.querySelector('#ctx-vi').classList.toggle('hidden', !showVi);
  });
  container.querySelector('#ctx-grade').addEventListener('click', () => {
    const refWords = normalizeAnswer(unit.context_en || '').replace(/[^\p{L}\p{N}'\s]/gu, '').split(' ').filter(Boolean);
    const userWords = normalizeAnswer(container.querySelector('#ctx-dict-box').value).replace(/[^\p{L}\p{N}'\s]/gu, '').split(' ').filter(Boolean);
    const refSet = new Set(userWords);
    const hits = refWords.filter((w) => refSet.has(w)).length;
    const pct = refWords.length ? Math.round((hits / refWords.length) * 100) : 0;
    container.querySelector('#ctx-result').innerHTML = `
      <div class="ex-feedback ${pct >= 75 ? 'ok' : 'bad'}">
        Độ khớp từ khóa Dictation: <strong>${pct}%</strong> (${hits}/${refWords.length} từ).
      </div>
    `;
  });
}
