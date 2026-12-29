import { api } from './api.js';
import { renderDashboard } from './dashboard.js?v=6';
import { renderGrammar } from './grammar.js?v=6';
import { cleanupReviewTimers, renderReview } from './review.js?v=6';
import { renderSettings } from './settings.js?v=6';
import { configureSpeech, setActiveSpeechLang, stopSpeech } from './speech.js?v=6';
import { escHtml, showToast } from './utils.js';
import { cleanupVocabTimers, renderVocab } from './vocab.js?v=6';

function loadSavedLang() {
  try {
    return localStorage.getItem('ve_active_lang') === 'ko' ? 'ko' : 'en';
  } catch {
    return 'en';
  }
}

const appState = {
  lang: loadSavedLang(),
  route: 'vocab',
  curriculum: null,
  state: null,
  deferredInstallPrompt: null,
  vocabStateByLang: {
    en: { view: 'detail', selectedUnitId: 'evu_01', mode: null, filter: 'all', search: '', expandedWordId: null },
    ko: { view: 'detail', selectedUnitId: 'kr_01', mode: null, filter: 'all', search: '', expandedWordId: null }
  },
  grammarStateByLang: {
    en: { selectedTopicId: null, cefrFilter: 'ALL', tier: 'all' },
    ko: { selectedTopicId: null, cefrFilter: 'ALL', tier: 'all' }
  },
  reviewState: {
    inSession: false,
    sessionMode: 'flashcard',
    filter: 'all'
  }
};

function getAllLanguagesCurriculum() {
  if (!appState.curriculum) return {};
  if (appState.curriculum.languages) return appState.curriculum.languages;
  return { en: appState.curriculum };
}

function getActiveCurriculum() {
  const all = getAllLanguagesCurriculum();
  return all[appState.lang] || all.en || appState.curriculum;
}

function setLanguage(lang) {
  const next = lang === 'ko' ? 'ko' : 'en';
  cleanupVocabTimers();
  cleanupReviewTimers();
  stopSpeech();
  appState.lang = next;
  setActiveSpeechLang(next);
  try { localStorage.setItem('ve_active_lang', next); } catch { /* ignore */ }
  updateLangButtons();
  if (appState.state) {
    renderActiveView();
    showToast(next === 'ko' ? '🇰🇷 Đã chuyển sang chế độ học Tiếng Hàn (TOPIK I)' : '🇬🇧 Đã chuyển sang chế độ học Tiếng Anh (EVU)', 'ok');
  }
}

function updateLangButtons() {
  document.querySelectorAll('.lang-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.lang === appState.lang);
  });
  const vocabLabel = document.getElementById('nav-vocab-label');
  if (vocabLabel) vocabLabel.textContent = appState.lang === 'ko' ? 'Từ vựng Hàn' : 'Từ vựng EVU';
}

// ===== PWA Service Worker, Auto Install Banner & iOS Guide =====
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

function isStandalonePwa() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isIosInAppWebView() {
  return isIosDevice() && /Zalo|FBAN|FBAV|Messenger|Instagram|Line/i.test(navigator.userAgent);
}

function isInstallBannerDismissed() {
  try {
    const ts = Number(localStorage.getItem('ve_install_dismissed_at') || 0);
    return ts > 0 && (Date.now() - ts) < 12 * 3600 * 1000;
  } catch {
    return false;
  }
}

function dismissInstallBanner() {
  try { localStorage.setItem('ve_install_dismissed_at', String(Date.now())); } catch { /* ignore */ }
  document.getElementById('pwa-install-banner')?.classList.add('hidden');
}

function refreshInstallBanner() {
  const banner = document.getElementById('pwa-install-banner');
  if (!banner) return;
  if (isStandalonePwa() || isInstallBannerDismissed()) {
    banner.classList.add('hidden');
    return;
  }
  const canShowNative = Boolean(appState.deferredInstallPrompt);
  const canShowIos = isIosDevice();
  if (!canShowNative && !canShowIos) {
    banner.classList.add('hidden');
    return;
  }
  const sub = document.getElementById('pwa-banner-sub');
  if (sub) {
    sub.textContent = isIosInAppWebView()
      ? 'Mở bằng Safari để thêm ra Màn hình chính iPhone'
      : (canShowNative ? 'Chạm 1 lần để cài ứng dụng lên màn hình chính' : 'Chạm để thêm biểu tượng VietEng ra màn hình chính iPhone');
  }
  banner.classList.remove('hidden');
}

function openIosInstallModal() {
  const root = document.getElementById('modal-root');
  root.classList.remove('hidden');
  root.classList.add('sheet-bottom');
  const inApp = isIosInAppWebView();

  root.innerHTML = `
    <div class="ios-sheet-card">
      <div class="modal-head" style="margin-bottom:8px">
        <div style="display:flex;align-items:center;gap:10px">
          <div class="brand-badge sm">VE</div>
          <h3 style="margin:0;font-size:17px">Thêm VietEng ra Màn hình chính</h3>
        </div>
        <button type="button" class="icon-btn" id="ios-mod-close">✕</button>
      </div>

      ${inApp ? `
        <div class="ex-feedback bad" style="margin-top:6px">
          Bạn đang mở link bên trong trình duyệt của Zalo/Facebook. Apple yêu cầu mở bằng <strong>Safari</strong> mới thêm được ra Màn hình chính.
        </div>
        <div class="ios-step-list">
          <div class="ios-step">
            <div class="ios-step-ico">⋯</div>
            <div><strong>Bước 1:</strong> Bấm nút <strong>⋯</strong> hoặc biểu tượng <strong>Chia sẻ</strong> ở góc màn hình → chọn <strong>Mở bằng Safari</strong>.</div>
          </div>
          <div class="ios-step">
            <div class="ios-step-ico">➕</div>
            <div><strong>Bước 2:</strong> Trong Safari, bấm biểu tượng <strong>Chia sẻ (⬆️)</strong> → chọn <strong>Thêm vào Màn hình chính</strong>.</div>
          </div>
        </div>
      ` : `
        <div style="font-size:13px;color:var(--hsk-text-muted)">
          Do quy định bảo mật của iOS, iPhone không cho web tự cài âm thầm — chỉ cần <strong>2 chạm nhanh</strong> ngay trên Safari bên dưới:
        </div>
        <div class="ios-step-list">
          <div class="ios-step">
            <div class="ios-step-ico">⬆️</div>
            <div><strong>Bước 1:</strong> Chạm biểu tượng <strong>Chia sẻ</strong> (ô vuông mũi tên hướng lên) ngay thanh dưới cùng Safari.</div>
          </div>
          <div class="ios-step">
            <div class="ios-step-ico">➕</div>
            <div><strong>Bước 2:</strong> Kéo xuống chọn <strong>Thêm vào Màn hình chính</strong> (Add to Home Screen) → bấm <strong>Thêm</strong>.</div>
          </div>
        </div>
        <div class="ios-arrow-bounce">↓ Chạm nút Chia sẻ (⬆️) ở đây ↓</div>
      `}

      <button type="button" class="btn btn-primary btn-block" id="ios-mod-ok" style="margin-top:10px">Đã hiểu</button>
    </div>
  `;

  const closeIos = () => {
    root.classList.remove('sheet-bottom');
    closeModal();
  };
  root.querySelector('#ios-mod-close').addEventListener('click', closeIos);
  root.querySelector('#ios-mod-ok').addEventListener('click', closeIos);
  root.addEventListener('click', (e) => { if (e.target === root) closeIos(); }, { once: true });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  appState.deferredInstallPrompt = e;
  refreshInstallBanner();
});

window.addEventListener('appinstalled', () => {
  appState.deferredInstallPrompt = null;
  document.getElementById('pwa-install-banner')?.classList.add('hidden');
  showToast('🎉 Đã thêm VietEng Studio ra Màn hình chính!', 'ok');
});

async function triggerInstallPwa() {
  if (appState.deferredInstallPrompt) {
    appState.deferredInstallPrompt.prompt();
    const choice = await appState.deferredInstallPrompt.userChoice;
    appState.deferredInstallPrompt = null;
    if (choice && choice.outcome === 'accepted') {
      document.getElementById('pwa-install-banner')?.classList.add('hidden');
    }
    return;
  }
  if (isIosDevice()) {
    openIosInstallModal();
    return;
  }
  showToast('Mở menu trình duyệt (⋮) → chọn "Cài đặt ứng dụng" / "Thêm vào Màn hình chính".', 'info');
}

// ===== Data Sync =====
async function refreshState() {
  appState.state = await api.getState();
  configureSpeech(appState.state.settings || {});
  updateNavbarBadges();
}

async function refreshCurriculum() {
  appState.curriculum = await api.getCurriculum();
}

function updateNavbarBadges() {
  const s = appState.state;
  if (!s) return;
  const due = s.dueSummary?.dueToday || 0;
  const streak = s.streak || 0;

  document.getElementById('nav-streak-val').textContent = streak;
  document.getElementById('nav-due-val').textContent = due;
  const duePill = document.getElementById('nav-due-pill');
  duePill.classList.toggle('has-due', due > 0);

  const navBadge = document.getElementById('nav-due-badge');
  const mobBadge = document.getElementById('mob-due-badge');
  navBadge.textContent = due;
  mobBadge.textContent = due;
  navBadge.classList.toggle('hidden', due <= 0);
  mobBadge.classList.toggle('hidden', due <= 0);

  const displayName = s.user?.displayName || 'User';
  document.getElementById('nav-user-name').textContent = displayName;
  document.getElementById('nav-user-avatar').textContent = displayName.slice(0, 1).toUpperCase();
}

// ===== Navigation & Route Renderer =====
function navigate(route) {
  cleanupVocabTimers();
  cleanupReviewTimers();
  stopSpeech();

  const valid = ['dashboard', 'vocab', 'grammar', 'review', 'settings'];
  appState.route = valid.includes(route) ? route : 'vocab';
  if (window.location.hash !== `#${appState.route}`) {
    window.history.replaceState(null, '', `#${appState.route}`);
  }
  renderActiveView();
}

function renderActiveView() {
  document.querySelectorAll('.nav-link, .mob-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === appState.route);
  });
  updateLangButtons();
  setActiveSpeechLang(appState.lang);

  const main = document.getElementById('app-main');
  const ctx = {
    activeLang: appState.lang,
    setLanguage,
    state: appState.state,
    curriculum: getActiveCurriculum(),
    allLanguagesCurriculum: getAllLanguagesCurriculum(),
    vocabState: appState.vocabStateByLang[appState.lang],
    grammarState: appState.grammarStateByLang[appState.lang],
    reviewState: appState.reviewState,
    deferredInstallPrompt: appState.deferredInstallPrompt,
    canInstallPwa: !isStandalonePwa() && (Boolean(appState.deferredInstallPrompt) || isIosDevice()),
    triggerInstallPwa,
    refreshState,
    refreshCurriculum,
    navigate,
    openAddWordModal,
    onLogout: handleLogout
  };

  if (appState.route === 'dashboard') renderDashboard(main, ctx);
  else if (appState.route === 'vocab') renderVocab(main, ctx);
  else if (appState.route === 'grammar') renderGrammar(main, ctx);
  else if (appState.route === 'review') renderReview(main, ctx);
  else if (appState.route === 'settings') renderSettings(main, ctx);
}

// ===== Modals (Add Custom Word & Global Search Ctrl+K) =====
function closeModal() {
  const root = document.getElementById('modal-root');
  root.classList.add('hidden');
  root.classList.remove('sheet-bottom');
  root.innerHTML = '';
}

function openAddWordModal(onCreated) {
  const isKo = appState.lang === 'ko';
  const root = document.getElementById('modal-root');
  root.classList.remove('hidden');
  root.innerHTML = `
    <div class="modal-card">
      <div class="modal-head">
        <h3>➕ Thêm từ ${isKo ? 'Tiếng Hàn 🇰🇷' : 'Tiếng Anh 🇬🇧'} vào Sổ từ cá nhân</h3>
        <button type="button" class="icon-btn" id="mod-close">✕</button>
      </div>
      <form id="add-word-form">
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:10px">
          <div class="form-group">
            <label>${isKo ? 'Từ tiếng Hàn (Hangul) *' : 'Từ tiếng Anh *'}</label>
            <input name="word" class="input" required placeholder="${isKo ? 'vd: 사랑하다' : 'vd: deadline'}" />
          </div>
          <div class="form-group">
            <label>Loại từ</label>
            <select name="pos" class="input">
              <option value="n.">n. (Danh từ)</option>
              <option value="v.">v. (Động từ)</option>
              <option value="adj.">adj. (Tính từ)</option>
              <option value="adv.">adv. (Trạng từ)</option>
              <option value="phr.">phr. (Cụm từ)</option>
            </select>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="form-group">
            <label>${isKo ? 'Phiên âm (Romanization)' : 'Phiên âm IPA'}</label>
            <input name="ipa" class="input" placeholder="${isKo ? 'vd: [sa-rang-ha-da]' : 'vd: /ˈded.laɪn/'}" />
          </div>
          <div class="form-group">
            <label>Nghĩa tiếng Việt *</label>
            <input name="meaningVi" class="input" required placeholder="${isKo ? 'vd: yêu thương' : 'vd: hạn chót'}" />
          </div>
        </div>
        <div class="form-group">
          <label>${isKo ? 'Câu ví dụ tiếng Hàn' : 'Câu ví dụ tiếng Anh'}</label>
          <input name="exampleEn" class="input" placeholder="${isKo ? '가족을 정말 사랑해요.' : 'We must meet the project deadline.'}" />
        </div>
        <div class="form-group">
          <label>Dịch câu ví dụ</label>
          <input name="exampleVi" class="input" placeholder="${isKo ? 'Tôi thật sự yêu thương gia đình.' : 'Chúng ta phải kịp hạn chót dự án.'}" />
        </div>
        <div class="form-group">
          <label>Ghi chú cách dùng</label>
          <input name="usageNoteVi" class="input" placeholder="${isKo ? 'Chia đuôi 요: 사랑해요' : 'Hay đi với: meet a deadline, miss a deadline'}" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
          <button type="button" class="btn btn-outline" id="mod-cancel">Hủy</button>
          <button type="submit" class="btn btn-primary">💾 Lưu từ mới</button>
        </div>
      </form>
    </div>
  `;

  root.querySelector('#mod-close').addEventListener('click', closeModal);
  root.querySelector('#mod-cancel').addEventListener('click', closeModal);
  root.addEventListener('click', (e) => { if (e.target === root) closeModal(); }, { once: true });

  root.querySelector('#add-word-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api.addCustomWord({ ...Object.fromEntries(fd.entries()), lang: appState.lang });
      closeModal();
      showToast(`Đã thêm từ mới vào Sổ từ ${isKo ? 'Tiếng Hàn' : 'Tiếng Anh'}!`, 'ok');
      if (onCreated) await onCreated();
    } catch (err) {
      showToast(err.message, 'err');
    }
  });
}

function openSearchModal() {
  if (!appState.curriculum) return;
  const root = document.getElementById('modal-root');
  root.classList.remove('hidden');
  root.innerHTML = `
    <div class="modal-card">
      <div class="modal-head">
        <h3>🔍 Tìm kiếm nhanh (Tiếng Anh &amp; Tiếng Hàn)</h3>
        <button type="button" class="icon-btn" id="mod-close">✕</button>
      </div>
      <input id="global-search-inp" class="input" type="search" placeholder="Gõ từ Anh/Hàn, phiên âm, nghĩa Việt hoặc bài ngữ pháp..." autofocus />
      <div id="global-search-results" style="margin-top:12px;display:flex;flex-direction:column;gap:8px"></div>
    </div>
  `;

  root.querySelector('#mod-close').addEventListener('click', closeModal);
  root.addEventListener('click', (e) => { if (e.target === root) closeModal(); });

  const inp = root.querySelector('#global-search-inp');
  const resBox = root.querySelector('#global-search-results');
  inp.focus();

  const allLangs = getAllLanguagesCurriculum();

  const renderResults = (q) => {
    const clean = q.trim().toLowerCase();
    if (!clean) {
      resBox.innerHTML = `<div style="font-size:13px;color:var(--hsk-text-muted);padding:12px 4px">Nhập từ khóa Anh hoặc Hàn (ví dụ: <code>mother</code>, <code>안녕</code>, <code>김치</code>, <code>hangul</code>, <code>to be</code>)...</div>`;
      return;
    }

    const wordHits = [];
    const grammarHits = [];
    for (const [langCode, langData] of Object.entries(allLangs)) {
      for (const u of langData.units || []) {
        for (const w of u.words || []) {
          if (`${w.word} ${w.ipa_uk || ''} ${w.meaning_vi}`.toLowerCase().includes(clean)) {
            wordHits.push({ langCode, word: w, unit: u });
            if (wordHits.length >= 12) break;
          }
        }
        if (wordHits.length >= 12) break;
      }
      for (const t of langData.grammarTopics || []) {
        if (`${t.title_vi} ${t.title_en} ${t.summary_vi}`.toLowerCase().includes(clean)) {
          grammarHits.push({ langCode, topic: t });
          if (grammarHits.length >= 8) break;
        }
      }
    }

    if (wordHits.length === 0 && grammarHits.length === 0) {
      resBox.innerHTML = `<div style="font-size:13.5px;color:var(--hsk-text-muted);padding:12px 4px">Không tìm thấy kết quả nào cho "${escHtml(q)}".</div>`;
      return;
    }

    resBox.innerHTML = `
      ${wordHits.map(({ langCode, word, unit }) => `
        <button type="button" class="mode-tile" data-jump-lang="${langCode}" data-jump-unit="${escHtml(unit.id)}" data-jump-word="${escHtml(word.id)}">
          <span>${langCode === 'ko' ? '🇰🇷' : '🇬🇧'}</span>
          <div>
            <strong>${escHtml(word.word)} <span style="color:var(--hsk-primary-hover);font-weight:600">${escHtml(word.ipa_uk || '')}</span> — ${escHtml(word.meaning_vi)}</strong>
            <small>${escHtml(unit.title_en)} (${escHtml(unit.title_vi)})</small>
          </div>
        </button>
      `).join('')}
      ${grammarHits.map(({ langCode, topic: t }) => `
        <button type="button" class="mode-tile" data-jump-lang="${langCode}" data-jump-topic="${escHtml(t.id)}">
          <span>${langCode === 'ko' ? '🇰🇷' : '🧭'}</span>
          <div>
            <strong>${escHtml(t.title_vi)}</strong>
            <small>Ngữ pháp ${escHtml(t.cefr)} • ${escHtml(t.title_en)}</small>
          </div>
        </button>
      `).join('')}
    `;

    resBox.querySelectorAll('[data-jump-unit]').forEach((b) => {
      b.addEventListener('click', () => {
        const lc = b.dataset.jumpLang || 'en';
        appState.lang = lc;
        setActiveSpeechLang(lc);
        try { localStorage.setItem('ve_active_lang', lc); } catch { /* ignore */ }
        appState.vocabStateByLang[lc].view = 'detail';
        appState.vocabStateByLang[lc].mode = null;
        appState.vocabStateByLang[lc].selectedUnitId = b.dataset.jumpUnit;
        appState.vocabStateByLang[lc].expandedWordId = b.dataset.jumpWord;
        closeModal();
        navigate('vocab');
      });
    });
    resBox.querySelectorAll('[data-jump-topic]').forEach((b) => {
      b.addEventListener('click', () => {
        const lc = b.dataset.jumpLang || 'en';
        appState.lang = lc;
        setActiveSpeechLang(lc);
        try { localStorage.setItem('ve_active_lang', lc); } catch { /* ignore */ }
        appState.grammarStateByLang[lc].selectedTopicId = b.dataset.jumpTopic;
        closeModal();
        navigate('grammar');
      });
    });
  };

  inp.addEventListener('input', () => renderResults(inp.value));
  renderResults('');
}

// ===== Auth Flow =====
let authMode = 'login';

function showAuthScreen() {
  document.body.classList.remove('in-app-shell');
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
  refreshInstallBanner();
}

async function enterApp() {
  document.body.classList.add('in-app-shell');
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  await Promise.all([refreshCurriculum(), refreshState()]);
  refreshInstallBanner();

  const hashRoute = (window.location.hash || '').replace(/^#/, '');
  const initialRoute = ['dashboard', 'vocab', 'grammar', 'review', 'settings'].includes(hashRoute)
    ? hashRoute
    : 'vocab';
  navigate(initialRoute);
}

async function handleLogout() {
  cleanupVocabTimers();
  cleanupReviewTimers();
  stopSpeech();
  try { await api.logout(); } catch { /* ignore */ }
  appState.state = null;
  appState.curriculum = null;
  showAuthScreen();
  showToast('Đã đăng xuất an toàn.', 'ok');
}

function setupAuthForm() {
  const errEl = document.getElementById('auth-error');
  const dnWrap = document.getElementById('auth-displayname-wrap');
  const submitBtn = document.getElementById('auth-submit-btn');

  document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      authMode = tab.dataset.authTab;
      document.querySelectorAll('[data-auth-tab]').forEach((t) => t.classList.toggle('active', t === tab));
      dnWrap.classList.toggle('hidden', authMode !== 'register');
      submitBtn.textContent = authMode === 'register' ? 'Tạo tài khoản & Bắt đầu học' : 'Đăng nhập ngay';
      errEl.classList.add('hidden');
    });
  });

  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.classList.add('hidden');
    const username = document.getElementById('auth-username').value;
    const displayName = document.getElementById('auth-displayname').value;
    const password = document.getElementById('auth-password').value;

    submitBtn.disabled = true;
    try {
      if (authMode === 'register') {
        await api.register(username, displayName, password);
        showToast('Tạo tài khoản thành công! Chào mừng đến với VietEng Studio.', 'ok');
      } else {
        await api.login(username, password);
      }
      await enterApp();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
    }
  });
}

// ===== Global Events & Bootstrap =====
function setupGlobalNav() {
  document.querySelectorAll('[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => setLanguage(btn.dataset.lang));
  });
  updateLangButtons();
  document.getElementById('nav-brand-home').addEventListener('click', () => navigate('dashboard'));
  document.getElementById('btn-open-search').addEventListener('click', openSearchModal);
  document.getElementById('pwa-banner-action')?.addEventListener('click', triggerInstallPwa);
  document.getElementById('pwa-banner-close')?.addEventListener('click', dismissInstallBanner);

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      if (appState.state) {
        e.preventDefault();
        openSearchModal();
      }
    } else if (e.key === 'Escape') {
      closeModal();
    }
  });

  window.addEventListener('hashchange', () => {
    if (!appState.state) return;
    const r = (window.location.hash || '').replace(/^#/, '');
    if (r && r !== appState.route) navigate(r);
  });
}

async function boot() {
  setupAuthForm();
  setupGlobalNav();
  // Pre-warm speech voices list on Chromium/Safari
  if ('speechSynthesis' in window) window.speechSynthesis.getVoices();

  try {
    const { user } = await api.me();
    if (user) {
      await enterApp();
    } else {
      showAuthScreen();
    }
  } catch {
    showAuthScreen();
  }
}

boot();
