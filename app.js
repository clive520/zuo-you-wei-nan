(() => {
  "use strict";

  const TIME_LIMIT_MS = 8000;
  const CORRECT_DELAY_MS = 800;
  const WRONG_DELAY_MS = 1500; // 依老師確認：答錯或逾時停留約 1.5 秒自動跳下一題

  const state = {
    nickname: "",
    selectedLessons: new Set(LESSONS.filter((l) => l.ready).map((l) => l.id)),
    questionCount: 20,
    soundEnabled: true,

    // 單局狀態
    deck: [],
    currentIndex: 0,
    score: 0,
    correctCount: 0,
    wrongRecords: [],
    totalElapsedMs: 0,

    // 計時器與鎖定
    isLocked: false,
    questionStartTime: 0,
    timerInterval: null,
    nextTimer: null,
    warnedThreeSec: false,
    leftOptionChar: "",
    rightOptionChar: ""
  };

  // DOM 元素快取
  const els = {
    screens: {
      setup: document.getElementById("screen-setup"),
      game: document.getElementById("screen-game"),
      result: document.getElementById("screen-result")
    },
    hudNickname: document.getElementById("hud-nickname"),
    hudNicknameText: document.getElementById("hud-nickname-text"),
    hudProgress: document.getElementById("hud-progress"),
    hudProgressText: document.getElementById("hud-progress-text"),
    hudScore: document.getElementById("hud-score"),
    hudScoreText: document.getElementById("hud-score-text"),
    soundToggle: document.getElementById("sound-toggle"),

    nicknameInput: document.getElementById("nickname-input"),
    lessonList: document.getElementById("lesson-list"),
    availableCount: document.getElementById("available-count"),
    setupError: document.getElementById("setup-error"),
    btnSelectSpecial: document.getElementById("btn-select-special"),
    btnSelectAll: document.getElementById("btn-select-all"),
    btnClearAll: document.getElementById("btn-clear-all"),
    btnStart: document.getElementById("btn-start"),

    timerText: document.getElementById("timer-text"),
    timerBar: document.getElementById("timer-bar"),
    questionLesson: document.getElementById("question-lesson"),
    questionVariant: document.getElementById("question-variant"),
    questionSentence: document.getElementById("question-sentence"),
    gameSpeech: document.getElementById("game-speech"),
    gameMascotImg: document.getElementById("game-mascot-img"),

    choiceLeft: document.getElementById("choice-left"),
    choiceRight: document.getElementById("choice-right"),
    choiceLeftChar: document.getElementById("choice-left-char"),
    choiceRightChar: document.getElementById("choice-right-char"),
    feedbackBanner: document.getElementById("feedback-banner"),
    feedbackText: document.getElementById("feedback-text"),

    resultRankBadge: document.getElementById("result-rank-badge"),
    resultGreeting: document.getElementById("result-greeting"),
    resultSpeech: document.getElementById("result-speech"),
    statCorrect: document.getElementById("stat-correct"),
    statAccuracy: document.getElementById("stat-accuracy"),
    statScore: document.getElementById("stat-score"),
    statTime: document.getElementById("stat-time"),
    reviewCountBadge: document.getElementById("review-count-badge"),
    reviewList: document.getElementById("review-list"),
    btnRetryWrong: document.getElementById("btn-retry-wrong"),
    btnPlayAgain: document.getElementById("btn-play-again"),
    btnBackSetup: document.getElementById("btn-back-setup")
  };

  // ===== Web Audio API 簡易音效 =====
  let audioCtx = null;
  function playTone(type) {
    if (!state.soundEnabled) return;
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume();
      }
      const now = audioCtx.currentTime;
      if (type === "correct") {
        [523.25, 659.25, 783.99].forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, now + i * 0.06);
          gain.gain.setValueAtTime(0.14, now + i * 0.06);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.18);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now + i * 0.06);
          osc.stop(now + i * 0.06 + 0.19);
        });
      } else if (type === "wrong") {
        [240, 180].forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(freq, now + i * 0.11);
          gain.gain.setValueAtTime(0.09, now + i * 0.11);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.18);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now + i * 0.11);
          osc.stop(now + i * 0.11 + 0.2);
        });
      } else if (type === "tick") {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, now);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.07);
      }
    } catch (_) {
      // 忽略瀏覽器音效限制
    }
  }

  // ===== 工具函式 =====
  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function showScreen(name) {
    Object.values(els.screens).forEach((s) => s.classList.remove("active"));
    els.screens[name].classList.add("active");

    const inGame = name === "game";
    els.hudNickname.classList.toggle("hidden", name === "setup");
    els.hudProgress.classList.toggle("hidden", !inGame);
    els.hudScore.classList.toggle("hidden", !inGame);
  }

  // ===== 畫面一：初始化設定頁 =====
  function renderLessons() {
    els.lessonList.innerHTML = "";
    LESSONS.forEach((lesson) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lesson-btn";
      if (!lesson.ready) {
        btn.classList.add("disabled");
        btn.disabled = true;
      } else {
        if (lesson.isSpecial) btn.classList.add("special-lesson");
        if (state.selectedLessons.has(lesson.id)) btn.classList.add("selected");
      }

      btn.innerHTML = `
        <span class="l-num">${lesson.number}${lesson.ready ? "" : "（建置中）"}</span>
        <span class="l-title">${lesson.title}</span>
      `;

      if (lesson.ready) {
        btn.addEventListener("click", () => {
          if (state.selectedLessons.has(lesson.id)) {
            state.selectedLessons.delete(lesson.id);
          } else {
            state.selectedLessons.add(lesson.id);
          }
          renderLessons();
          updateAvailableCount();
        });
      }
      els.lessonList.appendChild(btn);
    });
  }

  function getPoolBySelectedLessons() {
    return QUESTION_BANK.filter((q) => state.selectedLessons.has(q.lessonId));
  }

  function updateAvailableCount() {
    const pool = getPoolBySelectedLessons();
    els.availableCount.textContent = `${pool.length} 題`;
    els.setupError.textContent = "";
  }

  function initSetupEvents() {
    try {
      const savedName = localStorage.getItem("lr_dilemma_nickname");
      if (savedName) els.nicknameInput.value = savedName;
    } catch (_) {}

    document.querySelectorAll(".count-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".count-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.questionCount = Number(btn.dataset.count);
      });
    });

    els.btnSelectSpecial.addEventListener("click", () => {
      state.selectedLessons.clear();
      state.selectedLessons.add("SP01");
      renderLessons();
      updateAvailableCount();
    });

    els.btnSelectAll.addEventListener("click", () => {
      LESSONS.filter((l) => l.ready).forEach((l) => state.selectedLessons.add(l.id));
      renderLessons();
      updateAvailableCount();
    });

    els.btnClearAll.addEventListener("click", () => {
      state.selectedLessons.clear();
      renderLessons();
      updateAvailableCount();
    });

    els.soundToggle.addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      els.soundToggle.textContent = state.soundEnabled ? "🔊" : "🔇";
    });

    els.btnStart.addEventListener("click", () => {
      const nick = els.nicknameInput.value.trim();
      if (!nick) {
        els.setupError.textContent = "請先輸入你的暱稱喔！";
        els.nicknameInput.focus();
        return;
      }
      const pool = getPoolBySelectedLessons();
      if (pool.length === 0) {
        els.setupError.textContent = "請至少選擇一個已開放的課別範圍！";
        return;
      }
      state.nickname = nick;
      try {
        localStorage.setItem("lr_dilemma_nickname", nick);
      } catch (_) {}
      startNewGame(buildBalancedDeck(pool, state.questionCount));
    });
  }

  // 雙層隨機抽題：先依生字分組並組內洗牌，再輪流各抽 1 題，確保覆蓋不同生字且同字不重複同句
  function buildBalancedDeck(pool, targetCount) {
    const groups = new Map();
    pool.forEach((q) => {
      const key = `${q.lessonId}_${q.correct}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(q);
    });

    const shuffledGroups = shuffleArray(Array.from(groups.values())).map((g) => shuffleArray(g));
    const picked = [];
    let round = 0;
    while (picked.length < targetCount) {
      let addedInRound = false;
      for (const group of shuffledGroups) {
        if (round < group.length) {
          picked.push(group[round]);
          addedInRound = true;
          if (picked.length >= targetCount) break;
        }
      }
      if (!addedInRound) break;
      round++;
    }
    return shuffleArray(picked);
  }

  // ===== 畫面二：遊戲進行 =====
  function startNewGame(deck) {
    clearTimers();
    state.deck = deck;
    state.currentIndex = 0;
    state.score = 0;
    state.correctCount = 0;
    state.wrongRecords = [];
    state.totalElapsedMs = 0;
    state.isLocked = false;

    els.hudNicknameText.textContent = state.nickname;
    showScreen("game");
    renderCurrentQuestion();
  }

  function clearTimers() {
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
    if (state.nextTimer) {
      clearTimeout(state.nextTimer);
      state.nextTimer = null;
    }
  }

  const CHEER_LINES = [
    "這題選左還是右呢？加油！",
    "仔細看看句子意思喔！",
    "別被長得很像的字騙了！",
    "相信你的直覺，8 秒內出招！",
    "小賢班的同學一定沒問題！"
  ];

  function renderCurrentQuestion() {
    clearTimers();
    state.isLocked = false;
    state.warnedThreeSec = false;

    const q = state.deck[state.currentIndex];
    const total = state.deck.length;

    els.hudProgressText.textContent = `第 ${state.currentIndex + 1} / ${total} 題`;
    els.hudScoreText.textContent = `${state.score} 分`;

    els.questionLesson.textContent = q.lessonLabel;
    els.questionVariant.textContent = `同字題庫 #${q.variantIndex}/${q.totalVariants}`;

    const sentenceHtml = q.sentence.replace(
      /\{\?\}/g,
      '<span class="blank-box" id="active-blank">？</span>'
    );
    els.questionSentence.innerHTML = sentenceHtml;

    // 溜溜重置為待機圖與隨機加油台詞
    els.gameMascotImg.src = "assets/liuliu_front.png";
    els.gameMascotImg.classList.remove("cheer");
    const line = CHEER_LINES[Math.floor(Math.random() * CHEER_LINES.length)];
    els.gameSpeech.textContent = line.replace("小賢班的同學", state.nickname);

    // 左右選項隨機洗牌
    const correctOnLeft = Math.random() < 0.5;
    state.leftOptionChar = correctOnLeft ? q.correct : q.wrong;
    state.rightOptionChar = correctOnLeft ? q.wrong : q.correct;

    els.choiceLeftChar.textContent = state.leftOptionChar;
    els.choiceRightChar.textContent = state.rightOptionChar;

    [els.choiceLeft, els.choiceRight].forEach((btn) => {
      btn.disabled = false;
      btn.classList.remove("is-correct", "is-wrong", "is-dimmed");
    });

    els.feedbackBanner.className = "feedback-banner hidden";
    startQuestionTimer();
  }

  function startQuestionTimer() {
    state.questionStartTime = performance.now();
    updateTimerUI(TIME_LIMIT_MS);

    state.timerInterval = setInterval(() => {
      const elapsed = performance.now() - state.questionStartTime;
      const remaining = Math.max(0, TIME_LIMIT_MS - elapsed);
      updateTimerUI(remaining);

      if (remaining <= 3000 && !state.warnedThreeSec && remaining > 0) {
        state.warnedThreeSec = true;
        els.gameSpeech.textContent = "剩 3 秒囉！快選出答案！";
        playTone("tick");
      }

      if (remaining <= 0) {
        clearInterval(state.timerInterval);
        state.timerInterval = null;
        handleTimeout();
      }
    }, 50);
  }

  function updateTimerUI(remainingMs) {
    const ratio = remainingMs / TIME_LIMIT_MS;
    const sec = (remainingMs / 1000).toFixed(1);
    els.timerText.textContent = `⏱ ${sec} 秒`;
    els.timerBar.style.width = `${ratio * 100}%`;

    els.timerText.classList.remove("warning", "danger");
    els.timerBar.classList.remove("warning", "danger");

    if (remainingMs <= 2500) {
      els.timerText.classList.add("danger");
      els.timerBar.classList.add("danger");
    } else if (remainingMs <= 4500) {
      els.timerText.classList.add("warning");
      els.timerBar.classList.add("warning");
    }
  }

  function handleChoice(side) {
    if (state.isLocked) return;
    state.isLocked = true;
    clearInterval(state.timerInterval);
    state.timerInterval = null;

    const elapsed = Math.min(TIME_LIMIT_MS, performance.now() - state.questionStartTime);
    state.totalElapsedMs += elapsed;

    const q = state.deck[state.currentIndex];
    const chosenChar = side === "left" ? state.leftOptionChar : state.rightOptionChar;
    const isCorrect = chosenChar === q.correct;

    [els.choiceLeft, els.choiceRight].forEach((btn) => (btn.disabled = true));

    const chosenBtn = side === "left" ? els.choiceLeft : els.choiceRight;
    const otherBtn = side === "left" ? els.choiceRight : els.choiceLeft;

    document.querySelectorAll("#active-blank").forEach((el) => {
      el.textContent = q.correct;
      el.classList.add(isCorrect ? "filled-correct" : "filled-wrong");
    });

    if (isCorrect) {
      state.correctCount++;
      state.score += 10;
      els.hudScoreText.textContent = `${state.score} 分`;

      chosenBtn.classList.add("is-correct");
      otherBtn.classList.add("is-dimmed");

      els.gameMascotImg.src = "assets/liuliu_walk.gif";
      els.gameMascotImg.classList.add("cheer");
      els.gameSpeech.textContent = "答對了！太厲害啦～";

      els.feedbackBanner.className = "feedback-banner ok";
      els.feedbackText.textContent = `✅ 答對了！「${q.correct}」完全正確！`;
      playTone("correct");

      state.nextTimer = setTimeout(goNextQuestion, CORRECT_DELAY_MS);
    } else {
      chosenBtn.classList.add("is-wrong");
      otherBtn.classList.add("is-correct");

      els.gameSpeech.textContent = `哎呀！正確是「${q.correct}」，不是「${q.wrong}」喔！`;
      els.feedbackBanner.className = "feedback-banner bad";
      els.feedbackText.textContent = `❌ 答錯了！正確國字是「${q.correct}」（干擾字：${q.wrong}）`;
      playTone("wrong");

      state.wrongRecords.push({
        question: q,
        chosenChar,
        timeout: false
      });

      state.nextTimer = setTimeout(goNextQuestion, WRONG_DELAY_MS);
    }
  }

  function handleTimeout() {
    if (state.isLocked) return;
    state.isLocked = true;
    state.totalElapsedMs += TIME_LIMIT_MS;

    const q = state.deck[state.currentIndex];
    [els.choiceLeft, els.choiceRight].forEach((btn) => {
      btn.disabled = true;
      const char = btn === els.choiceLeft ? state.leftOptionChar : state.rightOptionChar;
      if (char === q.correct) {
        btn.classList.add("is-correct");
      } else {
        btn.classList.add("is-dimmed");
      }
    });

    document.querySelectorAll("#active-blank").forEach((el) => {
      el.textContent = q.correct;
      el.classList.add("filled-wrong");
    });

    els.gameSpeech.textContent = `時間到囉！這題要選「${q.correct}」喔！`;
    els.feedbackBanner.className = "feedback-banner bad";
    els.feedbackText.textContent = `⏰ 超過 8 秒未作答！正確國字是「${q.correct}」`;
    playTone("wrong");

    state.wrongRecords.push({
      question: q,
      chosenChar: null,
      timeout: true
    });

    state.nextTimer = setTimeout(goNextQuestion, WRONG_DELAY_MS);
  }

  function goNextQuestion() {
    state.currentIndex++;
    if (state.currentIndex < state.deck.length) {
      renderCurrentQuestion();
    } else {
      showResultScreen();
    }
  }

  // ===== 畫面三：結算與錯題訂正 =====
  function showResultScreen() {
    clearTimers();
    showScreen("result");

    const total = state.deck.length;
    const accuracy = Math.round((state.correctCount / total) * 100);
    const totalSec = (state.totalElapsedMs / 1000).toFixed(1);

    els.statCorrect.textContent = `${state.correctCount} / ${total}`;
    els.statAccuracy.textContent = `${accuracy}%`;
    els.statScore.textContent = `${state.score} 分`;
    els.statTime.textContent = `${totalSec} 秒`;

    let rank = "🌱 生字小新手";
    let speech = "沒關係，把錯題看熟後再挑戰一次，你一定會進步！";
    if (accuracy === 100) {
      rank = "👑 完美生字宗師";
      speech = "太神啦！全部通關零失誤，溜溜為你拍拍手！";
    } else if (accuracy >= 85) {
      rank = "🌟 國語生字小達人";
      speech = "表現非常優秀！再把幾題易錯字記熟就無敵囉！";
    } else if (accuracy >= 65) {
      rank = "🦊 溜溜的好夥伴";
      speech = "表現不錯喔！多看幾次下面的錯題訂正會更穩！";
    }

    els.resultRankBadge.textContent = rank;
    els.resultGreeting.textContent = `${state.nickname}，挑戰完成！`;
    els.resultSpeech.textContent = speech;

    const wrongCount = state.wrongRecords.length;
    els.reviewCountBadge.textContent = wrongCount === 0 ? "完美通關！" : `共 ${wrongCount} 題需要訂正`;
    els.btnRetryWrong.classList.toggle("hidden", wrongCount === 0);

    els.reviewList.innerHTML = "";
    if (wrongCount === 0) {
      els.reviewList.innerHTML = `<div class="perfect-box">🎉 太棒了！本次測驗完全沒有錯題，繼續保持這個好手感！</div>`;
    } else {
      state.wrongRecords.forEach((rec, i) => {
        const q = rec.question;
        const filledSentence = q.sentence.replace(
          /\{\?\}/g,
          `<span class="ans-highlight">${q.correct}</span>`
        );
        const userStatus = rec.timeout
          ? `<span class="tag-wrong">⏰ 逾時未作答</span>`
          : `<span class="tag-wrong">✘ 你的選擇：${rec.chosenChar}</span>`;

        const tipHtml = q.tip
          ? `<div class="review-tip">💡 溜溜辨析小撇步：${q.tip}</div>`
          : "";

        const item = document.createElement("div");
        item.className = "review-item";
        item.innerHTML = `
          <div class="review-item-top">
            <span>第 ${i + 1} 題錯題 • ${q.lessonLabel}</span>
            <span>生字題庫 #${q.variantIndex}</span>
          </div>
          <p class="review-sentence">${filledSentence}</p>
          <div class="review-compare">
            <span class="tag-correct">✔ 正確國字：${q.correct}</span>
            ${userStatus}
          </div>
          ${tipHtml}
        `;
        els.reviewList.appendChild(item);
      });
    }
  }

  function initGameEvents() {
    els.choiceLeft.addEventListener("click", () => handleChoice("left"));
    els.choiceRight.addEventListener("click", () => handleChoice("right"));

    window.addEventListener("keydown", (e) => {
      if (!els.screens.game.classList.contains("active") || state.isLocked) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleChoice("left");
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleChoice("right");
      }
    });

    els.btnRetryWrong.addEventListener("click", () => {
      const retryDeck = shuffleArray(state.wrongRecords.map((r) => r.question));
      startNewGame(retryDeck);
    });

    els.btnPlayAgain.addEventListener("click", () => {
      const pool = getPoolBySelectedLessons();
      startNewGame(buildBalancedDeck(pool, state.questionCount));
    });

    els.btnBackSetup.addEventListener("click", () => {
      clearTimers();
      showScreen("setup");
    });
  }

  // ===== 啟動 =====
  renderLessons();
  updateAvailableCount();
  initSetupEvents();
  initGameEvents();
  showScreen("setup");
})();
