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
  // 1. ROLE-BASED LOGIN (STUDENT, PROFESSOR, MIS ADMIN)
  // =====================================================================
  const loginView = document.getElementById("loginView");
  const studentExamView = document.getElementById("studentExamView");
  const professorView = document.getElementById("professorView");
  const adminView = document.getElementById("adminView");

  const tabStudent = document.getElementById("tabStudent");
  const tabProfessor = document.getElementById("tabProfessor");
  const tabAdmin = document.getElementById("tabAdmin");
  const studentNameGroup = document.getElementById("studentNameGroup");
  const studentNameInput = document.getElementById("studentNameInput");
  const idFieldLabel = document.getElementById("idFieldLabel");
  const userIdInput = document.getElementById("userIdInput");
  const passwordInput = document.getElementById("passwordInput");
  const roomCodeInput = document.getElementById("roomCodeInput");
  const loginSubmitBtn = document.getElementById("loginSubmitBtn");
  const loginError = document.getElementById("loginError");
  const helpToggleBtn = document.getElementById("helpToggleBtn");
  const helpBox = document.getElementById("helpBox");
  const helpArrow = document.getElementById("helpArrow");

  roomCodeInput.value = Sync.getRoomCode();

  let selectedRole = "student";
  let currentStudent = null;
  let currentProfessor = null;
  let currentAdmin = null;

  function setRoleTab(role) {
    selectedRole = role;
    loginError.classList.add("hidden");

    [tabStudent, tabProfessor, tabAdmin].forEach((tab) => {
      tab.classList.remove("active");
      tab.setAttribute("aria-selected", "false");
    });

    document.getElementById("studentHelpText").classList.add("hidden");
    document.getElementById("professorHelpText").classList.add("hidden");
    document.getElementById("adminHelpText").classList.add("hidden");

    if (role === "student") {
      tabStudent.classList.add("active");
      tabStudent.setAttribute("aria-selected", "true");
      studentNameGroup.classList.remove("hidden");
      idFieldLabel.textContent = "Student ID";
      userIdInput.placeholder = "e.g. 2026-1041";
      loginSubmitBtn.textContent = "Sign In to Exam";
      document.getElementById("studentHelpText").classList.remove("hidden");
    } else if (role === "professor") {
      tabProfessor.classList.add("active");
      tabProfessor.setAttribute("aria-selected", "true");
      studentNameGroup.classList.add("hidden");
      idFieldLabel.textContent = "Professor ID";
      userIdInput.placeholder = "e.g. PROF-101";
      loginSubmitBtn.textContent = "Open Faculty Dashboard";
      document.getElementById("professorHelpText").classList.remove("hidden");
    } else {
      tabAdmin.classList.add("active");
      tabAdmin.setAttribute("aria-selected", "true");
      studentNameGroup.classList.add("hidden");
      idFieldLabel.textContent = "MIS Admin ID";
      userIdInput.placeholder = "e.g. ADMIN-01";
      loginSubmitBtn.textContent = "Open MIS Command Center";
      document.getElementById("adminHelpText").classList.remove("hidden");
    }
  }

  tabStudent.addEventListener("click", () => setRoleTab("student"));
  tabProfessor.addEventListener("click", () => setRoleTab("professor"));
  tabAdmin.addEventListener("click", () => setRoleTab("admin"));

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
    } else if (selectedRole === "professor") {
      userIdInput.value = "PROF-101";
      passwordInput.value = "proctor2026";
    } else {
      userIdInput.value = "ADMIN-01";
      passwordInput.value = "misadmin2026";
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
    const room = Sync.setRoomCode(roomCodeInput.value);
    roomCodeInput.value = room;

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
    } else if (selectedRole === "professor") {
      const profRecord = window.DEMO_ACCOUNTS.professors[upperId];
      if ((profRecord && profRecord.pass !== pwd) || (!profRecord && pwd !== "proctor2026")) {
        loginError.textContent = "Invalid Professor ID or password. Use PROF-101 / proctor2026.";
        loginError.classList.remove("hidden");
        return;
      }

      currentProfessor = {
        profId: upperId,
        profName: profRecord ? profRecord.name : `Professor (${upperId})`
      };
      launchProfessorDashboard();
    } else {
      const adminRecord = window.DEMO_ACCOUNTS.admins[upperId];
      if ((adminRecord && adminRecord.pass !== pwd) || (!adminRecord && pwd !== "misadmin2026")) {
        loginError.textContent = "Invalid MIS Admin ID or password. Use ADMIN-01 / misadmin2026.";
        loginError.classList.remove("hidden");
        return;
      }

      currentAdmin = {
        adminId: upperId,
        adminName: adminRecord ? adminRecord.name : `MIS Admin (${upperId})`
      };
      launchAdminDashboard();
    }
  });

  // =====================================================================
  // 2. MIS DEVICE TELEMETRY & EXTENSION / DOM INJECTION SCANNER
  // =====================================================================
  let deviceTelemetry = {};
  let detectedExtensions = [];
  let activityLog = [];
  let domObserver = null;
  const knownExtensionSignatures = new Set();

  function detectBrowserAndOS() {
    const ua = navigator.userAgent || "";
    let os = "Unknown OS";
    if (/Android/i.test(ua)) os = "Android";
    else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS / iPadOS";
    else if (/Windows NT/i.test(ua)) os = "Windows";
    else if (/Mac OS X/i.test(ua)) os = "macOS";
    else if (/Linux/i.test(ua)) os = "Linux";

    let browser = "Browser";
    if (/Edg\//i.test(ua)) browser = "Microsoft Edge";
    else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = "Opera";
    else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Google Chrome";
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Apple Safari";
    else if (/Firefox\//i.test(ua)) browser = "Mozilla Firefox";

    const isMobile = /Mobi|Android|iPhone|iPad/i.test(ua) || (navigator.maxTouchPoints || 0) > 1;
    return {
      deviceType: isMobile ? "Mobile / Tablet" : "Desktop / Laptop",
      os,
      browser
    };
  }

  async function collectDeviceTelemetry() {
    const info = detectBrowserAndOS();
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;

    let mediaSummary = "Permission pending";
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const mics = devices.filter((d) => d.kind === "audioinput").length;
        const cams = devices.filter((d) => d.kind === "videoinput").length;
        const speakers = devices.filter((d) => d.kind === "audiooutput").length;
        mediaSummary = `${cams} Cam, ${mics} Mic, ${speakers} Audio Out`;
      }
    } catch (_) {
      mediaSummary = "Restricted by browser";
    }

    deviceTelemetry = {
      ...info,
      screenRes: `${window.screen.width}x${window.screen.height}`,
      viewportRes: `${window.innerWidth}x${window.innerHeight}`,
      multiMonitor: Boolean(window.screen && window.screen.isExtended),
      cpuCores: navigator.hardwareConcurrency || "N/A",
      deviceMemory: navigator.deviceMemory ? `${navigator.deviceMemory} GB` : "N/A",
      touchPoints: navigator.maxTouchPoints || 0,
      language: navigator.language || "en",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      online: navigator.onLine,
      networkType: conn ? `${conn.effectiveType || "online"} (${conn.downlink || "?"} Mbps)` : (navigator.onLine ? "Online" : "Offline"),
      mediaDevices: mediaSummary
    };
  }

  function logStudentActivity(category, action, detail) {
    if (!currentStudent) return;
    activityLog.push({
      category,
      action,
      detail,
      timestamp: new Date().toLocaleTimeString(),
      epoch: Date.now()
    });
    if (activityLog.length > 150) {
      activityLog = activityLog.slice(-150);
    }
  }

  function identifyExtensionHeuristic(signature) {
    const s = signature.toLowerCase();
    if (s.includes("grammarly")) return "Grammarly Writing Assistant";
    if (s.includes("chatgpt") || s.includes("openai") || s.includes("claude") || s.includes("copilot") || s.includes("monica") || s.includes("sider") || s.includes("merlin")) {
      return "AI Assistant / LLM Sidebar Extension";
    }
    if (s.includes("quillbot")) return "QuillBot Paraphrasing Extension";
    if (s.includes("translate") || s.includes("deepl")) return "Page Translator Extension";
    if (s.includes("darkreader") || s.includes("dark-reader")) return "Dark Reader Theme Injector";
    if (s.includes("lastpass") || s.includes("bitwarden") || s.includes("1password")) return "Password Manager Overlay";
    if (s.includes("honey") || s.includes("adblock") || s.includes("ublock")) return "Ad-Blocker / Shopping Add-on";
    if (s.includes("chrome-extension://")) return "Chrome Browser Extension Injection";
    if (s.includes("moz-extension://")) return "Firefox Add-on Injection";
    return "Third-Party Extension / DOM Injector";
  }

  // Logs detected extensions to MIS Command Center in real time without falsely locking out passive add-ons
  function recordExtensionFinding(source, evidence) {
    const key = `${source}:${evidence}`.slice(0, 120);
    if (knownExtensionSignatures.has(key)) return;
    knownExtensionSignatures.add(key);

    const suspectedName = identifyExtensionHeuristic(`${source} ${evidence}`);
    const entry = {
      suspectedName,
      source,
      evidence: evidence.slice(0, 140),
      timestamp: new Date().toLocaleTimeString()
    };

    detectedExtensions.push(entry);
    logStudentActivity("EXTENSION", `Extension Detected: ${suspectedName}`, `${source} — ${entry.evidence}`);
    broadcastStudentProgress();
  }

  function scanEnvironmentForExtensions() {
    const allowedScripts = new Set(["questions.js", "sync.js", "app.js"]);
    document.querySelectorAll("script[src]").forEach((sc) => {
      const src = sc.getAttribute("src") || "";
      if (!allowedScripts.has(src)) {
        recordExtensionFinding("Injected <script>", src);
      }
    });

    const suspiciousSelectors = [
      "[data-grammarly-shadow-root]",
      "grammarly-desktop-integration",
      "[id*='grammarly']",
      "[id*='chatgpt']",
      "[id*='monica']",
      "[id*='sider']",
      "[id*='quillbot']",
      "[class*='darkreader']",
      "iframe[src^='chrome-extension://']",
      "iframe[src^='moz-extension://']",
      "link[href^='chrome-extension://']",
      "link[href^='moz-extension://']"
    ];

    suspiciousSelectors.forEach((sel) => {
      try {
        const found = document.querySelector(sel);
        if (found) {
          recordExtensionFinding("Extension DOM Element", `${found.tagName.toLowerCase()} (${sel})`);
        }
      } catch (_) {}
    });

    try {
      if (Function.prototype.toString.call(window.fetch).indexOf("[native code]") === -1) {
        recordExtensionFinding("API Hook Detected", "window.fetch wrapped by extension");
      }
    } catch (_) {}
  }

  function startDomMutationWatcher() {
    if (domObserver) domObserver.disconnect();
    domObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((node) => {
          if (node.nodeType !== 1) return;
          const tag = (node.tagName || "").toLowerCase();
          const id = node.id || "";
          const cls = typeof node.className === "string" ? node.className : "";
          const src = node.getAttribute ? (node.getAttribute("src") || node.getAttribute("href") || "") : "";

          if (node.closest && (node.closest("#questionsColumn") || node.closest("#navGrid"))) return;

          const isExtensionProtocol = src.startsWith("chrome-extension://") || src.startsWith("moz-extension://");
          const isCustomOverlayTag = tag.includes("-") && !["app-header"].includes(tag);
          const isInjectedScriptOrFrame = (tag === "script" || tag === "iframe") && !["questions.js", "sync.js", "app.js"].includes(src);

          if (isExtensionProtocol || isCustomOverlayTag || isInjectedScriptOrFrame) {
            recordExtensionFinding(
              "Live DOM Injection",
              `<${tag}${id ? " id=" + id : ""}${cls ? " class=" + cls.slice(0, 40) : ""}> ${src}`
            );
          }
        });
      }
    });

    domObserver.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  // =====================================================================
  // 3. STUDENT 50-ITEM PROCTORED EXAMINATION & 18-RULE ENGINE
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
  let hoverSyncTimer = null;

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

  function isWarningModalOpen() {
    return violationOverlay && !violationOverlay.classList.contains("hidden");
  }

  function stopExamBackgroundTimers() {
    if (timerInterval) clearInterval(timerInterval);
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    if (integrityInterval) clearInterval(integrityInterval);
    if (hoverSyncTimer) clearTimeout(hoverSyncTimer);
    if (domObserver) domObserver.disconnect();
    timerInterval = null;
    heartbeatInterval = null;
    integrityInterval = null;
    hoverSyncTimer = null;
    domObserver = null;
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

  function broadcastStudentProgress(statusOverride, urgent) {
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

    deviceTelemetry.viewportRes = `${window.innerWidth}x${window.innerHeight}`;
    deviceTelemetry.online = navigator.onLine;

    Sync.saveStudentSession(
      {
        studentId: currentStudent.studentId,
        studentName: currentStudent.studentName,
        status,
        currentQuestion: currentQuestionNum,
        answers: [...userAnswers],
        answeredCount,
        correctCount,
        percentage,
        violations: [...violations],
        detectedExtensions: [...detectedExtensions],
        activityLog: [...activityLog],
        deviceTelemetry: { ...deviceTelemetry },
        remainingSeconds,
        heartbeatHealthy,
        lastHeartbeatAt: Date.now(),
        updatedAt: Date.now()
      },
      Boolean(urgent)
    );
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
          if (hoverSyncTimer) clearTimeout(hoverSyncTimer);
          hoverSyncTimer = setTimeout(() => broadcastStudentProgress(), 450);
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
          const prevAns = userAnswers[idx];
          userAnswers[idx] = optIdx;
          currentQuestionNum = qNum;
          lastActivityAt = Date.now();
          card.classList.add("answered");
          const navBtn = document.getElementById(`nav-btn-${qNum}`);
          if (navBtn) navBtn.classList.add("done");

          const choiceLetter = String.fromCharCode(65 + optIdx);
          const isCorrect = optIdx === item.ans;
          logStudentActivity(
            "ANSWER",
            prevAns === null ? `Answered Q${qNum} (${choiceLetter})` : `Changed Q${qNum} to ${choiceLetter}`,
            `${optText} [${isCorrect ? "Correct" : "Incorrect"}]`
          );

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
        logStudentActivity("INFO", `Navigated to Q${qNum}`, "Jumped via question navigator");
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

  async function launchStudentExamView() {
    loginView.classList.add("hidden");
    professorView.classList.add("hidden");
    adminView.classList.add("hidden");
    studentExamView.classList.remove("hidden");

    stopExamBackgroundTimers();
    examActive = false;
    examSubmitted = false;
    fullscreenWasEntered = false;
    pointerLockWasEntered = false;
    multiMonitorReported = false;
    graceUntil = 0;
    violations = [];
    detectedExtensions = [];
    activityLog = [];
    knownExtensionSignatures.clear();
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

    studentStatusSub.textContent = `${currentStudent.studentName} (${currentStudent.studentId}) • Room ${Sync.getRoomCode()}`;
    document.getElementById("welcomeExamineeText").innerHTML =
      `Examinee: <strong>${currentStudent.studentName}</strong> (<code>${currentStudent.studentId}</code>) &bull; Room: <code>${Sync.getRoomCode()}</code>. Maximum limit: <strong>3 violations</strong>.`;

    renderExamQuestions();
    await collectDeviceTelemetry();
    scanEnvironmentForExtensions();
    logStudentActivity(
      "INFO",
      "Examinee Signed In",
      `${deviceTelemetry.deviceType} • ${deviceTelemetry.os} • ${deviceTelemetry.browser} (${deviceTelemetry.screenRes})`
    );
    broadcastStudentProgress("WAITING", true);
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
    if (!examActive || examSubmitted || isWarningModalOpen()) return;
    if (document.hidden) {
      recordViolation("Tab / App Switching", "Exam tab became hidden or user switched to another app.");
    }
  });

  // 2. Window Focus Loss or Minimizing
  window.addEventListener("blur", () => {
    if (!examActive || examSubmitted || isWarningModalOpen() || Date.now() < graceUntil) return;
    setTimeout(() => {
      if (!document.hasFocus() && examActive && !examSubmitted && !isWarningModalOpen() && Date.now() > graceUntil) {
        recordViolation("Window Focus Loss / Minimized", "Exam window lost focus, was minimized, or an overlay app opened.");
      }
    }, 120);
  });

  // 3. Mouse Cursor Leaving the Exam Window
  document.addEventListener("mouseleave", (e) => {
    if (!examActive || examSubmitted || isWarningModalOpen() || Date.now() < graceUntil) return;
    if (e.clientY <= 0 || e.clientX <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
      recordViolation("Mouse Cursor Left Window", "Mouse pointer moved outside the exam viewport boundaries.");
    }
  });

  // 4. Text Selection or Highlighting
  document.addEventListener("selectstart", (e) => {
    if (!examActive || examSubmitted || isWarningModalOpen()) return;
    e.preventDefault();
    recordViolation("Text Selection / Highlighting", "Attempted to select or highlight exam text.");
  });

  document.addEventListener("selectionchange", () => {
    if (!examActive || examSubmitted || isWarningModalOpen()) return;
    const sel = window.getSelection();
    if (sel && sel.toString().trim().length > 0) {
      sel.removeAllRanges();
      recordViolation("Text Selection / Highlighting", "Text selection range detected and cleared.");
    }
  });

  // 5. Copying, Cutting, Pasting, or Dragging Content
  ["copy", "cut", "paste"].forEach((evt) => {
    document.addEventListener(evt, (e) => {
      if (!examActive || examSubmitted || isWarningModalOpen()) return;
      e.preventDefault();
      recordViolation("Clipboard Action Blocked", `Attempted to ${evt} exam content.`);
    });
  });

  ["dragstart", "drop"].forEach((evt) => {
    document.addEventListener(evt, (e) => {
      if (!examActive || examSubmitted || isWarningModalOpen()) return;
      e.preventDefault();
      recordViolation("Content Dragging Blocked", `Attempted to ${evt} content inside the exam.`);
    });
  });

  // 6. Right-Clicking or Opening Context Menu
  document.addEventListener("contextmenu", (e) => {
    if (!examActive || examSubmitted || isWarningModalOpen()) return;
    e.preventDefault();
    recordViolation("Right-Click / Context Menu", "Attempted to open the right-click context menu.");
  });

  // 7 & 8. Mobile Notification Drawer Swipes, Edge Gestures, Multi-Finger & Touch Interruptions
  document.addEventListener("touchstart", (e) => {
    if (!examActive || examSubmitted || isWarningModalOpen() || !e.touches || e.touches.length === 0) return;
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
    if (!examActive || examSubmitted || isWarningModalOpen() || !touchInProgress || !e.touches || e.touches.length === 0) return;

    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const deltaX = currentX - touchStartX;
    const deltaY = currentY - touchStartY;

    if (touchStartY <= 36 && deltaY > 28) {
      touchInProgress = false;
      recordViolation(
        "Notification Drawer Swipe",
        "Swiped down from the top screen edge to open notifications or quick settings."
      );
      return;
    }

    const nearLeftEdge = touchStartX <= 24 && deltaX > 32;
    const nearRightEdge = touchStartX >= window.innerWidth - 24 && deltaX < -32;
    if (nearLeftEdge || nearRightEdge) {
      touchInProgress = false;
      recordViolation(
        "Screen Edge Gesture",
        "Swiped inward from screen edge (floating app sidebar, edge panel, or back gesture)."
      );
      return;
    }

    if (touchStartY >= window.innerHeight - 26 && deltaY < -32) {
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
    if (!examActive || examSubmitted || isWarningModalOpen() || !touchInProgress) return;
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
    graceUntil = Date.now() + 900;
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
      graceUntil = Date.now() + 700;
      syncViewportBaseline();
      return;
    }
    if (!examActive || examSubmitted || isWarningModalOpen()) return;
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
    if (!examActive || examSubmitted || isWarningModalOpen()) return;
    if (pointerLockWasEntered && Date.now() > graceUntil) {
      recordViolation("Pointer Lock Exited", "Pointer lock was released during the examination.");
    }
  });

  // 10 & 13. Window Resizing, Split-Screen, DevTools, and Mobile Screen Rotation
  function handleOrientationFlip() {
    if (!examActive || examSubmitted || isWarningModalOpen()) return;
    graceUntil = Date.now() + 750;
    syncViewportBaseline();
    recordViolation("Mobile Screen Rotation", "Device screen orientation was rotated during the exam.");
  }

  window.addEventListener("orientationchange", handleOrientationFlip);
  if (screen.orientation && typeof screen.orientation.addEventListener === "function") {
    screen.orientation.addEventListener("change", handleOrientationFlip);
  }

  window.addEventListener("resize", () => {
    if (!examActive || examSubmitted || isWarningModalOpen() || Date.now() < graceUntil) return;

    const nowPortrait = window.innerHeight >= window.innerWidth;
    if (nowPortrait !== lastIsPortrait && window.innerWidth < 1024) {
      lastIsPortrait = nowPortrait;
      syncViewportBaseline();
      recordViolation("Mobile Screen Rotation", "Viewport aspect flipped between portrait and landscape.");
      return;
    }

    const widthDiff = Math.abs(window.innerWidth - baselineWidth);
    const heightDiff = Math.abs(window.innerHeight - baselineHeight);
    const isDesktop = window.innerWidth >= 768;

    // On mobile, ignore browser address-bar height changes; only flag width changes (split-screen)
    if ((isDesktop && (widthDiff > 65 || heightDiff > 120)) || (!isDesktop && widthDiff > 65)) {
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
      deviceTelemetry.multiMonitor = true;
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
    if (!examActive || examSubmitted || isWarningModalOpen()) return;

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
    if (!examActive || examSubmitted || isWarningModalOpen()) return;
    if (e.key === "PrintScreen" || e.code === "PrintScreen") {
      recordViolation("Screenshot Key Pressed", "PrintScreen capture key detected.");
    }
  }, { capture: true });

  // 15. Connecting or Disconnecting Audio/Media Devices
  if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === "function") {
    navigator.mediaDevices.addEventListener("devicechange", () => {
      if (!examActive || examSubmitted) return;
      collectDeviceTelemetry();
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
      if (idleSeconds >= IDLE_TIMEOUT_SECONDS && !isWarningModalOpen()) {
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

  // 18. Script Tampering, Extensions & Browser Integrity Checks
  function startIntegrityGuard() {
    integrityInterval = setInterval(() => {
      if (!examActive || examSubmitted) return;

      // Scan for extensions and report to MIS Admin silently
      scanEnvironmentForExtensions();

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

      if (window.innerWidth >= 768 && !isWarningModalOpen()) {
        const widthGap = window.outerWidth - window.innerWidth;
        const heightGap = window.outerHeight - window.innerHeight;
        if (widthGap > 190 || heightGap > 220) {
          recordViolation("Developer Tools Detected", "Docked browser Developer Tools panel detected.");
        }
      }
    }, 2500);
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
    logStudentActivity("VIOLATION", `Strike ${strikeNumber}: ${type}`, detail);

    if (strikeSlots[strikeNumber - 1]) {
      strikeSlots[strikeNumber - 1].classList.add("triggered");
    }

    broadcastStudentProgress(null, true);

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

    examSubmitted = true;
    examActive = false;
    document.body.classList.remove("exam-locked");
    stopExamBackgroundTimers();

    const finalReason = reason || "MANUAL";
    logStudentActivity("INFO", `Exam Submitted (${finalReason})`, `Final violations: ${violations.length}/${MAX_VIOLATIONS}`);
    broadcastStudentProgress(finalReason, true);

    if (liveDot) liveDot.classList.remove("active");
    if (heartbeatPill) heartbeatPill.textContent = "Heartbeat: Submitted";
    if (violationOverlay) violationOverlay.classList.add("hidden");

    document.querySelectorAll("#studentExamView input, #sideSubmitBtn, #questionsColumn button").forEach((el) => {
      el.disabled = true;
    });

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
      } else if (finalReason === "FORCED_BY_PROFESSOR" || finalReason === "FORCED_BY_ADMIN") {
        heading.textContent = "Exam Submitted by Proctor / MIS Admin";
        heading.style.color = "#fcd34d";
        banner.className = "status-banner auto-violation";
        banner.textContent = "Your exam session was closed and submitted by an authorized Proctor or MIS Administrator.";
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

    try {
      if (isFullscreen() && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (_) {}
  }

  function resumeUnlockedExamFromAdmin(updatedRecord) {
    violations = Array.isArray(updatedRecord.violations) ? updatedRecord.violations : [];
    examSubmitted = false;
    examActive = true;
    document.body.classList.add("exam-locked");
    submittedOverlay.classList.add("hidden");
    violationOverlay.classList.add("hidden");
    liveDot.classList.add("active");

    strikeSlots.forEach((slot, i) => {
      if (slot) slot.classList.toggle("triggered", i < violations.length);
    });

    document.querySelectorAll("#studentExamView input, #sideSubmitBtn, #questionsColumn button").forEach((el) => {
      el.disabled = false;
    });

    logStudentActivity("INFO", "Session Unlocked by MIS Admin", "Strikes reset and exam resumed");
    startDomMutationWatcher();
    startHeartbeatAndIdleMonitor();
    startIntegrityGuard();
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

    logStudentActivity("INFO", "Exam Started (Fullscreen Active)", "18-point proctoring & MIS DOM scanner armed");
    if (currentStudent) {
      Sync.announceActiveExamTab(currentStudent.studentId);
    }
    broadcastStudentProgress("IN_PROGRESS", true);
    startDomMutationWatcher();
    scanEnvironmentForExtensions();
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
    graceUntil = Date.now() + 900;
    violationOverlay.classList.add("hidden");
  });

  document.getElementById("sideSubmitBtn").addEventListener("click", () => {
    submitExam("MANUAL");
  });

  // =====================================================================
  // 4. SHARED STATUS & SYNC HELPERS FOR PROFESSOR & MIS ADMIN
  // =====================================================================
  let monitorPollTimer = null;
  let inspectedStudentId = null;
  let misSelectedStudentId = null;

  function refreshAllSyncPills() {
    const health = Sync.getSyncHealth();
    const timeSuffix = health.lastTime ? ` • ${health.lastTime}` : "";
    const label = `&#9679; Room: ${health.roomCode} (${health.mode}${timeSuffix})`;

    ["profSyncPill", "adminSyncPill"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.innerHTML = label;
        el.style.color = health.ok ? "#6ee7b7" : "#fcd34d";
      }
    });
  }

  async function forceSyncNow() {
    await Sync.pullCloudSessions();
    refreshAllSyncPills();
    renderProfessorDashboard();
    renderAdminDashboard();
  }

  function getStatusBadgeHtml(student) {
    if (student.status === "AUTO_VIOLATION") {
      return `<span class="badge flagged">Auto-Submitted (3/3)</span>`;
    }
    if (student.status === "FORCED_BY_PROFESSOR" || student.status === "FORCED_BY_ADMIN") {
      return `<span class="badge flagged">Force-Submitted</span>`;
    }
    if (student.status === "TIME_EXPIRED") {
      return `<span class="badge warn">Submitted (Time Out)</span>`;
    }
    if (student.status === "SUBMITTED" || student.status === "MANUAL") {
      return `<span class="badge clean">&#10003; Submitted</span>`;
    }
    const hbAge = Date.now() - (student.lastHeartbeatAt || student.updatedAt || Date.now());
    const hbTag = hbAge > 15000
      ? `<div style="font-size:0.72rem;color:#fca5a5;margin-top:4px;">&#9888; Heartbeat Stale (${Math.round(hbAge / 1000)}s)</div>`
      : `<div style="font-size:0.72rem;color:#6ee7b7;margin-top:4px;">&#9679; Live Heartbeat</div>`;

    if (student.violations && student.violations.length > 0) {
      return `<span class="badge warn">In Progress (${student.violations.length}/3)</span>${hbTag}`;
    }
    if (student.status === "WAITING") {
      return `<span class="badge">Reading Rules</span>${hbTag}`;
    }
    return `<span class="badge live">&#9679; Answering Live</span>${hbTag}`;
  }

  function startMonitorPolling() {
    if (monitorPollTimer) clearInterval(monitorPollTimer);
    forceSyncNow();

    monitorPollTimer = setInterval(() => {
      forceSyncNow();
    }, 3500);
  }

  // =====================================================================
  // 5. PROFESSOR LIVE PROCTORING DASHBOARD
  // =====================================================================
  const rosterTableBody = document.getElementById("rosterTableBody");
  const globalViolationFeed = document.getElementById("globalViolationFeed");
  const profSearchInput = document.getElementById("profSearchInput");
  const profStatusFilter = document.getElementById("profStatusFilter");
  const inspectorModal = document.getElementById("inspectorModal");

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
        return ["SUBMITTED", "MANUAL", "AUTO_VIOLATION", "TIME_EXPIRED", "FORCED_BY_PROFESSOR", "FORCED_BY_ADMIN"].includes(s.status);
      }
      return true;
    });

    if (filteredStudents.length === 0) {
      rosterTableBody.innerHTML = `
        <tr>
          <td colspan="7" class="empty-table-cell">
            Waiting for students in room <strong>${Sync.getRoomCode()}</strong>. Open this URL on any phone or browser tab and sign in as a Student.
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
        const tele = s.deviceTelemetry || {};

        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td>
            <div style="font-weight: 700;">${s.studentName}</div>
            <div style="font-size: 0.78rem; color: var(--muted); font-family: monospace;">${s.studentId}</div>
            <div style="font-size: 0.72rem; color: #93c5fd;">${tele.deviceType || "Device"} &bull; ${tele.os || ""}</div>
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
    adminView.classList.add("hidden");
    professorView.classList.remove("hidden");

    document.getElementById("profHeaderSub").textContent =
      `Signed in as ${currentProfessor.profName} (${currentProfessor.profId})`;

    refreshAllSyncPills();
    renderAnswerKeyPanel();
    startMonitorPolling();
  }

  document.querySelectorAll("[data-prof-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-prof-tab]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.getAttribute("data-prof-tab");
      document.getElementById("tabPanelRoster").classList.toggle("hidden", target !== "roster");
      document.getElementById("tabPanelViolations").classList.toggle("hidden", target !== "violations");
      document.getElementById("tabPanelAnswerKey").classList.toggle("hidden", target !== "answerkey");
    });
  });

  profSearchInput.addEventListener("input", renderProfessorDashboard);
  profStatusFilter.addEventListener("change", renderProfessorDashboard);
  document.getElementById("profRefreshBtn").addEventListener("click", forceSyncNow);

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
      Sync.saveStudentSession(sessions[inspectedStudentId], true);
      renderProfessorDashboard();
    }
  });

  document.getElementById("profClearBtn").addEventListener("click", async () => {
    if (confirm(`Clear all examinee records in room ${Sync.getRoomCode()}?`)) {
      await Sync.clearAllSessions();
      renderProfessorDashboard();
      renderAdminDashboard();
    }
  });

  document.getElementById("profLogoutBtn").addEventListener("click", () => {
    if (monitorPollTimer) clearInterval(monitorPollTimer);
    professorView.classList.add("hidden");
    loginView.classList.remove("hidden");
  });

  // =====================================================================
  // 6. MIS / SYSTEM ADMINISTRATOR COMMAND CENTER
  // =====================================================================
  const misRosterBody = document.getElementById("misRosterBody");
  const misExtensionFeed = document.getElementById("misExtensionFeed");
  const misMasterTimeline = document.getElementById("misMasterTimeline");
  const misSearchInput = document.getElementById("misSearchInput");
  const misForensicModal = document.getElementById("misForensicModal");

  function renderAdminDashboard() {
    if (adminView.classList.contains("hidden")) return;

    const sessionsObj = Sync.readAllSessions();
    const allStudents = Object.values(sessionsObj).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    const totalExtAlerts = allStudents.reduce((sum, s) => sum + (s.detectedExtensions ? s.detectedExtensions.length : 0), 0);
    const totalLoggedEvents = allStudents.reduce((sum, s) => sum + (s.activityLog ? s.activityLog.length : 0), 0);
    const hwFlags = allStudents.filter((s) => (s.deviceTelemetry && s.deviceTelemetry.multiMonitor) || (s.violations || []).some((v) => /Monitor|Developer|Device|Rotation/i.test(v.type))).length;

    document.getElementById("misKpiDevices").textContent = String(allStudents.length);
    document.getElementById("misKpiExtensions").textContent = String(totalExtAlerts);
    document.getElementById("misKpiEvents").textContent = String(totalLoggedEvents);
    document.getElementById("misKpiHardware").textContent = String(hwFlags);

    const query = misSearchInput.value.trim().toLowerCase();
    const filtered = allStudents.filter((s) => {
      if (!query) return true;
      const tele = s.deviceTelemetry || {};
      const extText = (s.detectedExtensions || []).map((e) => `${e.suspectedName} ${e.evidence}`).join(" ").toLowerCase();
      return (
        s.studentId.toLowerCase().includes(query) ||
        s.studentName.toLowerCase().includes(query) ||
        (tele.os || "").toLowerCase().includes(query) ||
        (tele.browser || "").toLowerCase().includes(query) ||
        extText.includes(query)
      );
    });

    if (filtered.length === 0) {
      misRosterBody.innerHTML = `
        <tr>
          <td colspan="6" class="empty-table-cell">
            No active client telemetry in room <strong>${Sync.getRoomCode()}</strong> yet. Have a student sign in on any phone or browser tab.
          </td>
        </tr>
      `;
    } else {
      misRosterBody.innerHTML = "";
      filtered.forEach((s) => {
        const tele = s.deviceTelemetry || {};
        const extList = s.detectedExtensions || [];
        const extBadge = extList.length > 0
          ? `<span class="badge flagged">&#9888; ${extList.length} Extension / DOM Alert(s)</span>
             <div style="font-size:0.74rem;color:#fca5a5;margin-top:4px;">${extList[0].suspectedName}</div>`
          : `<span class="badge clean">&#10003; No Injections</span>`;

        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td>
            <div style="font-weight: 700;">${s.studentName}</div>
            <div style="font-size: 0.78rem; color: var(--muted); font-family: monospace;">${s.studentId}</div>
          </td>
          <td>
            <div style="font-weight: 600;">${tele.deviceType || "Unknown"} &bull; ${tele.os || "OS"}</div>
            <div style="font-size: 0.76rem; color: var(--muted);">${tele.browser || "Browser"} &bull; ${tele.viewportRes || "--"}</div>
          </td>
          <td>${extBadge}</td>
          <td>
            <div style="font-size: 0.78rem;">${tele.networkType || "Online"}</div>
            <div style="font-size: 0.74rem; color: var(--muted);">${tele.mediaDevices || "Media N/A"}</div>
          </td>
          <td>
            ${getStatusBadgeHtml(s)}
            <div style="font-size: 0.78rem; margin-top: 4px; font-weight: 600;">
              Score: ${s.correctCount || 0}/${QUESTIONS.length} (${s.percentage || 0}%)
            </div>
          </td>
          <td>
            <button type="button" class="primary-btn mis-inspect-btn" data-sid="${s.studentId}" style="padding: 7px 12px; font-size: 0.8rem;">
              Full MIS Forensics
            </button>
          </td>
        `;
        misRosterBody.appendChild(tr);
      });

      misRosterBody.querySelectorAll(".mis-inspect-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          openMisForensicModal(btn.getAttribute("data-sid"));
        });
      });
    }

    const allExt = [];
    allStudents.forEach((s) => {
      (s.detectedExtensions || []).forEach((ext) => {
        allExt.push({ studentId: s.studentId, studentName: s.studentName, ...ext });
      });
    });

    if (allExt.length === 0) {
      misExtensionFeed.innerHTML = `<li class="muted-note">No third-party browser extension DOM injections detected across active examinees.</li>`;
    } else {
      misExtensionFeed.innerHTML = "";
      allExt.forEach((ext) => {
        const li = document.createElement("li");
        li.className = "audit-item";
        li.innerHTML = `
          <div>
            <strong>${ext.studentName} (${ext.studentId}) &mdash; ${ext.suspectedName}</strong>
            <div style="color: var(--muted); font-size: 0.8rem;">Source: ${ext.source} &bull; Evidence: <code>${ext.evidence}</code></div>
          </div>
          <span style="font-family: monospace; color: var(--muted); white-space: nowrap;">${ext.timestamp}</span>
        `;
        misExtensionFeed.appendChild(li);
      });
    }

    const masterEvents = [];
    allStudents.forEach((s) => {
      (s.activityLog || []).forEach((ev) => {
        masterEvents.push({ studentId: s.studentId, studentName: s.studentName, ...ev });
      });
    });
    masterEvents.sort((a, b) => (b.epoch || 0) - (a.epoch || 0));

    if (masterEvents.length === 0) {
      misMasterTimeline.innerHTML = `<li class="muted-note">No student events logged yet.</li>`;
    } else {
      misMasterTimeline.innerHTML = "";
      masterEvents.slice(0, 120).forEach((ev) => {
        const itemClass =
          ev.category === "VIOLATION" || ev.category === "EXTENSION"
            ? "audit-item"
            : ev.category === "ANSWER"
            ? "audit-item info-item"
            : "audit-item warn-item";

        const li = document.createElement("li");
        li.className = itemClass;
        li.innerHTML = `
          <div>
            <strong>[${ev.category}] ${ev.studentName} (${ev.studentId}): ${ev.action}</strong>
            <div style="color: var(--muted); font-size: 0.8rem;">${ev.detail}</div>
          </div>
          <span style="font-family: monospace; color: var(--muted); white-space: nowrap;">${ev.timestamp}</span>
        `;
        misMasterTimeline.appendChild(li);
      });
    }

    if (misSelectedStudentId && !misForensicModal.classList.contains("hidden")) {
      renderMisForensicDetails(misSelectedStudentId);
    }
  }

  function openMisForensicModal(studentId) {
    misSelectedStudentId = studentId;
    renderMisForensicDetails(studentId);
    misForensicModal.classList.remove("hidden");
  }

  function renderMisForensicDetails(studentId) {
    const s = Sync.readAllSessions()[studentId];
    if (!s) return;
    const tele = s.deviceTelemetry || {};

    document.getElementById("misModalTitle").textContent = `${s.studentName} — MIS Complete Forensic Audit`;
    document.getElementById("misModalMeta").textContent =
      `Student ID: ${s.studentId} • Status: ${s.status} • Score: ${s.correctCount || 0}/${QUESTIONS.length} (${s.percentage || 0}%) • Last Synced: ${new Date(s.updatedAt || Date.now()).toLocaleTimeString()}`;

    const teleGrid = document.getElementById("misTelemetryGrid");
    const fields = [
      { lbl: "Device & OS", val: `${tele.deviceType || "Unknown"} • ${tele.os || "Unknown"}` },
      { lbl: "Browser Engine", val: tele.browser || "Unknown" },
      { lbl: "Screen / Viewport", val: `${tele.screenRes || "--"} (View: ${tele.viewportRes || "--"})` },
      { lbl: "Multi-Monitor State", val: tele.multiMonitor ? "EXTENDED DISPLAY DETECTED" : "Single Display" },
      { lbl: "Hardware Specs", val: `CPU: ${tele.cpuCores || "N/A"} cores • RAM: ${tele.deviceMemory || "N/A"}` },
      { lbl: "Media Peripherals", val: tele.mediaDevices || "N/A" },
      { lbl: "Network & Timezone", val: `${tele.networkType || "Online"} • ${tele.timezone || "UTC"}` },
      { lbl: "Violations / Strikes", val: `${(s.violations || []).length} / ${MAX_VIOLATIONS}` }
    ];

    teleGrid.innerHTML = fields
      .map((f) => `<div class="tele-box"><div class="tele-lbl">${f.lbl}</div><div class="tele-val">${f.val}</div></div>`)
      .join("");

    const extListEl = document.getElementById("misStudentExtList");
    const exts = s.detectedExtensions || [];
    if (exts.length === 0) {
      extListEl.innerHTML = `<li class="muted-note">Clean DOM — no extension scripts or overlays detected.</li>`;
    } else {
      extListEl.innerHTML = exts
        .map(
          (ext) => `
          <li class="audit-item">
            <div>
              <strong>${ext.suspectedName}</strong>
              <div style="color: var(--muted); font-size: 0.78rem;">${ext.source}: <code>${ext.evidence}</code></div>
            </div>
            <span style="font-family: monospace; color: var(--muted);">${ext.timestamp}</span>
          </li>`
        )
        .join("");
    }

    const actListEl = document.getElementById("misStudentActivityList");
    const logs = [...(s.activityLog || [])].reverse();
    if (logs.length === 0) {
      actListEl.innerHTML = `<li class="muted-note">No activity events recorded yet.</li>`;
    } else {
      actListEl.innerHTML = logs
        .map((ev) => {
          const cls =
            ev.category === "VIOLATION" || ev.category === "EXTENSION"
              ? "audit-item"
              : ev.category === "ANSWER"
              ? "audit-item info-item"
              : "audit-item warn-item";
          return `
            <li class="${cls}">
              <div>
                <strong>[${ev.category}] ${ev.action}</strong>
                <div style="color: var(--muted); font-size: 0.78rem;">${ev.detail}</div>
              </div>
              <span style="font-family: monospace; color: var(--muted);">${ev.timestamp}</span>
            </li>`;
        })
        .join("");
    }
  }

  function downloadJsonFile(filename, dataObj) {
    const blob = new Blob([JSON.stringify(dataObj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function launchAdminDashboard() {
    loginView.classList.add("hidden");
    studentExamView.classList.add("hidden");
    professorView.classList.add("hidden");
    adminView.classList.remove("hidden");

    document.getElementById("adminHeaderSub").textContent =
      `Signed in as ${currentAdmin.adminName} (${currentAdmin.adminId}) • Full MIS Telemetry Active`;

    refreshAllSyncPills();
    startMonitorPolling();
  }

  document.querySelectorAll("[data-mis-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-mis-tab]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.getAttribute("data-mis-tab");
      document.getElementById("misPanelDevices").classList.toggle("hidden", target !== "devices");
      document.getElementById("misPanelExtensions").classList.toggle("hidden", target !== "extensions");
      document.getElementById("misPanelTimeline").classList.toggle("hidden", target !== "timeline");
    });
  });

  misSearchInput.addEventListener("input", renderAdminDashboard);
  document.getElementById("adminRefreshBtn").addEventListener("click", forceSyncNow);

  document.getElementById("closeMisModalBtn").addEventListener("click", () => {
    misSelectedStudentId = null;
    misForensicModal.classList.add("hidden");
  });

  document.getElementById("misResetStrikesBtn").addEventListener("click", () => {
    if (!misSelectedStudentId) return;
    const sessions = Sync.readAllSessions();
    const s = sessions[misSelectedStudentId];
    if (s) {
      s.violations = [];
      s.status = "IN_PROGRESS";
      s.updatedAt = Date.now();
      s.activityLog = [
        ...(s.activityLog || []),
        {
          category: "INFO",
          action: "Strikes Reset & Unlocked by MIS Admin",
          detail: `Authorized by ${currentAdmin ? currentAdmin.adminId : "MIS"}`,
          timestamp: new Date().toLocaleTimeString(),
          epoch: Date.now()
        }
      ];
      Sync.saveStudentSession(s, true);
      renderAdminDashboard();
    }
  });

  document.getElementById("misForceSubmitBtn").addEventListener("click", () => {
    if (!misSelectedStudentId) return;
    const sessions = Sync.readAllSessions();
    const s = sessions[misSelectedStudentId];
    if (s) {
      s.status = "FORCED_BY_ADMIN";
      s.updatedAt = Date.now();
      Sync.saveStudentSession(s, true);
      renderAdminDashboard();
    }
  });

  document.getElementById("misExportStudentBtn").addEventListener("click", () => {
    if (!misSelectedStudentId) return;
    const s = Sync.readAllSessions()[misSelectedStudentId];
    if (s) {
      downloadJsonFile(`MIS_Audit_${s.studentId}_${Date.now()}.json`, s);
    }
  });

  document.getElementById("misExportAllBtn").addEventListener("click", () => {
    downloadJsonFile(`MIS_Room_${Sync.getRoomCode()}_${Date.now()}.json`, Sync.readAllSessions());
  });

  document.getElementById("misClearBtn").addEventListener("click", async () => {
    if (confirm(`Clear all examinee telemetry in room ${Sync.getRoomCode()}?`)) {
      await Sync.clearAllSessions();
      renderAdminDashboard();
      renderProfessorDashboard();
    }
  });

  document.getElementById("adminLogoutBtn").addEventListener("click", () => {
    if (monitorPollTimer) clearInterval(monitorPollTimer);
    adminView.classList.add("hidden");
    loginView.classList.remove("hidden");
  });

  // =====================================================================
  // 7. SHARED SYNC MODAL & LIVE SUBSCRIPTION
  // =====================================================================
  const cloudModal = document.getElementById("cloudModal");

  function openSyncSettingsModal() {
    document.getElementById("syncRoomInput").value = Sync.getRoomCode();
    document.getElementById("firebaseUrlInput").value = Sync.getCloudUrl();
    cloudModal.classList.remove("hidden");
  }

  document.getElementById("profCloudBtn").addEventListener("click", openSyncSettingsModal);
  document.getElementById("adminCloudBtn").addEventListener("click", openSyncSettingsModal);

  document.getElementById("closeCloudModalBtn").addEventListener("click", () => {
    cloudModal.classList.add("hidden");
  });

  document.getElementById("saveCloudUrlBtn").addEventListener("click", () => {
    const newRoom = Sync.setRoomCode(document.getElementById("syncRoomInput").value);
    roomCodeInput.value = newRoom;
    Sync.setCloudUrl(document.getElementById("firebaseUrlInput").value);
    refreshAllSyncPills();
    cloudModal.classList.add("hidden");
    startMonitorPolling();
  });

  Sync.subscribe(
    () => {
      renderProfessorDashboard();
      renderAdminDashboard();

      if (currentStudent) {
        const me = Sync.readAllSessions()[currentStudent.studentId];
        if (me) {
          if (examActive && !examSubmitted && (me.status === "FORCED_BY_PROFESSOR" || me.status === "FORCED_BY_ADMIN")) {
            submitExam(me.status);
          } else if (examSubmitted && me.status === "IN_PROGRESS" && (me.violations || []).length === 0) {
            resumeUnlockedExamFromAdmin(me);
          }
        }
      }
    },
    (duplicateMsg) => handleDuplicateTabSignal(duplicateMsg)
  );
})();
