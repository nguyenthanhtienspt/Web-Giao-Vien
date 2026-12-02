import React from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathSegment {
  type: 'text' | 'inline' | 'block';
  content: string;
}

/**
 * Detect whether a text string contains LaTeX math delimiters ($...$, $$...$$, \(...\), \[...\]).
 */
export function containsMathFormula(text: string | null | undefined): boolean {
  if (!text) return false;
  return /\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]/.test(text);
}

/**
 * Tokenize mixed Vietnamese prose + LaTeX math safely without breaking on stray `$`.
 */
function parseMathSegments(input: string): MathSegment[] {
  const segments: MathSegment[] = [];
  // Match $$...$$, \[...\], \(...\), or inline $...$ (single-line, non-empty, not starting/ending with raw space alone)
  const regex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s)\$|\$[^$\s]\$)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: input.slice(lastIndex, match.index),
      });
    }

    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({ type: 'block', content: token.slice(2, -2).trim() });
    } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
      segments.push({ type: 'block', content: token.slice(2, -2).trim() });
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      segments.push({ type: 'inline', content: token.slice(2, -2).trim() });
    } else if (token.startsWith('$') && token.endsWith('$')) {
      segments.push({ type: 'inline', content: token.slice(1, -1).trim() });
    } else {
      segments.push({ type: 'text', content: token });
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({
      type: 'text',
      content: input.slice(lastIndex),
    });
  }

  return segments;
}

interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Renders Vietnamese classroom text mixed with razor-sharp KaTeX math formulas
 * (fractions, square roots, systems of equations, geometry angles, Greek letters, etc.).
 */
export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  if (!text) return null;

  // Fast path: plain text without LaTeX delimiters
  if (!text.includes('$') && !text.includes('\\(') && !text.includes('\\[')) {
    return <span className={className}>{text}</span>;
  }

  const segments = parseMathSegments(text);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
        }
        try {
          const html = katex.renderToString(seg.content, {
            displayMode: seg.type === 'block',
            throwOnError: false,
            strict: false,
            trust: false,
          });
          return seg.type === 'block' ? (
            <span
              key={idx}
              className="block my-1.5 overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <span
              key={idx}
              className="inline-block align-middle mx-0.5"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } catch {
          return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
        }
      })}
    </span>
  );
};
