import mqtt, { MqttClient } from 'mqtt';

/**
 * Triple-broker Secure WebSocket (WSS) cluster failover.
 * 1st digit of the 6-digit Room PIN encodes the active broker:
 *   '1' -> EMQX Public Cluster
 *   '2' -> HiveMQ Public Cluster
 *   '3' -> Eclipse Mosquitto Cluster
 */
export const QUIZ_WSS_BROKERS = [
  { prefix: '1', name: 'EMQX Cloud', url: 'wss://broker.emqx.io:8084/mqtt' },
  { prefix: '2', name: 'HiveMQ Cloud', url: 'wss://broker.hivemq.com:8884/mqtt' },
  { prefix: '3', name: 'Mosquitto WSS', url: 'wss://test.mosquitto.org:8081' },
] as const;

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

export function generateRoomPinForBroker(brokerIdx: number): string {
  const b = QUIZ_WSS_BROKERS[brokerIdx] || QUIZ_WSS_BROKERS[0];
  const random5 = Math.floor(10000 + Math.random() * 90000);
  return `${b.prefix}${random5}`;
}

export function resolveBrokerUrlFromPin(pin: string): string {
  const clean = pin.replace(/\s+/g, '');
  const first = clean.charAt(0);
  const matched = QUIZ_WSS_BROKERS.find((b) => b.prefix === first);
  return (matched || QUIZ_WSS_BROKERS[0]).url;
}

export function getRoomTopics(pin: string) {
  const clean = pin.replace(/\s+/g, '');
  return {
    stateTopic: `thcs_kahoot_v1/${clean}/state`,
    actionTopic: `thcs_kahoot_v1/${clean}/action`,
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
 * Connect Host to the fastest healthy WSS MQTT broker with automatic failover.
 */
export async function connectHostWithFailover(
  onAction: (msg: StudentActionMessage) => void,
  onStatusChange?: (status: 'connecting' | 'connected' | 'reconnecting' | 'error') => void
): Promise<{
  client: MqttClient;
  pin: string;
  brokerName: string;
  publishState: (state: LiveQuizRoomState) => void;
  destroy: () => void;
}> {
  onStatusChange?.('connecting');

  for (let idx = 0; idx < QUIZ_WSS_BROKERS.length; idx++) {
    const broker = QUIZ_WSS_BROKERS[idx];
    const pin = generateRoomPinForBroker(idx);
    const { stateTopic, actionTopic } = getRoomTopics(pin);

    const connectedClient = await new Promise<MqttClient | null>((resolve) => {
      let settled = false;
      const client = mqtt.connect(broker.url, {
        clientId: `thcs_host_${pin}_${Math.random().toString(36).slice(2, 7)}`,
        clean: true,
        connectTimeout: 4200,
        reconnectPeriod: 2500,
      });

      const failTimer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          client.end(true);
          resolve(null);
        }
      }, 4500);

      client.once('connect', () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(failTimer);
        resolve(client);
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
      connectedClient.subscribe(actionTopic, { qos: 1 });
      connectedClient.on('message', (topic, payload) => {
        if (topic !== actionTopic) return;
        try {
          const parsed = JSON.parse(payload.toString()) as StudentActionMessage;
          if (parsed && typeof parsed === 'object' && 'type' in parsed) {
            onAction(parsed);
          }
        } catch {
          // Ignore malformed packet
        }
      });

      connectedClient.on('reconnect', () => onStatusChange?.('reconnecting'));
      connectedClient.on('connect', () => onStatusChange?.('connected'));
      onStatusChange?.('connected');

      return {
        client: connectedClient,
        pin,
        brokerName: broker.name,
        publishState: (state: LiveQuizRoomState) => {
          if (connectedClient.connected) {
            connectedClient.publish(stateTopic, JSON.stringify(state), {
              qos: 1,
              retain: true,
            });
          }
        },
        destroy: () => {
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
 * Connect Student Mobile Player to a Room PIN
 */
export function connectStudentToPin(
  rawPin: string,
  onRoomState: (state: LiveQuizRoomState) => void,
  onConnectionChange: (status: 'connecting' | 'connected' | 'error') => void
): {
  sendAction: (msg: StudentActionMessage) => void;
  disconnect: () => void;
} {
  const pin = rawPin.replace(/\s+/g, '');
  const brokerUrl = resolveBrokerUrlFromPin(pin);
  const { stateTopic, actionTopic } = getRoomTopics(pin);

  onConnectionChange('connecting');
  const client = mqtt.connect(brokerUrl, {
    clientId: `thcs_stu_${pin}_${Math.random().toString(36).slice(2, 8)}`,
    clean: true,
    connectTimeout: 6000,
    reconnectPeriod: 2000,
  });

  client.on('connect', () => {
    onConnectionChange('connected');
    client.subscribe(stateTopic, { qos: 1 });
  });

  client.on('message', (topic, payload) => {
    if (topic !== stateTopic) return;
    const raw = payload.toString().trim();
    if (!raw) return;
    try {
      const state = JSON.parse(raw) as LiveQuizRoomState;
      if (state && state.pin === pin) {
        onRoomState(state);
      }
    } catch {
      // Ignore invalid JSON
    }
  });

  client.on('error', () => {
    onConnectionChange('error');
  });

  return {
    sendAction: (msg: StudentActionMessage) => {
      client.publish(actionTopic, JSON.stringify(msg), { qos: 1 });
    },
    disconnect: () => {
      try {
        client.end(true);
      } catch {
        // Ignore
      }
    },
  };
}
