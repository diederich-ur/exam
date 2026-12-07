(() => {
  const {
    MAX_VIOLATIONS,
    EXAM_DURATION_SECONDS,
    COOLDOWN_MS,
    IDLE_TIMEOUT_SECONDS,
    HEARTBEAT_INTERVAL_MS,
    HEARTBEAT_DRIFT_LIMIT_MS
  } = window.EXAM_CONFIG;

  const QUESTIONS = window.EXAM_QUESTIONS;
  const Sync = window.ProctorSync;

  // =====================================================================
  // 1. ROLE-BASED LOGIN & NAVIGATION
  // =====================================================================
  const loginView = document.getElementById("loginView");
  const studentExamView = document.getElementById("studentExamView");
  const professorView = document.getElementById("professorView");

  const tabStudent = document.getElementById("tabStudent");
  const tabProfessor = document.getElementById("tabProfessor");
  const studentNameGroup = document.getElementById("studentNameGroup");
  const studentNameInput = document.getElementById("studentNameInput");
  const idFieldLabel = document.getElementById("idFieldLabel");
  const userIdInput = document.getElementById("userIdInput");
  const passwordInput = document.getElementById("passwordInput");
  const loginSubmitBtn = document.getElementById("loginSubmitBtn");
  const loginError = document.getElementById("loginError");
  const helpToggleBtn = document.getElementById("helpToggleBtn");
  const helpBox = document.getElementById("helpBox");
  const helpArrow = document.getElementById("helpArrow");

  let selectedRole = "student";
  let currentStudent = null;
  let currentProfessor = null;

  function setRoleTab(role) {
    selectedRole = role;
    loginError.classList.add("hidden");

    if (role === "student") {
      tabStudent.classList.add("active");
      tabStudent.setAttribute("aria-selected", "true");
      tabProfessor.classList.remove("active");
      tabProfessor.setAttribute("aria-selected", "false");

      studentNameGroup.classList.remove("hidden");
      idFieldLabel.textContent = "Student ID";
      userIdInput.placeholder = "e.g. 2026-1041";
      loginSubmitBtn.textContent = "Sign In to Exam";
      document.getElementById("studentHelpText").classList.remove("hidden");
      document.getElementById("professorHelpText").classList.add("hidden");
    } else {
      tabProfessor.classList.add("active");
      tabProfessor.setAttribute("aria-selected", "true");
      tabStudent.classList.remove("active");
      tabStudent.setAttribute("aria-selected", "false");

      studentNameGroup.classList.add("hidden");
      idFieldLabel.textContent = "Professor ID";
      userIdInput.placeholder = "e.g. PROF-101";
      loginSubmitBtn.textContent = "Open Faculty Dashboard";
      document.getElementById("studentHelpText").classList.add("hidden");
      document.getElementById("professorHelpText").classList.remove("hidden");
    }
  }

  tabStudent.addEventListener("click", () => setRoleTab("student"));
  tabProfessor.addEventListener("click", () => setRoleTab("professor"));

  helpToggleBtn.addEventListener("click", () => {
    const isHidden = helpBox.classList.toggle("hidden");
    helpArrow.innerHTML = isHidden ? "&#9654;" : "&#9660;";
  });

  document.getElementById("quickFillBtn").addEventListener("click", () => {
    loginError.classList.add("hidden");
    if (selectedRole === "student") {
      studentNameInput.value = "Alex Rivera";
      userIdInput.value = "2026-1041";
      passwordInput.value = "student123";
    } else {
      userIdInput.value = "PROF-101";
      passwordInput.value = "proctor2026";
    }
  });

  document.getElementById("togglePwdBtn").addEventListener("click", () => {
    passwordInput.type = passwordInput.type === "password" ? "text" : "password";
  });

  document.getElementById("loginForm").addEventListener("submit", (e) => {
    e.preventDefault();
    loginError.classList.add("hidden");

    const rawId = userIdInput.value.trim();
    const pwd = passwordInput.value.trim();

    if (!rawId || !pwd) {
      loginError.textContent = "Please enter both your ID and password.";
      loginError.classList.remove("hidden");
      return;
    }

    const upperId = rawId.toUpperCase();

    if (selectedRole === "student") {
      const typedName = studentNameInput.value.trim();
      const resolvedName =
        typedName ||
        window.DEMO_ACCOUNTS.students[upperId] ||
        `Student (${upperId})`;

      currentStudent = { studentId: upperId, studentName: resolvedName };
      launchStudentExamView();
    } else {
      const profRecord = window.DEMO_ACCOUNTS.professors[upperId];
      if (profRecord && profRecord.pass !== pwd) {
        loginError.textContent = "Incorrect password. Click 'Demo credentials' or 'Auto-fill demo' above.";
        loginError.classList.remove("hidden");
        return;
      }
      if (!profRecord && pwd !== "proctor2026") {
        loginError.textContent = "Invalid Professor ID or password. Use PROF-101 / proctor2026.";
        loginError.classList.remove("hidden");
        return;
      }

      currentProfessor = {
        profId: upperId,
        profName: profRecord ? profRecord.name : `Professor (${upperId})`
      };
      launchProfessorDashboard();
    }
  });

  // =====================================================================
  // 2. STUDENT 50-ITEM PROCTORED EXAMINATION & 18-RULE ENGINE
  // =====================================================================
  let examActive = false;
  let examSubmitted = false;
  let fullscreenWasEntered = false;
  let pointerLockWasEntered = false;
  let graceUntil = 0;
  let baselineWidth = window.innerWidth;
  let baselineHeight = window.innerHeight;
  let lastIsPortrait = window.innerHeight >= window.innerWidth;
  let multiMonitorReported = false;
  let violations = [];
  let lastViolationAt = 0;
  let remainingSeconds = EXAM_DURATION_SECONDS;
  let timerInterval = null;
  let heartbeatInterval = null;
  let integrityInterval = null;
  let lastActivityAt = Date.now();
  let lastHeartbeatTickAt = Date.now();
  let heartbeatHealthy = true;
  let currentQuestionNum = 1;
  let userAnswers = new Array(QUESTIONS.length).fill(null);

  let touchStartX = 0;
  let touchStartY = 0;
  let touchInProgress = false;

  const questionsColumn = document.getElementById("questionsColumn");
  const navGrid = document.getElementById("navGrid");
  const startOverlay = document.getElementById("startOverlay");
  const violationOverlay = document.getElementById("violationOverlay");
  const submittedOverlay = document.getElementById("submittedOverlay");
  const violationDetail = document.getElementById("violationDetail");
  const strikeWarningText = document.getElementById("strikeWarningText");
  const liveDot = document.getElementById("liveDot");
  const timerPill = document.getElementById("timerPill");
  const progressPill = document.getElementById("progressPill");
  const heartbeatPill = document.getElementById("heartbeatPill");
  const studentStatusSub = document.getElementById("studentStatusSub");

  const strikeSlots = [
    document.getElementById("strike1"),
    document.getElementById("strike2"),
    document.getElementById("strike3")
  ];

  function stopExamBackgroundTimers() {
    if (timerInterval) clearInterval(timerInterval);
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    if (integrityInterval) clearInterval(integrityInterval);
    timerInterval = null;
    heartbeatInterval = null;
    integrityInterval = null;
  }

  function calculateStudentStats() {
    let correctCount = 0;
    let answeredCount = 0;
    QUESTIONS.forEach((item, idx) => {
      if (userAnswers[idx] !== null) {
        answeredCount++;
        if (userAnswers[idx] === item.ans) correctCount++;
      }
    });
    const percentage = Math.round((correctCount / QUESTIONS.length) * 100);
    return { correctCount, answeredCount, percentage };
  }

  function broadcastStudentProgress(statusOverride) {
    if (!currentStudent) return;
    const { correctCount, answeredCount, percentage } = calculateStudentStats();

    let status = statusOverride;
    if (!status) {
      if (examSubmitted) {
        status = violations.length >= MAX_VIOLATIONS ? "AUTO_VIOLATION" : "SUBMITTED";
      } else if (examActive) {
        status = "IN_PROGRESS";
      } else {
        status = "WAITING";
      }
    }

    Sync.saveStudentSession({
      studentId: currentStudent.studentId,
      studentName: currentStudent.studentName,
      status,
      currentQuestion: currentQuestionNum,
      answers: [...userAnswers],
      answeredCount,
      correctCount,
      percentage,
      violations: [...violations],
      remainingSeconds,
      heartbeatHealthy,
      lastHeartbeatAt: Date.now(),
      updatedAt: Date.now()
    });
  }

  function renderExamQuestions() {
    questionsColumn.innerHTML = "";
    navGrid.innerHTML = "";

    const qFrag = document.createDocumentFragment();
    const navFrag = document.createDocumentFragment();

    QUESTIONS.forEach((item, idx) => {
      const qNum = idx + 1;

      const card = document.createElement("section");
      card.className = "question-card";
      card.id = `question-${qNum}`;

      card.addEventListener("mouseenter", () => {
        if (examActive && !examSubmitted && currentQuestionNum !== qNum) {
          currentQuestionNum = qNum;
          broadcastStudentProgress();
        }
      });

      const header = document.createElement("div");
      header.className = "q-header";
      header.innerHTML = `<span>Question ${qNum} of ${QUESTIONS.length}</span><span>1 Point</span>`;

      const qText = document.createElement("div");
      qText.className = "q-text";
      qText.textContent = `${qNum}. ${item.q}`;

      const optsList = document.createElement("div");
      optsList.className = "options-list";

      item.options.forEach((optText, optIdx) => {
        const label = document.createElement("label");
        label.className = "option-label";

        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = `q_${idx}`;
        radio.value = String(optIdx);

        radio.addEventListener("change", () => {
          userAnswers[idx] = optIdx;
          currentQuestionNum = qNum;
          lastActivityAt = Date.now();
          card.classList.add("answered");
          const navBtn = document.getElementById(`nav-btn-${qNum}`);
          if (navBtn) navBtn.classList.add("done");
          updateProgressPill();
          broadcastStudentProgress();
        });

        const span = document.createElement("span");
        span.textContent = optText;

        label.appendChild(radio);
        label.appendChild(span);
        optsList.appendChild(label);
      });

      card.appendChild(header);
      card.appendChild(qText);
      card.appendChild(optsList);
      qFrag.appendChild(card);

      const navBtn = document.createElement("button");
      navBtn.type = "button";
      navBtn.className = "nav-btn";
      navBtn.id = `nav-btn-${qNum}`;
      navBtn.textContent = String(qNum);
      navBtn.addEventListener("click", () => {
        currentQuestionNum = qNum;
        lastActivityAt = Date.now();
        broadcastStudentProgress();
        card.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      navFrag.appendChild(navBtn);
    });

    const footer = document.createElement("div");
    footer.className = "exam-footer";
    footer.innerHTML = `
      <span class="muted-note">
        Reaching <strong>3 violations</strong> will automatically submit your 50-item exam.
      </span>
    `;
    const bottomSubmitBtn = document.createElement("button");
    bottomSubmitBtn.type = "button";
    bottomSubmitBtn.className = "primary-btn";
    bottomSubmitBtn.id = "bottomSubmitBtn";
    bottomSubmitBtn.textContent = "Submit 50-Item Exam";
    bottomSubmitBtn.addEventListener("click", () => submitExam("MANUAL"));
    footer.appendChild(bottomSubmitBtn);
    qFrag.appendChild(footer);

    questionsColumn.appendChild(qFrag);
    navGrid.appendChild(navFrag);
  }

  function updateProgressPill() {
    const answeredCount = userAnswers.filter((a) => a !== null).length;
    progressPill.textContent = `Answered: ${answeredCount} / ${QUESTIONS.length}`;
  }

  function syncViewportBaseline() {
    baselineWidth = window.innerWidth;
    baselineHeight = window.innerHeight;
    lastIsPortrait = window.innerHeight >= window.innerWidth;
  }

  function launchStudentExamView() {
    loginView.classList.add("hidden");
    professorView.classList.add("hidden");
    studentExamView.classList.remove("hidden");

    stopExamBackgroundTimers();
    examActive = false;
    examSubmitted = false;
    fullscreenWasEntered = false;
    pointerLockWasEntered = false;
    multiMonitorReported = false;
    graceUntil = 0;
    violations = [];
    lastViolationAt = 0;
    remainingSeconds = EXAM_DURATION_SECONDS;
    currentQuestionNum = 1;
    userAnswers = new Array(QUESTIONS.length).fill(null);
    heartbeatHealthy = true;

    const sideSubmitBtn = document.getElementById("sideSubmitBtn");
    if (sideSubmitBtn) sideSubmitBtn.disabled = false;

    timerPill.textContent = "60:00";
    timerPill.classList.remove("low");
    progressPill.textContent = `Answered: 0 / ${QUESTIONS.length}`;
    if (heartbeatPill) heartbeatPill.textContent = "Heartbeat: Ready";
    liveDot.classList.remove("active");
    strikeSlots.forEach((slot) => {
      if (slot) slot.classList.remove("triggered");
    });

    violationOverlay.classList.add("hidden");
    submittedOverlay.classList.add("hidden");
    startOverlay.classList.remove("hidden");
    document.body.classList.remove("exam-locked");

    studentStatusSub.textContent = `${currentStudent.studentName} (${currentStudent.studentId}) • 18-Point Proctoring Shield Active`;
    document.getElementById("welcomeExamineeText").innerHTML =
      `Examinee: <strong>${currentStudent.studentName}</strong> (<code>${currentStudent.studentId}</code>). This 50-item exam runs in forced fullscreen mode. Maximum limit: <strong>3 violations</strong>.`;

    renderExamQuestions();
    broadcastStudentProgress("WAITING");
  }

  // =====================================================================
  // ALL 18 PROCTORING VIOLATION DETECTORS
  // =====================================================================

  ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "click"].forEach((evt) => {
    document.addEventListener(evt, () => {
      if (examActive && !examSubmitted) {
        lastActivityAt = Date.now();
      }
    }, { passive: true });
  });

  // 1. Tab & App Switching
  document.addEventListener("visibilitychange", () => {
    if (!examActive || examSubmitted) return;
    if (document.hidden) {
      recordViolation("Tab / App Switching", "Exam tab became hidden or user switched to another app.");
    }
  });

  // 2. Window Focus Loss or Minimizing
  window.addEventListener("blur", () => {
    if (!examActive || examSubmitted || Date.now() < graceUntil) return;
    if (!violationOverlay.classList.contains("hidden")) return;
    setTimeout(() => {
      if (!document.hasFocus() && examActive && !examSubmitted && Date.now() > graceUntil) {
        recordViolation("Window Focus Loss / Minimized", "Exam window lost focus, was minimized, or an overlay app opened.");
      }
    }, 90);
  });

  // 3. Mouse Cursor Leaving the Exam Window
  document.addEventListener("mouseleave", (e) => {
    if (!examActive || examSubmitted || Date.now() < graceUntil) return;
    if (!violationOverlay.classList.contains("hidden")) return;
    if (e.clientY <= 0 || e.clientX <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
      recordViolation("Mouse Cursor Left Window", "Mouse pointer moved outside the exam viewport boundaries.");
    }
  });

  // 4. Text Selection or Highlighting
  document.addEventListener("selectstart", (e) => {
    if (!examActive || examSubmitted) return;
    e.preventDefault();
    recordViolation("Text Selection / Highlighting", "Attempted to select or highlight exam text.");
  });

  document.addEventListener("selectionchange", () => {
    if (!examActive || examSubmitted) return;
    const sel = window.getSelection();
    if (sel && sel.toString().trim().length > 0) {
      sel.removeAllRanges();
      recordViolation("Text Selection / Highlighting", "Text selection range detected and cleared.");
    }
  });

  // 5. Copying, Cutting, Pasting, or Dragging Content
  ["copy", "cut", "paste"].forEach((evt) => {
    document.addEventListener(evt, (e) => {
      if (!examActive || examSubmitted) return;
      e.preventDefault();
      recordViolation("Clipboard Action Blocked", `Attempted to ${evt} exam content.`);
    });
  });

  ["dragstart", "drop"].forEach((evt) => {
    document.addEventListener(evt, (e) => {
      if (!examActive || examSubmitted) return;
      e.preventDefault();
      recordViolation("Content Dragging Blocked", `Attempted to ${evt} content inside the exam.`);
    });
  });

  // 6. Right-Clicking or Opening Context Menu
  document.addEventListener("contextmenu", (e) => {
    if (!examActive || examSubmitted) return;
    e.preventDefault();
    recordViolation("Right-Click / Context Menu", "Attempted to open the right-click context menu.");
  });

  // 7 & 8. Mobile Notification Drawer Swipes, Edge Gestures, Multi-Finger & Touch Interruptions
  document.addEventListener("touchstart", (e) => {
    if (!examActive || examSubmitted || !e.touches || e.touches.length === 0) return;
    touchInProgress = true;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;

    if (e.touches.length >= 2) {
      recordViolation(
        "Multi-Finger Touch Gesture",
        `${e.touches.length}-finger touch gesture detected (pinch, split-screen, or system shortcut).`
      );
    }
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (!examActive || examSubmitted || !touchInProgress || !e.touches || e.touches.length === 0) return;

    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const deltaX = currentX - touchStartX;
    const deltaY = currentY - touchStartY;

    if (touchStartY <= 40 && deltaY > 24) {
      touchInProgress = false;
      recordViolation(
        "Notification Drawer Swipe",
        "Swiped down from the top screen edge to open notifications or quick settings."
      );
      return;
    }

    const nearLeftEdge = touchStartX <= 28 && deltaX > 28;
    const nearRightEdge = touchStartX >= window.innerWidth - 28 && deltaX < -28;
    if (nearLeftEdge || nearRightEdge) {
      touchInProgress = false;
      recordViolation(
        "Screen Edge Gesture",
        "Swiped inward from screen edge (floating app sidebar, edge panel, or back gesture)."
      );
      return;
    }

    if (touchStartY >= window.innerHeight - 30 && deltaY < -28) {
      touchInProgress = false;
      recordViolation(
        "Bottom System Edge Swipe",
        "Swiped up from bottom edge (app switcher, floating dock, or home gesture)."
      );
    }
  }, { passive: true });

  document.addEventListener("touchend", () => {
    touchInProgress = false;
  }, { passive: true });

  document.addEventListener("touchcancel", () => {
    if (!examActive || examSubmitted || !touchInProgress) return;
    touchInProgress = false;
    if (Date.now() > graceUntil) {
      recordViolation(
        "Touch Gesture Interrupted",
        "OS interrupted touch interaction (notification shade, incoming overlay, or system swipe)."
      );
    }
  }, { passive: true });

  // 9. Exiting Fullscreen Mode or Pointer Lock
  function isFullscreen() {
    return Boolean(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement
    );
  }

  function requestSafeFullscreen() {
    graceUntil = Date.now() + 750;
    const el = document.documentElement;
    try {
      const req =
        el.requestFullscreen ||
        el.webkitRequestFullscreen ||
        el.mozRequestFullScreen ||
        el.msRequestFullscreen;

      if (req) {
        const promise = req.call(el);
        if (promise && typeof promise.then === "function") {
          promise
            .then(() => {
              fullscreenWasEntered = true;
              syncViewportBaseline();
            })
            .catch(() => syncViewportBaseline());
        }
      }
    } catch (_) {
      syncViewportBaseline();
    }
  }

  function handleFullscreenChange() {
    if (isFullscreen()) {
      fullscreenWasEntered = true;
      graceUntil = Date.now() + 550;
      syncViewportBaseline();
      return;
    }
    if (!examActive || examSubmitted) return;
    if (fullscreenWasEntered && Date.now() > graceUntil) {
      recordViolation("Exited Fullscreen Mode", "Fullscreen mode was exited during the examination.");
    }
  }

  document.addEventListener("fullscreenchange", handleFullscreenChange);
  document.addEventListener("webkitfullscreenchange", handleFullscreenChange);

  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement) {
      pointerLockWasEntered = true;
      return;
    }
    if (!examActive || examSubmitted) return;
    if (pointerLockWasEntered && Date.now() > graceUntil) {
      recordViolation("Pointer Lock Exited", "Pointer lock was released during the examination.");
    }
  });

  // 10 & 13. Window Resizing, Split-Screen, DevTools, and Mobile Screen Rotation
  function handleOrientationFlip() {
    if (!examActive || examSubmitted) return;
    graceUntil = Date.now() + 600;
    syncViewportBaseline();
    recordViolation("Mobile Screen Rotation", "Device screen orientation was rotated during the exam.");
  }

  window.addEventListener("orientationchange", handleOrientationFlip);
  if (screen.orientation && typeof screen.orientation.addEventListener === "function") {
    screen.orientation.addEventListener("change", handleOrientationFlip);
  }

  window.addEventListener("resize", () => {
    if (!examActive || examSubmitted || Date.now() < graceUntil) return;

    const nowPortrait = window.innerHeight >= window.innerWidth;
    if (nowPortrait !== lastIsPortrait && window.innerWidth < 1024) {
      lastIsPortrait = nowPortrait;
      syncViewportBaseline();
      recordViolation("Mobile Screen Rotation", "Viewport aspect flipped between portrait and landscape.");
      return;
    }

    const widthDiff = Math.abs(window.innerWidth - baselineWidth);
    const heightDiff = Math.abs(window.innerHeight - baselineHeight);

    if (widthDiff > 55 || heightDiff > 110) {
      syncViewportBaseline();
      recordViolation(
        "Window Resize / Split-Screen / DevTools",
        "Screen viewport resized unexpectedly (split-screen, floating window, or docked DevTools)."
      );
    }
  });

  // 11. Multiple Monitors or Extended Displays
  function checkMultiMonitorDisplay() {
    if (!examActive || examSubmitted || multiMonitorReported) return;
    const isExtended = Boolean(window.screen && window.screen.isExtended);
    const offPrimaryScreen =
      typeof window.screenX === "number" &&
      (window.screenX < -25 || window.screenX >= window.screen.availWidth - 25);

    if (isExtended || offPrimaryScreen) {
      multiMonitorReported = true;
      recordViolation(
        "Multiple Monitors / Extended Display",
        "Secondary monitor or extended display configuration detected."
      );
    }
  }

  // 12. Opening Duplicate Exam Tabs or Multiple Sessions
  function handleDuplicateTabSignal(msg) {
    if (!examActive || examSubmitted || !currentStudent) return;
    if (msg.studentId === currentStudent.studentId) {
      recordViolation(
        "Duplicate Exam Tab / Multiple Session",
        "Another active exam tab or duplicate session was opened for your Student ID."
      );
    }
  }

  // 14. Printing the Page or Pressing Restricted Keys
  window.addEventListener("beforeprint", (e) => {
    if (!examActive || examSubmitted) return;
    e.preventDefault();
    recordViolation("Page Print Attempted", "Attempted to print or save the exam page as PDF.");
  });

  const VOLUME_KEYS = new Set([
    "AudioVolumeUp", "AudioVolumeDown", "AudioVolumeMute",
    "VolumeUp", "VolumeDown", "VolumeMute"
  ]);

  const BLOCKED_KEYS = new Set([
    "Escape", "F11", "F12", "PrintScreen", "Meta", "OS", "ContextMenu", "F5"
  ]);

  window.addEventListener("keydown", (e) => {
    if (!examActive || examSubmitted) return;

    if (
      VOLUME_KEYS.has(e.key) ||
      VOLUME_KEYS.has(e.code) ||
      [173, 174, 175].includes(e.keyCode)
    ) {
      e.preventDefault();
      recordViolation("Volume Button Pressed", `Hardware/media volume key detected (${e.key || e.code}).`);
      return;
    }

    if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      recordViolation("Browser Navigation Shortcut", `Blocked Alt+${e.key} navigation shortcut.`);
      return;
    }

    if (BLOCKED_KEYS.has(e.key) || BLOCKED_KEYS.has(e.code)) {
      e.preventDefault();
      recordViolation("Restricted Key Pressed", `Blocked system/function key (${e.key || e.code}).`);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && ["a", "c", "v", "x", "p", "s", "u", "f", "r", "w", "t", "n"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      recordViolation("Restricted Shortcut", `Blocked shortcut (${e.ctrlKey ? "Ctrl" : "Cmd"}+${e.key.toUpperCase()}).`);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.shiftKey && ["i", "j", "c"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      recordViolation("Developer Tools Shortcut", "Attempted to open browser Developer Tools.");
    }
  }, { capture: true });

  window.addEventListener("keyup", (e) => {
    if (!examActive || examSubmitted) return;
    if (e.key === "PrintScreen" || e.code === "PrintScreen") {
      recordViolation("Screenshot Key Pressed", "PrintScreen capture key detected.");
    }
  }, { capture: true });

  // 15. Connecting or Disconnecting Audio/Media Devices
  if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === "function") {
    navigator.mediaDevices.addEventListener("devicechange", () => {
      if (!examActive || examSubmitted) return;
      recordViolation(
        "Audio / Media Device Changed",
        "External audio, Bluetooth headset, microphone, or camera was connected or disconnected."
      );
    });
  }

  // 16. Pressing Browser Back Button, Refreshing, or Navigating Away
  function trapBackNavigation() {
    try {
      history.pushState({ examLocked: true }, "", window.location.href);
    } catch (_) {}
  }

  window.addEventListener("popstate", () => {
    if (!examActive || examSubmitted) return;
    trapBackNavigation();
    recordViolation("Browser Back Navigation", "Browser Back button or navigation gesture triggered.");
  });

  window.addEventListener("beforeunload", (e) => {
    if (examActive && !examSubmitted) {
      recordViolation("Page Refresh / Navigation Away", "Attempted to refresh or close the exam tab.");
      e.preventDefault();
      e.returnValue = "";
    }
  });

  // 17. Prolonged Inactivity (Idle Timeout) & Session Heartbeats
  function startHeartbeatAndIdleMonitor() {
    lastActivityAt = Date.now();
    lastHeartbeatTickAt = Date.now();
    heartbeatHealthy = true;
    if (heartbeatPill) heartbeatPill.textContent = "Heartbeat: Live";

    heartbeatInterval = setInterval(() => {
      if (!examActive || examSubmitted) return;
      const now = Date.now();

      const drift = now - lastHeartbeatTickAt;
      lastHeartbeatTickAt = now;
      if (drift > HEARTBEAT_DRIFT_LIMIT_MS) {
        heartbeatHealthy = false;
        if (heartbeatPill) heartbeatPill.textContent = "Heartbeat: Missed";
        recordViolation(
          "Missed Session Heartbeat",
          `Session heartbeat delayed by ${Math.round(drift / 1000)}s (tab suspended or connection stalled).`
        );
      } else {
        heartbeatHealthy = true;
        if (heartbeatPill) heartbeatPill.textContent = "Heartbeat: Live";
      }

      const idleSeconds = Math.floor((now - lastActivityAt) / 1000);
      if (idleSeconds >= IDLE_TIMEOUT_SECONDS) {
        lastActivityAt = now;
        recordViolation(
          "Prolonged Inactivity (Idle Timeout)",
          `No mouse, keyboard, or touch activity detected for ${idleSeconds} seconds.`
        );
      }

      if (currentStudent) {
        Sync.announceActiveExamTab(currentStudent.studentId);
      }
      broadcastStudentProgress();
    }, HEARTBEAT_INTERVAL_MS);
  }

  // 18. Script Tampering & Browser Integrity Checks
  function startIntegrityGuard() {
    integrityInterval = setInterval(() => {
      if (!examActive || examSubmitted) return;

      if (navigator.webdriver === true) {
        recordViolation("Browser Integrity Failure", "Automated browser environment (WebDriver) detected.");
        return;
      }

      if (!Array.isArray(window.EXAM_QUESTIONS) || window.EXAM_QUESTIONS.length !== 50) {
        recordViolation("Script Tampering Detected", "Exam question dataset integrity check failed.");
        return;
      }

      const requiredIds = ["questionsColumn", "violationOverlay", "strike1", "strike2", "strike3", "timerPill"];
      for (const id of requiredIds) {
        const el = document.getElementById(id);
        if (!el) {
          recordViolation("Script / DOM Tampering", `Critical proctoring element (#${id}) was removed.`);
          return;
        }
        if (id !== "violationOverlay") {
          const style = window.getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
            recordViolation("Script / CSS Tampering", `Proctoring element (#${id}) was hidden via CSS override.`);
            return;
          }
        }
      }

      if (window.innerWidth >= 768) {
        const widthGap = window.outerWidth - window.innerWidth;
        const heightGap = window.outerHeight - window.innerHeight;
        if (widthGap > 180 || heightGap > 210) {
          recordViolation("Developer Tools Detected", "Docked browser Developer Tools panel detected.");
        }
      }
    }, 2000);
  }

  // =====================================================================
  // CORE VIOLATION ENGINE & AUTO-SUBMIT AT 3 STRIKES
  // =====================================================================
  function recordViolation(type, detail) {
    if (!examActive || examSubmitted) return;

    const now = Date.now();
    if (now - lastViolationAt < COOLDOWN_MS) return;
    lastViolationAt = now;

    const strikeNumber = violations.length + 1;
    const timestamp = new Date().toLocaleTimeString();
    violations.push({ strikeNumber, type, detail, timestamp });

    if (strikeSlots[strikeNumber - 1]) {
      strikeSlots[strikeNumber - 1].classList.add("triggered");
    }

    broadcastStudentProgress();

    // Auto-submit immediately on 3rd violation
    if (violations.length >= MAX_VIOLATIONS) {
      submitExam("AUTO_VIOLATION");
      return;
    }

    const remaining = MAX_VIOLATIONS - violations.length;
    violationDetail.textContent = `${type}: ${detail}`;
    strikeWarningText.textContent =
      remaining === 1
        ? "Strike 2 of 3 — FINAL WARNING: 1 more violation will automatically submit your exam!"
        : `Strike ${violations.length} of ${MAX_VIOLATIONS} — ${remaining} warnings remaining before automatic submission.`;

    violationOverlay.classList.remove("hidden");
  }

  function submitExam(reason) {
    if (examSubmitted) return;

    // 1. Lock exam state and broadcast immediately so Professor sees submission right away
    examSubmitted = true;
    examActive = false;
    document.body.classList.remove("exam-locked");
    stopExamBackgroundTimers();

    const finalReason = reason || "MANUAL";
    broadcastStudentProgress(finalReason);

    // 2. Update header & hide warning modal safely
    if (liveDot) liveDot.classList.remove("active");
    if (heartbeatPill) heartbeatPill.textContent = "Heartbeat: Submitted";
    if (violationOverlay) violationOverlay.classList.add("hidden");

    document.querySelectorAll("#studentExamView input, #sideSubmitBtn, #questionsColumn button").forEach((el) => {
      el.disabled = true;
    });

    // 3. Populate and display the Student Submission Receipt Modal BEFORE exiting fullscreen
    const { correctCount, answeredCount, percentage } = calculateStudentStats();
    const heading = document.getElementById("submittedHeading");
    const banner = document.getElementById("submittedBanner");

    if (heading && banner) {
      if (finalReason === "AUTO_VIOLATION") {
        heading.textContent = "Exam Auto-Submitted (3 Violations Reached)";
        heading.style.color = "#fca5a5";
        banner.className = "status-banner auto-violation";
        banner.textContent =
          "Your 50-item exam was automatically terminated and submitted because you reached 3 proctoring violations.";
      } else if (finalReason === "FORCED_BY_PROFESSOR") {
        heading.textContent = "Exam Submitted by Professor";
        heading.style.color = "#fcd34d";
        banner.className = "status-banner auto-violation";
        banner.textContent = "Your exam session was closed and submitted by your Professor.";
      } else if (finalReason === "TIME_EXPIRED") {
        heading.textContent = "Exam Auto-Submitted (Time Expired)";
        heading.style.color = "#fca5a5";
        banner.className = "status-banner auto-violation";
        banner.textContent = "The 60-minute exam timer expired and your answers were automatically submitted.";
      } else {
        heading.textContent = "Exam Submitted Successfully";
        heading.style.color = "#6ee7b7";
        banner.className = "status-banner clean";
        banner.textContent = "Your 50-item exam responses have been graded and recorded.";
      }
    }

    const subScoreVal = document.getElementById("subScoreVal");
    const subAnsweredVal = document.getElementById("subAnsweredVal");
    const subViolationsVal = document.getElementById("subViolationsVal");
    const subTimeVal = document.getElementById("subTimeVal");

    if (subScoreVal) subScoreVal.textContent = `${correctCount} / ${QUESTIONS.length} (${percentage}%)`;
    if (subAnsweredVal) subAnsweredVal.textContent = `${answeredCount} / ${QUESTIONS.length}`;
    if (subViolationsVal) subViolationsVal.textContent = `${violations.length} / ${MAX_VIOLATIONS}`;
    if (subTimeVal) subTimeVal.textContent = new Date().toLocaleTimeString();

    const finalAuditList = document.getElementById("finalAuditList");
    if (finalAuditList) {
      finalAuditList.innerHTML = "";
      if (violations.length === 0) {
        finalAuditList.innerHTML = `<li class="muted-note">No violations recorded during this exam.</li>`;
      } else {
        violations.forEach((v) => {
          const li = document.createElement("li");
          li.className = "audit-item";
          li.innerHTML = `
            <div>
              <strong>Strike ${v.strikeNumber}: ${v.type}</strong>
              <div style="color: var(--muted); font-size: 0.8rem;">${v.detail}</div>
            </div>
            <span style="font-family: monospace; color: var(--muted); white-space: nowrap;">${v.timestamp}</span>
          `;
          finalAuditList.appendChild(li);
        });
      }
    }

    if (submittedOverlay) {
      submittedOverlay.classList.remove("hidden");
    }

    // 4. Exit fullscreen safely after modal is already visible
    try {
      if (isFullscreen() && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (_) {}
  }

  document.getElementById("startExamBtn").addEventListener("click", () => {
    requestSafeFullscreen();
    trapBackNavigation();
    syncViewportBaseline();
    examActive = true;
    examSubmitted = false;
    document.body.classList.add("exam-locked");
    startOverlay.classList.add("hidden");
    liveDot.classList.add("active");

    if (currentStudent) {
      Sync.announceActiveExamTab(currentStudent.studentId);
    }
    broadcastStudentProgress("IN_PROGRESS");
    checkMultiMonitorDisplay();
    startHeartbeatAndIdleMonitor();
    startIntegrityGuard();

    timerInterval = setInterval(() => {
      remainingSeconds--;
      const mins = String(Math.floor(remainingSeconds / 60)).padStart(2, "0");
      const secs = String(remainingSeconds % 60).padStart(2, "0");
      timerPill.textContent = `${mins}:${secs}`;

      if (remainingSeconds <= 60) timerPill.classList.add("low");
      if (remainingSeconds <= 0) submitExam("TIME_EXPIRED");
    }, 1000);
  });

  document.getElementById("cancelStartBtn").addEventListener("click", () => {
    stopExamBackgroundTimers();
    studentExamView.classList.add("hidden");
    loginView.classList.remove("hidden");
  });

  document.getElementById("studentExitBtn").addEventListener("click", () => {
    stopExamBackgroundTimers();
    studentExamView.classList.add("hidden");
    loginView.classList.remove("hidden");
  });

  document.getElementById("resumeExamBtn").addEventListener("click", () => {
    requestSafeFullscreen();
    trapBackNavigation();
    syncViewportBaseline();
    lastActivityAt = Date.now();
    graceUntil = Date.now() + 750;
    violationOverlay.classList.add("hidden");
  });

  document.getElementById("sideSubmitBtn").addEventListener("click", () => {
    submitExam("MANUAL");
  });

  // =====================================================================
  // 3. PROFESSOR LIVE PROCTORING DASHBOARD
  // =====================================================================
  let profPollTimer = null;
  let inspectedStudentId = null;

  const rosterTableBody = document.getElementById("rosterTableBody");
  const globalViolationFeed = document.getElementById("globalViolationFeed");
  const profSearchInput = document.getElementById("profSearchInput");
  const profStatusFilter = document.getElementById("profStatusFilter");
  const inspectorModal = document.getElementById("inspectorModal");

  function refreshSyncBadge() {
    const pill = document.getElementById("syncStatusPill");
    if (!pill) return;
    if (Sync.getCloudUrl()) {
      pill.innerHTML = "&#9679; Cloud + Browser Sync";
      pill.style.color = "#6ee7b7";
    } else {
      pill.innerHTML = "&#9679; Same-Browser Sync (Set Cloud URL for Other Devices)";
      pill.style.color = "#93c5fd";
    }
  }

  function renderAnswerKeyPanel() {
    const container = document.getElementById("answerKeyList");
    if (!container) return;
    container.innerHTML = "";
    QUESTIONS.forEach((item, idx) => {
      const div = document.createElement("div");
      div.className = "live-qa-item";
      div.innerHTML = `
        <div style="font-weight: 700; margin-bottom: 4px;">Q${idx + 1}. ${item.q}</div>
        <div style="color: #6ee7b7; font-size: 0.82rem;">
          Correct Answer: <strong>${String.fromCharCode(65 + item.ans)}. ${item.options[item.ans]}</strong>
        </div>
      `;
      container.appendChild(div);
    });
  }

  function getStatusBadgeHtml(student) {
    if (student.status === "AUTO_VIOLATION") {
      return `<span class="badge flagged">Auto-Submitted (3/3 Violations)</span>`;
    }
    if (student.status === "FORCED_BY_PROFESSOR") {
      return `<span class="badge flagged">Submitted by Professor</span>`;
    }
    if (student.status === "TIME_EXPIRED") {
      return `<span class="badge warn">Submitted (Time Expired)</span>`;
    }
    if (student.status === "SUBMITTED" || student.status === "MANUAL") {
      return `<span class="badge clean">&#10003; Submitted</span>`;
    }
    const hbAge = Date.now() - (student.lastHeartbeatAt || student.updatedAt || Date.now());
    const hbTag = hbAge > 12000
      ? `<div style="font-size:0.72rem;color:#fca5a5;margin-top:4px;">&#9888; Heartbeat Stale (${Math.round(hbAge / 1000)}s)</div>`
      : `<div style="font-size:0.72rem;color:#6ee7b7;margin-top:4px;">&#9679; Heartbeat Healthy</div>`;

    if (student.violations && student.violations.length > 0) {
      return `<span class="badge warn">In Progress (${student.violations.length}/3 Strikes)</span>${hbTag}`;
    }
    if (student.status === "WAITING") {
      return `<span class="badge">Reading Rules</span>${hbTag}`;
    }
    return `<span class="badge live">&#9679; Answering Live</span>${hbTag}`;
  }

  function renderProfessorDashboard() {
    if (professorView.classList.contains("hidden")) return;

    const sessionsObj = Sync.readAllSessions();
    const allStudents = Object.values(sessionsObj).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    const activeCount = allStudents.filter((s) => s.status === "IN_PROGRESS" || s.status === "WAITING").length;
    const totalViolations = allStudents.reduce((sum, s) => sum + (s.violations ? s.violations.length : 0), 0);
    const flaggedCount = allStudents.filter((s) => s.status === "AUTO_VIOLATION").length;
    const avgPct = allStudents.length
      ? Math.round(allStudents.reduce((sum, s) => sum + (s.percentage || 0), 0) / allStudents.length)
      : 0;

    document.getElementById("kpiStudents").textContent = String(allStudents.length);
    document.getElementById("kpiStudentsSub").textContent = `${activeCount} currently active`;
    document.getElementById("kpiAvgScore").textContent = `${avgPct}%`;
    document.getElementById("kpiViolations").textContent = String(totalViolations);
    document.getElementById("kpiFlagged").textContent = String(flaggedCount);

    const searchQuery = profSearchInput.value.trim().toLowerCase();
    const statusFilter = profStatusFilter.value;

    const filteredStudents = allStudents.filter((s) => {
      const matchesQuery =
        !searchQuery ||
        s.studentId.toLowerCase().includes(searchQuery) ||
        s.studentName.toLowerCase().includes(searchQuery);

      if (!matchesQuery) return false;
      if (statusFilter === "IN_PROGRESS") return s.status === "IN_PROGRESS" || s.status === "WAITING";
      if (statusFilter === "HAS_VIOLATIONS") return (s.violations ? s.violations.length : 0) > 0;
      if (statusFilter === "SUBMITTED") {
        return ["SUBMITTED", "MANUAL", "AUTO_VIOLATION", "TIME_EXPIRED", "FORCED_BY_PROFESSOR"].includes(s.status);
      }
      return true;
    });

    if (filteredStudents.length === 0) {
      rosterTableBody.innerHTML = `
        <tr>
          <td colspan="7" class="empty-table-cell">
            No student sessions found in this browser yet. Open a <strong>new tab in this same browser</strong> and sign in as a Student, or click <strong>GitHub Cloud Sync</strong> to connect a Firebase URL for separate devices.
          </td>
        </tr>
      `;
    } else {
      rosterTableBody.innerHTML = "";
      filteredStudents.forEach((s) => {
        const vCount = s.violations ? s.violations.length : 0;
        const answered = s.answeredCount || 0;
        const progressPct = Math.round((answered / QUESTIONS.length) * 100);
        const curQ = s.currentQuestion || 1;
        const chosenIdx = Array.isArray(s.answers) ? s.answers[curQ - 1] : null;
        const choiceLabel =
          chosenIdx !== null && chosenIdx !== undefined
            ? `Selected: <strong>${String.fromCharCode(65 + chosenIdx)}</strong>`
            : `<span style="color: var(--muted);">Viewing...</span>`;

        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td>
            <div style="font-weight: 700;">${s.studentName}</div>
            <div style="font-size: 0.78rem; color: var(--muted); font-family: monospace;">${s.studentId}</div>
          </td>
          <td>${getStatusBadgeHtml(s)}</td>
          <td>
            <div style="font-weight: 600; color: #fcd34d;">Question #${curQ}</div>
            <div style="font-size: 0.78rem;">${choiceLabel}</div>
          </td>
          <td>
            <div style="font-size: 0.82rem; font-weight: 600;">${answered} / ${QUESTIONS.length}</div>
            <div class="progress-track"><div class="progress-fill" style="width: ${progressPct}%;"></div></div>
          </td>
          <td>
            <div style="font-weight: 700;">${s.correctCount || 0} / ${QUESTIONS.length}</div>
            <div style="font-size: 0.78rem; color: var(--muted);">${s.percentage || 0}%</div>
          </td>
          <td>
            <div class="mini-strikes">
              <span class="mini-dot ${vCount >= 1 ? "hit" : ""}">1</span>
              <span class="mini-dot ${vCount >= 2 ? "hit" : ""}">2</span>
              <span class="mini-dot ${vCount >= 3 ? "hit" : ""}">3</span>
            </div>
          </td>
          <td>
            <button type="button" class="primary-btn inspect-btn" data-sid="${s.studentId}" style="padding: 7px 12px; font-size: 0.8rem;">
              Inspect Live
            </button>
          </td>
        `;
        rosterTableBody.appendChild(tr);
      });

      rosterTableBody.querySelectorAll(".inspect-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          openLiveInspector(btn.getAttribute("data-sid"));
        });
      });
    }

    const allViolations = [];
    allStudents.forEach((s) => {
      (s.violations || []).forEach((v) => {
        allViolations.push({ studentId: s.studentId, studentName: s.studentName, ...v });
      });
    });

    if (allViolations.length === 0) {
      globalViolationFeed.innerHTML = `<li class="muted-note">No violations recorded yet.</li>`;
    } else {
      globalViolationFeed.innerHTML = "";
      allViolations.forEach((v) => {
        const li = document.createElement("li");
        li.className = "audit-item";
        li.innerHTML = `
          <div>
            <strong>${v.studentName} (${v.studentId}) &mdash; Strike ${v.strikeNumber}: ${v.type}</strong>
            <div style="color: var(--muted); font-size: 0.8rem;">${v.detail}</div>
          </div>
          <span style="font-family: monospace; color: var(--muted); white-space: nowrap;">${v.timestamp}</span>
        `;
        globalViolationFeed.appendChild(li);
      });
    }

    if (inspectedStudentId && !inspectorModal.classList.contains("hidden")) {
      renderInspectorDetails(inspectedStudentId);
    }
  }

  function openLiveInspector(studentId) {
    inspectedStudentId = studentId;
    renderInspectorDetails(studentId);
    inspectorModal.classList.remove("hidden");
  }

  function renderInspectorDetails(studentId) {
    const s = Sync.readAllSessions()[studentId];
    if (!s) return;

    document.getElementById("inspStudentTitle").textContent = `${s.studentName} — Live Exam View`;
    document.getElementById("inspStudentMeta").textContent =
      `Student ID: ${s.studentId} • Status: ${s.status} • Last Synced: ${new Date(s.updatedAt || Date.now()).toLocaleTimeString()}`;
    document.getElementById("inspCurrentQ").textContent = `Question #${s.currentQuestion || 1}`;
    document.getElementById("inspScore").textContent = `${s.correctCount || 0} / ${QUESTIONS.length} (${s.percentage || 0}%)`;
    document.getElementById("inspAnswered").textContent = `${s.answeredCount || 0} / ${QUESTIONS.length}`;
    document.getElementById("inspViolations").textContent = `${(s.violations || []).length} / ${MAX_VIOLATIONS}`;

    const matrix = document.getElementById("inspectorMatrix");
    matrix.innerHTML = "";
    QUESTIONS.forEach((item, idx) => {
      const qNum = idx + 1;
      const ans = Array.isArray(s.answers) ? s.answers[idx] : null;
      const cell = document.createElement("div");
      cell.className = "matrix-cell";

      if (ans !== null && ans !== undefined) {
        cell.classList.add(ans === item.ans ? "correct" : "wrong");
      }
      if (qNum === (s.currentQuestion || 1)) {
        cell.classList.add("current");
      }

      cell.textContent = `${qNum}${ans !== null && ans !== undefined ? ":" + String.fromCharCode(65 + ans) : ""}`;
      matrix.appendChild(cell);
    });

    const qaList = document.getElementById("inspQaList");
    qaList.innerHTML = "";
    QUESTIONS.forEach((item, idx) => {
      const qNum = idx + 1;
      const ans = Array.isArray(s.answers) ? s.answers[idx] : null;
      const isCurrent = qNum === (s.currentQuestion || 1);

      const div = document.createElement("div");
      div.className = `live-qa-item ${isCurrent ? "active-q" : ""}`;

      let answerHtml = `<span style="color: var(--muted);">Not answered yet</span>`;
      if (ans !== null && ans !== undefined) {
        const isCorrect = ans === item.ans;
        answerHtml = `<span style="color: ${isCorrect ? "#6ee7b7" : "#fca5a5"}; font-weight: 700;">
          ${String.fromCharCode(65 + ans)}. ${item.options[ans]} (${isCorrect ? "Correct" : "Wrong"})
        </span>`;
      }

      div.innerHTML = `
        <div style="display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px;">
          <strong>Q${qNum}. ${item.q}</strong>
          ${isCurrent ? `<span class="badge warn" style="flex-shrink:0;">Viewing Now</span>` : ""}
        </div>
        <div style="font-size: 0.81rem;">Student Answer: ${answerHtml}</div>
      `;
      qaList.appendChild(div);
    });

    const vList = document.getElementById("inspViolationList");
    vList.innerHTML = "";
    if (!s.violations || s.violations.length === 0) {
      vList.innerHTML = `<li class="muted-note">Clean record — 0 violations.</li>`;
    } else {
      s.violations.forEach((v) => {
        const li = document.createElement("li");
        li.className = "audit-item";
        li.innerHTML = `
          <div>
            <strong>Strike ${v.strikeNumber}: ${v.type}</strong>
            <div style="color: var(--muted); font-size: 0.78rem;">${v.detail}</div>
          </div>
          <span style="font-family: monospace; color: var(--muted);">${v.timestamp}</span>
        `;
        vList.appendChild(li);
      });
    }
  }

  function launchProfessorDashboard() {
    loginView.classList.add("hidden");
    studentExamView.classList.add("hidden");
    professorView.classList.remove("hidden");

    document.getElementById("profHeaderSub").textContent =
      `Signed in as ${currentProfessor.profName} (${currentProfessor.profId}) • Live Proctoring Active`;

    refreshSyncBadge();
    renderAnswerKeyPanel();
    Sync.pullCloudSessions().then(renderProfessorDashboard);

    if (profPollTimer) clearInterval(profPollTimer);
    profPollTimer = setInterval(async () => {
      await Sync.pullCloudSessions();
      renderProfessorDashboard();
    }, 1500);
  }

  document.querySelectorAll(".dash-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".dash-tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.getAttribute("data-tab");
      document.getElementById("tabPanelRoster").classList.toggle("hidden", target !== "roster");
      document.getElementById("tabPanelViolations").classList.toggle("hidden", target !== "violations");
      document.getElementById("tabPanelAnswerKey").classList.toggle("hidden", target !== "answerkey");
    });
  });

  profSearchInput.addEventListener("input", renderProfessorDashboard);
  profStatusFilter.addEventListener("change", renderProfessorDashboard);

  document.getElementById("closeInspectorBtn").addEventListener("click", () => {
    inspectedStudentId = null;
    inspectorModal.classList.add("hidden");
  });

  document.getElementById("inspForceSubmitBtn").addEventListener("click", () => {
    if (!inspectedStudentId) return;
    const sessions = Sync.readAllSessions();
    if (sessions[inspectedStudentId]) {
      sessions[inspectedStudentId].status = "FORCED_BY_PROFESSOR";
      sessions[inspectedStudentId].updatedAt = Date.now();
      Sync.saveStudentSession(sessions[inspectedStudentId]);
      renderProfessorDashboard();
    }
  });

  document.getElementById("clearRecordsBtn").addEventListener("click", async () => {
    if (confirm("Clear all student exam and violation records?")) {
      await Sync.clearAllSessions();
      renderProfessorDashboard();
    }
  });

  document.getElementById("simulateStudentBtn").addEventListener("click", () => {
    const presets = [
      { id: "2026-1042", name: "Bianca Morales" },
      { id: "2026-1043", name: "Carlos Mendoza" },
      { id: "2026-1044", name: "Denise Soriano" }
    ];
    const sessions = Sync.readAllSessions();
    const chosen = presets.find((p) => !sessions[p.id]) || {
      id: "2026-" + Math.floor(1050 + Math.random() * 8900),
      name: "Examinee #" + Math.floor(10 + Math.random() * 89)
    };

    const answers = new Array(QUESTIONS.length).fill(null);
    const answeredCount = Math.floor(10 + Math.random() * 25);
    let correctCount = 0;

    for (let i = 0; i < answeredCount; i++) {
      const right = Math.random() > 0.25;
      const pick = right ? QUESTIONS[i].ans : (QUESTIONS[i].ans + 1) % 4;
      answers[i] = pick;
      if (pick === QUESTIONS[i].ans) correctCount++;
    }

    const demoViolations = [];
    if (Math.random() > 0.35) {
      demoViolations.push({
        strikeNumber: 1,
        type: "Audio / Media Device Changed",
        detail: "External audio, Bluetooth headset, microphone, or camera was connected or disconnected.",
        timestamp: new Date().toLocaleTimeString()
      });
    }

    Sync.saveStudentSession({
      studentId: chosen.id,
      studentName: chosen.name,
      status: "IN_PROGRESS",
      currentQuestion: Math.min(50, answeredCount + 1),
      answers,
      answeredCount,
      correctCount,
      percentage: Math.round((correctCount / QUESTIONS.length) * 100),
      violations: demoViolations,
      remainingSeconds: 2850,
      heartbeatHealthy: true,
      lastHeartbeatAt: Date.now(),
      updatedAt: Date.now()
    });

    renderProfessorDashboard();
  });

  const cloudModal = document.getElementById("cloudModal");
  document.getElementById("cloudSetupBtn").addEventListener("click", () => {
    document.getElementById("firebaseUrlInput").value = Sync.getCloudUrl();
    cloudModal.classList.remove("hidden");
  });

  document.getElementById("closeCloudModalBtn").addEventListener("click", () => {
    cloudModal.classList.add("hidden");
  });

  document.getElementById("saveCloudUrlBtn").addEventListener("click", () => {
    Sync.setCloudUrl(document.getElementById("firebaseUrlInput").value);
    refreshSyncBadge();
    cloudModal.classList.add("hidden");
    Sync.pullCloudSessions().then(renderProfessorDashboard);
  });

  document.getElementById("profLogoutBtn").addEventListener("click", () => {
    if (profPollTimer) clearInterval(profPollTimer);
    professorView.classList.add("hidden");
    loginView.classList.remove("hidden");
  });

  Sync.subscribe(
    () => {
      renderProfessorDashboard();
      if (currentStudent && examActive && !examSubmitted) {
        const me = Sync.readAllSessions()[currentStudent.studentId];
        if (me && me.status === "FORCED_BY_PROFESSOR") {
          submitExam("FORCED_BY_PROFESSOR");
        }
      }
    },
    (duplicateMsg) => handleDuplicateTabSignal(duplicateMsg)
  );
})();
