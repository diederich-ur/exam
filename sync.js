window.ProctorSync = (() => {
  const STORAGE_KEY = "exam_proctor_sessions_v3";
  const CLOUD_URL_KEY = "exam_firebase_url_v3";
  const TAB_INSTANCE_ID = "tab_" + Math.random().toString(36).slice(2, 11);

  const channel = typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("exam_proctor_live_channel_v3")
    : null;

  function getTabId() {
    return TAB_INSTANCE_ID;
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

  function readAllSessions() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeAllSessions(sessions) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
    } catch (err) {
      console.error("Failed to write session to localStorage:", err);
    }
    if (channel) {
      try {
        channel.postMessage({
          type: "SYNC_UPDATE",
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
        studentId,
        senderTabId: TAB_INSTANCE_ID,
        timestamp: Date.now()
      });
    } catch (_) {}
  }

  function saveStudentSession(studentRecord) {
    if (!studentRecord || !studentRecord.studentId) return Promise.resolve();

    const sessions = readAllSessions();
    const recordToSave = {
      ...studentRecord,
      activeTabId: TAB_INSTANCE_ID,
      updatedAt: Date.now()
    };
    sessions[studentRecord.studentId] = recordToSave;
    writeAllSessions(sessions);

    const cloudUrl = getCloudUrl();
    if (!cloudUrl) return Promise.resolve();

    const safeKey = encodeURIComponent(studentRecord.studentId.replace(/[.#$\[\]]/g, "_"));
    return fetch(`${cloudUrl}/sessions/${safeKey}.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(recordToSave)
    }).catch(() => {});
  }

  async function pullCloudSessions() {
    const cloudUrl = getCloudUrl();
    if (!cloudUrl) return;
    try {
      const res = await fetch(`${cloudUrl}/sessions.json`);
      if (!res.ok) return;
      const remoteData = await res.json();
      if (remoteData && typeof remoteData === "object") {
        const localData = readAllSessions();
        const merged = { ...localData };
        Object.keys(remoteData).forEach((key) => {
          const remoteItem = remoteData[key];
          const localItem = localData[key];
          if (!localItem || (remoteItem.updatedAt || 0) >= (localItem.updatedAt || 0)) {
            merged[key] = remoteItem;
          }
        });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      }
    } catch (_) {}
  }

  async function clearAllSessions() {
    localStorage.removeItem(STORAGE_KEY);
    if (channel) {
      try {
        channel.postMessage({
          type: "SYNC_UPDATE",
          senderTabId: TAB_INSTANCE_ID,
          timestamp: Date.now()
        });
      } catch (_) {}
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
        if (msg.senderTabId === TAB_INSTANCE_ID) return;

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
