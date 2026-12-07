import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

export interface MathFormulaProps {
  /** Valid LaTeX expression rendered via KaTeX */
  tex: string;
  /** Render in display (centered block) mode vs inline mode */
  display?: boolean;
  /** Optional wrapper classes (controls text color & sizing inherited by KaTeX) */
  className?: string;
  /** Optional accessible label */
  ariaLabel?: string;
}

/**
 * Publication-grade LaTeX mathematical formula renderer backed by KaTeX.
 * Synchronous, zero-CDN, dark/light theme aware, and horizontally scrollable on narrow screens.
 */
export const MathFormula: React.FC<MathFormulaProps> = ({
  tex,
  display = false,
  className = '',
  ariaLabel,
}) => {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
        output: 'htmlAndMathml',
      });
    } catch {
      return tex;
    }
  }, [tex, display]);

  if (display) {
    return (
      <div
        role="math"
        aria-label={ariaLabel ?? tex}
        className={`math-display-wrap overflow-x-auto overflow-y-hidden max-w-full ${className}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <span
      role="math"
      aria-label={ariaLabel ?? tex}
      className={`math-inline-wrap inline-flex items-baseline align-baseline ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

export default MathFormula;
