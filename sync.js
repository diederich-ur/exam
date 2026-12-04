window.ProctorSync = (() => {
  const STORAGE_KEY = "exam_proctor_sessions_v2";
  const CLOUD_URL_KEY = "exam_firebase_url_v2";
  const TAB_INSTANCE_ID = "tab_" + Math.random().toString(36).slice(2, 11);

  const channel = typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("exam_proctor_live_channel_v2")
    : null;

  function getTabId() {
    return TAB_INSTANCE_ID;
  }

  function getCloudUrl() {
    const saved = localStorage.getItem(CLOUD_URL_KEY) || window.EXAM_CONFIG.DEFAULT_FIREBASE_URL || "";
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

  function readAllSessions() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch (_) {
      return {};
    }
  }

  function writeAllSessions(sessions) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
    if (channel) {
      channel.postMessage({
        type: "SYNC_UPDATE",
        senderTabId: TAB_INSTANCE_ID,
        timestamp: Date.now()
      });
    }
  }

  function announceActiveExamTab(studentId) {
    if (channel) {
      channel.postMessage({
        type: "ACTIVE_EXAM_TAB",
        studentId,
        senderTabId: TAB_INSTANCE_ID,
        timestamp: Date.now()
      });
    }
  }

  async function saveStudentSession(studentRecord) {
    const sessions = readAllSessions();
    sessions[studentRecord.studentId] = {
      ...studentRecord,
      activeTabId: TAB_INSTANCE_ID
    };
    writeAllSessions(sessions);

    const cloudUrl = getCloudUrl();
    if (cloudUrl) {
      try {
        const safeKey = encodeURIComponent(studentRecord.studentId.replace(/[.#$\[\]]/g, "_"));
        await fetch(`${cloudUrl}/sessions/${safeKey}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sessions[studentRecord.studentId])
        });
      } catch (_) {}
    }
  }

  async function pullCloudSessions() {
    const cloudUrl = getCloudUrl();
    if (!cloudUrl) return;
    try {
      const res = await fetch(`${cloudUrl}/sessions.json`);
      if (!res.ok) return;
      const remoteData = await res.json();
      if (remoteData && typeof remoteData === "object") {
        const merged = { ...readAllSessions(), ...remoteData };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      }
    } catch (_) {}
  }

  async function clearAllSessions() {
    localStorage.removeItem(STORAGE_KEY);
    if (channel) {
      channel.postMessage({
        type: "SYNC_UPDATE",
        senderTabId: TAB_INSTANCE_ID,
        timestamp: Date.now()
      });
    }
    const cloudUrl = getCloudUrl();
    if (cloudUrl) {
      try {
        await fetch(`${cloudUrl}/sessions.json`, { method: "DELETE" });
      } catch (_) {}
    }
  }

  function subscribe(onDataUpdate, onDuplicateTabDetected) {
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY && typeof onDataUpdate === "function") {
        onDataUpdate();
      }
    });

    if (channel) {
      channel.onmessage = (event) => {
        const msg = event.data || {};
        if (msg.type === "ACTIVE_EXAM_TAB" && msg.senderTabId !== TAB_INSTANCE_ID) {
          if (typeof onDuplicateTabDetected === "function") {
            onDuplicateTabDetected(msg);
          }
        }
        if (typeof onDataUpdate === "function") {
          onDataUpdate();
        }
      };
    }
  }

  return {
    getTabId,
    getCloudUrl,
    setCloudUrl,
    readAllSessions,
    saveStudentSession,
    pullCloudSessions,
    clearAllSessions,
    announceActiveExamTab,
    subscribe
  };
})();
