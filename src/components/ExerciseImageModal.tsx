import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  ImagePlus,
  Trash2,
  Check,
  Link2,
  ClipboardPaste,
  Eye,
  Sparkles,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { ExerciseImageDeckState, ExerciseImageItem } from '../types';
import { compressExerciseImage } from '../services/exerciseImageStorage';

interface ExerciseImageModalProps {
  isOpen: boolean;
  onClose: () => void;
  deck: ExerciseImageDeckState;
  onSaveDeck: (next: ExerciseImageDeckState) => void;
  isLightMode: boolean;
}

export const ExerciseImageModal: React.FC<ExerciseImageModalProps> = ({
  isOpen,
  onClose,
  deck,
  onSaveDeck,
  isLightMode,
}) => {
  const [enabled, setEnabled] = useState<boolean>(deck.enabled);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(deck.autoAdvance);
  const [activeIndex, setActiveIndex] = useState<number>(deck.activeIndex);
  const [items, setItems] = useState<ExerciseImageItem[]>(deck.items);
  const [urlInput, setUrlInput] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusHint, setStatusHint] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setEnabled(deck.items.length > 0 ? deck.enabled : true);
      setAutoAdvance(deck.autoAdvance);
      setActiveIndex(deck.activeIndex);
      setItems(deck.items);
      setUrlInput('');
      setStatusHint(null);
    }
  }, [isOpen, deck]);

  // Support Ctrl+V / Cmd+V clipboard image paste anywhere while modal is open
  useEffect(() => {
    if (!isOpen) return;

    const handlePaste = async (e: ClipboardEvent) => {
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;

      const imageFiles: File[] = [];
      for (let i = 0; i < clipItems.length; i++) {
        const item = clipItems[i];
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        await appendImageFiles(imageFiles, 'Đã dán ảnh bài tập từ bộ nhớ tạm (Ctrl+V)!');
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  });

  if (!isOpen) return null;

  const flashHint = (msg: string) => {
    setStatusHint(msg);
    window.setTimeout(() => setStatusHint(null), 2800);
  };

  const appendImageFiles = async (files: File[], customMsg?: string) => {
    if (files.length === 0) return;
    setIsProcessing(true);
    try {
      const added: ExerciseImageItem[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith('image/')) continue;
        const compressed = await compressExerciseImage(file, 1350, 0.82);
        const cleanFileName = file.name
          ? file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
          : '';
        const nextNum = items.length + added.length + 1;
        added.push({
          id: `deck_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${i}`,
          caption:
            cleanFileName && !/^image|^screenshot|^clipboard/i.test(cleanFileName)
              ? cleanFileName
              : `Bài tập ${nextNum}`,
          answer: '',
          imageUrl: compressed,
          createdAt: Date.now() + i,
        });
      }

      if (added.length > 0) {
        setItems((prev) => {
          const merged = [...prev, ...added];
          if (prev.length === 0) {
            setActiveIndex(0);
          }
          return merged;
        });
        setEnabled(true);
        flashHint(customMsg || `Đã thêm ${added.length} hình ảnh bài tập!`);
      }
    } catch {
      flashHint('Không thể đọc file ảnh, vui lòng thử ảnh PNG/JPG khác.');
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddByUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\/.+/i.test(trimmed) && !trimmed.startsWith('data:image/')) {
      flashHint('Vui lòng dán đường dẫn ảnh bắt đầu bằng https://...');
      return;
    }
    const nextNum = items.length + 1;
    const newItem: ExerciseImageItem = {
      id: `deck_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      caption: `Bài tập ${nextNum}`,
      answer: '',
      imageUrl: trimmed,
      createdAt: Date.now(),
    };
    setItems((prev) => [...prev, newItem]);
    if (items.length === 0) setActiveIndex(0);
    setEnabled(true);
    setUrlInput('');
    flashHint('Đã thêm ảnh bài tập từ liên kết!');
  };

  const updateItemField = (
    idx: number,
    field: 'caption' | 'answer',
    val: string
  ) => {
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it))
    );
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [picked] = next.splice(idx, 1);
    next.splice(target, 0, picked);
    setItems(next);
    if (activeIndex === idx) setActiveIndex(target);
    else if (activeIndex === target) setActiveIndex(idx);
  };

  const removeItem = (idx: number) => {
    const next = items.filter((_, i) => i !== idx);
    setItems(next);
    if (activeIndex >= next.length) {
      setActiveIndex(Math.max(0, next.length - 1));
    }
    if (next.length === 0) {
      setEnabled(false);
    }
  };

  const handleSave = () => {
    const safeIdx =
      items.length > 0 ? Math.min(Math.max(0, activeIndex), items.length - 1) : 0;
    onSaveDeck({
      enabled: items.length > 0 ? enabled : false,
      autoAdvance,
      activeIndex: safeIdx,
      items,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
      <div
        className={`w-full max-w-3xl rounded-[26px] border-4 border-primary overflow-hidden shadow-2xl flex flex-col max-h-[92vh] motion-spotlight ${
          isLightMode ? 'bg-light-surface text-light-ink' : 'bg-dark-surface text-dark-ink'
        }`}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 bg-primary text-on-primary flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <ImagePlus className="w-7 h-7 shrink-0" />
            <div>
              <h3 className="text-base sm:text-xl font-display font-black uppercase">
                CHÈN HÌNH ẢNH BÀI TẬP KHI GỌI TÊN HỌC SINH
              </h3>
              <p className="text-xs font-bold opacity-90">
                Chụp màn hình đề bài từ Word / PDF / SGK rồi bấm Ctrl+V để dán ngay · Hiển thị rõ nét trên màn chiếu
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 flex flex-col gap-4">
          {/* Mode Toggles */}
          <div
            className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
              isLightMode ? 'bg-light-canvas border-slate-200' : 'bg-dark-canvas/70 border-slate-800'
            }`}
          >
            <label className="flex items-center gap-2 text-xs sm:text-sm font-black cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
              />
              <span>Hiện ảnh bài tập khi gọi trúng học sinh</span>
            </label>

            <label
              className="flex items-center gap-2 text-xs font-bold cursor-pointer"
              title="Nếu có nhiều ảnh (Bài 1, Bài 2, Bài 3...), mỗi lượt gọi học sinh mới sẽ tự động chuyển sang ảnh bài kế tiếp"
            >
              <input
                type="checkbox"
                checked={autoAdvance}
                onChange={(e) => setAutoAdvance(e.target.checked)}
                className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
              />
              <span>Tự chuyển sang ảnh kế tiếp sau mỗi lượt gọi</span>
            </label>
          </div>

          {/* Dropzone + Ctrl+V Paste + File Picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const dropped = Array.from(e.dataTransfer.files || []);
              void appendImageFiles(dropped);
            }}
            className={`p-5 rounded-2xl border-2 border-dashed text-center flex flex-col items-center gap-2.5 transition-colors ${
              isDragging
                ? 'border-secondary bg-emerald-500/15'
                : isLightMode
                  ? 'border-indigo-300 bg-indigo-50/50 hover:bg-indigo-50/90'
                  : 'border-indigo-500/40 bg-indigo-950/25 hover:bg-indigo-950/40'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                const selected = Array.from(e.target.files || []);
                void appendImageFiles(selected);
              }}
              className="hidden"
            />

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessing}
                className="px-4 py-2.5 rounded-xl bg-primary hover:bg-indigo-500 text-on-primary font-display font-black text-xs sm:text-sm flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>{isProcessing ? 'Đang nén ảnh sắc nét...' : 'Chọn ảnh bài tập từ máy (1 hoặc nhiều ảnh)'}</span>
              </button>

              <div
                className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${
                  isLightMode
                    ? 'bg-white border-slate-300 text-light-ink'
                    : 'bg-dark-surface border-slate-700 text-amber-300'
                }`}
              >
                <ClipboardPaste className="w-4 h-4 shrink-0" />
                <span>Hoặc bấm <strong>Ctrl + V</strong> (Cmd + V) để dán ảnh vừa chụp màn hình!</span>
              </div>
            </div>

            {/* Optional URL input */}
            <form onSubmit={handleAddByUrl} className="w-full max-w-xl flex items-center gap-2 mt-1">
              <div className="relative flex-1">
                <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="Hoặc dán link ảnh trực tuyến (https://...)"
                  className={`w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs outline-none ${
                    isLightMode
                      ? 'bg-white border-slate-300 text-light-ink'
                      : 'bg-dark-surface border-slate-700 text-dark-ink'
                  }`}
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-secondary hover:bg-emerald-600 text-on-secondary text-xs font-bold cursor-pointer shrink-0"
              >
                + Thêm link
              </button>
            </form>
          </div>

          {statusHint && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 text-xs font-black text-center">
              ✨ {statusHint}
            </div>
          )}

          {/* Exercise Image List */}
          {items.length === 0 ? (
            <div
              className={`py-6 rounded-2xl border text-center text-xs sm:text-sm ${
                isLightMode
                  ? 'bg-slate-50 border-slate-200 text-light-muted'
                  : 'bg-dark-canvas/50 border-slate-800 text-dark-muted'
              }`}
            >
              Chưa có hình ảnh bài tập nào. Thầy có thể cắt ảnh đề bài bằng{' '}
              <strong>Win + Shift + S</strong> (hoặc <strong>Cmd + Shift + 4</strong>) rồi bấm{' '}
              <strong>Ctrl + V</strong> ngay tại đây!
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-black uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    Danh sách ảnh bài tập ({items.length} ảnh · Bấm chọn ảnh sẽ chiếu tiếp theo):
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setItems([]);
                    setActiveIndex(0);
                    setEnabled(false);
                  }}
                  className="text-rose-500 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa tất cả</span>
                </button>
              </div>

              <div className="flex flex-col gap-2.5 max-h-[36vh] overflow-y-auto pr-1">
                {items.map((item, idx) => {
                  const isCurrent = idx === activeIndex;
                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-2xl border-2 flex flex-col sm:flex-row items-start sm:items-center gap-3 transition-all ${
                        isCurrent
                          ? isLightMode
                            ? 'bg-amber-50/90 border-amber-400 shadow-xs'
                            : 'bg-amber-500/10 border-amber-400/70 shadow-xs'
                          : isLightMode
                            ? 'bg-white border-slate-200'
                            : 'bg-dark-canvas/60 border-slate-800'
                      }`}
                    >
                      {/* Clickable Thumbnail */}
                      <button
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        className="relative w-full sm:w-36 h-24 rounded-xl bg-white border border-slate-300 overflow-hidden shrink-0 flex items-center justify-center cursor-pointer group"
                        title="Bấm để chọn chiếu bài tập này cho học sinh tiếp theo"
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.caption || `Bài ${idx + 1}`}
                          className="max-w-full max-h-full object-contain"
                        />
                        {isCurrent && (
                          <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 font-display font-black text-[10px] flex items-center gap-1 shadow">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Đang chọn</span>
                          </span>
                        )}
                      </button>

                      {/* Caption & Optional Hidden Answer */}
                      <div className="flex-1 w-full flex flex-col gap-2 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-primary/15 text-indigo-400 font-display font-black text-xs shrink-0">
                            #{idx + 1}
                          </span>
                          <input
                            type="text"
                            value={item.caption}
                            onChange={(e) => updateItemField(idx, 'caption', e.target.value)}
                            placeholder="Tiêu đề / Yêu cầu ngắn (VD: Bài 2a - Giải phương trình)"
                            className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold outline-none ${
                              isLightMode
                                ? 'bg-white border-slate-300 text-light-ink'
                                : 'bg-dark-surface border-slate-700 text-dark-ink'
                            }`}
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <Eye className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <input
                            type="text"
                            value={item.answer || ''}
                            onChange={(e) => updateItemField(idx, 'answer', e.target.value)}
                            placeholder="Đáp án ẩn tùy chọn (bấm 'Lật đáp án' trên màn chiếu mới hiện)"
                            className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs outline-none ${
                              isLightMode
                                ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                                : 'bg-emerald-950/25 border-emerald-800/50 text-emerald-200'
                            }`}
                          />
                        </div>
                      </div>

                      {/* Order & Delete Actions */}
                      <div className="flex sm:flex-col items-center gap-1 shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => setActiveIndex(idx)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                            isCurrent
                              ? 'bg-tertiary text-on-tertiary'
                              : isLightMode
                                ? 'bg-slate-100 hover:bg-slate-200 text-light-ink'
                                : 'bg-dark-elevated hover:bg-slate-700 text-dark-ink'
                          }`}
                        >
                          {isCurrent ? 'Đang chiếu' : 'Chọn chiếu'}
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveItem(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded-lg hover:bg-slate-500/20 disabled:opacity-30 cursor-pointer"
                            title="Đưa lên trước"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveItem(idx, 1)}
                            disabled={idx === items.length - 1}
                            className="p-1 rounded-lg hover:bg-slate-500/20 disabled:opacity-30 cursor-pointer"
                            title="Đưa xuống sau"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(idx)}
                            className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                            title="Xóa ảnh này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className={`px-4 sm:px-5 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 shrink-0 ${
            isLightMode ? 'bg-light-canvas border-slate-200' : 'bg-dark-canvas/60 border-slate-800'
          }`}
        >
          <span className={`text-xs font-bold ${isLightMode ? 'text-light-muted' : 'text-dark-muted'}`}>
            💡 Mẹo nhanh: Ngay ngoài màn hình Gọi Tên, Thầy cũng có thể nhấn <strong>Ctrl + V</strong> để dán nhanh ảnh vừa chụp!
          </span>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-xl border text-xs sm:text-sm font-bold cursor-pointer ${
                isLightMode
                  ? 'border-slate-300 text-light-ink hover:bg-slate-200/60'
                  : 'border-slate-700 text-dark-ink hover:bg-dark-elevated'
              }`}
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 rounded-xl bg-secondary hover:bg-emerald-600 text-on-secondary font-display font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Lưu &amp; Áp dụng ({items.length} ảnh)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
