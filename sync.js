window.ProctorSync = (() => {
  const STORAGE_PREFIX = "exam_proctor_room_v5_";
  const ROOM_KEY = "exam_active_room_code_v5";
  const CLOUD_URL_KEY = "exam_firebase_url_v5";
  const TAB_INSTANCE_ID = "tab_" + Math.random().toString(36).slice(2, 11);

  let currentRoomCode = (
    localStorage.getItem(ROOM_KEY) ||
    (window.EXAM_CONFIG && window.EXAM_CONFIG.DEFAULT_ROOM_CODE) ||
    "EXAM-2026-LIVE"
  ).toUpperCase().replace(/[^A-Z0-9_-]/g, "");

  let clearedAfterTimestamp = 0;
  let lastCloudPushAt = 0;
  let pendingCloudRecord = null;
  let cloudPushTimer = null;
  let lastSyncOk = true;
  let lastSyncTimeStr = "";

  const channel = typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("exam_proctor_live_channel_v5")
    : null;

  function getTabId() {
    return TAB_INSTANCE_ID;
  }

  function getRoomCode() {
    return currentRoomCode;
  }

  function setRoomCode(code) {
    const cleaned = (code || "EXAM-2026-LIVE").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    currentRoomCode = cleaned || "EXAM-2026-LIVE";
    localStorage.setItem(ROOM_KEY, currentRoomCode);
    return currentRoomCode;
  }

  function getStorageKey() {
    return STORAGE_PREFIX + currentRoomCode;
  }

  function getCloudUrl() {
    const cfgUrl = (window.EXAM_CONFIG && window.EXAM_CONFIG.DEFAULT_FIREBASE_URL) || "";
    const saved = localStorage.getItem(CLOUD_URL_KEY) || cfgUrl;
    return saved.trim().replace(/\/+$/, "");
  }

  function setCloudUrl(url) {
    const cleaned = (url || "").trim().replace(/\/+$/, "");
    if (cleaned) {
      localStorage.setItem(CLOUD_URL_KEY, cleaned);
    } else {
      localStorage.removeItem(CLOUD_URL_KEY);
    }
  }

  function getSyncHealth() {
    return {
      ok: lastSyncOk,
      lastTime: lastSyncTimeStr,
      roomCode: currentRoomCode,
      mode: getCloudUrl() ? "Firebase" : "Cloud Relay"
    };
  }

  function getRelayTopicUrl() {
    return `https://ntfy.sh/proctor_v5_${currentRoomCode.toLowerCase()}`;
  }

  function readAllSessions() {
    try {
      const raw = localStorage.getItem(getStorageKey());
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeAllSessions(sessions) {
    try {
      localStorage.setItem(getStorageKey(), JSON.stringify(sessions));
    } catch (_) {}

    if (channel) {
      try {
        channel.postMessage({
          type: "SYNC_UPDATE",
          roomCode: currentRoomCode,
          senderTabId: TAB_INSTANCE_ID,
          timestamp: Date.now()
        });
      } catch (_) {}
    }
  }

  function announceActiveExamTab(studentId) {
    if (!channel || !studentId) return;
    try {
      channel.postMessage({
        type: "ACTIVE_EXAM_TAB",
        roomCode: currentRoomCode,
        studentId,
        senderTabId: TAB_INSTANCE_ID,
        timestamp: Date.now()
      });
    } catch (_) {}
  }

  // Keep cloud relay payload strictly under 2,800 bytes so ntfy.sh never truncates or rejects it
  function buildCompactWirePacket(record) {
    const base = {
      studentId: record.studentId,
      studentName: record.studentName,
      roomCode: currentRoomCode,
      status: record.status,
      currentQuestion: record.currentQuestion,
      answers: Array.isArray(record.answers) ? record.answers : [],
      answeredCount: record.answeredCount || 0,
      correctCount: record.correctCount || 0,
      percentage: record.percentage || 0,
      violations: Array.isArray(record.violations) ? record.violations.slice(-5) : [],
      detectedExtensions: Array.isArray(record.detectedExtensions) ? record.detectedExtensions.slice(-6) : [],
      activityLog: Array.isArray(record.activityLog) ? record.activityLog.slice(-10) : [],
      deviceTelemetry: record.deviceTelemetry || {},
      remainingSeconds: record.remainingSeconds,
      heartbeatHealthy: record.heartbeatHealthy,
      lastHeartbeatAt: record.lastHeartbeatAt || Date.now(),
      updatedAt: record.updatedAt || Date.now()
    };

    let serialized = JSON.stringify(base);
    if (serialized.length > 2800) {
      base.activityLog = base.activityLog.slice(-5);
      serialized = JSON.stringify(base);
    }
    if (serialized.length > 2800) {
      base.activityLog = base.activityLog.slice(-2);
      if (base.deviceTelemetry && base.deviceTelemetry.userAgent) {
        base.deviceTelemetry = { ...base.deviceTelemetry, userAgent: "" };
      }
      serialized = JSON.stringify(base);
    }
    return serialized;
  }

  async function pushRecordToCloud(record) {
    lastCloudPushAt = Date.now();
    const firebaseUrl = getCloudUrl();

    if (firebaseUrl) {
      try {
        const safeKey = encodeURIComponent(record.studentId.replace(/[.#$\[\]]/g, "_"));
        const res = await fetch(`${firebaseUrl}/rooms/${currentRoomCode}/sessions/${safeKey}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(record)
        });
        lastSyncOk = res.ok;
        if (res.ok) lastSyncTimeStr = new Date().toLocaleTimeString();
      } catch (_) {
        lastSyncOk = false;
      }
      return;
    }

    try {
      const compactBody = buildCompactWirePacket(record);
      const res = await fetch(getRelayTopicUrl(), {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: compactBody
      });
      lastSyncOk = res.ok;
      if (res.ok) lastSyncTimeStr = new Date().toLocaleTimeString();
    } catch (_) {
      lastSyncOk = false;
    }
  }

  function saveStudentSession(studentRecord, urgent) {
    if (!studentRecord || !studentRecord.studentId) return Promise.resolve();

    const sessions = readAllSessions();
    const fullRecord = {
      ...studentRecord,
      roomCode: currentRoomCode,
      activeTabId: TAB_INSTANCE_ID,
      updatedAt: Date.now()
    };
    sessions[studentRecord.studentId] = fullRecord;
    writeAllSessions(sessions);

    const now = Date.now();
    const isCritical =
      urgent === true ||
      ["WAITING", "SUBMITTED", "MANUAL", "AUTO_VIOLATION", "TIME_EXPIRED", "FORCED_BY_PROFESSOR", "FORCED_BY_ADMIN"].includes(fullRecord.status);

    if (isCritical || now - lastCloudPushAt >= 3500) {
      if (cloudPushTimer) {
        clearTimeout(cloudPushTimer);
        cloudPushTimer = null;
      }
      pendingCloudRecord = null;
      return pushRecordToCloud(fullRecord);
    }

    pendingCloudRecord = fullRecord;
    if (!cloudPushTimer) {
      const waitMs = Math.max(400, 3500 - (now - lastCloudPushAt));
      cloudPushTimer = setTimeout(() => {
        cloudPushTimer = null;
        if (pendingCloudRecord) {
          const toSend = pendingCloudRecord;
          pendingCloudRecord = null;
          pushRecordToCloud(toSend);
        }
      }, waitMs);
    }
    return Promise.resolve();
  }

  function mergeIncomingRecord(localData, incoming) {
    if (!incoming || !incoming.studentId) return false;
    if ((incoming.updatedAt || 0) < clearedAfterTimestamp) return false;

    const existing = localData[incoming.studentId];
    if (!existing || (incoming.updatedAt || 0) > (existing.updatedAt || 0)) {
      localData[incoming.studentId] = incoming;
      return true;
    }
    return false;
  }

  async function pullCloudSessions() {
    const firebaseUrl = getCloudUrl();
    const localData = readAllSessions();

    if (firebaseUrl) {
      try {
        const res = await fetch(`${firebaseUrl}/rooms/${currentRoomCode}/sessions.json`, { cache: "no-store" });
        lastSyncOk = res.ok;
        if (!res.ok) return;
        lastSyncTimeStr = new Date().toLocaleTimeString();
        const remoteData = await res.json();
        if (remoteData && typeof remoteData === "object") {
          let changed = false;
          Object.values(remoteData).forEach((item) => {
            if (mergeIncomingRecord(localData, item)) changed = true;
          });
          if (changed) {
            localStorage.setItem(getStorageKey(), JSON.stringify(localData));
          }
        }
      } catch (_) {
        lastSyncOk = false;
      }
      return;
    }

    try {
      const res = await fetch(`${getRelayTopicUrl()}/json?poll=1&since=30m`, {
        cache: "no-store"
      });
      lastSyncOk = res.ok;
      if (!res.ok) return;
      lastSyncTimeStr = new Date().toLocaleTimeString();

      const ndjsonText = await res.text();
      if (!ndjsonText.trim()) return;

      const lines = ndjsonText.trim().split("\n");
      let changed = false;

      for (const line of lines) {
        try {
          const envelope = JSON.parse(line);
          if (envelope && envelope.event === "message" && typeof envelope.message === "string") {
            const record = JSON.parse(envelope.message);
            if (record && record.studentId && record.roomCode === currentRoomCode) {
              if (mergeIncomingRecord(localData, record)) {
                changed = true;
              }
            }
          }
        } catch (_) {}
      }

      if (changed) {
        localStorage.setItem(getStorageKey(), JSON.stringify(localData));
      }
    } catch (_) {
      lastSyncOk = false;
    }
  }

  async function clearAllSessions() {
    clearedAfterTimestamp = Date.now();
    localStorage.removeItem(getStorageKey());
    if (channel) {
      try {
        channel.postMessage({
          type: "SYNC_UPDATE",
          roomCode: currentRoomCode,
          senderTabId: TAB_INSTANCE_ID,
          timestamp: Date.now()
        });
      } catch (_) {}
    }
    const firebaseUrl = getCloudUrl();
    if (firebaseUrl) {
      try {
        await fetch(`${firebaseUrl}/rooms/${currentRoomCode}/sessions.json`, { method: "DELETE" });
      } catch (_) {}
    }
  }

  function subscribe(onDataUpdate, onDuplicateTabDetected) {
    window.addEventListener("storage", (e) => {
      if (e.key === getStorageKey() && typeof onDataUpdate === "function") {
        onDataUpdate();
      }
    });

    if (channel) {
      channel.onmessage = (event) => {
        const msg = event.data || {};
        if (msg.senderTabId === TAB_INSTANCE_ID) return;
        if (msg.roomCode && msg.roomCode !== currentRoomCode) return;

        if (msg.type === "ACTIVE_EXAM_TAB" && typeof onDuplicateTabDetected === "function") {
          onDuplicateTabDetected(msg);
        }
        if (typeof onDataUpdate === "function") {
          onDataUpdate();
        }
      };
    }
  }

  return {
    getTabId,
    getRoomCode,
    setRoomCode,
    getCloudUrl,
    setCloudUrl,
    getSyncHealth,
    readAllSessions,
    saveStudentSession,
    pullCloudSessions,
    clearAllSessions,
    announceActiveExamTab,
    subscribe
  };
})();
