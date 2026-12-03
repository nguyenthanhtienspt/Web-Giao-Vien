import React, { useState, useRef, useEffect } from 'react';
import { Pencil } from 'lucide-react';
import { MathText, containsMathFormula } from './MathText';

interface MathEditableFieldProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder: string;
  isLightMode: boolean;
  variant: 'question' | 'option';
}

/**
 * Click-to-edit Math field for classroom quizzes:
 * - Idle (with text): renders crisp KaTeX math (`MathText`) cleanly wrapped across multiple lines —
 *   zero raw `$...$` LaTeX noise and zero clipped long answers.
 * - Editing (or empty): opens an auto-growing multi-line `<textarea>` with live "Xem trước SGK"
 *   preview underneath, staying focused seamlessly while clicking 1-tap `MathToolbar` buttons.
 */
export const MathEditableField: React.FC<MathEditableFieldProps> = ({
  value,
  onChange,
  placeholder,
  isLightMode,
  variant,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const showEditor = isEditing || value.trim().length === 0;
  const hasMath = containsMathFormula(value);

  // Auto-resize textarea height whenever content changes or edit mode opens
  useEffect(() => {
    if (!showEditor) return;
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, variant === 'question' ? 44 : 32)}px`;
  }, [value, showEditor, variant]);

  // Focus & move caret to end when teacher clicks into a rendered formula to edit it
  useEffect(() => {
    if (!isEditing) return;
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    const len = el.value.length;
    el.setSelectionRange(len, len);
  }, [isEditing]);

  if (!showEditor) {
    if (variant === 'question') {
      return (
        <div
          role="button"
          tabIndex={0}
          onClick={() => setIsEditing(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsEditing(true);
            }
          }}
          className={`group w-full px-3.5 py-2.5 rounded-xl border font-bold text-sm sm:text-base leading-relaxed cursor-text flex items-start justify-between gap-3 transition-colors ${
            isLightMode
              ? 'bg-slate-50 border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/40 text-light-ink'
              : 'bg-dark-canvas border-slate-700 hover:border-indigo-400/70 hover:bg-slate-900/90 text-dark-ink'
          }`}
        >
          <div className="flex-1 min-w-0 whitespace-pre-wrap break-words">
            <MathText text={value} />
          </div>
          <span
            className={`shrink-0 mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold opacity-60 group-hover:opacity-100 transition-opacity ${
              isLightMode
                ? 'bg-indigo-100 text-indigo-700'
                : 'bg-slate-800 text-indigo-300'
            }`}
          >
            <Pencil className="w-3 h-3" />
            <span className="hidden sm:inline">Sửa</span>
          </span>
        </div>
      );
    }

    // Option variant (clean full-wrapped formula display, zero clipping!)
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => setIsEditing(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsEditing(true);
          }
        }}
        className={`group flex-1 min-w-0 px-2 py-1 rounded-lg cursor-text transition-colors flex items-start justify-between gap-2 ${
          isLightMode
            ? 'hover:bg-slate-200/60 text-light-ink'
            : 'hover:bg-white/5 text-dark-ink'
        }`}
      >
        <div className="flex-1 min-w-0 text-xs sm:text-sm font-bold leading-snug whitespace-pre-wrap break-words">
          <MathText text={value} />
        </div>
        <Pencil
          className={`w-3.5 h-3.5 shrink-0 mt-0.5 opacity-0 group-hover:opacity-80 transition-opacity ${
            isLightMode ? 'text-indigo-600' : 'text-indigo-300'
          }`}
        />
      </div>
    );
  }

  // Active editing state (auto-growing textarea + live KaTeX preview when math is present)
  if (variant === 'question') {
    return (
      <div className="flex flex-col gap-2 w-full">
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setIsEditing(true)}
          onBlur={() => setIsEditing(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.currentTarget.blur();
            }
          }}
          placeholder={placeholder}
          className={`w-full px-3.5 py-2.5 rounded-xl border-2 font-bold text-sm sm:text-base outline-none resize-none overflow-hidden leading-relaxed ${
            isLightMode
              ? 'bg-white border-indigo-400 text-light-ink'
              : 'bg-dark-canvas border-indigo-500 text-dark-ink'
          }`}
        />
        {hasMath && (
          <div
            className={`px-3.5 py-2 rounded-xl border text-sm sm:text-base font-bold flex items-center gap-2 flex-wrap ${
              isLightMode
                ? 'bg-emerald-50 border-emerald-200 text-slate-900'
                : 'bg-emerald-950/60 border-emerald-700/60 text-emerald-100'
            }`}
          >
            <span className="text-[11px] font-black uppercase text-emerald-500 shrink-0">
              Xem trước SGK:
            </span>
            <MathText text={value} />
          </div>
        )}
      </div>
    );
  }

  // Option active editing state
  return (
    <div className="flex-1 min-w-0 flex flex-col gap-1">
      <textarea
        ref={textareaRef}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setIsEditing(true)}
        onBlur={() => setIsEditing(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        placeholder={placeholder}
        className={`w-full px-2 py-1 rounded-lg border text-xs sm:text-sm font-bold outline-none resize-none overflow-hidden leading-snug ${
          isLightMode
            ? 'bg-white border-indigo-400 text-light-ink'
            : 'bg-slate-950 border-indigo-500 text-dark-ink'
        }`}
      />
      {hasMath && (
        <div
          className={`px-2 py-1 rounded-lg text-xs sm:text-sm font-bold leading-snug whitespace-pre-wrap break-words ${
            isLightMode
              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
              : 'bg-emerald-950/60 text-emerald-200 border border-emerald-700/50'
          }`}
        >
          <MathText text={value} />
        </div>
      )}
    </div>
  );
};
