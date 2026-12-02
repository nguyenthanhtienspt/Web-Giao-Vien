import React from 'react';
import { Dice5, Users2, Timer, Trophy, Gift, Zap } from 'lucide-react';
import { TabId } from '../types';

interface TabsNavProps {
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
  isLightMode: boolean;
  scoreGroupCount?: number;
  isTimerRunning?: boolean;
}

export const TabsNav: React.FC<TabsNavProps> = ({
  activeTab,
  setActiveTab,
  isLightMode,
  isTimerRunning = false,
}) => {
  const tabs = [
    {
      id: 'random' as TabId,
      label: 'CHỌN NGẪU NHIÊN',
      icon: Dice5,
    },
    {
      id: 'groups' as TabId,
      label: 'CHIA NHÓM',
      icon: Users2,
    },
    {
      id: 'timer' as TabId,
      label: isTimerRunning ? 'ĐỒNG HỒ (CHẠY)' : 'ĐẾM NGƯỢC',
      icon: Timer,
    },
    {
      id: 'scores' as TabId,
      label: 'BẢNG ĐIỂM',
      icon: Trophy,
    },
    {
      id: 'rewards' as TabId,
      label: 'QUAY THƯỞNG',
      icon: Gift,
    },
    {
      id: 'quiz' as TabId,
      label: 'ĐẤU TRƯỜNG QR',
      icon: Zap,
    },
  ];

  return (
    <nav className="w-full px-4 sm:px-6 pt-2.5 pb-1.5">
      <div className="max-w-7xl mx-auto">
        <div
          className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 p-1.5 rounded-2xl ${
            isLightMode ? 'deck-surface-light' : 'deck-surface-dark'
          }`}
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const isRewards = tab.id === 'rewards';
            const isQuiz = tab.id === 'quiz';

            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-2 py-2.5 px-2.5 rounded-xl font-display font-extrabold text-xs sm:text-[13px] tracking-wide whitespace-nowrap cursor-pointer ${
                  isActive
                    ? isRewards
                      ? 'bg-tertiary text-on-tertiary shadow-md ring-1 ring-amber-300/40'
                      : isQuiz
                        ? 'bg-secondary text-on-secondary shadow-md ring-1 ring-emerald-300/40'
                        : 'bg-primary text-on-primary shadow-md ring-1 ring-white/15'
                    : isLightMode
                      ? 'text-light-muted hover:text-light-ink hover:bg-light-canvas'
                      : 'text-dark-muted hover:text-dark-ink hover:bg-dark-elevated/80'
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                    isActive
                      ? isRewards
                        ? 'bg-black/15 text-on-tertiary'
                        : 'bg-white/20 text-white'
                      : isLightMode
                        ? isRewards
                          ? 'bg-amber-100 text-amber-700'
                          : isQuiz
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-200/80 text-light-ink'
                        : isRewards
                          ? 'bg-amber-500/20 text-amber-400'
                          : isQuiz
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-dark-elevated text-dark-muted'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
};
