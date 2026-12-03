import { QuizQuestion, ExerciseImageItem } from '../types';
import { compressExerciseImage, exerciseImageStorage } from './exerciseImageStorage';

export interface ParsedDocxParagraph {
  text: string;
  /** Option letters ('A'|'B'|'C'|'D') marked by underline, red color, or highlight in this paragraph */
  markedOptionLetters: string[];
  /** Extracted image refs (stored in exerciseImageStorage) belonging to this paragraph */
  imageRefs: string[];
}

export interface DocxParseResult {
  quizQuestions: QuizQuestion[];
  plainLinesForQuestionBank: string[];
  exerciseDeckItems: ExerciseImageItem[];
  extractedImageCount: number;
  equationCount: number;
}

const MATH_SYMBOL_LATEX_MAP: Record<string, string> = {
  '×': '\\times ',
  '÷': '\\div ',
  '·': '\\cdot ',
  '±': '\\pm ',
  '∓': '\\mp ',
  '≤': '\\le ',
  '≥': '\\ge ',
  '≠': '\\neq ',
  '≈': '\\approx ',
  '≡': '\\equiv ',
  '∞': '\\infty ',
  '°': '^\\circ ',
  'π': '\\pi ',
  'α': '\\alpha ',
  'β': '\\beta ',
  'γ': '\\gamma ',
  'δ': '\\delta ',
  'Δ': '\\Delta ',
  'θ': '\\theta ',
  'φ': '\\varphi ',
  'ω': '\\omega ',
  '⊥': '\\perp ',
  '∥': '\\parallel ',
  '∈': '\\in ',
  '∉': '\\notin ',
  '⊂': '\\subset ',
  '∪': '\\cup ',
  '∩': '\\cap ',
  '∅': '\\emptyset ',
  '⇒': '\\Rightarrow ',
  '⇔': '\\Leftrightarrow ',
  '→': '\\to ',
  '∀': '\\forall ',
  '∃': '\\exists ',
  '△': '\\triangle ',
  '∠': '\\angle ',
  '∽': '\\sim ',
  '≅': '\\cong ',
  'ℕ': '\\mathbb{N}',
  'ℤ': '\\mathbb{Z}',
  'ℚ': '\\mathbb{Q}',
  'ℝ': '\\mathbb{R}',
  '−': '-',
  '–': '-',
};

const KNOWN_LATEX_FUNCS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'lg',
  'lim',
  'max',
  'min',
  'gcd',
  'det',
  'exp',
]);

function mapMathTextToLatex(raw: string): string {
  let out = '';
  for (const ch of raw) {
    out += MATH_SYMBOL_LATEX_MAP[ch] ?? ch;
  }
  return out;
}

function getDirectChildrenByLocalName(parent: Element, localName: string): Element[] {
  const res: Element[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i];
    if (child.nodeType === 1 && (child as Element).localName === localName) {
      res.push(child as Element);
    }
  }
  return res;
}

function getFirstDirectChild(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i];
    if (child.nodeType === 1 && (child as Element).localName === localName) {
      return child as Element;
    }
  }
  return null;
}

function getXmlAttr(el: Element | null, attrLocalName: string): string {
  if (!el) return '';
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (attr.localName === attrLocalName || attr.name === attrLocalName) {
      return attr.value;
    }
  }
  return '';
}

function escapeLatexDelim(delim: string): string {
  if (!delim) return '.';
  if (delim === '{') return '\\{';
  if (delim === '}') return '\\}';
  return delim;
}

/**
 * Convert a Microsoft Word OMML (<m:oMath>) XML node into clean KaTeX-compatible LaTeX.
 */
function convertOmmlNodeToLatex(node: Element): string {
  const tag = node.localName;

  switch (tag) {
    case 'oMath':
    case 'oMathPara':
    case 'e':
    case 'num':
    case 'den':
    case 'sup':
    case 'sub':
    case 'deg':
    case 'fName':
    case 'lim':
    case 'box': {
      let buf = '';
      for (let i = 0; i < node.childNodes.length; i++) {
        const ch = node.childNodes[i];
        if (ch.nodeType === 1) {
          buf += convertOmmlNodeToLatex(ch as Element);
        }
      }
      return buf;
    }

    case 'r': {
      const tNodes = getDirectChildrenByLocalName(node, 't');
      return tNodes.map((t) => mapMathTextToLatex(t.textContent || '')).join('');
    }

    case 't':
      return mapMathTextToLatex(node.textContent || '');

    case 'f': {
      const fPr = getFirstDirectChild(node, 'fPr');
      const typeEl = fPr ? getFirstDirectChild(fPr, 'type') : null;
      const fracType = getXmlAttr(typeEl, 'val');
      const numEl = getFirstDirectChild(node, 'num');
      const denEl = getFirstDirectChild(node, 'den');
      const num = numEl ? convertOmmlNodeToLatex(numEl).trim() : '';
      const den = denEl ? convertOmmlNodeToLatex(denEl).trim() : '';
      if (fracType === 'lin') {
        return `${num}/${den}`;
      }
      return `\\frac{${num}}{${den}}`;
    }

    case 'rad': {
      const degEl = getFirstDirectChild(node, 'deg');
      const baseEl = getFirstDirectChild(node, 'e');
      const deg = degEl ? convertOmmlNodeToLatex(degEl).trim() : '';
      const base = baseEl ? convertOmmlNodeToLatex(baseEl).trim() : '';
      return deg ? `\\sqrt[${deg}]{${base}}` : `\\sqrt{${base}}`;
    }

    case 'sSup': {
      const baseEl = getFirstDirectChild(node, 'e');
      const supEl = getFirstDirectChild(node, 'sup');
      const base = baseEl ? convertOmmlNodeToLatex(baseEl).trim() : '';
      const sup = supEl ? convertOmmlNodeToLatex(supEl).trim() : '';
      return `${base}^{${sup}}`;
    }

    case 'sSub': {
      const baseEl = getFirstDirectChild(node, 'e');
      const subEl = getFirstDirectChild(node, 'sub');
      const base = baseEl ? convertOmmlNodeToLatex(baseEl).trim() : '';
      const sub = subEl ? convertOmmlNodeToLatex(subEl).trim() : '';
      return `${base}_{${sub}}`;
    }

    case 'sSubSup': {
      const baseEl = getFirstDirectChild(node, 'e');
      const subEl = getFirstDirectChild(node, 'sub');
      const supEl = getFirstDirectChild(node, 'sup');
      const base = baseEl ? convertOmmlNodeToLatex(baseEl).trim() : '';
      const sub = subEl ? convertOmmlNodeToLatex(subEl).trim() : '';
      const sup = supEl ? convertOmmlNodeToLatex(supEl).trim() : '';
      return `${base}_{${sub}}^{${sup}}`;
    }

    case 'd': {
      const dPr = getFirstDirectChild(node, 'dPr');
      const begEl = dPr ? getFirstDirectChild(dPr, 'begChr') : null;
      const endEl = dPr ? getFirstDirectChild(dPr, 'endChr') : null;
      const sepEl = dPr ? getFirstDirectChild(dPr, 'sepChr') : null;
      const begChr = begEl ? getXmlAttr(begEl, 'val') : '(';
      const endChr = endEl ? getXmlAttr(endEl, 'val') : ')';
      const sepChr = sepEl ? getXmlAttr(sepEl, 'val') : '|';

      const eNodes = getDirectChildrenByLocalName(node, 'e');
      // Detect System of Equations (Hệ phương trình): `{` with empty endChr wrapping <m:m> or <m:eqArr>
      if (begChr === '{' && (!endChr || endChr === '') && eNodes.length === 1) {
        const innerMat = getFirstDirectChild(eNodes[0], 'm');
        const innerEqArr = getFirstDirectChild(eNodes[0], 'eqArr');
        if (innerMat) {
          const rows = getDirectChildrenByLocalName(innerMat, 'mr').map((mr) =>
            getDirectChildrenByLocalName(mr, 'e')
              .map((cell) => convertOmmlNodeToLatex(cell).trim())
              .join(' & ')
          );
          return `\\begin{cases} ${rows.join(' \\\\ ')} \\end{cases}`;
        }
        if (innerEqArr) {
          const rows = getDirectChildrenByLocalName(innerEqArr, 'e').map((row) =>
            convertOmmlNodeToLatex(row).trim()
          );
          return `\\begin{cases} ${rows.join(' \\\\ ')} \\end{cases}`;
        }
      }

      const inner = eNodes.map((e) => convertOmmlNodeToLatex(e).trim()).join(` ${sepChr} `);
      if (begChr === '|' && endChr === '|') {
        return `\\lvert ${inner} \\rvert`;
      }
      return `\\left${escapeLatexDelim(begChr)}${inner}\\right${escapeLatexDelim(endChr)}`;
    }

    case 'm': {
      const rows = getDirectChildrenByLocalName(node, 'mr').map((mr) =>
        getDirectChildrenByLocalName(mr, 'e')
          .map((cell) => convertOmmlNodeToLatex(cell).trim())
          .join(' & ')
      );
      return `\\begin{matrix} ${rows.join(' \\\\ ')} \\end{matrix}`;
    }

    case 'eqArr': {
      const rows = getDirectChildrenByLocalName(node, 'e').map((row) =>
        convertOmmlNodeToLatex(row).trim()
      );
      return rows.join(' \\\\ ');
    }

    case 'acc': {
      const accPr = getFirstDirectChild(node, 'accPr');
      const chrEl = accPr ? getFirstDirectChild(accPr, 'chr') : null;
      const chr = getXmlAttr(chrEl, 'val') || '^';
      const baseEl = getFirstDirectChild(node, 'e');
      const base = baseEl ? convertOmmlNodeToLatex(baseEl).trim() : '';
      if (chr === '^' || chr === '\u0302' || chr === 'ˆ') return `\\widehat{${base}}`;
      if (chr === '¯' || chr === '‾' || chr === '\u0304' || chr === '\u0305') return `\\overline{${base}}`;
      if (chr === '→' || chr === '\u20D7') return `\\overrightarrow{${base}}`;
      if (chr === '⌢' || chr === '\u2322' || chr === '˘') return `\\overset{\\frown}{${base}}`;
      if (chr === '~' || chr === '\u0303') return `\\widetilde{${base}}`;
      return `\\widehat{${base}}`;
    }

    case 'bar': {
      const barPr = getFirstDirectChild(node, 'barPr');
      const posEl = barPr ? getFirstDirectChild(barPr, 'pos') : null;
      const pos = getXmlAttr(posEl, 'val') || 'top';
      const baseEl = getFirstDirectChild(node, 'e');
      const base = baseEl ? convertOmmlNodeToLatex(baseEl).trim() : '';
      return pos === 'bot' ? `\\underline{${base}}` : `\\overline{${base}}`;
    }

    case 'func': {
      const fNameEl = getFirstDirectChild(node, 'fName');
      const baseEl = getFirstDirectChild(node, 'e');
      const fnRaw = (fNameEl ? convertOmmlNodeToLatex(fNameEl) : '').trim();
      const arg = (baseEl ? convertOmmlNodeToLatex(baseEl) : '').trim();
      const fnLower = fnRaw.toLowerCase();
      if (KNOWN_LATEX_FUNCS.has(fnLower)) {
        return `\\${fnLower}\\,${arg}`;
      }
      return `${fnRaw} ${arg}`;
    }

    case 'nary': {
      const naryPr = getFirstDirectChild(node, 'naryPr');
      const chrEl = naryPr ? getFirstDirectChild(naryPr, 'chr') : null;
      const chr = getXmlAttr(chrEl, 'val') || '∫';
      const subEl = getFirstDirectChild(node, 'sub');
      const supEl = getFirstDirectChild(node, 'sup');
      const baseEl = getFirstDirectChild(node, 'e');
      const sub = subEl ? convertOmmlNodeToLatex(subEl).trim() : '';
      const sup = supEl ? convertOmmlNodeToLatex(supEl).trim() : '';
      const base = baseEl ? convertOmmlNodeToLatex(baseEl).trim() : '';
      const op = chr === '∑' ? '\\sum' : chr === '∏' ? '\\prod' : '\\int';
      return `${op}${sub ? `_{${sub}}` : ''}${sup ? `^{${sup}}` : ''} ${base}`;
    }

    case 'limLow': {
      const baseEl = getFirstDirectChild(node, 'e');
      const limEl = getFirstDirectChild(node, 'lim');
      const base = baseEl ? convertOmmlNodeToLatex(baseEl).trim() : '';
      const lim = limEl ? convertOmmlNodeToLatex(limEl).trim() : '';
      return `${base}_{${lim}}`;
    }

    case 'limUpp': {
      const baseEl = getFirstDirectChild(node, 'e');
      const limEl = getFirstDirectChild(node, 'lim');
      const base = baseEl ? convertOmmlNodeToLatex(baseEl).trim() : '';
      const lim = limEl ? convertOmmlNodeToLatex(limEl).trim() : '';
      return `${base}^{${lim}}`;
    }

    default: {
      // Ignore property metadata tags (*Pr)
      if (tag.endsWith('Pr')) return '';
      let fallback = '';
      for (let i = 0; i < node.childNodes.length; i++) {
        const ch = node.childNodes[i];
        if (ch.nodeType === 1) {
          fallback += convertOmmlNodeToLatex(ch as Element);
        }
      }
      return fallback;
    }
  }
}

/**
 * Determine whether a hex color (e.g. "FF0000", "C00000", "E11D48") is a teacher's Red/Accent answer highlight.
 */
function isTeacherAnswerRedColor(hexRaw: string): boolean {
  const hex = hexRaw.replace(/^#/, '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return r >= 165 && g <= 95 && b <= 95;
}

function isRunMarkedAsAnswer(rPr: Element | null): boolean {
  if (!rPr) return false;
  const uEl = getFirstDirectChild(rPr, 'u');
  if (uEl) {
    const uVal = getXmlAttr(uEl, 'val').toLowerCase();
    if (uVal !== 'none') return true;
  }
  const colorEl = getFirstDirectChild(rPr, 'color');
  if (colorEl) {
    const colVal = getXmlAttr(colorEl, 'val');
    if (isTeacherAnswerRedColor(colVal)) return true;
  }
  const hlEl = getFirstDirectChild(rPr, 'highlight');
  if (hlEl) {
    const hlVal = getXmlAttr(hlEl, 'val').toLowerCase();
    if (hlVal && hlVal !== 'none') return true;
  }
  return false;
}

function getRunVertAlign(rPr: Element | null): 'superscript' | 'subscript' | null {
  if (!rPr) return null;
  const va = getFirstDirectChild(rPr, 'vertAlign');
  const val = getXmlAttr(va, 'val');
  if (val === 'superscript' || val === 'subscript') return val;
  return null;
}

const SUPERSCRIPT_CHAR_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  'n': 'ⁿ',
};

const SUBSCRIPT_CHAR_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
};

function formatVertAlignText(text: string, align: 'superscript' | 'subscript'): string {
  const trimmed = text.trim();
  if (!trimmed) return text;
  const map = align === 'superscript' ? SUPERSCRIPT_CHAR_MAP : SUBSCRIPT_CHAR_MAP;
  const allMapped = [...trimmed].every((c) => Boolean(map[c]));
  if (allMapped) {
    return [...trimmed].map((c) => map[c]).join('');
  }
  return align === 'superscript' ? `$^{${trimmed}}$` : `$_{${trimmed}}$`;
}

/**
 * Find any embedded image relationship IDs inside a run (<a:blip r:embed="..."/> or <v:imagedata r:id="..."/>)
 */
function findImageRelIdsInNode(el: Element): string[] {
  const relIds: string[] = [];
  const walker = (node: Element) => {
    if (node.localName === 'blip') {
      const embed = getXmlAttr(node, 'embed');
      if (embed) relIds.push(embed);
    } else if (node.localName === 'imagedata') {
      const rid = getXmlAttr(node, 'id');
      if (rid) relIds.push(rid);
    }
    for (let i = 0; i < node.childNodes.length; i++) {
      const ch = node.childNodes[i];
      if (ch.nodeType === 1) walker(ch as Element);
    }
  };
  walker(el);
  return relIds;
}

function getMimeTypeFromPath(path: string): string | null {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return null;
}

/**
 * Split a single paragraph line containing multiple options (e.g. `A. 12   B. 17   C. 15   D. 18` or tab-separated)
 * into clean individual option lines while preserving any `*` answer marker.
 */
export function splitInlineMultipleOptions(line: string): string[] {
  // Replace tabs with 3 spaces for uniform splitting
  const normalized = line.replace(/\t+/g, '   ');

  // Check if line contains at least 2 option markers like A. ... B. ... (separated by whitespace)
  const splitRegex = /(?:\s{2,}|\s+(?=\*?[B-Db-d]\s*[.)]\s))/g;
  // Safer strategy: locate all option marker offsets `(*)?[A-D][.)] ` outside `$...$`
  const positions: number[] = [];
  let inDollar = false;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === '$' && (i === 0 || normalized[i - 1] !== '\\')) {
      inDollar = !inDollar;
      continue;
    }
    if (inDollar) continue;

    // Candidate start: beginning of string OR preceded by whitespace
    if (i === 0 || /\s/.test(normalized[i - 1])) {
      const slice = normalized.slice(i);
      if (/^\*?[A-D]\s*[.)]\s+\S/.test(slice)) {
        // Require either start of line (i===0) or at least 2 spaces / clear separation before B/C/D
        const letter = slice.replace(/^\*/, '').charAt(0);
        if (i === 0 || letter !== 'A' || /\s{2,}$/.test(normalized.slice(0, i))) {
          positions.push(i);
        }
      }
    }
  }

  void splitRegex;

  if (positions.length >= 2) {
    const chunks: string[] = [];
    if (positions[0] > 0) {
      const prefix = normalized.slice(0, positions[0]).trim();
      if (prefix) chunks.push(prefix);
    }
    for (let k = 0; k < positions.length; k++) {
      const start = positions[k];
      const end = k + 1 < positions.length ? positions[k + 1] : normalized.length;
      const part = normalized.slice(start, end).trim();
      if (part) chunks.push(part);
    }
    return chunks;
  }

  return [normalized.trim()];
}

/**
 * Parse a Microsoft Word (.docx) File completely client-side:
 * - Converts native Word Equations (OMML <m:oMath>) -> KaTeX LaTeX ($...$)
 * - Extracts embedded images (geometry figures, diagrams) & stores them in exerciseImageStorage
 * - Detects Vietnamese teacher answer markings (Underline, Red text, Highlight, `*`, `Đáp án:`, Answer Key Table)
 */
export async function parseDocxFile(
  file: File,
  defaultTimeLimit = 20
): Promise<DocxParseResult> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('File Word (.docx) không hợp lệ hoặc bị hỏng.');
  }

  // 1. Parse relationships map (rId -> word/media/...)
  const relMap = new Map<string, string>();
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    const relsXml = await relsFile.async('string');
    const relsDoc = new DOMParser().parseFromString(relsXml, 'application/xml');
    const relNodes = relsDoc.getElementsByTagName('Relationship');
    for (let i = 0; i < relNodes.length; i++) {
      const r = relNodes[i];
      const id = r.getAttribute('Id') || '';
      const target = r.getAttribute('Target') || '';
      if (id && target) {
        const cleanTarget = target.startsWith('/') ? target.slice(1) : `word/${target.replace(/^\.\//, '')}`;
        relMap.set(id, cleanTarget);
      }
    }
  }

  // Cache extracted/compressed media per rId so duplicate references reuse the same stored ID
  const extractedImageCache = new Map<string, string>();
  let extractedImageCount = 0;
  let equationCount = 0;

  const extractImageByRelId = async (rId: string): Promise<string | null> => {
    if (extractedImageCache.has(rId)) return extractedImageCache.get(rId) || null;
    const mediaPath = relMap.get(rId);
    if (!mediaPath) return null;
    const mime = getMimeTypeFromPath(mediaPath);
    if (!mime) return null; // Skip unsupported WMF/EMF binaries gracefully
    const mediaFile = zip.file(mediaPath);
    if (!mediaFile) return null;

    try {
      const uint8 = await mediaFile.async('uint8array');
      if (uint8.byteLength < 200) return null; // Skip tiny 1px spacer icons
      const blob = new Blob([uint8 as BlobPart], { type: mime });
      const compressed = await compressExerciseImage(blob, 1200, 0.8);
      const imgId = `docximg_${Date.now()}_${extractedImageCount}_${Math.random().toString(36).slice(2, 6)}`;
      exerciseImageStorage.saveImageData(imgId, compressed);
      extractedImageCache.set(rId, imgId);
      extractedImageCount++;
      return imgId;
    } catch {
      return null;
    }
  };

  // 2. Parse word/document.xml paragraphs & tables in document order
  const docXmlStr = await docXmlFile.async('string');
  const xmlDoc = new DOMParser().parseFromString(docXmlStr, 'application/xml');
  const body = xmlDoc.getElementsByTagNameNS('*', 'body')[0] || xmlDoc.documentElement;

  const parsedParagraphs: ParsedDocxParagraph[] = [];
  const trailingAnswerKeyMap = new Map<number, number>(); // 1-based question number -> 0-based option index

  const processParagraphElement = async (pEl: Element): Promise<ParsedDocxParagraph> => {
    const spans: { text: string; marked: boolean }[] = [];
    const imgRefs: string[] = [];

    for (let i = 0; i < pEl.childNodes.length; i++) {
      const child = pEl.childNodes[i];
      if (child.nodeType !== 1) continue;
      const el = child as Element;

      if (el.localName === 'oMath' || el.localName === 'oMathPara') {
        const latex = convertOmmlNodeToLatex(el).trim();
        if (latex) {
          equationCount++;
          spans.push({ text: `$${latex}$`, marked: false });
        }
        continue;
      }

      if (el.localName === 'r') {
        const rPr = getFirstDirectChild(el, 'rPr');
        const marked = isRunMarkedAsAnswer(rPr);
        const vertAlign = getRunVertAlign(rPr);

        // Extract any drawings/images inside this run
        const rIds = findImageRelIdsInNode(el);
        for (const rId of rIds) {
          const savedId = await extractImageByRelId(rId);
          if (savedId && !imgRefs.includes(savedId)) {
            imgRefs.push(savedId);
          }
        }

        let runBuf = '';
        for (let j = 0; j < el.childNodes.length; j++) {
          const sub = el.childNodes[j];
          if (sub.nodeType !== 1) continue;
          const subEl = sub as Element;
          if (subEl.localName === 't') {
            runBuf += subEl.textContent || '';
          } else if (subEl.localName === 'tab') {
            runBuf += '\t';
          } else if (subEl.localName === 'br' || subEl.localName === 'cr') {
            runBuf += '\n';
          }
        }

        if (runBuf) {
          const finalText = vertAlign ? formatVertAlignText(runBuf, vertAlign) : runBuf;
          spans.push({ text: finalText, marked });
        }
      } else if (el.localName === 'hyperlink') {
        // Walk runs inside hyperlinks if any
        const runs = getDirectChildrenByLocalName(el, 'r');
        for (const r of runs) {
          const rPr = getFirstDirectChild(r, 'rPr');
          const t = getDirectChildrenByLocalName(r, 't')
            .map((tn) => tn.textContent || '')
            .join('');
          if (t) spans.push({ text: t, marked: isRunMarkedAsAnswer(rPr) });
        }
      }
    }

    // Reconstruct paragraph text & detect which option letters A/B/C/D were underlined/red/highlighted
    let fullText = '';
    const charMarkedFlags: boolean[] = [];
    for (const sp of spans) {
      for (const ch of sp.text) {
        fullText += ch;
        charMarkedFlags.push(sp.marked);
      }
    }

    // Detect option markers `A.` / `B.` / `C.` / `D.` whose letter char is marked!
    const markedOptionLetters: string[] = [];
    const optRegex = /(?:^|[\s\t])([A-D])\s*[.)]/g;
    let m: RegExpExecArray | null;
    while ((m = optRegex.exec(fullText)) !== null) {
      const letterPos = m.index + m[0].indexOf(m[1]);
      if (charMarkedFlags[letterPos]) {
        markedOptionLetters.push(m[1]);
      }
    }

    // Inject `*` right before marked option letters so the unified MCQ parser recognizes them cleanly!
    let annotatedText = fullText;
    if (markedOptionLetters.length > 0) {
      const markedSet = new Set(markedOptionLetters);
      annotatedText = fullText.replace(/(^|[\s\t])([A-D])(\s*[.)])/g, (whole, pre, letter, punct) => {
        if (markedSet.has(letter)) {
          return `${pre}*${letter}${punct}`;
        }
        return whole;
      });
    }

    return {
      text: annotatedText,
      markedOptionLetters,
      imageRefs: imgRefs,
    };
  };

  // Walk top-level children of <w:body> (paragraphs + tables)
  for (let i = 0; i < body.childNodes.length; i++) {
    const node = body.childNodes[i];
    if (node.nodeType !== 1) continue;
    const el = node as Element;

    if (el.localName === 'p') {
      const pRes = await processParagraphElement(el);
      if (pRes.text.trim() || pRes.imageRefs.length > 0) {
        parsedParagraphs.push(pRes);
      }
    } else if (el.localName === 'tbl') {
      // Inspect table rows: could be an Answer Key table (e.g. Row 1: 1, 2, 3 | Row 2: A, C, B) OR option layout table!
      const rows = getDirectChildrenByLocalName(el, 'tr');
      const matrix: string[][] = [];
      for (const tr of rows) {
        const cells = getDirectChildrenByLocalName(tr, 'tc');
        const rowCells: string[] = [];
        for (const tc of cells) {
          const cellPs = getDirectChildrenByLocalName(tc, 'p');
          const cellTexts: string[] = [];
          for (const cp of cellPs) {
            const pRes = await processParagraphElement(cp);
            if (pRes.text.trim()) cellTexts.push(pRes.text.trim());
            if (pRes.imageRefs.length > 0) {
              parsedParagraphs.push({ text: '', markedOptionLetters: [], imageRefs: pRes.imageRefs });
            }
          }
          rowCells.push(cellTexts.join(' ').trim());
        }
        matrix.push(rowCells);
      }

      // Check if table looks like a paired Answer Key table (e.g. Row k has numbers 1, 2, 3 and Row k+1 has A, B, C, D)
      let consumedAsAnswerKey = false;
      const letterToIdx: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
      for (let r = 0; r + 1 < matrix.length; r++) {
        const numsRow = matrix[r];
        const ansRow = matrix[r + 1];
        if (numsRow.length >= 2 && numsRow.length === ansRow.length) {
          let pairMatches = 0;
          for (let c = 0; c < numsRow.length; c++) {
            const qNumMatch = numsRow[c].match(/^(?:câu\s*)?(\d+)$/i);
            const ansMatch = ansRow[c].match(/^([A-D])$/i);
            if (qNumMatch && ansMatch) pairMatches++;
          }
          if (pairMatches >= 2) {
            consumedAsAnswerKey = true;
            for (let c = 0; c < numsRow.length; c++) {
              const qNumMatch = numsRow[c].match(/^(?:câu\s*)?(\d+)$/i);
              const ansMatch = ansRow[c].match(/^([A-D])$/i);
              if (qNumMatch && ansMatch) {
                trailingAnswerKeyMap.set(
                  parseInt(qNumMatch[1], 10),
                  letterToIdx[ansMatch[1].toUpperCase()]
                );
              }
            }
            r++; // skip paired answer row
          }
        }
      }

      // If not an Answer Key table, flatten cells as paragraphs (e.g. 2x2 option tables!)
      if (!consumedAsAnswerKey) {
        for (const rowCells of matrix) {
          const joined = rowCells.filter(Boolean).join('\t');
          if (joined) {
            parsedParagraphs.push({ text: joined, markedOptionLetters: [], imageRefs: [] });
          }
        }
      }
    }
  }

  // 3. Build structured QuizQuestions (preserving per-question attached imageRefs!)
  const quizQuestions: QuizQuestion[] = [];
  let curQText = '';
  let curQNumber: number | null = null;
  let curOptions: string[] = [];
  let curCorrectIdx = -1;
  let curImageRef: string | undefined = undefined;
  let inAnswerKeySection = false;

  const ansTokenMap: Record<string, number> = {
    A: 0,
    B: 1,
    C: 2,
    D: 3,
    '1': 0,
    '2': 1,
    '3': 2,
    '4': 3,
  };

  const flushQuizQuestion = () => {
    if (curQText && curOptions.length >= 2) {
      const qIndex1Based = curQNumber ?? quizQuestions.length + 1;
      quizQuestions.push({
        id: `qq_doc_${Date.now()}_${quizQuestions.length}_${Math.random().toString(36).slice(2, 6)}`,
        question:
          curQText.replace(/^(?:câu\s*\d+\s*[:.)]\s*|bài\s*\d+\s*[:.)]\s*|\d+\s*[:.)]\s*)/i, '').trim() ||
          curQText,
        imageRef: curImageRef,
        options: curOptions.slice(0, 4),
        correctIndex:
          curCorrectIdx >= 0 && curCorrectIdx < curOptions.length
            ? curCorrectIdx
            : trailingAnswerKeyMap.get(qIndex1Based) ?? 0,
        timeLimit: defaultTimeLimit,
        pointsMultiplier: 1,
      });
    }
    curQText = '';
    curQNumber = null;
    curOptions = [];
    curCorrectIdx = -1;
    curImageRef = undefined;
  };

  for (const para of parsedParagraphs) {
    // Attach paragraph image to current question if one is open
    if (para.imageRefs.length > 0 && !curImageRef) {
      curImageRef = para.imageRefs[0];
    }

    const subLines = para.text
      .split('\n')
      .flatMap((raw) => splitInlineMultipleOptions(raw))
      .map((s) => s.trim())
      .filter(Boolean);

    for (const line of subLines) {
      // Detect trailing Answer Key section header ("BẢNG ĐÁP ÁN", "HƯỚNG DẪN CHẤM")
      if (/^(?:bảng\s+đáp\s+án|đáp\s+án\s+đề|hướng\s+dẫn\s+chấm)\b/i.test(line)) {
        flushQuizQuestion();
        inAnswerKeySection = true;
        continue;
      }

      if (inAnswerKeySection) {
        // Parse compact key tokens like "1-B", "2. C", "3A"
        const keyMatches = line.matchAll(/(\d+)\s*[-.:)]?\s*([A-D])\b/gi);
        for (const km of keyMatches) {
          const num = parseInt(km[1], 10);
          const idx = ansTokenMap[km[2].toUpperCase()];
          if (!isNaN(num) && idx !== undefined) {
            trailingAnswerKeyMap.set(num, idx);
          }
        }
        continue;
      }

      // Explicit inline answer line ("Đáp án: B", "ĐA: C")
      const ansLineMatch = line.match(/^(?:đáp\s*án|đa|answer|đ\/a)\s*[:=]\s*([A-Da-d1-4])/i);
      if (ansLineMatch) {
        const idx = ansTokenMap[ansLineMatch[1].toUpperCase()];
        if (idx !== undefined) curCorrectIdx = idx;
        continue;
      }

      // Multiple-choice option line: `*A. ...` or `A. ...`
      const optMatch = line.match(/^(\*)?\s*([A-Da-d])\s*[.):]\s*(.+)$/);
      if (optMatch) {
        const isStarred = Boolean(optMatch[1]);
        const letter = optMatch[2].toUpperCase();
        let content = optMatch[3].trim();
        if (content.endsWith('*')) {
          content = content.slice(0, -1).trim();
          curCorrectIdx = curOptions.length;
        }
        if (isStarred) {
          curCorrectIdx = curOptions.length;
        }
        if (letter === 'A' && curOptions.length >= 2) {
          flushQuizQuestion();
        }
        curOptions.push(content);
        continue;
      }

      // Question header ("Câu 1: ...", "Bài 2. ...", "1. ...")
      const qHeaderMatch = line.match(/^(?:câu|bài)\s*(\d+)\s*[:.)]\s*(.*)$/i);
      const numHeaderMatch = !qHeaderMatch ? line.match(/^(\d+)\s*[.)]\s+(.+)$/) : null;
      if (qHeaderMatch || numHeaderMatch) {
        if (curOptions.length >= 2 || (curQText && qHeaderMatch)) {
          flushQuizQuestion();
        }
        curQNumber = parseInt((qHeaderMatch || numHeaderMatch)![1], 10);
        curQText = line;
        if (para.imageRefs.length > 0 && !curImageRef) {
          curImageRef = para.imageRefs[0];
        }
      } else if (curOptions.length >= 2) {
        flushQuizQuestion();
        curQText = line;
        if (para.imageRefs.length > 0 && !curImageRef) {
          curImageRef = para.imageRefs[0];
        }
      } else if (!curQText) {
        curQText = line;
      } else {
        curQText = `${curQText} ${line}`;
      }
    }
  }

  flushQuizQuestion();

  // Apply trailing Answer Key table / list to any parsed questions whose correctIndex wasn't inline-marked
  if (trailingAnswerKeyMap.size > 0) {
    quizQuestions.forEach((qq, idx) => {
      const mapped = trailingAnswerKeyMap.get(idx + 1);
      if (mapped !== undefined && mapped < qq.options.length) {
        qq.correctIndex = mapped;
      }
    });
  }

  // 4. Also build QuestionBank lines & Pre-Spin Exercise Deck items (works even for non-MCQ open-ended Word worksheets!)
  const plainLinesForQuestionBank: string[] = [];
  const exerciseDeckItems: ExerciseImageItem[] = [];

  if (quizQuestions.length > 0) {
    quizQuestions.forEach((qq, idx) => {
      const correctLetter = ['A', 'B', 'C', 'D'][qq.correctIndex] || 'A';
      const correctText = qq.options[qq.correctIndex] || '';
      const optsInline = qq.options
        .map((o, i) => `${['A', 'B', 'C', 'D'][i]}. ${o}`)
        .join(' · ');
      const promptFull = `Câu ${idx + 1}: ${qq.question} (${optsInline})`;
      const ansFull = `${correctLetter}. ${correctText}`;
      const imgSuffix = qq.imageRef ? ` [img:${qq.imageRef}]` : '';
      plainLinesForQuestionBank.push(`${promptFull} | ${ansFull}${imgSuffix}`);

      exerciseDeckItems.push({
        id: `deck_doc_${Date.now()}_${idx}`,
        caption: promptFull,
        answer: ansFull,
        imageUrl: qq.imageRef ? exerciseImageStorage.resolveImageRef(qq.imageRef) || '' : '',
        createdAt: Date.now() + idx,
      });
    });
  } else {
    // Open-ended / essay Word worksheet (Câu 1 / Bài 1 / standalone paragraphs with equations & images)
    let curPrompt = '';
    let curImg = '';
    const flushOpenExercise = () => {
      const clean = curPrompt.trim();
      if (!clean && !curImg) return;
      const idx = exerciseDeckItems.length;
      const imgTag = curImg ? ` [img:${curImg}]` : '';
      plainLinesForQuestionBank.push(`${clean || `Bài tập ${idx + 1}`}${imgTag}`);
      exerciseDeckItems.push({
        id: `deck_doc_${Date.now()}_${idx}`,
        caption: clean || `Bài tập ${idx + 1}`,
        answer: '',
        imageUrl: curImg ? exerciseImageStorage.resolveImageRef(curImg) || '' : '',
        createdAt: Date.now() + idx,
      });
      curPrompt = '';
      curImg = '';
    };

    for (const para of parsedParagraphs) {
      const t = para.text.trim();
      const startsNewExercise = /^(?:câu|bài)\s*\d+\s*[:.)]/i.test(t);
      if (startsNewExercise && (curPrompt || curImg)) {
        flushOpenExercise();
      }
      if (t) {
        curPrompt = curPrompt ? `${curPrompt} ${t}` : t;
      }
      if (para.imageRefs.length > 0 && !curImg) {
        curImg = para.imageRefs[0];
      }
      // If each short paragraph is a standalone question (no explicit Câu/Bài headers), flush individually
      if (!startsNewExercise && curPrompt.length > 15 && para.imageRefs.length === 0) {
        flushOpenExercise();
      }
    }
    flushOpenExercise();
  }

  return {
    quizQuestions,
    plainLinesForQuestionBank,
    exerciseDeckItems,
    extractedImageCount,
    equationCount,
  };
}

/**
 * Generate and download a genuine Microsoft Word (.docx) sample template containing:
 * - Real Vietnamese THCS math questions
 * - Native Word Math Equation (OMML fraction & square root!)
 * - Standard underlined + red correct answer marking
 */
export async function downloadSampleQuizDocx(): Promise<void> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
  <w:body>
    <w:p>
      <w:r><w:rPr><w:b/></w:rPr><w:t>Câu 1: Tính giá trị biểu thức </w:t></w:r>
      <m:oMath>
        <m:f><m:num><m:r><m:t>1</m:t></m:r></m:num><m:den><m:r><m:t>2</m:t></m:r></m:den></m:f>
        <m:r><m:t>+</m:t></m:r>
        <m:f><m:num><m:r><m:t>3</m:t></m:r></m:num><m:den><m:r><m:t>4</m:t></m:r></m:den></m:f>
      </m:oMath>
      <w:r><w:t> bằng bao nhiêu?</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:rPr><w:u w:val="single"/><w:color w:val="FF0000"/><w:b/></w:rPr><w:t>A.</w:t></w:r>
      <w:r><w:t xml:space="preserve"> </w:t></w:r>
      <m:oMath><m:f><m:num><m:r><m:t>5</m:t></m:r></m:num><m:den><m:r><m:t>4</m:t></m:r></m:den></m:f></m:oMath>
      <w:r><w:tab/><w:t>B. </w:t></w:r>
      <m:oMath><m:f><m:num><m:r><m:t>4</m:t></m:r></m:num><m:den><m:r><m:t>6</m:t></m:r></m:den></m:f></m:oMath>
      <w:r><w:tab/><w:t>C. </w:t></w:r>
      <m:oMath><m:f><m:num><m:r><m:t>3</m:t></m:r></m:num><m:den><m:r><m:t>4</m:t></m:r></m:den></m:f></m:oMath>
      <w:r><w:tab/><w:t>D. 1</w:t></w:r>
    </w:p>

    <w:p>
      <w:r><w:rPr><w:b/></w:rPr><w:t>Câu 2: Nghiệm của phương trình </w:t></w:r>
      <m:oMath><m:rad><m:e><m:r><m:t>x+4</m:t></m:r></m:e></m:rad><m:r><m:t>=3</m:t></m:r></m:oMath>
      <w:r><w:t> là:</w:t></w:r>
    </w:p>
    <w:p><w:r><w:t>A. x = 1</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:u w:val="single"/><w:color w:val="C00000"/></w:rPr><w:t>B.</w:t></w:r><w:r><w:t> x = 5</w:t></w:r></w:p>
    <w:p><w:r><w:t>C. x = 9</w:t></w:r></w:p>
    <w:p><w:r><w:t>D. x = 13</w:t></w:r></w:p>

    <w:p>
      <w:r><w:rPr><w:b/></w:rPr><w:t>Câu 3: Trong tam giác ABC có góc A = 60°, góc B = 50°. Số đo góc C bằng:</w:t></w:r>
    </w:p>
    <w:p><w:r><w:t>A. 60°</w:t><w:tab/><w:t>*B. 70°</w:t><w:tab/><w:t>C. 80°</w:t><w:tab/><w:t>D. 90°</w:t></w:r></w:p>

    <w:p>
      <w:r><w:rPr><w:b/></w:rPr><w:t>Câu 4: Giá trị của biểu thức 2³ + 3² bằng bao nhiêu?</w:t></w:r>
    </w:p>
    <w:p><w:r><w:t>A. 12</w:t><w:tab/><w:t>B. 15</w:t><w:tab/><w:t>C. 17</w:t><w:tab/><w:t>D. 18</w:t></w:r></w:p>
    <w:p><w:r><w:t>Đáp án: C</w:t></w:r></w:p>
  </w:body>
</w:document>`;

  zip.file('word/document.xml', documentXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Mau_De_Trac_Nghiem_Word.docx';
  a.click();
  URL.revokeObjectURL(url);
}
