import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  ListChecks,
  PlayCircle,
  Sigma,
  Sparkles,
  Video,
  X,
  Calculator,
  BookMarked,
} from 'lucide-react';
import { LearningLesson, LearningModule } from '../../api/learning';
import { MathFormula } from '../ui/MathFormula';
import { generateLessonPdf, generateModuleCoursePdf } from '../../utils/coursePdf';

interface LessonReaderModalProps {
  lesson: LearningLesson;
  parentModule?: LearningModule | null;
  completed: boolean;
  completing: boolean;
  onComplete: (lessonId: string) => void;
  onClose: () => void;
  onDownloadNotify?: (title: string, message: string) => void;
}

/**
 * Renders inline Markdown emphasis (**bold**, *italic*, `code`) AND inline LaTeX ($...$) cleanly via KaTeX.
 */
function renderInlineContent(text: string): React.ReactNode[] {
  // Split by inline LaTeX $...$ first (avoiding $$)
  const parts: React.ReactNode[] = [];
  const tokenRegex = /(\$[^$\n]+?\$|\*\*[^*]+?\*\*|\*[^*\n]+?\*|`[^`]+?`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(<React.Fragment key={`t-${keyIdx++}`}>{text.slice(lastIndex, match.index)}</React.Fragment>);
    }
    const token = match[0];
    if (token.startsWith('$') && token.endsWith('$')) {
      const tex = token.slice(1, -1);
      parts.push(
        <MathFormula key={`m-${keyIdx++}`} tex={tex} className="text-sky-200 mx-0.5 text-[13px]" />
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={`i-${keyIdx++}`} className="italic text-sky-200/90">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${keyIdx++}`}
          className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[11px] text-amber-300 border border-slate-700/70"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(<React.Fragment key={`t-${keyIdx++}`}>{text.slice(lastIndex)}</React.Fragment>);
  }
  return parts;
}

function renderStructuredMarkdown(markdown: string): React.ReactNode[] {
  const lines = (markdown || '').split(/\r?\n/);
  const nodes: React.ReactNode[] = [];
  let inMathBlock = false;
  let mathLines: string[] = [];
  let bulletGroup: string[] = [];
  let keyCounter = 0;

  const flushBullets = () => {
    if (bulletGroup.length === 0) return;
    const items = [...bulletGroup];
    bulletGroup = [];
    nodes.push(
      <ul key={`ul-${keyCounter++}`} className="space-y-1.5 pl-4 my-2.5">
        {items.map((item, idx) => (
          <li key={idx} className="relative pl-3 text-[13px] text-slate-300 leading-relaxed">
            <span className="absolute left-0 top-2 h-1.5 w-1.5 rounded-full bg-sky-400" />
            {renderInlineContent(item)}
          </li>
        ))}
      </ul>
    );
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (line.startsWith('$$') && line.endsWith('$$') && line.length > 4) {
      flushBullets();
      const tex = line.slice(2, -2).trim();
      nodes.push(
        <div
          key={`dm-${keyCounter++}`}
          className="my-3.5 rounded-2xl border border-sky-500/25 bg-[#070B14] px-4 py-3 text-center shadow-inner"
        >
          <MathFormula tex={tex} display className="text-sky-200 text-sm" />
        </div>
      );
      continue;
    }

    if (line.startsWith('$$')) {
      flushBullets();
      if (!inMathBlock) {
        inMathBlock = true;
        mathLines = [line.slice(2)];
      } else {
        inMathBlock = false;
        mathLines.push(line.slice(0, -2));
        nodes.push(
          <div
            key={`dm-${keyCounter++}`}
            className="my-3.5 rounded-2xl border border-sky-500/25 bg-[#070B14] px-4 py-3 text-center shadow-inner"
          >
            <MathFormula tex={mathLines.join(' ').trim()} display className="text-sky-200 text-sm" />
          </div>
        );
        mathLines = [];
      }
      continue;
    }

    if (inMathBlock) {
      mathLines.push(line);
      continue;
    }

    if (!line) {
      flushBullets();
      continue;
    }

    if (line.startsWith('# ')) {
      flushBullets();
      nodes.push(
        <h3
          key={`h1-${keyCounter++}`}
          className="text-base font-bold text-white tracking-tight pt-2 pb-1 border-b border-slate-800/80"
        >
          {line.slice(2)}
        </h3>
      );
      continue;
    }

    if (line.startsWith('## ')) {
      flushBullets();
      nodes.push(
        <h4
          key={`h2-${keyCounter++}`}
          className="text-sm font-bold text-sky-300 mt-5 mb-2 flex items-center gap-2"
        >
          <span className="h-4 w-1 rounded-full bg-sky-400 inline-block" />
          {line.slice(3)}
        </h4>
      );
      continue;
    }

    if (line.startsWith('### ')) {
      flushBullets();
      nodes.push(
        <h5 key={`h3-${keyCounter++}`} className="text-[13px] font-bold text-amber-300 mt-4 mb-1.5">
          {line.slice(4)}
        </h5>
      );
      continue;
    }

    if (line.startsWith('- ') || /^\d+\.\s/.test(line)) {
      bulletGroup.push(line.replace(/^-\s+/, ''));
      continue;
    }

    flushBullets();
    nodes.push(
      <p key={`p-${keyCounter++}`} className="text-[13px] text-slate-300 leading-relaxed my-2">
        {renderInlineContent(line)}
      </p>
    );
  }

  flushBullets();
  return nodes;
}

export const LessonReaderModal: React.FC<LessonReaderModalProps> = ({
  lesson,
  parentModule,
  completed,
  completing,
  onComplete,
  onClose,
  onDownloadNotify,
}) => {
  const [showVideo, setShowVideo] = useState<boolean>(true);

  const handleDownloadFichePdf = () => {
    generateLessonPdf(lesson, parentModule?.title);
    onDownloadNotify?.(
      'Fiche de Cours PDF Générée !',
      `Le support complet "${lesson.title}" a été téléchargé en PDF.`
    );
  };

  const handleDownloadFullModulePdf = () => {
    if (!parentModule) return;
    generateModuleCoursePdf(parentModule);
    onDownloadNotify?.(
      'Manuel Complet PDF Téléchargé !',
      `Le cours complet "${parentModule.title}" (${parentModule.lessons.length} chapitres) a été généré en PDF.`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-5">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-sky-500/30 bg-[#0B1220] shadow-2xl"
      >
        {/* Top Sticky Header */}
        <div className="flex flex-col gap-3 border-b border-slate-800 bg-[#070B14]/95 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-400">
              <BookOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-mono uppercase font-bold text-sky-400">
                  {parentModule ? `${parentModule.title} · Chapitre ${lesson.orderIndex}` : `Fiche Pédagogique #${lesson.orderIndex}`}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-mono text-slate-300">
                  <Clock className="h-3 w-3 text-sky-400" />
                  {lesson.durationMinutes} min
                </span>
                {completed && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> Validée
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-bold text-white mt-0.5 leading-snug">
                {lesson.title}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={handleDownloadFichePdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25 transition"
              title="Télécharger cette leçon en PDF"
            >
              <FileText className="h-3.5 w-3.5" />
              Fiche PDF
            </button>

            {parentModule && (
              <button
                onClick={handleDownloadFullModulePdf}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-[11px] font-bold text-amber-300 hover:bg-amber-500/25 transition"
                title="Télécharger le manuel PDF complet du module de certification"
              >
                <Download className="h-3.5 w-3.5" />
                Cours Complet PDF
              </button>
            )}

            <button
              onClick={onClose}
              className="rounded-xl border border-slate-800 p-2 text-slate-400 hover:text-white hover:bg-slate-800 transition"
              aria-label="Fermer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Course Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Executive Summary */}
          <div className="rounded-2xl border border-sky-500/20 bg-gradient-to-r from-sky-500/10 via-[#070B14] to-indigo-500/10 p-4 text-xs text-slate-200 leading-relaxed">
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400 block mb-1">
              Objectif Pédagogique du Chapitre
            </span>
            {lesson.summary}
          </div>

          {/* Embedded Verified YouTube Video Section */}
          {lesson.videoEmbedUrl && (
            <div className="rounded-2xl border border-violet-500/30 bg-[#070B14] overflow-hidden shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 bg-violet-500/10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/20 text-violet-300 border border-violet-500/30">
                    <Video className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-white truncate">
                        {lesson.videoTitle || 'Cours Vidéo Associé'}
                      </span>
                      <span className="rounded-full border border-violet-400/40 bg-violet-500/20 px-2 py-0.5 text-[10px] font-bold text-violet-200">
                        {lesson.videoLanguage === 'EN' ? 'EN · Sous-titres FR disponibles' : 'FR · Français'}
                      </span>
                    </div>
                    {lesson.videoChannel && (
                      <span className="text-[11px] text-slate-400 block">
                        Chaîne pédagogique : {lesson.videoChannel}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowVideo((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:text-white transition"
                  >
                    <PlayCircle className="h-3.5 w-3.5 text-violet-400" />
                    {showVideo ? 'Masquer lecteur' : 'Afficher la vidéo'}
                  </button>
                  {lesson.videoUrl && (
                    <a
                      href={lesson.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-violet-200 hover:bg-violet-500/25 transition"
                    >
                      YouTube
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>

              {showVideo && (
                <div className="relative w-full aspect-video bg-black">
                  <iframe
                    src={`${lesson.videoEmbedUrl}?rel=0&modestbranding=1`}
                    title={lesson.videoTitle || lesson.title}
                    className="absolute inset-0 h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                </div>
              )}
            </div>
          )}

          {/* Main Textbook Lecture (Rich Markdown + KaTeX) */}
          <div className="rounded-2xl border border-slate-800 bg-[#080E1B] p-5 sm:p-6">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-sky-400 mb-3">
              <GraduationCap className="h-4 w-4" />
              Cours Magistral Approfondi
            </div>
            <div className="space-y-1">{renderStructuredMarkdown(lesson.contentMarkdown)}</div>
          </div>

          {/* Key Formulas Grid */}
          {lesson.keyFormulas && lesson.keyFormulas.length > 0 && (
            <div className="rounded-2xl border border-cyan-500/30 bg-cyan-500/5 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-cyan-300 uppercase tracking-wider">
                <Sigma className="h-4 w-4 text-cyan-400" />
                Formules Mathématiques Clés & Identification des Variables
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {lesson.keyFormulas.map((formula, idx) => {
                  const [expr, ...descParts] = formula.split('|');
                  const desc = descParts.join(' | ').trim();
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-800 bg-[#070B14] p-3.5 flex flex-col gap-1"
                    >
                      <code className="font-mono text-xs font-bold text-cyan-200">{expr.trim()}</code>
                      {desc && <span className="text-[11px] text-slate-400 leading-relaxed">{desc}</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Worked Numerical Case Study */}
          {lesson.caseStudy && (
            <div className="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300 uppercase tracking-wider">
                <Calculator className="h-4 w-4 text-amber-400" />
                Étude de Cas Chiffrée — Application Salle de Marché
              </div>
              <div className="rounded-xl border border-amber-500/20 bg-[#070B14]/90 p-4 text-xs text-slate-200 whitespace-pre-wrap font-mono leading-relaxed">
                {lesson.caseStudy.trim()}
              </div>
            </div>
          )}

          {/* Institutional Glossary + Practical Checklist side by side on large screens */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {lesson.glossaryTerms && lesson.glossaryTerms.length > 0 && (
              <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-300 uppercase tracking-wider">
                  <BookMarked className="h-4 w-4 text-indigo-400" />
                  Glossaire Institutionnel
                </div>
                <div className="space-y-2">
                  {lesson.glossaryTerms.map((term, idx) => {
                    const colon = term.indexOf(':');
                    const head = colon > 0 ? term.slice(0, colon).trim() : term;
                    const body = colon > 0 ? term.slice(colon + 1).trim() : '';
                    return (
                      <div key={idx} className="rounded-xl border border-slate-800 bg-[#070B14] p-3 text-xs">
                        <span className="font-bold text-indigo-300 block mb-0.5">{head}</span>
                        {body && <span className="text-slate-300 leading-relaxed">{body}</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-5">
              {lesson.practicalChecklist && lesson.practicalChecklist.length > 0 && (
                <div className="rounded-2xl border border-sky-500/30 bg-sky-500/5 p-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-sky-300 uppercase tracking-wider">
                    <ListChecks className="h-4 w-4 text-sky-400" />
                    Checklist Opérationnelle MarketSim
                  </div>
                  <ul className="space-y-2">
                    {lesson.practicalChecklist.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-[#070B14] p-2.5 text-xs text-slate-300"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-sky-400 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {lesson.keyTakeaways && lesson.keyTakeaways.length > 0 && (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 space-y-2.5">
                  <span className="text-xs font-bold text-emerald-300 flex items-center gap-2 uppercase tracking-wider">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    Points Clés à Retenir pour le Quiz (≥ 75%)
                  </span>
                  <ul className="list-disc pl-5 text-xs text-slate-200 space-y-1.5 leading-relaxed">
                    {lesson.keyTakeaways.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#070B14]/95 px-6 py-4">
          <span className="text-xs text-slate-400 font-mono">
            Temps d'étude conseillé : {lesson.durationMinutes} min · Vidéo + Étude de cas + PDF inclus
          </span>

          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition"
            >
              Fermer
            </button>

            <button
              onClick={() => onComplete(lesson.id)}
              disabled={completing || completed}
              className={`flex items-center gap-2 rounded-xl py-2 px-5 text-xs font-bold border transition ${
                completed
                  ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300 cursor-default'
                  : 'border-sky-400/50 bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-lg shadow-sky-500/20 hover:brightness-110'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              {completed ? 'Leçon Déjà Validée' : completing ? 'Validation...' : 'Marquer comme Lu & Validé'}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
