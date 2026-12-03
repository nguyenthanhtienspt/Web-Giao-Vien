import React, { useState, useEffect, useRef } from 'react';
import { Sigma, ChevronDown, ChevronUp } from 'lucide-react';

interface MathSymbolItem {
  /** Short readable keycap label shown on the button */
  label: string;
  /** Tooltip explaining what the symbol/formula means */
  title: string;
  /** Text inserted when cursor is OUTSIDE $...$ */
  insert: string;
  /** Optional bare LaTeX inserted when cursor is ALREADY INSIDE $...$ */
  latexInner?: string;
  /** Optional substring inside `insert` (or `latexInner`) to auto-select so teacher types over it */
  selectToken?: string;
  /** Highlight keycap as rich LaTeX formula (renders via KaTeX) */
  isFormula?: boolean;
}

type MathCategoryId = 'common' | 'geometry' | 'algebra' | 'templates';

const MATH_CATEGORIES: {
  id: MathCategoryId;
  label: string;
  items: MathSymbolItem[];
}[] = [
  {
    id: 'common',
    label: '⚡ Hay dùng',
    items: [
      {
        label: 'a/b',
        title: 'Phân số (VD: 1/2)',
        insert: '$\\frac{a}{b}$',
        latexInner: '\\frac{a}{b}',
        selectToken: 'a',
        isFormula: true,
      },
      {
        label: '√x',
        title: 'Căn bậc hai',
        insert: '$\\sqrt{x}$',
        latexInner: '\\sqrt{x}',
        selectToken: 'x',
        isFormula: true,
      },
      {
        label: '∛x',
        title: 'Căn bậc ba',
        insert: '$\\sqrt[3]{x}$',
        latexInner: '\\sqrt[3]{x}',
        selectToken: 'x',
        isFormula: true,
      },
      {
        label: 'xⁿ',
        title: 'Lũy thừa / Số mũ',
        insert: '$x^{2}$',
        latexInner: '^{2}',
        selectToken: '2',
        isFormula: true,
      },
      {
        label: 'xₙ',
        title: 'Chỉ số dưới (x₁, a₂...)',
        insert: '$x_{1}$',
        latexInner: '_{1}',
        selectToken: '1',
        isFormula: true,
      },
      {
        label: '|x|',
        title: 'Giá trị tuyệt đối',
        insert: '$\\lvert x \\rvert$',
        latexInner: '\\lvert x \\rvert',
        selectToken: 'x',
        isFormula: true,
      },
      {
        label: '{ Hệ PT',
        title: 'Hệ phương trình 2 ẩn (Lớp 9)',
        insert: '$\\begin{cases} x + y = 5 \\\\ x - y = 1 \\end{cases}$',
        latexInner: '\\begin{cases} x + y = 5 \\\\ x - y = 1 \\end{cases}',
        selectToken: 'x + y = 5',
        isFormula: true,
      },
      {
        label: 'Â (Góc)',
        title: 'Ký hiệu góc có mũ chuẩn SGK',
        insert: '$\\widehat{ABC}$',
        latexInner: '\\widehat{ABC}',
        selectToken: 'ABC',
        isFormula: true,
      },
      { label: '²', title: 'Bình phương nhanh (²)', insert: '²' },
      { label: '³', title: 'Lập phương nhanh (³)', insert: '³' },
      { label: '±', title: 'Cộng trừ (±)', insert: '±', latexInner: '\\pm ' },
      { label: '×', title: 'Dấu nhân (×)', insert: '×', latexInner: '\\times ' },
      { label: '÷', title: 'Dấu chia (÷)', insert: '÷', latexInner: '\\div ' },
      { label: '·', title: 'Dấu chấm nhân (·)', insert: '·', latexInner: '\\cdot ' },
      { label: '≠', title: 'Khác (≠)', insert: '≠', latexInner: '\\neq ' },
      { label: '≈', title: 'Xấp xỉ (≈)', insert: '≈', latexInner: '\\approx ' },
      { label: '≤', title: 'Nhỏ hơn hoặc bằng (≤)', insert: '≤', latexInner: '\\le ' },
      { label: '≥', title: 'Lớn hơn hoặc bằng (≥)', insert: '≥', latexInner: '\\ge ' },
      { label: '°', title: 'Độ (°)', insert: '°', latexInner: '^\\circ' },
      { label: 'π', title: 'Số Pi (π)', insert: 'π', latexInner: '\\pi ' },
      { label: '⇒', title: 'Suy ra (⇒)', insert: '⇒', latexInner: '\\Rightarrow ' },
      { label: '⇔', title: 'Tương đương (⇔)', insert: '⇔', latexInner: '\\Leftrightarrow ' },
    ],
  },
  {
    id: 'geometry',
    label: '📐 Hình học',
    items: [
      {
        label: '∠ABC (Mũ)',
        title: 'Góc có mũ ABC',
        insert: '$\\widehat{ABC}$',
        latexInner: '\\widehat{ABC}',
        selectToken: 'ABC',
        isFormula: true,
      },
      {
        label: 'Cung AB',
        title: 'Ký hiệu cung tròn AB',
        insert: '$\\overset{\\frown}{AB}$',
        latexInner: '\\overset{\\frown}{AB}',
        selectToken: 'AB',
        isFormula: true,
      },
      {
        label: 'Đoạn AB',
        title: 'Đoạn thẳng / Gạch ngang trên đầu',
        insert: '$\\overline{AB}$',
        latexInner: '\\overline{AB}',
        selectToken: 'AB',
        isFormula: true,
      },
      {
        label: 'Vectơ AB',
        title: 'Ký hiệu vectơ AB',
        insert: '$\\overrightarrow{AB}$',
        latexInner: '\\overrightarrow{AB}',
        selectToken: 'AB',
        isFormula: true,
      },
      { label: '△', title: 'Tam giác (△ABC)', insert: '△' },
      { label: '∠', title: 'Ký hiệu góc (∠)', insert: '∠' },
      { label: '°', title: 'Độ (°)', insert: '°', latexInner: '^\\circ' },
      { label: '⊥', title: 'Vuông góc (⊥)', insert: '⊥', latexInner: '\\perp ' },
      { label: '∥', title: 'Song song (∥)', insert: '∥', latexInner: '\\parallel ' },
      { label: '∽', title: 'Đồng dạng (△ABC ∽ △DEF)', insert: '∽', latexInner: '\\sim ' },
      { label: '≅', title: 'Bằng nhau / Đồng dạng hình học', insert: '≅', latexInner: '\\cong ' },
      { label: '(O; R)', title: 'Đường tròn tâm O bán kính R', insert: '(O; R)' },
      { label: 'π', title: 'Số Pi (π)', insert: 'π', latexInner: '\\pi ' },
      { label: 'α', title: 'Góc Alpha (α)', insert: 'α', latexInner: '\\alpha ' },
      { label: 'β', title: 'Góc Beta (β)', insert: 'β', latexInner: '\\beta ' },
      { label: 'γ', title: 'Góc Gamma (γ)', insert: 'γ', latexInner: '\\gamma ' },
      { label: 'sin α', title: 'Tỉ số lượng giác sin', insert: '$\\sin\\alpha$', latexInner: '\\sin\\alpha ', isFormula: true },
      { label: 'cos α', title: 'Tỉ số lượng giác cos', insert: '$\\cos\\alpha$', latexInner: '\\cos\\alpha ', isFormula: true },
      { label: 'tan α', title: 'Tỉ số lượng giác tan', insert: '$\\tan\\alpha$', latexInner: '\\tan\\alpha ', isFormula: true },
      { label: 'cot α', title: 'Tỉ số lượng giác cot', insert: '$\\cot\\alpha$', latexInner: '\\cot\\alpha ', isFormula: true },
    ],
  },
  {
    id: 'algebra',
    label: '🔢 Đại số & Tập hợp',
    items: [
      { label: '∈', title: 'Thuộc (∈)', insert: '∈', latexInner: '\\in ' },
      { label: '∉', title: 'Không thuộc (∉)', insert: '∉', latexInner: '\\notin ' },
      { label: '⊂', title: 'Tập con (⊂)', insert: '⊂', latexInner: '\\subset ' },
      { label: '∪', title: 'Hợp (∪)', insert: '∪', latexInner: '\\cup ' },
      { label: '∩', title: 'Giao (∩)', insert: '∩', latexInner: '\\cap ' },
      { label: '∅', title: 'Tập rỗng (∅)', insert: '∅', latexInner: '\\emptyset ' },
      { label: 'ℕ', title: 'Tập số tự nhiên (ℕ)', insert: 'ℕ', latexInner: '\\mathbb{N}' },
      { label: 'ℕ*', title: 'Tập số tự nhiên khác 0 (ℕ*)', insert: 'ℕ*', latexInner: '\\mathbb{N}^*' },
      { label: 'ℤ', title: 'Tập số nguyên (ℤ)', insert: 'ℤ', latexInner: '\\mathbb{Z}' },
      { label: 'ℚ', title: 'Tập số hữu tỉ (ℚ)', insert: 'ℚ', latexInner: '\\mathbb{Q}' },
      { label: 'ℝ', title: 'Tập số thực (ℝ)', insert: 'ℝ', latexInner: '\\mathbb{R}' },
      { label: '⋮', title: 'Chia hết (a ⋮ b)', insert: '⋮', latexInner: '\\vdots ' },
      { label: '∤', title: 'Không chia hết (a ∤ b)', insert: '∤' },
      { label: 'Δ', title: 'Biệt thức Delta (Δ)', insert: 'Δ', latexInner: '\\Delta ' },
      { label: '∀', title: 'Với mọi (∀)', insert: '∀', latexInner: '\\forall ' },
      { label: '∃', title: 'Tồn tại (∃)', insert: '∃', latexInner: '\\exists ' },
      { label: '∞', title: 'Vô cực (∞)', insert: '∞', latexInner: '\\infty ' },
      { label: '≡', title: 'Đồng dư / Trùng nhau (≡)', insert: '≡', latexInner: '\\equiv ' },
      { label: '⁰', title: 'Mũ 0', insert: '⁰' },
      { label: '¹', title: 'Mũ 1', insert: '¹' },
      { label: '⁴', title: 'Mũ 4', insert: '⁴' },
      { label: '⁵', title: 'Mũ 5', insert: '⁵' },
      { label: 'ⁿ', title: 'Mũ n', insert: 'ⁿ' },
      { label: '₁', title: 'Chỉ số 1', insert: '₁' },
      { label: '₂', title: 'Chỉ số 2', insert: '₂' },
    ],
  },
  {
    id: 'templates',
    label: '✨ Mẫu THCS',
    items: [
      {
        label: 'Tổng 2 phân số',
        title: 'Mẫu cộng 2 phân số',
        insert: '$\\frac{a}{b} + \\frac{c}{d}$',
        latexInner: '\\frac{a}{b} + \\frac{c}{d}',
        isFormula: true,
      },
      {
        label: 'Căn phân thức',
        title: 'Mẫu căn bậc hai của phân số',
        insert: '$\\sqrt{\\frac{a}{b}}$',
        latexInner: '\\sqrt{\\frac{a}{b}}',
        isFormula: true,
      },
      {
        label: 'PT bậc 2',
        title: 'Phương trình bậc hai 1 ẩn',
        insert: '$ax^2 + bx + c = 0$',
        latexInner: 'ax^2 + bx + c = 0',
        isFormula: true,
      },
      {
        label: 'Công thức nghiệm Δ',
        title: 'Công thức nghiệm phương trình bậc 2',
        insert: '$x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}$',
        latexInner: 'x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}',
        isFormula: true,
      },
      {
        label: 'Hệ PT bậc nhất',
        title: 'Hệ phương trình bậc nhất 2 ẩn',
        insert: '$\\begin{cases} 2x + y = 5 \\\\ x - y = 1 \\end{cases}$',
        latexInner: '\\begin{cases} 2x + y = 5 \\\\ x - y = 1 \\end{cases}',
        isFormula: true,
      },
      {
        label: 'Hằng đẳng thức',
        title: 'Bình phương một tổng',
        insert: '$(a + b)^2 = a^2 + 2ab + b^2$',
        latexInner: '(a + b)^2 = a^2 + 2ab + b^2',
        isFormula: true,
      },
      {
        label: 'Pythagore',
        title: 'Định lý Pythagore',
        insert: '$AB^2 + AC^2 = BC^2$',
        latexInner: 'AB^2 + AC^2 = BC^2',
        isFormula: true,
      },
      {
        label: 'Diện tích tròn',
        title: 'Công thức diện tích hình tròn',
        insert: '$S = \\pi R^2$',
        latexInner: 'S = \\pi R^2',
        isFormula: true,
      },
      {
        label: 'Hàm số bậc nhất',
        title: 'Đồ thị hàm số y = ax + b',
        insert: '$y = ax + b \\ (a \\neq 0)$',
        latexInner: 'y = ax + b \\ (a \\neq 0)',
        isFormula: true,
      },
    ],
  },
];

/**
 * Determine if cursor position `pos` inside `text` is currently inside an inline `$ ... $` block.
 */
function isCursorInsideInlineMath(text: string, pos: number): boolean {
  let count = 0;
  for (let i = 0; i < pos && i < text.length; i++) {
    if (text[i] === '$' && (i === 0 || text[i - 1] !== '\\')) {
      count++;
    }
  }
  return count % 2 === 1;
}

/**
 * Safely update a React-controlled <input> or <textarea> at the exact cursor position
 * and trigger React's onChange handler seamlessly.
 */
function insertIntoControlledInput(
  el: HTMLInputElement | HTMLTextAreaElement,
  item: MathSymbolItem
): boolean {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const currentVal = el.value;
  const insideMath = isCursorInsideInlineMath(currentVal, start);
  const snippet = insideMath && item.latexInner ? item.latexInner : item.insert;

  const nextVal = currentVal.slice(0, start) + snippet + currentVal.slice(end);

  const proto =
    el.tagName === 'TEXTAREA'
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (!nativeSetter) return false;

  nativeSetter.call(el, nextVal);
  el.dispatchEvent(new Event('input', { bubbles: true }));

  // Position cursor smartly (select placeholder token like `a` in `\frac{a}{b}` so teacher types right over it!)
  window.requestAnimationFrame(() => {
    el.focus();
    if (item.selectToken) {
      const tokIdx = snippet.indexOf(item.selectToken);
      if (tokIdx !== -1) {
        el.setSelectionRange(start + tokIdx, start + tokIdx + item.selectToken.length);
        return;
      }
    }
    const caret = start + snippet.length;
    el.setSelectionRange(caret, caret);
  });

  return true;
}

interface MathToolbarProps {
  isLightMode: boolean;
  /** Optional fallback callback if teacher clicks a symbol before clicking an input */
  onFallbackInsert?: (snippet: string) => void;
  /** Start collapsed to save space or expanded immediately */
  defaultExpanded?: boolean;
  /** Compact mode for tighter modals */
  compact?: boolean;
  /** Optional quick action buttons rendered on the right side of the header row */
  rightActions?: React.ReactNode;
}

export const MathToolbar: React.FC<MathToolbarProps> = ({
  isLightMode,
  onFallbackInsert,
  defaultExpanded = true,
  compact = false,
  rightActions,
}) => {
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);
  const [activeCategory, setActiveCategory] = useState<MathCategoryId>('common');
  const [flashMsg, setFlashMsg] = useState<string | null>(null);
  const lastFocusedInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  // Remember whichever text input / textarea the teacher last clicked so inserting always hits the right box!
  useEffect(() => {
    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.tagName === 'TEXTAREA' ||
        (target.tagName === 'INPUT' &&
          ['text', 'search', ''].includes((target as HTMLInputElement).type))
      ) {
        lastFocusedInputRef.current = target as HTMLInputElement | HTMLTextAreaElement;
      }
    };
    document.addEventListener('focusin', handleFocusIn);
    return () => document.removeEventListener('focusin', handleFocusIn);
  }, []);

  const handlePressSymbol = (item: MathSymbolItem) => {
    const activeEl = document.activeElement as HTMLElement | null;
    const targetInput =
      activeEl &&
      (activeEl.tagName === 'TEXTAREA' ||
        (activeEl.tagName === 'INPUT' &&
          ['text', 'search', ''].includes((activeEl as HTMLInputElement).type)))
        ? (activeEl as HTMLInputElement | HTMLTextAreaElement)
        : lastFocusedInputRef.current && document.body.contains(lastFocusedInputRef.current)
          ? lastFocusedInputRef.current
          : null;

    if (targetInput && insertIntoControlledInput(targetInput, item)) {
      return;
    }

    if (onFallbackInsert) {
      onFallbackInsert(item.insert);
      return;
    }

    setFlashMsg('Hãy bấm con trỏ vào ô Câu hỏi hoặc Đáp án trước rồi chọn ký hiệu!');
    window.setTimeout(() => setFlashMsg(null), 2400);
  };

  const currentCat =
    MATH_CATEGORIES.find((c) => c.id === activeCategory) || MATH_CATEGORIES[0];

  return (
    <div
      className={`rounded-2xl border shadow-md ${compact ? 'p-2.5' : 'p-2.5 sm:p-3'} flex flex-col gap-2 transition-colors ${
        isLightMode
          ? 'bg-indigo-50 border-indigo-200 text-light-ink'
          : 'bg-[#10182d] border-indigo-500/45 text-dark-ink'
      }`}
    >
      {/* Header Row + Category Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="flex items-center gap-2 flex-wrap"
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setExpanded((v) => !v)}
            className={`px-2.5 py-1 rounded-xl font-display font-black text-xs flex items-center gap-1.5 cursor-pointer ${
              isLightMode
                ? 'bg-primary text-on-primary shadow-xs'
                : 'bg-indigo-600 text-white shadow-xs'
            }`}
          >
            <Sigma className="w-3.5 h-3.5" />
            <span>Bàn phím Toán học</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {expanded && (
            <div className="flex items-center gap-1 flex-wrap text-[11px]">
              {MATH_CATEGORIES.map((cat) => {
                const isCur = cat.id === activeCategory;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      isCur
                        ? 'bg-amber-400 text-slate-950 font-black shadow-xs'
                        : isLightMode
                          ? 'bg-white/80 text-slate-700 hover:bg-white border border-slate-200'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {rightActions ? (
          <div className="flex items-center gap-2 flex-wrap">{rightActions}</div>
        ) : (
          <span
            className={`text-[11px] font-semibold hidden md:inline ${
              isLightMode ? 'text-indigo-800/80' : 'text-indigo-300/80'
            }`}
          >
            Đặt con trỏ vào ô bất kỳ rồi bấm 1 chạm · Hỗ trợ LaTeX{' '}
            <code className="px-1 rounded bg-black/15 font-mono">$...$</code>
          </span>
        )}
      </div>

      {flashMsg && (
        <div className="text-[11px] font-bold text-amber-500 px-1">{flashMsg}</div>
      )}

      {/* Symbol Keycaps Grid */}
      {expanded && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="flex flex-wrap items-center gap-1.5 pt-0.5"
        >
          {currentCat.items.map((item, idx) => (
            <button
              key={`${currentCat.id}_${idx}`}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handlePressSymbol(item)}
              title={item.title}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-transform active:scale-95 cursor-pointer ${
                item.isFormula
                  ? isLightMode
                    ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-950 font-display font-black'
                    : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-200 font-display font-black'
                  : isLightMode
                    ? 'bg-white hover:bg-indigo-100 border-slate-300 text-slate-900 font-mono'
                    : 'bg-slate-800 hover:bg-indigo-600 border-slate-700 text-white font-mono'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
