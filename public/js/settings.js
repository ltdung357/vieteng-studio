import { api } from './api.js';
import { configureSpeech, listEnglishVoices, speakEnglish, speakText } from './speech.js';
import { escHtml, showToast, urlBase64ToUint8Array } from './utils.js';

export function renderSettings(container, ctx) {
  const { state, refreshState, onLogout, canInstallPwa, triggerInstallPwa } = ctx;
  const user = state.user;
  const s = state.settings || {};
  const voices = listEnglishVoices();
  const isSecureContext = window.isSecureContext;
  const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const notifPerm = pushSupported ? Notification.permission : 'unsupported';

  container.innerHTML = `
    <div class="settings-wrap">
      <div class="card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">
          <div style="display:flex;align-items:center;gap:12px">
            <div class="user-avatar" style="width:48px;height:48px;font-size:20px">${escHtml((user.displayName || 'U').slice(0, 1).toUpperCase())}</div>
            <div>
              <h2 style="margin:0;font-size:19px;font-weight:800">${escHtml(user.displayName)}</h2>
              <div style="font-size:13px;color:var(--hsk-text-muted)">Tài khoản: <strong>@${escHtml(user.username)}</strong> • Dữ liệu đồng bộ SQLite đa thiết bị</div>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${canInstallPwa ? `<button type="button" class="btn btn-emerald btn-sm" id="btn-install-pwa">📲 Thêm ra Màn hình chính</button>` : ''}
            <button type="button" class="btn btn-danger btn-sm" id="btn-logout">Đăng xuất</button>
          </div>
        </div>
      </div>

      <!-- Web Push Notifications & Calendar -->
      <div class="card">
        <h3 style="margin-top:0">🔔 Thông báo nhắc học trên Điện thoại &amp; Máy tính (Web Push)</h3>
        <p style="font-size:13.5px;color:var(--hsk-text-muted);margin-top:4px">
          Khi máy chủ chạy online (HTTPS), thông báo Web Push sẽ gửi trực tiếp về điện thoại Android / iPhone (đã "Thêm vào Màn hình chính") kể cả khi bạn tắt máy tính.
        </p>

        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:14px">
          <span class="chip ${state.pushDevicesCount > 0 ? 'emerald' : 'amber'}">
            Thiết bị đã đăng ký Push: ${state.pushDevicesCount || 0}
          </span>
          <span class="chip ${notifPerm === 'granted' ? 'emerald' : 'teal'}">
            Quyền trình duyệt: ${escHtml(notifPerm)}
          </span>
          ${!isSecureContext ? `<span class="chip danger">Cần HTTPS hoặc localhost để bật Push</span>` : ''}
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px">
          <button type="button" class="btn btn-primary btn-sm" id="btn-enable-push" ${!pushSupported || !isSecureContext ? 'disabled' : ''}>
            🔔 Bật thông báo Push trên thiết bị này
          </button>
          <button type="button" class="btn btn-soft btn-sm" id="btn-test-push" ${state.pushDevicesCount > 0 ? '' : 'disabled'}>
            📨 Gửi thông báo thử ngay
          </button>
          <a href="/api/calendar/srs.ics" class="btn btn-amber btn-sm" download="vieteng-srs-reminders.ics">
            📅 Tải file lịch .ics (iPhone / Google Calendar)
          </a>
        </div>
        <div style="font-size:12.5px;color:var(--hsk-text-muted);margin-top:10px">
          💡 <strong>Mẹo cho iPhone (iOS 16.4+):</strong> Mở web bằng Safari → bấm nút <strong>Chia sẻ (↑)</strong> → chọn <strong>Thêm vào Màn hình chính</strong> → mở app từ màn hình chính rồi bấm "Bật thông báo Push".
        </div>
      </div>

      <!-- Study Goal, Reminder Time & SRS Intervals -->
      <form id="settings-form" class="card">
        <h3 style="margin-top:0">⚙️ Lịch nhắc học, Mốc SRS &amp; Phát âm</h3>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px">
          <div class="form-group">
            <label for="set-goal">Mục tiêu từ vựng mỗi ngày</label>
            <input id="set-goal" class="input" type="number" min="5" max="200" value="${Number(s.dailyWordGoal || 15)}" />
          </div>
          <div class="form-group">
            <label for="set-rem-time">Giờ nhắc học hằng ngày</label>
            <input id="set-rem-time" class="input" type="time" value="${escHtml(s.reminderTime || '20:00')}" />
          </div>
          <div class="form-group">
            <label for="set-rem-enabled">Tự động gửi nhắc học</label>
            <select id="set-rem-enabled" class="input">
              <option value="1" ${s.reminderEnabled ? 'selected' : ''}>Đang bật (Khuyên dùng)</option>
              <option value="0" ${!s.reminderEnabled ? 'selected' : ''}>Tạm tắt</option>
            </select>
          </div>
        </div>

        <div class="form-group">
          <label for="set-intervals">Các mốc lặp lại cách quãng SRS (số ngày, cách nhau bằng dấu phẩy)</label>
          <input id="set-intervals" class="input" type="text" value="${escHtml((s.srsIntervals || [1, 3, 7, 14, 30, 60]).join(', '))}" />
          <div style="font-size:12px;color:var(--hsk-text-muted);margin-top:4px">
            Mặc định chuẩn quốc tế: <code>1, 3, 7, 14, 30, 60</code> (1 ngày → 3 ngày → 1 tuần → 2 tuần → 1 tháng → 2 tháng).
          </div>
        </div>

        <div style="display:grid;grid-template-columns:2fr 1fr;gap:14px">
          <div class="form-group">
            <label for="set-voice">Giọng đọc tiếng Anh (Web Speech API)</label>
            <select id="set-voice" class="input">
              <option value="">Tự động chọn giọng Anh-Mỹ / Anh-Anh rõ nhất</option>
              ${voices.map((v) => `<option value="${escHtml(v.name)}" ${s.ttsVoice === v.name ? 'selected' : ''}>${escHtml(v.name)} (${escHtml(v.lang)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="set-rate">Tốc độ đọc (<span id="set-rate-val">${Number(s.ttsRate || 1).toFixed(2)}x</span>)</label>
            <input id="set-rate" type="range" min="0.6" max="1.4" step="0.05" value="${Number(s.ttsRate || 1)}" style="width:100%;margin-top:10px" />
          </div>
        </div>

        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">
          <button type="submit" class="btn btn-primary">💾 Lưu cài đặt</button>
          <button type="button" class="btn btn-outline" id="btn-test-tts">🇬🇧 Nghe thử giọng Anh</button>
          <button type="button" class="btn btn-soft" id="btn-test-tts-ko">🇰🇷 Nghe thử giọng Hàn</button>
        </div>
      </form>

      <!-- Backup & Reset -->
      <div class="card">
        <h3 style="margin-top:0">💾 Sao lưu &amp; Quản lý dữ liệu tài khoản</h3>
        <div style="display:flex;flex-wrap:wrap;gap:10px">
          <a href="/api/backup" class="btn btn-soft btn-sm" download>📥 Tải bản sao lưu JSON</a>
          <button type="button" class="btn btn-danger btn-sm" id="btn-reset-progress">🗑️ Đặt lại tiến độ học</button>
        </div>
      </div>

      <!-- About VietEng Studio -->
      <div class="card about-card">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
          <div class="brand-badge sm">VE</div>
          <div>
            <h3 style="margin:0;font-size:17px">ℹ️ Giới thiệu VietEng Studio</h3>
            <div style="font-size:13px;color:var(--hsk-primary-hover);font-weight:700">Tạo &amp; phát triển bởi Lê Trí Dũng</div>
          </div>
        </div>
        <p style="margin:0 0 10px;font-size:14px;color:var(--hsk-text-secondary)">
          <strong>VietEng Studio</strong> là ứng dụng web học <strong>Tiếng Anh &amp; Tiếng Hàn</strong> dành riêng cho người Việt, được xây dựng bởi <strong>Lê Trí Dũng</strong> nhằm giúp người học ghi nhớ từ vựng bền vững và nắm chắc ngữ pháp nền tảng trên cả điện thoại lẫn máy tính.
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <span class="chip teal">🇬🇧 178 từ EVU + 14 bài Ngữ pháp A1–B1</span>
          <span class="chip emerald">🇰🇷 150 từ TOPIK I + 10 bài Hangul–Sơ cấp</span>
          <span class="chip amber">⏰ Nhắc ôn SRS 1–3–7–14–30–60 ngày</span>
          <span class="chip">👤 Tác giả: Lê Trí Dũng</span>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-logout').addEventListener('click', onLogout);
  container.querySelector('#btn-install-pwa')?.addEventListener('click', triggerInstallPwa);

  const rateInput = container.querySelector('#set-rate');
  rateInput.addEventListener('input', () => {
    container.querySelector('#set-rate-val').textContent = `${Number(rateInput.value).toFixed(2)}x`;
  });

  container.querySelector('#btn-test-tts').addEventListener('click', () => {
    configureSpeech({
      ttsVoice: container.querySelector('#set-voice').value,
      ttsRate: Number(rateInput.value)
    });
    speakEnglish('Welcome to VietEng Studio. Practice English every day to remember words forever!', { lang: 'en' });
  });

  container.querySelector('#btn-test-tts-ko')?.addEventListener('click', () => {
    configureSpeech({
      ttsVoice: container.querySelector('#set-voice').value,
      ttsRate: Number(rateInput.value)
    });
    speakText('안녕하세요? VietEng Studio에서 한국어를 매일 즐겁게 공부해 보세요!', { lang: 'ko' });
  });

  container.querySelector('#settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const rawIntervals = container.querySelector('#set-intervals').value
      .split(',')
      .map((x) => Number.parseInt(x.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);
    const payload = {
      dailyWordGoal: Number(container.querySelector('#set-goal').value) || 15,
      reminderTime: container.querySelector('#set-rem-time').value || '20:00',
      reminderEnabled: container.querySelector('#set-rem-enabled').value === '1',
      tzOffsetMinutes: new Date().getTimezoneOffset(),
      srsIntervals: rawIntervals.length >= 4 ? rawIntervals : [1, 3, 7, 14, 30, 60],
      ttsVoice: container.querySelector('#set-voice').value,
      ttsRate: Number(rateInput.value) || 1.0
    };
    try {
      const res = await api.saveSettings(payload);
      configureSpeech(res.settings);
      await refreshState();
      showToast('Đã lưu cài đặt đồng bộ lên tài khoản!', 'ok');
      renderSettings(container, ctx);
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  container.querySelector('#btn-enable-push')?.addEventListener('click', async () => {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        showToast('Bạn đã từ chối quyền thông báo trên trình duyệt.', 'err');
        renderSettings(container, ctx);
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await api.getVapidPublicKey();
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey)
      });
      await api.subscribePush(sub.toJSON());
      await refreshState();
      showToast('🔔 Đã bật thông báo Push trên thiết bị này thành công!', 'ok');
      renderSettings(container, ctx);
    } catch (err) {
      showToast(`Không thể bật Push: ${err.message}`, 'err');
    }
  });

  container.querySelector('#btn-test-push')?.addEventListener('click', async () => {
    try {
      const res = await api.sendTestPush();
      if (res.ok) showToast(`Đã gửi thông báo thử tới ${res.sent} thiết bị!`, 'ok');
      else showToast('Chưa gửi được thông báo — hãy bật lại Push trên thiết bị này.', 'err');
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  container.querySelector('#btn-reset-progress').addEventListener('click', async () => {
    if (!confirm('Bạn chắc chắn muốn xóa toàn bộ tiến độ học từ vựng và ngữ pháp của tài khoản này? (Sổ từ cá nhân vẫn giữ nguyên)')) return;
    try {
      await api.resetProgress();
      await refreshState();
      showToast('Đã đặt lại tiến độ học về ban đầu.', 'ok');
      renderSettings(container, ctx);
    } catch (err) {
      showToast(err.message, 'err');
    }
  });
}
