window.ProctorSync = (() => {
  const STORAGE_PREFIX = "exam_proctor_room_v4_";
  const ROOM_KEY = "exam_active_room_code_v4";
  const CLOUD_URL_KEY = "exam_firebase_url_v4";
  const TAB_INSTANCE_ID = "tab_" + Math.random().toString(36).slice(2, 11);

  let currentRoomCode = (
    localStorage.getItem(ROOM_KEY) ||
    (window.EXAM_CONFIG && window.EXAM_CONFIG.DEFAULT_ROOM_CODE) ||
    "EXAM-2026-LIVE"
  ).toUpperCase().replace(/[^A-Z0-9_-]/g, "");

  let clearedAfterTimestamp = 0;

  const channel = typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("exam_proctor_live_channel_v4")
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

  function getRelayTopicUrl() {
    return `https://ntfy.sh/proctor_exam_${currentRoomCode.toLowerCase()}`;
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

  function buildCompactWirePacket(record) {
    const packet = {
      ...record,
      roomCode: currentRoomCode,
      activeTabId: TAB_INSTANCE_ID,
      updatedAt: record.updatedAt || Date.now(),
      activityLog: Array.isArray(record.activityLog) ? record.activityLog.slice(-22) : [],
      detectedExtensions: Array.isArray(record.detectedExtensions) ? record.detectedExtensions.slice(-10) : []
    };

    let serialized = JSON.stringify(packet);
    if (serialized.length > 3600) {
      packet.activityLog = packet.activityLog.slice(-10);
      serialized = JSON.stringify(packet);
    }
    return { packet, serialized };
  }

  function saveStudentSession(studentRecord) {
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

    const { serialized } = buildCompactWirePacket(fullRecord);
    const firebaseUrl = getCloudUrl();

    if (firebaseUrl) {
      const safeKey = encodeURIComponent(studentRecord.studentId.replace(/[.#$\[\]]/g, "_"));
      return fetch(`${firebaseUrl}/rooms/${currentRoomCode}/sessions/${safeKey}.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: serialized
      }).catch(() => {});
    }

    // Built-in Zero-Config Cross-Device Relay (works across phones & laptops on GitHub Pages)
    return fetch(getRelayTopicUrl(), {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: serialized
    }).catch(() => {});
  }

  function mergeIncomingRecord(localData, incoming) {
    if (!incoming || !incoming.studentId) return;
    if ((incoming.updatedAt || 0) < clearedAfterTimestamp) return;

    const existing = localData[incoming.studentId];
    if (!existing || (incoming.updatedAt || 0) >= (existing.updatedAt || 0)) {
      localData[incoming.studentId] = incoming;
    }
  }

  async function pullCloudSessions() {
    const firebaseUrl = getCloudUrl();
    const localData = readAllSessions();

    if (firebaseUrl) {
      try {
        const res = await fetch(`${firebaseUrl}/rooms/${currentRoomCode}/sessions.json`);
        if (!res.ok) return;
        const remoteData = await res.json();
        if (remoteData && typeof remoteData === "object") {
          Object.values(remoteData).forEach((item) => mergeIncomingRecord(localData, item));
          localStorage.setItem(getStorageKey(), JSON.stringify(localData));
        }
      } catch (_) {}
      return;
    }

    // Poll built-in cross-device relay for any updates from mobile phones or other laptops
    try {
      const res = await fetch(`${getRelayTopicUrl()}/json?poll=1&since=6h`, {
        cache: "no-store"
      });
      if (!res.ok) return;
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
              const prevTime = localData[record.studentId] ? localData[record.studentId].updatedAt || 0 : 0;
              if ((record.updatedAt || 0) >= clearedAfterTimestamp && (record.updatedAt || 0) > prevTime) {
                localData[record.studentId] = record;
                changed = true;
              }
            }
          }
        } catch (_) {}
      }

      if (changed) {
        localStorage.setItem(getStorageKey(), JSON.stringify(localData));
      }
    } catch (_) {}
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
    readAllSessions,
    saveStudentSession,
    pullCloudSessions,
    clearAllSessions,
    announceActiveExamTab,
    subscribe
  };
})();
