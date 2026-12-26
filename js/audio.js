/**
 * ระบบเสียงเอฟเฟกต์ (Web Audio API) + เสียงพากย์ครูเจษ (ไฟล์ .mp3 แยกตามฉากในโฟลเดอร์ audio/)
 * รองรับเสียงอัดจริงหรือ AI Voice (.mp3) คุณภาพเหมือนกันทุกเครื่องทุกเบราว์เซอร์
 * และมีตัวเลือก TTS (Web Speech API) สำรองในกรณีที่ยังไม่ได้วางไฟล์ .mp3 ของฉากนั้น (ปิดไว้เป็นค่าเริ่มต้น)
 */
window.BMPAudio = (function () {
  let ctx = null;
  let muted = false;
  let voiceEnabled = true;
  let ttsFallback = false; // ปิดเสียง TTS สำรองไว้เป็นค่าเริ่มต้น ตามแนวทางใช้ไฟล์ MP3 จริง
  let rate = 1.02;
  let preferredVoiceURI = "";
  let cachedVoices = [];
  let speakingState = false;
  let stateListeners = [];
  let currentClip = null;
  let currentClipKey = "";
  let playToken = 0;
  let voiceSettingsKey = "bmp_fakenews_voice_settings_v2";

  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(voiceSettingsKey) || "{}");
      if (typeof s.voiceEnabled === "boolean") voiceEnabled = s.voiceEnabled;
      if (typeof s.ttsFallback === "boolean") ttsFallback = s.ttsFallback;
      if (typeof s.rate === "number" && s.rate >= 0.75 && s.rate <= 1.35) rate = s.rate;
      if (typeof s.preferredVoiceURI === "string") preferredVoiceURI = s.preferredVoiceURI;
    } catch (_) {}
  }

  function saveSettings() {
    try {
      localStorage.setItem(
        voiceSettingsKey,
        JSON.stringify({ voiceEnabled, ttsFallback, rate, preferredVoiceURI })
      );
    } catch (_) {}
  }

  loadSettings();

  function notifySpeaking(isSpeaking) {
    speakingState = !!isSpeaking;
    stateListeners.forEach((fn) => {
      try { fn(speakingState); } catch (_) {}
    });
  }

  function refreshVoices() {
    if (!("speechSynthesis" in window)) return [];
    const list = window.speechSynthesis.getVoices() || [];
    if (list.length > 0) cachedVoices = list;
    return cachedVoices;
  }

  if ("speechSynthesis" in window) {
    refreshVoices();
    if (typeof window.speechSynthesis.onvoiceschanged !== "undefined") {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    } else {
      window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
    }
  }

  function getThaiVoices() {
    const all = refreshVoices();
    return all.filter((v) => {
      const lang = (v.lang || "").toLowerCase();
      const name = (v.name || "").toLowerCase();
      return lang.startsWith("th") || name.includes("thai") || name.includes("ไทย");
    });
  }

  function pickBestThaiVoice() {
    const th = getThaiVoices();
    if (th.length === 0) return null;

    if (preferredVoiceURI) {
      const found = th.find((v) => v.voiceURI === preferredVoiceURI);
      if (found) return found;
    }

    const scoreVoice = (v) => {
      const n = (v.name || "").toLowerCase();
      let s = 0;
      if (n.includes("niwat")) s += 100;
      if (n.includes("natural")) s += 50;
      if (n.includes("online")) s += 30;
      if (n.includes("google")) s += 25;
      if (n.includes("pattara")) s += 20;
      if (n.includes("kanya")) s += 15;
      if (n.includes("premvadee") || n.includes("premwadee")) s += 10;
      if ((v.lang || "").toLowerCase() === "th-th") s += 5;
      return s;
    };

    return [...th].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];
  }

  function cleanTextForSpeech(raw) {
    let t = String(raw || "");
    try {
      t = t.replace(/\p{Extended_Pictographic}/gu, " ");
    } catch (_) {
      t = t.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ");
    }
    return t
      .replace(/BMPbook/gi, "บีเอ็มพีบุ๊ก")
      .replace(/\bBMP\b/gi, "บีเอ็มพี")
      .replace(/\bAI\b/gi, "เอไอ")
      .replace(/\bURL\b/gi, "ยูอาร์แอล")
      .replace(/\bSMS\b/gi, "เอสเอ็มเอส")
      .replace(/\bDM\b/gi, "ดีเอ็ม")
      .replace(/\bPDPA\b/gi, "พีดีพีเอ")
      .replace(/\bClickbait\b/gi, "คลิกเบต")
      .replace(/\bDeepfake\b/gi, "ดีปเฟก")
      .replace(/\bPhishing\b/gi, "ฟิชชิง")
      .replace(/\bCyberbullying\b/gi, "ไซเบอร์บูลลี่")
      .replace(/\bDigital Footprint\b/gi, "รอยเท้าดิจิทัล")
      .replace(/พ\.ร\.บ\./g, "พอรอบอ")
      .replace(/\.ac\.th/gi, " ดอท เอซี ดอท ทีเอช")
      .replace(/\.go\.th/gi, " ดอท จีโอ ดอท ทีเอช")
      .replace(/\.xyz/gi, " ดอท เอ็กซ์วายแซด")
      .replace(/\.vip/gi, " ดอท วีไอพี")
      .replace(/ม\.3\/2/g, "ม.สามทับสอง")
      .replace(/ม\.3/g, "ม.สาม")
      .replace(/ม\.4/g, "ม.สี่")
      .replace(/[“”"'`•·›✔✖⚠️]/g, " ")
      .replace(/\s*\/\s*/g, " หรือ ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function stopSpeech() {
    playToken += 1;
    if (currentClip) {
      try {
        currentClip.pause();
        currentClip.currentTime = 0;
        currentClip.onplay = null;
        currentClip.onended = null;
        currentClip.onerror = null;
      } catch (_) {}
      currentClip = null;
      currentClipKey = "";
    }
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
    notifySpeaking(false);
  }

  function speakTTS(rawText) {
    if (muted || !voiceEnabled) return false;
    if (!("speechSynthesis" in window)) return false;

    const text = cleanTextForSpeech(rawText);
    if (!text) return false;

    stopSpeech();
    const token = playToken;

    try {
      const utter = new SpeechSynthesisUtterance(text);
      const voice = pickBestThaiVoice();
      if (voice) utter.voice = voice;
      utter.lang = voice?.lang || "th-TH";
      utter.rate = rate;
      utter.pitch = 1.0;
      utter.volume = 1.0;

      utter.onstart = () => { if (token === playToken) notifySpeaking(true); };
      utter.onend = () => { if (token === playToken) notifySpeaking(false); };
      utter.onerror = () => { if (token === playToken) notifySpeaking(false); };

      window.speechSynthesis.speak(utter);
      return true;
    } catch (_) {
      notifySpeaking(false);
      return false;
    }
  }

  /**
   * เล่นไฟล์เสียงพากย์ครูเจษจาก audio/<key>.mp3
   * หากไม่พบไฟล์หรือเล่นไม่ได้ จะ fallback ไปใช้ TTS เฉพาะเมื่อครูเปิด "ใช้เสียงสังเคราะห์ TTS สำรอง" ไว้เท่านั้น
   * @returns {Promise<{ok:boolean, source:'mp3'|'tts'|'none', key:string}>}
   */
  function playClip(key, fallbackText, options) {
    const opts = options || {};
    if (muted || !voiceEnabled) {
      return Promise.resolve({ ok: false, source: "none", key: key || "" });
    }

    stopSpeech();
    const token = playToken;
    const allowFallback = opts.forceFallback === true || ttsFallback;

    if (!key) {
      if (allowFallback && fallbackText) {
        const ok = speakTTS(fallbackText);
        return Promise.resolve({ ok, source: ok ? "tts" : "none", key: "" });
      }
      return Promise.resolve({ ok: false, source: "none", key: "" });
    }

    const src = `audio/${key}.mp3`;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (res) => {
        if (!settled) {
          settled = true;
          resolve(res);
        }
      };

      const audio = new Audio(src);
      audio.preload = "auto";
      currentClip = audio;
      currentClipKey = key;

      const handleMissing = () => {
        if (token !== playToken) {
          finish({ ok: false, source: "none", key });
          return;
        }
        currentClip = null;
        currentClipKey = "";
        notifySpeaking(false);
        if (allowFallback && fallbackText) {
          const ok = speakTTS(fallbackText);
          finish({ ok, source: ok ? "tts" : "none", key });
        } else {
          finish({ ok: false, source: "none", key });
        }
      };

      audio.onplay = () => {
        if (token === playToken) {
          notifySpeaking(true);
          finish({ ok: true, source: "mp3", key });
        }
      };
      audio.onended = () => {
        if (token === playToken) {
          currentClip = null;
          currentClipKey = "";
          notifySpeaking(false);
        }
      };
      audio.onerror = handleMissing;

      try {
        const p = audio.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            if (token === playToken) {
              notifySpeaking(true);
              finish({ ok: true, source: "mp3", key });
            }
          }).catch(handleMissing);
        }
      } catch (_) {
        handleMissing();
      }
    });
  }

  function unlockSpeech() {
    ensureCtx();
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.resume();
        refreshVoices();
      } catch (_) {}
    }
  }

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type, gainVal, startDelay) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + (startDelay || 0);
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal || 0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    isMuted: () => muted,
    setMuted: (val) => {
      muted = !!val;
      if (muted) stopSpeech();
    },
    toggleMute: () => {
      muted = !muted;
      if (muted) stopSpeech();
      return muted;
    },

    // ระบบเสียงพากย์ครูเจษ (MP3 + TTS สำรอง)
    hasSpeechSupport: () => "speechSynthesis" in window,
    getThaiVoices,
    getActiveVoiceName: () => {
      const v = pickBestThaiVoice();
      return v ? v.name : "";
    },
    isVoiceEnabled: () => voiceEnabled,
    setVoiceEnabled: (val) => {
      voiceEnabled = !!val;
      if (!voiceEnabled) stopSpeech();
      saveSettings();
    },
    isTtsFallbackEnabled: () => ttsFallback,
    setTtsFallbackEnabled: (val) => {
      ttsFallback = !!val;
      saveSettings();
    },
    getRate: () => rate,
    setRate: (val) => {
      const num = Number(val);
      if (!Number.isNaN(num)) {
        rate = Math.max(0.75, Math.min(1.35, num));
        saveSettings();
      }
    },
    getPreferredVoiceURI: () => preferredVoiceURI,
    setPreferredVoiceURI: (uri) => {
      preferredVoiceURI = uri || "";
      saveSettings();
    },
    onSpeakingChange: (fn) => {
      if (typeof fn === "function") stateListeners.push(fn);
    },
    isSpeaking: () => speakingState,
    getCurrentClipKey: () => currentClipKey,
    unlockSpeech,
    playClip,
    speak: speakTTS,
    stopSpeech,

    // เสียงเอฟเฟกต์ UI
    tap: () => tone(520, 0.06, "triangle", 0.045),
    notify: () => {
      tone(660, 0.11, "sine", 0.07, 0);
      tone(880, 0.14, "sine", 0.07, 0.09);
    },
    success: () => {
      tone(523.25, 0.12, "triangle", 0.08, 0);
      tone(659.25, 0.12, "triangle", 0.08, 0.09);
      tone(783.99, 0.22, "triangle", 0.09, 0.18);
    },
    wrong: () => {
      tone(290, 0.16, "sawtooth", 0.045, 0);
      tone(220, 0.28, "sawtooth", 0.045, 0.12);
    },
    flip: () => {
      tone(420, 0.08, "sine", 0.04, 0);
      tone(640, 0.08, "sine", 0.04, 0.05);
    },
    stamp: () => {
      tone(150, 0.12, "square", 0.04, 0);
      tone(100, 0.14, "triangle", 0.06, 0.04);
    },
    fanfare: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone(f, 0.24, "triangle", 0.08, i * 0.11);
      });
    },
    callRing: () => {
      tone(440, 0.14, "sine", 0.05, 0);
      tone(480, 0.14, "sine", 0.05, 0.16);
    }
  };
})();
