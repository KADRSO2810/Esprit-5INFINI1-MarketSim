import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { LearningLesson, LearningModule } from '../api/learning';

type DocWithAutoTable = jsPDF & { lastAutoTable?: { finalY: number } };

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 16;
const CONTENT_W = PAGE_W - MARGIN * 2;

const COLORS = {
  navy: [11, 18, 36] as [number, number, number],
  slateDark: [30, 41, 59] as [number, number, number],
  slateBody: [51, 65, 85] as [number, number, number],
  slateMuted: [100, 116, 139] as [number, number, number],
  gold: [217, 119, 6] as [number, number, number],
  goldLight: [254, 243, 199] as [number, number, number],
  sky: [2, 132, 199] as [number, number, number],
  skyLight: [224, 242, 254] as [number, number, number],
  emerald: [5, 150, 105] as [number, number, number],
  emeraldLight: [209, 250, 229] as [number, number, number],
  bgLight: [248, 250, 252] as [number, number, number],
  border: [203, 213, 225] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

/**
 * Converts LaTeX expressions & non-WinAnsi mathematical symbols to crisp Latin-1
 * so jsPDF's built-in Helvetica font never outputs garbled characters.
 */
function sanitizeForPdf(input: string): string {
  if (!input) return '';
  let s = input;

  // Strip LaTeX delimiters $$...$$ and $...$ while keeping cleaned content
  s = s.replace(/\$\$([\s\S]*?)\$\$/g, (_, inner: string) => cleanLatex(inner));
  s = s.replace(/\$([^$\n]+?)\$/g, (_, inner: string) => cleanLatex(inner));

  // Strip markdown emphasis (**bold**, *italic*, `code`)
  s = s.replace(/\*\*([^*]+)\*\*/g, '$1');
  s = s.replace(/\*([^*\n]+)\*/g, '$1');
  s = s.replace(/`([^`]+)`/g, '$1');

  // Replace non-WinAnsi Unicode math & typographic glyphs cleanly
  const replacements: Array<[RegExp, string]> = [
    [/\\,/g, ' '],
    [/\\;/g, ' '],
    [/\\quad/g, '  '],
    [/\\qquad/g, '   '],
    [/[“”«»]/g, '"'],
    [/[‘’]/g, "'"],
    [/[–—]/g, '-'],
    [/•/g, '-'],
    [/→/g, '->'],
    [/←/g, '<-'],
    [/⇒/g, '=>'],
    [/≈/g, '~'],
    [/≤/g, '<='],
    [/≥/g, '>='],
    [/≠/g, '!='],
    [/×/g, 'x'],
    [/÷/g, '/'],
    [/−/g, '-'],
    [/±/g, '+/-'],
    [/√/g, 'racine'],
    [/∞/g, 'inf'],
    [/∈/g, 'dans'],
    [/∑/g, 'Somme'],
    [/∏/g, 'Produit'],
    [/Δ/g, 'Delta '],
    [/σ/g, 'sigma'],
    [/λ/g, 'lambda'],
    [/μ/g, 'mu'],
    [/α/g, 'alpha'],
    [/β/g, 'beta'],
    [/γ/g, 'gamma'],
    [/θ/g, 'theta'],
    [/φ/g, 'phi'],
    [/π/g, 'pi'],
    [/€|EUR/g, 'EUR'],
    [/✓|✔/g, '[OK]'],
    [/\u00A0/g, ' '],
  ];
  for (const [re, rep] of replacements) {
    s = s.replace(re, rep);
  }
  // Remove any remaining unsupported non-Latin-1 codepoints (like emojis)
  s = s.replace(/[^\x20-\x7E\xA0-\xFF\n\t]/g, '');
  return s.replace(/[ \t]{2,}/g, ' ').trim();
}

function cleanLatex(expr: string): string {
  let out = expr;
  out = out.replace(/\\underbrace\{([^}]*)\}_\{([^}]*)\}/g, '$1 ($2)');
  out = out.replace(/\\text\{([^}]*)\}/g, '$1');
  out = out.replace(/\\mathbb\{E\}/g, 'E');
  out = out.replace(/\\mathbb\{R\}/g, 'R');
  out = out.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1) / ($2)');
  out = out.replace(/\\sqrt\{([^}]*)\}/g, 'racine($1)');
  out = out.replace(/\\overline\{([^}]*)\}/g, '$1_moy');
  out = out.replace(/\\hat\{([^}]*)\}/g, '$1_est');
  out = out.replace(/\\bar\{([^}]*)\}/g, '$1_moy');
  out = out.replace(/\\sum_?\{?[^} ]*\}?\^?\{?[^} ]*\}?/g, 'Somme');
  out = out.replace(/\\prod_?\{?[^} ]*\}?\^?\{?[^} ]*\}?/g, 'Produit');
  out = out.replace(/\\times|\\cdot/g, ' x ');
  out = out.replace(/\\approx/g, ' ~ ');
  out = out.replace(/\\le|\\leq/g, ' <= ');
  out = out.replace(/\\ge|\\geq/g, ' >= ');
  out = out.replace(/\\rightarrow/g, ' -> ');
  out = out.replace(/\\mid/g, ' | ');
  out = out.replace(/\\in/g, ' dans ');
  out = out.replace(/\\subseteq/g, ' inclus dans ');
  out = out.replace(/\\setminus/g, ' \\ ');
  out = out.replace(/\\cup/g, ' U ');
  out = out.replace(/\\infty/g, 'inf');
  out = out.replace(/\\Delta/g, 'Delta');
  out = out.replace(/\\sigma/g, 'sigma');
  out = out.replace(/\\lambda/g, 'lambda');
  out = out.replace(/\\mu/g, 'mu');
  out = out.replace(/\\alpha/g, 'alpha');
  out = out.replace(/\\beta/g, 'beta');
  out = out.replace(/\\gamma/g, 'gamma');
  out = out.replace(/\\theta/g, 'theta');
  out = out.replace(/\\phi/g, 'phi');
  out = out.replace(/\\pi/g, 'pi');
  out = out.replace(/\\left|\\right|\\Big|\\big/g, '');
  out = out.replace(/\\[,;!]/g, ' ');
  out = out.replace(/\\([%$&#_{}])/g, '$1');
  out = out.replace(/[{}]/g, '');
  out = out.replace(/\\/g, '');
  return out.replace(/\s+/g, ' ').trim();
}

function addPageFooters(doc: jsPDF, documentTitle: string) {
  const totalPages = doc.getNumberOfPages();
  const safeTitle = sanitizeForPdf(documentTitle).slice(0, 68);
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    // Skip cover page footer for full module cover if page 1 is dark cover
    if (i === 1 && totalPages > 1) continue;
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, PAGE_H - 13, PAGE_W - MARGIN, PAGE_H - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.slateMuted);
    doc.text(`ESPRIT MarketSim Academy  |  ${safeTitle}`, MARGIN, PAGE_H - 8.5);
    doc.text(`Page ${i} / ${totalPages}`, PAGE_W - MARGIN, PAGE_H - 8.5, { align: 'right' });
  }
}

function ensureSpace(doc: jsPDF, currentY: number, needed: number): number {
  if (currentY + needed > PAGE_H - 20) {
    doc.addPage();
    return 18;
  }
  return currentY;
}

function renderLessonSection(doc: DocWithAutoTable, lesson: LearningLesson, lessonNum: number, moduleTitle?: string) {
  let y = 18;

  // Lesson Banner Header
  doc.setFillColor(...COLORS.navy);
  doc.roundedRect(MARGIN, y, CONTENT_W, 24, 3, 3, 'F');
  doc.setFillColor(...COLORS.gold);
  doc.rect(MARGIN, y, 3, 24, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(251, 191, 36);
  const kicker = moduleTitle
    ? `CHAPITRE ${lessonNum}  |  ${sanitizeForPdf(moduleTitle).toUpperCase()}`
    : `FICHE DE COURS  |  CHAPITRE ${lessonNum}`;
  doc.text(kicker.slice(0, 88), MARGIN + 7, y + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(...COLORS.white);
  const titleLines = doc.splitTextToSize(sanitizeForPdf(lesson.title), CONTENT_W - 14);
  doc.text(titleLines.slice(0, 2), MARGIN + 7, y + 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(186, 230, 253);
  doc.text(`Duree recommandee : ${lesson.durationMinutes} min  |  Cours institutionnel complet`, MARGIN + 7, y + 21);

  y += 30;

  // Summary box
  const summaryLines = doc.splitTextToSize(sanitizeForPdf(lesson.summary), CONTENT_W - 10);
  const sumH = summaryLines.length * 4.5 + 7;
  doc.setFillColor(...COLORS.skyLight);
  doc.setDrawColor(125, 211, 252);
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN, y, CONTENT_W, sumH, 2, 2, 'FD');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.slateDark);
  doc.text(summaryLines, MARGIN + 5, y + 5.5);
  y += sumH + 6;

  // Video reference box
  if (lesson.videoUrl && lesson.videoTitle) {
    y = ensureSpace(doc, y, 16);
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(...COLORS.border);
    doc.roundedRect(MARGIN, y, CONTENT_W, 13.5, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.sky);
    doc.text(
      `VIDEO DU COURS (${lesson.videoLanguage || 'FR'}) : ${sanitizeForPdf(lesson.videoTitle).slice(0, 72)}`,
      MARGIN + 4,
      y + 5.2
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.slateMuted);
    doc.text(
      `Chaine : ${sanitizeForPdf(lesson.videoChannel || 'YouTube')}   |   Lien direct : ${lesson.videoUrl}`,
      MARGIN + 4,
      y + 10.5
    );
    y += 18;
  }

  // Parse and render structured Markdown body
  const rawLines = (lesson.contentMarkdown || '').split(/\r?\n/);
  let inDisplayMath = false;
  let mathBuffer: string[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i].trim();

    if (raw.startsWith('$$') && raw.endsWith('$$') && raw.length > 4) {
      const cleaned = sanitizeForPdf(raw);
      y = renderFormulaBox(doc, y, cleaned);
      continue;
    }

    if (raw.startsWith('$$')) {
      if (!inDisplayMath) {
        inDisplayMath = true;
        mathBuffer = [raw.replace(/^\$\$/, '')];
      } else {
        inDisplayMath = false;
        mathBuffer.push(raw.replace(/\$\$$/, ''));
        y = renderFormulaBox(doc, y, sanitizeForPdf(`$$${mathBuffer.join(' ')}$$`));
        mathBuffer = [];
      }
      continue;
    }

    if (inDisplayMath) {
      mathBuffer.push(raw);
      continue;
    }

    if (!raw) {
      y += 2;
      continue;
    }

    if (raw.startsWith('# ')) {
      const text = sanitizeForPdf(raw.slice(2));
      y = ensureSpace(doc, y, 12);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(...COLORS.navy);
      const lines = doc.splitTextToSize(text, CONTENT_W);
      doc.text(lines, MARGIN, y + 4);
      y += lines.length * 5.2 + 3;
      continue;
    }

    if (raw.startsWith('## ') || raw.startsWith('### ')) {
      const text = sanitizeForPdf(raw.replace(/^#{2,3}\s+/, ''));
      y = ensureSpace(doc, y, 11);
      y += 2;
      doc.setFillColor(...COLORS.sky);
      doc.rect(MARGIN, y, 2, 5.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(...COLORS.navy);
      const lines = doc.splitTextToSize(text, CONTENT_W - 6);
      doc.text(lines, MARGIN + 4.5, y + 4.2);
      y += lines.length * 4.8 + 2.5;
      continue;
    }

    const isBullet = raw.startsWith('- ') || /^\d+\.\s/.test(raw);
    const cleaned = sanitizeForPdf(isBullet ? raw.replace(/^-\s+/, '• ') : raw);
    if (!cleaned) continue;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.slateBody);
    const indent = isBullet ? 4 : 0;
    const lines = doc.splitTextToSize(cleaned, CONTENT_W - indent);
    y = ensureSpace(doc, y, lines.length * 4.4 + 2);
    doc.text(lines, MARGIN + indent, y + 3.6);
    y += lines.length * 4.4 + 1.4;
  }

  // Dedicated Key Formulas Table
  if (lesson.keyFormulas && lesson.keyFormulas.length > 0) {
    y = ensureSpace(doc, y, 28);
    y += 3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...COLORS.navy);
    doc.text('FORMULES MATHEMATIQUES CLES & VARIABLES', MARGIN, y + 4);
    y += 7;

    const rows = lesson.keyFormulas.map((f) => {
      const parts = f.split('|');
      return [
        sanitizeForPdf(parts[0] || f),
        sanitizeForPdf(parts.slice(1).join(' | ') || 'Formule fondamentale du module'),
      ];
    });

    autoTable(doc, {
      startY: y,
      head: [['Formule', 'Signification & Variables']],
      body: rows,
      margin: { left: MARGIN, right: MARGIN },
      styles: { fontSize: 8.5, cellPadding: 3, textColor: COLORS.slateDark },
      headStyles: { fillColor: COLORS.navy, textColor: COLORS.white, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: COLORS.bgLight },
      columnStyles: { 0: { cellWidth: 82, fontStyle: 'bold' } },
    });
    y = (doc.lastAutoTable?.finalY ?? y + 20) + 6;
  }

  // Worked Numerical Case Study Callout
  if (lesson.caseStudy) {
    const csLines = doc.splitTextToSize(sanitizeForPdf(lesson.caseStudy), CONTENT_W - 10);
    const blockH = csLines.length * 4.2 + 12;
    if (y + Math.min(blockH, 60) > PAGE_H - 20) {
      doc.addPage();
      y = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.gold);
    doc.text('ETUDE DE CAS CHIFFREE & APPLICATION SALLE DE MARCHE', MARGIN, y + 4);
    y += 7;

    // Split case study across pages safely if long
    let lineIdx = 0;
    while (lineIdx < csLines.length) {
      const availH = PAGE_H - 24 - y;
      const linesFit = Math.max(4, Math.floor((availH - 8) / 4.2));
      const chunk = csLines.slice(lineIdx, lineIdx + linesFit);
      const boxH = chunk.length * 4.2 + 7;

      doc.setFillColor(...COLORS.goldLight);
      doc.setDrawColor(245, 158, 11);
      doc.setLineWidth(0.35);
      doc.roundedRect(MARGIN, y, CONTENT_W, boxH, 2, 2, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...COLORS.slateDark);
      doc.text(chunk, MARGIN + 5, y + 5.2);

      y += boxH + 5;
      lineIdx += linesFit;
      if (lineIdx < csLines.length) {
        doc.addPage();
        y = 18;
      }
    }
  }

  // Institutional Glossary Table
  if (lesson.glossaryTerms && lesson.glossaryTerms.length > 0) {
    y = ensureSpace(doc, y, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...COLORS.navy);
    doc.text('GLOSSAIRE INSTITUTIONNEL', MARGIN, y + 4);
    y += 7;

    const gRows = lesson.glossaryTerms.map((g) => {
      const colonIdx = g.indexOf(':');
      if (colonIdx > 0) {
        return [sanitizeForPdf(g.slice(0, colonIdx)), sanitizeForPdf(g.slice(colonIdx + 1))];
      }
      return [sanitizeForPdf(g), ''];
    });

    autoTable(doc, {
      startY: y,
      head: [['Terme Financier', 'Definition Rigoureuse']],
      body: gRows,
      margin: { left: MARGIN, right: MARGIN },
      styles: { fontSize: 8.5, cellPadding: 2.8, textColor: COLORS.slateDark },
      headStyles: { fillColor: [30, 58, 138], textColor: COLORS.white, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: COLORS.bgLight },
      columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold' } },
    });
    y = (doc.lastAutoTable?.finalY ?? y + 20) + 6;
  }

  // Practical MarketSim Checklist + Quiz Key Takeaways
  if (lesson.practicalChecklist && lesson.practicalChecklist.length > 0) {
    y = ensureSpace(doc, y, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.sky);
    doc.text('CHECKLIST PRATIQUE SUR MARKETSIM', MARGIN, y + 4);
    y += 6.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...COLORS.slateBody);
    for (const item of lesson.practicalChecklist) {
      const lines = doc.splitTextToSize(`[ ] ${sanitizeForPdf(item)}`, CONTENT_W - 6);
      y = ensureSpace(doc, y, lines.length * 4.3 + 2);
      doc.text(lines, MARGIN + 3, y + 3.5);
      y += lines.length * 4.3 + 1.5;
    }
    y += 3;
  }

  if (lesson.keyTakeaways && lesson.keyTakeaways.length > 0) {
    const bulletLines = lesson.keyTakeaways.flatMap((t) =>
      doc.splitTextToSize(`- ${sanitizeForPdf(t)}`, CONTENT_W - 10)
    );
    const boxH = bulletLines.length * 4.4 + 12;
    y = ensureSpace(doc, y, boxH + 4);

    doc.setFillColor(...COLORS.emeraldLight);
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(0.35);
    doc.roundedRect(MARGIN, y, CONTENT_W, boxH, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.emerald);
    doc.text('POINTS CLES A RETENIR POUR LA CERTIFICATION (QCM >= 75%)', MARGIN + 5, y + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(...COLORS.slateDark);
    doc.text(bulletLines, MARGIN + 5, y + 11.5);
  }
}

function renderFormulaBox(doc: jsPDF, y: number, formulaText: string): number {
  const lines = doc.splitTextToSize(formulaText, CONTENT_W - 14);
  const boxH = lines.length * 4.8 + 6;
  const startY = ensureSpace(doc, y, boxH + 4);

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(...COLORS.sky);
  doc.setLineWidth(0.35);
  doc.roundedRect(MARGIN + 3, startY, CONTENT_W - 6, boxH, 2, 2, 'FD');

  doc.setFont('courier', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.navy);
  doc.text(lines, MARGIN + 8, startY + 5);

  return startY + boxH + 4;
}

/**
 * Generates and downloads a complete, publication-grade multi-page PDF course manual
 * for an entire Certification Module (Cover page + Table of Contents + all detailed lessons).
 */
export function generateModuleCoursePdf(module: LearningModule): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as DocWithAutoTable;

  // =========================================================================
  // PAGE 1 : LUXURY ACADEMIC COVER PAGE
  // =========================================================================
  doc.setFillColor(...COLORS.navy);
  doc.rect(0, 0, PAGE_W, PAGE_H, 'F');

  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(1.0);
  doc.rect(10, 10, PAGE_W - 20, PAGE_H - 20);
  doc.setDrawColor(56, 189, 248);
  doc.setLineWidth(0.35);
  doc.rect(13, 13, PAGE_W - 26, PAGE_H - 26);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(56, 189, 248);
  doc.text('ESPRIT SCHOOL OF ENGINEERING  |  ACADEMIE FINANCIERE MARKETSIM', PAGE_W / 2, 34, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text('MANUEL DE COURS OFFICIEL DE PREPARATION A LA CERTIFICATION', PAGE_W / 2, 42, { align: 'center' });

  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.7);
  doc.line(PAGE_W / 2 - 42, 48, PAGE_W / 2 + 42, 48);

  // Module Category Pill
  doc.setFillColor(30, 41, 59);
  doc.roundedRect(PAGE_W / 2 - 40, 58, 80, 9, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(251, 191, 36);
  doc.text(`${module.category}  |  NIVEAU ${module.level}`, PAGE_W / 2, 63.8, { align: 'center' });

  // Main Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...COLORS.white);
  const coverTitle = doc.splitTextToSize(sanitizeForPdf(module.title), PAGE_W - 44);
  doc.text(coverTitle, PAGE_W / 2, 86, { align: 'center' });

  // Subtitle / Description
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(203, 213, 225);
  const coverDesc = doc.splitTextToSize(sanitizeForPdf(module.description), PAGE_W - 50);
  doc.text(coverDesc, PAGE_W / 2, 108, { align: 'center' });

  // Certification Target Box
  doc.setFillColor(15, 23, 42);
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.5);
  doc.roundedRect(24, 134, PAGE_W - 48, 34, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(251, 191, 36);
  doc.text('CERTIFICATION VISEE & PACK RECOMPENSE ADMIN', PAGE_W / 2, 143, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...COLORS.white);
  doc.text(sanitizeForPdf(module.certificationTitle || module.title), PAGE_W / 2, 152, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(125, 211, 252);
  const rewardLine = sanitizeForPdf(
    module.rewardPreviewSummary || 'Validation cours + QCM (>= 75%) -> Certificat PDF & Recompense Admin'
  );
  doc.text(doc.splitTextToSize(rewardLine, PAGE_W - 60), PAGE_W / 2, 160, { align: 'center' });

  // Syllabus / Table of Contents on Cover Page
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(248, 250, 252);
  doc.text('SOMMAIRE DU MANUEL COMPLET', 24, 186);

  let tocY = 195;
  module.lessons.forEach((les, idx) => {
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(24, tocY - 4, PAGE_W - 48, 19, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(56, 189, 248);
    doc.text(`Chapitre ${idx + 1} (${les.durationMinutes} min)`, 29, tocY + 2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.white);
    doc.text(sanitizeForPdf(les.title).slice(0, 72), 29, tocY + 8);

    if (les.videoTitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(`Video incluse (${les.videoLanguage || 'FR'}) : ${sanitizeForPdf(les.videoTitle).slice(0, 68)}`, 29, tocY + 13);
    }
    tocY += 23;
  });

  // Cover footer
  const todayStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Edition Academique 2026-2027  |  Duree totale : ${module.durationMinutes} min  |  Genere le ${sanitizeForPdf(todayStr)}`,
    PAGE_W / 2,
    PAGE_H - 22,
    { align: 'center' }
  );

  // =========================================================================
  // PAGES 2+ : EACH HYPER-COMPLETE LESSON
  // =========================================================================
  module.lessons.forEach((lesson, index) => {
    doc.addPage();
    renderLessonSection(doc, lesson, index + 1, module.title);
  });

  addPageFooters(doc, module.title);

  const safeSlug = module.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`ESPRIT_Cours_Complet_${safeSlug}.pdf`);
}

/**
 * Generates and downloads a clean multi-page PDF fiche for a single lesson.
 */
export function generateLessonPdf(lesson: LearningLesson, moduleTitle?: string): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as DocWithAutoTable;

  renderLessonSection(doc, lesson, lesson.orderIndex || 1, moduleTitle);
  addPageFooters(doc, lesson.title);

  const safeSlug = lesson.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`ESPRIT_Fiche_Cours_${safeSlug}.pdf`);
}
