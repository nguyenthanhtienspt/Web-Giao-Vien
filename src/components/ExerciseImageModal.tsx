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
  FileText,
  Plus,
} from 'lucide-react';
import { ExerciseImageDeckState, ExerciseImageItem } from '../types';
import { compressExerciseImage } from '../services/exerciseImageStorage';
import { parseDocxFile } from '../services/docxQuizParser';
import { MathText, containsMathFormula } from './MathText';
import { MathToolbar } from './MathToolbar';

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
  const [textExerciseInput, setTextExerciseInput] = useState<string>('');
  const [textAnswerInput, setTextAnswerInput] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const [attachingItemIdx, setAttachingItemIdx] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const docxFileInputRef = useRef<HTMLInputElement | null>(null);
  const singleItemFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setEnabled(deck.items.length > 0 ? deck.enabled : true);
      setAutoAdvance(deck.autoAdvance);
      setActiveIndex(deck.activeIndex);
      setItems(deck.items);
      setUrlInput('');
      setTextExerciseInput('');
      setTextAnswerInput('');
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
        flashHint(customMsg || `Đã thêm ${added.length} bài tập hình ảnh!`);
      }
    } catch {
      flashHint('Không thể đọc file ảnh, vui lòng thử ảnh PNG/JPG khác.');
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const importFromDocxFile = async (file: File) => {
    setIsProcessing(true);
    try {
      const parsed = await parseDocxFile(file);
      if (parsed.exerciseDeckItems.length === 0) {
        flashHint('Không tìm thấy bài tập hoặc hình ảnh trong file Word (.docx) này.');
        return;
      }
      setItems((prev) => {
        const merged = [...prev, ...parsed.exerciseDeckItems];
        if (prev.length === 0) setActiveIndex(0);
        return merged;
      });
      setEnabled(true);
      const extras: string[] = [];
      if (parsed.equationCount > 0) extras.push(`${parsed.equationCount} công thức toán`);
      if (parsed.extractedImageCount > 0) extras.push(`${parsed.extractedImageCount} hình vẽ`);
      flashHint(
        `Đã chèn ${parsed.exerciseDeckItems.length} bài tập từ file Word${extras.length ? ` (${extras.join(', ')})` : ''}!`
      );
    } catch {
      flashHint('Không thể đọc file Word. Vui lòng chọn đúng định dạng .docx!');
    } finally {
      setIsProcessing(false);
      if (docxFileInputRef.current) docxFileInputRef.current.value = '';
    }
  };

  const handleAttachImageToExistingItem = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || attachingItemIdx === null) return;
    try {
      const compressed = await compressExerciseImage(file, 1350, 0.82);
      setItems((prev) =>
        prev.map((it, idx) => (idx === attachingItemIdx ? { ...it, imageUrl: compressed } : it))
      );
      flashHint('Đã đính kèm hình ảnh cho bài tập!');
    } finally {
      setAttachingItemIdx(null);
      if (singleItemFileRef.current) singleItemFileRef.current.value = '';
    }
  };

  const handleAddTextExercise = (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = textExerciseInput.trim();
    if (!prompt) return;
    const newItem: ExerciseImageItem = {
      id: `deck_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      caption: prompt,
      answer: textAnswerInput.trim(),
      imageUrl: '',
      createdAt: Date.now(),
    };
    setItems((prev) => {
      const merged = [...prev, newItem];
      if (prev.length === 0) setActiveIndex(0);
      return merged;
    });
    setEnabled(true);
    setTextExerciseInput('');
    setTextAnswerInput('');
    flashHint('Đã thêm bài tập chữ vào danh sách chiếu trước khi quay!');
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

  const clearItemImage = (idx: number) => {
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, imageUrl: '' } : it))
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
    const validItems = items.filter(
      (it) => Boolean(it.imageUrl) || it.caption.trim().length > 0
    );
    const safeIdx =
      validItems.length > 0 ? Math.min(Math.max(0, activeIndex), validItems.length - 1) : 0;
    onSaveDeck({
      enabled: validItems.length > 0 ? enabled : false,
      autoAdvance,
      activeIndex: safeIdx,
      items: validItems,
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
                SOẠN &amp; CHÈN BÀI TẬP TRƯỚC KHI QUAY NGẪU NHIÊN
              </h3>
              <p className="text-xs font-bold opacity-90">
                Đề bài hiện sẵn trên màn chiếu để cả lớp cùng suy nghĩ nháp trước · Sau đó mới bấm Quay gọi tên!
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
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 flex flex-col gap-3.5">
          {/* Mode Toggles */}
          <div
            className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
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
              <span>Chiếu bài tập trên sân khấu trước khi quay &amp; kèm theo tên học sinh</span>
            </label>

            <label
              className="flex items-center gap-2 text-xs font-bold cursor-pointer"
              title="Khi đóng bảng kết quả của học sinh vừa gọi, hệ thống tự chuyển sang Bài tiếp theo cho lượt quay mới"
            >
              <input
                type="checkbox"
                checked={autoAdvance}
                onChange={(e) => setAutoAdvance(e.target.checked)}
                className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
              />
              <span>Tự qua bài kế tiếp sau mỗi lượt gọi xong</span>
            </label>
          </div>

          {/* 1-Click Mathematical Symbol Keypad */}
          <MathToolbar isLightMode={isLightMode} compact defaultExpanded={false} />

          {/* 1. Quick Add Text Exercise */}
          <form
            onSubmit={handleAddTextExercise}
            className={`p-3.5 rounded-2xl border flex flex-col gap-2 ${
              isLightMode ? 'bg-amber-50/60 border-amber-200' : 'bg-amber-500/10 border-amber-500/30'
            }`}
          >
            <span className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 text-amber-500">
              <FileText className="w-3.5 h-3.5" />
              <span>Cách 1: Nhập nhanh đề bài dạng chữ</span>
            </span>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                value={textExerciseInput}
                onChange={(e) => setTextExerciseInput(e.target.value)}
                placeholder="Nhập đề bài / yêu cầu (VD: Bài 1: Giải phương trình 3x - 9 = 0)"
                className={`flex-1 px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold outline-none ${
                  isLightMode
                    ? 'bg-white border-slate-300 text-light-ink'
                    : 'bg-dark-surface border-slate-700 text-dark-ink'
                }`}
              />
              <input
                type="text"
                value={textAnswerInput}
                onChange={(e) => setTextAnswerInput(e.target.value)}
                placeholder="Đáp án ẩn (tùy chọn)"
                className={`sm:w-48 px-3 py-2 rounded-xl border text-xs outline-none ${
                  isLightMode
                    ? 'bg-white border-emerald-300 text-emerald-950'
                    : 'bg-dark-surface border-emerald-700/60 text-emerald-200'
                }`}
              />
              <button
                type="submit"
                disabled={!textExerciseInput.trim()}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-display font-black text-xs flex items-center justify-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm bài</span>
              </button>
            </div>
            {(containsMathFormula(textExerciseInput) || containsMathFormula(textAnswerInput)) && (
              <div
                className={`px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold flex flex-wrap items-center gap-x-3 gap-y-1 ${
                  isLightMode
                    ? 'bg-white border-emerald-300 text-slate-900'
                    : 'bg-slate-950/80 border-emerald-700/50 text-emerald-100'
                }`}
              >
                <span className="text-[11px] uppercase font-black text-emerald-500">Xem trước:</span>
                <MathText text={textExerciseInput} />
                {textAnswerInput && (
                  <span className="text-emerald-500">
                    ✓ <MathText text={textAnswerInput} />
                  </span>
                )}
              </div>
            )}
          </form>

          {/* 2. Dropzone + Ctrl+V Paste + File Picker for Exercise Images */}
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
              const docxFiles = dropped.filter((f) => f.name.toLowerCase().endsWith('.docx'));
              const imageFiles = dropped.filter((f) => f.type.startsWith('image/'));
              if (docxFiles.length > 0) {
                void importFromDocxFile(docxFiles[0]);
              }
              if (imageFiles.length > 0) {
                void appendImageFiles(imageFiles);
              }
            }}
            className={`p-4 rounded-2xl border-2 border-dashed text-center flex flex-col items-center gap-2 transition-colors ${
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
            <input
              ref={docxFileInputRef}
              type="file"
              accept=".docx"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFromDocxFile(f);
              }}
              className="hidden"
            />
            <input
              ref={singleItemFileRef}
              type="file"
              accept="image/*"
              onChange={handleAttachImageToExistingItem}
              className="hidden"
            />

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  docxFileInputRef.current?.click();
                }}
                disabled={isProcessing}
                aria-label="Tải file Word (.docx) tự lấy công thức toán, hình vẽ và tách từng bài tập"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-display font-black text-xs sm:text-sm flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>{isProcessing ? 'Đang đọc file Word...' : 'Chèn từ file Word (.docx)'}</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessing}
                className="px-4 py-2 rounded-xl bg-primary hover:bg-indigo-500 text-on-primary font-display font-black text-xs sm:text-sm flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>{isProcessing ? 'Đang xử lý...' : 'Chọn ảnh đề bài từ máy'}</span>
              </button>

              <div
                className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${
                  isLightMode
                    ? 'bg-white border-slate-300 text-light-ink'
                    : 'bg-dark-surface border-slate-700 text-amber-300'
                }`}
              >
                <ClipboardPaste className="w-4 h-4 shrink-0" />
                <span>Hoặc nhấn <strong>Ctrl + V</strong> để dán ảnh vừa chụp màn hình!</span>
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

          {/* Exercise List */}
          {items.length === 0 ? (
            <div
              className={`py-5 rounded-2xl border text-center text-xs sm:text-sm ${
                isLightMode
                  ? 'bg-slate-50 border-slate-200 text-light-muted'
                  : 'bg-dark-canvas/50 border-slate-800 text-dark-muted'
              }`}
            >
              Chưa có bài tập nào. Thầy có thể gõ đề bài ở trên hoặc chụp màn hình rồi nhấn{' '}
              <strong>Ctrl + V</strong> ngay!
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-black uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    Danh sách bài tập ({items.length} bài · Bấm chọn bài sẽ chiếu trước khi quay):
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

              <div className="flex flex-col gap-2.5 max-h-[32vh] overflow-y-auto pr-1">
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
                      {/* Thumbnail or Attach Image Slot */}
                      {item.imageUrl ? (
                        <div className="relative w-full sm:w-32 h-20 rounded-xl bg-white border border-slate-300 overflow-hidden shrink-0 flex items-center justify-center">
                          <img
                            src={item.imageUrl}
                            alt={item.caption || `Bài ${idx + 1}`}
                            onClick={() => setActiveIndex(idx)}
                            className="max-w-full max-h-full object-contain cursor-pointer"
                          />
                          {isCurrent && (
                            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-display font-black text-[10px] flex items-center gap-0.5 shadow">
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              <span>Chiếu</span>
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => clearItemImage(idx)}
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 text-white text-xs font-black flex items-center justify-center cursor-pointer shadow"
                            title="Gỡ ảnh khỏi bài này"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAttachingItemIdx(idx);
                            singleItemFileRef.current?.click();
                          }}
                          className={`w-full sm:w-32 h-20 rounded-xl border border-dashed shrink-0 flex flex-col items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
                            isLightMode
                              ? 'border-indigo-300 text-indigo-700 hover:bg-indigo-50'
                              : 'border-indigo-500/40 text-indigo-300 hover:bg-indigo-950/40'
                          }`}
                          title="Đính kèm thêm hình ảnh cho bài tập chữ này"
                        >
                          <ImagePlus className="w-4 h-4" />
                          <span>+ Gắn thêm ảnh</span>
                        </button>
                      )}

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
                            placeholder="Đề bài / Yêu cầu (VD: Bài 2a - Giải phương trình)"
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
                            placeholder="Đáp án ẩn tùy chọn (bấm 'Lật đáp án' mới hiện)"
                            className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs outline-none ${
                              isLightMode
                                ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                                : 'bg-emerald-950/25 border-emerald-800/50 text-emerald-200'
                            }`}
                          />
                        </div>
                      </div>

                      {/* Order & Select Actions */}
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
                            title="Xóa bài này"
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
            💡 Đề bài đang chọn sẽ hiện sẵn ngay trên Vòng quay / Trò chơi để cả lớp làm bài trước khi quay!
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
              <span>Chiếu lên sân khấu ({items.length} bài)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
