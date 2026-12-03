import { QuizQuestion, QuizSet } from '../types';
import { splitInlineMultipleOptions } from './docxQuizParser';

const QUIZ_SETS_KEY = 'tro_ly_kahoot_quiz_sets_v1';

export const KAHOOT_OPTION_STYLES = [
  {
    label: 'A',
    shape: '▲',
    bg: 'bg-[#E21B3C] hover:bg-[#c81633]',
    border: 'border-[#ff6b81]',
    lightBg: 'bg-rose-50 border-rose-300 text-rose-950',
    barColor: '#E21B3C',
  },
  {
    label: 'B',
    shape: '◆',
    bg: 'bg-[#1368CE] hover:bg-[#1059b0]',
    border: 'border-[#60a5fa]',
    lightBg: 'bg-blue-50 border-blue-300 text-blue-950',
    barColor: '#1368CE',
  },
  {
    label: 'C',
    shape: '●',
    bg: 'bg-[#D89E00] hover:bg-[#b88600]',
    border: 'border-[#fde047]',
    lightBg: 'bg-amber-50 border-amber-300 text-amber-950',
    barColor: '#D89E00',
  },
  {
    label: 'D',
    shape: '■',
    bg: 'bg-[#26890C] hover:bg-[#1f700a]',
    border: 'border-[#4ade80]',
    lightBg: 'bg-emerald-50 border-emerald-300 text-emerald-950',
    barColor: '#26890C',
  },
] as const;

export const QUIZ_TIME_PRESETS: { seconds: number; label: string; shortLabel: string }[] = [
  { seconds: 5, label: '5 giây', shortLabel: '5s' },
  { seconds: 10, label: '10 giây', shortLabel: '10s' },
  { seconds: 15, label: '15 giây', shortLabel: '15s' },
  { seconds: 20, label: '20 giây', shortLabel: '20s' },
  { seconds: 30, label: '30 giây', shortLabel: '30s' },
  { seconds: 45, label: '45 giây', shortLabel: '45s' },
  { seconds: 60, label: '1 phút (60s)', shortLabel: '1p' },
  { seconds: 90, label: '1 phút 30s (90s)', shortLabel: '1p30' },
  { seconds: 120, label: '2 phút (120s)', shortLabel: '2p' },
  { seconds: 180, label: '3 phút (180s)', shortLabel: '3p' },
  { seconds: 240, label: '4 phút (240s)', shortLabel: '4p' },
  { seconds: 300, label: '5 phút (300s)', shortLabel: '5p' },
];

export const QUIZ_TIME_PRESET_VALUES = new Set(QUIZ_TIME_PRESETS.map((p) => p.seconds));

/** Human-friendly Vietnamese label for duration dropdowns & summaries (e.g. "45 giây", "1 phút 30s", "2 phút"). */
export function formatQuizDurationLabel(seconds: number): string {
  const s = Math.max(5, Math.round(seconds));
  if (s < 60) return `${s} giây`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return rem === 0 ? `${mins} phút` : `${mins} phút ${rem}s`;
}

/** Compact countdown clock string for projector & mobile timer badges (e.g. "45s", "1:30"). */
export function formatQuizClock(seconds: number, appendUnitWhenShort: boolean = true): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return appendUnitWhenShort ? `${s}s` : `${s}`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

export const PLAYER_AVATARS = [
  '🦊',
  '🐼',
  '🐯',
  '🦁',
  '🐸',
  '🦄',
  '🐙',
  '🦉',
  '🐬',
  '🦖',
  '🦋',
  '🚀',
];

export const DEFAULT_QUIZ_SETS: QuizSet[] = [
  {
    id: 'quiz_sample_thcs_1',
    title: 'Đấu trường Kiến thức Chung THCS (Mẫu)',
    gradeKey: 'chung',
    updatedAt: Date.now(),
    questions: [
      {
        id: 'qq_1',
        question: 'Giá trị của biểu thức 2³ + 3² bằng bao nhiêu?',
        options: ['12', '17', '15', '18'],
        correctIndex: 1,
        timeLimit: 20,
        pointsMultiplier: 1,
      },
      {
        id: 'qq_2',
        question: 'Trong các kim loại sau, kim loại nào dẫn điện tốt nhất?',
        options: ['Đồng (Cu)', 'Nhôm (Al)', 'Bạc (Ag)', 'Sắt (Fe)'],
        correctIndex: 2,
        timeLimit: 20,
        pointsMultiplier: 1,
      },
      {
        id: 'qq_3',
        question: 'Chiến thắng Bạch Đằng năm 938 gắn liền với vị anh hùng dân tộc nào?',
        options: ['Ngô Quyền', 'Lý Thường Kiệt', 'Trần Hưng Đạo', 'Đinh Bộ Lĩnh'],
        correctIndex: 0,
        timeLimit: 20,
        pointsMultiplier: 1,
      },
      {
        id: 'qq_4',
        question: 'Tổng ba góc trong một tam giác bất kỳ trên mặt phẳng luôn bằng:',
        options: ['90°', '120°', '360°', '180°'],
        correctIndex: 3,
        timeLimit: 15,
        pointsMultiplier: 1,
      },
      {
        id: 'qq_5',
        question: '[NHÂN ĐÔI ĐIỂM] Khí nào chiếm tỉ lệ thể tích lớn nhất trong không khí (~78%)?',
        options: ['Khí Oxygen (O₂)', 'Khí Nitrogen (N₂)', 'Khí Carbon dioxide (CO₂)', 'Hơi nước'],
        correctIndex: 1,
        timeLimit: 20,
        pointsMultiplier: 2,
      },
    ],
  },
];

/**
 * Smart parser for Vietnamese Word / plain-text multiple choice questions.
 * Supports:
 *   Câu 1: Nội dung câu hỏi?
 *   A. Đáp án 1
 *   *B. Đáp án 2 (dấu * đánh dấu đáp án đúng)
 *   C. Đáp án 3
 *   D. Đáp án 4
 * OR trailing line `Đáp án: B` / `ĐA: B`.
 */
export function parseBulkMultipleChoiceText(
  rawText: string,
  defaultTimeLimit = 20
): QuizQuestion[] {
  const lines = rawText
    .split(/\r?\n/)
    .flatMap((l) => splitInlineMultipleOptions(l))
    .map((l) => l.trim())
    .filter(Boolean);

  const results: QuizQuestion[] = [];
  let currentQuestionText = '';
  let currentOptions: string[] = [];
  let currentCorrectIdx = -1;

  const flushCurrent = () => {
    if (currentQuestionText && currentOptions.length >= 2) {
      results.push({
        id: `qq_${Date.now()}_${results.length}_${Math.random().toString(36).slice(2, 6)}`,
        question: currentQuestionText.replace(/^(?:câu\s*\d+\s*[:.)]\s*|\d+\s*[:.)]\s*)/i, '').trim() || currentQuestionText,
        options: currentOptions.slice(0, 4),
        correctIndex:
          currentCorrectIdx >= 0 && currentCorrectIdx < currentOptions.length
            ? currentCorrectIdx
            : 0,
        timeLimit: defaultTimeLimit,
        pointsMultiplier: 1,
      });
    }
    currentQuestionText = '';
    currentOptions = [];
    currentCorrectIdx = -1;
  };

  for (const line of lines) {
    // Check explicit answer line: "Đáp án: B" or "ĐA: C" or "Answer: A"
    const ansLineMatch = line.match(/^(?:đáp\s*án|đa|answer|đ\/a)\s*[:=]\s*([A-Da-d1-4])/i);
    if (ansLineMatch) {
      const token = ansLineMatch[1].toUpperCase();
      const mapIdx: Record<string, number> = {
        A: 0,
        B: 1,
        C: 2,
        D: 3,
        '1': 0,
        '2': 1,
        '3': 2,
        '4': 3,
      };
      if (mapIdx[token] !== undefined) {
        currentCorrectIdx = mapIdx[token];
      }
      continue;
    }

    // Check if single line contains inline A. ... B. ... C. ... D. ...
    const optStartMatch = line.match(/^(\*)?\s*([A-Da-d])\s*[.):]\s*(.+)$/);
    if (optStartMatch) {
      const isStarred = Boolean(optStartMatch[1]);
      const letter = optStartMatch[2].toUpperCase();
      let optContent = optStartMatch[3].trim();
      if (optContent.endsWith('*')) {
        optContent = optContent.slice(0, -1).trim();
        currentCorrectIdx = currentOptions.length;
      }
      if (isStarred) {
        currentCorrectIdx = currentOptions.length;
      }
      // If letter is 'A' and we already collected >=2 options, flush previous question first
      if (letter === 'A' && currentOptions.length >= 2) {
        flushCurrent();
      }
      currentOptions.push(optContent);
      continue;
    }

    // New question header or continuation
    const isNewQuestionHeader = /^(?:câu\s*\d+|bài\s*\d+|\d+\s*[.):])/i.test(line);
    if (isNewQuestionHeader && currentOptions.length >= 2) {
      flushCurrent();
      currentQuestionText = line;
    } else if (currentOptions.length >= 2) {
      flushCurrent();
      currentQuestionText = line;
    } else if (!currentQuestionText) {
      currentQuestionText = line;
    } else {
      currentQuestionText = `${currentQuestionText} ${line}`;
    }
  }

  flushCurrent();
  return results;
}

export const quizStorage = {
  getQuizSets(): QuizSet[] {
    if (typeof window === 'undefined') return DEFAULT_QUIZ_SETS;
    try {
      const raw = localStorage.getItem(QUIZ_SETS_KEY);
      if (!raw) {
        localStorage.setItem(QUIZ_SETS_KEY, JSON.stringify(DEFAULT_QUIZ_SETS));
        return DEFAULT_QUIZ_SETS;
      }
      const parsed = JSON.parse(raw) as QuizSet[];
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return DEFAULT_QUIZ_SETS;
      }
      return parsed;
    } catch {
      return DEFAULT_QUIZ_SETS;
    }
  },

  saveQuizSets(sets: QuizSet[]): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(QUIZ_SETS_KEY, JSON.stringify(sets));
    } catch (err) {
      console.error('Failed to save quiz sets', err);
    }
  },
};
