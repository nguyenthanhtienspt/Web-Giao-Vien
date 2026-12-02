/**
 * Shared types for Classroom Projector Assistant
 */

export type TabId = 'random' | 'groups' | 'timer' | 'scores' | 'rewards' | 'quiz';

export interface PrizeItem {
  id: string;
  name: string;
  /** null = unlimited spins; number >= 0 = remaining inventory */
  quantity: number | null;
  enabled: boolean;
}

export interface PrizeHistoryEntry {
  id: string;
  prizeName: string;
  studentName?: string;
  className?: string;
  timestamp: string;
}

export interface GroupItem {
  id: number;
  name: string;
  color: string;
  borderColor: string;
  bgColor: string;
  textColor: string;
  members: (number | string)[];
  leader?: number | string;
}

export interface GroupScore {
  id: number;
  name: string;
  score: number;
  color: string;
  badgeColor: string;
  leader?: number | string;
  memberCount?: number;
}

/**
 * Map of monthKey ("YYYY-MM") -> { [studentName]: number[] }
 * Stores each individual grade (e.g. [7, 8, 9]) earned by a student in that month.
 */
export type ClassMonthlyStudentScores = Record<string, Record<string, number[]>>;

/**
 * Parallel map of monthKey ("YYYY-MM") -> { [studentName]: string[] }
 * Stores short DD/MM date labels matching each grade index.
 */
export type ClassMonthlyGradeDates = Record<string, Record<string, string[]>>;

/**
 * Map of monthKey ("YYYY-MM") -> { [studentName]: remainingSpins }
 * Confirmed reward spins granted from the monthly leaderboard.
 */
export type ClassMonthlyRewardSpins = Record<string, Record<string, number>>;

export interface SavedClass {
  id: string;
  name: string;
  studentCount: number;
  students: string[];
  updatedAt: number;
}

export interface TimerSnapshot {
  timeLeft: number;
  initialDuration: number;
  isRunning: boolean;
  isTimeUp: boolean;
}

export interface ExerciseImageItem {
  id: string;
  /** Optional title or exercise prompt (e.g. "Bài 1: Tính góc x") */
  caption: string;
  /** Optional hidden answer for 1-click reveal on projector */
  answer?: string;
  /** Data URL (compressed WebP/JPEG) or external https:// URL */
  imageUrl: string;
  createdAt: number;
}

export interface ExerciseImageDeckState {
  enabled: boolean;
  /** Automatically advance to next image on each new student pick */
  autoAdvance: boolean;
  activeIndex: number;
  items: ExerciseImageItem[];
}

export interface QuizQuestion {
  id: string;
  question: string;
  /** Optional image reference (stored in exerciseImageStorage or https:// URL) */
  imageRef?: string;
  /** 2 to 4 answer options */
  options: string[];
  /** 0-based index of the correct option */
  correctIndex: number;
  /** Countdown duration in seconds (e.g. 15, 20, 30, 60) */
  timeLimit: number;
  /** 1 = Standard (1000 max), 2 = Double Points (2000 max) */
  pointsMultiplier: 1 | 2;
}

export interface QuizSet {
  id: string;
  title: string;
  gradeKey: 'chung' | 'khoi6' | 'khoi7' | 'khoi8' | 'khoi9';
  questions: QuizQuestion[];
  updatedAt: number;
}
