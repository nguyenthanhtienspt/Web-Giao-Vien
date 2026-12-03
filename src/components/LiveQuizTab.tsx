import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import confetti from 'canvas-confetti';
import {
  Zap,
  Plus,
  Play,
  Edit3,
  Trash2,
  Check,
  X,
  Users,
  Trophy,
  Flame,
  Clock,
  FileText,
  FileSpreadsheet,
  ImagePlus,
  Copy,
  ExternalLink,
  Smartphone,
  Award,
  Gift,
  Download,
  ArrowRight,
  ZoomIn,
  Volume2,
  RefreshCw,
  Search,
} from 'lucide-react';
import { QuizQuestion, QuizSet } from '../types';
import {
  quizStorage,
  KAHOOT_OPTION_STYLES,
  QUIZ_TIME_PRESETS,
  QUIZ_TIME_PRESET_VALUES,
  formatQuizDurationLabel,
  formatQuizClock,
  parseBulkMultipleChoiceText,
} from '../services/quizStorage';
import {
  QUESTION_SET_LABELS,
  QuestionSetKey,
  detectQuestionSetForClassName,
} from '../services/classroomStateStorage';
import {
  exerciseImageStorage,
  compressExerciseImage,
} from '../services/exerciseImageStorage';
import {
  connectHostWithFailover,
  calculateKahootScore,
  QUIZ_WSS_BROKERS,
  LiveQuizRoomState,
  LiveQuizPlayerSummary,
  StudentActionMessage,
} from '../services/liveQuizService';
import { soundManager } from '../services/sound';
import { parseDocxFile, downloadSampleQuizDocx } from '../services/docxQuizParser';
import { MathText } from './MathText';
import { MathToolbar } from './MathToolbar';
import { MathEditableField } from './MathEditableField';

interface LiveQuizTabProps {
  isLightMode: boolean;
  isActive?: boolean;
  activeClassName?: string;
  students: string[];
  selectedMonthLabel?: string;
  onBatchAwardStudentGrades?: (entries: { studentName: string; grade: number }[]) => void;
  onGrantTopSpins?: (bonuses: Record<string, number>) => void;
  onOpenStudentSimulator?: (pin?: string) => void;
  onQuizSetsChanged?: () => void;
  onNotify?: (msg: string) => void;
}

interface InternalPlayerRecord extends LiveQuizPlayerSummary {
  answersByQuestion: Record<
    number,
    { choiceIndex: number; elapsedMs: number; pointsEarned: number; isCorrect: boolean }
  >;
}

export const LiveQuizTab: React.FC<LiveQuizTabProps> = ({
  isLightMode,
  isActive = true,
  activeClassName,
  students,
  selectedMonthLabel = 'Tháng này',
  onBatchAwardStudentGrades,
  onGrantTopSpins,
  onOpenStudentSimulator,
  onQuizSetsChanged,
  onNotify,
}) => {
  const [quizSets, setQuizSets] = useState<QuizSet[]>(() => quizStorage.getQuizSets());
  const [viewMode, setViewMode] = useState<'library' | 'editor' | 'live'>('library');
  const [gradeFilter, setGradeFilter] = useState<'all' | QuestionSetKey>('all');
  const [, setImgTick] = useState(0);

  // --- QUIZ EDITOR STATE ---
  const [editingQuiz, setEditingQuiz] = useState<QuizSet | null>(null);
  const [isWordImportOpen, setIsWordImportOpen] = useState<boolean>(false);
  const [wordRawText, setWordRawText] = useState<string>('');
  const [bulkTimeInput, setBulkTimeInput] = useState<string>('30');
  const [customTimeQuestionIds, setCustomTimeQuestionIds] = useState<Record<string, boolean>>({});
  const [attachingQuestionIdx, setAttachingQuestionIdx] = useState<number | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const docxInputRef = useRef<HTMLInputElement | null>(null);
  const libraryExcelInputRef = useRef<HTMLInputElement | null>(null);
  const libraryDocxInputRef = useRef<HTMLInputElement | null>(null);
  const questionImageInputRef = useRef<HTMLInputElement | null>(null);

  // --- LIVE HOST GAME STATE ---
  const [activeQuiz, setActiveQuiz] = useState<QuizSet | null>(null);
  const [roomPin, setRoomPin] = useState<string>('');
  const [brokerLabel, setBrokerLabel] = useState<string>('');
  const [brokerIndex, setBrokerIndex] = useState<number>(0);
  const [hostNetStatus, setHostNetStatus] = useState<
    'connecting' | 'connected' | 'reconnecting' | 'error'
  >('connecting');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [isQrZoomed, setIsQrZoomed] = useState<boolean>(false);
  const [isLobbyTimingOpen, setIsLobbyTimingOpen] = useState<boolean>(false);
  const [leaderboardSearch, setLeaderboardSearch] = useState<string>('');
  const [allowCustomName, setAllowCustomName] = useState<boolean>(students.length === 0);

  const [phase, setPhase] = useState<
    'lobby' | 'countdown' | 'question' | 'reveal' | 'leaderboard' | 'podium'
  >('lobby');
  const [questionIdx, setQuestionIdx] = useState<number>(0);
  const [countdownVal, setCountdownVal] = useState<number>(3);
  const [questionTimeLeft, setQuestionTimeLeft] = useState<number>(20);
  const [players, setPlayers] = useState<InternalPlayerRecord[]>([]);
  const [gradesPushedDone, setGradesPushedDone] = useState<boolean>(false);
  const [spinsGrantedDone, setSpinsGrantedDone] = useState<boolean>(false);
  const [zoomedDiagramUrl, setZoomedDiagramUrl] = useState<string | null>(null);

  // Refs so MQTT callbacks always read fresh state without re-subscribing
  const hostConnRef = useRef<Awaited<ReturnType<typeof connectHostWithFailover>> | null>(null);
  const phaseRef = useRef(phase);
  const questionIdxRef = useRef(questionIdx);
  const activeQuizRef = useRef(activeQuiz);
  const playersRef = useRef(players);
  const allowCustomNameRef = useRef(allowCustomName);
  const questionTimeLeftRef = useRef<number>(questionTimeLeft);
  const extraTimeSeqRef = useRef<number>(0);
  const questionStartWallMsRef = useRef<number>(0);
  const studentActionHandlerRef = useRef<(msg: StudentActionMessage) => void>(() => {});

  phaseRef.current = phase;
  questionIdxRef.current = questionIdx;
  activeQuizRef.current = activeQuiz;
  playersRef.current = players;
  allowCustomNameRef.current = allowCustomName;
  questionTimeLeftRef.current = questionTimeLeft;

  useEffect(() => {
    return exerciseImageStorage.subscribe(() => setImgTick((t) => t + 1));
  }, []);

  // Cleanup MQTT host room if component unmounts
  useEffect(() => {
    return () => {
      hostConnRef.current?.destroy();
      hostConnRef.current = null;
    };
  }, []);

  // Reload quiz sets when synced from Google Sheet
  useEffect(() => {
    setQuizSets(quizStorage.getQuizSets());
  }, [activeClassName]);

  // Always reset scroll cleanly to top when opening Editor or Live Stage
  useEffect(() => {
    if (viewMode === 'editor' || viewMode === 'live') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [viewMode]);

  const persistQuizSets = (next: QuizSet[]) => {
    setQuizSets(next);
    quizStorage.saveQuizSets(next);
    onQuizSetsChanged?.();
  };

  // Build & broadcast public room state to all connected student phones
  const broadcastRoomState = (
    overridePhase = phaseRef.current,
    overrideQIdx = questionIdxRef.current,
    overridePlayers = playersRef.current,
    overrideAllowCustom = allowCustomNameRef.current
  ) => {
    const conn = hostConnRef.current;
    const quiz = activeQuizRef.current;
    if (!conn || !quiz) return;

    const q = quiz.questions[overrideQIdx];
    let publicQuestion: LiveQuizRoomState['currentQuestion'] = undefined;

    if (q && (overridePhase === 'question' || overridePhase === 'reveal')) {
      const resolvedImg = exerciseImageStorage.resolveImageRef(q.imageRef);
      // Only include inline image in MQTT state if <= 30KB so mobile packets stay fast
      const mobileSafeImg =
        resolvedImg && resolvedImg.length <= 30000 ? resolvedImg : undefined;

      publicQuestion = {
        text: q.question,
        imageUrl: mobileSafeImg,
        options: q.options,
        timeLimit: q.timeLimit,
        ...(overridePhase === 'question'
          ? {
              remainingSec: questionTimeLeftRef.current,
              extraTimeSeq: extraTimeSeqRef.current,
            }
          : {}),
        pointsMultiplier: q.pointsMultiplier,
        ...(overridePhase === 'reveal' ? { correctIndex: q.correctIndex } : {}),
      };
    }

    const statePayload: LiveQuizRoomState = {
      pin: conn.pin,
      quizTitle: quiz.title,
      className: activeClassName || 'Lớp học',
      classRoster: students,
      allowCustomName: overrideAllowCustom,
      phase: overridePhase,
      questionIndex: overrideQIdx,
      totalQuestions: quiz.questions.length,
      currentQuestion: publicQuestion,
      players: overridePlayers.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        streak: p.streak,
        correctCount: p.correctCount,
        lastDelta: p.lastDelta,
        lastCorrect: p.lastCorrect,
        answeredCurrent: Boolean(p.answersByQuestion[overrideQIdx]),
        lastChoiceIndex: p.answersByQuestion[overrideQIdx]?.choiceIndex ?? null,
      })),
      updatedAt: Date.now(),
    };

    conn.publishState(statePayload);
  };

  // Handle incoming JOIN & ANSWER messages from student phones
  const handleStudentAction = (msg: StudentActionMessage) => {
    if (msg.type === 'JOIN') {
      const cleanName = msg.name.trim().slice(0, 36);
      if (!cleanName) return;

      setPlayers((prev) => {
        const existingIdx = prev.findIndex((p) => p.id === msg.playerId);
        let next: InternalPlayerRecord[];
        if (existingIdx !== -1) {
          next = prev.map((p, i) =>
            i === existingIdx ? { ...p, name: cleanName, avatar: msg.avatar || p.avatar } : p
          );
        } else {
          soundManager.playPointAdd();
          next = [
            ...prev,
            {
              id: msg.playerId,
              name: cleanName,
              avatar: msg.avatar || '🦊',
              score: 0,
              streak: 0,
              correctCount: 0,
              lastDelta: 0,
              lastCorrect: null,
              answeredCurrent: false,
              answersByQuestion: {},
            },
          ];
        }
        playersRef.current = next;
        broadcastRoomState(phaseRef.current, questionIdxRef.current, next);
        return next;
      });
      return;
    }

    if (msg.type === 'ANSWER') {
      if (phaseRef.current !== 'question') return;
      const curQIdx = questionIdxRef.current;
      if (msg.questionIndex !== curQIdx) return;

      const quiz = activeQuizRef.current;
      const q = quiz?.questions[curQIdx];
      if (!q) return;

      const hostElapsedMs = Date.now() - questionStartWallMsRef.current;
      const safeElapsedMs = Math.min(
        q.timeLimit * 1000,
        Math.max(150, msg.elapsedMs || hostElapsedMs)
      );

      setPlayers((prev) => {
        const pIdx = prev.findIndex((p) => p.id === msg.playerId);
        if (pIdx === -1) return prev;
        const target = prev[pIdx];
        // Prevent duplicate answer submission on same question
        if (target.answersByQuestion[curQIdx]) return prev;

        const isCorrect = msg.choiceIndex === q.correctIndex;
        const { pointsEarned, nextStreak } = calculateKahootScore({
          isCorrect,
          elapsedMs: safeElapsedMs,
          timeLimitSec: q.timeLimit,
          pointsMultiplier: q.pointsMultiplier,
          previousStreak: target.streak,
        });

        soundManager.playWheelTick(1.15);

        const updatedPlayer: InternalPlayerRecord = {
          ...target,
          score: target.score + pointsEarned,
          streak: nextStreak,
          correctCount: target.correctCount + (isCorrect ? 1 : 0),
          lastDelta: pointsEarned,
          lastCorrect: isCorrect,
          answeredCurrent: true,
          answersByQuestion: {
            ...target.answersByQuestion,
            [curQIdx]: {
              choiceIndex: msg.choiceIndex,
              elapsedMs: safeElapsedMs,
              pointsEarned,
              isCorrect,
            },
          },
        };

        const next = prev.map((p, i) => (i === pIdx ? updatedPlayer : p));
        playersRef.current = next;

        // If every joined student has answered, auto-reveal immediately!
        const allAnswered =
          next.length > 0 && next.every((pl) => Boolean(pl.answersByQuestion[curQIdx]));
        if (allAnswered) {
          phaseRef.current = 'reveal';
          setPhase('reveal');
          soundManager.playCorrectChime();
          broadcastRoomState('reveal', curQIdx, next);
        } else {
          broadcastRoomState('question', curQIdx, next);
        }

        return next;
      });
    }
  };
  studentActionHandlerRef.current = handleStudentAction;

  // Launch a Live Kahoot Session for a chosen QuizSet
  const startLiveHostSession = async (quiz: QuizSet, preferredBrokerIdx: number = 0) => {
    if (quiz.questions.length === 0) {
      onNotify?.('Bộ đề này chưa có câu hỏi nào! Hãy thêm ít nhất 1 câu hỏi trước.');
      return;
    }

    hostConnRef.current?.destroy();
    hostConnRef.current = null;
    setRoomPin('');
    setQrDataUrl('');
    setActiveQuiz(quiz);
    activeQuizRef.current = quiz;
    setPlayers([]);
    playersRef.current = [];
    setPhase('lobby');
    phaseRef.current = 'lobby';
    setQuestionIdx(0);
    questionIdxRef.current = 0;
    setGradesPushedDone(false);
    setSpinsGrantedDone(false);
    const defaultAllowCustom = students.length === 0;
    setAllowCustomName(defaultAllowCustom);
    allowCustomNameRef.current = defaultAllowCustom;
    setViewMode('live');

    try {
      const conn = await connectHostWithFailover(
        (msg) => studentActionHandlerRef.current(msg),
        (st) => setHostNetStatus(st),
        preferredBrokerIdx
      );
      hostConnRef.current = conn;
      setRoomPin(conn.pin);
      setBrokerIndex(conn.brokerIndex);
      setBrokerLabel(conn.brokerName);

      const joinUrl = `${window.location.origin}${window.location.pathname}?quiz=${conn.pin}`;
      const qr = await QRCode.toDataURL(joinUrl, {
        width: 420,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      setQrDataUrl(qr);

      broadcastRoomState('lobby', 0, [], defaultAllowCustom);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể khởi tạo phòng thi trực tuyến!'
      );
      setViewMode('library');
    }
  };

  const closeLiveSession = () => {
    if (
      phase !== 'lobby' &&
      phase !== 'podium' &&
      players.length > 0 &&
      !window.confirm('Đóng phòng thi trực tuyến hiện tại?')
    ) {
      return;
    }
    if (hostConnRef.current) {
      broadcastRoomState('ended' as never, questionIdx, players);
      hostConnRef.current.destroy();
      hostConnRef.current = null;
    }
    setViewMode('library');
    setActiveQuiz(null);
    setRoomPin('');
  };

  // Start Question N (3-second countdown -> question timer)
  const triggerStartQuestion = (targetIdx: number) => {
    const quiz = activeQuizRef.current;
    if (!quiz || !quiz.questions[targetIdx]) return;

    // Reset per-round transient flags for players who didn't answer previous round
    const preppedPlayers = playersRef.current.map((p) => ({
      ...p,
      lastDelta: 0,
      lastCorrect: null,
      answeredCurrent: false,
    }));
    setPlayers(preppedPlayers);
    playersRef.current = preppedPlayers;

    setQuestionIdx(targetIdx);
    questionIdxRef.current = targetIdx;
    setCountdownVal(3);
    setPhase('countdown');
    phaseRef.current = 'countdown';
    soundManager.playTimerTick();
    broadcastRoomState('countdown', targetIdx, preppedPlayers);
  };

  // 3..2..1 Countdown Effect
  useEffect(() => {
    if (viewMode !== 'live' || phase !== 'countdown') return;
    if (countdownVal > 1) {
      const t = window.setTimeout(() => {
        soundManager.playTimerTick();
        setCountdownVal((c) => c - 1);
      }, 950);
      return () => window.clearTimeout(t);
    } else {
      const t = window.setTimeout(() => {
        const q = activeQuizRef.current?.questions[questionIdxRef.current];
        const limit = q?.timeLimit || 20;
        questionStartWallMsRef.current = Date.now();
        extraTimeSeqRef.current = 0;
        questionTimeLeftRef.current = limit;
        setQuestionTimeLeft(limit);
        setPhase('question');
        phaseRef.current = 'question';
        broadcastRoomState('question', questionIdxRef.current, playersRef.current);
      }, 950);
      return () => window.clearTimeout(t);
    }
  }, [viewMode, phase, countdownVal]);

  // Active Question Countdown Timer Effect
  useEffect(() => {
    if (viewMode !== 'live' || phase !== 'question') return;
    if (questionTimeLeft > 0) {
      const t = window.setTimeout(() => {
        if (questionTimeLeft <= 6) {
          soundManager.playTimerTick();
        }
        setQuestionTimeLeft((sec) => sec - 1);
      }, 1000);
      return () => window.clearTimeout(t);
    } else {
      // Time is up! Mark unanswered players' streak = 0 and reveal answer
      const curIdx = questionIdxRef.current;
      const updated = playersRef.current.map((p) =>
        p.answersByQuestion[curIdx]
          ? p
          : { ...p, streak: 0, lastDelta: 0, lastCorrect: false }
      );
      setPlayers(updated);
      playersRef.current = updated;
      setPhase('reveal');
      phaseRef.current = 'reveal';
      soundManager.playTimeUpAlarm();
      broadcastRoomState('reveal', curIdx, updated);
    }
  }, [viewMode, phase, questionTimeLeft]);

  const forceEndQuestionNow = () => {
    if (phase !== 'question') return;
    questionTimeLeftRef.current = 0;
    setQuestionTimeLeft(0);
  };

  // Live +15s / +30s extension during an active question (syncs immediately to all student phones!)
  const handleExtendActiveQuestionTime = (deltaSec: number) => {
    if (phase !== 'question' || !activeQuizRef.current) return;
    const curIdx = questionIdxRef.current;
    const nextRemaining = Math.min(600, questionTimeLeftRef.current + deltaSec);
    questionTimeLeftRef.current = nextRemaining;
    extraTimeSeqRef.current += 1;
    setQuestionTimeLeft(nextRemaining);

    // Also bump the question's effective timeLimit for this session so speed scoring remains fair
    const updatedQuiz: QuizSet = {
      ...activeQuizRef.current,
      questions: activeQuizRef.current.questions.map((q, idx) =>
        idx === curIdx ? { ...q, timeLimit: Math.min(600, q.timeLimit + deltaSec) } : q
      ),
    };
    activeQuizRef.current = updatedQuiz;
    setActiveQuiz(updatedQuiz);

    soundManager.playWheelTick(1.25);
    broadcastRoomState('question', curIdx, playersRef.current);
    onNotify?.(`⏱ Đã cộng thêm +${deltaSec} giây cho câu hiện tại!`);
  };

  // Update time limit for 1 question or ALL questions directly inside the QR Lobby (without closing room!)
  const applyLiveLobbyTimeLimit = (target: number | 'all', seconds: number) => {
    const cleanSec = Math.max(5, Math.min(600, Math.round(seconds)));
    if (!activeQuizRef.current) return;
    const updatedQuiz: QuizSet = {
      ...activeQuizRef.current,
      questions: activeQuizRef.current.questions.map((q, idx) =>
        target === 'all' || idx === target ? { ...q, timeLimit: cleanSec } : q
      ),
      updatedAt: Date.now(),
    };
    activeQuizRef.current = updatedQuiz;
    setActiveQuiz(updatedQuiz);

    // Persist updated durations to saved quiz library too so next class keeps the teacher's settings
    if (quizSets.some((s) => s.id === updatedQuiz.id)) {
      persistQuizSets(quizSets.map((s) => (s.id === updatedQuiz.id ? updatedQuiz : s)));
    }
    if (target === 'all') {
      onNotify?.(`⏱ Đã đặt thời gian tất cả ${updatedQuiz.questions.length} câu thành ${formatQuizDurationLabel(cleanSec)}!`);
    }
  };

  const advanceFromReveal = () => {
    const quiz = activeQuizRef.current;
    if (!quiz) return;
    const isLastQuestion = questionIdx >= quiz.questions.length - 1;
    if (isLastQuestion) {
      setPhase('podium');
      phaseRef.current = 'podium';
      soundManager.playWinner();
      try {
        confetti({ particleCount: 130, spread: 100, origin: { y: 0.55 } });
      } catch {
        // Ignore
      }
      broadcastRoomState('podium', questionIdx, playersRef.current);
    } else {
      setPhase('leaderboard');
      phaseRef.current = 'leaderboard';
      soundManager.playPointAdd();
      broadcastRoomState('leaderboard', questionIdx, playersRef.current);
    }
  };

  // Wireless presenter Space / PageDown support during live game
  useEffect(() => {
    if (!isActive || viewMode !== 'live') return;
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'Space' || e.key === 'PageDown') {
        if (phase === 'lobby' && players.length > 0) {
          e.preventDefault();
          triggerStartQuestion(0);
        } else if (phase === 'question') {
          e.preventDefault();
          forceEndQuestionNow();
        } else if (phase === 'reveal') {
          e.preventDefault();
          advanceFromReveal();
        } else if (phase === 'leaderboard') {
          e.preventDefault();
          triggerStartQuestion(questionIdx + 1);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isActive, viewMode, phase, players.length, questionIdx]);

  // --- QUIZ EDITOR HELPERS ---
  const startCreateNewQuiz = () => {
    const detectedGrade = detectQuestionSetForClassName(activeClassName);
    setEditingQuiz({
      id: `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `Đấu trường ${activeClassName || 'Trắc nghiệm'} - Bài mới`,
      gradeKey: detectedGrade,
      updatedAt: Date.now(),
      questions: [
        {
          id: `qq_${Date.now()}_1`,
          question: '',
          options: ['', '', '', ''],
          correctIndex: 0,
          timeLimit: 20,
          pointsMultiplier: 1,
        },
      ],
    });
    setViewMode('editor');
  };

  const handleSaveEditedQuiz = () => {
    if (!editingQuiz) return;
    const cleanTitle = editingQuiz.title.trim() || 'Bộ đề trắc nghiệm';
    const validQuestions = editingQuiz.questions
      .map((q) => ({
        ...q,
        question: q.question.trim(),
        options: q.options.map((o) => o.trim()),
        timeLimit: Math.max(5, Math.min(600, Math.round(q.timeLimit || 20))),
      }))
      .filter((q) => q.question.length > 0 && q.options.filter(Boolean).length >= 2);

    if (validQuestions.length === 0) {
      onNotify?.('Vui lòng nhập ít nhất 1 câu hỏi có tối thiểu 2 đáp án!');
      return;
    }

    const finalized: QuizSet = {
      ...editingQuiz,
      title: cleanTitle,
      questions: validQuestions,
      updatedAt: Date.now(),
    };

    const exists = quizSets.some((s) => s.id === finalized.id);
    const nextList = exists
      ? quizSets.map((s) => (s.id === finalized.id ? finalized : s))
      : [finalized, ...quizSets];

    persistQuizSets(nextList);
    setEditingQuiz(null);
    setViewMode('library');
    onNotify?.(`Đã lưu bộ đề "${cleanTitle}" (${validQuestions.length} câu)!`);
  };

  const handleImportWordQuestions = () => {
    if (!editingQuiz) return;
    const parsed = parseBulkMultipleChoiceText(wordRawText, 20);
    if (parsed.length === 0) {
      onNotify?.('Không nhận diện được câu hỏi. Hãy kiểm tra định dạng A. B. C. D.!');
      return;
    }
    const existingNonEmpty = editingQuiz.questions.filter((q) => q.question.trim().length > 0);
    setEditingQuiz({
      ...editingQuiz,
      questions: [...existingNonEmpty, ...parsed],
    });
    setWordRawText('');
    setIsWordImportOpen(false);
    onNotify?.(`Đã tách tự động ${parsed.length} câu trắc nghiệm!`);
  };

  const parseExcelFileToQuizQuestions = async (file: File): Promise<QuizQuestion[]> => {
    const XLSX = await import('xlsx');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(ws, { header: 1 });
    const imported: QuizQuestion[] = [];

    rows.forEach((r, idx) => {
      if (!r || r.length < 3) return;
      const qText = String(r[0] ?? '').trim();
      if (!qText || (idx === 0 && /câu\s*hỏi|question/i.test(qText))) return;
      const opts = [r[1], r[2], r[3], r[4]]
        .map((c) => String(c ?? '').trim())
        .filter(Boolean);
      if (opts.length < 2) return;
      const ansRaw = String(r[5] ?? 'A').trim().toUpperCase();
      const ansMap: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, '1': 0, '2': 1, '3': 2, '4': 3 };
      const secRaw = parseInt(String(r[6] ?? '20'), 10);
      const multRaw = parseInt(String(r[7] ?? '1'), 10);

      imported.push({
        id: `qq_xl_${Date.now()}_${idx}`,
        question: qText,
        options: opts,
        correctIndex: ansMap[ansRaw] !== undefined ? ansMap[ansRaw] : 0,
        timeLimit: Number.isFinite(secRaw) && secRaw >= 5 ? Math.min(600, secRaw) : 20,
        pointsMultiplier: multRaw === 2 ? 2 : 1,
      });
    });

    return imported;
  };

  const handleImportExcelQuiz = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingQuiz) return;
    try {
      const imported = await parseExcelFileToQuizQuestions(file);
      if (imported.length > 0) {
        const existingNonEmpty = editingQuiz.questions.filter((q) => q.question.trim().length > 0);
        setEditingQuiz({
          ...editingQuiz,
          questions: [...existingNonEmpty, ...imported],
        });
        onNotify?.(`Đã nhập ${imported.length} câu hỏi từ file Excel!`);
      } else {
        onNotify?.('Không tìm thấy câu hỏi hợp lệ trong file Excel. Thầy hãy tải File mẫu để xem cấu trúc cột nhé!');
      }
    } catch {
      onNotify?.('Không thể đọc file Excel. Vui lòng kiểm tra lại định dạng!');
    } finally {
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const handleQuickUploadExcelFromLibrary = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const imported = await parseExcelFileToQuizQuestions(file);
      if (imported.length === 0) {
        onNotify?.('File Excel chưa có câu hỏi hợp lệ. Thầy bấm "Tải file mẫu Excel" để xem đúng mẫu cột nhé!');
        return;
      }
      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const detectedGrade = detectQuestionSetForClassName(activeClassName);
      setEditingQuiz({
        id: `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanName || `Bộ đề nhập từ Excel (${imported.length} câu)`,
        gradeKey: detectedGrade,
        questions: imported,
        updatedAt: Date.now(),
      });
      setViewMode('editor');
      onNotify?.(`Đã tải lên ${imported.length} câu hỏi! Thầy kiểm tra lại rồi bấm "Lưu bộ đề".`);
    } catch {
      onNotify?.('Không thể đọc file Excel. Vui lòng kiểm tra lại định dạng (.xlsx / .xls / .csv)!');
    } finally {
      if (libraryExcelInputRef.current) libraryExcelInputRef.current.value = '';
    }
  };

  const handleDownloadQuizExcelTemplate = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();

    const sampleRows = [
      [
        'Câu hỏi',
        'Đáp án A',
        'Đáp án B',
        'Đáp án C',
        'Đáp án D',
        'Đáp án đúng (A/B/C/D)',
        'Thời gian (giây)',
        'Hệ số điểm (1 hoặc 2)',
      ],
      [
        'Tính giá trị biểu thức $\\frac{1}{2} + \\frac{3}{4}$ bằng bao nhiêu?',
        '$\\frac{5}{4}$',
        '$\\frac{4}{6}$',
        '$\\frac{3}{4}$',
        '$1$',
        'A',
        20,
        1,
      ],
      [
        'Nghiệm của phương trình $\\sqrt{x + 4} = 3$ là:',
        '$x = 5$',
        '$x = 13$',
        '$x = 1$',
        '$x = 9$',
        'A',
        25,
        1,
      ],
      [
        'Trong $\\triangle ABC$ có $\\widehat{A} = 60^\\circ, \\widehat{B} = 50^\\circ$. Số đo $\\widehat{C}$ bằng:',
        '$60^\\circ$',
        '$70^\\circ$',
        '$80^\\circ$',
        '$90^\\circ$',
        'B',
        20,
        1,
      ],
      [
        'Tổng ba góc trong một tam giác trên mặt phẳng luôn bằng $180^\\circ$ — Đúng hay Sai?',
        'Đúng',
        'Sai',
        '',
        '',
        'A',
        15,
        1,
      ],
      [
        '[NHÂN ĐÔI ĐIỂM] Giải hệ phương trình $\\begin{cases} x + y = 5 \\\\ x - y = 1 \\end{cases}$:',
        '$(x; y) = (2; 3)$',
        '$(x; y) = (3; 2)$',
        '$(x; y) = (4; 1)$',
        '$(x; y) = (1; 4)$',
        'B',
        30,
        2,
      ],
    ];

    const wsData = XLSX.utils.aoa_to_sheet(sampleRows);
    wsData['!cols'] = [
      { wch: 56 },
      { wch: 22 },
      { wch: 22 },
      { wch: 22 },
      { wch: 22 },
      { wch: 22 },
      { wch: 16 },
      { wch: 22 },
    ];
    XLSX.utils.book_append_sheet(wb, wsData, 'De_Trac_Nghiem');

    const guideRows = [
      ['HƯỚNG DẪN SOẠN FILE EXCEL ĐẤU TRƯỜNG TRẮC NGHIỆM (KAHOOT QR)'],
      [],
      ['Cột A (Câu hỏi):', 'Nội dung câu hỏi hiển thị trên màn chiếu và điện thoại học sinh.'],
      ['Cột B - E (Đáp án A, B, C, D):', 'Nhập 2 đến 4 đáp án. Nếu câu Đúng/Sai chỉ cần điền cột B và C, để trống D và E.'],
      ['Cột F (Đáp án đúng):', 'Ghi chữ cái A, B, C hoặc D (không phân biệt hoa/thường).'],
      ['Cột G (Thời gian):', 'Số giây đếm ngược cho câu hỏi (VD: 15, 20, 30, 45, 60). Mặc định 20 giây nếu để trống.'],
      ['Cột H (Hệ số điểm):', 'Ghi 1 = điểm chuẩn (tối đa 1000đ); ghi 2 = Nhân đôi điểm (tối đa 2000đ).'],
      ['Ký hiệu Toán học ($...$):', 'Hỗ trợ đầy đủ công thức LaTeX trong dấu $...$ như $\\frac{a}{b}$, $\\sqrt{x}$, $\\widehat{ABC}$, $\\begin{cases}...\\end{cases}$ — hiển thị đẹp chuẩn SGK trên cả màn chiếu và điện thoại học sinh!'],
      [],
      ['Sau khi soạn xong, Thầy lưu file rồi bấm "Tải lên Excel" hoặc "Nhập Excel" trên web!'],
    ];
    const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
    wsGuide['!cols'] = [{ wch: 34 }, { wch: 76 }];
    XLSX.utils.book_append_sheet(wb, wsGuide, 'Huong_Dan');

    XLSX.writeFile(wb, 'Mau_De_Trac_Nghiem_Dau_Truong.xlsx');
    onNotify?.('Đã tải file mẫu Excel (Mau_De_Trac_Nghiem_Dau_Truong.xlsx)!');
  };

  const SAMPLE_WORD_TEMPLATE = `Câu 1: Tính giá trị biểu thức $\\frac{1}{2} + \\frac{3}{4}$?
*A. $\\frac{5}{4}$
B. $\\frac{4}{6}$
C. $\\frac{3}{4}$
D. $1$

Câu 2: Nghiệm của phương trình $\\sqrt{x + 4} = 3$ là:
A. $x = 1$
B. $x = 9$
C. $x = 5$
D. $x = 13$
Đáp án: C

Câu 3: Trong $\\triangle ABC$ có $\\widehat{A} = 60^\\circ, \\widehat{B} = 50^\\circ$. Số đo $\\widehat{C}$ bằng:
A. $60^\\circ$
*B. $70^\\circ$
C. $80^\\circ$
D. $90^\\circ$`;

  const handleDownloadWordTextTemplate = async () => {
    try {
      await downloadSampleQuizDocx();
      onNotify?.('Đã tải file Word mẫu chuẩn (Mau_De_Trac_Nghiem_Word.docx) có sẵn công thức toán & đáp án gạch chân!');
    } catch {
      const blob = new Blob(['\uFEFF' + SAMPLE_WORD_TEMPLATE], {
        type: 'text/plain;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Mau_De_Trac_Nghiem_Word.txt';
      a.click();
      URL.revokeObjectURL(url);
      onNotify?.('Đã tải file mẫu văn bản Word/Text!');
    }
  };

  const handleImportDocxIntoEditor = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingQuiz) return;
    try {
      const parsed = await parseDocxFile(file, 20);
      if (parsed.quizQuestions.length === 0) {
        onNotify?.(
          'Không tìm thấy câu trắc nghiệm A/B/C/D trong file Word này. Thầy hãy tải "File mẫu Word (.docx)" để xem định dạng nhé!'
        );
        return;
      }
      const existingNonEmpty = editingQuiz.questions.filter((q) => q.question.trim().length > 0);
      setEditingQuiz({
        ...editingQuiz,
        questions: [...existingNonEmpty, ...parsed.quizQuestions],
      });
      const extras: string[] = [];
      if (parsed.equationCount > 0) extras.push(`${parsed.equationCount} công thức toán`);
      if (parsed.extractedImageCount > 0) extras.push(`${parsed.extractedImageCount} hình vẽ`);
      onNotify?.(
        `Đã nhập ${parsed.quizQuestions.length} câu từ file Word${extras.length ? ` (${extras.join(', ')})` : ''}!`
      );
    } catch {
      onNotify?.('Không thể đọc file Word. Vui lòng chọn đúng file Microsoft Word định dạng .docx!');
    } finally {
      if (docxInputRef.current) docxInputRef.current.value = '';
    }
  };

  const handleQuickUploadDocxFromLibrary = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseDocxFile(file, 20);
      if (parsed.quizQuestions.length === 0) {
        onNotify?.(
          'File Word chưa có câu trắc nghiệm A/B/C/D hợp lệ. Thầy bấm "Mẫu Word (.docx)" để xem mẫu chuẩn nhé!'
        );
        return;
      }
      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const detectedGrade = detectQuestionSetForClassName(activeClassName);
      setEditingQuiz({
        id: `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanName || `Bộ đề nhập từ Word (${parsed.quizQuestions.length} câu)`,
        gradeKey: detectedGrade,
        questions: parsed.quizQuestions,
        updatedAt: Date.now(),
      });
      setViewMode('editor');
      const extras: string[] = [];
      if (parsed.equationCount > 0) extras.push(`${parsed.equationCount} công thức toán`);
      if (parsed.extractedImageCount > 0) extras.push(`${parsed.extractedImageCount} hình vẽ`);
      onNotify?.(
        `Đã tải lên ${parsed.quizQuestions.length} câu từ Word${extras.length ? ` (${extras.join(', ')})` : ''}! Kiểm tra rồi bấm "Lưu bộ đề".`
      );
    } catch {
      onNotify?.('Không thể đọc file Word. Vui lòng lưu dưới định dạng .docx (Word 2007 trở lên)!');
    } finally {
      if (libraryDocxInputRef.current) libraryDocxInputRef.current.value = '';
    }
  };

  // --- POST-GAME GRADEBOOK & REWARD INTEGRATION ---
  const sortedStandings = [...players].sort(
    (a, b) => b.score - a.score || b.correctCount - a.correctCount
  );

  const handlePushConvertedGradesToScoreboard = (mode: 'byAccuracy' | 'top3Bonus') => {
    if (!onBatchAwardStudentGrades || !activeQuiz || sortedStandings.length === 0) return;
    const totalQ = Math.max(1, activeQuiz.questions.length);
    const classSet = new Map(students.map((s) => [s.toLowerCase(), s]));
    const batch: { studentName: string; grade: number }[] = [];

    if (mode === 'byAccuracy') {
      sortedStandings.forEach((p) => {
        const matchedClassStudent = classSet.get(p.name.trim().toLowerCase());
        if (!matchedClassStudent) return;
        const grade10 = Math.round(((p.correctCount / totalQ) * 10) * 2) / 2; // round to nearest 0.5
        batch.push({ studentName: matchedClassStudent, grade: grade10 });
      });
    } else {
      sortedStandings.slice(0, 3).forEach((p, idx) => {
        const matchedClassStudent = classSet.get(p.name.trim().toLowerCase());
        if (!matchedClassStudent) return;
        const grade = idx === 0 ? 10 : 9;
        batch.push({ studentName: matchedClassStudent, grade });
      });
    }

    if (batch.length > 0) {
      onBatchAwardStudentGrades(batch);
      setGradesPushedDone(true);
      onNotify?.(`Đã ghi điểm vào Sổ điểm ${selectedMonthLabel} cho ${batch.length} học sinh!`);
    } else {
      onNotify?.('Không tìm thấy tên học sinh khớp với danh sách lớp hiện tại để ghi điểm.');
    }
  };

  const handleExportQuizResultsExcel = async () => {
    if (!activeQuiz || sortedStandings.length === 0) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const totalQ = activeQuiz.questions.length;
    const rows = [
      [`KẾT QUẢ ĐẤU TRƯỜNG TRẮC NGHIỆM: ${activeQuiz.title.toUpperCase()}`],
      [`Lớp: ${activeClassName || 'Tự do'} · Mã phòng: ${roomPin}`],
      [],
      ['Hạng', 'Họ và tên học sinh', 'Số câu đúng', 'Tổng số câu', 'Điểm quy đổi (Hệ 10)', 'Tổng điểm Kahoot'],
      ...sortedStandings.map((p, idx) => [
        idx + 1,
        p.name,
        p.correctCount,
        totalQ,
        Math.round(((p.correctCount / Math.max(1, totalQ)) * 10) * 10) / 10,
        p.score,
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 8 }, { wch: 28 }, { wch: 14 }, { wch: 14 }, { wch: 22 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Ket_Qua_Kahoot');
    XLSX.writeFile(wb, `Ket_Qua_Kahoot_${(activeClassName || 'Lop').replace(/\s+/g, '_')}.xlsx`);
  };

  // ============================================================================
  // RENDER 1: LIVE KAHOOT GAME STAGE (LOBBY / QUESTION / REVEAL / PODIUM)
  // ============================================================================
  if (viewMode === 'live' && activeQuiz) {
    const joinUrl = roomPin
      ? `${window.location.origin}${window.location.pathname}?quiz=${roomPin}`
      : '';
    const currentQ = activeQuiz.questions[questionIdx];
    const currentQImage = currentQ?.imageRef
      ? exerciseImageStorage.resolveImageRef(currentQ.imageRef)
      : null;
    const answeredCount = players.filter((p) => Boolean(p.answersByQuestion[questionIdx])).length;

    return (
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col gap-3">
        {/* Live Top Status Bar */}
        <div className="px-4 py-2.5 rounded-2xl bg-slate-900 border border-indigo-500/40 text-white flex flex-wrap items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="px-3 py-1 rounded-xl bg-amber-400 text-slate-950 font-display font-black text-sm tracking-wider">
              PIN: {roomPin || '...'}
            </span>
            <span className="font-display font-black text-sm sm:text-base truncate max-w-md">
              {activeQuiz.title}
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">
              {hostNetStatus === 'connected'
                ? `● Trực tuyến (${brokerLabel})`
                : '● Đang kết nối phòng...'}
            </span>
            {phase === 'lobby' && hostNetStatus === 'connected' && (
              <button
                type="button"
                onClick={() => {
                  const nextIdx = (brokerIndex + 1) % QUIZ_WSS_BROKERS.length;
                  onNotify?.(`Đang chuyển sang máy chủ ${QUIZ_WSS_BROKERS[nextIdx].name}...`);
                  void startLiveHostSession(activeQuiz, nextIdx);
                }}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold flex items-center gap-1 cursor-pointer"
                aria-label="Đổi máy chủ kết nối dự phòng (bao gồm Port 443 vượt tường lửa)"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Đổi máy chủ</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {onOpenStudentSimulator && roomPin && (
              <button
                type="button"
                onClick={() => onOpenStudentSimulator(roomPin)}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                title="Mở thử giao diện điện thoại Học sinh để kiểm tra nhanh"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Thử màn hình HS</span>
              </button>
            )}
            <button
              type="button"
              onClick={closeLiveSession}
              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Kết thúc phòng</span>
            </button>
          </div>
        </div>

        {/* PHASE A: QR CODE & PIN LOBBY */}
        {phase === 'lobby' && (
          <div className="rounded-[28px] bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 border-2 border-indigo-500/50 p-5 sm:p-7 text-white shadow-2xl flex flex-col lg:flex-row items-center gap-6">
            {/* Left: Giant Scannable QR Code + PIN Card */}
            <div className="w-full lg:w-[360px] shrink-0 rounded-3xl bg-white text-slate-950 p-5 shadow-2xl flex flex-col items-center text-center gap-3">
              <span className="px-3 py-1 rounded-full bg-indigo-600 text-white font-display font-black text-xs uppercase tracking-wider">
                📱 Quét mã QR bằng Camera / Zalo
              </span>

              {qrDataUrl ? (
                <div
                  onClick={() => setIsQrZoomed(true)}
                  className="p-2 rounded-2xl border-2 border-slate-200 cursor-zoom-in hover:border-indigo-500 transition-colors"
                  title="Bấm để phóng to mã QR toàn màn hình"
                >
                  <img src={qrDataUrl} alt="QR Join Quiz" className="w-60 h-60 sm:w-64 sm:h-64 object-contain" />
                </div>
              ) : (
                <div className="w-60 h-60 flex items-center justify-center text-sm font-bold text-slate-400">
                  Đang tạo mã QR...
                </div>
              )}

              <div className="w-full py-2.5 px-4 rounded-2xl bg-slate-950 text-white">
                <span className="text-[11px] font-bold uppercase text-slate-400 block">
                  Mã PIN Phòng Thi
                </span>
                <span className="text-4xl sm:text-5xl font-display font-black tracking-widest text-amber-400 tabular-nums">
                  {roomPin ? `${roomPin.slice(0, 3)} ${roomPin.slice(3)}` : '------'}
                </span>
              </div>

              <div className="flex items-center gap-2 w-full">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(joinUrl);
                    onNotify?.('Đã sao chép đường link tham gia gửi cho học sinh!');
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Sao chép link</span>
                </button>
                <a
                  href={joinUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="py-2 px-3 rounded-xl bg-indigo-100 hover:bg-indigo-200 text-indigo-900 text-xs font-bold flex items-center gap-1"
                  title="Mở thêm 1 tab đóng vai học sinh"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Tab mới</span>
                </a>
              </div>
            </div>

            {/* Right: Waiting Players Grid & Start Button */}
            <div className="flex-1 w-full flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-display font-black flex items-center gap-2.5">
                    <Users className="w-7 h-7 text-emerald-400" />
                    <span>Đã vào phòng: {players.length} học sinh</span>
                  </h2>
                  <p className="text-xs sm:text-sm text-indigo-200 font-medium mt-0.5">
                    Bộ đề gồm <strong>{activeQuiz.questions.length} câu trắc nghiệm</strong> · Học sinh không cần tài khoản hay cài đặt app!
                  </p>
                </div>

                {students.length > 0 && (
                  <label className="px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!allowCustomName}
                      onChange={(e) => {
                        const nextAllow = !e.target.checked;
                        setAllowCustomName(nextAllow);
                        allowCustomNameRef.current = nextAllow;
                        broadcastRoomState('lobby', 0, playersRef.current, nextAllow);
                      }}
                      className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                    />
                    <span>Bắt buộc chọn đúng tên {activeClassName}</span>
                  </label>
                )}
              </div>

              {/* Quick Time-Per-Question Control right in QR Lobby (no need to close room!) */}
              <div className="rounded-2xl bg-white/5 border border-white/10 px-3.5 py-2.5 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    <span className="font-display font-black text-amber-300 flex items-center gap-1 mr-1">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Thời gian chung:</span>
                    </span>
                    {[15, 20, 30, 45, 60, 90, 120, 180].map((sec) => {
                      const allMatch =
                        activeQuiz.questions.length > 0 &&
                        activeQuiz.questions.every((q) => q.timeLimit === sec);
                      const preset = QUIZ_TIME_PRESETS.find((p) => p.seconds === sec);
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => applyLiveLobbyTimeLimit('all', sec)}
                          className={`px-2 py-1 rounded-lg font-bold text-[11px] cursor-pointer border ${
                            allMatch
                              ? 'bg-amber-400 text-slate-950 border-amber-300 font-black shadow-xs'
                              : 'bg-slate-900/80 hover:bg-indigo-600/70 text-slate-200 border-white/15'
                          }`}
                        >
                          {preset?.shortLabel || `${sec}s`}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsLobbyTimingOpen((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer shrink-0 ${
                      isLobbyTimingOpen
                        ? 'bg-indigo-600 text-white border-indigo-400'
                        : 'bg-white/10 hover:bg-white/20 text-indigo-200 border-white/15'
                    }`}
                  >
                    {isLobbyTimingOpen
                      ? 'Thu gọn từng câu ▲'
                      : `Chỉnh riêng từng câu (${formatQuizDurationLabel(
                          activeQuiz.questions.reduce((acc, q) => acc + (q.timeLimit || 20), 0)
                        )}) ▾`}
                  </button>
                </div>

                {isLobbyTimingOpen && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-1.5 border-t border-white/10 max-h-36 overflow-y-auto pr-1">
                    {activeQuiz.questions.map((q, idx) => (
                      <label
                        key={q.id}
                        className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900/90 border border-white/10 text-xs"
                      >
                        <span className="font-display font-black text-amber-300 shrink-0">
                          Câu {idx + 1}
                        </span>
                        <select
                          value={QUIZ_TIME_PRESET_VALUES.has(q.timeLimit) ? String(q.timeLimit) : 'custom'}
                          onChange={(e) => {
                            if (e.target.value === 'custom') return;
                            applyLiveLobbyTimeLimit(idx, Number(e.target.value));
                          }}
                          className="bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-0.5 text-[11px] font-bold text-white cursor-pointer outline-none"
                        >
                          {QUIZ_TIME_PRESETS.map((p) => (
                            <option key={p.seconds} value={String(p.seconds)}>
                              {p.label}
                            </option>
                          ))}
                          {!QUIZ_TIME_PRESET_VALUES.has(q.timeLimit) && (
                            <option value="custom">{formatQuizDurationLabel(q.timeLimit)}</option>
                          )}
                        </select>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Joined Student Badges */}
              <div className="min-h-[210px] max-h-[42vh] overflow-y-auto rounded-2xl bg-black/30 border border-white/10 p-4">
                {players.length === 0 ? (
                  <div className="h-44 flex flex-col items-center justify-center text-center gap-2 text-indigo-200/80">
                    <Volume2 className="w-9 h-9 text-amber-400 animate-pulse" />
                    <p className="font-display font-bold text-base">
                      Đang chờ học sinh đầu tiên quét mã QR trên màn chiếu...
                    </p>
                    <p className="text-xs text-slate-400">
                      Mẹo: Thầy có thể lấy điện thoại quét mã QR bên trái hoặc bấm &ldquo;Tab mới&rdquo; để thử ngay!
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2.5">
                    {players.map((p) => (
                      <div
                        key={p.id}
                        className="px-3.5 py-2 rounded-2xl bg-indigo-600/80 border border-indigo-300/40 text-white font-display font-black text-sm flex items-center gap-2 shadow-md animate-in zoom-in-95 duration-150"
                      >
                        <span className="text-lg">{p.avatar}</span>
                        <span>{p.name}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const filtered = players.filter((x) => x.id !== p.id);
                            setPlayers(filtered);
                            playersRef.current = filtered;
                            broadcastRoomState('lobby', 0, filtered);
                          }}
                          className="text-indigo-200 hover:text-rose-300 ml-1 cursor-pointer"
                          title="Xóa người chơi này khỏi phòng"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={players.length === 0}
                onClick={() => triggerStartQuestion(0)}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 hover:from-amber-300 hover:to-orange-400 disabled:opacity-40 text-slate-950 font-display font-black text-xl sm:text-2xl flex items-center justify-center gap-3 shadow-xl cursor-pointer active:scale-[0.99]"
              >
                <Play className="w-7 h-7 fill-current" />
                <span>BẮT ĐẦU THỬ THÁCH ({players.length} HỌC SINH)</span>
              </button>
            </div>
          </div>
        )}

        {/* PHASE B: 3..2..1 COUNTDOWN */}
        {phase === 'countdown' && currentQ && (
          <div className="rounded-[28px] bg-gradient-to-b from-indigo-950 to-slate-950 border-2 border-amber-400/60 py-20 px-6 text-center text-white flex flex-col items-center justify-center gap-4 shadow-2xl">
            <span className="px-4 py-1.5 rounded-full bg-amber-400 text-slate-950 font-display font-black text-sm uppercase">
              Câu hỏi {questionIdx + 1} / {activeQuiz.questions.length}
              {currentQ.pointsMultiplier === 2 ? ' · ⚡ NHÂN ĐÔI ĐIỂM X2!' : ''}
            </span>
            <div className="w-36 h-36 rounded-full bg-amber-400 text-slate-950 font-display font-black text-7xl flex items-center justify-center shadow-2xl animate-bounce">
              {countdownVal}
            </div>
            <h2 className="text-2xl sm:text-4xl font-display font-black max-w-3xl mt-2">
              <MathText text={currentQ.question} />
            </h2>
          </div>
        )}

        {/* PHASE C & D: ACTIVE QUESTION & ANSWER DISTRIBUTION REVEAL */}
        {(phase === 'question' || phase === 'reveal') && currentQ && (
          <div className="rounded-[28px] bg-gradient-to-b from-slate-950 via-indigo-950/90 to-slate-950 border-2 border-indigo-500/50 p-5 sm:p-7 text-white flex flex-col gap-5 shadow-2xl">
            {/* Question Header Stats */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="px-3.5 py-1 rounded-xl bg-indigo-600 text-white font-display font-black text-sm">
                  Câu {questionIdx + 1} / {activeQuiz.questions.length}
                </span>
                {currentQ.pointsMultiplier === 2 && (
                  <span className="px-3 py-1 rounded-xl bg-amber-400 text-slate-950 font-display font-black text-xs uppercase animate-pulse">
                    ⚡ x2 Điểm (2000đ)
                  </span>
                )}
              </div>

              {phase === 'question' ? (
                <div className="flex items-center gap-3">
                  <div className="px-4 py-1.5 rounded-2xl bg-slate-900 border border-slate-700 font-display font-black text-base flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-400" />
                    <span>
                      Đã trả lời: <strong className="text-emerald-400">{answeredCount}</strong>/{players.length}
                    </span>
                  </div>

                  <div
                    className={`min-w-16 px-3 h-14 rounded-2xl font-display font-black text-2xl flex items-center justify-center tabular-nums shadow-lg ${
                      questionTimeLeft <= 5
                        ? 'bg-rose-600 text-white animate-pulse'
                        : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {formatQuizClock(questionTimeLeft, false)}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleExtendActiveQuestionTime(15)}
                    className="px-3 py-2 rounded-xl bg-emerald-600/80 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer shadow-xs"
                    title="Cộng thêm 15 giây cho câu hiện tại (đồng bộ sang cả điện thoại học sinh)"
                  >
                    +15s
                  </button>

                  <button
                    type="button"
                    onClick={forceEndQuestionNow}
                    className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-black cursor-pointer"
                  >
                    Chốt đáp án sớm
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={advanceFromReveal}
                  className="px-6 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-black text-sm sm:text-base flex items-center gap-2 shadow-lg cursor-pointer"
                >
                  <span>
                    {questionIdx >= activeQuiz.questions.length - 1
                      ? '🏆 Vinh danh Chung cuộc (Space)'
                      : '📊 Xem Bảng xếp hạng (Space)'}
                  </span>
                  <ArrowRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Question Prompt + Optional White-Backed Diagram */}
            <div className="p-5 rounded-3xl bg-slate-900/90 border border-slate-800 text-center flex flex-col items-center gap-4">
              <h2 className="text-2xl sm:text-4xl font-display font-black leading-snug">
                <MathText text={currentQ.question} />
              </h2>

              {currentQImage && (
                <div
                  onClick={() => setZoomedDiagramUrl(currentQImage)}
                  className="rounded-2xl bg-white p-3 max-w-2xl w-full flex items-center justify-center cursor-zoom-in shadow-inner"
                  title="Nhấn để phóng to hình minh họa"
                >
                  <img
                    src={currentQImage}
                    alt="Hình câu hỏi"
                    className="max-h-[30vh] object-contain"
                  />
                </div>
              )}
            </div>

            {/* REVEAL BAR CHART (Shown when phase === 'reveal') */}
            {phase === 'reveal' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 max-w-3xl mx-auto w-full">
                {currentQ.options.map((_, idx) => {
                  const style = KAHOOT_OPTION_STYLES[idx] || KAHOOT_OPTION_STYLES[0];
                  const votes = players.filter(
                    (p) => p.answersByQuestion[questionIdx]?.choiceIndex === idx
                  ).length;
                  const maxVotes = Math.max(1, players.length);
                  const heightPct = Math.max(12, Math.round((votes / maxVotes) * 100));
                  const isCorrect = idx === currentQ.correctIndex;

                  return (
                    <div key={idx} className="flex flex-col items-center gap-1.5">
                      <span className="font-display font-black text-base flex items-center gap-1">
                        {isCorrect && <Check className="w-5 h-5 text-emerald-400 stroke-[3]" />}
                        <span>{votes} HS</span>
                      </span>
                      <div className="w-full h-24 rounded-xl bg-slate-900/80 border border-slate-800 flex items-end p-1.5">
                        <div
                          style={{
                            height: `${heightPct}%`,
                            backgroundColor: style.barColor,
                          }}
                          className={`w-full rounded-lg transition-all duration-500 ${
                            isCorrect ? 'ring-2 ring-white' : 'opacity-45'
                          }`}
                        />
                      </div>
                      <span className="text-xs font-black">
                        {style.shape} Đáp án {style.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 2x2 Iconic Kahoot Answer Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {currentQ.options.map((optText, idx) => {
                const style = KAHOOT_OPTION_STYLES[idx] || KAHOOT_OPTION_STYLES[0];
                const isCorrect = idx === currentQ.correctIndex;
                const dimmedInReveal = phase === 'reveal' && !isCorrect;

                return (
                  <div
                    key={idx}
                    className={`${style.bg} border-b-4 ${style.border} rounded-2xl p-4 sm:p-5 text-white flex items-center gap-4 shadow-xl transition-all ${
                      dimmedInReveal ? 'opacity-30 scale-[0.98]' : ''
                    } ${phase === 'reveal' && isCorrect ? 'ring-4 ring-emerald-300 scale-[1.01]' : ''}`}
                  >
                    <span className="w-12 h-12 rounded-xl bg-black/20 flex items-center justify-center text-2xl sm:text-3xl font-black shrink-0">
                      {style.shape}
                    </span>
                    <span className="text-lg sm:text-2xl font-display font-black leading-snug flex-1 text-left">
                      <MathText text={optText} />
                    </span>
                    {phase === 'reveal' && isCorrect && (
                      <span className="px-3 py-1 rounded-full bg-white text-emerald-800 font-display font-black text-xs uppercase shrink-0">
                        ✓ ĐÚNG
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* PHASE E: LIVE INTER-ROUND LEADERBOARD (ALL STUDENTS VISIBLE ON PROJECTOR) */}
        {phase === 'leaderboard' && (() => {
          const totalPlayers = sortedStandings.length;
          const correctLastRound = players.filter(
            (p) => p.answersByQuestion[questionIdx]?.isCorrect
          ).length;
          const searchNorm = leaderboardSearch.trim().toLowerCase();
          const top3 = sortedStandings.slice(0, 3);
          const rest = sortedStandings.slice(3);
          const filteredAll = searchNorm
            ? sortedStandings
                .map((p, idx) => ({ p, rank: idx + 1 }))
                .filter(({ p }) => p.name.toLowerCase().includes(searchNorm))
            : null;
          const gridColsClass =
            totalPlayers >= 25
              ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2'
              : totalPlayers >= 13
                ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'
                : 'grid-cols-1 sm:grid-cols-2 gap-2.5';
          const compactDensity = totalPlayers >= 25;

          return (
            <div className="rounded-[28px] bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-950 border-2 border-amber-400/60 p-4 sm:p-6 text-white flex flex-col gap-4 shadow-2xl">
              {/* Header + Live Stats + Next Question Button */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-black uppercase tracking-wider">
                    <span className="text-amber-400">
                      SAU CÂU {questionIdx + 1} / {activeQuiz.questions.length}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-500/25 text-indigo-200 border border-indigo-400/30">
                      {totalPlayers} học sinh
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                      Đúng câu vừa rồi: {correctLastRound}/{totalPlayers} HS
                    </span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-display font-black flex items-center gap-2 mt-0.5">
                    <Trophy className="w-7 h-7 text-amber-400 shrink-0" />
                    <span>BẢNG XẾP HẠNG TOÀN LỚP</span>
                  </h2>
                </div>

                <div className="flex items-center flex-wrap gap-2">
                  {totalPlayers >= 10 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={leaderboardSearch}
                        onChange={(e) => setLeaderboardSearch(e.target.value)}
                        placeholder="Tìm tên HS..."
                        className="w-36 sm:w-44 pl-8 pr-7 py-2 rounded-xl bg-slate-900/90 border border-slate-700 focus:border-amber-400 text-xs font-bold text-white outline-none"
                      />
                      {leaderboardSearch && (
                        <button
                          type="button"
                          onClick={() => setLeaderboardSearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs font-black cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setLeaderboardSearch('');
                      triggerStartQuestion(questionIdx + 1);
                    }}
                    className="px-5 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-black text-sm sm:text-base flex items-center gap-2 shadow-xl cursor-pointer"
                  >
                    <span>Câu tiếp theo ({questionIdx + 2}/{activeQuiz.questions.length})</span>
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {filteredAll ? (
                /* Filtered Search View */
                <div className={`grid ${gridColsClass} w-full`}>
                  {filteredAll.length === 0 ? (
                    <div className="col-span-full py-6 text-center text-sm text-slate-400 font-bold">
                      Không tìm thấy học sinh nào khớp với &ldquo;{leaderboardSearch}&rdquo;
                    </div>
                  ) : (
                    filteredAll.map(({ p, rank }) => (
                      <div
                        key={p.id}
                        className={`px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-2 ${
                          rank === 1
                            ? 'bg-amber-400 text-slate-950 border-white font-black'
                            : rank === 2
                              ? 'bg-slate-200 text-slate-950 border-slate-100 font-bold'
                              : rank === 3
                                ? 'bg-amber-700/85 text-white border-amber-400 font-bold'
                                : 'bg-slate-900/90 text-white border-indigo-400/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-7 text-center font-display font-black text-sm shrink-0">
                            {rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`}
                          </span>
                          <span className="text-lg shrink-0">{p.avatar}</span>
                          <span className="font-display font-black text-sm truncate">{p.name}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.lastDelta > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-black">
                              +{p.lastDelta}
                            </span>
                          )}
                          <span className="font-display font-black text-base tabular-nums">
                            {p.score}đ
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <>
                  {/* Top 3 Horizontal Spotlight Row (saves vertical height so ALL 40+ students fit cleanly!) */}
                  {top3.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 w-full">
                      {top3.map((p, idx) => (
                        <div
                          key={p.id}
                          className={`px-4 py-3 rounded-2xl border-2 flex items-center justify-between gap-2.5 shadow-lg ${
                            idx === 0
                              ? 'bg-gradient-to-r from-amber-400 via-amber-400 to-orange-400 text-slate-950 border-white'
                              : idx === 1
                                ? 'bg-slate-200 text-slate-950 border-white/80'
                                : 'bg-gradient-to-r from-amber-800/90 to-amber-700/85 text-white border-amber-400/80'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-2xl shrink-0">
                              {idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'}
                            </span>
                            <span className="text-2xl shrink-0">{p.avatar}</span>
                            <div className="min-w-0">
                              <div className="font-display font-black text-sm sm:text-base truncate leading-tight">
                                {p.name}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] font-bold opacity-85 mt-0.5">
                                <span>
                                  Đúng {p.correctCount}/{questionIdx + 1}
                                </span>
                                {p.streak >= 2 && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-orange-600 text-white text-[10px] font-black inline-flex items-center gap-0.5">
                                    <Flame className="w-2.5 h-2.5" />
                                    {p.streak}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="font-display font-black text-lg sm:text-xl tabular-nums leading-none">
                              {p.score}đ
                            </div>
                            {p.lastDelta > 0 && (
                              <span
                                className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-black ${
                                  idx <= 1
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-emerald-500/25 text-emerald-200'
                                }`}
                              >
                                +{p.lastDelta}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* ALL Remaining Students (#4 .. #N) in Auto-Scaling Multi-Column Grid */}
                  {rest.length > 0 && (
                    <div className={`grid ${gridColsClass} w-full`}>
                      {rest.map((p, idx) => {
                        const rank = idx + 4;
                        const answeredRightLast = p.answersByQuestion[questionIdx]?.isCorrect;
                        return (
                          <div
                            key={p.id}
                            className={`${
                              compactDensity ? 'px-2.5 py-1.5 rounded-xl' : 'px-3.5 py-2.5 rounded-2xl'
                            } border flex items-center justify-between gap-2 transition-colors ${
                              answeredRightLast
                                ? 'bg-slate-900/95 border-emerald-500/35 text-white'
                                : 'bg-slate-900/75 border-slate-800 text-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`${
                                  compactDensity ? 'w-6 text-xs' : 'w-7 text-sm'
                                } text-center font-display font-black text-indigo-300 shrink-0 tabular-nums`}
                              >
                                #{rank}
                              </span>
                              <span className={compactDensity ? 'text-base shrink-0' : 'text-lg shrink-0'}>
                                {p.avatar}
                              </span>
                              <div className="min-w-0">
                                <div
                                  className={`font-display font-bold truncate leading-tight ${
                                    compactDensity ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                                  }`}
                                >
                                  {p.name}
                                </div>
                                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-semibold">
                                  <span>
                                    {p.correctCount}/{questionIdx + 1} câu
                                  </span>
                                  {p.streak >= 2 && (
                                    <span className="text-orange-400 font-black inline-flex items-center gap-0.5">
                                      <Flame className="w-2.5 h-2.5" />
                                      {p.streak}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {p.lastDelta > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black tabular-nums">
                                  +{p.lastDelta}
                                </span>
                              )}
                              <span
                                className={`font-display font-black text-amber-300 tabular-nums ${
                                  compactDensity ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                                }`}
                              >
                                {p.score}đ
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })()}

        {/* PHASE F: GRAND FINALE PODIUM + 1-CLICK SCOREBOARD SYNC */}
        {phase === 'podium' && (
          <div className="rounded-[28px] bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-900 border-2 border-amber-400 p-6 sm:p-8 text-white flex flex-col gap-6 shadow-2xl">
            <div className="text-center">
              <span className="px-4 py-1 rounded-full bg-amber-400 text-slate-950 font-display font-black text-xs uppercase tracking-wider">
                🏆 BỤC VINH QUANG CHUNG CUỘC
              </span>
              <h2 className="text-3xl sm:text-5xl font-display font-black mt-2 text-amber-300">
                {activeQuiz.title}
              </h2>
            </div>

            {/* Top 3 Podium */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end max-w-4xl mx-auto w-full pt-2">
              {/* #2 Silver */}
              {sortedStandings[1] ? (
                <div className="order-2 sm:order-1 rounded-3xl bg-slate-800/90 border-2 border-slate-300 p-5 text-center flex flex-col items-center gap-1.5">
                  <span className="text-4xl">🥈</span>
                  <span className="text-3xl">{sortedStandings[1].avatar}</span>
                  <h3 className="text-xl font-display font-black truncate max-w-full">
                    {sortedStandings[1].name}
                  </h3>
                  <span className="text-2xl font-display font-black text-emerald-400">
                    {sortedStandings[1].score}đ
                  </span>
                  <span className="text-xs text-slate-300 font-bold">
                    Đúng {sortedStandings[1].correctCount}/{activeQuiz.questions.length} câu
                  </span>
                </div>
              ) : (
                <div className="hidden sm:block order-1" />
              )}

              {/* #1 Gold */}
              {sortedStandings[0] && (
                <div className="order-1 sm:order-2 rounded-3xl bg-gradient-to-b from-amber-400 via-amber-500 to-orange-500 text-slate-950 border-4 border-white p-6 text-center flex flex-col items-center gap-2 shadow-2xl sm:-translate-y-3">
                  <span className="text-5xl">👑</span>
                  <span className="text-4xl">{sortedStandings[0].avatar}</span>
                  <h3 className="text-2xl sm:text-3xl font-display font-black truncate max-w-full">
                    {sortedStandings[0].name}
                  </h3>
                  <span className="px-4 py-1 rounded-xl bg-slate-950 text-amber-300 text-2xl font-display font-black">
                    {sortedStandings[0].score}đ
                  </span>
                  <span className="text-xs font-black">
                    Đúng {sortedStandings[0].correctCount}/{activeQuiz.questions.length} câu
                  </span>
                </div>
              )}

              {/* #3 Bronze */}
              {sortedStandings[2] ? (
                <div className="order-3 rounded-3xl bg-amber-950/80 border-2 border-amber-500 p-5 text-center flex flex-col items-center gap-1.5">
                  <span className="text-4xl">🥉</span>
                  <span className="text-3xl">{sortedStandings[2].avatar}</span>
                  <h3 className="text-xl font-display font-black truncate max-w-full">
                    {sortedStandings[2].name}
                  </h3>
                  <span className="text-2xl font-display font-black text-amber-300">
                    {sortedStandings[2].score}đ
                  </span>
                  <span className="text-xs text-amber-200/80 font-bold">
                    Đúng {sortedStandings[2].correctCount}/{activeQuiz.questions.length} câu
                  </span>
                </div>
              ) : (
                <div className="hidden sm:block order-3" />
              )}
            </div>

            {/* 1-Click Classroom Scoreboard & Reward Spin Sync Bar */}
            <div className="p-4 rounded-2xl bg-slate-900/95 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm font-bold">
                <span className="text-emerald-400 font-black block">
                  🎯 Liên kết Sổ điểm {activeClassName || 'lớp'} ({selectedMonthLabel}):
                </span>
                <span className="text-slate-300 text-xs">
                  Tự động ghi điểm miệng hoặc cấp lượt Quay Thưởng cho các học sinh vừa thi!
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onBatchAwardStudentGrades && (
                  <>
                    <button
                      type="button"
                      disabled={gradesPushedDone}
                      onClick={() => handlePushConvertedGradesToScoreboard('top3Bonus')}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-display font-black flex items-center gap-1.5 cursor-pointer"
                    >
                      <Award className="w-4 h-4" />
                      <span>Thưởng điểm Top 3 (10 · 9 · 9đ)</span>
                    </button>

                    <button
                      type="button"
                      disabled={gradesPushedDone}
                      onClick={() => handlePushConvertedGradesToScoreboard('byAccuracy')}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white text-xs font-display font-black flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>Quy đổi % câu đúng ra điểm 10 cả lớp</span>
                    </button>
                  </>
                )}

                {onGrantTopSpins && (
                  <button
                    type="button"
                    disabled={spinsGrantedDone}
                    onClick={() => {
                      const bonusMap: Record<string, number> = {};
                      if (sortedStandings[0]) bonusMap[sortedStandings[0].name] = 3;
                      if (sortedStandings[1]) bonusMap[sortedStandings[1].name] = 2;
                      if (sortedStandings[2]) bonusMap[sortedStandings[2].name] = 1;
                      onGrantTopSpins(bonusMap);
                      setSpinsGrantedDone(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 text-xs font-display font-black flex items-center gap-1.5 cursor-pointer"
                  >
                    <Gift className="w-4 h-4" />
                    <span>+ Lượt Quay Thưởng Top 3 (3·2·1)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExportQuizResultsExcel}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Xuất Excel</span>
                </button>
              </div>
            </div>

            {/* Complete Unclipped Full-Class Standings Board (ALL students visible on projector!) */}
            {sortedStandings.length > 0 && (() => {
              const totalQ = Math.max(1, activeQuiz.questions.length);
              const searchNorm = leaderboardSearch.trim().toLowerCase();
              const visibleAll = sortedStandings
                .map((p, idx) => ({ p, rank: idx + 1 }))
                .filter(({ p }) => !searchNorm || p.name.toLowerCase().includes(searchNorm));
              const compactGrid = sortedStandings.length >= 25;
              const colsClass =
                sortedStandings.length >= 25
                  ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2'
                  : sortedStandings.length >= 13
                    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'
                    : 'grid-cols-1 sm:grid-cols-2 gap-2.5';

              return (
                <div className="rounded-2xl bg-black/25 border border-white/10 p-3.5 sm:p-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-amber-400" />
                      <h3 className="font-display font-black text-sm sm:text-base uppercase tracking-wide text-amber-300">
                        BẢNG XẾP HẠNG ĐẦY ĐỦ TOÀN LỚP ({sortedStandings.length} HỌC SINH)
                      </h3>
                    </div>

                    {sortedStandings.length >= 10 && (
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={leaderboardSearch}
                          onChange={(e) => setLeaderboardSearch(e.target.value)}
                          placeholder="Tìm nhanh học sinh..."
                          className="w-40 sm:w-48 pl-8 pr-7 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700 focus:border-amber-400 text-xs font-bold text-white outline-none"
                        />
                        {leaderboardSearch && (
                          <button
                            type="button"
                            onClick={() => setLeaderboardSearch('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs font-black cursor-pointer"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={`grid ${colsClass}`}>
                    {visibleAll.length === 0 ? (
                      <div className="col-span-full py-5 text-center text-xs text-slate-400 font-bold">
                        Không tìm thấy học sinh nào khớp với &ldquo;{leaderboardSearch}&rdquo;
                      </div>
                    ) : (
                      visibleAll.map(({ p, rank }) => {
                        const grade10 = Math.round(((p.correctCount / totalQ) * 10) * 2) / 2;
                        return (
                          <div
                            key={p.id}
                            className={`${
                              compactGrid ? 'px-2.5 py-2 rounded-xl' : 'px-3.5 py-2.5 rounded-xl'
                            } border flex items-center justify-between gap-2 ${
                              rank === 1
                                ? 'bg-amber-400/20 border-amber-400/70 text-amber-100'
                                : rank === 2
                                  ? 'bg-slate-200/15 border-slate-300/60 text-white'
                                  : rank === 3
                                    ? 'bg-amber-700/30 border-amber-500/60 text-amber-100'
                                    : 'bg-slate-900/85 border-slate-800 text-slate-100'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`${
                                  compactGrid ? 'w-6 text-xs' : 'w-7 text-sm'
                                } text-center font-display font-black shrink-0 tabular-nums ${
                                  rank <= 3 ? '' : 'text-indigo-300'
                                }`}
                              >
                                {rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`}
                              </span>
                              <span className={compactGrid ? 'text-base shrink-0' : 'text-lg shrink-0'}>
                                {p.avatar}
                              </span>
                              <div className="min-w-0">
                                <div
                                  className={`font-display font-bold truncate leading-tight ${
                                    compactGrid ? 'text-xs sm:text-sm' : 'text-sm'
                                  }`}
                                >
                                  {p.name}
                                </div>
                                <div className="text-[10px] text-slate-300/85 font-semibold tabular-nums">
                                  Đúng {p.correctCount}/{totalQ} câu · Hệ 10:{' '}
                                  <strong className="text-emerald-300">{grade10}đ</strong>
                                </div>
                              </div>
                            </div>

                            <span
                              className={`font-display font-black text-amber-300 shrink-0 tabular-nums ${
                                compactGrid ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                              }`}
                            >
                              {p.score}đ
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Fullscreen QR Zoom Modal */}
        {isQrZoomed && qrDataUrl && (
          <div
            onClick={() => setIsQrZoomed(false)}
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="rounded-3xl bg-white text-slate-950 p-6 sm:p-8 flex flex-col items-center gap-4 shadow-2xl max-w-lg w-full text-center"
            >
              <span className="px-4 py-1 rounded-full bg-indigo-600 text-white font-display font-black text-sm uppercase">
                Quét mã QR để vào phòng thi
              </span>
              <img src={qrDataUrl} alt="QR Zoomed" className="w-80 h-80 sm:w-96 sm:h-96 object-contain" />
              <div className="text-4xl font-display font-black tracking-widest text-indigo-700">
                PIN: {roomPin}
              </div>
              <button
                type="button"
                onClick={() => setIsQrZoomed(false)}
                className="px-6 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-sm cursor-pointer"
              >
                Thu nhỏ
              </button>
            </div>
          </div>
        )}

        {/* Diagram Zoom Lightbox */}
        {zoomedDiagramUrl && (
          <div
            onClick={() => setZoomedDiagramUrl(null)}
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div className="bg-white rounded-3xl p-4 max-w-5xl max-h-[90vh] overflow-auto">
              <img src={zoomedDiagramUrl} alt="Phóng to đề" className="max-w-full max-h-[82vh] object-contain" />
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // RENDER 2: KAHOOT QUIZ BUILDER / EDITOR
  // ============================================================================
  if (viewMode === 'editor' && editingQuiz) {
    return (
      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-3 flex flex-col gap-4">
        {/* Top Editor Header */}
        <div
          className={`p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 ${
            isLightMode ? 'deck-surface-light' : 'deck-surface-dark'
          }`}
        >
          <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
            <input
              type="text"
              value={editingQuiz.title}
              onChange={(e) => setEditingQuiz({ ...editingQuiz, title: e.target.value })}
              placeholder="Tên bộ câu hỏi trắc nghiệm..."
              className={`flex-1 px-3.5 py-2 rounded-xl border font-display font-black text-sm sm:text-base outline-none ${
                isLightMode
                  ? 'bg-white border-slate-300 text-light-ink'
                  : 'bg-dark-canvas border-slate-700 text-dark-ink'
              }`}
            />

            <select
              value={editingQuiz.gradeKey}
              onChange={(e) =>
                setEditingQuiz({
                  ...editingQuiz,
                  gradeKey: e.target.value as QuestionSetKey,
                })
              }
              className={`px-3 py-2 rounded-xl border font-display font-black text-xs sm:text-sm cursor-pointer outline-none ${
                isLightMode
                  ? 'bg-white border-slate-300 text-primary'
                  : 'bg-dark-canvas border-slate-700 text-amber-300'
              }`}
            >
              {(Object.keys(QUESTION_SET_LABELS) as QuestionSetKey[]).map((k) => (
                <option key={k} value={k}>
                  {QUESTION_SET_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                docxInputRef.current?.click();
              }}
              aria-label="Nhập trực tiếp file Word (.docx) giữ công thức toán, hình vẽ và đáp án"
              className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Nhập file Word (.docx)</span>
            </button>

            <button
              type="button"
              onClick={() => setIsWordImportOpen((v) => !v)}
              className="px-3 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-400 border border-indigo-500/30 text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Dán nhanh chữ</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadWordTextTemplate}
              aria-label="Tải file mẫu Microsoft Word (.docx)"
              className="px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Mẫu Word</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadQuizExcelTemplate}
              aria-label="Tải file Excel mẫu chuẩn 8 cột"
              className="px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-500 border border-amber-500/40 text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Mẫu Excel</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                excelInputRef.current?.click();
              }}
              aria-label="Nhập câu hỏi từ file Excel"
              className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-500 border border-emerald-500/30 text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Nhập Excel</span>
            </button>
          </div>
        </div>

        {/* Full-bleed 100% Opaque Sticky Action & Collapsible Math Bar (zero overlap / zero bleed-through) */}
        <div
          className={`md:sticky md:top-[56px] z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2 border-b transition-colors ${
            isLightMode
              ? 'bg-light-canvas border-slate-200 shadow-xs'
              : 'bg-dark-canvas border-slate-800/90 shadow-[0_8px_20px_-8px_rgba(0,0,0,0.85)]'
          }`}
        >
          <MathToolbar
            isLightMode={isLightMode}
            defaultExpanded={false}
            compact
            rightActions={
              <>
                <span
                  className={`text-[11px] font-semibold hidden lg:inline mr-1 ${
                    isLightMode ? 'text-slate-600' : 'text-slate-400'
                  }`}
                >
                  Nhấn vào câu hỏi hoặc đáp án để sửa
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingQuiz(null);
                    setViewMode('library');
                  }}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                    isLightMode
                      ? 'bg-white border-slate-300 text-light-ink hover:bg-slate-100'
                      : 'bg-dark-elevated border-slate-700 text-dark-ink hover:bg-slate-700'
                  }`}
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditedQuiz}
                  className="px-3.5 py-1.5 rounded-xl bg-secondary hover:bg-emerald-600 text-on-secondary font-display font-black text-xs sm:text-sm flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Lưu bộ đề ({editingQuiz.questions.length} câu)</span>
                </button>
              </>
            }
          />
        </div>

        {/* Fast Word / Text Importer Drawer */}
        {isWordImportOpen && (
          <div
            className={`p-4 rounded-2xl border-2 border-indigo-500 flex flex-col gap-3 ${
              isLightMode ? 'bg-indigo-50/70 text-slate-900' : 'bg-slate-900 text-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase text-indigo-400">
                ⚡ Dán đề trắc nghiệm từ Word (Đặt dấu * trước đáp án đúng hoặc dòng &ldquo;Đáp án: B&rdquo;)
              </span>
              <button
                type="button"
                onClick={() => setIsWordImportOpen(false)}
                className="text-xs font-bold opacity-75 hover:opacity-100 cursor-pointer"
              >
                Đóng
              </button>
            </div>
            <textarea
              rows={7}
              value={wordRawText}
              onChange={(e) => setWordRawText(e.target.value)}
              placeholder={`Ví dụ:\nCâu 1: Kết quả phép tính 15 + 25 là?\nA. 30\n*B. 40\nC. 35\nD. 45\n\nCâu 2: Nước sôi ở bao nhiêu độ C?\nA. 80°C\nB. 90°C\nC. 100°C\nD. 120°C\nĐáp án: C`}
              className={`w-full p-3.5 rounded-xl border text-xs sm:text-sm font-mono outline-none ${
                isLightMode
                  ? 'bg-white border-slate-300 text-slate-900'
                  : 'bg-slate-950 border-slate-700 text-white'
              }`}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleDownloadWordTextTemplate}
                  className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-500 border border-amber-500/30 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải file mẫu Word (.docx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWordRawText(SAMPLE_WORD_TEMPLATE)}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer border border-indigo-400/30"
                >
                  Điền thử đề mẫu
                </button>
              </div>
              <button
                type="button"
                onClick={handleImportWordQuestions}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-display font-black text-xs cursor-pointer"
              >
                ⚡ Tách câu hỏi tự động
              </button>
            </div>
          </div>
        )}

        {/* Bulk Per-Question Time Bar (Apply to all questions in 1 click or customize individually below) */}
        {(() => {
          const totalQuizSec = editingQuiz.questions.reduce(
            (sum, q) => sum + (q.timeLimit || 20),
            0
          );
          const applyBulkTimeToAll = (sec: number) => {
            const cleanSec = Math.max(5, Math.min(600, Math.round(sec)));
            setEditingQuiz({
              ...editingQuiz,
              questions: editingQuiz.questions.map((item) => ({ ...item, timeLimit: cleanSec })),
            });
            setCustomTimeQuestionIds({});
            setBulkTimeInput(String(cleanSec));
            onNotify?.(
              `⏱ Đã đặt thời gian tất cả ${editingQuiz.questions.length} câu thành ${formatQuizDurationLabel(cleanSec)}!`
            );
          };

          return (
            <div
              className={`px-4 py-2.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2.5 ${
                isLightMode
                  ? 'bg-white border-slate-200 text-light-ink shadow-xs'
                  : 'bg-dark-surface border-slate-800 text-dark-ink'
              }`}
            >
              <div className="flex items-center flex-wrap gap-1.5 text-xs">
                <span className="font-display font-black flex items-center gap-1.5 mr-1 text-indigo-400">
                  <Clock className="w-4 h-4" />
                  <span>Đặt thời gian chung ({editingQuiz.questions.length} câu):</span>
                </span>
                {[10, 15, 20, 30, 45, 60, 90, 120, 180, 300].map((sec) => {
                  const allMatch =
                    editingQuiz.questions.length > 0 &&
                    editingQuiz.questions.every((q) => q.timeLimit === sec);
                  const preset = QUIZ_TIME_PRESETS.find((p) => p.seconds === sec);
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => applyBulkTimeToAll(sec)}
                      className={`px-2 py-1 rounded-lg font-bold text-[11px] border cursor-pointer ${
                        allMatch
                          ? 'bg-amber-400 text-slate-950 border-amber-500 font-black shadow-xs'
                          : isLightMode
                            ? 'bg-slate-50 hover:bg-indigo-50 border-slate-300 text-slate-700'
                            : 'bg-dark-canvas hover:bg-slate-800 border-slate-700 text-slate-200'
                      }`}
                    >
                      {preset?.shortLabel || `${sec}s`}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center flex-wrap gap-2 text-xs">
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={5}
                    max={600}
                    value={bulkTimeInput}
                    onChange={(e) => setBulkTimeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const parsed = parseInt(bulkTimeInput, 10);
                        if (Number.isFinite(parsed) && parsed >= 5) {
                          applyBulkTimeToAll(parsed);
                        }
                      }
                    }}
                    className={`w-16 px-2 py-1 rounded-lg border text-xs font-bold text-center outline-none tabular-nums ${
                      isLightMode
                        ? 'bg-slate-50 border-slate-300 text-slate-900'
                        : 'bg-dark-canvas border-slate-700 text-white'
                    }`}
                    aria-label="Nhập số giây tùy chỉnh cho tất cả câu"
                  />
                  <span className="text-[11px] font-bold opacity-75">giây</span>
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = parseInt(bulkTimeInput, 10);
                      if (!Number.isFinite(parsed) || parsed < 5) {
                        onNotify?.('Vui lòng nhập số giây từ 5 đến 600 (tối đa 10 phút)!');
                        return;
                      }
                      applyBulkTimeToAll(parsed);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-black text-[11px] cursor-pointer"
                  >
                    Áp dụng hết
                  </button>
                </div>

                <span
                  className={`px-2.5 py-1 rounded-lg font-display font-black text-[11px] ${
                    isLightMode
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/50'
                  }`}
                >
                  Tổng đề: ~{formatQuizDurationLabel(totalQuizSec)}
                </span>
              </div>
            </div>
          );
        })()}

        {/* Question Cards List */}
        <div className="flex flex-col gap-3.5">
          {editingQuiz.questions.map((q, qIndex) => {
            const attachedImg = q.imageRef
              ? exerciseImageStorage.resolveImageRef(q.imageRef)
              : null;

            return (
              <div
                key={q.id}
                className={`scroll-mt-36 p-4 sm:p-5 rounded-2xl border flex flex-col gap-3 ${
                  isLightMode ? 'bg-white border-slate-200 shadow-xs' : 'bg-dark-surface border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-display font-black text-xs">
                    CÂU {qIndex + 1}
                  </span>

                  <div className="flex items-center flex-wrap gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Clock className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <select
                        value={
                          customTimeQuestionIds[q.id] || !QUIZ_TIME_PRESET_VALUES.has(q.timeLimit)
                            ? 'custom'
                            : String(q.timeLimit)
                        }
                        onChange={(e) => {
                          if (e.target.value === 'custom') {
                            setCustomTimeQuestionIds((prev) => ({ ...prev, [q.id]: true }));
                            return;
                          }
                          const sec = Number(e.target.value);
                          setCustomTimeQuestionIds((prev) => {
                            if (!prev[q.id]) return prev;
                            const next = { ...prev };
                            delete next[q.id];
                            return next;
                          });
                          setEditingQuiz({
                            ...editingQuiz,
                            questions: editingQuiz.questions.map((item, i) =>
                              i === qIndex ? { ...item, timeLimit: sec } : item
                            ),
                          });
                        }}
                        className={`px-2 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                          isLightMode ? 'bg-slate-50 border-slate-300' : 'bg-dark-canvas border-slate-700'
                        }`}
                        aria-label={`Thời gian cho câu ${qIndex + 1}`}
                      >
                        {QUIZ_TIME_PRESETS.map((p) => (
                          <option key={p.seconds} value={String(p.seconds)}>
                            {p.label}
                          </option>
                        ))}
                        <option value="custom">Tùy chỉnh (giây)...</option>
                      </select>

                      {(customTimeQuestionIds[q.id] || !QUIZ_TIME_PRESET_VALUES.has(q.timeLimit)) && (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={5}
                            max={600}
                            value={q.timeLimit > 0 ? q.timeLimit : ''}
                            onChange={(e) => {
                              const str = e.target.value;
                              const parsed = str === '' ? 0 : parseInt(str, 10);
                              const sec = Number.isFinite(parsed)
                                ? Math.max(0, Math.min(600, parsed))
                                : 0;
                              setEditingQuiz({
                                ...editingQuiz,
                                questions: editingQuiz.questions.map((item, i) =>
                                  i === qIndex ? { ...item, timeLimit: sec } : item
                                ),
                              });
                            }}
                            onBlur={() => {
                              const clamped = Math.max(5, Math.min(600, q.timeLimit || 20));
                              if (clamped !== q.timeLimit) {
                                setEditingQuiz({
                                  ...editingQuiz,
                                  questions: editingQuiz.questions.map((item, i) =>
                                    i === qIndex ? { ...item, timeLimit: clamped } : item
                                  ),
                                });
                              }
                            }}
                            placeholder="giây"
                            className={`w-16 px-2 py-1 rounded-lg border text-xs font-black text-center outline-none tabular-nums ${
                              isLightMode
                                ? 'bg-white border-indigo-400 text-indigo-900'
                                : 'bg-slate-950 border-indigo-500 text-amber-300'
                            }`}
                            aria-label={`Nhập số giây tùy chỉnh cho câu ${qIndex + 1}`}
                          />
                          <span className="text-[11px] font-bold opacity-75">giây</span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setEditingQuiz({
                          ...editingQuiz,
                          questions: editingQuiz.questions.map((item, i) =>
                            i === qIndex
                              ? { ...item, pointsMultiplier: item.pointsMultiplier === 2 ? 1 : 2 }
                              : item
                          ),
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg border text-xs font-black cursor-pointer ${
                        q.pointsMultiplier === 2
                          ? 'bg-amber-400 text-slate-950 border-amber-500'
                          : isLightMode
                            ? 'bg-slate-50 border-slate-300 text-slate-600'
                            : 'bg-dark-canvas border-slate-700 text-slate-300'
                      }`}
                    >
                      {q.pointsMultiplier === 2 ? '⚡ x2 Điểm' : '1x Chuẩn'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAttachingQuestionIdx(qIndex);
                        questionImageInputRef.current?.click();
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer ${
                        isLightMode
                          ? 'border-indigo-300 text-indigo-700 hover:bg-indigo-50'
                          : 'border-indigo-500/40 text-indigo-300 hover:bg-indigo-950/40'
                      }`}
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{attachedImg ? 'Đổi ảnh' : 'Chèn ảnh'}</span>
                    </button>

                    {editingQuiz.questions.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingQuiz({
                            ...editingQuiz,
                            questions: editingQuiz.questions.filter((_, i) => i !== qIndex),
                          })
                        }
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                        title="Xóa câu hỏi này"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Question Prompt (WYSIWYG KaTeX display -> click to edit multi-line) */}
                <MathEditableField
                  variant="question"
                  value={q.question}
                  onChange={(nextVal) =>
                    setEditingQuiz({
                      ...editingQuiz,
                      questions: editingQuiz.questions.map((item, i) =>
                        i === qIndex ? { ...item, question: nextVal } : item
                      ),
                    })
                  }
                  placeholder="Nhập nội dung câu hỏi trắc nghiệm (dùng Bàn phím Toán học ở trên để chèn phân số, căn, góc...)"
                  isLightMode={isLightMode}
                />

                {attachedImg && (
                  <div className="relative w-44 h-28 rounded-xl bg-white border border-slate-300 p-1.5 flex items-center justify-center">
                    <img src={attachedImg} alt="Hình câu hỏi" className="max-h-full max-w-full object-contain" />
                    <button
                      type="button"
                      onClick={() =>
                        setEditingQuiz({
                          ...editingQuiz,
                          questions: editingQuiz.questions.map((item, i) =>
                            i === qIndex ? { ...item, imageRef: undefined } : item
                          ),
                        })
                      }
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 text-white text-xs font-black flex items-center justify-center cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                )}

                {/* 4 Kahoot Answer Inputs (WYSIWYG KaTeX display -> click to edit, zero text clipping) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[0, 1, 2, 3].map((optIdx) => {
                    const st = KAHOOT_OPTION_STYLES[optIdx];
                    const isRight = q.correctIndex === optIdx;
                    return (
                      <div
                        key={optIdx}
                        className={`p-2.5 rounded-xl border-2 flex items-start gap-2 ${
                          isRight
                            ? 'border-emerald-500 bg-emerald-500/10'
                            : isLightMode
                              ? 'border-slate-200 bg-slate-50/60'
                              : 'border-slate-800 bg-dark-canvas/70'
                        }`}
                      >
                        <span
                          style={{ backgroundColor: st.barColor }}
                          className="w-8 h-8 rounded-lg text-white flex items-center justify-center font-black text-sm shrink-0 mt-0.5"
                        >
                          {st.shape}
                        </span>
                        <MathEditableField
                          variant="option"
                          value={q.options[optIdx] || ''}
                          onChange={(nextVal) => {
                            const nextOpts = [...q.options];
                            while (nextOpts.length < 4) nextOpts.push('');
                            nextOpts[optIdx] = nextVal;
                            setEditingQuiz({
                              ...editingQuiz,
                              questions: editingQuiz.questions.map((item, i) =>
                                i === qIndex ? { ...item, options: nextOpts } : item
                              ),
                            });
                          }}
                          placeholder={`Đáp án ${st.label}${optIdx >= 2 ? ' (tùy chọn)' : ''}`}
                          isLightMode={isLightMode}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setEditingQuiz({
                              ...editingQuiz,
                              questions: editingQuiz.questions.map((item, i) =>
                                i === qIndex ? { ...item, correctIndex: optIdx } : item
                              ),
                            })
                          }
                          className={`px-2 py-1 rounded-lg text-[11px] font-black cursor-pointer shrink-0 mt-0.5 ${
                            isRight
                              ? 'bg-emerald-500 text-slate-950'
                              : isLightMode
                                ? 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                                : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                          }`}
                          aria-label="Đánh dấu đây là đáp án đúng"
                        >
                          {isRight ? '✓ Đúng' : 'Chọn đúng'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() =>
              setEditingQuiz({
                ...editingQuiz,
                questions: [
                  ...editingQuiz.questions,
                  {
                    id: `qq_${Date.now()}_${editingQuiz.questions.length + 1}`,
                    question: '',
                    options: ['', '', '', ''],
                    correctIndex: 0,
                    timeLimit:
                      editingQuiz.questions[editingQuiz.questions.length - 1]?.timeLimit || 20,
                    pointsMultiplier: 1,
                  },
                ],
              })
            }
            className="py-3.5 rounded-2xl border-2 border-dashed border-indigo-400/60 hover:bg-indigo-500/10 font-display font-black text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-5 h-5" />
            <span>+ THÊM CÂU HỎI MỚI</span>
          </button>
        </div>

        <input
          ref={excelInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={handleImportExcelQuiz}
        />
        <input
          ref={docxInputRef}
          type="file"
          accept=".docx"
          className="hidden"
          onChange={handleImportDocxIntoEditor}
        />
        <input
          ref={questionImageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f && attachingQuestionIdx !== null && editingQuiz) {
              const compressed = await compressExerciseImage(f, 1100, 0.78);
              const imgId = `quizimg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              exerciseImageStorage.saveImageData(imgId, compressed);
              setEditingQuiz({
                ...editingQuiz,
                questions: editingQuiz.questions.map((item, idx) =>
                  idx === attachingQuestionIdx ? { ...item, imageRef: imgId } : item
                ),
              });
            }
            setAttachingQuestionIdx(null);
            if (questionImageInputRef.current) questionImageInputRef.current.value = '';
          }}
        />
      </div>
    );
  }

  // ============================================================================
  // RENDER 3: QUIZ LIBRARY DASHBOARD
  // ============================================================================
  const visibleSets = quizSets.filter(
    (s) => gradeFilter === 'all' || s.gradeKey === gradeFilter
  );

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col gap-4">
      {/* Top Action Deck */}
      <div
        className={`px-4 py-3 rounded-2xl flex flex-wrap items-center justify-between gap-3 ${
          isLightMode ? 'deck-surface-light' : 'deck-surface-dark'
        }`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-3 py-1 rounded-xl bg-amber-400 text-slate-950 font-display font-black text-xs sm:text-sm flex items-center gap-1.5">
            <Zap className="w-4 h-4" />
            <span>ĐẤU TRƯỜNG KAHOOT QR</span>
          </span>

          <div className="flex items-center gap-1 flex-wrap text-xs">
            <button
              type="button"
              onClick={() => setGradeFilter('all')}
              className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                gradeFilter === 'all'
                  ? 'bg-primary text-on-primary'
                  : isLightMode
                    ? 'text-light-muted hover:bg-slate-200/70'
                    : 'text-dark-muted hover:bg-dark-elevated'
              }`}
            >
              Tất cả ({quizSets.length})
            </button>
            {(Object.keys(QUESTION_SET_LABELS) as QuestionSetKey[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setGradeFilter(k)}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  gradeFilter === k
                    ? 'bg-primary text-on-primary'
                    : isLightMode
                      ? 'text-light-muted hover:bg-slate-200/70'
                      : 'text-dark-muted hover:bg-dark-elevated'
                }`}
              >
                {QUESTION_SET_LABELS[k]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              libraryDocxInputRef.current?.click();
            }}
            aria-label="Chèn trực tiếp đề từ file Word (.docx) — tự giữ công thức toán, hình vẽ và đáp án gạch chân/màu đỏ"
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-display font-black flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Tải lên Word (.docx)</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadWordTextTemplate}
            aria-label="Tải file mẫu Microsoft Word (.docx) có sẵn công thức toán và đáp án gạch chân"
            className={`px-3 py-2 rounded-xl border text-xs font-black flex items-center gap-1.5 cursor-pointer ${
              isLightMode
                ? 'bg-sky-50 border-sky-300 text-sky-900 hover:bg-sky-100'
                : 'bg-sky-500/15 border-sky-500/40 text-sky-300 hover:bg-sky-500/25'
            }`}
          >
            <Download className="w-4 h-4" />
            <span>Mẫu Word</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadQuizExcelTemplate}
            aria-label="Tải file Excel mẫu có sẵn hướng dẫn để nhập câu hỏi rồi tải lên"
            className={`px-3 py-2 rounded-xl border text-xs font-black flex items-center gap-1.5 cursor-pointer ${
              isLightMode
                ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
            }`}
          >
            <Download className="w-4 h-4" />
            <span>Mẫu Excel</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              libraryExcelInputRef.current?.click();
            }}
            aria-label="Tải lên file Excel đề trắc nghiệm để tạo nhanh bộ đề mới"
            className={`px-3 py-2 rounded-xl border text-xs font-black flex items-center gap-1.5 cursor-pointer ${
              isLightMode
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Tải lên Excel</span>
          </button>

          {onOpenStudentSimulator && (
            <button
              type="button"
              onClick={() => onOpenStudentSimulator('')}
              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                isLightMode
                  ? 'bg-white border-slate-300 text-light-ink hover:bg-slate-100'
                  : 'bg-dark-elevated border-slate-700 text-dark-ink hover:bg-slate-800'
              }`}
            >
              <Smartphone className="w-4 h-4 text-indigo-400" />
              <span>Nhập PIN (HS)</span>
            </button>
          )}

          <button
            type="button"
            onClick={startCreateNewQuiz}
            className="px-4 py-2 rounded-xl bg-secondary hover:bg-emerald-600 text-on-secondary font-display font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Tạo bộ đề mới</span>
          </button>

          <input
            ref={libraryExcelInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={handleQuickUploadExcelFromLibrary}
          />
          <input
            ref={libraryDocxInputRef}
            type="file"
            accept=".docx"
            className="hidden"
            onChange={handleQuickUploadDocxFromLibrary}
          />
        </div>
      </div>

      {/* Quiz Set Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visibleSets.map((qs) => (
          <div
            key={qs.id}
            className={`p-5 rounded-3xl border-2 flex flex-col justify-between gap-4 transition-all ${
              isLightMode
                ? 'bg-white border-slate-200 hover:border-indigo-400 shadow-sm'
                : 'bg-dark-surface border-slate-800 hover:border-indigo-500/60 shadow-lg'
            }`}
          >
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 font-display font-black text-xs">
                  {QUESTION_SET_LABELS[qs.gradeKey]} · {qs.questions.length} câu hỏi · ⏱{' '}
                  {formatQuizDurationLabel(
                    qs.questions.reduce((acc, q) => acc + (q.timeLimit || 20), 0)
                  )}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingQuiz(JSON.parse(JSON.stringify(qs)) as QuizSet);
                      setViewMode('editor');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-500/15 cursor-pointer"
                    title="Chỉnh sửa bộ đề"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  {quizSets.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Xóa bộ đề "${qs.title}"?`)) {
                          persistQuizSets(quizSets.filter((x) => x.id !== qs.id));
                        }
                      }}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                      title="Xóa bộ đề"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <h3 className="text-lg sm:text-xl font-display font-black leading-snug">
                {qs.title}
              </h3>

              <p className={`text-xs line-clamp-2 ${isLightMode ? 'text-light-muted' : 'text-dark-muted'}`}>
                <MathText
                  text={qs.questions
                    .slice(0, 2)
                    .map((q, i) => `Câu ${i + 1}: ${q.question}`)
                    .join(' · ')}
                />
              </p>
            </div>

            <button
              type="button"
              onClick={() => startLiveHostSession(qs)}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-display font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-md cursor-pointer active:scale-[0.99]"
            >
              <ZoomIn className="w-4 h-4 hidden" />
              <Play className="w-4 h-4 fill-current" />
              <span>MỞ PHÒNG QR · CHO LỚP THI NGAY</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
