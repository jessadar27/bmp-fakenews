/**
 * เครื่องยนต์เกมหลัก BMP Fake News Week (ม.3)
 * ทำงานแบบ Client-side 100% เก็บความคืบหน้าใน localStorage และส่งคะแนนเข้า Google Sheets ได้
 */
(function () {
  const CFG = window.BMP_CONFIG;
  const DATA = window.BMP_DATA;
  const AUDIO = window.BMPAudio;
  const SHEETS = window.BMPSheets;
  const CARD = window.BMPResultCard;

  const $ = (id) => document.getElementById(id);

  const AVATARS = {
    neutral: "images/kru_jes_neutral.jpg",
    happy: "images/kru_jes_happy.jpg",
    worried: "images/kru_jes_worried.jpg"
  };

  let state = null;
  let activeBagTab = "notebook";
  let activeNbTab = "source";
  let lastResultPayload = null;
  let bannerTimer = null;

  function genSessionId() {
    return "BMP-" + Math.random().toString(36).slice(2, 7).toUpperCase() + "-" + Date.now().toString(36).slice(-3).toUpperCase();
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function createFreshState(mode) {
    const planIds = mode === "all" ? ["plan1", "plan2", "plan3"] : [mode];
    return {
      sessionId: genSessionId(),
      mode,
      planIds,
      planIdx: 0,
      phase: "feed", // feed | scenario | night | end
      scenarioIdx: 0,
      score: 0,
      trust: CFG.startingTrust,
      checksLeft: CFG.dailyChecks,
      usefulChecks: 0,
      fakeShares: 0,
      mentorMood: "neutral",
      mentorText: "",
      mentorAudioKey: "",
      feedState: {},     // { postId: { judged: 'believe'|'doubt', ok: bool, liked: bool, shared: bool, showComments: bool } }
      scenarioState: {}, // { scenarioId: { verifiedIds: [], answer: 'accept'|'reject', ok: bool } }
      planHistory: {},   // { planId: { ok: number, total: number, items: [] } }
      submitted: false
    };
  }

  function currentPlan() {
    if (!state) return null;
    const id = state.planIds[state.planIdx];
    return DATA.plans.find((p) => p.id === id) || null;
  }

  function saveState() {
    try {
      if (!state || state.phase === "end") {
        localStorage.removeItem(CFG.storageKey);
      } else {
        localStorage.setItem(CFG.storageKey, JSON.stringify(state));
      }
    } catch (_) {}
  }

  function loadSavedState() {
    try {
      const raw = localStorage.getItem(CFG.storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.planIds) && parsed.planIds.length > 0 && parsed.phase !== "end") {
        return parsed;
      }
    } catch (_) {}
    return null;
  }

  function clampTrust(val) {
    return Math.max(0, Math.min(100, val));
  }

  function showScreen(name) {
    $("screen-start").classList.toggle("hidden", name !== "start");
    $("screen-game").classList.toggle("hidden", name !== "game");
    $("screen-end").classList.toggle("hidden", name !== "end");
    $("btn-exit").classList.toggle("hidden", name === "start");
  }

  function updateSheetStatusPill() {
    const pill = $("sheet-status-pill");
    const url = SHEETS.getWebhookUrl();
    if (url && SHEETS.isValidAppsScriptUrl(url)) {
      pill.textContent = "Google Sheets: เชื่อมต่อแล้ว ✓";
      pill.className = "status-pill status-on";
    } else if (url) {
      pill.textContent = "Google Sheets: URL ไม่ถูกต้อง";
      pill.className = "status-pill status-off";
    } else {
      pill.textContent = "Google Sheets: ยังไม่เชื่อมต่อ";
      pill.className = "status-pill status-off";
    }
  }

  function setMentor(mood, text, audioKey, autoSpeak) {
    state.mentorMood = mood || "neutral";
    state.mentorText = text || "";
    state.mentorAudioKey = audioKey || "";
    const src = AVATARS[state.mentorMood] || AVATARS.neutral;
    $("mentor-avatar").src = src;
    $("m-mentor-thumb").src = src;
    $("m-modal-avatar").src = src;
    $("mentor-speech").textContent = state.mentorText;
    $("m-modal-speech").textContent = state.mentorText;

    if (autoSpeak !== false && (state.mentorAudioKey || state.mentorText)) {
      AUDIO.playClip(state.mentorAudioKey, state.mentorText);
    }
  }

  function syncSpeakingUI(isSpeaking) {
    const wrap = $("avatar-wrap");
    if (wrap) wrap.classList.toggle("speaking", isSpeaking);
    $("btn-speak-stop")?.classList.toggle("hidden", !isSpeaking);
    $("btn-m-speak-stop")?.classList.toggle("hidden", !isSpeaking);
  }

  function populateVoiceControls() {
    const sel = $("sel-voice");
    const chk = $("chk-voice-enabled");
    const chkFallback = $("chk-tts-fallback");
    const rng = $("rng-voice-rate");
    const lbl = $("voice-rate-label");
    const hint = $("voice-hint");
    if (!sel || !chk || !rng) return;

    chk.checked = AUDIO.isVoiceEnabled();
    if (chkFallback) chkFallback.checked = AUDIO.isTtsFallbackEnabled();
    rng.value = String(AUDIO.getRate());
    lbl.textContent = AUDIO.getRate().toFixed(2) + "x";

    const thVoices = AUDIO.getThaiVoices();
    const savedURI = AUDIO.getPreferredVoiceURI();

    if (thVoices.length === 0) {
      sel.innerHTML = `<option value="">ไม่พบเสียงภาษาไทยในเบราว์เซอร์นี้</option>`;
      hint.textContent = "สถานะ: ใช้ไฟล์ MP3 จากโฟลเดอร์ audio/ เป็นหลัก (ไม่พบเสียง TTS ไทยในเบราว์เซอร์นี้)";
    } else {
      sel.innerHTML =
        `<option value="">อัตโนมัติ (แนะนำ: ${escapeHtml(AUDIO.getActiveVoiceName() || thVoices[0].name)})</option>` +
        thVoices
          .map(
            (v) =>
              `<option value="${escapeHtml(v.voiceURI)}" ${v.voiceURI === savedURI ? "selected" : ""}>${escapeHtml(v.name)} (${escapeHtml(v.lang)})</option>`
          )
          .join("");
      hint.textContent = AUDIO.isTtsFallbackEnabled()
        ? `✓ พบเสียง TTS ไทย ${thVoices.length} เสียง · จะใช้ “${AUDIO.getActiveVoiceName()}” เฉพาะฉากที่ยังไม่มีไฟล์ .mp3`
        : "✓ ปิดเสียง TTS สำรองอยู่ · แอปจะเล่นเฉพาะไฟล์ .mp3 จริงที่วางไว้ในโฟลเดอร์ audio/";
    }
  }

  function popFloat(label, isPos) {
    const el = document.createElement("div");
    el.className = "float-pop " + (isPos ? "pos" : "neg");
    el.textContent = label;
    $("float-layer").appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  function showBanner(icon, title, sub) {
    clearTimeout(bannerTimer);
    $("phone-banner-icon").textContent = icon;
    $("phone-banner-title").textContent = title;
    $("phone-banner-sub").textContent = sub;
    $("phone-banner").classList.remove("hidden");
    AUDIO.notify();
    bannerTimer = setTimeout(() => {
      $("phone-banner").classList.add("hidden");
    }, 2800);
  }

  function showSplash(stepText, titleText, subText, cb) {
    $("splash-step").textContent = stepText;
    $("splash-title").textContent = titleText;
    $("splash-sub").textContent = subText;
    $("splash-overlay").classList.remove("hidden");
    setTimeout(() => {
      $("splash-overlay").classList.add("hidden");
      if (typeof cb === "function") cb();
    }, 1150);
  }

  function updateHud() {
    const plan = currentPlan();
    if (!plan) return;

    // Plan pills (show all 3 plans, grey out ones not selected in single-plan mode)
    $("plan-pills").innerHTML = DATA.plans
      .map((p) => {
        const included = state.planIds.includes(p.id);
        const idxInRun = state.planIds.indexOf(p.id);
        let cls = "plan-pill";
        if (!included) cls += " skip";
        else if (idxInRun < state.planIdx || (idxInRun === state.planIdx && state.phase === "night")) cls += " done";
        else if (idxInRun === state.planIdx) cls += " active";
        return `<div class="${cls}">${p.dayLabel}</div>`;
      })
      .join("");

    $("hud-trust").textContent = `${state.trust}/100`;
    $("hud-trust-bar").style.width = `${state.trust}%`;
    $("hud-trust-bar").classList.toggle("low", state.trust < 40);
    $("hud-score").textContent = String(state.score);
    $("hud-checks").textContent = `${state.checksLeft} ครั้ง`;
    $("hud-plan-heading").textContent = `${plan.dayLabel} · ${plan.dayShort}`;
    $("hud-tip-text").textContent = plan.tip;

    // Mobile HUD
    $("m-plan-pill").textContent = plan.dayLabel;
    $("m-trust").textContent = `🛡️ ${state.trust}`;
    $("m-score").textContent = `🏅 ${state.score}`;
    $("m-checks").textContent = `🔎 ${state.checksLeft}`;

    // Phone status bar
    const statusBar = document.querySelector(".phone-statusbar");
    statusBar.classList.toggle("dark", state.phase === "night");
    if (state.phase === "feed") $("phone-clock").textContent = "07:05";
    else if (state.phase === "scenario") {
      const sc = plan.scenarios[state.scenarioIdx];
      $("phone-clock").textContent = sc ? sc.time : "10:00";
    } else if (state.phase === "night") {
      $("phone-clock").textContent = "21:30";
    }
  }

  function renderAttachment(att) {
    if (!att) return "";
    const toneCls = att.tone === "danger" ? "danger" : att.tone === "warning" ? "warning" : "";
    return `
      <div class="attach-box ${toneCls}">
        ${att.domain ? `<div class="attach-domain">🔗 ${escapeHtml(att.domain)}</div>` : ""}
        <div class="attach-title">${escapeHtml(att.title)}</div>
        ${att.subtitle ? `<div class="attach-sub">${escapeHtml(att.subtitle)}</div>` : ""}
      </div>
    `;
  }

  function renderRippleCard(ripple) {
    if (!ripple) return "";
    const d = ripple.dimensions || { self: 0, friends: 0, family: 0, school: 0 };
    const dims = [
      { label: "ตัวเอง", val: d.self },
      { label: "เพื่อน", val: d.friends },
      { label: "ครอบครัว", val: d.family },
      { label: "โรงเรียน/สังคม", val: d.school }
    ];
    return `
      <div class="ripple-card">
        <div class="ripple-title">
          <span>🌊 คลื่นผลกระทบจำลอง</span>
          <span>เข้าถึง ${escapeHtml(ripple.reach)}</span>
        </div>
        <div class="ripple-path">${escapeHtml(ripple.path)}</div>
        <div class="ripple-bars">
          ${dims
            .map(
              (x) => `
              <div class="ripple-bar-item">
                <span><b>${x.label}</b><b>${x.val}%</b></span>
                <div class="ripple-track"><div class="ripple-fill" style="width:${x.val}%"></div></div>
              </div>`
            )
            .join("")}
        </div>
        ${ripple.note ? `<div class="ripple-note">⚠️ ${escapeHtml(ripple.note)}</div>` : ""}
      </div>
    `;
  }

  function renderFeed() {
    const plan = currentPlan();
    const judgedCount = plan.feedPosts.filter((p) => state.feedState[p.id]?.judged).length;
    const allDone = judgedCount === plan.feedPosts.length;

    const postsHtml = plan.feedPosts
      .map((post) => {
        const fs = state.feedState[post.id] || {};
        const cardCls = fs.judged ? (fs.ok ? "judged-right" : "judged-wrong") : "";
        const likesCount = post.likes + (fs.liked ? 1 : 0);

        return `
          <article class="fb-post ${cardCls}" data-post-id="${post.id}">
            <div class="post-head">
              <div class="post-avatar" style="background:${post.avatarBg}">${post.avatar}</div>
              <div class="post-meta">
                <strong>
                  ${escapeHtml(post.author)}
                  ${post.verified ? `<span class="verified-tick" title="เพจยืนยันตัวตน">✓</span>` : ""}
                </strong>
                <small>${escapeHtml(post.handle)} · ${escapeHtml(post.category)}</small>
              </div>
            </div>

            <div class="post-text">${escapeHtml(post.text)}</div>
            ${renderAttachment(post.attachment)}

            <div class="post-stats">
              <span>👍 ${likesCount} คน</span>
              <span>${post.comments.length} ความคิดเห็น</span>
            </div>

            <div class="post-social-row">
              <button type="button" class="social-btn ${fs.liked ? "active" : ""}" data-act="like" data-id="${post.id}" ${fs.liked ? "disabled" : ""}>
                ${fs.liked ? "👍 ถูกใจแล้ว" : "👍 ถูกใจ"}
              </button>
              <button type="button" class="social-btn ${fs.showComments ? "active" : ""}" data-act="comment" data-id="${post.id}">
                💬 ความคิดเห็น
              </button>
              <button type="button" class="social-btn ${fs.shared ? "active" : ""}" data-act="share" data-id="${post.id}" ${fs.shared ? "disabled" : ""}>
                ${fs.shared ? "↗ แชร์แล้ว" : "↗ แชร์"}
              </button>
            </div>

            ${
              fs.showComments
                ? `<div class="comment-drawer">
                    ${post.comments
                      .map((c) => `<div class="comment-item"><strong>${escapeHtml(c.user)}:</strong>${escapeHtml(c.text)}</div>`)
                      .join("")}
                  </div>`
                : ""
            }

            ${
              !fs.judged
                ? `<div class="judge-row">
                    <button type="button" class="btn-believe" data-act="judge" data-choice="believe" data-id="${post.id}">👍 เชื่อ</button>
                    <button type="button" class="btn-doubt" data-act="judge" data-choice="doubt" data-id="${post.id}">🚫 ไม่เชื่อ</button>
                  </div>`
                : `<div class="verdict-box ${fs.ok ? "ok" : "bad"}">
                    <strong>${post.isReal ? "✔ ข่าวจริง" : "✖ ข่าวปลอม / หลอก"} · ${fs.ok ? "คุณตอบถูก (+5)" : "ตอบพลาด (-5)"}</strong>
                    ${escapeHtml(fs.ok ? post.explainRight : post.explainWrong)}
                  </div>
                  ${(!fs.ok || (fs.shared && !post.isReal)) && post.impactRipple ? renderRippleCard(post.impactRipple) : ""}`
            }
          </article>
        `;
      })
      .join("");

    const phone = $("phone-screen");
    const prevScroll = phone.scrollTop;
    phone.innerHTML = `
      <div class="fb-header">
        <span class="fb-brand">BMPbook</span>
        <span class="fb-progress">ตรวจแล้ว ${judgedCount}/${plan.feedPosts.length}</span>
      </div>
      <div class="fb-feed">${postsHtml}</div>
      ${
        allDone
          ? `<div class="feed-next-wrap">
              <button type="button" id="btn-start-scenarios" class="btn-primary feed-next-btn">
                ไปสถานการณ์ระหว่างวัน ›
              </button>
            </div>`
          : ""
      }
    `;
    phone.scrollTop = prevScroll;

    phone.querySelectorAll("[data-act]").forEach((btn) => {
      btn.addEventListener("click", () => handleFeedAction(btn.dataset.id, btn.dataset.act, btn.dataset.choice));
    });

    const nextBtn = $("btn-start-scenarios");
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        AUDIO.tap();
        state.phase = "scenario";
        state.scenarioIdx = 0;
        const sc = currentPlan().scenarios[0];
        setMentor("neutral", `ช่วงระหว่างวันแล้วครับ! มีข้อความเข้ามาจาก “${sc.sender}” อ่านดีๆ หรือกดตรวจเช็กแหล่งข่าวก่อนตัดสินใจได้เลย`, "sys_scenario_start");
        renderGame();
        showBanner("💬", sc.app, sc.sender + ": มีข้อความใหม่");
        saveState();
      });
    }
  }

  function handleFeedAction(postId, act, choice) {
    const plan = currentPlan();
    const post = plan.feedPosts.find((p) => p.id === postId);
    if (!post) return;
    if (!state.feedState[postId]) state.feedState[postId] = {};
    const fs = state.feedState[postId];

    if (act === "comment") {
      AUDIO.tap();
      fs.showComments = !fs.showComments;
      renderFeed();
      return;
    }

    if (act === "like" && !fs.liked) {
      fs.liked = true;
      if (!post.isReal) {
        state.score += CFG.scoring.feedLikeFake;
        AUDIO.wrong();
        popFloat(`${CFG.scoring.feedLikeFake} กดไลก์ข่าวปลอม`, false);
        setMentor("worried", "เอ๊ะ! การกดถูกใจโพสต์ข่าวปลอมจะช่วยให้อัลกอริทึมดันข่าวนี้ให้คนอื่นเห็นมากขึ้นนะครับ", "sys_like_fake");
      } else {
        state.score += CFG.scoring.feedLikeReal;
        AUDIO.tap();
        popFloat(`+${CFG.scoring.feedLikeReal} ไลก์ข่าวจริง`, true);
      }
      updateHud();
      renderFeed();
      saveState();
      return;
    }

    if (act === "share" && !fs.shared) {
      fs.shared = true;
      if (!post.isReal) {
        state.score += CFG.scoring.feedShareFake;
        state.trust = clampTrust(state.trust + CFG.scoring.trustPenaltyFeedShareFake);
        state.fakeShares += 1;
        AUDIO.wrong();
        popFloat(`${CFG.scoring.feedShareFake} แชร์ข่าวปลอม!`, false);
        setMentor("worried", `อุ๊ย! คุณเผลอแชร์ข่าวปลอมออกไปแล้ว ความน่าเชื่อถือลดลง ${Math.abs(CFG.scoring.trustPenaltyFeedShareFake)} แต้ม ดูคลื่นผลกระทบด้านล่างได้เลยครับ`, "sys_share_fake");
      } else if (post.isWarning) {
        state.score += CFG.scoring.feedShareWarning;
        state.trust = clampTrust(state.trust + 2);
        AUDIO.success();
        popFloat(`+${CFG.scoring.feedShareWarning} แชร์เตือนภัย!`, true);
        setMentor("happy", "เยี่ยมมาก! การแชร์โพสต์เตือนภัยจากแหล่งทางการช่วยปกป้องเพื่อนๆ และครอบครัวได้ด้วยครับ", "sys_share_warning");
      } else {
        state.score += CFG.scoring.feedShareReal;
        AUDIO.success();
        popFloat(`+${CFG.scoring.feedShareReal} แชร์ข่าวจริง`, true);
        setMentor("happy", "แชร์ข้อมูลจริงที่มีประโยชน์ ถือว่าช่วยสังคมได้ดีครับ!", "sys_share_real");
      }
      updateHud();
      renderFeed();
      saveState();
      checkTrustDepleted();
      return;
    }

    if (act === "judge" && !fs.judged) {
      const believed = choice === "believe";
      const ok = believed === post.isReal;
      fs.judged = choice;
      fs.ok = ok;
      if (ok) {
        state.score += CFG.scoring.feedCorrect;
        state.trust = clampTrust(state.trust + CFG.scoring.trustBonusCorrect);
        AUDIO.success();
        popFloat(`+${CFG.scoring.feedCorrect} คะแนน`, true);
        setMentor("happy", post.explainRight, `${post.id}_ok`);
      } else {
        state.score += CFG.scoring.feedWrong;
        state.trust = clampTrust(state.trust + CFG.scoring.trustPenaltyFeedWrong);
        AUDIO.wrong();
        popFloat(`${CFG.scoring.feedWrong} คะแนน`, false);
        setMentor("worried", post.explainWrong, `${post.id}_bad`);
      }
      updateHud();
      renderFeed();
      saveState();
      checkTrustDepleted();
    }
  }

  function renderScenario() {
    const plan = currentPlan();
    const sc = plan.scenarios[state.scenarioIdx];
    if (!sc) return;

    if (!state.scenarioState[sc.id]) {
      state.scenarioState[sc.id] = { verifiedIds: [], answer: null, ok: null };
    }
    const ss = state.scenarioState[sc.id];

    const verifyRepliesHtml = ss.verifiedIds
      .map((srcId) => {
        const src = DATA.trustedSources.find((s) => s.id === srcId);
        const reply = sc.verifyReplies?.[srcId] || src?.defaultNote || "ไม่มีข้อมูลเพิ่มเติมจากแหล่งนี้เกี่ยวกับเรื่องนี้";
        const isUseful = sc.usefulVerifyIds.includes(srcId);
        return `
          <div class="verify-reply-box">
            <strong>${src ? src.icon + " " + escapeHtml(src.name) : "ผลตรวจสอบ"} ${isUseful ? "· ✔ ตรงประเด็น" : "· ข้อมูลทั่วไป"}</strong>
            ${escapeHtml(reply)}
          </div>
        `;
      })
      .join("");

    const phone = $("phone-screen");
    phone.innerHTML = `
      <div class="chat-header">
        <div class="post-avatar" style="background:${sc.avatarBg}; width:36px; height:36px; font-size:17px;">${sc.avatar}</div>
        <div class="chat-meta">
          <strong>${escapeHtml(sc.sender)}</strong>
          <small>${escapeHtml(sc.app)} · ${sc.time}</small>
        </div>
        <span class="chat-progress">เคส ${state.scenarioIdx + 1}/${plan.scenarios.length}</span>
      </div>

      <div class="chat-body">
        <div class="context-card">📌 <strong>บริบท:</strong> ${escapeHtml(sc.context)}</div>
        ${sc.messages.map((m) => `<div class="msg-bubble">${escapeHtml(m.text)}</div>`).join("")}
        ${renderAttachment(sc.attachment)}
        ${verifyRepliesHtml}
        ${
          ss.answer
            ? `<div class="stamp-wrap ${ss.ok ? "ok" : "bad"}">
                <span class="stamp-mark ${ss.ok ? "ok" : "bad"}">${sc.isReal ? "ของจริง!" : "ข่าวปลอม / อันตราย!"}</span>
                <div class="stamp-desc">
                  <strong>${ss.ok ? "✔ ตัดสินใจถูก (+10 คะแนน)" : "✖ ตัดสินใจพลาด (-5 คะแนน)"}</strong><br/>
                  ${escapeHtml(ss.ok ? sc.consequenceRight : sc.consequenceWrong)}
                </div>
                ${!ss.ok && sc.impactRipple ? renderRippleCard(sc.impactRipple) : ""}
              </div>`
            : ""
        }
      </div>

      <div class="scenario-actions">
        ${
          !ss.answer
            ? `<button type="button" class="btn-sc-accept" id="btn-sc-accept">✅ ${escapeHtml(sc.doLabel)}</button>
               <button type="button" class="btn-sc-reject" id="btn-sc-reject">⛔ ${escapeHtml(sc.dontLabel)}</button>
               <button type="button" class="btn-sc-verify" id="btn-sc-verify" ${state.checksLeft <= 0 ? "disabled" : ""}>
                 🔎 ไม่แน่ใจ? ตรวจเช็กแหล่งข่าว (เหลือ ${state.checksLeft} ครั้ง)
               </button>`
            : `<button type="button" class="btn-primary" id="btn-sc-next">
                 ${state.scenarioIdx + 1 < plan.scenarios.length ? "ไปสถานการณ์ถัดไป ›" : "ดูสรุปท้ายแผนนี้ ›"}
               </button>`
        }
      </div>
    `;

    phone.scrollTop = ss.answer ? phone.scrollHeight : 0;

    if (!ss.answer) {
      $("btn-sc-accept").addEventListener("click", () => handleScenarioChoice("accept"));
      $("btn-sc-reject").addEventListener("click", () => handleScenarioChoice("reject"));
      $("btn-sc-verify").addEventListener("click", openVerifyModal);
    } else {
      $("btn-sc-next").addEventListener("click", () => {
        AUDIO.tap();
        if (state.scenarioIdx + 1 < plan.scenarios.length) {
          state.scenarioIdx += 1;
          const nextSc = plan.scenarios[state.scenarioIdx];
          setMentor("neutral", `สถานการณ์ใหม่จาก “${nextSc.sender}” ครับ! อ่านให้รอบคอบแล้วเลือกคำตอบที่ดีที่สุด`, "sys_scenario_next");
          renderGame();
          showBanner("🔔", nextSc.app, nextSc.sender);
        } else {
          finishCurrentPlan();
        }
        saveState();
      });
    }
  }

  function handleScenarioChoice(choice) {
    const plan = currentPlan();
    const sc = plan.scenarios[state.scenarioIdx];
    const ss = state.scenarioState[sc.id];
    if (!sc || ss.answer) return;

    const ok = choice === sc.rightAction;
    ss.answer = choice;
    ss.ok = ok;
    AUDIO.stamp();

    if (ok) {
      state.score += CFG.scoring.scenarioCorrect;
      state.trust = clampTrust(state.trust + CFG.scoring.trustBonusCorrect);
      setTimeout(() => AUDIO.success(), 120);
      popFloat(`+${CFG.scoring.scenarioCorrect} คะแนน`, true);
      setMentor("happy", sc.mentorRight, `${sc.id}_ok`);
    } else {
      state.score += CFG.scoring.scenarioWrong;
      state.trust = clampTrust(state.trust + CFG.scoring.trustPenaltyScenarioWrong);
      if (!sc.isReal) state.fakeShares += 1;
      setTimeout(() => AUDIO.wrong(), 120);
      popFloat(`${CFG.scoring.scenarioWrong} · ความน่าเชื่อถือ ${CFG.scoring.trustPenaltyScenarioWrong}`, false);
      setMentor("worried", sc.mentorWrong, `${sc.id}_bad`);
    }

    updateHud();
    renderScenario();
    saveState();
    checkTrustDepleted();
  }

  function checkTrustDepleted() {
    if (state.trust <= 0) {
      setTimeout(() => {
        finishSession(true);
      }, 950);
    }
  }

  function computePlanStats(plan) {
    const items = [];
    let okCount = 0;
    plan.feedPosts.forEach((p) => {
      const ok = !!state.feedState[p.id]?.ok;
      if (ok) okCount += 1;
      items.push({ label: `[ฟีด] ${p.author}`, ok, real: p.isReal });
    });
    plan.scenarios.forEach((s) => {
      const ok = !!state.scenarioState[s.id]?.ok;
      if (ok) okCount += 1;
      items.push({ label: `[เคส] ${s.sender}`, ok, real: s.isReal });
    });
    return { ok: okCount, total: items.length, items };
  }

  function finishCurrentPlan() {
    const plan = currentPlan();
    const summary = computePlanStats(plan);
    state.planHistory[plan.id] = summary;
    state.phase = "night";
    setMentor(summary.ok >= Math.ceil(summary.total * 0.7) ? "happy" : "neutral", plan.mentorWrap, `p${plan.dayNumber}_wrap`);
    AUDIO.fanfare();
    renderGame();
    saveState();
  }

  function renderNight() {
    const plan = currentPlan();
    const summary = state.planHistory[plan.id] || computePlanStats(plan);
    const hasNext = state.planIdx + 1 < state.planIds.length;

    $("phone-screen").innerHTML = `
      <div class="night-screen">
        <div>
          <div class="night-title">🌙 จบ${escapeHtml(plan.dayLabel)}</div>
          <div class="night-sub">ตอบถูก ${summary.ok}/${summary.total} ข้อ · ความน่าเชื่อถือ ${state.trust}/100</div>
        </div>

        <div class="night-list">
          ${summary.items
            .map(
              (it) => `
              <div class="night-item ${it.ok ? "ok" : "bad"}">
                <span>${it.ok ? "✔" : "✖"}</span>
                <span>${escapeHtml(it.label)} <small style="opacity:.75">(${it.real ? "จริง" : "ปลอม"})</small></span>
              </div>`
            )
            .join("")}
        </div>

        <div class="night-wrap">
          👨‍🏫 <strong>ครูเจษ:</strong> ${escapeHtml(plan.mentorWrap)}
        </div>

        <button type="button" id="btn-night-next" class="btn-primary" style="margin-top:auto;">
          ${hasNext ? "ไปแผนถัดไป ›" : "ดูบัตรสรุปผล & ส่งคะแนน ›"}
        </button>
      </div>
    `;

    $("btn-night-next").addEventListener("click", () => {
      AUDIO.tap();
      if (hasNext) {
        state.planIdx += 1;
        state.phase = "feed";
        state.scenarioIdx = 0;
        state.checksLeft = CFG.dailyChecks;
        const nextPlan = currentPlan();
        showSplash(
          `แผนที่ ${state.planIdx + 1} จาก ${state.planIds.length}`,
          nextPlan.title,
          nextPlan.subtitle,
          () => {
            setMentor("neutral", nextPlan.mentorIntro, `p${nextPlan.dayNumber}_intro`);
            renderGame();
            saveState();
          }
        );
      } else {
        finishSession(false);
      }
    });
  }

  function renderGame() {
    showScreen("game");
    updateHud();
    if (state.phase === "feed") renderFeed();
    else if (state.phase === "scenario") renderScenario();
    else if (state.phase === "night") renderNight();
  }

  function buildResultPayload(studentName, classroom, studentNo) {
    let correctCount = 0;
    let totalCount = 0;
    const topicScores = { plan1: "-", plan2: "-", plan3: "-" };

    state.planIds.forEach((pid) => {
      const plan = DATA.plans.find((p) => p.id === pid);
      const summary = state.planHistory[pid] || computePlanStats(plan);
      correctCount += summary.ok;
      totalCount += summary.total;
      topicScores[pid] = `${summary.ok}/${summary.total}`;
    });

    const accuracyPct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
    let stars = 1;
    if (accuracyPct >= 85 && state.trust >= 70) stars = 3;
    else if (accuracyPct >= 60 && state.trust >= 35) stars = 2;

    const rankObj =
      CFG.titles.find((t) => stars >= t.minStars && state.trust >= t.minTrust) ||
      CFG.titles[CFG.titles.length - 1];

    const modeLabel =
      state.mode === "all"
        ? "ครบทั้ง 3 แผน (ม.3)"
        : (DATA.plans.find((p) => p.id === state.mode)?.dayLabel || state.mode) + " (เดี่ยว)";

    return {
      sessionId: state.sessionId,
      modeLabel,
      studentName: studentName || "",
      classroom: classroom || "ม.3/1",
      studentNo: studentNo || "",
      score: state.score,
      trust: state.trust,
      stars,
      rankBadge: rankObj.badge,
      rankTitle: rankObj.name,
      rankDesc: rankObj.desc,
      correctCount,
      totalCount,
      accuracyPct,
      topicScores,
      fakeShares: state.fakeShares,
      usefulChecks: state.usefulChecks,
      userAgentShort: /Mobile|Android|iPhone/i.test(navigator.userAgent) ? "Mobile" : "Desktop"
    };
  }

  function finishSession(earlyEnd) {
    state.phase = "end";
    saveState();
    AUDIO.fanfare();

    const payload = buildResultPayload(
      $("inp-student-name").value.trim(),
      $("inp-classroom").value,
      $("inp-student-no").value.trim()
    );
    lastResultPayload = payload;

    $("end-badge").textContent = earlyEnd ? "⚠️" : payload.rankBadge;
    $("end-stars").textContent = [1, 2, 3].map((i) => (i <= payload.stars ? "★" : "☆")).join("");
    $("end-rank").textContent = earlyEnd ? "ความน่าเชื่อถือหมดแล้ว! ลองใหม่อีกครั้งนะ" : payload.rankTitle;
    $("end-desc").textContent = earlyEnd
      ? "ข่าวปลอมแพร่กระจายเร็วมาก รอบหน้าลองใช้โควตาตรวจเช็กแหล่งข่าวและคู่มือในกระเป๋าดูก่อนกดนะครับ!"
      : payload.rankDesc;

    $("end-score").textContent = String(payload.score);
    $("end-trust").textContent = `${payload.trust}/100`;
    $("end-accuracy").textContent = `${payload.accuracyPct}%`;
    $("end-checks-stat").textContent = `${payload.usefulChecks} ครั้ง`;

    $("end-topic-grid").innerHTML = DATA.plans
      .map(
        (p) => `
        <div class="topic-card">
          <strong>${escapeHtml(p.dayLabel)} · ${escapeHtml(p.dayShort)}</strong>
          <span>${payload.topicScores[p.id] !== "-" ? "ถูก " + payload.topicScores[p.id] + " ข้อ" : "ไม่ได้เลือกเล่น"}</span>
        </div>`
      )
      .join("");

    $("debrief-list").innerHTML = DATA.debriefQuestions.map((q) => `<li>${escapeHtml(q)}</li>`).join("");
    $("submit-status").classList.add("hidden");
    $("btn-submit-sheet").disabled = false;
    $("btn-submit-sheet").textContent = "📤 ส่งคะแนนเข้า Google Sheets";

    showScreen("end");
  }

  /* ==================== Modals ==================== */
  function openVerifyModal() {
    if (state.checksLeft <= 0) return;
    AUDIO.callRing();
    $("verify-remaining-label").textContent = `เหลือโควตาวันนี้ ${state.checksLeft} ครั้ง`;
    const plan = currentPlan();
    const sc = plan.scenarios[state.scenarioIdx];
    const ss = state.scenarioState[sc.id];

    $("verify-list").innerHTML = DATA.trustedSources
      .map((src) => {
        const already = ss.verifiedIds.includes(src.id);
        return `
          <button type="button" class="verify-btn" data-src="${src.id}" ${already ? "disabled style='opacity:0.55'" : ""}>
            <span class="source-icon">${src.icon}</span>
            <div>
              <strong>${escapeHtml(src.name)} ${already ? "(เช็กแล้ว)" : ""}</strong>
              <small>${escapeHtml(src.handle)}</small>
            </div>
          </button>
        `;
      })
      .join("");

    $("verify-list").querySelectorAll("[data-src]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const srcId = btn.dataset.src;
        if (ss.verifiedIds.includes(srcId) || state.checksLeft <= 0) return;
        state.checksLeft -= 1;
        ss.verifiedIds.push(srcId);
        const isUseful = sc.usefulVerifyIds.includes(srcId);
        if (isUseful) {
          state.score += CFG.scoring.verifyUseful;
          state.usefulChecks += 1;
          AUDIO.success();
          popFloat(`+${CFG.scoring.verifyUseful} เช็กถูกจุด!`, true);
          setMentor("happy", "เก่งมาก! คุณเลือกสอบถามแหล่งข้อมูลที่เกี่ยวข้องได้ตรงจุด อ่านคำตอบในแชตแล้วตัดสินใจได้เลยครับ", "sys_verify_ok");
        } else {
          AUDIO.tap();
          setMentor("neutral", "แหล่งนี้ยังไม่ใช่ผู้ดูแลโดยตรง ลองอ่านข้อมูลที่ได้รับแล้ววิเคราะห์จากเบาะแสในแชตดูนะครับ", "sys_verify_general");
        }
        $("modal-verify").classList.add("hidden");
        updateHud();
        renderScenario();
        saveState();
      });
    });

    $("modal-verify").classList.remove("hidden");
  }

  function renderBagContent() {
    document.querySelectorAll(".bag-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.bagTab === activeBagTab);
    });

    const box = $("bag-content");
    if (activeBagTab === "notebook") {
      const tab = DATA.notebookTabs.find((t) => t.id === activeNbTab) || DATA.notebookTabs[0];
      box.innerHTML = `
        <div class="nb-subtabs">
          ${DATA.notebookTabs
            .map(
              (t) => `<button type="button" class="nb-subtab ${t.id === activeNbTab ? "active" : ""}" data-nb="${t.id}">${t.icon} ${escapeHtml(t.label)}</button>`
            )
            .join("")}
        </div>
        <div class="nb-paper">
          <ol class="nb-list">
            ${tab.rules.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}
          </ol>
        </div>
      `;
      box.querySelectorAll("[data-nb]").forEach((btn) => {
        btn.addEventListener("click", () => {
          AUDIO.tap();
          activeNbTab = btn.dataset.nb;
          renderBagContent();
        });
      });
    } else if (activeBagTab === "sources") {
      box.innerHTML = DATA.trustedSources
        .map(
          (s) => `
          <div class="source-item">
            <span class="source-icon">${s.icon}</span>
            <div class="source-body">
              <strong>${escapeHtml(s.name)}</strong>
              <div class="src-handle">${escapeHtml(s.handle)}</div>
              <p>${escapeHtml(s.defaultNote)}</p>
            </div>
          </div>`
        )
        .join("");
    } else if (activeBagTab === "card") {
      box.innerHTML = `
        <div class="flip-stage" id="flip-card">
          <div class="flip-inner">
            <div class="flip-face flip-front">
              <div class="card-chip-line">
                <span>BMP FACT-CHECKER CARD</span>
                <span>ม.3</span>
              </div>
              <div>
                <div style="font-size:32px; margin-bottom:6px;">🛡️🔎</div>
                <div class="card-main-name">บัตรนักสืบสื่อ BMP</div>
                <div class="card-sub-name">โรงเรียนเบญจมเทพอุทิศจังหวัดเพชรบุรี</div>
              </div>
              <div class="card-chip-line">
                <span>หยุด · ส่อง · เช็ก · คิด · ช่วย</span>
                <span>แตะเพื่อพลิก ↻</span>
              </div>
            </div>
            <div class="flip-face flip-back">
              <div style="font-weight:800; color:#10204f; font-size:14px; margin-bottom:4px;">📋 สูตรลัด 5 เช็กก่อนแชร์</div>
              <div class="card-check-list">
                ${DATA.cardChecklist
                  .map((c, i) => `<div><strong>${i + 1}. ${escapeHtml(c.key)}:</strong> ${escapeHtml(c.desc)}</div>`)
                  .join("")}
              </div>
              <div style="font-size:10.5px; color:#64748b; text-align:right; margin-top:4px;">สายด่วนตำรวจไซเบอร์ 1441 · แตะเพื่อพลิกกลับ</div>
            </div>
          </div>
        </div>
        <div class="flip-hint">แตะที่บัตรเพื่อดูสูตรลัด 5 เช็กก่อนแชร์</div>
      `;
      $("flip-card").addEventListener("click", () => {
        AUDIO.flip();
        $("flip-card").classList.toggle("flipped");
      });
    }
  }

  function startMode(mode) {
    AUDIO.unlockSpeech();
    AUDIO.tap();
    state = createFreshState(mode);
    const plan = currentPlan();
    showSplash(
      mode === "all" ? `แผนที่ 1 จาก ${state.planIds.length}` : plan.dayLabel,
      plan.title,
      plan.subtitle,
      () => {
        setMentor("neutral", plan.mentorIntro, `p${plan.dayNumber}_intro`, true);
        renderGame();
        saveState();
      }
    );
  }

  function bindEvents() {
    document.querySelectorAll(".mode-card[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => startMode(btn.dataset.mode));
    });

    $("btn-resume").addEventListener("click", () => {
      const saved = loadSavedState();
      if (!saved) return;
      AUDIO.unlockSpeech();
      AUDIO.tap();
      state = saved;
      setMentor(state.mentorMood, state.mentorText || currentPlan().mentorIntro, state.mentorAudioKey || `p${currentPlan().dayNumber}_intro`, true);
      renderGame();
    });

    $("btn-mute").addEventListener("click", () => {
      const m = AUDIO.toggleMute();
      $("btn-mute").textContent = m ? "🔇" : "🔊";
    });

    $("btn-speak-again").addEventListener("click", () => {
      AUDIO.unlockSpeech();
      if (state && (state.mentorAudioKey || state.mentorText)) {
        AUDIO.playClip(state.mentorAudioKey, state.mentorText);
      }
    });
    $("btn-speak-stop").addEventListener("click", () => AUDIO.stopSpeech());
    $("btn-m-speak-again").addEventListener("click", () => {
      AUDIO.unlockSpeech();
      if (state && (state.mentorAudioKey || state.mentorText)) {
        AUDIO.playClip(state.mentorAudioKey, state.mentorText);
      }
    });
    $("btn-m-speak-stop").addEventListener("click", () => AUDIO.stopSpeech());

    $("btn-exit").addEventListener("click", () => {
      AUDIO.stopSpeech();
      AUDIO.tap();
      saveState();
      showScreen("start");
      const saved = loadSavedState();
      $("resume-bar").classList.toggle("hidden", !saved);
    });

    $("btn-bag").addEventListener("click", () => {
      AUDIO.tap();
      renderBagContent();
      $("modal-bag").classList.remove("hidden");
    });

    $("btn-m-bag").addEventListener("click", () => {
      AUDIO.tap();
      renderBagContent();
      $("modal-bag").classList.remove("hidden");
    });

    $("btn-m-mentor").addEventListener("click", () => {
      AUDIO.tap();
      $("modal-mentor").classList.remove("hidden");
    });

    document.querySelectorAll(".bag-tab").forEach((t) => {
      t.addEventListener("click", () => {
        AUDIO.tap();
        activeBagTab = t.dataset.bagTab;
        renderBagContent();
      });
    });

    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => {
        AUDIO.tap();
        $(btn.dataset.close).classList.add("hidden");
      });
    });

    document.querySelectorAll(".modal-backdrop").forEach((bd) => {
      bd.addEventListener("click", (e) => {
        if (e.target === bd) bd.classList.add("hidden");
      });
    });

    // Teacher settings modal
    $("btn-teacher").addEventListener("click", () => {
      AUDIO.tap();
      populateVoiceControls();
      $("inp-sheet-url").value = SHEETS.getWebhookUrl();
      $("teacher-url-feedback").classList.add("hidden");
      $("modal-teacher").classList.remove("hidden");
    });

    $("chk-voice-enabled").addEventListener("change", (e) => {
      AUDIO.setVoiceEnabled(e.target.checked);
    });
    $("chk-tts-fallback").addEventListener("change", (e) => {
      AUDIO.setTtsFallbackEnabled(e.target.checked);
      populateVoiceControls();
    });
    $("sel-voice").addEventListener("change", (e) => {
      AUDIO.setPreferredVoiceURI(e.target.value);
      populateVoiceControls();
    });
    $("rng-voice-rate").addEventListener("input", (e) => {
      AUDIO.setRate(e.target.value);
      $("voice-rate-label").textContent = AUDIO.getRate().toFixed(2) + "x";
    });
    $("btn-test-voice").addEventListener("click", async () => {
      AUDIO.unlockSpeech();
      const hint = $("voice-hint");
      hint.textContent = "⏳ กำลังทดลองเล่นไฟล์ audio/sys_test.mp3 ...";
      const res = await AUDIO.playClip(
        "sys_test",
        "สวัสดีครับนักเรียนชั้น ม.3 โรงเรียนเบญจมเทพอุทิศจังหวัดเพชรบุรี ครูเจษพร้อมพาทุกคนไปจับโป๊ะข่าวปลอมแล้วครับ!"
      );
      if (res.source === "mp3") {
        hint.textContent = "✓ เล่นไฟล์จริง audio/sys_test.mp3 สำเร็จแล้ว!";
      } else if (res.source === "tts") {
        hint.textContent = "⚠️ ยังไม่พบไฟล์ audio/sys_test.mp3 จึงเล่นเสียงสำรอง TTS แทน";
      } else {
        hint.textContent = "ℹ️ ยังไม่พบไฟล์ audio/sys_test.mp3 ในโฟลเดอร์ audio/ (วางไฟล์ MP3 ตามรายชื่อใน AUDIO_SCRIPT.md ได้เลยครับ)";
      }
    });

    $("btn-save-sheet-url").addEventListener("click", () => {
      const url = $("inp-sheet-url").value.trim();
      const fb = $("teacher-url-feedback");
      fb.classList.remove("hidden", "ok", "err", "info");
      if (url && !SHEETS.isValidAppsScriptUrl(url)) {
        fb.classList.add("err");
        fb.textContent = "รูปแบบ URL ไม่ถูกต้อง ต้องเป็น https://script.google.com/macros/s/.../exec";
        return;
      }
      SHEETS.saveWebhookUrl(url);
      updateSheetStatusPill();
      fb.classList.add("ok");
      fb.textContent = url ? "บันทึก URL เรียบร้อยแล้ว!" : "ล้างค่า URL แล้ว";
      AUDIO.success();
    });

    $("btn-clear-sheet-url").addEventListener("click", () => {
      $("inp-sheet-url").value = "";
      SHEETS.saveWebhookUrl("");
      updateSheetStatusPill();
      const fb = $("teacher-url-feedback");
      fb.classList.remove("hidden", "ok", "err");
      fb.classList.add("info");
      fb.textContent = "ล้างค่า URL ในเครื่องนี้แล้ว";
    });

    // End screen actions
    $("btn-submit-sheet").addEventListener("click", async () => {
      const name = $("inp-student-name").value.trim();
      const cls = $("inp-classroom").value;
      const no = $("inp-student-no").value.trim();
      const statusEl = $("submit-status");

      if (!name || !no) {
        statusEl.className = "submit-status err";
        statusEl.textContent = "กรุณากรอกชื่อ-นามสกุล และเลขที่ให้ครบก่อนกดส่งนะครับ";
        statusEl.classList.remove("hidden");
        return;
      }

      const payload = buildResultPayload(name, cls, no);
      lastResultPayload = payload;

      const btn = $("btn-submit-sheet");
      btn.disabled = true;
      btn.textContent = "กำลังส่งคะแนน...";
      statusEl.className = "submit-status info";
      statusEl.textContent = "กำลังเชื่อมต่อ Google Sheets...";
      statusEl.classList.remove("hidden");

      const res = await SHEETS.submitResult(payload);
      if (res.ok) {
        statusEl.className = "submit-status ok";
        statusEl.textContent = "✓ " + res.message;
        btn.textContent = "ส่งเรียบร้อยแล้ว ✓";
        AUDIO.success();
      } else {
        statusEl.className = "submit-status err";
        statusEl.textContent = "⚠️ " + res.message;
        btn.disabled = false;
        btn.textContent = "ลองส่งอีกครั้ง";
        AUDIO.wrong();
      }
    });

    $("btn-download-card").addEventListener("click", () => {
      const name = $("inp-student-name").value.trim() || "นักเรียน BMP";
      const cls = $("inp-classroom").value;
      const no = $("inp-student-no").value.trim() || "-";
      const payload = buildResultPayload(name, cls, no);
      lastResultPayload = payload;
      AUDIO.success();
      CARD.download(payload);
    });

    $("btn-play-again").addEventListener("click", () => {
      startMode(state ? state.mode : "all");
    });

    $("btn-back-home").addEventListener("click", () => {
      AUDIO.tap();
      showScreen("start");
      const saved = loadSavedState();
      $("resume-bar").classList.toggle("hidden", !saved);
    });
  }

  function init() {
    AUDIO.onSpeakingChange(syncSpeakingUI);
    updateSheetStatusPill();
    const saved = loadSavedState();
    $("resume-bar").classList.toggle("hidden", !saved);
    bindEvents();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
