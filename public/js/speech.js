// Web Speech API wrapper with automatic English (en-US/GB) & Korean (ko-KR) voice selection
let preferredVoiceName = '';
let defaultRate = 1.0;
let activeLang = 'en';

export function configureSpeech({ ttsVoice = '', ttsRate = 1.0 } = {}) {
  preferredVoiceName = ttsVoice || '';
  defaultRate = Number(ttsRate) || 1.0;
}

export function setActiveSpeechLang(lang) {
  activeLang = lang === 'ko' ? 'ko' : 'en';
}

export function listEnglishVoices() {
  if (!('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  return voices.filter((v) => /^en[-_]/i.test(v.lang));
}

export function listKoreanVoices() {
  if (!('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  return voices.filter((v) => /^ko([-_]|$)/i.test(v.lang));
}

export function stopSpeech() {
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function containsHangul(text) {
  return /[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/.test(text);
}

export function speakText(text, { lang = null, slow = false, onEnd = null } = {}) {
  const clean = String(text || '').trim();
  if (!clean) {
    if (onEnd) onEnd();
    return false;
  }
  if (!('speechSynthesis' in window)) {
    if (onEnd) onEnd();
    return false;
  }
  stopSpeech();

  const targetLang = lang || (containsHangul(clean) ? 'ko' : activeLang);
  const utter = new SpeechSynthesisUtterance(clean);
  utter.rate = slow ? Math.max(0.55, defaultRate * 0.68) : defaultRate;

  if (targetLang === 'ko') {
    utter.lang = 'ko-KR';
    const koVoices = listKoreanVoices();
    if (koVoices.length) {
      const picked = koVoices.find((v) => /Google|Yuna|SunHi|Heami|Sora/i.test(v.name)) || koVoices[0];
      if (picked) {
        utter.voice = picked;
        utter.lang = picked.lang;
      }
    }
  } else {
    utter.lang = 'en-US';
    const enVoices = listEnglishVoices();
    if (enVoices.length) {
      let picked = preferredVoiceName ? enVoices.find((v) => v.name === preferredVoiceName) : null;
      if (!picked) {
        picked = enVoices.find((v) => /Google US English|Samantha|Aria|Zira|Jenny/i.test(v.name)) || enVoices[0];
      }
      if (picked) {
        utter.voice = picked;
        utter.lang = picked.lang;
      }
    }
  }

  if (onEnd) {
    utter.onend = () => onEnd();
    utter.onerror = () => onEnd();
  }
  window.speechSynthesis.speak(utter);
  return true;
}

// Backward-compatible export (automatically speaks Korean if text contains Hangul)
export function speakEnglish(text, opts = {}) {
  return speakText(text, opts);
}
