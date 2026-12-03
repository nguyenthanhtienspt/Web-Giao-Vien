import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  HelpCircle,
  FileSpreadsheet,
  RotateCcw,
  Check,
  Eye,
  ImagePlus,
  Trash2,
  List,
  FileText,
  Plus,
  Download,
} from 'lucide-react';
import {
  QuestionBankState,
  QuestionSetKey,
  QUESTION_SET_LABELS,
  DEFAULT_QUESTIONS,
  parseQuestionWithAnswer,
  attachImageRefToQuestionLine,
} from '../services/classroomStateStorage';
import {
  compressExerciseImage,
  exerciseImageStorage,
} from '../services/exerciseImageStorage';
import { parseDocxFile } from '../services/docxQuizParser';
import { MathText, containsMathFormula } from './MathText';
import { MathToolbar } from './MathToolbar';

interface QuestionBankModalProps {
  isOpen: boolean;
  onClose: () => void;
  questionBank: QuestionBankState;
  activeClassName?: string;
  onSaveQuestionBank: (next: QuestionBankState) => void;
  isLightMode: boolean;
}

export const QuestionBankModal: React.FC<QuestionBankModalProps> = ({
  isOpen,
  onClose,
  questionBank,
  onSaveQuestionBank,
  isLightMode,
}) => {
  const [editingSet, setEditingSet] = useState<QuestionSetKey>(questionBank.activeSet || 'chung');
  const [editorView, setEditorView] = useState<'text' | 'visual'>('visual');
  const [setsDraft, setSetsDraft] = useState<Record<QuestionSetKey, string>>(() => ({
    chung: (questionBank.sets.chung || []).join('\n'),
    khoi6: (questionBank.sets.khoi6 || []).join('\n'),
    khoi7: (questionBank.sets.khoi7 || []).join('\n'),
    khoi8: (questionBank.sets.khoi8 || []).join('\n'),
    khoi9: (questionBank.sets.khoi9 || []).join('\n'),
  }));
  const [enabled, setEnabled] = useState(questionBank.enabled);
  const [avoidRepeat, setAvoidRepeat] = useState(questionBank.avoidRepeat);
  const [autoMatchGrade, setAutoMatchGrade] = useState(questionBank.autoMatchGrade);
  const [, setImageStoreTick] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const questionImgInputRef = useRef<HTMLInputElement | null>(null);
  const [attachingLineIdx, setAttachingLineIdx] = useState<number | null>(null);

  useEffect(() => {
    return exerciseImageStorage.subscribe(() => {
      setImageStoreTick((t) => t + 1);
    });
  }, []);

  useEffect(() => {
    if (isOpen) {
      setEditingSet(questionBank.activeSet || 'chung');
      setSetsDraft({
        chung: (questionBank.sets.chung || []).join('\n'),
        khoi6: (questionBank.sets.khoi6 || []).join('\n'),
        khoi7: (questionBank.sets.khoi7 || []).join('\n'),
        khoi8: (questionBank.sets.khoi8 || []).join('\n'),
        khoi9: (questionBank.sets.khoi9 || []).join('\n'),
      });
      setEnabled(questionBank.enabled);
      setAvoidRepeat(questionBank.avoidRepeat);
      setAutoMatchGrade(questionBank.autoMatchGrade);
    }
  }, [isOpen, questionBank]);

  if (!isOpen) return null;

  const currentText = setsDraft[editingSet] || '';
  const currentLines = currentText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const updateCurrentText = (val: string) => {
    setSetsDraft((prev) => ({
      ...prev,
      [editingSet]: val,
    }));
  };

  const updateLinesArray = (nextLines: string[]) => {
    updateCurrentText(nextLines.join('\n'));
  };

  const attachImageFileToQuestion = async (lineIdx: number, file: File) => {
    if (!file.type.startsWith('image/')) return;
    const compressed = await compressExerciseImage(file, 1300, 0.8);
    const imgId = `qimg_${editingSet}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    exerciseImageStorage.saveImageData(imgId, compressed);

    const lines = [...currentLines];
    if (lineIdx >= 0 && lineIdx < lines.length) {
      lines[lineIdx] = attachImageRefToQuestionLine(lines[lineIdx], imgId);
    } else {
      const nextNum = lines.length + 1;
      lines.push(`Câu ${nextNum}: Giải bài tập trong hình bên? [img:${imgId}]`);
    }
    updateLinesArray(lines);
    setEnabled(true);
  };

  const handleQuestionImageInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const targetIdx = attachingLineIdx !== null ? attachingLineIdx : -1;
      await attachImageFileToQuestion(targetIdx, file);
    } finally {
      setAttachingLineIdx(null);
      if (questionImgInputRef.current) questionImgInputRef.current.value = '';
    }
  };

  const removeQuestionImageAt = (lineIdx: number) => {
    const lines = [...currentLines];
    if (!lines[lineIdx]) return;
    const parsed = parseQuestionWithAnswer(lines[lineIdx]);
    if (parsed.imageRef && parsed.imageRef.startsWith('qimg_')) {
      exerciseImageStorage.removeImageData(parsed.imageRef);
    }
    lines[lineIdx] = attachImageRefToQuestionLine(lines[lineIdx], null);
    updateLinesArray(lines);
  };

  const updateQuestionLineFields = (
    lineIdx: number,
    newQuestion: string,
    newAnswer: string
  ) => {
    const lines = [...currentLines];
    const existing = parseQuestionWithAnswer(lines[lineIdx] || '');
    const base = newAnswer.trim()
      ? `${newQuestion} | ${newAnswer}`
      : newQuestion;
    lines[lineIdx] = attachImageRefToQuestionLine(base, existing.imageRef);
    updateLinesArray(lines);
  };

  const deleteQuestionLine = (lineIdx: number) => {
    const lines = [...currentLines];
    const parsed = parseQuestionWithAnswer(lines[lineIdx] || '');
    if (parsed.imageRef && parsed.imageRef.startsWith('qimg_')) {
      exerciseImageStorage.removeImageData(parsed.imageRef);
    }
    lines.splice(lineIdx, 1);
    updateLinesArray(lines);
  };

  const addBlankQuestionCard = () => {
    const nextNum = currentLines.length + 1;
    updateLinesArray([...currentLines, `Câu ${nextNum}: Nhập nội dung câu hỏi...`]);
  };

  const handleDownloadQuestionTemplate = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const rows = [
      ['Câu hỏi kiểm tra bài cũ', 'Đáp án gợi ý (Tùy chọn - để ẩn trên màn chiếu)'],
      ['Câu 1: Phát biểu định luật Ôm và viết hệ thức?', 'I = U / R'],
      ['Câu 2: Nêu công thức tính diện tích hình tam giác?', 'S = (a × h) / 2'],
      ['Câu 3: Nêu ý nghĩa lịch sử của chiến thắng Bạch Đằng năm 938?', 'Chấm dứt hơn 1000 năm Bắc thuộc, mở ra thời kỳ độc lập tự chủ.'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 56 }, { wch: 52 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Ngan_Hang_Cau_Hoi');
    XLSX.writeFile(wb, 'Mau_Ngan_Hang_Cau_Hoi.xlsx');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.docx')) {
        const parsed = await parseDocxFile(file);
        if (parsed.plainLinesForQuestionBank.length > 0) {
          const existing = currentLines;
          updateLinesArray([...existing, ...parsed.plainLinesForQuestionBank]);
          setEnabled(true);
        }
      } else if (lower.endsWith('.txt')) {
        const raw = await file.text();
        updateCurrentText(raw);
      } else {
        const XLSX = await import('xlsx');
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1 });
        const extracted: string[] = [];
        rows.forEach((r, idx) => {
          const cells = (r || []).map((c) => String(c ?? '').trim()).filter(Boolean);
          if (cells.length === 0) return;
          if (idx === 0 && /^(câu\s*hỏi|question|stt)/i.test(cells[0])) return;
          if (cells.length >= 2) {
            extracted.push(`${cells[0]} | ${cells.slice(1).join(' - ')}`);
          } else if (cells[0].length > 3) {
            extracted.push(cells[0]);
          }
        });
        if (extracted.length > 0) {
          updateCurrentText(extracted.join('\n'));
        }
      }
    } catch {
      // Ignore file parse failure
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = () => {
    const parseLines = (raw: string) =>
      raw
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

    const nextSets: Record<QuestionSetKey, string[]> = {
      chung: parseLines(setsDraft.chung),
      khoi6: parseLines(setsDraft.khoi6),
      khoi7: parseLines(setsDraft.khoi7),
      khoi8: parseLines(setsDraft.khoi8),
      khoi9: parseLines(setsDraft.khoi9),
    };

    if (
      nextSets.chung.length === 0 &&
      nextSets.khoi6.length === 0 &&
      nextSets.khoi7.length === 0 &&
      nextSets.khoi8.length === 0 &&
      nextSets.khoi9.length === 0
    ) {
      nextSets.chung = [...DEFAULT_QUESTIONS];
    }

    const nextAsked: Record<QuestionSetKey, string[]> = {
      chung: (questionBank.askedBySet.chung || []).filter((q) => nextSets.chung.includes(q)),
      khoi6: (questionBank.askedBySet.khoi6 || []).filter((q) => nextSets.khoi6.includes(q)),
      khoi7: (questionBank.askedBySet.khoi7 || []).filter((q) => nextSets.khoi7.includes(q)),
      khoi8: (questionBank.askedBySet.khoi8 || []).filter((q) => nextSets.khoi8.includes(q)),
      khoi9: (questionBank.askedBySet.khoi9 || []).filter((q) => nextSets.khoi9.includes(q)),
    };

    onSaveQuestionBank({
      enabled,
      avoidRepeat,
      autoMatchGrade,
      activeSet: editingSet,
      sets: nextSets,
      askedBySet: nextAsked,
    });
    onClose();
  };

  const countLines = currentLines.length;
  const askedInEditingSet = (questionBank.askedBySet[editingSet] || []).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div
        className={`w-full max-w-3xl rounded-3xl border-4 overflow-hidden shadow-2xl flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-200 ${
          isLightMode
            ? 'bg-white border-amber-500 text-slate-900'
            : 'bg-slate-900 border-amber-500 text-white'
        }`}
      >
        <div className="p-4 sm:p-5 bg-amber-500 text-slate-950 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="w-7 h-7 shrink-0" />
            <div>
              <h3 className="text-base sm:text-xl font-black font-display uppercase">
                NGÂN HÀNG CÂU HỎI, HÌNH ẢNH BÀI TẬP &amp; ĐÁP ÁN
              </h3>
              <p className="text-xs font-semibold text-amber-950/85">
                Lưu riêng theo Khối 6–9 · Hỗ trợ đính kèm hình ảnh bài tập &amp; lật đáp án trên màn chiếu
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-black/10 hover:bg-black/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto flex-1 flex flex-col gap-3.5">
          {/* Toggles */}
          <div
            className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
              isLightMode ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-950/60 border-slate-800'
            }`}
          >
            <label className="flex items-center gap-2 text-xs sm:text-sm font-black cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
              />
              <span>Bật ghép câu hỏi / bài tập khi gọi tên</span>
            </label>

            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={autoMatchGrade}
                onChange={(e) => setAutoMatchGrade(e.target.checked)}
                className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
              />
              <span>Tự khớp theo Khối của lớp</span>
            </label>

            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={avoidRepeat}
                onChange={(e) => setAvoidRepeat(e.target.checked)}
                className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
              />
              <span>Không lặp câu đã hỏi</span>
            </label>
          </div>

          {/* Grade / Set Tabs + View Switcher */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(Object.keys(QUESTION_SET_LABELS) as QuestionSetKey[]).map((key) => {
                const cnt = (setsDraft[key] || '')
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean).length;
                const isCurrent = editingSet === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEditingSet(key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                      isCurrent
                        ? 'bg-amber-500 text-slate-950 shadow-xs'
                        : isLightMode
                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    }`}
                  >
                    <span>{QUESTION_SET_LABELS[key]}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                        isCurrent ? 'bg-black/15 text-slate-950' : 'bg-slate-500/20 text-slate-400'
                      }`}
                    >
                      {cnt}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Mode Switch: Visual Cards (with Image attachment) vs Bulk Text */}
            <div
              className={`flex items-center gap-1 p-1 rounded-xl border text-xs ${
                isLightMode ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
              }`}
            >
              <button
                type="button"
                onClick={() => setEditorView('visual')}
                className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
                  editorView === 'visual'
                    ? 'bg-indigo-600 text-white'
                    : isLightMode
                      ? 'text-slate-600 hover:text-slate-900'
                      : 'text-slate-400 hover:text-white'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Thẻ câu hỏi &amp; Ảnh</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorView('text')}
                className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
                  editorView === 'text'
                    ? 'bg-indigo-600 text-white'
                    : isLightMode
                      ? 'text-slate-600 hover:text-slate-900'
                      : 'text-slate-400 hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Dán nhanh văn bản</span>
              </button>
            </div>
          </div>

          {/* Toolbar */}
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-xs font-bold text-slate-400">
              Đang soạn <strong>{QUESTION_SET_LABELS[editingSet]}</strong> ({countLines} câu):
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setAttachingLineIdx(-1);
                  questionImgInputRef.current?.click();
                }}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>+ Thêm câu hỏi bằng ảnh</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadQuestionTemplate}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-500 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                title="Tải file Excel mẫu 2 cột (Câu hỏi | Đáp án)"
              >
                <Download className="w-3.5 h-3.5" />
                <span>File mẫu Excel</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  fileInputRef.current?.click();
                }}
                aria-label="Hỗ trợ nhập trực tiếp từ file Word (.docx có công thức toán & ảnh), file Excel (2 cột) hoặc .txt"
                className="px-3 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-500 border border-blue-500/35 text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Nhập Word (.docx) / Excel</span>
              </button>

              {askedInEditingSet > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onSaveQuestionBank({
                      ...questionBank,
                      askedBySet: {
                        ...questionBank.askedBySet,
                        [editingSet]: [],
                      },
                    })
                  }
                  className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Đặt lại đã hỏi ({askedInEditingSet})</span>
                </button>
              )}
            </div>
          </div>

          {/* 1-Click Mathematical Symbol Keypad */}
          <MathToolbar isLightMode={isLightMode} compact defaultExpanded={true} />

          {editorView === 'visual' ? (
            <div className="flex flex-col gap-2.5 max-h-[42vh] overflow-y-auto pr-1">
              {currentLines.length === 0 ? (
                <div
                  className={`py-6 px-4 rounded-2xl border border-dashed text-center text-xs ${
                    isLightMode
                      ? 'bg-slate-50 border-slate-300 text-slate-500'
                      : 'bg-slate-950/50 border-slate-800 text-slate-400'
                  }`}
                >
                  Chưa có câu hỏi nào trong <strong>{QUESTION_SET_LABELS[editingSet]}</strong>. Bấm{' '}
                  <strong>&ldquo;+ Thêm câu hỏi bằng ảnh&rdquo;</strong> hoặc{' '}
                  <strong>&ldquo;+ Thêm câu hỏi chữ&rdquo;</strong> bên dưới!
                </div>
              ) : (
                currentLines.map((rawLine, idx) => {
                  const parsed = parseQuestionWithAnswer(rawLine);
                  const resolvedImg = exerciseImageStorage.resolveImageRef(parsed.imageRef);

                  return (
                    <div
                      key={idx}
                      className={`p-3 rounded-2xl border flex flex-col sm:flex-row items-start gap-3 ${
                        isLightMode
                          ? 'bg-slate-50 border-slate-200'
                          : 'bg-slate-950/70 border-slate-800'
                      }`}
                    >
                      <div className="flex-1 w-full flex flex-col gap-2 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-500 font-display font-black text-xs shrink-0">
                            #{idx + 1}
                          </span>
                          <input
                            type="text"
                            value={parsed.question}
                            onChange={(e) =>
                              updateQuestionLineFields(
                                idx,
                                e.target.value,
                                parsed.answer || ''
                              )
                            }
                            placeholder="Nội dung câu hỏi / yêu cầu bài tập..."
                            className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs sm:text-sm font-bold outline-none ${
                              isLightMode
                                ? 'bg-white border-slate-300 text-slate-900'
                                : 'bg-slate-900 border-slate-700 text-white'
                            }`}
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <Eye className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <input
                            type="text"
                            value={parsed.answer || ''}
                            onChange={(e) =>
                              updateQuestionLineFields(
                                idx,
                                parsed.question,
                                e.target.value
                              )
                            }
                            placeholder="Đáp án ẩn (tùy chọn — bấm 'Lật đáp án' mới hiện)"
                            className={`flex-1 px-2.5 py-1 rounded-lg border text-xs outline-none ${
                              isLightMode
                                ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                                : 'bg-emerald-950/25 border-emerald-800/50 text-emerald-200'
                            }`}
                          />
                        </div>

                        {(containsMathFormula(parsed.question) ||
                          containsMathFormula(parsed.answer)) && (
                          <div
                            className={`px-2.5 py-1.5 rounded-lg border text-xs flex flex-wrap items-center gap-x-3 gap-y-1 ${
                              isLightMode
                                ? 'bg-indigo-50/80 border-indigo-200 text-slate-900'
                                : 'bg-indigo-950/35 border-indigo-700/50 text-indigo-100'
                            }`}
                          >
                            <span className="font-bold">
                              <MathText text={parsed.question} />
                            </span>
                            {parsed.answer && (
                              <span className="text-emerald-500 font-bold">
                                ✓ <MathText text={parsed.answer} />
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Image Attachment Slot */}
                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        {resolvedImg ? (
                          <div className="relative w-24 h-16 rounded-xl bg-white border border-amber-400 overflow-hidden flex items-center justify-center group">
                            <img
                              src={resolvedImg}
                              alt={`Ảnh câu ${idx + 1}`}
                              className="max-w-full max-h-full object-contain"
                            />
                            <button
                              type="button"
                              onClick={() => removeQuestionImageAt(idx)}
                              className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center text-xs font-black cursor-pointer shadow"
                              title="Gỡ ảnh khỏi câu hỏi này"
                            >
                              ×
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setAttachingLineIdx(idx);
                              questionImgInputRef.current?.click();
                            }}
                            className={`px-2.5 py-2 rounded-xl border border-dashed text-xs font-bold flex items-center gap-1 cursor-pointer ${
                              isLightMode
                                ? 'border-indigo-300 text-indigo-700 hover:bg-indigo-50'
                                : 'border-indigo-500/40 text-indigo-300 hover:bg-indigo-950/40'
                            }`}
                            title="Đính kèm hình ảnh đề bài cho câu hỏi này"
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>Chèn ảnh</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => deleteQuestionLine(idx)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                          title="Xóa câu hỏi"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}

              <button
                type="button"
                onClick={addBlankQuestionCard}
                className={`py-2 rounded-xl border border-dashed text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                  isLightMode
                    ? 'border-slate-300 text-slate-700 hover:bg-slate-100'
                    : 'border-slate-700 text-slate-300 hover:bg-slate-800/60'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Thêm câu hỏi chữ</span>
              </button>
            </div>
          ) : (
            <>
              <div
                className={`px-3.5 py-2 rounded-xl border text-xs flex items-start gap-2 ${
                  isLightMode
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-emerald-950/30 border-emerald-800/60 text-emerald-200'
                }`}
              >
                <Eye className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <strong>Cú pháp nhanh:</strong> Dùng{' '}
                  <code className="px-1.5 py-0.5 rounded bg-black/20 font-mono font-bold">|</code>{' '}
                  ngăn cách Câu hỏi và Đáp án. Chuyển sang tab <strong>&ldquo;Thẻ câu hỏi &amp; Ảnh&rdquo;</strong> để gắn hình ảnh trực quan cho từng câu!
                </div>
              </div>

              <textarea
                rows={8}
                value={currentText}
                onChange={(e) => updateCurrentText(e.target.value)}
                placeholder={`Nhập mỗi dòng 1 câu hỏi cho ${QUESTION_SET_LABELS[editingSet]}...\nVí dụ:\nCâu 1: Công thức tính vận tốc là gì? | v = s / t\nCâu 2: Nêu ý nghĩa lịch sử của chiến thắng Bạch Đằng năm 938?`}
                className={`w-full p-4 rounded-2xl border font-sans text-sm leading-relaxed outline-none resize-none ${
                  isLightMode
                    ? 'bg-slate-50 border-slate-300 text-slate-900 focus:border-amber-500'
                    : 'bg-slate-950 border-slate-700 text-white focus:border-amber-400'
                }`}
              />
            </>
          )}

          <input
            type="file"
            ref={fileInputRef}
            accept=".docx,.xlsx,.xls,.csv,.txt"
            className="hidden"
            onChange={handleImportFile}
          />
          <input
            type="file"
            ref={questionImgInputRef}
            accept="image/*"
            className="hidden"
            onChange={handleQuestionImageInput}
          />
        </div>

        <div
          className={`px-5 py-3.5 border-t flex items-center justify-end gap-3 shrink-0 ${
            isLightMode ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/60 border-slate-800'
          }`}
        >
          <button
            onClick={onClose}
            className={`px-4 py-2 rounded-xl border text-sm font-bold cursor-pointer ${
              isLightMode
                ? 'border-slate-300 text-slate-700 hover:bg-slate-100'
                : 'border-slate-700 text-slate-300 hover:bg-slate-800'
            }`}
          >
            Hủy
          </button>
          <button
            onClick={handleSave}
            className="px-6 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm flex items-center gap-1.5 cursor-pointer shadow-md"
          >
            <Check className="w-4 h-4" />
            <span>Lưu ngân hàng câu hỏi</span>
          </button>
        </div>
      </div>
    </div>
  );
};
