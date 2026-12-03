import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import {
  Zap,
  CheckCircle2,
  XCircle,
  Trophy,
  Flame,
  Search,
  Wifi,
  AlertCircle,
  LogOut,
  Clock,
  RefreshCw,
} from 'lucide-react';
import {
  connectStudentToPin,
  LiveQuizRoomState,
  StudentActionMessage,
} from '../services/liveQuizService';
import {
  KAHOOT_OPTION_STYLES,
  PLAYER_AVATARS,
  formatQuizClock,
} from '../services/quizStorage';
import { MathText } from './MathText';

interface StudentQuizPlayerProps {
  initialPin: string;
  onExitPlayerMode?: () => void;
}

function getOrCreatePlayerId(pin: string): string {
  const key = `thcs_quiz_pid_${pin}`;
  try {
    const saved = sessionStorage.getItem(key);
    if (saved) return saved;
    const next = `stu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    sessionStorage.setItem(key, next);
    return next;
  } catch {
    return `stu_${Math.random().toString(36).slice(2, 9)}`;
  }
}

export const StudentQuizPlayer: React.FC<StudentQuizPlayerProps> = ({
  initialPin,
  onExitPlayerMode,
}) => {
  const [pinInput, setPinInput] = useState<string>(initialPin.replace(/\s+/g, ''));
  const [activePin, setActivePin] = useState<string>(initialPin.replace(/\s+/g, ''));
  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [brokerName, setBrokerName] = useState<string>('');
  const [retryKey, setRetryKey] = useState<number>(0);
  const [isSlowWait, setIsSlowWait] = useState<boolean>(false);
  const [roomState, setRoomState] = useState<LiveQuizRoomState | null>(null);

  // Student identity state
  const [selectedName, setSelectedName] = useState<string>('');
  const [rosterSearch, setRosterSearch] = useState<string>('');
  const [selectedAvatar, setSelectedAvatar] = useState<string>(
    () => PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)]
  );
  const [hasJoined, setHasJoined] = useState<boolean>(false);

  // Per-question answer tracking
  const [myChoiceByQuestion, setMyChoiceByQuestion] = useState<Record<number, number>>({});
  const [localCountdown, setLocalCountdown] = useState<number>(0);

  const sendActionRef = useRef<((msg: StudentActionMessage) => void) | null>(null);
  const requestSyncRef = useRef<(() => void) | null>(null);
  const questionStartPerfRef = useRef<number>(0);
  const lastSeenQuestionKeyRef = useRef<string>('');
  const lastSeenExtraTimeSeqRef = useRef<number>(0);

  const playerId = activePin ? getOrCreatePlayerId(activePin) : '';

  // Restore saved name/avatar for this PIN if student refreshed browser
  useEffect(() => {
    if (!activePin) return;
    try {
      const savedIdentity = sessionStorage.getItem(`thcs_quiz_ident_${activePin}`);
      if (savedIdentity) {
        const parsed = JSON.parse(savedIdentity) as { name?: string; avatar?: string };
        if (parsed.name) {
          setSelectedName(parsed.name);
          setHasJoined(true);
        }
        if (parsed.avatar) setSelectedAvatar(parsed.avatar);
      }
    } catch {
      // Ignore storage errors
    }
  }, [activePin]);

  // Connect to realtime room when activePin is 6 digits
  useEffect(() => {
    if (activePin.length < 5) return;
    setRoomState(null);
    setIsSlowWait(false);

    const slowTimer = window.setTimeout(() => {
      setIsSlowWait(true);
    }, 4500);

    const conn = connectStudentToPin(
      activePin,
      (nextState) => {
        window.clearTimeout(slowTimer);
        setIsSlowWait(false);
        setRoomState(nextState);
      },
      (st) => setConnStatus(st)
    );
    setBrokerName(conn.brokerName);
    sendActionRef.current = conn.sendAction;
    requestSyncRef.current = conn.requestSync;

    return () => {
      window.clearTimeout(slowTimer);
      conn.disconnect();
      sendActionRef.current = null;
      requestSyncRef.current = null;
    };
  }, [activePin, retryKey]);

  // Re-broadcast JOIN automatically if student refreshed and isn't in roomState.players yet
  useEffect(() => {
    if (!hasJoined || !selectedName || !roomState || connStatus !== 'connected') return;
    const exists = roomState.players.some((p) => p.id === playerId);
    if (!exists && roomState.phase !== 'ended') {
      sendActionRef.current?.({
        type: 'JOIN',
        playerId,
        name: selectedName,
        avatar: selectedAvatar,
      });
    }
  }, [hasJoined, selectedName, selectedAvatar, roomState, connStatus, playerId]);

  // Reset precision response stopwatch & local countdown whenever a new question starts (or Host adds +15s live)
  useEffect(() => {
    if (!roomState) return;
    const qKey = `${roomState.phase}_${roomState.questionIndex}`;
    const extSeq = roomState.currentQuestion?.extraTimeSeq ?? 0;

    if (qKey === lastSeenQuestionKeyRef.current) {
      if (
        roomState.phase === 'question' &&
        roomState.currentQuestion &&
        extSeq > lastSeenExtraTimeSeqRef.current
      ) {
        lastSeenExtraTimeSeqRef.current = extSeq;
        if (typeof roomState.currentQuestion.remainingSec === 'number') {
          setLocalCountdown(roomState.currentQuestion.remainingSec);
        }
      }
      return;
    }

    lastSeenQuestionKeyRef.current = qKey;
    lastSeenExtraTimeSeqRef.current = extSeq;

    if (roomState.phase === 'question' && roomState.currentQuestion) {
      questionStartPerfRef.current = performance.now();
      setLocalCountdown(
        typeof roomState.currentQuestion.remainingSec === 'number'
          ? roomState.currentQuestion.remainingSec
          : roomState.currentQuestion.timeLimit
      );
    } else if (roomState.phase === 'podium') {
      const myRank =
        [...roomState.players]
          .sort((a, b) => b.score - a.score)
          .findIndex((p) => p.id === playerId) + 1;
      if (myRank >= 1 && myRank <= 3) {
        try {
          confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 } });
        } catch {
          // Ignore
        }
      }
    }
  }, [roomState, playerId]);

  // Smooth 1s countdown display on phone during question phase
  useEffect(() => {
    if (roomState?.phase !== 'question' || localCountdown <= 0) return;
    const t = window.setTimeout(() => {
      setLocalCountdown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [roomState?.phase, localCountdown]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = selectedName.trim();
    if (!cleanName || !sendActionRef.current) return;

    sendActionRef.current({
      type: 'JOIN',
      playerId,
      name: cleanName,
      avatar: selectedAvatar,
    });
    setHasJoined(true);
    try {
      sessionStorage.setItem(
        `thcs_quiz_ident_${activePin}`,
        JSON.stringify({ name: cleanName, avatar: selectedAvatar })
      );
      navigator.vibrate?.(35);
    } catch {
      // Ignore
    }
  };

  const handleTapOption = (choiceIdx: number) => {
    if (!roomState || roomState.phase !== 'question') return;
    const qIdx = roomState.questionIndex;
    if (myChoiceByQuestion[qIdx] !== undefined) return;

    const elapsedMs = Math.max(150, Math.round(performance.now() - questionStartPerfRef.current));
    setMyChoiceByQuestion((prev) => ({ ...prev, [qIdx]: choiceIdx }));
    sendActionRef.current?.({
      type: 'ANSWER',
      playerId,
      questionIndex: qIdx,
      choiceIndex: choiceIdx,
      elapsedMs,
    });
    try {
      navigator.vibrate?.(45);
    } catch {
      // Ignore
    }
  };

  // Compute my current standing
  const sortedPlayers = roomState
    ? [...roomState.players].sort((a, b) => b.score - a.score)
    : [];
  const myPlayer = sortedPlayers.find((p) => p.id === playerId) || null;
  const myRank = myPlayer ? sortedPlayers.findIndex((p) => p.id === playerId) + 1 : null;
  const takenNamesLower = new Set(
    (roomState?.players || [])
      .filter((p) => p.id !== playerId)
      .map((p) => p.name.toLowerCase())
  );

  // 1. PIN ENTRY SCREEN (if no valid PIN yet)
  if (!activePin || activePin.length < 5) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-950 text-white flex flex-col items-center justify-center p-5">
        <div className="w-full max-w-sm rounded-3xl bg-slate-900/95 border-2 border-indigo-500/60 p-6 shadow-2xl flex flex-col gap-4 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg">
            <Zap className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-display font-black uppercase">ĐẤU TRƯỜNG TRẮC NGHIỆM</h1>
          <p className="text-xs text-slate-300 font-medium">
            Nhập mã PIN 6 số trên màn chiếu của Thầy để vào phòng thi!
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pinInput.trim().length >= 5) {
                setActivePin(pinInput.trim());
              }
            }}
            className="flex flex-col gap-3"
          >
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="Mã PIN 6 số"
              className="w-full py-3.5 px-4 rounded-2xl bg-slate-950 border-2 border-slate-700 focus:border-amber-400 text-center font-display font-black text-3xl tracking-widest text-amber-300 outline-none"
            />
            <button
              type="submit"
              disabled={pinInput.length < 5}
              className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-display font-black text-lg shadow-lg cursor-pointer"
            >
              VÀO PHÒNG NGAY
            </button>
          </form>

          {onExitPlayerMode && (
            <button
              type="button"
              onClick={onExitPlayerMode}
              className="text-xs text-slate-400 hover:text-white underline cursor-pointer mt-1"
            >
              Quay về giao diện Giáo viên
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-950 text-white flex flex-col select-none">
      {/* Compact Mobile Top Status Bar */}
      <header className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded-lg bg-indigo-600 text-white font-mono font-black text-xs">
            PIN {activePin}
          </span>
          {myPlayer ? (
            <span className="font-bold text-xs sm:text-sm truncate">
              {myPlayer.avatar} {myPlayer.name}
            </span>
          ) : (
            <span className="text-xs text-slate-400 truncate">
              {roomState?.className || 'Đấu trường lớp học'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {myPlayer && (
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-display font-black text-xs tabular-nums">
              {myPlayer.score}đ {myRank ? `· #${myRank}` : ''}
            </span>
          )}
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              connStatus === 'connected'
                ? 'bg-emerald-400'
                : connStatus === 'connecting'
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-rose-500'
            }`}
            title={connStatus === 'connected' ? 'Đã kết nối' : 'Đang kết nối...'}
          />
          {onExitPlayerMode && (
            <button
              type="button"
              onClick={onExitPlayerMode}
              className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              title="Thoát phòng"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Main Mobile Stage */}
      <main className="flex-1 flex flex-col items-center justify-center p-4">
        {!roomState ? (
          <div className="w-full max-w-sm rounded-3xl bg-slate-900/90 border border-slate-800 p-6 text-center flex flex-col items-center gap-3">
            {connStatus === 'error' ? (
              <>
                <AlertCircle className="w-12 h-12 text-rose-400" />
                <h2 className="text-lg font-display font-black">Không kết nối được máy chủ</h2>
                <p className="text-xs text-slate-300">
                  Mạng Wi-Fi hiện tại có thể đang chặn cổng kết nối. Em hãy chuyển sang 4G/5G hoặc nhờ Thầy bấm &ldquo;Đổi máy chủ&rdquo; (Port 443) trên màn chiếu nhé!
                </p>
              </>
            ) : (
              <>
                <Wifi
                  className={`w-12 h-12 animate-pulse ${
                    connStatus === 'connected' ? 'text-emerald-400' : 'text-indigo-400'
                  }`}
                />
                <h2 className="text-lg font-display font-black">
                  {connStatus === 'connected'
                    ? `Đã kết nối · Đang vào phòng ${activePin}...`
                    : `Đang tìm phòng PIN ${activePin}...`}
                </h2>
                {brokerName && (
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-[11px] font-bold text-slate-300">
                    Kênh: {brokerName}
                  </span>
                )}
                <p className="text-xs text-slate-400">
                  {isSlowWait
                    ? 'Đang chờ máy chiếu của Thầy phản hồi... Hãy đảm bảo Thầy vẫn đang mở đúng mã PIN này trên bảng!'
                    : 'Đang đồng bộ danh sách lớp và câu hỏi từ máy chiếu của Thầy...'}
                </p>
              </>
            )}

            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              {(isSlowWait || connStatus === 'error') && (
                <button
                  type="button"
                  onClick={() => {
                    requestSyncRef.current?.();
                    setRetryKey((k) => k + 1);
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Thử kết nối lại</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActivePin('')}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
              >
                Đổi mã PIN khác
              </button>
            </div>
          </div>
        ) : roomState.phase === 'ended' ? (
          <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-800 p-6 text-center flex flex-col items-center gap-3">
            <Trophy className="w-12 h-12 text-amber-400" />
            <h2 className="text-xl font-display font-black">Phiên thi đã kết thúc!</h2>
            <p className="text-xs text-slate-300">Cảm ơn em đã tham gia thử thách hôm nay.</p>
          </div>
        ) : !hasJoined ? (
          /* STUDENT NAME & AVATAR SELECTION SCREEN */
          <form
            onSubmit={handleJoinSubmit}
            className="w-full max-w-md rounded-3xl bg-slate-900/95 border-2 border-indigo-500/50 p-5 shadow-2xl flex flex-col gap-4"
          >
            <div className="text-center">
              <span className="px-3 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-xs font-black uppercase">
                {roomState.className}
              </span>
              <h2 className="text-xl font-display font-black mt-1.5">{roomState.quizTitle}</h2>
            </div>

            {/* Avatar Picker */}
            <div>
              <label className="text-xs font-bold text-slate-400 block mb-1.5">
                1. Chọn biểu tượng của em:
              </label>
              <div className="grid grid-cols-6 gap-1.5">
                {PLAYER_AVATARS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => setSelectedAvatar(av)}
                    className={`py-2 rounded-xl text-xl flex items-center justify-center cursor-pointer border ${
                      selectedAvatar === av
                        ? 'bg-amber-400 border-white scale-105 shadow'
                        : 'bg-slate-950 border-slate-800 hover:bg-slate-800'
                    }`}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>

            {/* Class Roster Picker or Custom Nickname */}
            {roomState.classRoster.length > 0 && !roomState.allowCustomName ? (
              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold text-slate-400">
                  2. Chọn đúng họ tên của em ({roomState.className}):
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="Gõ tên để tìm nhanh (VD: Minh, Anh...)"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white outline-none focus:border-amber-400"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto flex flex-col gap-1 pr-1">
                  {roomState.classRoster
                    .filter((n) =>
                      !rosterSearch.trim()
                        ? true
                        : n.toLowerCase().includes(rosterSearch.trim().toLowerCase())
                    )
                    .map((stName) => {
                      const isTaken = takenNamesLower.has(stName.toLowerCase());
                      const isSelected = selectedName === stName;
                      return (
                        <button
                          key={stName}
                          type="button"
                          disabled={isTaken}
                          onClick={() => setSelectedName(stName)}
                          className={`px-3 py-2.5 rounded-xl text-left text-sm font-bold flex items-center justify-between cursor-pointer border ${
                            isTaken
                              ? 'bg-slate-950/40 border-slate-800/60 text-slate-600 cursor-not-allowed'
                              : isSelected
                                ? 'bg-emerald-600 border-emerald-300 text-white shadow'
                                : 'bg-slate-950 border-slate-800 text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span>{stName}</span>
                          {isTaken && <span className="text-[10px]">Đã có bạn chọn</span>}
                          {isSelected && <CheckCircle2 className="w-4 h-4" />}
                        </button>
                      );
                    })}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold text-slate-400">
                  2. Nhập họ và tên của em:
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={selectedName}
                  onChange={(e) => setSelectedName(e.target.value)}
                  placeholder="VD: Nguyễn Văn An"
                  className="w-full px-4 py-3 rounded-xl bg-slate-950 border-2 border-slate-700 focus:border-amber-400 font-bold text-base text-white outline-none"
                />
                {roomState.classRoster.length > 0 && (
                  <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto pt-1">
                    {roomState.classRoster.map((stName) => {
                      const isTaken = takenNamesLower.has(stName.toLowerCase());
                      if (isTaken) return null;
                      return (
                        <button
                          key={stName}
                          type="button"
                          onClick={() => setSelectedName(stName)}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-indigo-600 text-[11px] font-semibold cursor-pointer"
                        >
                          {stName}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={!selectedName.trim()}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-40 text-slate-950 font-display font-black text-base shadow-lg cursor-pointer"
            >
              THAM GIA THỬ THÁCH 🚀
            </button>
          </form>
        ) : roomState.phase === 'lobby' ? (
          /* WAITING IN LOBBY */
          <div className="w-full max-w-sm rounded-3xl bg-slate-900/90 border-2 border-emerald-500/50 p-7 text-center flex flex-col items-center gap-3 shadow-2xl">
            <div className="text-6xl animate-bounce">{selectedAvatar}</div>
            <h2 className="text-2xl font-display font-black text-emerald-400">{selectedName}</h2>
            <p className="text-sm font-bold text-white">Em đã vào phòng thành công!</p>
            <p className="text-xs text-slate-300">
              Hãy nhìn lên màn chiếu trên bảng — trận đấu sắp bắt đầu ({roomState.players.length}{' '}
              bạn đã sẵn sàng)!
            </p>
          </div>
        ) : roomState.phase === 'countdown' ? (
          /* 3..2..1 GET READY */
          <div className="text-center flex flex-col items-center gap-3">
            <span className="px-4 py-1 rounded-full bg-amber-400 text-slate-950 font-display font-black text-sm uppercase">
              Câu {roomState.questionIndex + 1} / {roomState.totalQuestions}
            </span>
            <h2 className="text-4xl font-display font-black animate-pulse text-white">
              CHUẨN BỊ NHÉ!
            </h2>
            <p className="text-sm text-indigo-200 font-bold">Trả lời càng nhanh, điểm càng cao ⚡</p>
          </div>
        ) : roomState.phase === 'question' && roomState.currentQuestion ? (
          /* LIVE KAHOOT 4-COLOR ANSWER PADS */
          (() => {
            const qIdx = roomState.questionIndex;
            const myLockedChoice = myChoiceByQuestion[qIdx];
            const q = roomState.currentQuestion;

            if (myLockedChoice !== undefined) {
              const chosenStyle = KAHOOT_OPTION_STYLES[myLockedChoice] || KAHOOT_OPTION_STYLES[0];
              return (
                <div className="w-full max-w-sm rounded-3xl bg-slate-900/95 border-2 border-indigo-400/60 p-7 text-center flex flex-col items-center gap-4 shadow-2xl">
                  <div
                    className={`w-20 h-20 rounded-2xl ${chosenStyle.bg} text-white flex items-center justify-center text-4xl font-black shadow-lg`}
                  >
                    {chosenStyle.shape}
                  </div>
                  <h2 className="text-xl font-display font-black">Đã chốt đáp án {chosenStyle.label}!</h2>
                  <p className="text-xs text-slate-300">
                    Đang chờ các bạn khác hoàn thành... Hồi hộp chờ xem kết quả nhé!
                  </p>
                </div>
              );
            }

            return (
              <div className="w-full max-w-lg flex-1 flex flex-col gap-3 w-full">
                {/* Question prompt & countdown bar on phone */}
                <div className="p-3.5 rounded-2xl bg-slate-900/95 border border-slate-800 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-black">
                    <span className="text-amber-400">
                      CÂU {qIdx + 1}/{roomState.totalQuestions}
                      {q.pointsMultiplier === 2 ? ' · ⚡ X2 ĐIỂM!' : ''}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-white flex items-center gap-1 tabular-nums ${
                        localCountdown <= 5 ? 'bg-rose-600 animate-pulse' : 'bg-indigo-600'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span>{formatQuizClock(localCountdown)}</span>
                    </span>
                  </div>
                  <p className="text-sm sm:text-base font-display font-black text-white leading-snug">
                    <MathText text={q.text} />
                  </p>
                  {q.imageUrl && (
                    <div className="w-full rounded-xl bg-white p-1.5 flex items-center justify-center">
                      <img
                        src={q.imageUrl}
                        alt="Hình minh họa"
                        className="max-h-36 object-contain"
                      />
                    </div>
                  )}
                </div>

                {/* Giant 2x2 Touch Pads */}
                <div className="flex-1 grid grid-cols-2 gap-3 min-h-[260px]">
                  {q.options.map((optText, idx) => {
                    const st = KAHOOT_OPTION_STYLES[idx] || KAHOOT_OPTION_STYLES[0];
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleTapOption(idx)}
                        className={`${st.bg} border-b-4 ${st.border} rounded-2xl p-4 text-white flex flex-col items-center justify-center text-center gap-2 shadow-xl active:scale-95 transition-transform cursor-pointer`}
                      >
                        <span className="text-3xl sm:text-4xl font-black drop-shadow">
                          {st.shape}
                        </span>
                        <span className="font-display font-black text-sm sm:text-base leading-snug line-clamp-3">
                          <MathText text={optText} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()
        ) : roomState.phase === 'reveal' || roomState.phase === 'leaderboard' ? (
          /* INSTANT RESULT & SCORE FEEDBACK ON PHONE */
          (() => {
            const wasCorrect = myPlayer?.lastCorrect === true;
            const correctIdx = roomState.currentQuestion?.correctIndex;
            const correctLetter =
              correctIdx !== undefined ? KAHOOT_OPTION_STYLES[correctIdx]?.label : '';

            return (
              <div
                className={`w-full max-w-md rounded-3xl p-6 text-center flex flex-col items-center gap-3 shadow-2xl border-2 ${
                  wasCorrect
                    ? 'bg-emerald-950/90 border-emerald-400 text-white'
                    : 'bg-rose-950/90 border-rose-400 text-white'
                }`}
              >
                {wasCorrect ? (
                  <>
                    <CheckCircle2 className="w-16 h-16 text-emerald-400" />
                    <h2 className="text-2xl font-display font-black text-emerald-300">
                      CHÍNH XÁC! 🎉
                    </h2>
                    <div className="px-4 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-display font-black text-xl">
                      +{myPlayer?.lastDelta || 0} điểm
                    </div>
                    {(myPlayer?.streak || 0) >= 2 && (
                      <span className="text-xs font-black text-amber-300 flex items-center gap-1">
                        <Flame className="w-4 h-4 text-orange-400" />
                        <span>Chuỗi {myPlayer?.streak} câu đúng liên tiếp!</span>
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <XCircle className="w-16 h-16 text-rose-400" />
                    <h2 className="text-2xl font-display font-black text-rose-300">
                      CHƯA ĐÚNG RỒI!
                    </h2>
                    {correctLetter && (
                      <p className="text-sm font-bold text-rose-100">
                        Đáp án đúng là <strong>{correctLetter}</strong>. Cố gắng bứt phá ở câu tiếp theo nhé!
                      </p>
                    )}
                  </>
                )}

                {myPlayer && (
                  <div className="mt-2 pt-3 border-t border-white/15 w-full flex items-center justify-between text-xs font-bold">
                    <span>Tổng điểm: <strong>{myPlayer.score}đ</strong></span>
                    <span>Xếp hạng hiện tại: <strong className="text-amber-300">#{myRank}/{sortedPlayers.length}</strong></span>
                  </div>
                )}

                {roomState.phase === 'leaderboard' && sortedPlayers.length > 0 && (
                  <div className="mt-2 pt-3 border-t border-white/15 w-full text-left flex flex-col gap-1.5">
                    <div className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center justify-between">
                      <span>🏆 Bảng xếp hạng lớp ({sortedPlayers.length} HS)</span>
                    </div>
                    <div className="max-h-52 overflow-y-auto flex flex-col gap-1 pr-0.5">
                      {sortedPlayers.map((p, idx) => {
                        const isMe = p.id === playerId;
                        return (
                          <div
                            key={p.id}
                            className={`px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-xs ${
                              isMe
                                ? 'bg-amber-400 text-slate-950 font-black'
                                : 'bg-black/30 text-slate-100 font-bold'
                            }`}
                          >
                            <span className="truncate">
                              {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}{' '}
                              {p.avatar} {p.name}
                              {isMe ? ' (Em)' : ''}
                            </span>
                            <span className="shrink-0 tabular-nums font-black">{p.score}đ</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()
        ) : (
          /* FINAL PODIUM + FULL CLASS STANDINGS ON STUDENT PHONE */
          <div className="w-full max-w-md flex flex-col gap-3">
            <div className="w-full rounded-3xl bg-gradient-to-b from-amber-500/20 via-slate-900 to-slate-900 border-2 border-amber-400 p-6 text-center flex flex-col items-center gap-2.5 shadow-2xl">
              <div className="text-5xl">
                {myRank === 1 ? '🥇' : myRank === 2 ? '🥈' : myRank === 3 ? '🥉' : '🏅'}
              </div>
              <span className="px-3 py-0.5 rounded-full bg-amber-400 text-slate-950 font-display font-black text-xs uppercase">
                CHUNG CUỘC
              </span>
              <h2 className="text-3xl font-display font-black text-white">
                {myRank ? `HẠNG #${myRank}/${sortedPlayers.length}` : 'HOÀN THÀNH'}
              </h2>
              {myPlayer && (
                <>
                  <p className="text-xl font-display font-black text-amber-300">
                    {myPlayer.score} điểm
                  </p>
                  <p className="text-xs text-slate-300 font-bold">
                    Trả lời đúng {myPlayer.correctCount} / {roomState.totalQuestions} câu
                  </p>
                </>
              )}
            </div>

            {sortedPlayers.length > 0 && (
              <div className="w-full rounded-3xl bg-slate-900/95 border border-slate-800 p-4 flex flex-col gap-2 shadow-xl">
                <div className="flex items-center justify-between text-xs font-black uppercase text-amber-300">
                  <span>🏆 Bảng xếp hạng cả lớp</span>
                  <span className="text-slate-400">{sortedPlayers.length} học sinh</span>
                </div>
                <div className="max-h-72 overflow-y-auto flex flex-col gap-1.5 pr-0.5">
                  {sortedPlayers.map((p, idx) => {
                    const isMe = p.id === playerId;
                    return (
                      <div
                        key={p.id}
                        className={`px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs ${
                          isMe
                            ? 'bg-amber-400 text-slate-950 font-black ring-2 ring-white'
                            : idx < 3
                              ? 'bg-indigo-950/80 border border-indigo-500/40 text-white font-bold'
                              : 'bg-slate-950/75 text-slate-200 font-semibold'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 text-center font-display font-black shrink-0">
                            {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                          </span>
                          <span className="shrink-0">{p.avatar}</span>
                          <span className="truncate">
                            {p.name}
                            {isMe ? ' (Em)' : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className={isMe ? 'text-slate-800 font-bold' : 'text-slate-400'}>
                            {p.correctCount}/{roomState.totalQuestions}
                          </span>
                          <span className={isMe ? 'font-black' : 'font-black text-amber-300'}>
                            {p.score}đ
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
