import React from 'react';
import {
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Sun,
  Moon,
  School,
  FolderOpen,
  Mic,
  FileSpreadsheet,
  RefreshCw,
} from 'lucide-react';
import { soundManager } from '../services/sound';
import { SavedClass } from '../types';
import { sortClassesByGrade } from '../services/classStorage';

interface HeaderProps {
  isSoundEnabled: boolean;
  setIsSoundEnabled: (enabled: boolean) => void;
  isLightMode: boolean;
  setIsLightMode: (light: boolean) => void;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  activeClass: SavedClass | null;
  savedClasses: SavedClass[];
  onSelectClass: (cls: SavedClass) => void;
  onOpenClassManager: () => void;
  onOpenNoiseMeter: () => void;
  sheetSyncStatus: 'locked' | 'idle' | 'syncing' | 'synced' | 'error';
  onOpenGoogleSheet: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isSoundEnabled,
  setIsSoundEnabled,
  isLightMode,
  setIsLightMode,
  isFullscreen,
  toggleFullscreen,
  activeClass,
  savedClasses,
  onSelectClass,
  onOpenClassManager,
  onOpenNoiseMeter,
  sheetSyncStatus,
  onOpenGoogleSheet,
}) => {
  const handleToggleSound = () => {
    const newState = soundManager.toggle();
    setIsSoundEnabled(newState);
  };

  return (
    <header
      className={`sticky top-0 z-30 px-4 sm:px-6 py-2.5 border-b backdrop-blur-md transition-colors duration-150 ${
        isLightMode
          ? 'bg-light-surface/95 border-slate-200/90 text-light-ink shadow-xs'
          : 'bg-dark-surface/92 border-slate-800/80 text-dark-ink shadow-[inset_0_-1px_0_rgba(255,255,255,0.04)]'
      }`}
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
        {/* Brand Zone */}
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-secondary flex items-center justify-center text-white font-display font-black text-base shadow-sm ring-1 ring-white/20">
            TL
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black tracking-tight font-display leading-none">
              TRỢ LÝ LỚP HỌC
            </h1>
          </div>
        </div>

        {/* Global Controls & Class Switcher */}
        <div className="flex items-center flex-wrap gap-2">
          {/* Active Class Switcher & Manager Button */}
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border ${
              isLightMode
                ? 'bg-light-elevated border-indigo-200/90 text-light-ink'
                : 'bg-dark-elevated border-slate-700/80 text-dark-ink'
            }`}
          >
            <School className={`w-4 h-4 shrink-0 ${isLightMode ? 'text-secondary' : 'text-emerald-400'}`} />
            <span className={`text-xs sm:text-sm font-bold hidden sm:inline ${isLightMode ? 'text-light-muted' : 'text-dark-muted'}`}>
              Lớp:
            </span>

            <select
              value={activeClass?.id || ''}
              onChange={(e) => {
                const found = savedClasses.find((c) => c.id === e.target.value);
                if (found) onSelectClass(found);
              }}
              aria-label="Chọn lớp học đã lưu"
              className={`text-xs sm:text-sm font-display font-black rounded-lg px-2 py-0.5 outline-none cursor-pointer tabular-nums ${
                isLightMode
                  ? 'bg-white border border-slate-300 text-primary'
                  : 'bg-dark-canvas border border-slate-700 text-emerald-300'
              }`}
            >
              {sortClassesByGrade(savedClasses).map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} ({cls.students.length || cls.studentCount} HS)
                </option>
              ))}
            </select>

            <button
              onClick={onOpenClassManager}
              className={`p-1 rounded-lg cursor-pointer ${
                isLightMode
                  ? 'hover:bg-indigo-200/60 text-primary'
                  : 'hover:bg-white/10 text-indigo-300 hover:text-white'
              }`}
              title="Quản lý / Thêm / Sửa danh sách các lớp đã lưu"
            >
              <FolderOpen className="w-4 h-4" />
            </button>
          </div>

          {/* Google Sheet Database Sync Button */}
          <button
            onClick={onOpenGoogleSheet}
            className={`px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 text-xs sm:text-sm font-bold cursor-pointer ${
              sheetSyncStatus === 'synced'
                ? isLightMode
                  ? 'bg-emerald-50 border-emerald-300 text-secondary'
                  : 'bg-emerald-950/60 border-emerald-700/80 text-emerald-300'
                : sheetSyncStatus === 'syncing'
                  ? isLightMode
                    ? 'bg-indigo-50 border-indigo-300 text-primary'
                    : 'bg-indigo-950/60 border-indigo-500/60 text-indigo-300'
                  : sheetSyncStatus === 'error'
                    ? isLightMode
                      ? 'bg-rose-50 border-rose-300 text-danger'
                      : 'bg-rose-950/60 border-rose-500/50 text-rose-300'
                    : isLightMode
                      ? 'bg-white hover:bg-slate-100 border-slate-300 text-light-ink'
                      : 'bg-dark-elevated hover:bg-slate-700 border-slate-700 text-dark-ink'
            }`}
            title="Đồng bộ dữ liệu với Google Sheet cá nhân của Thầy"
          >
            {sheetSyncStatus === 'syncing' ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <FileSpreadsheet className={`w-4 h-4 ${isLightMode ? 'text-secondary' : 'text-emerald-400'}`} />
            )}
            <span className="hidden md:inline">
              {sheetSyncStatus === 'syncing'
                ? 'Đang lưu...'
                : sheetSyncStatus === 'synced'
                  ? 'Sheet ✓'
                  : 'Google Sheet'}
            </span>
            {sheetSyncStatus !== 'locked' && sheetSyncStatus !== 'syncing' && (
              <span
                className={`w-2 h-2 rounded-full ${
                  sheetSyncStatus === 'error' ? 'bg-rose-500' : 'bg-emerald-500'
                }`}
              />
            )}
          </button>

          {/* Classroom Noise Meter Button */}
          <button
            onClick={onOpenNoiseMeter}
            className={`p-2 rounded-xl border flex items-center gap-1.5 text-xs font-bold cursor-pointer ${
              isLightMode
                ? 'bg-white hover:bg-slate-100 border-slate-300 text-light-ink'
                : 'bg-dark-elevated hover:bg-slate-700 border-slate-700 text-dark-ink'
            }`}
            title="Đồng hồ đo tiếng ồn lớp học"
          >
            <Mic className={`w-4 h-4 ${isLightMode ? 'text-amber-600' : 'text-tertiary'}`} />
            <span className="hidden xl:inline">Đo ồn</span>
          </button>

          {/* Sound toggle */}
          <button
            onClick={handleToggleSound}
            className={`p-2 rounded-xl border flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
              isSoundEnabled
                ? isLightMode
                  ? 'bg-emerald-50 border-emerald-300 text-secondary'
                  : 'bg-emerald-950/60 border-emerald-700/80 text-emerald-300'
                : isLightMode
                  ? 'bg-slate-100 border-slate-300 text-light-muted'
                  : 'bg-dark-elevated border-slate-700 text-dark-muted'
            }`}
            title={isSoundEnabled ? 'Đang bật âm thanh máy chiếu' : 'Đang tắt âm thanh'}
          >
            {isSoundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* Light/Dark Projector Mode */}
          <button
            onClick={() => setIsLightMode(!isLightMode)}
            className={`p-2 rounded-xl border cursor-pointer ${
              isLightMode
                ? 'bg-white border-slate-300 text-light-ink hover:bg-slate-100'
                : 'bg-dark-elevated border-slate-700 text-dark-ink hover:bg-slate-700'
            }`}
            title={isLightMode ? 'Chuyển sang Chế độ Máy chiếu Tối' : 'Chuyển sang Chế độ Máy chiếu Sáng'}
          >
            {isLightMode ? <Moon className="w-4 h-4 text-primary" /> : <Sun className="w-4 h-4 text-tertiary" />}
          </button>

          {/* Fullscreen toggle */}
          <button
            onClick={toggleFullscreen}
            className="px-3 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-on-primary font-display font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-sm cursor-pointer"
            title="Trình chiếu toàn màn hình (F11)"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
