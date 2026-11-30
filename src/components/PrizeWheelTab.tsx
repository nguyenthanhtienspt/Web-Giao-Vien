import React, { useState, useEffect, useRef, useMemo } from 'react';
import confetti from 'canvas-confetti';
import {
  Gift,
  Play,
  RotateCcw,
  Sparkles,
  Plus,
  Minus,
  Trash2,
  Edit3,
  Check,
  X,
  Eye,
  Shuffle,
  Maximize2,
  Minimize2,
  History,
  GraduationCap,
  CheckSquare,
  Square,
  FileSpreadsheet,
  Trophy,
} from 'lucide-react';
import { PrizeItem, PrizeHistoryEntry } from '../types';
import { soundManager } from '../services/sound';
import {
  parsePrizeLines,
  formatPrizesToLines,
} from '../services/classroomStateStorage';

interface PrizeWheelTabProps {
  isLightMode: boolean;
  isActive?: boolean;
  activeClassName?: string;
  selectedMonthLabel?: string;
  students: string[];
  prizes: PrizeItem[];
  onUpdatePrizes: (next: PrizeItem[]) => void;
  prizeHistory: PrizeHistoryEntry[];
  onUpdateHistory: (next: PrizeHistoryEntry[]) => void;
  studentSpins?: Record<string, number>;
  onUpdateStudentSpin?: (studentName: string, nextCount: number) => void;
  onGoToLeaderboard?: () => void;
  targetStudent: string;
  onChangeTargetStudent: (name: string) => void;
  onAwardStudentGrade?: (studentName: string, grade: number) => void;
  onNotify?: (msg: string) => void;
}

const PRIZE_SLICE_COLORS = [
  '#4338CA', // Royal Cobalt
  '#047857', // Jade Emerald
  '#D97706', // Rich Gold
  '#BE123C', // Crimson Rose
  '#7C3AED', // Amethyst
  '#0E7490', // Deep Cyan
  '#C2410C', // Burnt Orange
  '#A21CAF', // Royal Fuchsia
];

const BOX_GRADIENTS = [
  { bg: 'from-amber-400 to-orange-500', border: 'border-amber-200', text: 'text-slate-950' },
  { bg: 'from-indigo-600 to-purple-700', border: 'border-indigo-300', text: 'text-white' },
  { bg: 'from-emerald-500 to-teal-700', border: 'border-emerald-200', text: 'text-white' },
  { bg: 'from-rose-500 to-pink-700', border: 'border-rose-200', text: 'text-white' },
  { bg: 'from-cyan-500 to-blue-700', border: 'border-cyan-200', text: 'text-white' },
  { bg: 'from-fuchsia-600 to-purple-800', border: 'border-fuchsia-300', text: 'text-white' },
];

const PRESET_PRIVILEGE_PRIZES = [
  'Điểm 10 miệng xuất sắc 🌟',
  'Điểm 9 khuyến khích ⭐',
  'Miễn 1 lần kiểm tra bài cũ 🛡️',
  'Được chọn bạn trả lời tiếp 🤝',
  'Thêm 1 lượt quay nữa 🔄',
  'Tràng pháo tay toàn lớp 👏',
];

const PRESET_PHYSICAL_PRIZES = [
  'Bút bi Thiên Long 🖊️ | 5',
  'Quyển vở ô ly mới 📓 | 3',
  'Kẹo ngọt ngào 🍬 | 10',
  'Sticker khen thưởng ⭐ | 10',
  'Thước kẻ học tập 📏 | 4',
  'Tràng pháo tay khích lệ 👏',
];

export const PrizeWheelTab: React.FC<PrizeWheelTabProps> = ({
  isLightMode,
  isActive = true,
  activeClassName,
  selectedMonthLabel = 'Tháng này',
  students,
  prizes,
  onUpdatePrizes,
  prizeHistory,
  onUpdateHistory,
  studentSpins = {},
  onUpdateStudentSpin,
  onGoToLeaderboard,
  targetStudent,
  onChangeTargetStudent,
  onAwardStudentGrade,
  onNotify,
}) => {
  const [rewardGameMode, setRewardGameMode] = useState<'wheel' | 'boxes'>('wheel');
  const [isFullscreenStage, setIsFullscreenStage] = useState<boolean>(false);
  const [isEditorModalOpen, setIsEditorModalOpen] = useState<boolean>(false);
  const [editorText, setEditorText] = useState<string>('');
  const [quickNewPrizeName, setQuickNewPrizeName] = useState<string>('');
  const [quickNewPrizeQty, setQuickNewPrizeQty] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Wheel states
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [spinState, setSpinState] = useState<'ready' | 'spinning' | 'finished'>('ready');
  const [pointingPrizeName, setPointingPrizeName] = useState<string>('');
  const angleRef = useRef<number>(0);
  const pointerKickRef = useRef<number>(0);
  const animRef = useRef<number | null>(null);
  const lastSliceIdxRef = useRef<number>(-1);

  // Lucky Boxes states
  const [shuffledBoxes, setShuffledBoxes] = useState<PrizeItem[]>([]);
  const [shakingBoxIdx, setShakingBoxIdx] = useState<number | null>(null);
  const [openedBoxIndices, setOpenedBoxIndices] = useState<number[]>([]);
  const [peekedAllBoxes, setPeekedAllBoxes] = useState<boolean>(false);
  const [isBoxAnimating, setIsBoxAnimating] = useState<boolean>(false);

  // Won Prize Celebration Modal
  const [wonResult, setWonResult] = useState<{
    prize: PrizeItem;
    remainingAfterWin: number | null;
    studentName: string;
    spinsRemainingForStudent: number | null;
    nextStudentInQueue: string;
    bonusAwarded: boolean;
  } | null>(null);

  // Confirmed spin queue from Monthly Leaderboard
  const queuedSpinEntries = useMemo(() => {
    const entries = Object.entries(studentSpins)
      .filter(([, cnt]) => typeof cnt === 'number' && cnt > 0)
      .map(([name, cnt]) => ({ name, spins: Math.round(cnt) }));
    return entries;
  }, [studentSpins]);

  const totalRemainingSpins = useMemo(
    () => queuedSpinEntries.reduce((acc, item) => acc + item.spins, 0),
    [queuedSpinEntries]
  );

  const targetStudentSpins = targetStudent ? studentSpins[targetStudent] ?? 0 : 0;

  const closeWonModalAndAdvance = () => {
    if (!wonResult) return;
    const { spinsRemainingForStudent, nextStudentInQueue } = wonResult;
    setWonResult(null);
    if (spinsRemainingForStudent === 0) {
      if (nextStudentInQueue) {
        onChangeTargetStudent(nextStudentInQueue);
        onNotify?.(`Chuyển sang lượt quay thưởng của ${nextStudentInQueue}!`);
      } else {
        onChangeTargetStudent('');
        onNotify?.('🎉 Đã hoàn thành toàn bộ lượt quay thưởng đã xác nhận!');
      }
    }
  };

  // Active available prizes (enabled and not out of stock)
  const availablePrizes = useMemo(
    () => prizes.filter((p) => p.enabled && (p.quantity === null || p.quantity > 0)),
    [prizes]
  );

  // Build shuffled boxes whenever availablePrizes changes and no box is currently open
  const rebuildLuckyBoxes = (pool = availablePrizes) => {
    if (pool.length === 0) {
      setShuffledBoxes([]);
      setOpenedBoxIndices([]);
      setPeekedAllBoxes(false);
      return;
    }
    const targetCount = Math.min(12, Math.max(6, pool.length));
    const expanded: PrizeItem[] = [];
    for (let i = 0; i < targetCount; i++) {
      expanded.push(pool[i % pool.length]);
    }
    for (let i = expanded.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [expanded[i], expanded[j]] = [expanded[j], expanded[i]];
    }
    setShuffledBoxes(expanded);
    setOpenedBoxIndices([]);
    setPeekedAllBoxes(false);
    setShakingBoxIdx(null);
  };

  useEffect(() => {
    if (openedBoxIndices.length === 0 && !isBoxAnimating) {
      rebuildLuckyBoxes(availablePrizes);
    }
  }, [availablePrizes]);

  useEffect(() => {
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, []);

  const toggleStageFullscreen = () => {
    if (!isFullscreenStage) {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      setIsFullscreenStage(true);
    } else {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      setIsFullscreenStage(false);
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) setIsFullscreenStage(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const launchPrizeFireworks = () => {
    soundManager.playFireworksSound();
    confetti({
      particleCount: 100,
      spread: 85,
      origin: { y: 0.58 },
      colors: ['#F59E0B', '#10B981', '#4338CA', '#EC4899', '#06B6D4', '#FFFFFF'],
    });
  };

  // Deduct inventory if limited + deduct student spin count + record winner history
  const finalizePrizeWin = (wonPrize: PrizeItem) => {
    let remainingAfter: number | null = wonPrize.quantity;
    if (wonPrize.quantity !== null) {
      remainingAfter = Math.max(0, wonPrize.quantity - 1);
      const updatedList = prizes.map((p) =>
        p.id === wonPrize.id ? { ...p, quantity: remainingAfter } : p
      );
      onUpdatePrizes(updatedList);
    }

    let spinsLeftForStudent: number | null = null;
    let nextQueuedName = '';

    if (targetStudent && (studentSpins[targetStudent] || 0) > 0) {
      const nextCount = Math.max(0, (studentSpins[targetStudent] || 0) - 1);
      spinsLeftForStudent = nextCount;
      onUpdateStudentSpin?.(targetStudent, nextCount);
      if (nextCount === 0) {
        const nextEntry = queuedSpinEntries.find(
          (e) => e.name !== targetStudent && e.spins > 0
        );
        if (nextEntry) nextQueuedName = nextEntry.name;
      }
    }

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')} · ${String(now.getDate()).padStart(2, '0')}/${String(
      now.getMonth() + 1
    ).padStart(2, '0')}`;

    const entry: PrizeHistoryEntry = {
      id: `win_${Date.now()}`,
      prizeName: wonPrize.name,
      studentName: targetStudent || undefined,
      className: activeClassName || undefined,
      timestamp: timeStr,
    };
    onUpdateHistory([entry, ...prizeHistory]);

    soundManager.playWinner();
    launchPrizeFireworks();

    setWonResult({
      prize: wonPrize,
      remainingAfterWin: remainingAfter,
      studentName: targetStudent,
      spinsRemainingForStudent: spinsLeftForStudent,
      nextStudentInQueue: nextQueuedName,
      bonusAwarded: false,
    });
  };

  // =========================================================================
  // CANVAS PRIZE WHEEL RENDERER & PHYSICS
  // =========================================================================
  const getPointedIndex = (angle: number, count: number): number => {
    if (count === 0) return 0;
    const sliceArc = (Math.PI * 2) / count;
    let rel = (-Math.PI / 2 - angle) % (Math.PI * 2);
    if (rel < 0) rel += Math.PI * 2;
    return Math.floor(rel / sliceArc) % count;
  };

  const drawPrizeWheel = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - 28;

    ctx.clearRect(0, 0, size, size);

    const n = availablePrizes.length;
    if (n === 0) return;

    // Outer Luxury Gold & Obsidian Bezel
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 14, 0, Math.PI * 2);
    ctx.fillStyle = '#090d16';
    ctx.shadowColor = 'rgba(245, 158, 11, 0.38)';
    ctx.shadowBlur = 24;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#f59e0b';
    ctx.stroke();
    ctx.restore();

    const sliceArc = (Math.PI * 2) / n;

    availablePrizes.forEach((prize, i) => {
      const startAngle = angleRef.current + i * sliceArc;
      const endAngle = startAngle + sliceArc;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, startAngle, endAngle);
      ctx.closePath();
      ctx.fillStyle = PRIZE_SLICE_COLORS[i % PRIZE_SLICE_COLORS.length];
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.stroke();

      // Label text along slice
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(startAngle + sliceArc / 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffffff';
      const fontSize = n > 12 ? 12 : n > 8 ? 14 : 16;
      ctx.font = `800 ${fontSize}px Lexend, Plus Jakarta Sans, sans-serif`;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
      ctx.shadowBlur = 4;

      const qtySuffix = prize.quantity !== null ? ` (x${prize.quantity})` : '';
      const rawText = `${prize.name}${qtySuffix}`;
      const maxLen = n > 10 ? 18 : 22;
      const displayLabel =
        rawText.length > maxLen ? rawText.slice(0, maxLen - 1) + '…' : rawText;

      ctx.fillText(displayLabel, radius - 18, fontSize / 3);
      ctx.restore();

      // Studio light pegs around rim
      const px = cx + Math.cos(startAngle) * (radius + 7);
      const py = cy + Math.sin(startAngle) * (radius + 7);
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#ffffff';
      ctx.fill();
    });

    // Center Gold Hub
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, Math.PI * 2);
    const hubGrad = ctx.createRadialGradient(cx, cy, 6, cx, cy, 42);
    hubGrad.addColorStop(0, '#fef08a');
    hubGrad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = hubGrad;
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.fillStyle = '#090d16';
    ctx.font = '900 22px Lexend, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🎁', cx, cy + 1);
    ctx.restore();

    // Top Pointer Needle
    ctx.save();
    ctx.translate(cx, 18);
    ctx.rotate(pointerKickRef.current);
    ctx.beginPath();
    ctx.moveTo(-17, -10);
    ctx.lineTo(17, -10);
    ctx.lineTo(0, 28);
    ctx.closePath();
    ctx.fillStyle = '#be123c';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  };

  useEffect(() => {
    if (rewardGameMode === 'wheel' && spinState === 'ready') {
      const idx = getPointedIndex(angleRef.current, availablePrizes.length);
      setPointingPrizeName(availablePrizes[idx]?.name || '');
      drawPrizeWheel();
    }
  }, [availablePrizes, rewardGameMode, isLightMode, isFullscreenStage, spinState]);

  const canCurrentTargetSpin = (): boolean => {
    if (!targetStudent) return true; // Open class spin
    if (totalRemainingSpins > 0 && targetStudentSpins <= 0) {
      onNotify?.(
        `Em ${targetStudent} đã hết lượt quay! Hãy chọn học sinh tiếp theo trong danh sách hoặc bấm + thêm lượt.`
      );
      return false;
    }
    return true;
  };

  const handleSpinWheel = () => {
    if (spinState === 'spinning' || availablePrizes.length === 0) return;
    if (!canCurrentTargetSpin()) return;

    setSpinState('spinning');
    const winnerIdx = Math.floor(Math.random() * availablePrizes.length);
    const sliceArc = (Math.PI * 2) / availablePrizes.length;

    const jitter = (0.2 + Math.random() * 0.6) * sliceArc;
    const targetMod = -Math.PI / 2 - (winnerIdx * sliceArc + jitter);
    const currentBase = angleRef.current;
    const extraSpins = (6 + Math.floor(Math.random() * 3)) * Math.PI * 2;
    let delta = targetMod - (currentBase % (Math.PI * 2));
    if (delta < 0) delta += Math.PI * 2;
    const finalAngle = currentBase + extraSpins + delta;

    const startAngle = currentBase;
    const duration = 5300;
    const startTime = performance.now();
    lastSliceIdxRef.current = getPointedIndex(startAngle, availablePrizes.length);

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const easeOut = 1 - Math.pow(1 - t, 3.8);
      angleRef.current = startAngle + (finalAngle - startAngle) * easeOut;

      const curIdx = getPointedIndex(angleRef.current, availablePrizes.length);
      if (curIdx !== lastSliceIdxRef.current) {
        lastSliceIdxRef.current = curIdx;
        pointerKickRef.current = -0.34;
        setPointingPrizeName(availablePrizes[curIdx]?.name || '');
        soundManager.playWheelTick(0.95 + (1 - t) * 0.35);
      } else {
        pointerKickRef.current *= 0.82;
      }

      drawPrizeWheel();

      if (t < 1) {
        animRef.current = requestAnimationFrame(step);
      } else {
        pointerKickRef.current = 0;
        drawPrizeWheel();
        const wonPrize = availablePrizes[winnerIdx];
        setSpinState('ready');
        if (wonPrize) {
          finalizePrizeWin(wonPrize);
        }
      }
    };

    animRef.current = requestAnimationFrame(step);
  };

  // =========================================================================
  // LUCKY GIFT BOXES HANDLERS
  // =========================================================================
  const handleOpenLuckyBox = (boxIdx: number) => {
    if (
      isBoxAnimating ||
      openedBoxIndices.includes(boxIdx) ||
      peekedAllBoxes ||
      !shuffledBoxes[boxIdx]
    ) {
      return;
    }
    if (!canCurrentTargetSpin()) return;

    setIsBoxAnimating(true);
    setShakingBoxIdx(boxIdx);
    soundManager.playMagicShimmer();

    window.setTimeout(() => {
      const wonPrize = shuffledBoxes[boxIdx];
      setShakingBoxIdx(null);
      setOpenedBoxIndices((prev) => [...prev, boxIdx]);
      setIsBoxAnimating(false);
      finalizePrizeWin(wonPrize);
    }, 620);
  };

  const handleOpenRandomBox = () => {
    if (isBoxAnimating || shuffledBoxes.length === 0) return;
    if (peekedAllBoxes) {
      rebuildLuckyBoxes(availablePrizes);
      return;
    }
    const closed = shuffledBoxes
      .map((_, i) => i)
      .filter((i) => !openedBoxIndices.includes(i));
    if (closed.length === 0) {
      rebuildLuckyBoxes(availablePrizes);
      return;
    }
    const chosen = closed[Math.floor(Math.random() * closed.length)];
    handleOpenLuckyBox(chosen);
  };

  // Keyboard shortcuts: Space / PageDown to spin or open box; Esc to close modal; F for fullscreen
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;

      if ((e.key === 'Escape' || e.key === 'PageUp') && wonResult) {
        e.preventDefault();
        closeWonModalAndAdvance();
        return;
      }
      if (e.key === 'f' || e.key === 'F') {
        if (!isEditorModalOpen && !wonResult) {
          e.preventDefault();
          toggleStageFullscreen();
        }
        return;
      }
      if ((e.code === 'Space' || e.key === 'PageDown') && !isEditorModalOpen) {
        e.preventDefault();
        if (wonResult) {
          closeWonModalAndAdvance();
          return;
        }
        if (rewardGameMode === 'wheel') {
          handleSpinWheel();
        } else {
          handleOpenRandomBox();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isActive,
    wonResult,
    isEditorModalOpen,
    rewardGameMode,
    spinState,
    availablePrizes,
    shuffledBoxes,
    openedBoxIndices,
    peekedAllBoxes,
    isBoxAnimating,
    targetStudent,
  ]);

  // =========================================================================
  // PRIZE INVENTORY MANAGEMENT HANDLERS
  // =========================================================================
  const openPrizeEditor = () => {
    setEditorText(formatPrizesToLines(prizes));
    setIsEditorModalOpen(true);
  };

  const handleSaveEditorModal = () => {
    const parsed = parsePrizeLines(editorText);
    if (parsed.length === 0) {
      onNotify?.('Vui lòng nhập ít nhất 1 phần quà!');
      return;
    }
    onUpdatePrizes(parsed);
    setIsEditorModalOpen(false);
    onNotify?.(`Đã lưu danh sách ${parsed.length} phần quà!`);
  };

  const handleQuickAddPrize = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = quickNewPrizeName.trim();
    if (!cleanName) return;
    const parsedQty = quickNewPrizeQty.trim() ? parseInt(quickNewPrizeQty.trim(), 10) : null;
    const validQty =
      parsedQty !== null && !isNaN(parsedQty) && parsedQty >= 0 ? parsedQty : null;

    const nextItem: PrizeItem = {
      id: `p_${Date.now()}`,
      name: cleanName,
      quantity: validQty,
      enabled: true,
    };
    onUpdatePrizes([...prizes, nextItem]);
    setQuickNewPrizeName('');
    setQuickNewPrizeQty('');
    soundManager.playPointAdd();
  };

  const handleTogglePrizeEnabled = (id: string) => {
    onUpdatePrizes(
      prizes.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p))
    );
  };

  const handleAdjustPrizeStock = (id: string, delta: number) => {
    onUpdatePrizes(
      prizes.map((p) => {
        if (p.id !== id) return p;
        const base = p.quantity === null ? 0 : p.quantity;
        return { ...p, quantity: Math.max(0, base + delta), enabled: true };
      })
    );
  };

  const handleDeletePrizeItem = (id: string) => {
    onUpdatePrizes(prizes.filter((p) => p.id !== id));
  };

  const handleImportPrizeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.name.endsWith('.txt')) {
        const raw = await file.text();
        setEditorText(raw);
      } else {
        const XLSX = await import('xlsx');
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1 });
        const lines: string[] = [];
        rows.forEach((r) => {
          const c0 = String(r?.[0] ?? '').trim();
          const c1 = String(r?.[1] ?? '').trim();
          if (!c0) return;
          if (c1 && !isNaN(parseInt(c1, 10))) {
            lines.push(`${c0} | ${parseInt(c1, 10)}`);
          } else {
            lines.push(c0);
          }
        });
        if (lines.length > 0) setEditorText(lines.join('\n'));
      }
    } catch {
      // Ignore parse error
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col gap-4">
      {/* SINGLE MINIMALIST TOP INSTRUMENT DECK */}
      <div
        className={`px-3.5 py-2.5 rounded-2xl flex flex-wrap items-center justify-between gap-3 ${
          isLightMode ? 'deck-surface-light' : 'deck-surface-dark'
        }`}
      >
        {/* Left: 2 Dramatic Prize Game Modes */}
        <div className="flex items-center flex-wrap gap-2">
          <div
            className={`flex items-center gap-1 p-1 rounded-xl ${
              isLightMode
                ? 'bg-light-canvas border border-slate-200/80'
                : 'bg-dark-canvas border border-slate-800'
            }`}
          >
            <button
              type="button"
              onClick={() => setRewardGameMode('wheel')}
              className={`px-3 py-1.5 rounded-lg font-display font-black text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer ${
                rewardGameMode === 'wheel'
                  ? 'bg-tertiary text-on-tertiary shadow-sm'
                  : isLightMode
                    ? 'text-light-muted hover:text-light-ink'
                    : 'text-dark-muted hover:text-dark-ink'
              }`}
            >
              <span>🎡</span>
              <span>Vòng quay quà</span>
            </button>

            <button
              type="button"
              onClick={() => setRewardGameMode('boxes')}
              className={`px-3 py-1.5 rounded-lg font-display font-black text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer ${
                rewardGameMode === 'boxes'
                  ? 'bg-primary text-on-primary shadow-sm'
                  : isLightMode
                    ? 'text-light-muted hover:text-light-ink'
                    : 'text-dark-muted hover:text-dark-ink'
              }`}
            >
              <span>🎁</span>
              <span>Hộp quà bí ẩn</span>
            </button>
          </div>

          {/* Recipient Student Selector */}
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs ${
              isLightMode
                ? 'bg-light-canvas border-slate-200 text-light-ink'
                : 'bg-dark-canvas border-slate-800 text-dark-ink'
            }`}
          >
            <GraduationCap
              className={`w-4 h-4 shrink-0 ${isLightMode ? 'text-secondary' : 'text-emerald-400'}`}
            />
            <span className={`font-bold hidden sm:inline ${isLightMode ? 'text-light-muted' : 'text-dark-muted'}`}>
              Dành cho:
            </span>
            <select
              value={targetStudent}
              onChange={(e) => onChangeTargetStudent(e.target.value)}
              aria-label="Chọn học sinh nhận lượt quay thưởng"
              className={`font-display font-black rounded-lg px-2 py-0.5 outline-none cursor-pointer max-w-[180px] sm:max-w-[220px] ${
                isLightMode
                  ? 'bg-white border border-slate-300 text-primary'
                  : 'bg-dark-surface border border-slate-700 text-amber-300'
              }`}
            >
              <option value="">-- Quay chung cả lớp --</option>
              {students.map((st, idx) => {
                const sp = studentSpins[st] || 0;
                return (
                  <option key={`${st}_${idx}`} value={st}>
                    {idx + 1}. {st} {sp > 0 ? `(Còn ${sp} lượt 🎁)` : ''}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Right: Manage Prizes + Fullscreen */}
        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={openPrizeEditor}
            className="px-3.5 py-1.5 rounded-xl bg-secondary hover:bg-emerald-600 text-on-secondary font-display font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Nhập / Soạn danh sách quà ({availablePrizes.length})</span>
          </button>

          <button
            type="button"
            onClick={toggleStageFullscreen}
            className={`px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
              isFullscreenStage
                ? 'bg-tertiary text-on-tertiary border-amber-400'
                : isLightMode
                  ? 'bg-light-elevated hover:bg-indigo-100 border-indigo-200 text-primary'
                  : 'bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border-indigo-500/40'
            }`}
          >
            {isFullscreenStage ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">
              {isFullscreenStage ? 'Thu nhỏ (Esc)' : 'Toàn màn hình (F)'}
            </span>
          </button>
        </div>
      </div>

      {/* MAIN LAYOUT: 8-COL PROJECTOR STAGE + 4-COL PRIZE INVENTORY & HISTORY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* CENTERPIECE REWARD STAGE */}
        <div
          className={
            isFullscreenStage
              ? 'fixed inset-0 z-50 bg-dark-canvas p-4 sm:p-8 flex flex-col items-center justify-between overflow-y-auto w-screen h-screen text-dark-ink'
              : `lg:col-span-8 rounded-[26px] p-5 sm:p-7 flex flex-col items-center justify-center text-center relative overflow-hidden ${
                  isLightMode ? 'stage-surface-light' : 'stage-surface-dark'
                }`
          }
        >
          {/* Fullscreen Top Strip */}
          {isFullscreenStage && (
            <div className="w-full max-w-5xl flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-dark-surface/95 border border-slate-800 mb-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRewardGameMode('wheel')}
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer ${
                    rewardGameMode === 'wheel'
                      ? 'bg-tertiary text-on-tertiary font-black'
                      : 'text-dark-muted hover:text-white'
                  }`}
                >
                  🎡 Vòng quay quà
                </button>
                <button
                  type="button"
                  onClick={() => setRewardGameMode('boxes')}
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer ${
                    rewardGameMode === 'boxes'
                      ? 'bg-primary text-on-primary font-black'
                      : 'text-dark-muted hover:text-white'
                  }`}
                >
                  🎁 Hộp quà bí ẩn
                </button>
              </div>

              <button
                type="button"
                onClick={toggleStageFullscreen}
                className="px-3.5 py-1.5 rounded-xl bg-danger text-on-danger font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 className="w-4 h-4" />
                <span>Thu nhỏ (Esc)</span>
              </button>
            </div>
          )}

          {/* Active Student Spotlight Banner with Confirmed Spin Counter */}
          {targetStudent && (
            <div
              className={`mb-3 px-4 py-1.5 rounded-full border text-xs sm:text-sm font-bold flex items-center flex-wrap justify-center gap-2 ${
                isLightMode && !isFullscreenStage
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
              }`}
            >
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <span>
                Lượt quay của: <strong className="font-display font-black uppercase">{targetStudent}</strong>
              </span>
              {targetStudentSpins > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-tertiary text-on-tertiary font-display font-black text-xs tabular-nums">
                  Còn {targetStudentSpins} lượt
                </span>
              )}
              <button
                type="button"
                onClick={() => onChangeTargetStudent('')}
                className="ml-1 opacity-65 hover:opacity-100 cursor-pointer"
                title="Bỏ chọn tên học sinh"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {availablePrizes.length === 0 ? (
            <div className="py-14 flex flex-col items-center gap-3">
              <Gift className="w-14 h-14 text-tertiary" />
              <h3 className="text-xl sm:text-2xl font-display font-black">
                Kho phần quà hiện đang trống hoặc đã phát hết!
              </h3>
              <p className={`text-xs sm:text-sm max-w-md ${isLightMode ? 'text-light-muted' : 'text-dark-muted'}`}>
                Thầy hãy bấm nút bên dưới để nhập danh sách phần quà mới hoặc tăng lại số lượng tồn kho.
              </p>
              <button
                type="button"
                onClick={openPrizeEditor}
                className="mt-2 px-6 py-3 rounded-2xl bg-secondary text-on-secondary font-display font-black text-sm flex items-center gap-2 cursor-pointer shadow-lg"
              >
                <Edit3 className="w-4 h-4" />
                <span>Nhập danh sách phần quà ngay</span>
              </button>
            </div>
          ) : rewardGameMode === 'wheel' ? (
            /* MODE A: CANVAS PRIZE WHEEL */
            <div className="w-full flex flex-col items-center gap-3 my-auto">
              <div
                className={`px-5 py-1.5 rounded-full border text-sm sm:text-lg font-display font-black min-h-[2.25rem] flex items-center justify-center ${
                  spinState === 'spinning'
                    ? 'bg-tertiary text-on-tertiary border-amber-300 shadow-md scale-105'
                    : isLightMode && !isFullscreenStage
                      ? 'bg-white border-slate-200 text-primary shadow-xs'
                      : 'bg-dark-surface border-slate-700 text-amber-300'
                }`}
              >
                {pointingPrizeName || 'Sẵn sàng quay thưởng!'}
              </div>

              <div
                onClick={handleSpinWheel}
                className="relative cursor-pointer select-none"
                title="Chạm vào vòng quay hoặc nhấn phím Space để quay thưởng!"
              >
                <canvas
                  ref={canvasRef}
                  width={isFullscreenStage ? 540 : 440}
                  height={isFullscreenStage ? 540 : 440}
                  className="max-w-[85vw] max-h-[56vh] w-auto h-auto mx-auto"
                />
              </div>

              <button
                type="button"
                onClick={handleSpinWheel}
                disabled={spinState === 'spinning'}
                className={`mt-1 px-9 sm:px-14 py-3.5 rounded-2xl font-display font-black text-lg sm:text-2xl flex items-center gap-3 shadow-xl cursor-pointer ${
                  spinState === 'spinning'
                    ? 'bg-slate-700 text-slate-400 cursor-wait'
                    : 'bg-tertiary hover:bg-amber-400 text-on-tertiary'
                }`}
              >
                {spinState === 'spinning' ? (
                  <RotateCcw className="w-6 h-6 animate-spin" />
                ) : (
                  <Play className="w-6 h-6 fill-current" />
                )}
                <span>{spinState === 'spinning' ? 'ĐANG QUAY QUÀ...' : 'QUAY THƯỞNG NGAY (SPACE)'}</span>
              </button>
            </div>
          ) : (
            /* MODE B: LUCKY MYSTERY PRIZE BOXES */
            <div className="w-full flex flex-col items-center gap-4 my-auto">
              <div className="w-full flex flex-wrap items-center justify-between gap-2 px-1">
                <span
                  className={`text-xs font-display font-extrabold uppercase tracking-wider ${
                    isLightMode && !isFullscreenStage ? 'text-primary' : 'text-amber-300'
                  }`}
                >
                  ✨ Học sinh chọn 1 hộp quà bất kỳ để khui thưởng!
                </span>

                <div className="flex items-center gap-2">
                  {openedBoxIndices.length > 0 && !peekedAllBoxes && (
                    <button
                      type="button"
                      onClick={() => setPeekedAllBoxes(true)}
                      className={`px-3 py-1 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer ${
                        isLightMode && !isFullscreenStage
                          ? 'bg-light-elevated border-indigo-200 text-primary'
                          : 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                      }`}
                      title="Mở xem các phần quà ẩn trong những hộp còn lại (không trừ số lượng quà)"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Khui thử các hộp còn lại</span>
                    </button>
                  )}

                  {(openedBoxIndices.length > 0 || peekedAllBoxes) && (
                    <button
                      type="button"
                      onClick={() => rebuildLuckyBoxes(availablePrizes)}
                      className="px-3 py-1 rounded-xl bg-secondary text-on-secondary text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Trộn lượt hộp mới</span>
                    </button>
                  )}
                </div>
              </div>

              <div
                className={`w-full grid gap-3 sm:gap-3.5 ${
                  shuffledBoxes.length <= 6
                    ? 'grid-cols-2 sm:grid-cols-3'
                    : shuffledBoxes.length <= 9
                      ? 'grid-cols-3'
                      : 'grid-cols-3 sm:grid-cols-4'
                }`}
              >
                {shuffledBoxes.map((boxPrize, idx) => {
                  const isOpened = openedBoxIndices.includes(idx);
                  const isPeeked = !isOpened && peekedAllBoxes;
                  const isShaking = shakingBoxIdx === idx;
                  const theme = BOX_GRADIENTS[idx % BOX_GRADIENTS.length];

                  return (
                    <button
                      key={`${boxPrize.id}_box_${idx}`}
                      type="button"
                      disabled={isBoxAnimating || isOpened || isPeeked}
                      onClick={() => handleOpenLuckyBox(idx)}
                      className={`relative h-28 sm:h-36 rounded-3xl border-2 p-3 flex flex-col items-center justify-center select-none overflow-hidden ${
                        isOpened
                          ? isLightMode && !isFullscreenStage
                            ? 'bg-amber-50 border-amber-400 text-amber-950 ring-2 ring-amber-300'
                            : 'bg-amber-500/20 border-amber-400 text-amber-200 ring-2 ring-amber-400/40'
                          : isPeeked
                            ? isLightMode && !isFullscreenStage
                              ? 'bg-slate-100 border-slate-300 text-light-muted opacity-75'
                              : 'bg-dark-elevated/60 border-slate-700 text-dark-muted opacity-70'
                            : `bg-gradient-to-br ${theme.bg} ${theme.border} ${theme.text} shadow-lg hover:scale-[1.03] cursor-pointer`
                      } ${isShaking ? 'animate-bounce scale-105 ring-4 ring-white' : ''}`}
                    >
                      {isOpened || isPeeked ? (
                        <div className="flex flex-col items-center gap-1 text-center motion-panel">
                          <span className="text-[10px] font-black uppercase opacity-75">
                            {isOpened ? `🎉 ĐÃ MỞ HỘP #${idx + 1}` : `Hộp #${idx + 1} (Chưa chọn)`}
                          </span>
                          <span className="font-display font-black text-xs sm:text-sm leading-snug line-clamp-3">
                            {boxPrize.name}
                          </span>
                        </div>
                      ) : (
                        <>
                          <span className="absolute top-2 left-2.5 px-2 py-0.5 rounded-full bg-black/25 text-white font-display font-black text-xs tabular-nums">
                            #{idx + 1}
                          </span>
                          <span className="text-4xl sm:text-5xl mb-1 drop-shadow">🎁</span>
                          <span className="text-[11px] font-black uppercase tracking-wider bg-black/20 text-white px-2.5 py-0.5 rounded-full">
                            Mở hộp
                          </span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleOpenRandomBox}
                disabled={isBoxAnimating}
                className="mt-1 px-8 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-on-primary font-display font-black text-base sm:text-lg flex items-center gap-2 shadow-lg cursor-pointer"
              >
                <Shuffle className="w-5 h-5" />
                <span>{peekedAllBoxes ? 'CHƠI LƯỢT MỚI' : 'MỞ NGẪU NHIÊN 1 HỘP (SPACE)'}</span>
              </button>
            </div>
          )}
        </div>

        {/* RIGHT SIDEBAR: CONFIRMED SPIN QUEUE + PRIZE INVENTORY + WINNER LOG */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          {/* Card 0: Confirmed Spins from Monthly Leaderboard */}
          <div
            className={`rounded-2xl p-4 flex flex-col gap-2.5 ${
              isLightMode ? 'deck-surface-light' : 'deck-surface-dark'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className={`w-4 h-4 ${isLightMode ? 'text-amber-600' : 'text-tertiary'}`} />
                <h3 className="font-display font-black text-xs sm:text-sm uppercase tracking-tight">
                  LƯỢT QUAY TỪ BXH ({totalRemainingSpins})
                </h3>
              </div>
              {onGoToLeaderboard && (
                <button
                  type="button"
                  onClick={onGoToLeaderboard}
                  className={`text-xs font-bold px-2.5 py-1 rounded-lg cursor-pointer ${
                    isLightMode
                      ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                      : 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                  }`}
                >
                  Xét từ BXH {selectedMonthLabel.split('/')[0].trim()}
                </button>
              )}
            </div>

            {queuedSpinEntries.length === 0 ? (
              <div className={`text-xs py-3 text-center flex flex-col items-center gap-2 ${isLightMode ? 'text-light-muted' : 'text-dark-muted'}`}>
                <span>Chưa có danh sách lượt quay xác nhận từ Bảng xếp hạng.</span>
                {onGoToLeaderboard && (
                  <button
                    type="button"
                    onClick={onGoToLeaderboard}
                    className="px-3 py-1.5 rounded-xl bg-tertiary hover:bg-amber-400 text-on-tertiary font-display font-black text-xs cursor-pointer"
                  >
                    🏆 Mở Bảng xếp hạng để xác nhận lượt quay
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 max-h-[26vh] overflow-y-auto pr-1">
                {queuedSpinEntries.map((entry) => {
                  const isCurrentTurn = targetStudent === entry.name;
                  return (
                    <div
                      key={entry.name}
                      onClick={() => onChangeTargetStudent(entry.name)}
                      className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isCurrentTurn
                          ? isLightMode
                            ? 'bg-amber-50 border-amber-400 text-amber-950 font-black'
                            : 'bg-amber-500/20 border-amber-400 text-amber-200 font-black'
                          : isLightMode
                            ? 'bg-white hover:bg-slate-50 border-slate-200 font-bold'
                            : 'bg-dark-elevated/60 hover:bg-dark-elevated border-slate-700/80 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isCurrentTurn && <span>🎯</span>}
                        <span className="truncate">{entry.name}</span>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onUpdateStudentSpin?.(entry.name, entry.spins - 1)}
                          className={`w-5 h-5 rounded flex items-center justify-center cursor-pointer ${
                            isLightMode ? 'bg-slate-200 text-light-ink' : 'bg-slate-800 text-dark-ink'
                          }`}
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2 py-0.5 rounded-md bg-tertiary text-on-tertiary font-display font-black tabular-nums">
                          {entry.spins} lượt
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateStudentSpin?.(entry.name, entry.spins + 1)}
                          className={`w-5 h-5 rounded flex items-center justify-center cursor-pointer ${
                            isLightMode ? 'bg-slate-200 text-light-ink' : 'bg-slate-800 text-dark-ink'
                          }`}
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Card 1: Teacher's Active Prize List & Stock Control */}
          <div
            className={`rounded-2xl p-4 flex flex-col gap-3 ${
              isLightMode ? 'deck-surface-light' : 'deck-surface-dark'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gift className={`w-5 h-5 ${isLightMode ? 'text-amber-600' : 'text-tertiary'}`} />
                <h3 className="font-display font-black text-sm uppercase tracking-tight">
                  KHO PHẦN QUÀ ({availablePrizes.length}/{prizes.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={openPrizeEditor}
                className={`text-xs font-bold px-2.5 py-1 rounded-lg cursor-pointer ${
                  isLightMode
                    ? 'bg-light-elevated text-primary hover:bg-indigo-100'
                    : 'bg-dark-elevated text-indigo-300 hover:bg-slate-700'
                }`}
              >
                Soạn hàng loạt
              </button>
            </div>

            {/* Quick 1-line Add Prize Form */}
            <form onSubmit={handleQuickAddPrize} className="flex items-center gap-1.5">
              <input
                type="text"
                value={quickNewPrizeName}
                onChange={(e) => setQuickNewPrizeName(e.target.value)}
                placeholder="Thêm quà mới (VD: Bút bi)..."
                className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-xs font-medium outline-none ${
                  isLightMode
                    ? 'bg-light-canvas border-slate-300 text-light-ink focus:border-primary'
                    : 'bg-dark-canvas border-slate-700 text-dark-ink focus:border-indigo-400'
                }`}
              />
              <input
                type="number"
                min={1}
                max={999}
                value={quickNewPrizeQty}
                onChange={(e) => setQuickNewPrizeQty(e.target.value)}
                placeholder="SL"
                title="Số lượng quà (để trống nếu không giới hạn)"
                className={`w-14 px-2 py-1.5 rounded-xl border text-center text-xs font-bold tabular-nums outline-none ${
                  isLightMode
                    ? 'bg-light-canvas border-slate-300 text-light-ink'
                    : 'bg-dark-canvas border-slate-700 text-dark-ink'
                }`}
              />
              <button
                type="submit"
                className="p-1.5 rounded-xl bg-secondary text-on-secondary cursor-pointer shrink-0"
                title="Thêm vào kho quà"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
              </button>
            </form>

            {/* Prize Items List */}
            <div className="flex flex-col gap-1.5 max-h-[36vh] overflow-y-auto pr-1">
              {prizes.map((p) => {
                const isOut = p.quantity !== null && p.quantity <= 0;
                return (
                  <div
                    key={p.id}
                    className={`px-2.5 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                      !p.enabled || isOut
                        ? isLightMode
                          ? 'bg-slate-50 border-slate-200 opacity-55'
                          : 'bg-dark-canvas/60 border-slate-800 opacity-55'
                        : isLightMode
                          ? 'bg-white border-slate-200'
                          : 'bg-dark-elevated/60 border-slate-700/80'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleTogglePrizeEnabled(p.id)}
                      className="flex items-center gap-2 min-w-0 text-left cursor-pointer flex-1"
                      title="Bấm để bật/tắt món quà này trên vòng quay"
                    >
                      {p.enabled && !isOut ? (
                        <CheckSquare
                          className={`w-4 h-4 shrink-0 ${
                            isLightMode ? 'text-secondary' : 'text-emerald-400'
                          }`}
                        />
                      ) : (
                        <Square className="w-4 h-4 shrink-0 text-slate-400" />
                      )}
                      <span className={`font-bold truncate ${isOut ? 'line-through' : ''}`}>
                        {p.name}
                      </span>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {p.quantity !== null ? (
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleAdjustPrizeStock(p.id, -1)}
                            disabled={p.quantity <= 0}
                            className={`w-5 h-5 rounded flex items-center justify-center cursor-pointer disabled:opacity-30 ${
                              isLightMode ? 'bg-slate-200 text-light-ink' : 'bg-slate-800 text-dark-ink'
                            }`}
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span
                            className={`min-w-[1.75rem] text-center font-display font-black tabular-nums ${
                              isOut
                                ? 'text-danger'
                                : isLightMode
                                  ? 'text-amber-700'
                                  : 'text-amber-300'
                            }`}
                          >
                            {isOut ? 'Hết' : `x${p.quantity}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAdjustPrizeStock(p.id, 1)}
                            className={`w-5 h-5 rounded flex items-center justify-center cursor-pointer ${
                              isLightMode ? 'bg-slate-200 text-light-ink' : 'bg-slate-800 text-dark-ink'
                            }`}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            isLightMode
                              ? 'bg-emerald-50 text-secondary'
                              : 'bg-emerald-500/15 text-emerald-400'
                          }`}
                          title="Quay không giới hạn số lần"
                        >
                          ∞
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeletePrizeItem(p.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Xóa món quà này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card 2: Winner History Log */}
          <div
            className={`rounded-2xl p-4 flex flex-col gap-2.5 ${
              isLightMode ? 'deck-surface-light' : 'deck-surface-dark'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className={`w-4 h-4 ${isLightMode ? 'text-primary' : 'text-indigo-400'}`} />
                <h3 className="font-display font-black text-xs sm:text-sm uppercase tracking-tight">
                  NHẬT KÝ TRÚNG THƯỞNG ({prizeHistory.length})
                </h3>
              </div>
              {prizeHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Xóa lịch sử trúng thưởng?')) {
                      onUpdateHistory([]);
                    }
                  }}
                  className="text-[11px] font-bold text-rose-500 hover:underline cursor-pointer"
                >
                  Xóa nhật ký
                </button>
              )}
            </div>

            {prizeHistory.length === 0 ? (
              <p className={`text-xs py-4 text-center ${isLightMode ? 'text-light-muted' : 'text-dark-muted'}`}>
                Chưa có lượt trúng thưởng nào được ghi nhận.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5 max-h-[26vh] overflow-y-auto pr-1">
                {prizeHistory.map((item) => (
                  <div
                    key={item.id}
                    className={`px-3 py-2 rounded-xl border text-xs flex flex-col gap-0.5 ${
                      isLightMode
                        ? 'bg-light-canvas border-slate-200'
                        : 'bg-dark-canvas/70 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black truncate">
                        {item.studentName || 'Cả lớp / Lượt quay chung'}
                      </span>
                      <span className={`text-[10px] tabular-nums shrink-0 ${isLightMode ? 'text-light-muted' : 'text-dark-muted'}`}>
                        {item.className ? `${item.className} · ` : ''}
                        {item.timestamp}
                      </span>
                    </div>
                    <span className={`font-bold ${isLightMode ? 'text-amber-700' : 'text-amber-300'}`}>
                      🎁 {item.prizeName}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODAL 1: GRAND PRIZE WINNER CELEBRATION                               */}
      {/* ===================================================================== */}
      {wonResult && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative w-full max-w-xl rounded-[26px] bg-gradient-to-b from-dark-surface via-dark-surface to-indigo-950 border-4 border-tertiary p-7 sm:p-8 text-center text-dark-ink shadow-2xl motion-spotlight">
            <button
              type="button"
              onClick={closeWonModalAndAdvance}
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-dark-elevated hover:bg-slate-700 text-dark-muted hover:text-white flex items-center justify-center cursor-pointer border border-slate-700"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-5xl sm:text-6xl mb-2 animate-bounce">🎉🎁🎉</div>

            <span className="inline-block px-3.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-display font-black uppercase tracking-wider mb-2">
              {wonResult.studentName
                ? `CHÚC MỪNG EM ${wonResult.studentName.toUpperCase()}`
                : 'CHÚC MỪNG PHẦN THƯỞNG MAY MẮN'}
            </span>

            <div className="my-3 p-6 rounded-3xl bg-gradient-to-br from-amber-400 via-amber-500 to-orange-500 text-on-tertiary border-4 border-white shadow-xl">
              <span className="text-xs font-black uppercase tracking-widest block opacity-80 mb-1">
                PHẦN QUÀ TRÚNG THƯỞNG
              </span>
              <h2 className="text-2xl sm:text-4xl font-display font-black leading-tight break-words">
                {wonResult.prize.name}
              </h2>
            </div>

            {wonResult.remainingAfterWin !== null && (
              <p className="text-xs font-bold text-dark-muted mt-2">
                {wonResult.remainingAfterWin > 0
                  ? `Trong kho còn lại: ${wonResult.remainingAfterWin} phần quà này`
                  : 'Món quà này vừa được trao hết phần cuối cùng!'}
              </p>
            )}

            {/* Quick 1-click Grade Bonus if a student was selected */}
            {wonResult.studentName && onAwardStudentGrade && !wonResult.bonusAwarded && (
              <div className="mt-4 p-3 rounded-2xl bg-emerald-950/50 border border-emerald-600/40 flex flex-wrap items-center justify-center gap-2 text-xs">
                <span className="font-bold text-emerald-300">
                  Ghi điểm thưởng ngay cho {wonResult.studentName}:
                </span>
                {[8, 9, 10].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      onAwardStudentGrade(wonResult.studentName, g);
                      soundManager.playPointAdd();
                      setWonResult((prev) => (prev ? { ...prev, bonusAwarded: true } : null));
                      onNotify?.(`Đã ghi điểm ${g} cho ${wonResult.studentName}!`);
                    }}
                    className="px-3 py-1 rounded-lg bg-tertiary hover:bg-amber-400 text-on-tertiary font-display font-black cursor-pointer"
                  >
                    +{g}đ
                  </button>
                ))}
              </div>
            )}

            {wonResult.bonusAwarded && (
              <p className="mt-3 text-xs font-black text-emerald-400">
                ✓ Đã ghi điểm vào Bảng điểm tháng của lớp!
              </p>
            )}

            {wonResult.spinsRemainingForStudent !== null && (
              <div className="mt-3 px-4 py-2 rounded-xl bg-indigo-950/70 border border-indigo-500/40 text-xs sm:text-sm font-bold text-indigo-200">
                {wonResult.spinsRemainingForStudent > 0 ? (
                  <span>
                    🎁 Em <strong>{wonResult.studentName}</strong> vẫn còn{' '}
                    <strong className="text-amber-300">{wonResult.spinsRemainingForStudent} lượt quay</strong> tiếp theo!
                  </span>
                ) : wonResult.nextStudentInQueue ? (
                  <span>
                    ✓ Đã hoàn thành đủ lượt! Tiếp theo đến lượt:{' '}
                    <strong className="text-amber-300">{wonResult.nextStudentInQueue}</strong>
                  </span>
                ) : (
                  <span className="text-emerald-300">
                    ✓ Em {wonResult.studentName} đã hoàn thành đủ số lượt quay thưởng!
                  </span>
                )}
              </div>
            )}

            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={launchPrizeFireworks}
                className="px-5 py-2.5 rounded-xl bg-dark-elevated hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold text-sm cursor-pointer"
              >
                🎆 Bắn pháo hoa
              </button>
              <button
                type="button"
                onClick={closeWonModalAndAdvance}
                className="px-8 py-2.5 rounded-xl bg-tertiary hover:bg-amber-400 text-on-tertiary font-display font-black text-sm sm:text-base shadow-lg cursor-pointer"
              >
                {wonResult.spinsRemainingForStudent && wonResult.spinsRemainingForStudent > 0
                  ? `QUAY TIẾP LƯỢT CÒN LẠI (SPACE)`
                  : wonResult.nextStudentInQueue
                    ? `TIẾP THEO: ${wonResult.nextStudentInQueue.toUpperCase()} (SPACE)`
                    : 'XÁC NHẬN (SPACE)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: BULK PRIZE LIST EDITOR                                       */}
      {/* ===================================================================== */}
      {isEditorModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-2xl rounded-[26px] border-4 border-tertiary overflow-hidden shadow-2xl flex flex-col max-h-[90vh] motion-spotlight ${
              isLightMode ? 'bg-light-surface text-light-ink' : 'bg-dark-surface text-dark-ink'
            }`}
          >
            <div className="p-5 bg-tertiary text-on-tertiary flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <Gift className="w-7 h-7" />
                <div>
                  <h3 className="text-lg sm:text-xl font-display font-black uppercase">
                    DANH SÁCH PHẦN QUÀ DO GIÁO VIÊN NHẬP
                  </h3>
                  <p className="text-xs font-bold opacity-85">
                    Mỗi dòng 1 phần quà · Thêm &ldquo;| Số lượng&rdquo; nếu muốn giới hạn số phần quà
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditorModalOpen(false)}
                className="p-1.5 rounded-xl bg-black/10 hover:bg-black/20 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto flex-1 flex flex-col gap-4">
              {/* Syntax & Presets */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center flex-wrap gap-1.5">
                  <span className={`font-bold ${isLightMode ? 'text-light-muted' : 'text-dark-muted'}`}>
                    Chèn mẫu nhanh:
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditorText(PRESET_PRIVILEGE_PRIZES.join('\n'))}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      isLightMode
                        ? 'bg-light-elevated text-primary hover:bg-indigo-100'
                        : 'bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30'
                    }`}
                  >
                    ✨ Đặc quyền học tập
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorText(PRESET_PHYSICAL_PRIZES.join('\n'))}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      isLightMode
                        ? 'bg-emerald-50 text-secondary hover:bg-emerald-100'
                        : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                    }`}
                  >
                    🎁 Quà hiện vật (có số lượng)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`px-2.5 py-1 rounded-lg border font-bold flex items-center gap-1 cursor-pointer ${
                    isLightMode
                      ? 'border-slate-300 text-light-ink hover:bg-slate-100'
                      : 'border-slate-700 text-dark-ink hover:bg-dark-elevated'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Nhập Excel / .txt</span>
                </button>
              </div>

              <textarea
                rows={9}
                value={editorText}
                onChange={(e) => setEditorText(e.target.value)}
                placeholder={`Ví dụ:\nBút bi Thiên Long | 5\nQuyển vở ô ly mới | 3\nMiễn 1 lần kiểm tra bài cũ | 2\nTràng pháo tay toàn lớp 👏`}
                className={`w-full p-4 rounded-2xl border font-sans text-sm leading-relaxed outline-none resize-none ${
                  isLightMode
                    ? 'bg-light-canvas border-slate-300 text-light-ink focus:border-primary'
                    : 'bg-dark-canvas border-slate-700 text-dark-ink focus:border-amber-400'
                }`}
              />

              <p className={`text-xs ${isLightMode ? 'text-light-muted' : 'text-dark-muted'}`}>
                💡 <strong>Gợi ý:</strong> Dòng không ghi <code className="font-mono">| số lượng</code> sẽ quay được không giới hạn. Danh sách phần quà sẽ tự động đồng bộ lên Google Sheet của Thầy.
              </p>

              <input
                type="file"
                ref={fileInputRef}
                accept=".xlsx,.xls,.csv,.txt"
                className="hidden"
                onChange={handleImportPrizeFile}
              />
            </div>

            <div
              className={`px-5 py-3.5 border-t flex items-center justify-end gap-2.5 shrink-0 ${
                isLightMode ? 'bg-light-canvas border-slate-200' : 'bg-dark-canvas/60 border-slate-800'
              }`}
            >
              <button
                type="button"
                onClick={() => setIsEditorModalOpen(false)}
                className={`px-4 py-2 rounded-xl border text-sm font-bold cursor-pointer ${
                  isLightMode
                    ? 'border-slate-300 text-light-ink hover:bg-slate-200/60'
                    : 'border-slate-700 text-dark-ink hover:bg-dark-elevated'
                }`}
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveEditorModal}
                className="px-6 py-2 rounded-xl bg-secondary hover:bg-emerald-600 text-on-secondary font-display font-black text-sm flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Lưu danh sách phần quà</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
