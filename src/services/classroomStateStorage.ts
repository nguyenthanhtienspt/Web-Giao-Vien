import {
  GroupItem,
  GroupScore,
  ClassMonthlyStudentScores,
  ClassMonthlyGradeDates,
  ClassMonthlyRewardSpins,
  PrizeItem,
  PrizeHistoryEntry,
  ExerciseImageItem,
  QuizSet,
} from '../types';
import { exerciseImageStorage } from './exerciseImageStorage';
import { quizStorage } from './quizStorage';

export const SCORE_GROUP_PALETTES = [
  { color: 'border-blue-500', badgeColor: 'bg-blue-600' },
  { color: 'border-emerald-500', badgeColor: 'bg-emerald-600' },
  { color: 'border-amber-500', badgeColor: 'bg-amber-600' },
  { color: 'border-rose-500', badgeColor: 'bg-rose-600' },
  { color: 'border-purple-500', badgeColor: 'bg-purple-600' },
  { color: 'border-cyan-500', badgeColor: 'bg-cyan-600' },
  { color: 'border-orange-500', badgeColor: 'bg-orange-600' },
  { color: 'border-pink-500', badgeColor: 'bg-pink-600' },
  { color: 'border-lime-500', badgeColor: 'bg-lime-600' },
  { color: 'border-teal-500', badgeColor: 'bg-teal-600' },
  { color: 'border-indigo-500', badgeColor: 'bg-indigo-600' },
  { color: 'border-fuchsia-500', badgeColor: 'bg-fuchsia-600' },
];

export const DEFAULT_QUESTIONS = [
  'Câu 1: Nêu nội dung trọng tâm của bài học hôm trước? | Học sinh nêu được từ khóa và ý chính của bài.',
  'Câu 2: Trình bày khái niệm hoặc công thức quan trọng nhất vừa học? | Phát biểu đúng định nghĩa và giải thích ký hiệu.',
  'Câu 3: Cho một ví dụ thực tế minh họa cho kiến thức trong bài? | Ví dụ gắn với đời sống hàng ngày và giải thích hợp lý.',
  'Câu 4: Giải thích nguyên nhân hoặc ý nghĩa của hiện tượng được nêu trong bài?',
  'Câu 5: Vận dụng kiến thức vừa học để giải quyết bài tập tình huống nhanh?',
  'Câu 6: So sánh điểm giống và khác nhau giữa hai khái niệm vừa tìm hiểu?',
];

const ABSENT_KEY = 'tro_ly_absent_by_class_v1';
const PICKED_KEY = 'tro_ly_picked_by_class_v1';
const SPLIT_GROUPS_KEY = 'tro_ly_split_groups_by_class_v1';
const SCOREBOARD_BY_CLASS_KEY = 'tro_ly_scoreboard_by_class_v1';
const STUDENT_MONTHLY_SCORES_KEY = 'tro_ly_student_monthly_scores_v1';
const STUDENT_GRADE_DATES_KEY = 'tro_ly_student_grade_dates_v1';
const LEGACY_SCOREBOARD_KEY = 'tro_ly_lop_hoc_scoreboard_v2';
const QUESTION_BANK_KEY = 'tro_ly_question_bank_v2';
const LEGACY_QUESTION_BANK_KEY = 'tro_ly_question_bank_v1';
const PRIZE_LIST_KEY = 'tro_ly_prize_list_v1';
const PRIZE_HISTORY_KEY = 'tro_ly_prize_history_v1';
const REWARD_SPINS_BY_CLASS_KEY = 'tro_ly_reward_spins_by_class_v1';

export const DEFAULT_PRIZES: PrizeItem[] = [
  { id: 'p_1', name: 'Bút bi may mắn 🖊️', quantity: 5, enabled: true },
  { id: 'p_2', name: 'Điểm 10 miệng xuất sắc 🌟', quantity: null, enabled: true },
  { id: 'p_3', name: 'Miễn 1 lần kiểm tra bài cũ 🛡️', quantity: 3, enabled: true },
  { id: 'p_4', name: 'Kẹo ngọt ngào 🍬', quantity: 10, enabled: true },
  { id: 'p_5', name: 'Thêm 1 lượt quay nữa 🔄', quantity: null, enabled: true },
  { id: 'p_6', name: 'Tràng pháo tay toàn lớp 👏', quantity: null, enabled: true },
  { id: 'p_7', name: 'Quyển vở mới 📓', quantity: 3, enabled: true },
  { id: 'p_8', name: 'Được chọn bạn trả lời tiếp 🤝', quantity: null, enabled: true },
];

export function parsePrizeLines(text: string): PrizeItem[] {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((line, idx) => {
    const pipeIdx = line.lastIndexOf('|');
    if (pipeIdx !== -1) {
      const namePart = line.slice(0, pipeIdx).trim();
      const qtyRaw = line.slice(pipeIdx + 1).trim();
      const parsedQty = parseInt(qtyRaw, 10);
      if (namePart && !isNaN(parsedQty) && parsedQty >= 0) {
        return {
          id: `prize_${Date.now()}_${idx}`,
          name: namePart,
          quantity: parsedQty,
          enabled: true,
        };
      }
    }
    return {
      id: `prize_${Date.now()}_${idx}`,
      name: line,
      quantity: null,
      enabled: true,
    };
  });
}

export function formatPrizesToLines(prizes: PrizeItem[]): string {
  return prizes
    .map((p) => (p.quantity !== null ? `${p.name} | ${p.quantity}` : p.name))
    .join('\n');
}

export type QuestionSetKey = 'chung' | 'khoi6' | 'khoi7' | 'khoi8' | 'khoi9';

export const QUESTION_SET_LABELS: Record<QuestionSetKey, string> = {
  chung: 'Dùng chung',
  khoi6: 'Khối 6',
  khoi7: 'Khối 7',
  khoi8: 'Khối 8',
  khoi9: 'Khối 9',
};

export function detectQuestionSetForClassName(className?: string): QuestionSetKey {
  if (!className) return 'chung';
  if (/6/.test(className)) return 'khoi6';
  if (/7/.test(className)) return 'khoi7';
  if (/8/.test(className)) return 'khoi8';
  if (/9/.test(className)) return 'khoi9';
  return 'chung';
}

/**
 * Find the `|` separator separating Question and Answer OUTSIDE math delimiters ($...$, \(...\))
 * so math expressions like `$|x - 3| = 5$` are NEVER accidentally split in half!
 */
function findAnswerPipeOutsideMath(text: string): number {
  let inDollar = false;
  let inParenMath = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const prev = i > 0 ? text[i - 1] : '';
    if (ch === '$' && prev !== '\\') {
      inDollar = !inDollar;
      continue;
    }
    if (ch === '(' && prev === '\\') {
      inParenMath = true;
      continue;
    }
    if (ch === ')' && prev === '\\') {
      inParenMath = false;
      continue;
    }
    if (ch === '|' && !inDollar && !inParenMath) {
      return i;
    }
  }
  return -1;
}

export function parseQuestionWithAnswer(rawLine: string): {
  question: string;
  answer: string | null;
  imageRef: string | null;
} {
  let working = rawLine.trim();
  let imageRef: string | null = null;

  const imgMatch = working.match(/\[img:([^\]]+)\]/i);
  if (imgMatch) {
    imageRef = imgMatch[1].trim() || null;
    working = working.replace(/\[img:[^\]]+\]/gi, '').trim();
  }

  const pipeIdx = findAnswerPipeOutsideMath(working);
  if (pipeIdx !== -1) {
    const q = working.slice(0, pipeIdx).trim();
    const a = working.slice(pipeIdx + 1).trim();
    return {
      question: q || working,
      answer: a.length > 0 ? a : null,
      imageRef,
    };
  }
  return { question: working, answer: null, imageRef };
}

export function attachImageRefToQuestionLine(
  rawLine: string,
  imageRef: string | null
): string {
  const cleaned = rawLine.replace(/\s*\[img:[^\]]+\]/gi, '').trim();
  if (!imageRef || !imageRef.trim()) return cleaned;
  return `${cleaned} [img:${imageRef.trim()}]`.trim();
}

export function getTodayShortLabel(): string {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}`;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = parseInt(yStr, 10) || new Date().getFullYear();
  const m = (parseInt(mStr, 10) || 1) - 1;
  const d = new Date(y, m + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const m = parseInt(mStr, 10);
  if (!yStr || isNaN(m)) return monthKey;
  return `Tháng ${String(m).padStart(2, '0')} / ${yStr}`;
}

export function normalizeGradeList(raw: unknown): number[] {
  if (Array.isArray(raw)) {
    return raw
      .map((v) => Number(v))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 10)
      .map((n) => Math.round(n * 100) / 100);
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw <= 10) {
    return [Math.round(raw * 100) / 100];
  }
  return [];
}

export function normalizeMonthlyScores(raw: unknown): ClassMonthlyStudentScores {
  if (!raw || typeof raw !== 'object') return {};
  const result: ClassMonthlyStudentScores = {};
  Object.entries(raw as Record<string, unknown>).forEach(([monthKey, monthVal]) => {
    if (!monthVal || typeof monthVal !== 'object') return;
    const cleanMonth: Record<string, number[]> = {};
    Object.entries(monthVal as Record<string, unknown>).forEach(([studentName, val]) => {
      const grades = normalizeGradeList(val);
      if (grades.length > 0) {
        cleanMonth[studentName] = grades;
      }
    });
    result[monthKey] = cleanMonth;
  });
  return result;
}

export function calcGradeStats(grades: number[]): {
  count: number;
  sum: number;
  avg: number;
  max: number;
} {
  if (!grades || grades.length === 0) {
    return { count: 0, sum: 0, avg: 0, max: 0 };
  }
  const sum = grades.reduce((acc, g) => acc + g, 0);
  const avg = Math.round((sum / grades.length) * 10) / 10;
  const max = Math.max(...grades);
  return {
    count: grades.length,
    sum: Math.round(sum * 100) / 100,
    avg,
    max,
  };
}

export interface QuestionBankState {
  enabled: boolean;
  avoidRepeat: boolean;
  autoMatchGrade: boolean;
  activeSet: QuestionSetKey;
  sets: Record<QuestionSetKey, string[]>;
  askedBySet: Record<QuestionSetKey, string[]>;
}

export function createDefaultQuestionSets(): Record<QuestionSetKey, string[]> {
  return {
    chung: [...DEFAULT_QUESTIONS],
    khoi6: [],
    khoi7: [],
    khoi8: [],
    khoi9: [],
  };
}

const MAX_CLOUD_CELL_IMAGE_CHARS = 44000;

export function flattenQuestionSetsForCloud(
  state: QuestionBankState,
  prizes?: PrizeItem[]
): string[] {
  const lines: string[] = [];
  const referencedImageIds = new Set<string>();

  (Object.keys(QUESTION_SET_LABELS) as QuestionSetKey[]).forEach((key) => {
    const arr = state.sets[key] || [];
    arr.forEach((q) => {
      const clean = q.trim();
      if (!clean) return;
      const parsed = parseQuestionWithAnswer(clean);
      if (
        parsed.imageRef &&
        !parsed.imageRef.startsWith('http://') &&
        !parsed.imageRef.startsWith('https://') &&
        !parsed.imageRef.startsWith('data:')
      ) {
        referencedImageIds.add(parsed.imageRef);
      }
      if (key === 'chung') {
        lines.push(clean);
      } else {
        lines.push(`[${key}] ${clean}`);
      }
    });
  });

  if (Array.isArray(prizes)) {
    prizes.forEach((p) => {
      const cleanName = p.name.trim();
      if (!cleanName) return;
      const offTag = p.enabled ? '' : '[off] ';
      const qtySuffix = p.quantity !== null ? ` | ${p.quantity}` : '';
      lines.push(`[qua_thuong] ${offTag}${cleanName}${qtySuffix}`);
    });
  }

  // Sync Question-attached images that fit safely inside Google Sheet 50k cell limit
  const storedMap = exerciseImageStorage.getAllStoredImagesMap();
  referencedImageIds.forEach((imgId) => {
    const dataUrl = storedMap[imgId];
    if (dataUrl && dataUrl.length <= MAX_CLOUD_CELL_IMAGE_CHARS) {
      lines.push(`[anh_bt] ${imgId} | ${dataUrl}`);
    }
  });

  // Sync Quick Exercise Image Deck items that fit safely inside 50k cell limit
  const deck = exerciseImageStorage.getDeck();
  if (deck.items.length > 0) {
    lines.push(
      `[cau_hinh_anh_bt] ${JSON.stringify({
        enabled: deck.enabled,
        autoAdvance: deck.autoAdvance,
        activeIndex: deck.activeIndex,
      })}`
    );
    deck.items.forEach((item) => {
      const hasValidText = item.caption.trim().length > 0;
      const hasCloudSafeImg =
        Boolean(item.imageUrl) && item.imageUrl.length <= MAX_CLOUD_CELL_IMAGE_CHARS;
      if (hasCloudSafeImg || (!item.imageUrl && hasValidText)) {
        const meta = JSON.stringify({
          id: item.id,
          caption: item.caption,
          answer: item.answer || '',
          createdAt: item.createdAt,
        });
        lines.push(`[bo_anh_bt] ${meta} | ${item.imageUrl || 'NONE'}`);
      }
    });
  }

  // Sync Multiple-Choice Live Quiz Sets (Kahoot mode) + their attached question images
  const quizSets = quizStorage.getQuizSets();
  quizSets.forEach((qs) => {
    qs.questions.forEach((qq) => {
      if (
        qq.imageRef &&
        !qq.imageRef.startsWith('http://') &&
        !qq.imageRef.startsWith('https://') &&
        !qq.imageRef.startsWith('data:')
      ) {
        const dUrl = storedMap[qq.imageRef];
        if (dUrl && dUrl.length <= MAX_CLOUD_CELL_IMAGE_CHARS && !referencedImageIds.has(qq.imageRef)) {
          referencedImageIds.add(qq.imageRef);
          lines.push(`[anh_bt] ${qq.imageRef} | ${dUrl}`);
        }
      }
    });
    const serialized = JSON.stringify(qs);
    if (serialized.length <= MAX_CLOUD_CELL_IMAGE_CHARS) {
      lines.push(`[bo_trac_nghiem] ${serialized}`);
    }
  });

  return lines;
}

export function parseCloudQuestionsAndPrizes(lines: string[]): {
  sets: Record<QuestionSetKey, string[]>;
  prizes: PrizeItem[] | null;
} {
  const sets: Record<QuestionSetKey, string[]> = {
    chung: [],
    khoi6: [],
    khoi7: [],
    khoi8: [],
    khoi9: [],
  };
  const parsedPrizes: PrizeItem[] = [];
  const cloudDeckItems: ExerciseImageItem[] = [];
  const cloudQuizSets: QuizSet[] = [];
  let cloudDeckCfg: { enabled?: boolean; autoAdvance?: boolean; activeIndex?: number } | null =
    null;

  lines.forEach((raw, idx) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return;

    const quizSetMatch = trimmed.match(/^\[bo_trac_nghiem\]\s*(\{.+)$/i);
    if (quizSetMatch) {
      try {
        const qs = JSON.parse(quizSetMatch[1].trim()) as QuizSet;
        if (qs && qs.id && Array.isArray(qs.questions)) {
          cloudQuizSets.push(qs);
        }
      } catch {
        // Ignore malformed quiz set JSON
      }
      return;
    }

    const qImgMatch = trimmed.match(/^\[anh_bt\]\s*([^|]+)\|\s*(.+)$/i);
    if (qImgMatch) {
      const imgId = qImgMatch[1].trim();
      const imgUrl = qImgMatch[2].trim();
      if (imgId && imgUrl) {
        exerciseImageStorage.saveImageData(imgId, imgUrl);
      }
      return;
    }

    const deckCfgMatch = trimmed.match(/^\[cau_hinh_anh_bt\]\s*(.+)$/i);
    if (deckCfgMatch) {
      try {
        cloudDeckCfg = JSON.parse(deckCfgMatch[1].trim());
      } catch {
        // Ignore malformed config
      }
      return;
    }

    const deckItemMatch = trimmed.match(/^\[bo_anh_bt\]\s*(\{.+?\})\s*\|\s*(.+)$/i);
    if (deckItemMatch) {
      try {
        const meta = JSON.parse(deckItemMatch[1]) as {
          id?: string;
          caption?: string;
          answer?: string;
          createdAt?: number;
        };
        const rawImg = deckItemMatch[2].trim();
        const imgUrl = rawImg === 'NONE' ? '' : rawImg;
        if (imgUrl || (meta.caption && meta.caption.trim())) {
          cloudDeckItems.push({
            id: meta.id || `deck_cloud_${idx}`,
            caption: String(meta.caption || ''),
            answer: meta.answer ? String(meta.answer) : undefined,
            imageUrl: imgUrl,
            createdAt: Number(meta.createdAt) || Date.now(),
          });
        }
      } catch {
        // Ignore malformed item
      }
      return;
    }

    const prizeMatch = trimmed.match(/^\[qua_thuong\]\s*(.+)$/i);
    if (prizeMatch) {
      let rest = prizeMatch[1].trim();
      let enabled = true;
      if (/^\[off\]\s*/i.test(rest)) {
        enabled = false;
        rest = rest.replace(/^\[off\]\s*/i, '').trim();
      }
      let quantity: number | null = null;
      let name = rest;
      const pipeIdx = rest.lastIndexOf('|');
      if (pipeIdx !== -1) {
        const namePart = rest.slice(0, pipeIdx).trim();
        const qtyVal = parseInt(rest.slice(pipeIdx + 1).trim(), 10);
        if (namePart && !isNaN(qtyVal) && qtyVal >= 0) {
          name = namePart;
          quantity = qtyVal;
        }
      }
      if (name) {
        parsedPrizes.push({
          id: `cloud_prize_${idx}`,
          name,
          quantity,
          enabled,
        });
      }
      return;
    }

    const match = trimmed.match(/^\[(chung|khoi6|khoi7|khoi8|khoi9)\]\s*(.+)$/i);
    if (match) {
      const key = match[1].toLowerCase() as QuestionSetKey;
      sets[key].push(match[2].trim());
    } else {
      sets.chung.push(trimmed);
    }
  });

  if (
    sets.chung.length === 0 &&
    sets.khoi6.length === 0 &&
    sets.khoi7.length === 0 &&
    sets.khoi8.length === 0 &&
    sets.khoi9.length === 0
  ) {
    sets.chung = [...DEFAULT_QUESTIONS];
  }

  if (cloudDeckItems.length > 0) {
    const cfg = (cloudDeckCfg || {}) as {
      enabled?: boolean;
      autoAdvance?: boolean;
      activeIndex?: number;
    };
    exerciseImageStorage.saveDeck({
      enabled: cfg.enabled !== false,
      autoAdvance: Boolean(cfg.autoAdvance),
      activeIndex: typeof cfg.activeIndex === 'number' ? cfg.activeIndex : 0,
      items: cloudDeckItems,
    });
  }

  if (cloudQuizSets.length > 0) {
    quizStorage.saveQuizSets(cloudQuizSets);
  }

  return {
    sets,
    prizes: parsedPrizes.length > 0 ? parsedPrizes : null,
  };
}

export function parseCloudQuestionsToSets(lines: string[]): Record<QuestionSetKey, string[]> {
  return parseCloudQuestionsAndPrizes(lines).sets;
}

export function createDefaultScoreGroups(count: number = 8): GroupScore[] {
  const safeCount = Math.max(2, Math.min(12, count));
  return Array.from({ length: safeCount }, (_, i) => {
    const p = SCORE_GROUP_PALETTES[i % SCORE_GROUP_PALETTES.length];
    return {
      id: i + 1,
      name: `Nhóm ${i + 1}`,
      score: 0,
      color: p.color,
      badgeColor: p.badgeColor,
    };
  });
}

export function convertSplitGroupsToScoreGroups(
  splitGroups: GroupItem[],
  existingScores?: GroupScore[]
): GroupScore[] {
  return splitGroups.map((g, idx) => {
    const p = SCORE_GROUP_PALETTES[idx % SCORE_GROUP_PALETTES.length];
    const prev = existingScores?.find((e) => e.id === g.id || e.name === g.name);
    return {
      id: g.id,
      name: g.name,
      score: prev ? prev.score : 0,
      color: g.borderColor || p.color,
      badgeColor: p.badgeColor,
      leader: g.leader,
      memberCount: g.members.length,
    };
  });
}

function readJsonMap<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonMap<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.error(`Failed to write ${key}`, e);
  }
}

export const classroomStateStorage = {
  // 1. Absent students per class
  getAbsentForClass(classId: string): string[] {
    const map = readJsonMap<Record<string, string[]>>(ABSENT_KEY, {});
    return Array.isArray(map[classId]) ? map[classId] : [];
  },

  saveAbsentForClass(classId: string, absentNames: string[]): void {
    const map = readJsonMap<Record<string, string[]>>(ABSENT_KEY, {});
    map[classId] = absentNames;
    writeJsonMap(ABSENT_KEY, map);
  },

  // 2. Picked history per class
  getPickedForClass(classId: string): { numbers: number[]; items: string[] } {
    const map = readJsonMap<Record<string, { numbers: number[]; items: string[] }>>(PICKED_KEY, {});
    return map[classId] || { numbers: [], items: [] };
  },

  savePickedForClass(classId: string, data: { numbers: number[]; items: string[] }): void {
    const map = readJsonMap<Record<string, { numbers: number[]; items: string[] }>>(PICKED_KEY, {});
    map[classId] = data;
    writeJsonMap(PICKED_KEY, map);
  },

  // 3. Split groups per class
  getSplitGroupsForClass(classId: string): GroupItem[] | null {
    const map = readJsonMap<Record<string, GroupItem[]>>(SPLIT_GROUPS_KEY, {});
    return Array.isArray(map[classId]) && map[classId].length > 0 ? map[classId] : null;
  },

  saveSplitGroupsForClass(classId: string, groups: GroupItem[]): void {
    const map = readJsonMap<Record<string, GroupItem[]>>(SPLIT_GROUPS_KEY, {});
    map[classId] = groups;
    writeJsonMap(SPLIT_GROUPS_KEY, map);
  },

  // 4. Scoreboard per class
  getScoreboardForClass(classId: string): GroupScore[] {
    const map = readJsonMap<Record<string, GroupScore[]>>(SCOREBOARD_BY_CLASS_KEY, {});
    if (Array.isArray(map[classId]) && map[classId].length > 0) {
      return map[classId];
    }
    // Migrate legacy single scoreboard once if map is completely empty
    if (Object.keys(map).length === 0) {
      const legacy = readJsonMap<GroupScore[] | null>(LEGACY_SCOREBOARD_KEY, null);
      if (Array.isArray(legacy) && legacy.length > 0) {
        map[classId] = legacy;
        writeJsonMap(SCOREBOARD_BY_CLASS_KEY, map);
        return legacy;
      }
    }
    return createDefaultScoreGroups(8);
  },

  saveScoreboardForClass(classId: string, groups: GroupScore[]): void {
    const map = readJsonMap<Record<string, GroupScore[]>>(SCOREBOARD_BY_CLASS_KEY, {});
    map[classId] = groups;
    writeJsonMap(SCOREBOARD_BY_CLASS_KEY, map);
  },

  // 4b. Individual student grades by month per class: classId -> { "YYYY-MM": { [studentName]: [7, 8, 9] } }
  getMonthlyScoresForClass(classId: string): ClassMonthlyStudentScores {
    const map = readJsonMap<Record<string, unknown>>(STUDENT_MONTHLY_SCORES_KEY, {});
    return normalizeMonthlyScores(map[classId]);
  },

  saveMonthlyScoresForClass(classId: string, monthlyScores: ClassMonthlyStudentScores): void {
    const map = readJsonMap<Record<string, ClassMonthlyStudentScores>>(STUDENT_MONTHLY_SCORES_KEY, {});
    map[classId] = monthlyScores;
    writeJsonMap(STUDENT_MONTHLY_SCORES_KEY, map);
  },

  // 4c. Optional short DD/MM date labels per student grade
  getMonthlyGradeDatesForClass(classId: string): ClassMonthlyGradeDates {
    const map = readJsonMap<Record<string, ClassMonthlyGradeDates>>(STUDENT_GRADE_DATES_KEY, {});
    const clsData = map[classId];
    return clsData && typeof clsData === 'object' ? clsData : {};
  },

  saveMonthlyGradeDatesForClass(classId: string, datesMap: ClassMonthlyGradeDates): void {
    const map = readJsonMap<Record<string, ClassMonthlyGradeDates>>(STUDENT_GRADE_DATES_KEY, {});
    map[classId] = datesMap;
    writeJsonMap(STUDENT_GRADE_DATES_KEY, map);
  },

  // 4d. Confirmed monthly reward spin counts per class: classId -> { "YYYY-MM": { [studentName]: remainingSpins } }
  getMonthlyRewardSpinsForClass(classId: string): ClassMonthlyRewardSpins {
    const map = readJsonMap<Record<string, ClassMonthlyRewardSpins>>(REWARD_SPINS_BY_CLASS_KEY, {});
    const clsData = map[classId];
    return clsData && typeof clsData === 'object' ? clsData : {};
  },

  saveMonthlyRewardSpinsForClass(classId: string, spinsMap: ClassMonthlyRewardSpins): void {
    const map = readJsonMap<Record<string, ClassMonthlyRewardSpins>>(REWARD_SPINS_BY_CLASS_KEY, {});
    map[classId] = spinsMap;
    writeJsonMap(REWARD_SPINS_BY_CLASS_KEY, map);
  },

  // 5. Question bank for Random Picker (multi-grade sets + answer reveal)
  getQuestionBank(): QuestionBankState {
    const emptyAsked: Record<QuestionSetKey, string[]> = {
      chung: [],
      khoi6: [],
      khoi7: [],
      khoi8: [],
      khoi9: [],
    };
    const fallback: QuestionBankState = {
      enabled: false,
      avoidRepeat: true,
      autoMatchGrade: true,
      activeSet: 'chung',
      sets: createDefaultQuestionSets(),
      askedBySet: emptyAsked,
    };

    const saved = readJsonMap<Partial<QuestionBankState> | null>(QUESTION_BANK_KEY, null);
    if (saved && saved.sets && typeof saved.sets === 'object') {
      const defaultSets = createDefaultQuestionSets();
      return {
        enabled: Boolean(saved.enabled),
        avoidRepeat: saved.avoidRepeat !== false,
        autoMatchGrade: saved.autoMatchGrade !== false,
        activeSet: (saved.activeSet as QuestionSetKey) || 'chung',
        sets: {
          chung: Array.isArray(saved.sets.chung) ? saved.sets.chung : defaultSets.chung,
          khoi6: Array.isArray(saved.sets.khoi6) ? saved.sets.khoi6 : [],
          khoi7: Array.isArray(saved.sets.khoi7) ? saved.sets.khoi7 : [],
          khoi8: Array.isArray(saved.sets.khoi8) ? saved.sets.khoi8 : [],
          khoi9: Array.isArray(saved.sets.khoi9) ? saved.sets.khoi9 : [],
        },
        askedBySet: {
          ...emptyAsked,
          ...(saved.askedBySet || {}),
        },
      };
    }

    // Migrate v1 question bank seamlessly if present
    const legacy = readJsonMap<{
      enabled?: boolean;
      avoidRepeat?: boolean;
      questions?: string[];
      asked?: string[];
    } | null>(LEGACY_QUESTION_BANK_KEY, null);

    if (legacy && Array.isArray(legacy.questions)) {
      const migrated: QuestionBankState = {
        enabled: Boolean(legacy.enabled),
        avoidRepeat: legacy.avoidRepeat !== false,
        autoMatchGrade: true,
        activeSet: 'chung',
        sets: {
          ...createDefaultQuestionSets(),
          chung: legacy.questions.length > 0 ? legacy.questions : DEFAULT_QUESTIONS,
        },
        askedBySet: {
          ...emptyAsked,
          chung: Array.isArray(legacy.asked) ? legacy.asked : [],
        },
      };
      writeJsonMap(QUESTION_BANK_KEY, migrated);
      return migrated;
    }

    return fallback;
  },

  saveQuestionBank(state: QuestionBankState): void {
    writeJsonMap(QUESTION_BANK_KEY, state);
  },

  // 6. Custom Teacher Prize List & Winner History
  getPrizeList(): PrizeItem[] {
    const saved = readJsonMap<PrizeItem[] | null>(PRIZE_LIST_KEY, null);
    if (!Array.isArray(saved) || saved.length === 0) {
      return [...DEFAULT_PRIZES];
    }
    return saved.map((item, idx) => ({
      id: item.id || `p_${idx}`,
      name: String(item.name || '').trim(),
      quantity:
        typeof item.quantity === 'number' && Number.isFinite(item.quantity)
          ? Math.max(0, Math.round(item.quantity))
          : null,
      enabled: item.enabled !== false,
    })).filter((p) => p.name.length > 0);
  },

  savePrizeList(prizes: PrizeItem[]): void {
    writeJsonMap(PRIZE_LIST_KEY, prizes);
  },

  getPrizeHistory(): PrizeHistoryEntry[] {
    const saved = readJsonMap<PrizeHistoryEntry[]>(PRIZE_HISTORY_KEY, []);
    return Array.isArray(saved) ? saved : [];
  },

  savePrizeHistory(entries: PrizeHistoryEntry[]): void {
    writeJsonMap(PRIZE_HISTORY_KEY, entries.slice(0, 100));
  },
};
