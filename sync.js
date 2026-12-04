window.ProctorSync = (() => {
  const STORAGE_KEY = "proctordesk_sessions_v1";
  const CLOUD_URL_KEY = "proctordesk_firebase_url_v1";
  const channel = typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("proctordesk_live_channel_v1")
    : null;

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
      channel.postMessage({ type: "SYNC_UPDATE", timestamp: Date.now() });
    }
  }

  async function saveStudentSession(studentRecord) {
    const sessions = readAllSessions();
    sessions[studentRecord.studentId] = studentRecord;
    writeAllSessions(sessions);

    const cloudUrl = getCloudUrl();
    if (cloudUrl) {
      try {
        const safeKey = encodeURIComponent(studentRecord.studentId.replace(/[.#$\[\]]/g, "_"));
        await fetch(`${cloudUrl}/sessions/${safeKey}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(studentRecord)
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
      channel.postMessage({ type: "SYNC_UPDATE", timestamp: Date.now() });
    }
    const cloudUrl = getCloudUrl();
    if (cloudUrl) {
      try {
        await fetch(`${cloudUrl}/sessions.json`, { method: "DELETE" });
      } catch (_) {}
    }
  }

  function subscribe(callback) {
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY) callback();
    });
    if (channel) {
      channel.onmessage = () => callback();
    }
  }

  return {
    getCloudUrl,
    setCloudUrl,
    readAllSessions,
    saveStudentSession,
    pullCloudSessions,
    clearAllSessions,
    subscribe
  };
})();