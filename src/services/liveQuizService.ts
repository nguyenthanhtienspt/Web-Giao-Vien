import mqtt, { MqttClient } from 'mqtt';

/**
 * Multi-broker resilient realtime cluster with automatic failover.
 * 1st digit of the 6-digit Room PIN encodes the active server so phones
 * connect directly to the exact same channel with zero setup:
 *   '1' -> Eclipse Mosquitto WSS (fast, supports retain + active SYNC_REQ)
 *   '2' -> EMQX Cloud WSS (fast, active SYNC_REQ + lobby heartbeat)
 *   '3' -> HiveMQ Cloud WSS (backup MQTT cluster)
 *   '4' -> Port 443 HTTPS/WSS Relay via ntfy.sh (firewall-bypass fallback)
 */
export const QUIZ_WSS_BROKERS = [
  {
    prefix: '1',
    name: 'Mosquitto WSS',
    transport: 'mqtt' as const,
    url: 'wss://test.mosquitto.org:8081/mqtt',
  },
  {
    prefix: '2',
    name: 'EMQX Cloud',
    transport: 'mqtt' as const,
    url: 'wss://broker.emqx.io:8084/mqtt',
  },
  {
    prefix: '3',
    name: 'HiveMQ Cloud',
    transport: 'mqtt' as const,
    url: 'wss://broker.hivemq.com:8884/mqtt',
  },
  {
    prefix: '4',
    name: 'Port 443 (Vượt tường lửa)',
    transport: 'ntfy' as const,
    url: 'https://ntfy.sh',
  },
] as const;

export type QuizBrokerConfig = (typeof QUIZ_WSS_BROKERS)[number];

export type LiveQuizPhase =
  | 'lobby'
  | 'countdown'
  | 'question'
  | 'reveal'
  | 'leaderboard'
  | 'podium'
  | 'ended';

export interface LiveQuizPlayerSummary {
  id: string;
  name: string;
  avatar: string;
  score: number;
  streak: number;
  correctCount: number;
  lastDelta: number;
  lastCorrect: boolean | null;
  answeredCurrent: boolean;
  lastChoiceIndex?: number | null;
}

export interface LiveQuizPublicQuestion {
  text: string;
  imageUrl?: string;
  options: string[];
  timeLimit: number;
  /** Optional live remaining seconds (used when Host grants +15s mid-question or student refreshes) */
  remainingSec?: number;
  /** Incremented whenever Host clicks +15s live extension on current question */
  extraTimeSeq?: number;
  pointsMultiplier: 1 | 2;
  /** Populated ONLY in 'reveal' phase — never transmitted during 'question' phase! */
  correctIndex?: number;
}

export interface LiveQuizRoomState {
  pin: string;
  quizTitle: string;
  className: string;
  classRoster: string[];
  allowCustomName: boolean;
  phase: LiveQuizPhase;
  questionIndex: number;
  totalQuestions: number;
  currentQuestion?: LiveQuizPublicQuestion;
  players: LiveQuizPlayerSummary[];
  updatedAt: number;
}

export type StudentActionMessage =
  | {
      type: 'SYNC_REQ';
      playerId: string;
    }
  | {
      type: 'JOIN';
      playerId: string;
      name: string;
      avatar: string;
    }
  | {
      type: 'ANSWER';
      playerId: string;
      questionIndex: number;
      choiceIndex: number;
      elapsedMs: number;
    };

export interface LiveHostConnection {
  pin: string;
  brokerIndex: number;
  brokerName: string;
  publishState: (state: LiveQuizRoomState) => void;
  destroy: () => void;
}

export interface LiveStudentConnection {
  brokerName: string;
  sendAction: (msg: StudentActionMessage) => void;
  requestSync: () => void;
  disconnect: () => void;
}

export function generateRoomPinForBroker(brokerIdx: number): string {
  const safeIdx = ((brokerIdx % QUIZ_WSS_BROKERS.length) + QUIZ_WSS_BROKERS.length) % QUIZ_WSS_BROKERS.length;
  const b = QUIZ_WSS_BROKERS[safeIdx];
  const random5 = Math.floor(10000 + Math.random() * 90000);
  return `${b.prefix}${random5}`;
}

export function resolveBrokerFromPin(pin: string): QuizBrokerConfig {
  const clean = pin.replace(/\s+/g, '');
  const first = clean.charAt(0);
  const matched = QUIZ_WSS_BROKERS.find((b) => b.prefix === first);
  return matched || QUIZ_WSS_BROKERS[0];
}

export function resolveBrokerUrlFromPin(pin: string): string {
  return resolveBrokerFromPin(pin).url;
}

export function getRoomTopics(pin: string) {
  const clean = pin.replace(/\s+/g, '');
  return {
    stateTopic: `thcs_kahoot_v1/${clean}/state`,
    actionTopic: `thcs_kahoot_v1/${clean}/action`,
    ntfyStateTopic: `thcs_kq_${clean}_s`,
    ntfyActionTopic: `thcs_kq_${clean}_a`,
  };
}

/**
 * Official Kahoot-style speed + streak scoring formula:
 * - Correct answer earns between 50% and 100% of (1000 * multiplier) depending on response speed.
 * - Consecutive correct answers award +100 to +500 streak flame bonus!
 */
export function calculateKahootScore(params: {
  isCorrect: boolean;
  elapsedMs: number;
  timeLimitSec: number;
  pointsMultiplier: 1 | 2;
  previousStreak: number;
}): { pointsEarned: number; nextStreak: number; streakBonus: number } {
  const { isCorrect, elapsedMs, timeLimitSec, pointsMultiplier, previousStreak } = params;
  if (!isCorrect) {
    return { pointsEarned: 0, nextStreak: 0, streakBonus: 0 };
  }

  const totalMs = Math.max(1000, timeLimitSec * 1000);
  const clampedElapsed = Math.max(0, Math.min(totalMs, elapsedMs));
  const speedRatio = 1 - clampedElapsed / (2 * totalMs); // [0.5 .. 1.0]
  const basePoints = Math.round(1000 * pointsMultiplier * speedRatio);

  const nextStreak = previousStreak + 1;
  let streakBonus = 0;
  if (nextStreak === 2) streakBonus = 100;
  else if (nextStreak === 3) streakBonus = 200;
  else if (nextStreak === 4) streakBonus = 300;
  else if (nextStreak >= 5) streakBonus = 500;

  return {
    pointsEarned: basePoints + streakBonus,
    nextStreak,
    streakBonus,
  };
}

/**
 * Serialize room state safely for ntfy.sh (4KB max text body limit on public Port 443 server).
 */
function serializeForNtfy(state: LiveQuizRoomState): string {
  const raw = JSON.stringify(state);
  if (raw.length <= 3600) return raw;
  const compact: LiveQuizRoomState = {
    ...state,
    currentQuestion: state.currentQuestion
      ? { ...state.currentQuestion, imageUrl: undefined }
      : undefined,
  };
  return JSON.stringify(compact);
}

/**
 * Connect Host over pure Port 443 HTTPS/WSS (`ntfy.sh`) — bypasses strict school Wi-Fi firewalls.
 */
async function connectHostViaNtfy(
  brokerIdx: number,
  broker: QuizBrokerConfig,
  onAction: (msg: StudentActionMessage) => void,
  onStatusChange?: (status: 'connecting' | 'connected' | 'reconnecting' | 'error') => void
): Promise<LiveHostConnection | null> {
  const pin = generateRoomPinForBroker(brokerIdx);
  const { ntfyStateTopic, ntfyActionTopic } = getRoomTopics(pin);
  const wsUrl = `wss://ntfy.sh/${ntfyActionTopic}/ws`;
  const postStateUrl = `https://ntfy.sh/${ntfyStateTopic}`;

  let destroyed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let lastState: LiveQuizRoomState | null = null;
  let lastSyncReplyAt = 0;

  const publishStateNow = (state: LiveQuizRoomState) => {
    lastState = state;
    if (destroyed) return;
    const body = serializeForNtfy(state);
    void fetch(postStateUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      body,
    }).catch(() => {
      // Non-fatal; retry on next update or SYNC_REQ
    });
  };

  const openSocket = (): Promise<boolean> =>
    new Promise((resolve) => {
      let settled = false;
      const socket = new WebSocket(wsUrl);
      ws = socket;

      const failTimer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            socket.close();
          } catch {
            // Ignore
          }
          resolve(false);
        }
      }, 5000);

      socket.onopen = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(failTimer);
          onStatusChange?.('connected');
          resolve(true);
        } else {
          onStatusChange?.('connected');
        }
      };

      socket.onmessage = (ev) => {
        if (destroyed) return;
        try {
          const envelope = JSON.parse(String(ev.data)) as { event?: string; message?: string };
          if (envelope.event !== 'message' || !envelope.message) return;
          const parsed = JSON.parse(envelope.message) as StudentActionMessage;
          if (!parsed || typeof parsed !== 'object' || !('type' in parsed)) return;

          if (parsed.type === 'SYNC_REQ') {
            const now = Date.now();
            if (lastState && now - lastSyncReplyAt >= 500) {
              lastSyncReplyAt = now;
              publishStateNow({ ...lastState, updatedAt: now });
            }
            return;
          }
          onAction(parsed);
        } catch {
          // Ignore keepalive / malformed frames
        }
      };

      socket.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(failTimer);
          resolve(false);
        }
      };

      socket.onclose = () => {
        if (destroyed) return;
        if (settled) {
          onStatusChange?.('reconnecting');
          reconnectTimer = window.setTimeout(() => {
            if (!destroyed) void openSocket();
          }, 2000);
        }
      };
    });

  const ok = await openSocket();
  if (!ok) {
    destroyed = true;
    return null;
  }

  return {
    pin,
    brokerIndex: brokerIdx,
    brokerName: broker.name,
    publishState: publishStateNow,
    destroy: () => {
      destroyed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {
        // Ignore
      }
      ws = null;
    },
  };
}

/**
 * Connect Host to the fastest healthy realtime broker with automatic failover.
 * - Subscribes to `actionTopic` BEFORE resolving (zero race condition).
 * - Automatically re-subscribes and re-publishes on reconnect.
 * - Immediately responds to student `SYNC_REQ` handshakes (fixes brokers that drop `retain: true`).
 * - Sends a gentle Lobby heartbeat every 3.5s so late/lossy mobile connections snap in instantly.
 */
export async function connectHostWithFailover(
  onAction: (msg: StudentActionMessage) => void,
  onStatusChange?: (status: 'connecting' | 'connected' | 'reconnecting' | 'error') => void,
  preferredBrokerIdx: number = 0
): Promise<LiveHostConnection> {
  onStatusChange?.('connecting');

  // Build ordered broker list starting at preferredBrokerIdx
  const orderedIndices = QUIZ_WSS_BROKERS.map(
    (_, offset) => (preferredBrokerIdx + offset) % QUIZ_WSS_BROKERS.length
  );

  for (const idx of orderedIndices) {
    const broker = QUIZ_WSS_BROKERS[idx];

    if (broker.transport === 'ntfy') {
      const ntfyHost = await connectHostViaNtfy(idx, broker, onAction, onStatusChange);
      if (ntfyHost) return ntfyHost;
      continue;
    }

    const pin = generateRoomPinForBroker(idx);
    const { stateTopic, actionTopic } = getRoomTopics(pin);

    const connectedClient = await new Promise<MqttClient | null>((resolve) => {
      let settled = false;
      const client = mqtt.connect(broker.url, {
        clientId: `thcs_host_${pin}_${Math.random().toString(36).slice(2, 7)}`,
        clean: true,
        connectTimeout: 5500,
        reconnectPeriod: 2200,
        keepalive: 30,
      });

      const failTimer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          client.end(true);
          resolve(null);
        }
      }, 6000);

      client.once('connect', () => {
        client.subscribe(actionTopic, { qos: 0 }, (subErr) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(failTimer);
          if (subErr) {
            client.end(true);
            resolve(null);
          } else {
            resolve(client);
          }
        });
      });

      client.once('error', () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(failTimer);
        client.end(true);
        resolve(null);
      });
    });

    if (connectedClient) {
      let destroyed = false;
      let lastState: LiveQuizRoomState | null = null;
      let lastSyncReplyAt = 0;

      const publishRaw = (state: LiveQuizRoomState) => {
        lastState = state;
        if (!destroyed && connectedClient.connected) {
          connectedClient.publish(stateTopic, JSON.stringify(state), {
            qos: 0,
            retain: true,
          });
        }
      };

      connectedClient.on('message', (topic, payload) => {
        if (destroyed || topic !== actionTopic) return;
        try {
          const parsed = JSON.parse(payload.toString()) as StudentActionMessage;
          if (!parsed || typeof parsed !== 'object' || !('type' in parsed)) return;

          // Active handshake: immediately send latest state to any newly-scanned student phone!
          if (parsed.type === 'SYNC_REQ') {
            const now = Date.now();
            if (lastState && now - lastSyncReplyAt >= 350) {
              lastSyncReplyAt = now;
              publishRaw({ ...lastState, updatedAt: now });
            }
            return;
          }

          onAction(parsed);
        } catch {
          // Ignore malformed packet
        }
      });

      // On any network hiccup/reconnect, re-subscribe (clean: true clears server subs) & re-broadcast state!
      connectedClient.on('reconnect', () => {
        if (!destroyed) onStatusChange?.('reconnecting');
      });
      connectedClient.on('connect', () => {
        if (destroyed) return;
        onStatusChange?.('connected');
        connectedClient.subscribe(actionTopic, { qos: 0 });
        if (lastState) {
          publishRaw({ ...lastState, updatedAt: Date.now() });
        }
      });

      // Gentle Lobby heartbeat every 3.5s so phones joining on lossy 4G always receive room state immediately
      const heartbeatTimer = window.setInterval(() => {
        if (destroyed || !connectedClient.connected) return;
        if (lastState && lastState.phase === 'lobby') {
          connectedClient.publish(
            stateTopic,
            JSON.stringify({ ...lastState, updatedAt: Date.now() }),
            { qos: 0, retain: true }
          );
        }
      }, 3500);

      onStatusChange?.('connected');

      return {
        pin,
        brokerIndex: idx,
        brokerName: broker.name,
        publishState: publishRaw,
        destroy: () => {
          destroyed = true;
          window.clearInterval(heartbeatTimer);
          try {
            if (connectedClient.connected) {
              // Clear retained room message when closing room
              connectedClient.publish(stateTopic, '', { qos: 0, retain: true });
            }
            connectedClient.end(true);
          } catch {
            // Ignore cleanup errors
          }
        },
      };
    }
  }

  onStatusChange?.('error');
  throw new Error('Không thể kết nối máy chủ phòng thi trực tuyến. Vui lòng kiểm tra mạng Internet!');
}

/**
 * Connect Student Mobile Player over Port 443 (`ntfy.sh`)
 */
function connectStudentViaNtfy(
  pin: string,
  broker: QuizBrokerConfig,
  onRoomState: (state: LiveQuizRoomState) => void,
  onConnectionChange: (status: 'connecting' | 'connected' | 'error') => void
): LiveStudentConnection {
  const { ntfyStateTopic, ntfyActionTopic } = getRoomTopics(pin);
  const wsUrl = `wss://ntfy.sh/${ntfyStateTopic}/ws?since=all`;
  const postActionUrl = `https://ntfy.sh/${ntfyActionTopic}`;
  const syncTag = `sync_${Math.random().toString(36).slice(2, 7)}`;

  let destroyed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let syncRetryTimer: number | null = null;
  let hasReceivedState = false;
  let lastUpdatedAt = 0;

  const sendAction = (msg: StudentActionMessage) => {
    if (destroyed) return;
    void fetch(postActionUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      body: JSON.stringify(msg),
    }).catch(() => {
      // Ignore transient mobile network error
    });
  };

  const requestSync = () => {
    sendAction({ type: 'SYNC_REQ', playerId: syncTag });
  };

  const openSocket = () => {
    if (destroyed) return;
    onConnectionChange('connecting');
    const socket = new WebSocket(wsUrl);
    ws = socket;

    socket.onopen = () => {
      if (destroyed) return;
      onConnectionChange('connected');
      // Ask Host for freshest state right after opening stream
      window.setTimeout(() => {
        if (!destroyed && !hasReceivedState) requestSync();
      }, 600);
    };

    socket.onmessage = (ev) => {
      if (destroyed) return;
      try {
        const envelope = JSON.parse(String(ev.data)) as { event?: string; message?: string };
        if (envelope.event !== 'message' || !envelope.message) return;
        const state = JSON.parse(envelope.message) as LiveQuizRoomState;
        if (state && state.pin === pin && (state.updatedAt || 0) >= lastUpdatedAt) {
          lastUpdatedAt = state.updatedAt || Date.now();
          hasReceivedState = true;
          if (syncRetryTimer !== null) {
            window.clearInterval(syncRetryTimer);
            syncRetryTimer = null;
          }
          onRoomState(state);
        }
      } catch {
        // Ignore keepalive frames
      }
    };

    socket.onerror = () => {
      if (!destroyed && !hasReceivedState) {
        onConnectionChange('error');
      }
    };

    socket.onclose = () => {
      if (destroyed) return;
      onConnectionChange('connecting');
      reconnectTimer = window.setTimeout(() => openSocket(), 2200);
    };
  };

  openSocket();
  syncRetryTimer = window.setInterval(() => {
    if (!destroyed && !hasReceivedState) {
      requestSync();
    }
  }, 2500);

  return {
    brokerName: broker.name,
    sendAction,
    requestSync,
    disconnect: () => {
      destroyed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (syncRetryTimer !== null) window.clearInterval(syncRetryTimer);
      try {
        ws?.close();
      } catch {
        // Ignore
      }
      ws = null;
    },
  };
}

/**
 * Connect Student Mobile Player to a Room PIN.
 * Actively sends `SYNC_REQ` immediately upon subscribing (and retries every 2s until room state arrives),
 * guaranteeing instant room discovery even on brokers that disable `retain: true`!
 */
export function connectStudentToPin(
  rawPin: string,
  onRoomState: (state: LiveQuizRoomState) => void,
  onConnectionChange: (status: 'connecting' | 'connected' | 'error') => void
): LiveStudentConnection {
  const pin = rawPin.replace(/\s+/g, '');
  const broker = resolveBrokerFromPin(pin);

  if (broker.transport === 'ntfy') {
    return connectStudentViaNtfy(pin, broker, onRoomState, onConnectionChange);
  }

  const { stateTopic, actionTopic } = getRoomTopics(pin);
  const syncTag = `sync_${Math.random().toString(36).slice(2, 7)}`;

  let destroyed = false;
  let hasReceivedState = false;
  let lastUpdatedAt = 0;

  onConnectionChange('connecting');
  const client = mqtt.connect(broker.url, {
    clientId: `thcs_stu_${pin}_${Math.random().toString(36).slice(2, 8)}`,
    clean: true,
    connectTimeout: 10000,
    reconnectPeriod: 2000,
    keepalive: 30,
  });

  const sendSyncReq = () => {
    if (!destroyed && client.connected) {
      client.publish(
        actionTopic,
        JSON.stringify({ type: 'SYNC_REQ', playerId: syncTag } satisfies StudentActionMessage),
        { qos: 0 }
      );
    }
  };

  // Periodically ask Host for room state every 2s until the first state packet arrives
  const syncRetryTimer = window.setInterval(() => {
    if (!destroyed && !hasReceivedState && client.connected) {
      sendSyncReq();
    }
  }, 2000);

  client.on('connect', () => {
    if (destroyed) return;
    onConnectionChange('connected');
    client.subscribe(stateTopic, { qos: 0 }, () => {
      // Immediately ask Host to push current room state right after subscribe succeeds!
      sendSyncReq();
    });
  });

  client.on('reconnect', () => {
    if (!destroyed) onConnectionChange('connecting');
  });

  client.on('message', (topic, payload) => {
    if (destroyed || topic !== stateTopic) return;
    const raw = payload.toString().trim();
    if (!raw) return;
    try {
      const state = JSON.parse(raw) as LiveQuizRoomState;
      if (state && state.pin === pin && (state.updatedAt || 0) >= lastUpdatedAt) {
        lastUpdatedAt = state.updatedAt || Date.now();
        hasReceivedState = true;
        window.clearInterval(syncRetryTimer);
        onRoomState(state);
      }
    } catch {
      // Ignore invalid JSON
    }
  });

  client.on('error', () => {
    if (!destroyed && !hasReceivedState) {
      onConnectionChange('error');
    }
  });

  return {
    brokerName: broker.name,
    sendAction: (msg: StudentActionMessage) => {
      if (!destroyed) {
        client.publish(actionTopic, JSON.stringify(msg), { qos: 0 });
      }
    },
    requestSync: sendSyncReq,
    disconnect: () => {
      destroyed = true;
      window.clearInterval(syncRetryTimer);
      try {
        client.end(true);
      } catch {
        // Ignore
      }
    },
  };
}
