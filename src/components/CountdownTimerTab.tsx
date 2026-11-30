import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, RotateCcw, Plus, Bell, Volume2, Sparkles, AlertTriangle, Maximize2, Minimize2 } from 'lucide-react';
import { soundManager } from '../services/sound';
import { TimerSnapshot } from '../types';

export interface ExternalTimerCommand {
  id: number;
  type: 'toggle' | 'reset' | 'startSeconds';
  seconds?: number;
}

interface CountdownTimerTabProps {
  isLightMode: boolean;
  isActive?: boolean;
  onSnapshotChange?: (snapshot: TimerSnapshot) => void;
  externalCommand?: ExternalTimerCommand | null;
}

export const CountdownTimerTab: React.FC<CountdownTimerTabProps> = ({
  isLightMode,
  isActive = true,
  onSnapshotChange,
  externalCommand,
}) => {
  // Duration in seconds (default 5 minutes = 300 seconds)
  const [initialDuration, setInitialDuration] = useState<number>(300);
  const [timeLeft, setTimeLeft] = useState<number>(300);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isTimeUp, setIsTimeUp] = useState<boolean>(false);
  const [tickAudioEnabled, setTickAudioEnabled] = useState<boolean>(true);
  const [isTimerFullscreen, setIsTimerFullscreen] = useState<boolean>(false);

  // Custom minute input
  const [customMinutes, setCustomMinutes] = useState<number>(5);

  const timerRef = useRef<number | null>(null);

  // Fullscreen toggle handler
  const toggleTimerFullscreen = () => {
    if (!isTimerFullscreen) {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      setIsTimerFullscreen(true);
    } else {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      setIsTimerFullscreen(false);
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsTimerFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // Timer interval handling
  useEffect(() => {
    if (isRunning) {
      timerRef.current = window.setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            // Timer reaches 0!
            setIsRunning(false);
            setIsTimeUp(true);
            soundManager.playTimeUpAlarm();
            return 0;
          }

          // In the last 5 seconds, tick
          if (prev <= 6 && tickAudioEnabled) {
            soundManager.playTimerTick();
          }

          return prev - 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [isRunning, tickAudioEnabled]);

  // Sync snapshot to parent for FloatingMiniTimer
  useEffect(() => {
    onSnapshotChange?.({
      timeLeft,
      initialDuration,
      isRunning,
      isTimeUp,
    });
  }, [timeLeft, initialDuration, isRunning, isTimeUp]);

  // Execute external timer commands (from FloatingMiniTimer or Quick Question Timer)
  const lastCommandIdRef = useRef<number>(0);
  useEffect(() => {
    if (!externalCommand || externalCommand.id === lastCommandIdRef.current) return;
    lastCommandIdRef.current = externalCommand.id;

    if (externalCommand.type === 'toggle') {
      togglePlayPause();
    } else if (externalCommand.type === 'reset') {
      handleReset();
    } else if (externalCommand.type === 'startSeconds' && externalCommand.seconds) {
      const secs = externalCommand.seconds;
      setInitialDuration(secs);
      setTimeLeft(secs);
      setIsTimeUp(false);
      setIsRunning(true);
    }
  }, [externalCommand]);

  // Keyboard shortcut: Spacebar / PageDown to Start / Pause, PageUp to Reset, F to toggle fullscreen, Esc to exit
  useEffect(() => {
    if (!isActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleTimerFullscreen();
        return;
      }
      if (e.key === 'Escape' && isTimerFullscreen) {
        e.preventDefault();
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        setIsTimerFullscreen(false);
        return;
      }
      if (e.code === 'Space' || e.key === 'PageDown') {
        e.preventDefault();
        togglePlayPause();
        return;
      }
      if (e.key === 'PageUp' && !isRunning) {
        e.preventDefault();
        handleReset();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, isRunning, timeLeft, initialDuration, isTimerFullscreen]);

  const togglePlayPause = () => {
    if (isTimeUp) {
      // If time was up, reset first
      setTimeLeft(initialDuration);
      setIsTimeUp(false);
      setIsRunning(true);
      return;
    }
    if (timeLeft === 0) {
      setTimeLeft(initialDuration);
      setIsRunning(true);
      return;
    }
    setIsRunning(!isRunning);
  };

  const handleReset = () => {
    setIsRunning(false);
    setTimeLeft(initialDuration);
    setIsTimeUp(false);
  };

  const handleSetPreset = (minutes: number) => {
    const seconds = minutes * 60;
    setIsRunning(false);
    setInitialDuration(seconds);
    setTimeLeft(seconds);
    setCustomMinutes(minutes);
    setIsTimeUp(false);
  };

  const handleAddExtraTime = (extraSeconds: number) => {
    setTimeLeft((prev) => prev + extraSeconds);
    setInitialDuration((prev) => prev + extraSeconds);
    if (isTimeUp) {
      setIsTimeUp(false);
      setIsRunning(true);
    }
  };

  const handleApplyCustomMinutes = () => {
    const mins = Math.max(1, Math.min(120, customMinutes));
    handleSetPreset(mins);
  };

  const handleTestAlarm = () => {
    soundManager.playTimeUpAlarm();
  };

  // Formatting MM:SS
  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const formattedMinutes = String(minutes).padStart(2, '0');
  const formattedSeconds = String(seconds).padStart(2, '0');

  // Percentage for progress ring
  const progressPercent = initialDuration > 0 ? (timeLeft / initialDuration) * 100 : 0;
  const strokeDashoffset = 880 - (880 * progressPercent) / 100;

  // Determine stage colors
  const isEmergency = timeLeft <= 10 && timeLeft > 0;
  const isWarning = timeLeft <= 60 && timeLeft > 10;

  const timerColorClass = isTimeUp
    ? isLightMode && !isTimerFullscreen
      ? 'text-danger animate-pulse'
      : 'text-rose-500 animate-pulse'
    : isEmergency
      ? isLightMode && !isTimerFullscreen
        ? 'text-danger animate-pulse'
        : 'text-rose-500 animate-pulse'
      : isWarning
        ? isLightMode && !isTimerFullscreen
          ? 'text-amber-600'
          : 'text-tertiary'
        : isLightMode && !isTimerFullscreen
          ? 'text-secondary'
          : 'text-emerald-400';

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col gap-4">
      {/* Top Presets Deck */}
      <div className={`px-4 py-3 rounded-2xl flex flex-wrap items-center justify-between gap-3 ${
        isLightMode ? 'deck-surface-light' : 'deck-surface-dark'
      }`}>
        <div className="flex items-center flex-wrap gap-1.5">
          <span className={`text-xs font-display font-extrabold uppercase tracking-wider mr-1.5 ${
            isLightMode ? 'text-light-muted' : 'text-dark-muted'
          }`}>
            Chọn nhanh:
          </span>
          {[1, 2, 3, 5, 10, 15, 20].map((m) => (
            <button
              key={m}
              onClick={() => handleSetPreset(m)}
              className={`px-3 sm:px-3.5 py-1.5 rounded-xl font-display font-black text-xs sm:text-sm cursor-pointer tabular-nums ${
                initialDuration === m * 60 && !isTimeUp
                  ? 'bg-primary text-on-primary shadow-sm'
                  : isLightMode
                    ? 'bg-light-canvas hover:bg-slate-200/80 text-light-ink border border-slate-200'
                    : 'bg-dark-elevated hover:bg-slate-700 text-dark-ink'
              }`}
            >
              {m} phút
            </button>
          ))}
        </div>

        {/* Custom Minutes Input & Audio Test */}
        <div className="flex items-center flex-wrap gap-2">
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={120}
              value={customMinutes}
              onChange={(e) => setCustomMinutes(Number(e.target.value))}
              aria-label="Nhập số phút đếm ngược"
              className={`w-16 px-2.5 py-1.5 rounded-xl border text-center font-display font-black text-sm tabular-nums outline-none ${
                isLightMode
                  ? 'bg-white border-slate-300 text-light-ink'
                  : 'bg-dark-canvas border-slate-700 text-dark-ink'
              }`}
            />
            <button
              onClick={handleApplyCustomMinutes}
              className="px-3 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-xs sm:text-sm font-bold cursor-pointer"
            >
              Đặt phút
            </button>
          </div>

          <button
            onClick={handleTestAlarm}
            className={`px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
              isLightMode
                ? 'bg-white hover:bg-slate-100 border-slate-300 text-light-ink'
                : 'bg-dark-elevated hover:bg-slate-700 border-slate-700 text-dark-ink'
            }`}
            title="Nghe thử chuông báo khi hết giờ"
          >
            <Bell className={`w-4 h-4 ${isLightMode ? 'text-amber-600' : 'text-tertiary'}`} />
            <span className="hidden sm:inline">Thử chuông</span>
          </button>

          {/* Fullscreen Button */}
          <button
            onClick={toggleTimerFullscreen}
            className={`px-3.5 py-1.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
              isTimerFullscreen
                ? 'bg-tertiary text-on-tertiary border-amber-400 shadow-sm'
                : isLightMode
                  ? 'bg-light-elevated hover:bg-indigo-100 border-indigo-200 text-primary'
                  : 'bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border-indigo-500/40'
            }`}
            title={isTimerFullscreen ? 'Thu nhỏ lại (Esc)' : 'Phóng to toàn màn hình máy chiếu (Phím F)'}
          >
            {isTimerFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isTimerFullscreen ? 'Thu nhỏ (Esc)' : 'Toàn màn hình (F)'}</span>
          </button>
        </div>
      </div>

      {/* Giant Projector Timer Display Stage */}
      <div className={
        isTimerFullscreen
          ? 'fixed inset-0 z-50 bg-dark-canvas p-4 sm:p-8 flex flex-col justify-between items-center w-screen h-screen overflow-y-auto text-dark-ink'
          : `rounded-[26px] p-8 sm:p-11 text-center flex flex-col items-center justify-center relative overflow-hidden ${
              isTimeUp
                ? isLightMode
                  ? 'bg-rose-50 border-2 border-danger shadow-xl ring-4 ring-rose-500/20'
                  : 'bg-rose-950/40 border-2 border-rose-500 shadow-2xl ring-4 ring-rose-500/20'
                : isLightMode
                  ? 'stage-surface-light'
                  : 'stage-surface-dark'
            }`
      }>
        {/* Fullscreen top control bar */}
        {isTimerFullscreen && (
          <div className="w-full max-w-5xl flex flex-wrap items-center justify-between gap-3 mb-4 bg-slate-900/90 border border-slate-800 px-4 py-3 rounded-2xl shadow-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-1.5 mr-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>CHỌN NHANH:</span>
              </span>
              {[1, 2, 3, 5, 10, 15, 20].map((m) => (
                <button
                  key={m}
                  onClick={() => handleSetPreset(m)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                    initialDuration === m * 60
                      ? 'bg-indigo-600 text-white shadow'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  {m}p
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setTickAudioEnabled(!tickAudioEnabled)}
                className={`px-3 py-1 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1 ${
                  tickAudioEnabled ? 'bg-indigo-600/30 text-indigo-300 border-indigo-500/40' : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{tickAudioEnabled ? 'Bật tích tắc' : 'Tắt tích tắc'}</span>
              </button>

              <button
                onClick={toggleTimerFullscreen}
                className="px-4 py-1.5 rounded-xl font-display font-black text-xs sm:text-sm bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-1.5 shadow-lg shadow-rose-600/30 transition-all cursor-pointer active:scale-95"
                title="Thu nhỏ lại (Phím Esc hoặc F)"
              >
                <Minimize2 className="w-4 h-4" />
                <span>Thu nhỏ (Esc)</span>
              </button>
            </div>
          </div>
        )}
        {/* Banner for Time's Up */}
        {isTimeUp && (
          <div className="mb-6 px-6 py-2 rounded-2xl bg-rose-600 text-white font-black text-2xl sm:text-3xl animate-bounce flex items-center gap-3 shadow-lg">
            <AlertTriangle className="w-8 h-8" />
            <span>HẾT GIỜ HOẠT ĐỘNG!</span>
          </div>
        )}

        {/* Circular Progress & Clock Container */}
        <div className={`relative flex items-center justify-center transition-all ${
          isTimerFullscreen
            ? 'w-80 h-80 sm:w-[460px] sm:h-[460px] my-auto'
            : 'w-72 h-72 sm:w-96 sm:h-96'
        }`}>
          {/* SVG Progress Circle */}
          <svg className="w-full h-full transform -rotate-90" viewBox="0 0 300 300">
            {/* Background track */}
            <circle
              cx="150"
              cy="150"
              r="140"
              className={isLightMode ? 'stroke-slate-200' : 'stroke-slate-800'}
              strokeWidth="12"
              fill="transparent"
            />
            {/* Dynamic progress bar */}
            <circle
              cx="150"
              cy="150"
              r="140"
              stroke="currentColor"
              strokeWidth="14"
              strokeDasharray="880"
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              fill="transparent"
              className={`transition-all duration-1000 ${
                isTimeUp
                  ? 'text-rose-500'
                  : isEmergency
                    ? 'text-rose-500'
                    : isWarning
                      ? 'text-amber-400'
                      : 'text-emerald-500'
              }`}
            />
          </svg>

          {/* Huge Numeric Digits inside circle */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className={`font-black font-display tabular-nums tracking-tighter leading-none ${
              isTimerFullscreen ? 'text-8xl sm:text-[11rem]' : 'text-7xl sm:text-9xl'
            } ${timerColorClass}`}>
              {formattedMinutes}:{formattedSeconds}
            </div>
            <div className={`font-bold mt-2 ${
              isLightMode && !isTimerFullscreen ? 'text-light-muted' : 'text-dark-muted'
            } ${isTimerFullscreen ? 'text-base sm:text-xl' : 'text-sm sm:text-base'}`}>
              {isTimeUp
                ? 'ĐÃ HẾT THỜI GIAN'
                : isRunning
                  ? 'ĐANG ĐẾM NGƯỢC...'
                  : 'ĐANG TẠM DỪNG'}
            </div>
          </div>
        </div>

        {/* Primary Controls */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:gap-5">
          {/* Play/Pause Button */}
          <button
            onClick={togglePlayPause}
            className={`px-10 sm:px-14 py-4 rounded-2xl font-black font-display text-2xl sm:text-3xl flex items-center gap-3 shadow-lg cursor-pointer ${
              isRunning
                ? 'bg-tertiary hover:bg-amber-400 text-on-tertiary'
                : 'bg-secondary hover:bg-emerald-600 text-on-secondary'
            }`}
          >
            {isRunning ? (
              <>
                <Pause className="w-8 h-8 fill-current" />
                <span>TẠM DỪNG</span>
              </>
            ) : (
              <>
                <Play className="w-8 h-8 fill-current" />
                <span>{timeLeft === 0 ? 'BẮT ĐẦU LẠI' : 'BẮT ĐẦU'}</span>
              </>
            )}
          </button>

          {/* Reset Button */}
          <button
            onClick={handleReset}
            className={`px-6 sm:px-7 py-4 rounded-2xl font-bold font-display text-lg flex items-center gap-2 border cursor-pointer ${
              isLightMode && !isTimerFullscreen
                ? 'bg-white hover:bg-slate-100 border-slate-300 text-light-ink'
                : 'bg-dark-elevated hover:bg-slate-700 border-slate-700 text-dark-ink'
            }`}
            title="Đặt lại về thời gian ban đầu"
          >
            <RotateCcw className="w-5 h-5" />
            <span>Đặt lại</span>
          </button>

          {/* Quick Extensions (+30s, +1m) */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleAddExtraTime(30)}
              className={`px-4 py-4 rounded-2xl border font-bold text-sm sm:text-base cursor-pointer ${
                isLightMode && !isTimerFullscreen
                  ? 'bg-light-elevated hover:bg-indigo-100 border-indigo-200 text-primary'
                  : 'bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border-indigo-500/40'
              }`}
              title="Cộng thêm 30 giây"
            >
              +30 giây
            </button>
            <button
              onClick={() => handleAddExtraTime(60)}
              className={`px-4 py-4 rounded-2xl border font-bold text-sm sm:text-base cursor-pointer ${
                isLightMode && !isTimerFullscreen
                  ? 'bg-light-elevated hover:bg-indigo-100 border-indigo-200 text-primary'
                  : 'bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border-indigo-500/40'
              }`}
              title="Cộng thêm 1 phút"
            >
              +1 phút
            </button>
          </div>
        </div>

        {/* Tip footer */}
        <div className={`mt-6 text-xs sm:text-sm font-medium flex items-center gap-2 flex-wrap justify-center ${
          isLightMode && !isTimerFullscreen ? 'text-light-muted' : 'text-dark-muted'
        }`}>
          <span>
            Phím tắt:{' '}
            <kbd className={`px-2 py-0.5 rounded font-mono font-bold text-xs ${
              isLightMode && !isTimerFullscreen
                ? 'bg-light-elevated text-primary border border-indigo-200'
                : 'bg-dark-elevated text-dark-ink border border-slate-700'
            }`}>
              Space
            </kbd>{' '}
            /{' '}
            <kbd className={`px-2 py-0.5 rounded font-mono font-bold text-xs ${
              isLightMode && !isTimerFullscreen
                ? 'bg-light-elevated text-primary border border-indigo-200'
                : 'bg-dark-elevated text-dark-ink border border-slate-700'
            }`}>
              PageDown
            </kbd>{' '}
            Bắt đầu · Tạm dừng
          </span>
        </div>
      </div>
    </div>
  );
};
