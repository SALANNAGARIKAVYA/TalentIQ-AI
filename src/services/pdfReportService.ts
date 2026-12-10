import { jsPDF } from 'jspdf';
import autoTable, { UserOptions } from 'jspdf-autotable';
import {
  AssessmentReportRecord,
  AssessmentStudyPlanRecord,
  CareerStudyPlanRecord,
  CodingLanguage,
  CodingSubmissionRecord,
  LearningPreferences,
  LearningRoadmapData,
  LearningRoadmapProgressPayload,
  LearningRoadmapProgressRecord,
  LearningRoadmapRecord,
  MockInterviewSessionRecord,
  PlacementReadinessAiInsights,
  ResumeAnalysisRecord,
  ResumeAnalysisResult,
  SkillGapAnalysisRecord,
  SkillGapEvaluationResult,
} from '../types';
import {
  CODING_AI_ADVISORY_NOTICE,
  CODING_LANGUAGE_LABELS,
} from '../schemas/codingSchema';
import { CAREER_ASSISTANT_ADVISORY_NOTICE } from '../schemas/careerAssistantSchema';
import { PLACEMENT_READINESS_ADVISORY_NOTICE } from '../schemas/placementReadinessSchema';
import { CodingDashboardMetrics } from '../utils/codingAnalytics';
import { computeMockInterviewDashboardMetrics } from '../utils/mockInterviewAnalytics';
import { CareerReadinessReport } from '../utils/placementReadinessAnalytics';
import { computeRoadmapProgress } from '../utils/roadmapProgress';
import { StudentOverviewSummary } from '../utils/studentDashboardAnalytics';
import {
  SkillCoverageMetrics,
  computeSkillInventory,
  reconcileSkillGapDataset,
  reconcileSkillGapForReport,
} from '../utils/skillCoverage';
import {
  validateCareerReportChain,
  validateProgressRecordLinkage,
} from '../utils/careerReportChain';

type RGB = [number, number, number];

const COLORS = {
  slate900: [15, 23, 42] as RGB,
  slate700: [51, 65, 85] as RGB,
  slate600: [71, 85, 105] as RGB,
  slate500: [100, 116, 139] as RGB,
  slate200: [226, 232, 240] as RGB,
  slate100: [241, 245, 249] as RGB,
  slate50: [248, 250, 252] as RGB,
  indigo800: [55, 48, 163] as RGB,
  indigo700: [67, 56, 202] as RGB,
  indigo100: [224, 231, 255] as RGB,
  indigo50: [238, 242, 255] as RGB,
  emerald700: [4, 120, 87] as RGB,
  emerald50: [236, 253, 245] as RGB,
  amber700: [180, 83, 9] as RGB,
  amber50: [255, 251, 235] as RGB,
  red700: [185, 28, 28] as RGB,
  white: [255, 255, 255] as RGB,
};

const PAGE_MARGIN_X = 14;
const PAGE_WIDTH = 210;
const CONTENT_WIDTH = PAGE_WIDTH - PAGE_MARGIN_X * 2; // 182 mm
const PAGE_HEIGHT = 297;
const TOP_CONTENT_Y = 22;
const BOTTOM_LIMIT_Y = 278;
const NOTICE_BOTTOM_LIMIT_Y = 280;

const SELF_REPORTED_PROGRESS_DISCLAIMER =
  'Self-Reported Study Progress Disclaimer: Task, milestone, and capstone completion metrics in this report reflect self-reported study progress logged by the student. They do not represent independently verified professional proficiency, formal accreditation, or employer skill certification.';

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: {
    finalY?: number;
  };
}

/**
 * Normalizes Unicode punctuation to clean WinAnsi/ASCII equivalents so jsPDF's built-in
 * Helvetica font renders cleanly without missing glyph artifacts.
 */
export function pdfSafeText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\u2014\u2013\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2022\u00B7]/g, ' | ')
    .replace(/\u2192/g, '->')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E\n\r\t]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function sanitizePdfFilenameSegment(value: string): string {
  const cleaned = pdfSafeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'report';
}

export function buildPdfFileName(prefix: string, targetRole: string): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  return `talentiq-${sanitizePdfFilenameSegment(prefix)}-${sanitizePdfFilenameSegment(targetRole)}-${dateStamp}.pdf`;
}

function formatGenerationDate(date = new Date()): string {
  return pdfSafeText(
    date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }),
  );
}

function formatRecordDateLabel(
  createdAt?: { toDate: () => Date } | null,
  fallback = 'Saved Report',
): string {
  if (!createdAt || typeof createdAt.toDate !== 'function') {
    return fallback;
  }
  return formatGenerationDate(createdAt.toDate());
}

function createDocument(): JsPdfWithAutoTable {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  }) as JsPdfWithAutoTable;
  doc.setFont('helvetica', 'normal');
  return doc;
}

function ensureVerticalSpace(
  doc: JsPdfWithAutoTable,
  currentY: number,
  neededHeight: number,
  limitY: number = BOTTOM_LIMIT_Y,
): number {
  if (currentY + neededHeight > limitY) {
    doc.addPage();
    return TOP_CONTENT_Y;
  }
  return currentY;
}

/**
 * Breaks overly wide unbroken strings (long URLs, snake_case filenames, long IDs)
 * into wrapped segments that fit inside `maxWidthMm` for current font metrics.
 */
function breakUnbrokenTokenToWidth(
  doc: JsPdfWithAutoTable,
  token: string,
  maxWidthMm: number,
): string {
  if (!token || maxWidthMm <= 6 || doc.getTextWidth(token) <= maxWidthMm) {
    return token;
  }

  // Split at common URL/filename delimiters while keeping delimiters attached cleanly.
  const rawParts = token
    .replace(/^(https?:\/\/)/i, '$1\0')
    .split('\0')
    .flatMap((part, idx) =>
      idx === 0 && /^https?:\/\//i.test(part)
        ? [part]
        : part.split(/(?<=[/?&#=_\-.])/).filter(Boolean),
    );

  // Merge protocol prefix with the first domain segment if both exist.
  const parts: string[] = [];
  for (let i = 0; i < rawParts.length; i += 1) {
    const piece = rawParts[i];
    if (
      /^https?:\/\/$/i.test(piece) &&
      i + 1 < rawParts.length &&
      doc.getTextWidth(piece + rawParts[i + 1]) <= maxWidthMm
    ) {
      parts.push(piece + rawParts[i + 1]);
      i += 1;
    } else {
      parts.push(piece);
    }
  }

  const outputLines: string[] = [];
  let currentLine = '';

  const flushChunkByChar = (chunk: string) => {
    let charBuf = '';
    for (const ch of chunk) {
      const candidate = charBuf + ch;
      if (charBuf && doc.getTextWidth(candidate) > maxWidthMm) {
        outputLines.push(charBuf);
        charBuf = ch;
      } else {
        charBuf = candidate;
      }
    }
    if (charBuf) {
      currentLine = charBuf;
    }
  };

  for (const part of parts) {
    const candidate = currentLine + part;
    if (doc.getTextWidth(candidate) <= maxWidthMm) {
      currentLine = candidate;
    } else {
      if (currentLine) {
        outputLines.push(currentLine);
        currentLine = '';
      }
      if (doc.getTextWidth(part) <= maxWidthMm) {
        currentLine = part;
      } else {
        flushChunkByChar(part);
      }
    }
  }

  if (currentLine) {
    outputLines.push(currentLine);
  }

  return outputLines.join('\n');
}

function wrapTextForPdfWidth(
  doc: JsPdfWithAutoTable,
  value: unknown,
  maxWidthMm: number,
): string {
  const safe = pdfSafeText(value);
  if (!safe || maxWidthMm <= 6) return safe;

  return safe
    .split('\n')
    .map((paragraph) => {
      if (!paragraph) return '';
      return paragraph
        .split(' ')
        .map((word) => breakUnbrokenTokenToWidth(doc, word, maxWidthMm))
        .join(' ');
    })
    .join('\n');
}

function drawReportMasthead(
  doc: JsPdfWithAutoTable,
  options: {
    reportTitle: string;
    subtitle: string;
    generatedDate: string;
  },
): number {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const subtitleWrapped = wrapTextForPdfWidth(doc, options.subtitle, CONTENT_WIDTH);
  const subLines = doc.splitTextToSize(subtitleWrapped, CONTENT_WIDTH) as string[];
  const headerHeight = 31 + Math.max(0, subLines.length - 1) * 4.2;

  doc.setFillColor(...COLORS.slate900);
  doc.rect(0, 0, PAGE_WIDTH, headerHeight, 'F');
  doc.setFillColor(...COLORS.indigo700);
  doc.rect(0, headerHeight, PAGE_WIDTH, 1.5, 'F');

  doc.setTextColor(...COLORS.white);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('TalentIQ AI', PAGE_MARGIN_X, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    'Empowering Careers. Transforming Recruitment.',
    PAGE_MARGIN_X,
    17,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.white);
  doc.text(pdfSafeText(options.reportTitle), PAGE_WIDTH - PAGE_MARGIN_X, 11.5, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Generated: ${pdfSafeText(options.generatedDate)}`,
    PAGE_WIDTH - PAGE_MARGIN_X,
    17,
    { align: 'right' },
  );

  doc.setFontSize(8.8);
  doc.setTextColor(224, 231, 255);
  doc.text(subLines, PAGE_MARGIN_X, 25.5);

  return headerHeight + 7.5;
}

function drawSectionHeading(
  doc: JsPdfWithAutoTable,
  y: number,
  title: string,
  subtitle?: string,
): number {
  const needed = subtitle ? 16 : 11;
  let nextY = ensureVerticalSpace(doc, y, needed);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.slate900);
  const titleLines = doc.splitTextToSize(
    wrapTextForPdfWidth(doc, title, CONTENT_WIDTH),
    CONTENT_WIDTH,
  ) as string[];
  doc.text(titleLines, PAGE_MARGIN_X, nextY);
  nextY += titleLines.length * 4.8 - 2.4;

  doc.setDrawColor(...COLORS.indigo700);
  doc.setLineWidth(0.5);
  doc.line(PAGE_MARGIN_X, nextY, PAGE_MARGIN_X + 24, nextY);
  doc.setDrawColor(...COLORS.slate200);
  doc.setLineWidth(0.25);
  doc.line(PAGE_MARGIN_X + 24, nextY, PAGE_WIDTH - PAGE_MARGIN_X, nextY);
  nextY += 4.2;

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.slate600);
    const wrappedSub = wrapTextForPdfWidth(doc, subtitle, CONTENT_WIDTH);
    const lines = doc.splitTextToSize(wrappedSub, CONTENT_WIDTH) as string[];
    doc.text(lines, PAGE_MARGIN_X, nextY);
    nextY += lines.length * 3.8 + 1.5;
  }

  return nextY;
}

function drawMetadataGrid(
  doc: JsPdfWithAutoTable,
  y: number,
  items: ReadonlyArray<{ label: string; value: string }>,
): number {
  const cols = 2;
  const colW = CONTENT_WIDTH / cols;
  const maxW = colW - 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);

  const prepared = items.map((item) => {
    const wrappedValue = wrapTextForPdfWidth(doc, item.value || '-', maxW);
    const valueLines = doc.splitTextToSize(wrappedValue, maxW) as string[];
    return {
      label: pdfSafeText(item.label).toUpperCase(),
      valueLines: valueLines.length > 0 ? valueLines : ['-'],
    };
  });

  const rowCount = Math.ceil(prepared.length / cols);
  const rowHeights: number[] = [];
  for (let row = 0; row < rowCount; row += 1) {
    const left = prepared[row * 2];
    const right = prepared[row * 2 + 1];
    const maxLines = Math.max(
      left?.valueLines.length ?? 1,
      right?.valueLines.length ?? 1,
      1,
    );
    rowHeights.push(6.2 + maxLines * 4 + 2.2);
  }

  const totalHeight = rowHeights.reduce((acc, h) => acc + h, 0) + 3;
  const startY = ensureVerticalSpace(doc, y, totalHeight);

  doc.setFillColor(...COLORS.slate50);
  doc.setDrawColor(...COLORS.slate200);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE_MARGIN_X, startY, CONTENT_WIDTH, totalHeight, 2, 2, 'FD');

  let currentRowY = startY + 2;
  for (let row = 0; row < rowCount; row += 1) {
    if (row > 0) {
      doc.setDrawColor(...COLORS.slate200);
      doc.setLineWidth(0.2);
      doc.line(PAGE_MARGIN_X + 3, currentRowY - 0.8, PAGE_WIDTH - PAGE_MARGIN_X - 3, currentRowY - 0.8);
    }

    for (let col = 0; col < cols; col += 1) {
      const item = prepared[row * cols + col];
      if (!item) continue;
      const x = PAGE_MARGIN_X + col * colW + 4;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...COLORS.slate500);
      doc.text(item.label, x, currentRowY + 3.2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...COLORS.slate900);
      doc.text(item.valueLines, x, currentRowY + 7.5);
    }

    currentRowY += rowHeights[row];
  }

  return startY + totalHeight + 4.5;
}

function drawKpiRow(
  doc: JsPdfWithAutoTable,
  y: number,
  cards: ReadonlyArray<{
    label: string;
    value: string;
    caption?: string;
    accent?: RGB;
  }>,
): number {
  const count = cards.length;
  const gap = 4;
  const cardW = (CONTENT_WIDTH - gap * (count - 1)) / count;
  const maxTextW = cardW - 6;

  const prepared = cards.map((card) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    const labelLines = (
      doc.splitTextToSize(wrapTextForPdfWidth(doc, card.label, maxTextW), maxTextW) as string[]
    ).slice(0, 2);

    doc.setFontSize(6.9);
    const capLines = card.caption
      ? (
          doc.splitTextToSize(
            wrapTextForPdfWidth(doc, card.caption, maxTextW),
            maxTextW,
          ) as string[]
        ).slice(0, 2)
      : [];

    return {
      ...card,
      labelLines,
      capLines,
    };
  });

  const maxLabelLines = Math.max(1, ...prepared.map((c) => c.labelLines.length));
  const maxCapLines = Math.max(0, ...prepared.map((c) => c.capLines.length));
  const valueOffsetY = 4.6 + maxLabelLines * 3.1 + 4.5;
  const captionOffsetY = valueOffsetY + 4.8;
  const cardH = Math.max(
    21,
    maxCapLines > 0 ? captionOffsetY + (maxCapLines - 1) * 3 + 3 : valueOffsetY + 4.5,
  );

  const startY = ensureVerticalSpace(doc, y, cardH + 3);

  prepared.forEach((card, i) => {
    const x = PAGE_MARGIN_X + i * (cardW + gap);
    doc.setFillColor(...COLORS.white);
    doc.setDrawColor(...COLORS.slate200);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, startY, cardW, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...COLORS.slate500);
    doc.text(card.labelLines, x + 3, startY + 4.6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(...(card.accent ?? COLORS.indigo700));
    doc.text(pdfSafeText(card.value), x + 3, startY + valueOffsetY);

    if (card.capLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      doc.setTextColor(...COLORS.slate600);
      doc.text(card.capLines, x + 3, startY + captionOffsetY);
    }
  });

  return startY + cardH + 4.5;
}

function drawNoticeBox(
  doc: JsPdfWithAutoTable,
  y: number,
  title: string,
  bodyText: string,
  tone: 'indigo' | 'amber' = 'indigo',
): number {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const textMaxW = CONTENT_WIDTH - 9;
  const wrappedBody = wrapTextForPdfWidth(doc, bodyText, textMaxW);
  const lines = doc.splitTextToSize(wrappedBody, textMaxW) as string[];
  const boxHeight = 8.5 + lines.length * 3.55 + 2.5;
  const startY = ensureVerticalSpace(doc, y, boxHeight + 1.5, NOTICE_BOTTOM_LIMIT_Y);

  const bg = tone === 'amber' ? COLORS.amber50 : COLORS.indigo50;
  const border = tone === 'amber' ? COLORS.amber700 : COLORS.indigo700;
  const titleColor = tone === 'amber' ? COLORS.amber700 : COLORS.indigo800;

  doc.setFillColor(...bg);
  doc.setDrawColor(...border);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE_MARGIN_X, startY, CONTENT_WIDTH, boxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...titleColor);
  doc.text(pdfSafeText(title), PAGE_MARGIN_X + 4.5, startY + 5.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.slate700);
  doc.text(lines, PAGE_MARGIN_X + 4.5, startY + 9.4);

  return startY + boxHeight + 4.5;
}

function drawHorizontalBarMetric(
  doc: JsPdfWithAutoTable,
  y: number,
  label: string,
  percentage: number,
  valueLabel: string,
  fillColor: RGB = COLORS.indigo700,
): number {
  const startY = ensureVerticalSpace(doc, y, 11);
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.slate700);
  doc.text(pdfSafeText(label), PAGE_MARGIN_X, startY + 3.4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.slate900);
  doc.text(pdfSafeText(valueLabel), PAGE_WIDTH - PAGE_MARGIN_X, startY + 3.4, {
    align: 'right',
  });

  const barY = startY + 5.2;
  const barH = 3.1;
  doc.setFillColor(...COLORS.slate200);
  doc.roundedRect(PAGE_MARGIN_X, barY, CONTENT_WIDTH, barH, 1, 1, 'F');

  const fillW = Math.max(clamped > 0 ? 2 : 0, (CONTENT_WIDTH * clamped) / 100);
  if (fillW > 0) {
    doc.setFillColor(...fillColor);
    doc.roundedRect(PAGE_MARGIN_X, barY, fillW, barH, 1, 1, 'F');
  }

  return barY + barH + 3.8;
}

function runAutoTable(doc: JsPdfWithAutoTable, options: UserOptions): number {
  const requestedStartY =
    typeof options.startY === 'number' ? options.startY : TOP_CONTENT_Y;
  const safeStartY = ensureVerticalSpace(doc, requestedStartY, 17);

  const cellPaddingRaw = options.styles?.cellPadding;
  const cellPad = typeof cellPaddingRaw === 'number' ? cellPaddingRaw : 2.5;
  const tableFontSize =
    typeof options.styles?.fontSize === 'number' ? options.styles.fontSize : 8.2;

  const colCount = Array.isArray(options.head?.[0]) ? options.head[0].length : 1;
  const defaultColW = CONTENT_WIDTH / Math.max(1, colCount);

  const wrappedBody = Array.isArray(options.body)
    ? options.body.map((row) => {
        if (!Array.isArray(row)) return row;
        return row.map((cell, colIdx) => {
          if (typeof cell !== 'string') return cell;
          const colStyle = (options.columnStyles?.[colIdx] ?? {}) as {
            cellWidth?: number;
            fontStyle?: string;
          };
          const colW =
            typeof colStyle.cellWidth === 'number' ? colStyle.cellWidth : defaultColW;
          const usableW = Math.max(10, colW - cellPad * 2 - 0.8);
          doc.setFont(
            'helvetica',
            colStyle.fontStyle === 'bold' ? 'bold' : 'normal',
          );
          doc.setFontSize(tableFontSize);
          return wrapTextForPdfWidth(doc, cell, usableW);
        });
      })
    : options.body;

  autoTable(doc, {
    margin: {
      top: TOP_CONTENT_Y,
      bottom: 19,
      left: PAGE_MARGIN_X,
      right: PAGE_MARGIN_X,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: 2.4,
      textColor: COLORS.slate700,
      lineColor: COLORS.slate200,
      lineWidth: 0.2,
      overflow: 'linebreak',
      valign: 'top',
    },
    headStyles: {
      fillColor: COLORS.slate900,
      textColor: COLORS.white,
      fontStyle: 'bold',
      fontSize: 8.2,
    },
    alternateRowStyles: {
      fillColor: COLORS.slate50,
    },
    showHead: 'everyPage',
    ...options,
    body: wrappedBody,
    startY: safeStartY,
  });

  return (doc.lastAutoTable?.finalY ?? safeStartY) + 4;
}

function estimateNoticeBoxHeight(
  doc: JsPdfWithAutoTable,
  bodyText: string,
): number {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const textMaxW = CONTENT_WIDTH - 9;
  const wrappedBody = wrapTextForPdfWidth(doc, bodyText, textMaxW);
  const lines = doc.splitTextToSize(wrappedBody, textMaxW) as string[];
  return 8.5 + lines.length * 3.55 + 2.5 + 4.5;
}

function estimateAutoTableHeight(
  doc: JsPdfWithAutoTable,
  rows: ReadonlyArray<ReadonlyArray<string>>,
  colWidths: ReadonlyArray<number>,
  fontSize = 8.2,
  cellPad = 2.4,
): number {
  const lineHeightMm = fontSize * 0.44;
  const headerH = lineHeightMm + cellPad * 2 + 1.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fontSize);

  let bodyH = 0;
  for (const row of rows) {
    let maxLines = 1;
    row.forEach((cell, colIdx) => {
      const colW = colWidths[colIdx] ?? CONTENT_WIDTH / Math.max(1, colWidths.length);
      const usableW = Math.max(10, colW - cellPad * 2 - 0.8);
      const wrapped = wrapTextForPdfWidth(doc, cell, usableW);
      const lines = doc.splitTextToSize(wrapped, usableW) as string[];
      if (lines.length > maxLines) {
        maxLines = lines.length;
      }
    });
    bodyH += maxLines * lineHeightMm + cellPad * 2 + 1.2;
  }

  return headerH + bodyH + 4;
}

function finalizeHeadersAndFooters(
  doc: JsPdfWithAutoTable,
  reportTitle: string,
  generatedDate: string,
  options?: { hasCoverPage?: boolean },
): void {
  const totalPages = doc.getNumberOfPages();
  const hasCoverPage = Boolean(options?.hasCoverPage);

  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);

    // Add running compact header on subsequent pages (cover/masthead pages manage page 1).
    if (page > 1) {
      doc.setFillColor(...COLORS.slate50);
      doc.rect(0, 0, PAGE_WIDTH, 16, 'F');
      doc.setDrawColor(...COLORS.slate200);
      doc.setLineWidth(0.25);
      doc.line(PAGE_MARGIN_X, 16, PAGE_WIDTH - PAGE_MARGIN_X, 16);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.indigo700);
      doc.text('TalentIQ AI', PAGE_MARGIN_X, 10.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.slate600);
      doc.text(pdfSafeText(reportTitle), PAGE_WIDTH - PAGE_MARGIN_X, 10.5, {
        align: 'right',
      });
    }

    // Footer on every content page (and skip footer text clutter if cover is standalone? keep on all pages for integrity)
    if (!(hasCoverPage && page === 1)) {
      doc.setDrawColor(...COLORS.slate200);
      doc.setLineWidth(0.25);
      doc.line(PAGE_MARGIN_X, 283, PAGE_WIDTH - PAGE_MARGIN_X, 283);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...COLORS.slate500);
      doc.text(
        pdfSafeText(`TalentIQ AI Advisory Report | Generated ${generatedDate}`),
        PAGE_MARGIN_X,
        288,
      );
      doc.text(`Page ${page} of ${totalPages}`, PAGE_WIDTH - PAGE_MARGIN_X, 288, {
        align: 'right',
      });
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...COLORS.slate500);
      doc.text(`Page 1 of ${totalPages}`, PAGE_WIDTH - PAGE_MARGIN_X, 288, {
        align: 'right',
      });
    }
  }
}

function appendSkillGapCoverageChart(
  doc: JsPdfWithAutoTable,
  y: number,
  metrics: SkillCoverageMetrics,
  targetRole: string,
): number {
  let nextY = drawSectionHeading(
    doc,
    y,
    'Skill Coverage Visualization',
    `Role competency coverage and rubric benchmark comparison for ${targetRole}.`,
  );

  const totalSkills = metrics.matchingCount + metrics.missingCount;
  const matchShare = totalSkills > 0 ? metrics.matchingCount / totalSkills : 0;

  const boxHeight = 32;
  const startY = ensureVerticalSpace(doc, nextY, boxHeight + 4);

  doc.setFillColor(...COLORS.slate50);
  doc.setDrawColor(...COLORS.slate200);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE_MARGIN_X, startY, CONTENT_WIDTH, boxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.slate900);
  doc.text(
    `Matching vs. Missing Skills Ratio (${metrics.matchingCount} matching / ${metrics.missingCount} missing)`,
    PAGE_MARGIN_X + 4,
    startY + 6.5,
  );

  const barX = PAGE_MARGIN_X + 4;
  const barW = CONTENT_WIDTH - 8;
  const barY = startY + 9.5;
  const barH = 6.5;

  doc.setFillColor(...COLORS.amber700);
  doc.roundedRect(barX, barY, barW, barH, 1.5, 1.5, 'F');

  const matchW = Math.round(barW * matchShare);
  if (matchW > 0) {
    doc.setFillColor(...COLORS.emerald700);
    doc.roundedRect(barX, barY, Math.max(matchW, 3), barH, 1.5, 1.5, 'F');
  }

  doc.setFillColor(...COLORS.emerald700);
  doc.rect(barX, barY + 10.5, 3, 3, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.slate700);
  doc.text(
    `Matching Skills: ${metrics.matchingCount} (${metrics.coveragePercentage}%)`,
    barX + 5,
    barY + 13,
  );

  doc.setFillColor(...COLORS.amber700);
  doc.rect(barX + 68, barY + 10.5, 3, 3, 'F');
  doc.text(
    `Missing / Unverified: ${metrics.missingCount} (${Math.max(0, 100 - metrics.coveragePercentage)}%)`,
    barX + 73,
    barY + 13,
  );

  doc.text(
    `Inventory: ${metrics.technicalCount} Technical | ${metrics.softCount} Soft`,
    PAGE_WIDTH - PAGE_MARGIN_X - 4,
    barY + 13,
    { align: 'right' },
  );

  nextY = startY + boxHeight + 5;
  nextY = drawHorizontalBarMetric(
    doc,
    nextY,
    'Calculated Skill Coverage',
    metrics.coveragePercentage,
    `${metrics.coveragePercentage}%`,
    COLORS.indigo700,
  );
  nextY = drawHorizontalBarMetric(
    doc,
    nextY,
    'Role Relevance Score (Resume Rubric)',
    metrics.roleRelevanceScore,
    `${metrics.roleRelevanceScore}/100`,
    COLORS.emerald700,
  );
  nextY = drawHorizontalBarMetric(
    doc,
    nextY,
    'Overall Resume Quality Score',
    metrics.overallResumeScore,
    `${metrics.overallResumeScore}/100`,
    COLORS.slate700,
  );

  return nextY + 2;
}

function buildCareerReadinessRecommendations(
  metrics: SkillCoverageMetrics,
  evaluation: SkillGapEvaluationResult,
  targetRole: string,
): string[] {
  const highPriority = evaluation.skillEvaluations
    .filter((s) => s.learningPriority === 'High')
    .map((s) => s.skillName);
  const mediumPriority = evaluation.skillEvaluations
    .filter((s) => s.learningPriority === 'Medium')
    .map((s) => s.skillName);

  const recs: string[] = [];

  if (highPriority.length > 0) {
    recs.push(
      `Prioritize High-impact skill gaps first (${highPriority.slice(0, 4).join(', ')}) using hands-on deliverables before applying widely for ${targetRole} openings.`,
    );
  }
  if (mediumPriority.length > 0) {
    recs.push(
      `Schedule Medium-priority competencies (${mediumPriority.slice(0, 4).join(', ')}) once core fundamentals are demonstrated in portfolio projects.`,
    );
  }
  if (metrics.coveragePercentage < 50) {
    recs.push(
      `Current skill coverage (${metrics.coveragePercentage}%) shows substantial room for targeted upskilling and clearer keyword alignment across project descriptions.`,
    );
  } else {
    recs.push(
      `With ${metrics.coveragePercentage}% baseline coverage, convert unverified gaps into measurable project bullets with concrete metrics and artifacts.`,
    );
  }
  recs.push(
    'Document practical exercises in version-controlled repositories or case-study summaries so recruiters can verify applied competency.',
  );

  return recs;
}

function appendResumeAnalysisSections(
  doc: JsPdfWithAutoTable,
  startY: number,
  params: {
    studentName: string;
    fileName: string;
    targetRole: string;
    analysisDateLabel: string;
    analysis: ResumeAnalysisResult;
  },
): number {
  const { studentName, fileName, targetRole, analysisDateLabel, analysis } = params;
  let y = drawMetadataGrid(doc, startY, [
    { label: 'Account Holder (Student)', value: studentName },
    { label: 'Target Job Role', value: targetRole },
    { label: 'Analyzed Resume Document', value: fileName },
    { label: 'Analysis Date', value: analysisDateLabel },
  ]);

  y = drawKpiRow(doc, y, [
    {
      label: 'Overall Resume Score',
      value: `${analysis.overallScore}/100`,
      caption: 'Weighted Rubric',
      accent: COLORS.indigo700,
    },
    {
      label: 'Role Relevance (40%)',
      value: `${analysis.roleRelevanceScore}/100`,
      caption: targetRole,
      accent: COLORS.emerald700,
    },
    {
      label: 'Structure & Clarity (30%)',
      value: `${analysis.resumeStructureScore}/100`,
      caption: 'Organization',
      accent: COLORS.slate900,
    },
    {
      label: 'Projects & Exp. (30%)',
      value: `${analysis.projectExperienceScore}/100`,
      caption: 'Execution Depth',
      accent: COLORS.slate900,
    },
  ]);

  y = drawSectionHeading(doc, y, 'Rubric Score Breakdown');
  y = drawHorizontalBarMetric(
    doc,
    y,
    'Role Relevance Score (Weight: 40%)',
    analysis.roleRelevanceScore,
    `${analysis.roleRelevanceScore} / 100`,
    COLORS.indigo700,
  );
  y = drawHorizontalBarMetric(
    doc,
    y,
    'Resume Structure & Clarity (Weight: 30%)',
    analysis.resumeStructureScore,
    `${analysis.resumeStructureScore} / 100`,
    COLORS.emerald700,
  );
  y = drawHorizontalBarMetric(
    doc,
    y,
    'Projects & Experience Depth (Weight: 30%)',
    analysis.projectExperienceScore,
    `${analysis.projectExperienceScore} / 100`,
    COLORS.slate700,
  );

  // Anchor the AI Assessment Disclaimer directly with the rubric breakdown it explains
  // so it always stays in context and avoids an isolated trailing disclaimer page.
  y = drawNoticeBox(
    doc,
    y + 1,
    'AI Assessment Disclaimer',
    `${analysis.rubricNote} Account Holder identifies the authenticated student workspace owner; all resume scores and detected skills reflect solely the content extracted from the analyzed resume document (${fileName}).`,
    'indigo',
  );

  const inv = computeSkillInventory(analysis);
  y = drawSectionHeading(doc, y + 1, 'Skills & Role Compatibility');
  y = runAutoTable(doc, {
    startY: y,
    head: [['Category', 'Detected / Evaluated Skills']],
    body: [
      [
        `Matching Skills (${inv.matchingSkills.length})`,
        inv.matchingSkills.length > 0
          ? pdfSafeText(inv.matchingSkills.join(', '))
          : 'No direct role-specific matches highlighted.',
      ],
      [
        `Missing or Unverified (${inv.missingSkills.length})`,
        inv.missingSkills.length > 0
          ? pdfSafeText(inv.missingSkills.join(', '))
          : 'No critical missing skills flagged.',
      ],
      [
        `Technical Skills (${inv.technicalSkills.length})`,
        inv.technicalSkills.length > 0
          ? pdfSafeText(inv.technicalSkills.join(', '))
          : 'None explicitly detected.',
      ],
      [
        `Soft Skills (${inv.softSkills.length})`,
        inv.softSkills.length > 0
          ? pdfSafeText(inv.softSkills.join(', '))
          : 'None explicitly detected.',
      ],
    ],
    columnStyles: {
      0: { cellWidth: 50, fontStyle: 'bold' },
      1: { cellWidth: CONTENT_WIDTH - 50 },
    },
  });

  y = drawSectionHeading(doc, y, 'Strengths & Weaknesses');
  const maxSW = Math.max(analysis.strengths.length, analysis.weaknesses.length, 1);
  const swRows: string[][] = [];
  for (let i = 0; i < maxSW; i += 1) {
    swRows.push([
      analysis.strengths[i]
        ? `${i + 1}. ${pdfSafeText(analysis.strengths[i])}`
        : i === 0
          ? 'No strengths recorded.'
          : '',
      analysis.weaknesses[i]
        ? `${i + 1}. ${pdfSafeText(analysis.weaknesses[i])}`
        : i === 0
          ? 'No major weaknesses identified.'
          : '',
    ]);
  }
  y = runAutoTable(doc, {
    startY: y,
    head: [['Resume Strengths', 'Areas to Strengthen (Weaknesses)']],
    body: swRows,
    columnStyles: {
      0: { cellWidth: CONTENT_WIDTH / 2 },
      1: { cellWidth: CONTENT_WIDTH / 2 },
    },
  });

  y = drawSectionHeading(doc, y, 'Education, Projects & Work Experience');
  y = runAutoTable(doc, {
    startY: y,
    head: [['Section', 'Summary']],
    body: [
      ['Education Summary', pdfSafeText(analysis.educationSummary)],
      [
        'Project Experience',
        analysis.projectExperience.length > 0
          ? analysis.projectExperience.map((p, idx) => `${idx + 1}. ${pdfSafeText(p)}`).join('\n')
          : 'No project entries detected in the uploaded resume.',
      ],
      [
        'Work Experience',
        analysis.workExperience.length > 0
          ? analysis.workExperience.map((w, idx) => `${idx + 1}. ${pdfSafeText(w)}`).join('\n')
          : 'No formal work experience entries detected in the uploaded resume.',
      ],
    ],
    columnStyles: {
      0: { cellWidth: 42, fontStyle: 'bold' },
      1: { cellWidth: CONTENT_WIDTH - 42 },
    },
  });

  y = drawSectionHeading(doc, y, 'Prioritized Improvement Recommendations');
  y = runAutoTable(doc, {
    startY: y,
    head: [['#', 'Priority', 'Recommendation', 'Actionable Detail']],
    body:
      analysis.recommendations.length > 0
        ? analysis.recommendations.map((rec, idx) => [
            String(idx + 1),
            pdfSafeText(rec.priority),
            pdfSafeText(rec.title),
            pdfSafeText(rec.detail),
          ])
        : [['-', '-', 'No additional recommendations', 'Resume covers core structural criteria.']],
    columnStyles: {
      0: { cellWidth: 10 },
      1: { cellWidth: 20, fontStyle: 'bold' },
      2: { cellWidth: 48, fontStyle: 'bold' },
      3: { cellWidth: CONTENT_WIDTH - 78 },
    },
  });

  return y;
}

function appendSkillGapSections(
  doc: JsPdfWithAutoTable,
  startY: number,
  params: {
    studentName: string;
    targetRole: string;
    sourceFileName: string;
    analysisDateLabel: string;
    metrics: SkillCoverageMetrics;
    matchingSkills: string[];
    missingSkills: string[];
    evaluation: SkillGapEvaluationResult;
  },
): number {
  const {
    studentName,
    targetRole,
    sourceFileName,
    analysisDateLabel,
  } = params;

  const reconciled = reconcileSkillGapForReport({
    metrics: params.metrics,
    matchingSkills: params.matchingSkills,
    missingSkills: params.missingSkills,
    evaluation: params.evaluation,
  });
  const {
    metrics,
    matchingSkills,
    missingSkills,
    evaluation,
  } = reconciled;

  let y = drawMetadataGrid(doc, startY, [
    { label: 'Account Holder (Student)', value: studentName },
    { label: 'Target Job Role', value: targetRole },
    { label: 'Analyzed Resume Document', value: sourceFileName },
    { label: 'Evaluation Date', value: analysisDateLabel },
  ]);

  y = drawKpiRow(doc, y, [
    {
      label: 'Skill Coverage',
      value: `${metrics.coveragePercentage}%`,
      caption: `${metrics.matchingCount} / ${metrics.matchingCount + metrics.missingCount} Role Skills`,
      accent: COLORS.indigo700,
    },
    {
      label: 'Role Relevance',
      value: `${metrics.roleRelevanceScore}/100`,
      caption: 'Source Resume Score',
      accent: COLORS.slate900,
    },
    {
      label: 'Matching Skills',
      value: String(metrics.matchingCount),
      caption: 'Evidenced in Resume',
      accent: COLORS.emerald700,
    },
    {
      label: 'Missing / Unverified',
      value: String(metrics.missingCount),
      caption: 'Recommended Focus',
      accent: COLORS.amber700,
    },
  ]);

  y = appendSkillGapCoverageChart(doc, y, metrics, targetRole);

  y = drawSectionHeading(doc, y, 'Matching vs. Missing Skills Comparison');
  y = runAutoTable(doc, {
    startY: y,
    head: [['Classification', 'Count', 'Skills Identified']],
    body: [
      [
        'Matching Skills',
        String(matchingSkills.length),
        matchingSkills.length > 0
          ? pdfSafeText(matchingSkills.join(', '))
          : 'No matching skills recorded.',
      ],
      [
        'Missing or Unverified Skills',
        String(missingSkills.length),
        missingSkills.length > 0
          ? pdfSafeText(missingSkills.join(', '))
          : 'No critical missing skills identified.',
      ],
    ],
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold' },
      1: { cellWidth: 16 },
      2: { cellWidth: CONTENT_WIDTH - 62 },
    },
  });

  y = drawSectionHeading(doc, y, 'Assessment Summary');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.slate700);
  const summaryLines = doc.splitTextToSize(pdfSafeText(evaluation.summary), CONTENT_WIDTH);
  y = ensureVerticalSpace(doc, y, summaryLines.length * 4.5 + 4);
  doc.text(summaryLines, PAGE_MARGIN_X, y);
  y += summaryLines.length * 4.5 + 5;

  y = drawSectionHeading(doc, y, 'Skill Priority Table');
  y = runAutoTable(doc, {
    startY: y,
    head: [['Skill', 'Category', 'Importance', 'Priority', 'Est. Duration']],
    body:
      evaluation.skillEvaluations.length > 0
        ? evaluation.skillEvaluations.map((item) => [
            pdfSafeText(item.skillName),
            pdfSafeText(item.skillCategory),
            pdfSafeText(item.importance),
            pdfSafeText(item.learningPriority),
            pdfSafeText(item.estimatedDuration),
          ])
        : [['No gaps evaluated', '-', '-', '-', '-']],
    columnStyles: {
      0: { cellWidth: 44, fontStyle: 'bold' },
      1: { cellWidth: 42 },
      2: { cellWidth: 26 },
      3: { cellWidth: 24, fontStyle: 'bold' },
      4: { cellWidth: CONTENT_WIDTH - 136 },
    },
  });

  y = drawSectionHeading(
    doc,
    y,
    'Detailed Skill Improvement Plans & Practical Assignments',
  );
  y = runAutoTable(doc, {
    startY: y,
    head: [[
      'Skill & Priority',
      'Learning Topics',
      'Practical Assignment',
      'Est. Duration',
    ]],
    body:
      evaluation.skillEvaluations.length > 0
        ? evaluation.skillEvaluations.map((item) => [
            `${pdfSafeText(item.skillName)}\n(${pdfSafeText(item.learningPriority)} Priority | ${pdfSafeText(item.importance)})\n\nWhy Relevant:\n${pdfSafeText(item.whyRelevant)}`,
            item.recommendedTopics
              .map((topic, idx) => `${idx + 1}. ${pdfSafeText(topic)}`)
              .join('\n'),
            pdfSafeText(item.practicalExercise),
            pdfSafeText(item.estimatedDuration),
          ])
        : [['No missing skills', '-', 'Keep strengthening evidenced competencies.', '-']],
    columnStyles: {
      0: { cellWidth: 50 },
      1: { cellWidth: 48 },
      2: { cellWidth: CONTENT_WIDTH - 122 },
      3: { cellWidth: 24 },
    },
    rowPageBreak: 'avoid',
  });

  const readinessRecs = buildCareerReadinessRecommendations(
    metrics,
    evaluation,
    targetRole,
  );
  const readinessRows = readinessRecs.map((rec, idx) => [
    String(idx + 1),
    pdfSafeText(rec),
  ]);
  const readinessBlockHeight =
    11 +
    estimateAutoTableHeight(doc, readinessRows, [12, CONTENT_WIDTH - 12]) +
    estimateNoticeBoxHeight(doc, evaluation.verificationDisclaimer);

  // Keep Career Readiness Recommendations and Assessment Verification Disclaimer on the same page
  // whenever they fit on a single page so the disclaimer never sits isolated on a nearly empty trailing page.
  if (
    y > TOP_CONTENT_Y &&
    y + readinessBlockHeight > NOTICE_BOTTOM_LIMIT_Y &&
    readinessBlockHeight <= NOTICE_BOTTOM_LIMIT_Y - TOP_CONTENT_Y
  ) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }
  y = drawSectionHeading(doc, y, 'Career Readiness Recommendations');
  y = runAutoTable(doc, {
    startY: y,
    head: [['#', 'Actionable Readiness Guidance']],
    body: readinessRows,
    columnStyles: {
      0: { cellWidth: 12 },
      1: { cellWidth: CONTENT_WIDTH - 12 },
    },
  });

  y = drawNoticeBox(
    doc,
    y,
    'Assessment Verification Disclaimer',
    evaluation.verificationDisclaimer,
    'indigo',
  );

  return y;
}

function appendLearningRoadmapSections(
  doc: JsPdfWithAutoTable,
  startY: number,
  params: {
    studentName: string;
    targetRole: string;
    sourceFileName: string;
    createdAtLabel: string;
    preferences: LearningPreferences;
    roadmap: LearningRoadmapData;
    compactSchedule?: boolean;
  },
): number {
  const {
    studentName,
    targetRole,
    sourceFileName,
    createdAtLabel,
    preferences,
    roadmap,
  } = params;

  let y = drawMetadataGrid(doc, startY, [
    { label: 'Account Holder (Student)', value: studentName },
    { label: 'Target Job Role', value: targetRole },
    { label: 'Analyzed Resume Document', value: sourceFileName },
    { label: 'Roadmap Created', value: createdAtLabel },
  ]);

  y = drawKpiRow(doc, y, [
    {
      label: 'Plan Duration',
      value: `${roadmap.totalDays} Days`,
      caption: `${roadmap.milestones.length} Milestones`,
      accent: COLORS.indigo700,
    },
    {
      label: 'Daily Study Cap',
      value: `${preferences.dailyHours} hr(s)/day`,
      caption: `${preferences.dailyHours * 60} mins max/day`,
      accent: COLORS.slate900,
    },
    {
      label: 'Learning Profile',
      value: preferences.learningLevel,
      caption: `${preferences.learningStyle} Focus`,
      accent: COLORS.emerald700,
    },
    {
      label: 'Scheduled Hours',
      value: `${roadmap.totalEstimatedHours} hrs`,
      caption: 'Incl. Capstone',
      accent: COLORS.slate900,
    },
  ]);

  y = drawSectionHeading(doc, y, 'Curriculum Overview');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.slate700);
  const summaryLines = doc.splitTextToSize(pdfSafeText(roadmap.summary), CONTENT_WIDTH);
  y = ensureVerticalSpace(doc, y, summaryLines.length * 4.5 + 4);
  doc.text(summaryLines, PAGE_MARGIN_X, y);
  y += summaryLines.length * 4.5 + 5;

  // Skill Practice Coverage breakdown
  const computed = computeRoadmapProgress(roadmap, null);
  y = drawSectionHeading(doc, y, 'Target Skill Practice Coverage');
  y = runAutoTable(doc, {
    startY: y,
    head: [['Target Skill', 'Scheduled Study Days', 'Share of Curriculum']],
    body: computed.skillActivities.map((skill) => {
      const share =
        roadmap.totalDays > 0
          ? Math.round((skill.totalTasks / roadmap.totalDays) * 100)
          : 0;
      return [
        pdfSafeText(skill.skillName),
        `${skill.totalTasks} day(s)`,
        `${share}%`,
      ];
    }),
    columnStyles: {
      0: { cellWidth: 96, fontStyle: 'bold' },
      1: { cellWidth: 44 },
      2: { cellWidth: CONTENT_WIDTH - 140 },
    },
  });

  y = drawSectionHeading(doc, y, 'Milestones Timeline');
  y = runAutoTable(doc, {
    startY: y,
    head: [['Phase', 'Milestone Title', 'Focus Skills', 'Milestone Checkpoint']],
    body: roadmap.milestones.map((m) => [
      pdfSafeText(m.phaseLabel),
      `${pdfSafeText(m.title)}\n\nGoal: ${pdfSafeText(m.goal)}`,
      pdfSafeText(m.focusSkills.join(', ')),
      pdfSafeText(m.milestoneCheck),
    ]),
    columnStyles: {
      0: { cellWidth: 34, fontStyle: 'bold' },
      1: { cellWidth: 56 },
      2: { cellWidth: 40 },
      3: { cellWidth: CONTENT_WIDTH - 130 },
    },
    rowPageBreak: 'avoid',
  });

  const milestonePhaseMap = new Map(
    roadmap.milestones.map((m) => [m.milestoneId, m.phaseLabel]),
  );

  y = drawSectionHeading(
    doc,
    y,
    `Complete Daily Learning Schedule (${roadmap.totalDays} Days)`,
    'All daily topics, objectives, study concepts, hands-on assignments, and verified resources.',
  );

  y = runAutoTable(doc, {
    startY: y,
    head: [[
      'Day / Time',
      'Topic & Target Skill',
      'Objectives & Concepts',
      'Practical Assignment & Outcome',
      'Resources',
    ]],
    body: roadmap.days.map((day) => {
      const phase = milestonePhaseMap.get(day.milestoneId) ?? '';
      const objectivesText = day.learningObjectives
        .map((obj) => `- ${pdfSafeText(obj)}`)
        .join('\n');
      const conceptsText = day.studyConcepts
        .map((c) => pdfSafeText(c))
        .join(', ');
      const resourceText = day.recommendedResources
        .map((res) =>
          res.verifiedUrl
            ? `${pdfSafeText(res.label)} (${res.verifiedUrl})`
            : `${pdfSafeText(res.label)} [Query: "${pdfSafeText(res.searchQuery)}"]`,
        )
        .join('\n');

      return [
        `Day ${String(day.dayNumber).padStart(2, '0')}\n${pdfSafeText(day.estimatedDurationLabel)}\n${pdfSafeText(day.priority)}\n${pdfSafeText(phase)}`,
        `${pdfSafeText(day.learningTopic)}\n\nSkill: ${pdfSafeText(day.targetSkill)}`,
        `Objectives:\n${objectivesText}\n\nConcepts:\n${conceptsText}`,
        `${pdfSafeText(day.practicalAssignment)}\n\nOutcome: ${pdfSafeText(day.expectedOutcome)}`,
        resourceText,
      ];
    }),
    styles: {
      fontSize: params.compactSchedule ? 7.2 : 7.5,
      cellPadding: 2,
    },
    headStyles: {
      fontSize: 7.5,
    },
    columnStyles: {
      0: { cellWidth: 21, fontStyle: 'bold' },
      1: { cellWidth: 32 },
      2: { cellWidth: 42 },
      3: { cellWidth: 46 },
      4: { cellWidth: CONTENT_WIDTH - 141 },
    },
    rowPageBreak: 'avoid',
  });

  const capstoneFieldRows = [
    ['Estimated Effort', `${roadmap.capstone.estimatedHours} hours (integrated in final phase)`],
    ['Target Skills Applied', pdfSafeText(roadmap.capstone.targetSkillsApplied.join(', '))],
    ['Project Overview', pdfSafeText(roadmap.capstone.overview)],
    ['Evaluation Note', pdfSafeText(roadmap.capstone.evaluationNote)],
  ];
  const capstoneDeliverableRows = roadmap.capstone.deliverables.map((d, idx) => [
    String(idx + 1),
    pdfSafeText(d.title),
    pdfSafeText(d.detail),
  ]);
  const capstoneTotalHeight =
    11 +
    estimateAutoTableHeight(doc, capstoneFieldRows, [42, CONTENT_WIDTH - 42]) +
    estimateAutoTableHeight(doc, capstoneDeliverableRows, [
      10,
      48,
      CONTENT_WIDTH - 58,
    ]) +
    estimateNoticeBoxHeight(doc, roadmap.advisoryDisclaimer);

  // Keep Final Capstone Project, its deliverables table, and its advisory disclaimer together.
  if (
    y > TOP_CONTENT_Y &&
    y + capstoneTotalHeight > NOTICE_BOTTOM_LIMIT_Y &&
    capstoneTotalHeight <= NOTICE_BOTTOM_LIMIT_Y - TOP_CONTENT_Y
  ) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }
  y = drawSectionHeading(doc, y, `Final Capstone Project: ${roadmap.capstone.title}`);
  y = runAutoTable(doc, {
    startY: y,
    head: [['Capstone Field', 'Details']],
    body: capstoneFieldRows,
    columnStyles: {
      0: { cellWidth: 42, fontStyle: 'bold' },
      1: { cellWidth: CONTENT_WIDTH - 42 },
    },
  });

  y = runAutoTable(doc, {
    startY: y,
    head: [['#', 'Capstone Deliverable', 'Description']],
    body: capstoneDeliverableRows,
    columnStyles: {
      0: { cellWidth: 10 },
      1: { cellWidth: 48, fontStyle: 'bold' },
      2: { cellWidth: CONTENT_WIDTH - 58 },
    },
  });

  y = drawNoticeBox(
    doc,
    y,
    'Learning Roadmap Advisory Disclaimer',
    roadmap.advisoryDisclaimer,
    'indigo',
  );

  return y;
}

function appendLearningProgressSections(
  doc: JsPdfWithAutoTable,
  startY: number,
  params: {
    studentName: string;
    targetRole: string;
    sourceFileName: string;
    preferences: LearningPreferences;
    roadmap: LearningRoadmapData;
    progressRecord: Pick<
      LearningRoadmapProgressPayload,
      'completedTaskIds' | 'completedCapstoneItemIds'
    > | null;
    lastUpdatedLabel: string;
  },
): number {
  const {
    studentName,
    targetRole,
    sourceFileName,
    preferences,
    roadmap,
    progressRecord,
    lastUpdatedLabel,
  } = params;

  const computed = computeRoadmapProgress(roadmap, progressRecord);

  let y = drawMetadataGrid(doc, startY, [
    { label: 'Account Holder (Student)', value: studentName },
    { label: 'Target Job Role', value: targetRole },
    { label: 'Analyzed Resume Document', value: sourceFileName },
    {
      label: 'Study Plan & Progress Updated',
      value: `${preferences.durationDays} Days | ${preferences.dailyHours} hr(s)/day | ${preferences.learningLevel} (Updated: ${lastUpdatedLabel})`,
    },
  ]);

  y = drawKpiRow(doc, y, [
    {
      label: 'Overall Completion',
      value: `${computed.overallProgressPercentage}%`,
      caption: 'Days + Capstone',
      accent: COLORS.indigo700,
    },
    {
      label: 'Completed / Remaining',
      value: `${computed.completedTasksCount} / ${computed.remainingTasksCount}`,
      caption: `${computed.totalTasksCount} Daily Tasks Total`,
      accent: COLORS.emerald700,
    },
    {
      label: 'Milestones Completed',
      value: `${computed.completedMilestoneIds.length} / ${roadmap.milestones.length}`,
      caption: 'Phase Checkpoints',
      accent: COLORS.slate900,
    },
    {
      label: 'Current Learning Day',
      value: `Day ${computed.currentLearningDay}`,
      caption: `of ${roadmap.totalDays} Days`,
      accent: COLORS.indigo700,
    },
  ]);

  y = drawHorizontalBarMetric(
    doc,
    y,
    'Overall Self-Reported Study Completion',
    computed.overallProgressPercentage,
    `${computed.overallProgressPercentage}% (${computed.completedTasksCount} of ${computed.totalTasksCount} days, ${computed.completedCapstoneCount} of ${computed.totalCapstoneCount} capstone deliverables)`,
    COLORS.indigo700,
  );

  // Recommended Next Learning Activity strictly from existing roadmap data
  const nextTask =
    roadmap.days.find((d) => !computed.completedTaskSet.has(d.taskId)) ?? null;
  const nextDeliverable =
    roadmap.capstone.deliverables.find(
      (d) => !computed.completedCapstoneSet.has(d.itemId),
    ) ?? null;

  y = drawSectionHeading(doc, y + 1, 'Recommended Next Learning Activity');
  const nextActivityBody = nextTask
    ? `Next Pending Study Day: Day ${nextTask.dayNumber} - ${nextTask.learningTopic}\nTarget Skill: ${nextTask.targetSkill} (${nextTask.priority} Priority | ${nextTask.estimatedDurationLabel})\nPractical Assignment: ${nextTask.practicalAssignment}\nRecommended Starting Resource: ${nextTask.recommendedResources[0]?.label ?? 'Official Docs'}`
    : nextDeliverable
      ? `All ${roadmap.totalDays} daily tasks are marked complete. Next Capstone Deliverable: "${nextDeliverable.title}" - ${nextDeliverable.detail}`
      : `All ${roadmap.totalDays} daily study tasks and all ${roadmap.capstone.deliverables.length} capstone deliverables are marked complete. Review your capstone deliverable portfolio and prepare project walkthrough notes for ${targetRole}.`;

  y = drawNoticeBox(doc, y, 'Immediate Next Action', nextActivityBody, 'indigo');

  // Anchor the self-reported disclaimer directly beneath the completion summary and next action
  // so it stays with the progress metrics and avoids an empty trailing page after long task tables.
  y = drawNoticeBox(
    doc,
    y,
    'Self-Reported Progress Disclaimer',
    SELF_REPORTED_PROGRESS_DISCLAIMER,
    'amber',
  );

  y = drawSectionHeading(doc, y, 'Skill Learning Activities Completion');
  y = runAutoTable(doc, {
    startY: y,
    head: [['Skill Activity', 'Completed Days', 'Total Scheduled Days', 'Completion']],
    body: computed.skillActivities.map((item) => [
      pdfSafeText(item.skillName),
      String(item.completedTasks),
      String(item.totalTasks),
      `${item.percentage}%`,
    ]),
    columnStyles: {
      0: { cellWidth: 94, fontStyle: 'bold' },
      1: { cellWidth: 30 },
      2: { cellWidth: 34 },
      3: { cellWidth: CONTENT_WIDTH - 158, fontStyle: 'bold' },
    },
  });

  y = drawSectionHeading(doc, y, 'Milestone Completion Summary');
  y = runAutoTable(doc, {
    startY: y,
    head: [['Phase', 'Milestone Title', 'Days Completed', 'Status']],
    body: computed.milestoneProgress.map((m) => [
      pdfSafeText(m.phaseLabel),
      pdfSafeText(m.title),
      `${m.completedCount} / ${m.totalCount} (${m.percentage}%)`,
      m.isCompleted ? 'Completed' : m.completedCount > 0 ? 'In Progress' : 'Not Started',
    ]),
    columnStyles: {
      0: { cellWidth: 36, fontStyle: 'bold' },
      1: { cellWidth: 78 },
      2: { cellWidth: 38 },
      3: { cellWidth: CONTENT_WIDTH - 152, fontStyle: 'bold' },
    },
  });

  y = drawSectionHeading(
    doc,
    y,
    `Capstone Deliverables (${computed.completedCapstoneCount}/${computed.totalCapstoneCount} Completed)`,
  );
  y = runAutoTable(doc, {
    startY: y,
    head: [['Deliverable', 'Description', 'Status']],
    body: roadmap.capstone.deliverables.map((d) => [
      pdfSafeText(d.title),
      pdfSafeText(d.detail),
      computed.completedCapstoneSet.has(d.itemId) ? 'Completed' : 'Pending',
    ]),
    columnStyles: {
      0: { cellWidth: 50, fontStyle: 'bold' },
      1: { cellWidth: CONTENT_WIDTH - 76 },
      2: { cellWidth: 26, fontStyle: 'bold' },
    },
  });

  const completedDays = roadmap.days.filter((d) =>
    computed.completedTaskSet.has(d.taskId),
  );
  const pendingDays = roadmap.days.filter(
    (d) => !computed.completedTaskSet.has(d.taskId),
  );

  y = drawSectionHeading(
    doc,
    y,
    `Completed Tasks (${completedDays.length})`,
  );
  y = runAutoTable(doc, {
    startY: y,
    head: [['Day', 'Learning Topic', 'Target Skill', 'Time']],
    body:
      completedDays.length > 0
        ? completedDays.map((d) => [
            `Day ${String(d.dayNumber).padStart(2, '0')}`,
            pdfSafeText(d.learningTopic),
            pdfSafeText(d.targetSkill),
            pdfSafeText(d.estimatedDurationLabel),
          ])
        : [['-', 'No daily tasks marked completed yet.', '-', '-']],
    columnStyles: {
      0: { cellWidth: 22, fontStyle: 'bold' },
      1: { cellWidth: 88 },
      2: { cellWidth: 48 },
      3: { cellWidth: CONTENT_WIDTH - 158 },
    },
  });

  y = drawSectionHeading(doc, y, `Pending Tasks (${pendingDays.length})`);
  y = runAutoTable(doc, {
    startY: y,
    head: [['Day', 'Learning Topic', 'Target Skill', 'Priority', 'Time']],
    body:
      pendingDays.length > 0
        ? pendingDays.map((d) => [
            `Day ${String(d.dayNumber).padStart(2, '0')}`,
            pdfSafeText(d.learningTopic),
            pdfSafeText(d.targetSkill),
            pdfSafeText(d.priority),
            pdfSafeText(d.estimatedDurationLabel),
          ])
        : [['-', 'All scheduled daily tasks are completed.', '-', '-', '-']],
    columnStyles: {
      0: { cellWidth: 20, fontStyle: 'bold' },
      1: { cellWidth: 78 },
      2: { cellWidth: 42 },
      3: { cellWidth: 20 },
      4: { cellWidth: CONTENT_WIDTH - 160 },
    },
  });

  return y;
}

// ============================================================================
// Public PDF Document Builders & Download Helpers
// ============================================================================

export interface ResumeAnalysisPdfInput {
  studentName: string;
  fileName: string;
  targetRole: string;
  analysisDateLabel?: string;
  analysis: ResumeAnalysisResult;
}

export function createResumeAnalysisPdfDocument(
  input: ResumeAnalysisPdfInput,
): JsPdfWithAutoTable {
  const doc = createDocument();
  const generatedDate = formatGenerationDate();
  const title = 'AI Resume Analysis Report';

  const startY = drawReportMasthead(doc, {
    reportTitle: title,
    subtitle: `Target Role: ${input.targetRole} | Advisory Rubric Evaluation`,
    generatedDate,
  });

  appendResumeAnalysisSections(doc, startY, {
    studentName: input.studentName || 'Authenticated Student',
    fileName: input.fileName,
    targetRole: input.targetRole,
    analysisDateLabel: input.analysisDateLabel || generatedDate,
    analysis: input.analysis,
  });

  finalizeHeadersAndFooters(doc, title, generatedDate);
  return doc;
}

export function downloadResumeAnalysisPdf(input: ResumeAnalysisPdfInput): string {
  const doc = createResumeAnalysisPdfDocument(input);
  const fileName = buildPdfFileName('resume-analysis', input.targetRole);
  doc.save(fileName);
  return fileName;
}

export interface SkillGapPdfInput {
  studentName: string;
  targetRole: string;
  sourceFileName: string;
  analysisDateLabel?: string;
  metrics: SkillCoverageMetrics;
  matchingSkills: string[];
  missingSkills: string[];
  evaluation: SkillGapEvaluationResult;
}

export function createSkillGapPdfDocument(
  input: SkillGapPdfInput,
): JsPdfWithAutoTable {
  const doc = createDocument();
  const generatedDate = formatGenerationDate();
  const title = 'Skill Gap Analysis Report';

  const startY = drawReportMasthead(doc, {
    reportTitle: title,
    subtitle: `Target Role: ${input.targetRole} | Competency Coverage & Upskilling Plan`,
    generatedDate,
  });

  appendSkillGapSections(doc, startY, {
    studentName: input.studentName || 'Authenticated Student',
    targetRole: input.targetRole,
    sourceFileName: input.sourceFileName,
    analysisDateLabel: input.analysisDateLabel || generatedDate,
    metrics: input.metrics,
    matchingSkills: input.matchingSkills,
    missingSkills: input.missingSkills,
    evaluation: input.evaluation,
  });

  finalizeHeadersAndFooters(doc, title, generatedDate);
  return doc;
}

export function downloadSkillGapPdf(input: SkillGapPdfInput): string {
  const doc = createSkillGapPdfDocument(input);
  const fileName = buildPdfFileName('skill-gap', input.targetRole);
  doc.save(fileName);
  return fileName;
}

export interface LearningRoadmapPdfInput {
  studentName: string;
  targetRole: string;
  sourceFileName: string;
  createdAtLabel?: string;
  preferences: LearningPreferences;
  roadmap: LearningRoadmapData;
}

export function createLearningRoadmapPdfDocument(
  input: LearningRoadmapPdfInput,
): JsPdfWithAutoTable {
  const doc = createDocument();
  const generatedDate = formatGenerationDate();
  const title = 'Personalized Learning Roadmap';

  const startY = drawReportMasthead(doc, {
    reportTitle: title,
    subtitle: `${input.targetRole} | ${input.preferences.durationDays}-Day Schedule (${input.preferences.dailyHours} hr/day)`,
    generatedDate,
  });

  appendLearningRoadmapSections(doc, startY, {
    studentName: input.studentName || 'Authenticated Student',
    targetRole: input.targetRole,
    sourceFileName: input.sourceFileName,
    createdAtLabel: input.createdAtLabel || generatedDate,
    preferences: input.preferences,
    roadmap: input.roadmap,
  });

  finalizeHeadersAndFooters(doc, title, generatedDate);
  return doc;
}

export function downloadLearningRoadmapPdf(input: LearningRoadmapPdfInput): string {
  const doc = createLearningRoadmapPdfDocument(input);
  const fileName = buildPdfFileName(
    `learning-roadmap-${input.preferences.durationDays}d`,
    input.targetRole,
  );
  doc.save(fileName);
  return fileName;
}

export interface LearningProgressPdfInput {
  uid?: string;
  roadmapId?: string;
  studentName: string;
  targetRole: string;
  sourceFileName: string;
  preferences: LearningPreferences;
  roadmap: LearningRoadmapData;
  progressRecord: Pick<
    LearningRoadmapProgressPayload,
    'completedTaskIds' | 'completedCapstoneItemIds'
  > | null;
  lastUpdatedLabel?: string;
}

export function createLearningProgressPdfDocument(
  input: LearningProgressPdfInput,
): JsPdfWithAutoTable {
  if (input.progressRecord && (input.uid || input.roadmapId)) {
    const maybeFull = input.progressRecord as {
      uid?: string;
      roadmapId?: string;
    };
    const linkage = validateProgressRecordLinkage({
      uid: input.uid,
      roadmapId: input.roadmapId,
      progress: maybeFull,
    });
    if (!linkage.valid) {
      throw new Error(linkage.errors.join(' '));
    }
  }

  const doc = createDocument();
  const generatedDate = formatGenerationDate();
  const title = 'Learning Progress Report';

  const startY = drawReportMasthead(doc, {
    reportTitle: title,
    subtitle: `${input.targetRole} | Self-Reported Task & Capstone Completion Tracking`,
    generatedDate,
  });

  appendLearningProgressSections(doc, startY, {
    studentName: input.studentName || 'Authenticated Student',
    targetRole: input.targetRole,
    sourceFileName: input.sourceFileName,
    preferences: input.preferences,
    roadmap: input.roadmap,
    progressRecord: input.progressRecord,
    lastUpdatedLabel: input.lastUpdatedLabel || generatedDate,
  });

  finalizeHeadersAndFooters(doc, title, generatedDate);
  return doc;
}

export function downloadLearningProgressPdf(input: LearningProgressPdfInput): string {
  const doc = createLearningProgressPdfDocument(input);
  const fileName = buildPdfFileName('learning-progress', input.targetRole);
  doc.save(fileName);
  return fileName;
}

export interface CombinedCareerReportPdfInput {
  uid: string;
  studentName: string;
  resumeRecord: ResumeAnalysisRecord;
  skillGapRecord: SkillGapAnalysisRecord;
  roadmapRecord: LearningRoadmapRecord;
  progressRecord: LearningRoadmapProgressRecord | null;
}

function advanceForCombinedSection(
  doc: JsPdfWithAutoTable,
  previousSectionEndY: number,
): number {
  if (previousSectionEndY > TOP_CONTENT_Y + 55) {
    doc.addPage();
    return TOP_CONTENT_Y;
  }
  return previousSectionEndY + 5;
}

export function createCombinedCareerReportPdfDocument(
  input: CombinedCareerReportPdfInput,
): JsPdfWithAutoTable {
  const chainCheck = validateCareerReportChain({
    uid: input.uid,
    resume: input.resumeRecord,
    skillGap: input.skillGapRecord,
    roadmap: input.roadmapRecord,
    progress: input.progressRecord,
  });
  if (!chainCheck.valid) {
    throw new Error(chainCheck.errors.join(' '));
  }

  const doc = createDocument();
  const generatedDate = formatGenerationDate();
  const reportTitle = 'Combined Career Development Report';
  const studentName = input.studentName || 'Authenticated Student';
  const reconciledGap = reconcileSkillGapDataset({
    analysis: input.resumeRecord.results,
    evaluation: input.skillGapRecord.evaluation,
  });
  const inventory = reconciledGap.inventory;
  const reconciledEvaluation =
    reconciledGap.evaluation ?? input.skillGapRecord.evaluation;
  const progressSummary = computeRoadmapProgress(
    input.roadmapRecord.roadmap,
    input.progressRecord,
  );

  // -------------------------------------------------------------------------
  // Page 1: Executive Cover Page
  // -------------------------------------------------------------------------
  doc.setFillColor(...COLORS.slate900);
  doc.rect(0, 0, PAGE_WIDTH, 98, 'F');
  doc.setFillColor(...COLORS.indigo700);
  doc.rect(0, 98, PAGE_WIDTH, 2.5, 'F');

  doc.setTextColor(165, 180, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('TALENTIQ AI  |  CAREER INTELLIGENCE PORTFOLIO', PAGE_MARGIN_X, 22);

  doc.setTextColor(...COLORS.white);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(24);
  const coverTitleLines = doc.splitTextToSize(
    'Combined Career Development Report',
    CONTENT_WIDTH,
  );
  doc.text(coverTitleLines, PAGE_MARGIN_X, 39);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(226, 232, 240);
  const coverSubLines = doc.splitTextToSize(
    `Integrated Resume Evaluation, Skill Gap Analysis, ${input.roadmapRecord.preferences.durationDays}-Day Personalized Study Plan, and Progress Summary for ${input.roadmapRecord.targetRole}.`,
    CONTENT_WIDTH,
  );
  doc.text(coverSubLines, PAGE_MARGIN_X, 64);

  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(
    'Empowering Careers. Transforming Recruitment.',
    PAGE_MARGIN_X,
    89,
  );

  let y = 109;
  y = drawMetadataGrid(doc, y, [
    { label: 'Account Holder (Authenticated Student)', value: studentName },
    { label: 'Target Job Role', value: input.roadmapRecord.targetRole },
    { label: 'Analyzed Resume Document', value: input.resumeRecord.fileName },
    { label: 'Report Generated On', value: generatedDate },
  ]);

  y = drawKpiRow(doc, y, [
    {
      label: 'Resume Score',
      value: `${input.resumeRecord.results.overallScore}/100`,
      caption: 'Advisory Rubric',
      accent: COLORS.indigo700,
    },
    {
      label: 'Skill Coverage',
      value: `${inventory.metrics.coveragePercentage}%`,
      caption: `${inventory.metrics.matchingCount} matched / ${inventory.metrics.missingCount} gaps`,
      accent: COLORS.emerald700,
    },
    {
      label: 'Roadmap Plan',
      value: `${input.roadmapRecord.preferences.durationDays} Days`,
      caption: `${input.roadmapRecord.preferences.dailyHours} hr(s)/day`,
      accent: COLORS.slate900,
    },
    {
      label: 'Study Progress',
      value: `${progressSummary.overallProgressPercentage}%`,
      caption: `${progressSummary.completedTasksCount}/${progressSummary.totalTasksCount} tasks done`,
      accent: COLORS.indigo700,
    },
  ]);

  y = drawSectionHeading(doc, y + 1, 'Report Contents');
  y = runAutoTable(doc, {
    startY: y,
    head: [['Section', 'Scope Included']],
    body: [
      ['Executive Summary', 'Cross-module synthesis, headline metrics, and immediate next study milestone'],
      ['1. Resume Assessment', 'Rubric scores, skill inventory, experience summary, strengths, weaknesses, recommendations'],
      ['2. Skill Gap Evaluation', 'Skill coverage visualization, priority matrix, learning topics, and practical assignments'],
      ['3. Personalized Learning Roadmap', `${input.roadmapRecord.preferences.durationDays}-day curriculum overview, milestones, daily tasks, and capstone project`],
      ['4. Current Learning Progress', 'Self-reported task, milestone, and capstone completion tracking with next action'],
    ],
    columnStyles: {
      0: { cellWidth: 58, fontStyle: 'bold' },
      1: { cellWidth: CONTENT_WIDTH - 58 },
    },
  });

  drawNoticeBox(
    doc,
    y,
    'Advisory & Privacy Notice',
    'Compiled strictly from saved evaluations belonging to the authenticated TalentIQ AI student account holder. All resume rubric scores and skill gap analyses evaluate solely the candidate content inside the analyzed resume document, and self-reported progress metrics are advisory tools rather than formal certifications.',
    'indigo',
  );

  // -------------------------------------------------------------------------
  // Page 2: Executive Summary
  // -------------------------------------------------------------------------
  doc.addPage();
  y = TOP_CONTENT_Y;
  y = drawSectionHeading(
    doc,
    y,
    'Executive Summary',
    `Synthesized readiness snapshot connecting "${input.resumeRecord.fileName}" -> Skill Gap Evaluation -> ${input.roadmapRecord.preferences.durationDays}-Day Study Plan.`,
  );

  const highGapNames = reconciledEvaluation.skillEvaluations
    .filter((s) => s.learningPriority === 'High')
    .map((s) => s.skillName);
  const nextPendingDay = input.roadmapRecord.roadmap.days.find(
    (d) => !progressSummary.completedTaskSet.has(d.taskId),
  );

  y = runAutoTable(doc, {
    startY: y,
    head: [['Dimension', 'AI Assessment Summary']],
    body: [
      [
        'Target Role Alignment',
        `${input.resumeRecord.targetRole}: Resume scored ${input.resumeRecord.results.overallScore}/100 overall (Role Relevance ${input.resumeRecord.results.roleRelevanceScore}/100).`,
      ],
      [
        'Skill Coverage Snapshot',
        `${inventory.metrics.coveragePercentage}% baseline coverage (${inventory.matchingSkills.length} evidenced matching skills vs. ${inventory.missingSkills.length} missing/unverified skills).`,
      ],
      [
        'Top Priority Skill Gaps',
        highGapNames.length > 0
          ? pdfSafeText(highGapNames.slice(0, 6).join(', '))
          : 'No high-priority skill gaps flagged.',
      ],
      [
        'Key Strengths',
        input.resumeRecord.results.strengths.length > 0
          ? input.resumeRecord.results.strengths
              .slice(0, 3)
              .map((s) => pdfSafeText(s))
              .join(' | ')
          : 'Core competencies documented in resume evaluation.',
      ],
      [
        'Personalized Study Plan',
        `${input.roadmapRecord.preferences.durationDays} days at ${input.roadmapRecord.preferences.dailyHours} hr(s)/day (${input.roadmapRecord.preferences.learningLevel}, ${input.roadmapRecord.preferences.learningStyle} focus; ${input.roadmapRecord.roadmap.totalEstimatedHours}h scheduled incl. capstone).`,
      ],
      [
        'Current Self-Reported Progress',
        `${progressSummary.overallProgressPercentage}% complete (${progressSummary.completedTasksCount}/${progressSummary.totalTasksCount} daily tasks, ${progressSummary.completedCapstoneCount}/${progressSummary.totalCapstoneCount} capstone deliverables).`,
      ],
      [
        'Recommended Next Step',
        nextPendingDay
          ? `Continue Day ${nextPendingDay.dayNumber}: ${pdfSafeText(nextPendingDay.learningTopic)} (${pdfSafeText(nextPendingDay.targetSkill)}).`
          : `All daily tasks complete; finalize capstone deliverables for "${pdfSafeText(input.roadmapRecord.roadmap.capstone.title)}".`,
      ],
    ],
    columnStyles: {
      0: { cellWidth: 52, fontStyle: 'bold' },
      1: { cellWidth: CONTENT_WIDTH - 52 },
    },
  });

  // -------------------------------------------------------------------------
  // Section 1: Resume Assessment
  // -------------------------------------------------------------------------
  y = advanceForCombinedSection(doc, y);
  y = drawSectionHeading(
    doc,
    y,
    'Section 1. Resume Assessment',
    `Analyzed Document: ${input.resumeRecord.fileName} (${formatRecordDateLabel(input.resumeRecord.createdAt)})`,
  );
  y = appendResumeAnalysisSections(doc, y, {
    studentName,
    fileName: input.resumeRecord.fileName,
    targetRole: input.resumeRecord.targetRole,
    analysisDateLabel: formatRecordDateLabel(input.resumeRecord.createdAt, generatedDate),
    analysis: input.resumeRecord.results,
  });

  // -------------------------------------------------------------------------
  // Section 2: Skill Gap Evaluation
  // -------------------------------------------------------------------------
  y = advanceForCombinedSection(doc, y);
  y = drawSectionHeading(
    doc,
    y,
    'Section 2. Skill Gap Evaluation',
    `Derived from "${input.resumeRecord.fileName}" (${formatRecordDateLabel(input.skillGapRecord.createdAt)})`,
  );
  y = appendSkillGapSections(doc, y, {
    studentName,
    targetRole: input.skillGapRecord.targetRole,
    sourceFileName: input.skillGapRecord.sourceFileName,
    analysisDateLabel: formatRecordDateLabel(
      input.skillGapRecord.createdAt,
      generatedDate,
    ),
    metrics: inventory.metrics,
    matchingSkills: inventory.matchingSkills,
    missingSkills: inventory.missingSkills,
    evaluation: reconciledEvaluation,
  });

  // -------------------------------------------------------------------------
  // Section 3: Personalized Learning Roadmap
  // -------------------------------------------------------------------------
  y = advanceForCombinedSection(doc, y);
  y = drawSectionHeading(
    doc,
    y,
    'Section 3. Personalized Learning Roadmap',
    `${input.roadmapRecord.preferences.durationDays}-Day Curriculum (${formatRecordDateLabel(input.roadmapRecord.createdAt)})`,
  );
  y = appendLearningRoadmapSections(doc, y, {
    studentName,
    targetRole: input.roadmapRecord.targetRole,
    sourceFileName: input.roadmapRecord.sourceFileName,
    createdAtLabel: formatRecordDateLabel(input.roadmapRecord.createdAt, generatedDate),
    preferences: input.roadmapRecord.preferences,
    roadmap: input.roadmapRecord.roadmap,
    compactSchedule: true,
  });

  // -------------------------------------------------------------------------
  // Section 4: Current Learning Progress
  // -------------------------------------------------------------------------
  y = advanceForCombinedSection(doc, y);
  y = drawSectionHeading(
    doc,
    y,
    'Section 4. Current Learning Progress',
    `Self-reported task, milestone, and capstone completion tracking for ${input.roadmapRecord.targetRole}.`,
  );
  appendLearningProgressSections(doc, y, {
    studentName,
    targetRole: input.roadmapRecord.targetRole,
    sourceFileName: input.roadmapRecord.sourceFileName,
    preferences: input.roadmapRecord.preferences,
    roadmap: input.roadmapRecord.roadmap,
    progressRecord: input.progressRecord,
    lastUpdatedLabel: formatRecordDateLabel(
      input.progressRecord?.updatedAt ?? null,
      generatedDate,
    ),
  });

  finalizeHeadersAndFooters(doc, reportTitle, generatedDate, { hasCoverPage: true });
  return doc;
}

export function downloadCombinedCareerReportPdf(
  input: CombinedCareerReportPdfInput,
): string {
  const doc = createCombinedCareerReportPdfDocument(input);
  const fileName = buildPdfFileName(
    'career-development-report',
    input.roadmapRecord.targetRole,
  );
  doc.save(fileName);
  return fileName;
}

export interface AssessmentReportPdfInput {
  studentName: string;
  studentEmail?: string;
  institution?: string;
  report: AssessmentReportRecord;
  studyPlan?: AssessmentStudyPlanRecord | null;
}

function formatSecondsPdf(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}m ${String(rem).padStart(2, '0')}s`;
}

export function createAssessmentReportPdfDocument(
  input: AssessmentReportPdfInput,
): JsPdfWithAutoTable {
  const doc = createDocument();
  const { report, studyPlan } = input;
  const m = report.metrics;
  const studentName = pdfSafeText(input.studentName || 'Authenticated Student');
  const assessmentDate = report.submittedAtMs
    ? formatGenerationDate(new Date(report.submittedAtMs))
    : formatRecordDateLabel(report.createdAt);
  const generatedDate = formatGenerationDate();
  const reportTitle = `Placement Assessment Report - ${pdfSafeText(report.config.category)}`;

  // Cover Header Banner
  doc.setFillColor(...COLORS.slate900);
  doc.rect(0, 0, PAGE_WIDTH, 38, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.indigo100);
  doc.text('TALENTIQ AI  |  MODULE 04 PLACEMENT ASSESSMENT REPORT', PAGE_MARGIN_X, 13);

  doc.setFontSize(17);
  doc.setTextColor(...COLORS.white);
  doc.text(pdfSafeText(report.title), PAGE_MARGIN_X, 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.slate200);
  doc.text(
    `Target Role: ${pdfSafeText(report.config.targetRole)}  |  Mode: ${report.config.mode}  |  Submitted: ${assessmentDate}`,
    PAGE_MARGIN_X,
    31,
  );

  let y = 46;

  // Student & Session Metadata Table
  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.slate100,
      textColor: COLORS.slate900,
      fontStyle: 'bold',
    },
    body: [
      ['Student Name', studentName, 'Assessment Mode', `${report.config.mode} (${report.config.difficulty})`],
      [
        'Email / Institution',
        pdfSafeText([input.studentEmail, input.institution].filter(Boolean).join(' | ') || 'Verified Student Account'),
        'Language & Company Track',
        pdfSafeText(`${report.config.language} | ${report.effectiveCompanyLabel}`),
      ],
      [
        'Negative Marking',
        report.config.negativeMarkingEnabled
          ? `Enabled (-${report.config.negativeMarkRatio}x per wrong answer)`
          : 'Disabled',
        'Submission Status',
        report.timedOut ? 'Auto-Submitted on Timer Expiry' : 'Submitted by Student',
      ],
    ],
    columnStyles: {
      0: { cellWidth: 34, fontStyle: 'bold', fillColor: COLORS.slate50 },
      1: { cellWidth: 57 },
      2: { cellWidth: 38, fontStyle: 'bold', fillColor: COLORS.slate50 },
      3: { cellWidth: 53 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;

  // Executive Metrics Grid
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('1. Performance Summary (Deterministic Scoring)', PAGE_MARGIN_X, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.6,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.indigo700,
      textColor: COLORS.white,
      fontStyle: 'bold',
    },
    head: [['Score Percentage', 'Marks Obtained', 'Overall Accuracy', 'Time Taken', 'Avg Response Time']],
    body: [[
      `${m.scorePercentage}%`,
      `${m.marksObtained} / ${m.totalMarks} (-${m.negativeMarksDeducted} neg)`,
      `${m.accuracyPercentage}% (${m.correctCount}/${m.attemptedCount} attempted)`,
      `${formatSecondsPdf(m.totalTimeSpentSec)} / ${report.config.durationMinutes}m`,
      `${m.averageResponseTimeSec}s / question`,
    ]],
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 5;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.3,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.slate100,
      textColor: COLORS.slate900,
      fontStyle: 'bold',
    },
    head: [['Total Questions', 'Attempted', 'Correct', 'Incorrect', 'Unanswered', 'Completion']],
    body: [[
      String(m.totalQuestions),
      String(m.attemptedCount),
      String(m.correctCount),
      String(m.incorrectCount),
      String(m.unansweredCount),
      `${m.completionPercentage}%`,
    ]],
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;

  // Topic-Wise Breakdown Table
  if (y > 235) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('2. Topic-Wise Performance Breakdown', PAGE_MARGIN_X, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.slate900,
      textColor: COLORS.white,
      fontStyle: 'bold',
    },
    head: [['Topic', 'Subject', 'Questions', 'Attempted', 'Correct', 'Incorrect', 'Accuracy', 'Avg Time']],
    body: m.topicBreakdown.map((t) => [
      pdfSafeText(t.topic),
      pdfSafeText(t.category),
      String(t.total),
      String(t.attempted),
      String(t.correct),
      String(t.incorrect),
      `${t.accuracyPct}%`,
      `${t.avgTimeSec}s`,
    ]),
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;

  // Difficulty Breakdown + Time Management + Insights
  if (y > 220) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('3. Difficulty Breakdown & Pacing Insights', PAGE_MARGIN_X, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.2,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.slate100,
      textColor: COLORS.slate900,
      fontStyle: 'bold',
    },
    head: [['Difficulty', 'Total', 'Attempted', 'Correct', 'Incorrect', 'Unanswered', 'Accuracy']],
    body: m.difficultyBreakdown.map((d) => [
      d.difficulty,
      String(d.total),
      String(d.attempted),
      String(d.correct),
      String(d.incorrect),
      String(d.unanswered),
      `${d.accuracyPct}%`,
    ]),
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 6;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    body: [
      [
        'Strongest Areas',
        m.strongestTopics.length > 0
          ? pdfSafeText(m.strongestTopics.join(', '))
          : 'None at >= 70% accuracy yet.',
      ],
      [
        'Priority Weak Areas',
        m.weakestTopics.length > 0
          ? pdfSafeText(m.weakestTopics.join(', '))
          : 'No weak topics flagged in this assessment.',
      ],
      [
        'Time Management Analysis',
        pdfSafeText(
          `${m.timeManagementAnalysis.pacingSummary} (Avg actual: ${m.timeManagementAnalysis.averageActualTimeSec}s vs benchmark ${m.timeManagementAnalysis.averageEstimatedTimeSec}s; rushed misses: ${m.timeManagementAnalysis.rushedIncorrectCount})`,
        ),
      ],
      [
        'Recommended Action Steps',
        pdfSafeText(m.recommendedImprovementPlan.join(' | ')),
      ],
    ],
    columnStyles: {
      0: { cellWidth: 44, fontStyle: 'bold', fillColor: COLORS.slate50 },
      1: { cellWidth: CONTENT_WIDTH - 44 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;

  if (studyPlan) {
    if (y > 220) {
      doc.addPage();
      y = TOP_CONTENT_Y;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.slate900);
    doc.text(
      `4. Linked ${studyPlan.durationDays}-Day Placement Improvement Plan`,
      PAGE_MARGIN_X,
      y,
    );
    y += 4;

    autoTable(doc, {
      startY: y,
      margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.1,
        textColor: COLORS.slate900,
        lineColor: COLORS.slate200,
      },
      headStyles: {
        fillColor: COLORS.indigo700,
        textColor: COLORS.white,
        fontStyle: 'bold',
      },
      head: [['Day', 'Focus Topic', 'Objective & Activity', 'Questions', 'Minutes']],
      body: studyPlan.plan.days.slice(0, 30).map((d) => [
        `Day ${d.dayNumber}`,
        pdfSafeText(d.focusTopic),
        pdfSafeText(`${d.objective} — ${d.practiceActivity}`),
        String(d.targetQuestionCount),
        `${d.estimatedMinutes}m`,
      ]),
    });
  }

  // Finalize clean headers and footers on pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.slate500);
    doc.text(
      `${reportTitle}  |  Generated ${generatedDate}`,
      PAGE_MARGIN_X,
      290,
    );
    doc.text(`Page ${i} of ${totalPages}`, PAGE_WIDTH - PAGE_MARGIN_X, 290, {
      align: 'right',
    });
  }

  return doc;
}

export function downloadAssessmentReportPdf(
  input: AssessmentReportPdfInput,
): string {
  const doc = createAssessmentReportPdfDocument(input);
  const fileName = buildPdfFileName(
    'assessment-report',
    `${input.report.config.category}-${input.report.config.targetRole}`,
  );
  doc.save(fileName);
  return fileName;
}

export interface PlacementReadinessPdfInput {
  studentName: string;
  studentEmail?: string;
  institution?: string;
  report: CareerReadinessReport;
  aiInsights?: PlacementReadinessAiInsights | null;
}

export function createPlacementReadinessPdfDocument(
  input: PlacementReadinessPdfInput,
): JsPdfWithAutoTable {
  const doc = createDocument();
  const { report, aiInsights } = input;
  const studentName = pdfSafeText(input.studentName || 'Authenticated Student');
  const generatedDate = formatGenerationDate();
  const reportTitle = `Placement Readiness Intelligence Report - ${pdfSafeText(report.primaryTargetRole)}`;

  // Cover Header Banner
  doc.setFillColor(...COLORS.slate900);
  doc.rect(0, 0, PAGE_WIDTH, 38, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.indigo100);
  doc.text('TALENTIQ AI  |  MODULE 04 PLACEMENT READINESS & CAREER INTELLIGENCE', PAGE_MARGIN_X, 13);

  doc.setFontSize(17);
  doc.setTextColor(...COLORS.white);
  doc.text('Career Readiness Executive Diagnostic', PAGE_MARGIN_X, 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.slate200);
  doc.text(
    `Primary Role: ${pdfSafeText(report.primaryTargetRole)}  |  Tier: ${pdfSafeText(report.readinessTier)}  |  Generated: ${generatedDate}`,
    PAGE_MARGIN_X,
    31,
  );

  let y = 46;

  // Student & Composite Summary Table
  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    body: [
      [
        'Student Name',
        studentName,
        'Composite Readiness',
        report.overallReadinessScore !== null
          ? `${report.overallReadinessScore} / 100 (${report.readinessTier})`
          : `Insufficient Data (${report.startedDimensionsCount}/7 modules)`,
      ],
      [
        'Email / Institution',
        pdfSafeText([input.studentEmail, input.institution].filter(Boolean).join(' | ') || 'Verified Student Account'),
        'Signal Coverage',
        `${report.signalCoveragePct}% (${report.startedDimensionsCount} of ${report.totalDimensionsCount} dimensions)`,
      ],
      [
        'Target Role Focus',
        pdfSafeText(report.primaryTargetRole),
        'Cross-Module Alignment',
        pdfSafeText(report.roleAlignment.isAlignedAcrossModules ? 'Aligned across modules' : 'Multiple roles observed'),
      ],
    ],
    columnStyles: {
      0: { cellWidth: 34, fontStyle: 'bold', fillColor: COLORS.slate50 },
      1: { cellWidth: 57 },
      2: { cellWidth: 38, fontStyle: 'bold', fillColor: COLORS.slate50 },
      3: { cellWidth: 53 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;

  // 1. Seven-Dimension Breakdown
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('1. Seven-Dimension Placement Readiness Breakdown', PAGE_MARGIN_X, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.3,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.indigo700,
      textColor: COLORS.white,
      fontStyle: 'bold',
    },
    head: [['Dimension', 'Weight', 'Score', 'Status', 'Evidence Summary']],
    body: report.dimensions.map((d) => [
      pdfSafeText(d.label),
      `${d.weightPct}%`,
      d.score !== null ? `${d.score}/100` : 'Not Started',
      pdfSafeText(d.status.replace(/_/g, ' ').toUpperCase()),
      pdfSafeText(d.evidenceHeadline),
    ]),
    columnStyles: {
      0: { cellWidth: 38, fontStyle: 'bold' },
      1: { cellWidth: 16, halign: 'center' },
      2: { cellWidth: 22, halign: 'center' },
      3: { cellWidth: 28, halign: 'center' },
      4: { cellWidth: CONTENT_WIDTH - 104 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;

  // 2. Cross-Module Bottlenecks & Role Alignment
  if (y > 225) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('2. Cross-Module Bottlenecks & Prioritized Next Steps', PAGE_MARGIN_X, y);
  y += 4;

  const bottleneckRows =
    report.bottlenecks.length > 0
      ? report.bottlenecks.map((b) => [
          b.severity.toUpperCase(),
          pdfSafeText(b.title),
          pdfSafeText(b.detail),
        ])
      : [['INFO', 'No Critical Bottlenecks', 'Maintain momentum across remaining modules and targeted assessments.']];

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.slate900,
      textColor: COLORS.white,
      fontStyle: 'bold',
    },
    head: [['Severity', 'Diagnostic Finding', 'Detail']],
    body: bottleneckRows,
    columnStyles: {
      0: { cellWidth: 24, fontStyle: 'bold' },
      1: { cellWidth: 52, fontStyle: 'bold' },
      2: { cellWidth: CONTENT_WIDTH - 76 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 6;

  if (report.priorityActions.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.2,
        textColor: COLORS.slate900,
        lineColor: COLORS.slate200,
      },
      headStyles: {
        fillColor: COLORS.slate100,
        textColor: COLORS.slate900,
        fontStyle: 'bold',
      },
      head: [['Priority', 'Action Item', 'Rationale']],
      body: report.priorityActions.map((a) => [
        `#${a.priorityRank}`,
        pdfSafeText(a.title),
        pdfSafeText(a.rationale),
      ]),
      columnStyles: {
        0: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 54, fontStyle: 'bold' },
        2: { cellWidth: CONTENT_WIDTH - 72 },
      },
    });
    y = (doc.lastAutoTable?.finalY ?? y) + 8;
  }

  // 3. Optional AI Career Intelligence Brief & 14-Day Sprint
  if (aiInsights) {
    if (y > 220) {
      doc.addPage();
      y = TOP_CONTENT_Y;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.slate900);
    doc.text('3. AI Career Intelligence Synthesis & 14-Day Placement Sprint', PAGE_MARGIN_X, y);
    y += 4;

    autoTable(doc, {
      startY: y,
      margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2.5,
        textColor: COLORS.slate900,
        lineColor: COLORS.slate200,
      },
      body: [
        ['Executive Brief', pdfSafeText(aiInsights.executiveBrief)],
        ['Hiring Manager Perspective', pdfSafeText(aiInsights.recruiterPerspective)],
        [
          'Cross-Module Correlations',
          pdfSafeText(
            aiInsights.crossModuleCorrelations
              .map((c) => `[${c.priority}] ${c.title} (${c.signalPair}): ${c.observation}`)
              .join(' | '),
          ),
        ],
      ],
      columnStyles: {
        0: { cellWidth: 42, fontStyle: 'bold', fillColor: COLORS.slate50 },
        1: { cellWidth: CONTENT_WIDTH - 42 },
      },
    });

    y = (doc.lastAutoTable?.finalY ?? y) + 6;

    autoTable(doc, {
      startY: y,
      margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.1,
        textColor: COLORS.slate900,
        lineColor: COLORS.slate200,
      },
      headStyles: {
        fillColor: COLORS.indigo700,
        textColor: COLORS.white,
        fontStyle: 'bold',
      },
      head: [['Phase', 'Focus Area', 'Action Step', 'Expected Impact']],
      body: aiInsights.fourteenDaySprint.map((s) => [
        pdfSafeText(s.phaseLabel),
        pdfSafeText(s.focusArea),
        pdfSafeText(s.concreteAction),
        pdfSafeText(s.expectedImpact),
      ]),
      columnStyles: {
        0: { cellWidth: 24, fontStyle: 'bold' },
        1: { cellWidth: 36, fontStyle: 'bold' },
        2: { cellWidth: 74 },
        3: { cellWidth: CONTENT_WIDTH - 134 },
      },
    });
    y = (doc.lastAutoTable?.finalY ?? y) + 8;
  }

  // Advisory Notice
  if (y > 255) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.slate600);
  const noticeLines = doc.splitTextToSize(
    pdfSafeText(aiInsights?.honestyDisclaimer || PLACEMENT_READINESS_ADVISORY_NOTICE),
    CONTENT_WIDTH,
  );
  doc.text(noticeLines, PAGE_MARGIN_X, y);

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.slate500);
    doc.text(`${reportTitle}  |  Generated ${generatedDate}`, PAGE_MARGIN_X, 290);
    doc.text(`Page ${i} of ${totalPages}`, PAGE_WIDTH - PAGE_MARGIN_X, 290, {
      align: 'right',
    });
  }

  return doc;
}

export function downloadPlacementReadinessPdf(
  input: PlacementReadinessPdfInput,
): string {
  const doc = createPlacementReadinessPdfDocument(input);
  const fileName = buildPdfFileName(
    'placement-readiness',
    input.report.primaryTargetRole,
  );
  doc.save(fileName);
  return fileName;
}

export interface CareerStudyPlanPdfInput {
  studentName: string;
  studentEmail?: string;
  institution?: string;
  studyPlan: CareerStudyPlanRecord;
}

export function createCareerStudyPlanPdfDocument(
  input: CareerStudyPlanPdfInput,
): JsPdfWithAutoTable {
  const doc = createDocument();
  const { studyPlan } = input;
  const studentName = pdfSafeText(input.studentName || 'Authenticated Student');
  const generatedDate = formatGenerationDate();
  const reportTitle = `Personalized Preparation Plan - ${pdfSafeText(studyPlan.targetRole)}`;

  doc.setFillColor(...COLORS.slate900);
  doc.rect(0, 0, PAGE_WIDTH, 38, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.indigo100);
  doc.text('TALENTIQ AI  |  PERSONALIZED PREPARATION & STUDY PLAN', PAGE_MARGIN_X, 13);

  doc.setFontSize(16);
  doc.setTextColor(...COLORS.white);
  doc.text(pdfSafeText(studyPlan.title), PAGE_MARGIN_X, 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.slate200);
  doc.text(
    `Target Role: ${pdfSafeText(studyPlan.targetRole)}  |  ${studyPlan.durationDays} Days (${studyPlan.dailyAvailableHours}h/day)  |  Generated: ${generatedDate}`,
    PAGE_MARGIN_X,
    31,
  );

  let y = 46;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    body: [
      ['Student Name', studentName, 'Language Mode', studyPlan.language],
      [
        'Plan Summary',
        pdfSafeText(studyPlan.plan.summary),
        'Linked Roadmap',
        pdfSafeText(studyPlan.linkedRoadmapTitle || 'Standalone Personalized Plan'),
      ],
      [
        'Daily Cadence',
        pdfSafeText(studyPlan.plan.dailyScheduleNote),
        'Tasks Checked',
        `${studyPlan.completedTaskIds.length} tasks · ${studyPlan.completedMilestoneIds.length}/${studyPlan.plan.weeklyMilestones.length} milestones`,
      ],
    ],
    columnStyles: {
      0: { cellWidth: 32, fontStyle: 'bold', fillColor: COLORS.slate50 },
      1: { cellWidth: 64 },
      2: { cellWidth: 34, fontStyle: 'bold', fillColor: COLORS.slate50 },
      3: { cellWidth: 52 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('1. Weekly Milestones & Checkpoint Criteria', PAGE_MARGIN_X, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.indigo700,
      textColor: COLORS.white,
      fontStyle: 'bold',
    },
    head: [['Week', 'Milestone', 'Success Criteria', 'Recommended Action']],
    body: studyPlan.plan.weeklyMilestones.map((m) => [
      `W${m.weekNumber}`,
      pdfSafeText(m.title),
      pdfSafeText(m.successCriteria),
      pdfSafeText(m.recommendedAssessmentAction),
    ]),
    columnStyles: {
      0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 44, fontStyle: 'bold' },
      2: { cellWidth: 66 },
      3: { cellWidth: CONTENT_WIDTH - 126 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;
  if (y > 235) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('2. Daily Study, Practice & Interview Schedule', PAGE_MARGIN_X, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: 2,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.slate900,
      textColor: COLORS.white,
      fontStyle: 'bold',
    },
    head: [['Day', 'Focus Area', 'Learning & Practical Tasks', 'Assessment & Mock Prep']],
    body: studyPlan.plan.days.slice(0, 60).map((d) => [
      `Day ${d.dayNumber} (${d.estimatedHours}h)`,
      pdfSafeText(d.focusTitle),
      pdfSafeText(
        [
          ...d.learningTasks.map((t) => `[Learn] ${t.title}`),
          ...d.practicalExercises.map((t) => `[Practice] ${t.title}`),
          ...d.revisionSessions.map((t) => `[Revise] ${t.title}`),
        ].join(' | '),
      ),
      pdfSafeText(`Test: ${d.assessmentPractice} | Interview: ${d.mockInterviewPrep}`),
    ]),
    columnStyles: {
      0: { cellWidth: 24, fontStyle: 'bold' },
      1: { cellWidth: 38, fontStyle: 'bold' },
      2: { cellWidth: 68 },
      3: { cellWidth: CONTENT_WIDTH - 130 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;
  if (y > 255) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.slate600);
  doc.text(
    doc.splitTextToSize(pdfSafeText(studyPlan.plan.advisoryNote || CAREER_ASSISTANT_ADVISORY_NOTICE), CONTENT_WIDTH),
    PAGE_MARGIN_X,
    y,
  );

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.slate500);
    doc.text(`${reportTitle}  |  Generated ${generatedDate}`, PAGE_MARGIN_X, 290);
    doc.text(`Page ${i} of ${totalPages}`, PAGE_WIDTH - PAGE_MARGIN_X, 290, {
      align: 'right',
    });
  }

  return doc;
}

export function downloadCareerStudyPlanPdf(input: CareerStudyPlanPdfInput): string {
  const doc = createCareerStudyPlanPdfDocument(input);
  const fileName = buildPdfFileName(
    'personalized-preparation-plan',
    input.studyPlan.targetRole,
  );
  doc.save(fileName);
  return fileName;
}

export interface InterviewReadinessPdfInput {
  studentName: string;
  studentEmail?: string;
  institution?: string;
  targetRole: string;
  sessions: MockInterviewSessionRecord[];
}

export function createInterviewReadinessPdfDocument(
  input: InterviewReadinessPdfInput,
): JsPdfWithAutoTable {
  const doc = createDocument();
  const metrics = computeMockInterviewDashboardMetrics(input.sessions);
  const studentName = pdfSafeText(input.studentName || 'Authenticated Student');
  const generatedDate = formatGenerationDate();
  const reportTitle = `Interview Readiness Report - ${pdfSafeText(input.targetRole)}`;

  doc.setFillColor(...COLORS.slate900);
  doc.rect(0, 0, PAGE_WIDTH, 38, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.indigo100);
  doc.text('TALENTIQ AI  |  MODULE 04 INTERVIEW READINESS REPORT', PAGE_MARGIN_X, 13);

  doc.setFontSize(17);
  doc.setTextColor(...COLORS.white);
  doc.text('AI Mock Interview Performance & Readiness Diagnostic', PAGE_MARGIN_X, 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.slate200);
  doc.text(
    `Target Role: ${pdfSafeText(input.targetRole)}  |  Level: ${metrics.readinessAssessment.level}  |  Generated: ${generatedDate}`,
    PAGE_MARGIN_X,
    31,
  );

  let y = 46;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    body: [
      [
        'Student Name',
        studentName,
        'Completed Sessions',
        String(metrics.totalInterviewsCompleted),
      ],
      [
        'Average Interview Score',
        metrics.averageScore !== null ? `${metrics.averageScore} / 100` : 'No sessions yet',
        'Latest Score Delta',
        metrics.latestScoreDelta !== null
          ? `${metrics.latestScoreDelta >= 0 ? '+' : ''}${metrics.latestScoreDelta} pts`
          : 'Requires >= 2 sessions',
      ],
      [
        'Readiness Summary',
        pdfSafeText(metrics.readinessAssessment.summary),
        'Email / Institution',
        pdfSafeText([input.studentEmail, input.institution].filter(Boolean).join(' | ') || 'Verified Student Account'),
      ],
    ],
    columnStyles: {
      0: { cellWidth: 36, fontStyle: 'bold', fillColor: COLORS.slate50 },
      1: { cellWidth: 55 },
      2: { cellWidth: 36, fontStyle: 'bold', fillColor: COLORS.slate50 },
      3: { cellWidth: 55 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('1. Competency Strengths & Improvement Priorities', PAGE_MARGIN_X, y);
  y += 4;

  const compRows = [
    ...metrics.strongestCompetencies.map((c) => [
      'Strength',
      pdfSafeText(c.competency),
      `${c.averageScore}/100`,
      `${c.attempts} rating(s)`,
    ]),
    ...metrics.areasRequiringImprovement.map((c) => [
      'Focus Area',
      pdfSafeText(c.competency),
      `${c.averageScore}/100`,
      `${c.attempts} rating(s)`,
    ]),
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.indigo700,
      textColor: COLORS.white,
      fontStyle: 'bold',
    },
    head: [['Classification', 'Competency', 'Average Score', 'Sample Count']],
    body:
      compRows.length > 0
        ? compRows
        : [['No Data', 'Complete at least 1 Mock Interview session to unlock competency breakdown.', '-', '-']],
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;

  if (input.sessions.length > 0) {
    if (y > 225) {
      doc.addPage();
      y = TOP_CONTENT_Y;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.slate900);
    doc.text('2. Recent Mock Interview Session Log', PAGE_MARGIN_X, y);
    y += 4;

    autoTable(doc, {
      startY: y,
      margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.2,
        textColor: COLORS.slate900,
        lineColor: COLORS.slate200,
      },
      headStyles: {
        fillColor: COLORS.slate900,
        textColor: COLORS.white,
        fontStyle: 'bold',
      },
      head: [['Date', 'Category', 'Role', 'Difficulty', 'Score', 'Key Summary']],
      body: [...input.sessions]
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 15)
        .map((s) => [
          formatGenerationDate(new Date(s.createdAtMs)),
          pdfSafeText(s.category),
          pdfSafeText(s.effectiveRole),
          s.difficulty,
          `${s.overallScore}/100`,
          pdfSafeText(s.overallSummary.slice(0, 180)),
        ]),
      columnStyles: {
        0: { cellWidth: 26 },
        1: { cellWidth: 32, fontStyle: 'bold' },
        2: { cellWidth: 28 },
        3: { cellWidth: 22 },
        4: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
        5: { cellWidth: CONTENT_WIDTH - 126 },
      },
    });
    y = (doc.lastAutoTable?.finalY ?? y) + 8;
  }

  if (y > 255) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.slate600);
  doc.text(
    doc.splitTextToSize(
      pdfSafeText(
        'Advisory Notice: AI mock interview scores measure practice response structure and technical clarity inside TalentIQ AI and do not predict or guarantee employer interview outcomes.',
      ),
      CONTENT_WIDTH,
    ),
    PAGE_MARGIN_X,
    y,
  );

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.slate500);
    doc.text(`${reportTitle}  |  Generated ${generatedDate}`, PAGE_MARGIN_X, 290);
    doc.text(`Page ${i} of ${totalPages}`, PAGE_WIDTH - PAGE_MARGIN_X, 290, {
      align: 'right',
    });
  }

  return doc;
}

export function downloadInterviewReadinessPdf(
  input: InterviewReadinessPdfInput,
): string {
  const doc = createInterviewReadinessPdfDocument(input);
  const fileName = buildPdfFileName('interview-readiness-report', input.targetRole);
  doc.save(fileName);
  return fileName;
}

export interface CombinedStudentPerformancePdfInput {
  studentName: string;
  studentEmail?: string;
  institution?: string;
  overview: StudentOverviewSummary;
  aiInsights?: PlacementReadinessAiInsights | null;
  latestStudyPlan?: CareerStudyPlanRecord | null;
}

export function createCombinedStudentPerformancePdfDocument(
  input: CombinedStudentPerformancePdfInput,
): JsPdfWithAutoTable {
  const doc = createDocument();
  const { overview, aiInsights, latestStudyPlan } = input;
  const studentName = pdfSafeText(input.studentName || overview.displayName);
  const generatedDate = formatGenerationDate();
  const reportTitle = `Combined Student Performance Report - ${pdfSafeText(overview.targetCareerRole)}`;

  doc.setFillColor(...COLORS.slate900);
  doc.rect(0, 0, PAGE_WIDTH, 38, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.indigo100);
  doc.text('TALENTIQ AI  |  UNIFIED STUDENT PERFORMANCE & CAREER INTELLIGENCE', PAGE_MARGIN_X, 13);

  doc.setFontSize(16.5);
  doc.setTextColor(...COLORS.white);
  doc.text('Combined Student Performance Report', PAGE_MARGIN_X, 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.slate200);
  doc.text(
    `Role: ${pdfSafeText(overview.targetCareerRole)}  |  Tier: ${overview.placementReadiness.tier}  |  Generated: ${generatedDate}`,
    PAGE_MARGIN_X,
    31,
  );

  let y = 46;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.4,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    body: [
      [
        'Student',
        studentName,
        overview.placementReadiness.isProvisional
          ? 'Provisional Readiness Index'
          : 'Overall Readiness Index',
        overview.placementReadiness.score !== null
          ? `${overview.placementReadiness.score}/100 (${overview.placementReadiness.signalCoveragePct}% evidence)`
          : `Insufficient Data (${overview.placementReadiness.signalCoveragePct}% evidence)`,
      ],
      [
        'Email / Institution',
        pdfSafeText([input.studentEmail, input.institution].filter(Boolean).join(' | ') || 'Verified Student Account'),
        'Profile Completion',
        `${overview.profileCompletionPct}%`,
      ],
      [
        'Resume Advisory Score',
        overview.latestResumeScore !== null ? `${overview.latestResumeScore}/100` : 'Not uploaded yet',
        'Role Skill Coverage',
        overview.skillCoveragePct !== null ? `${overview.skillCoveragePct}%` : 'Not scanned yet',
      ],
      [
        'Assessments Summary',
        overview.assessmentPerformance.averageScorePct !== null
          ? `${overview.assessmentPerformance.averageScorePct}% avg · ${overview.assessmentPerformance.overallAccuracyPct ?? 0}% acc (${overview.assessmentPerformance.completedCount} done)`
          : 'Not started',
        'Mock Interviews',
        overview.interviewReadiness.score !== null
          ? `${overview.interviewReadiness.score}/100 (${overview.interviewReadiness.level})`
          : 'Not started',
      ],
      [
        'Roadmap & Study Plan',
        `Roadmap: ${overview.roadmapCompletionPct !== null ? `${overview.roadmapCompletionPct}%` : 'Not started'} | Plan: ${overview.studyPlanCompletionPct !== null ? `${overview.studyPlanCompletionPct}%` : 'Not created'}`,
        'Jobs Pipeline',
        `${overview.savedJobsCount} saved · ${overview.activeApplicationsCount} active (${overview.totalApplicationsCount} total)`,
      ],
    ],
    columnStyles: {
      0: { cellWidth: 38, fontStyle: 'bold', fillColor: COLORS.slate50 },
      1: { cellWidth: 53 },
      2: { cellWidth: 40, fontStyle: 'bold', fillColor: COLORS.slate50 },
      3: { cellWidth: 51 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('1. Cross-Module Weighted Diagnostic Breakdown', PAGE_MARGIN_X, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.indigo700,
      textColor: COLORS.white,
      fontStyle: 'bold',
    },
    head: [['Module Dimension', 'Weight', 'Score', 'Status', 'Verified Evidence']],
    body: overview.readinessReport.dimensions.map((d) => [
      pdfSafeText(d.label),
      `${d.weightPct}%`,
      d.score !== null ? `${d.score}/100` : 'Unavailable',
      d.status.replace(/_/g, ' ').toUpperCase(),
      pdfSafeText(d.evidenceHeadline),
    ]),
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;
  if (y > 225) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('2. Priority Recommendations & Study Alignment', PAGE_MARGIN_X, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.slate900,
      textColor: COLORS.white,
      fontStyle: 'bold',
    },
    head: [['Priority', 'Recommended Action', 'Rationale']],
    body: overview.recommendedNextActions.map((a) => [
      a.priority,
      pdfSafeText(a.title),
      pdfSafeText(a.reason),
    ]),
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;
  if (latestStudyPlan) {
    autoTable(doc, {
      startY: y,
      margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.2,
        textColor: COLORS.slate900,
        lineColor: COLORS.slate200,
      },
      body: [
        [
          'Active AI Study Plan',
          pdfSafeText(`${latestStudyPlan.title} (${latestStudyPlan.durationDays}d · ${latestStudyPlan.dailyAvailableHours}h/day)`),
        ],
        [
          'AI Career Intelligence',
          pdfSafeText(
            aiInsights?.executiveBrief || overview.placementReadiness.summary,
          ),
        ],
      ],
      columnStyles: {
        0: { cellWidth: 42, fontStyle: 'bold', fillColor: COLORS.slate50 },
        1: { cellWidth: CONTENT_WIDTH - 42 },
      },
    });
    y = (doc.lastAutoTable?.finalY ?? y) + 8;
  }

  if (y > 255) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.slate600);
  doc.text(
    doc.splitTextToSize(
      pdfSafeText(
        `${PLACEMENT_READINESS_ADVISORY_NOTICE} Scores represent preparation readiness diagnostic estimates and are NOT a probability of employment or campus selection.`,
      ),
      CONTENT_WIDTH,
    ),
    PAGE_MARGIN_X,
    y,
  );

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.slate500);
    doc.text(`${reportTitle}  |  Generated ${generatedDate}`, PAGE_MARGIN_X, 290);
    doc.text(`Page ${i} of ${totalPages}`, PAGE_WIDTH - PAGE_MARGIN_X, 290, {
      align: 'right',
    });
  }

  return doc;
}

export function downloadCombinedStudentPerformancePdf(
  input: CombinedStudentPerformancePdfInput,
): string {
  const doc = createCombinedStudentPerformancePdfDocument(input);
  const fileName = buildPdfFileName(
    'combined-student-performance',
    input.overview.targetCareerRole,
  );
  doc.save(fileName);
  return fileName;
}

export interface CodingPerformancePdfInput {
  studentName: string;
  studentEmail?: string;
  institution?: string;
  targetRole: string;
  metrics: CodingDashboardMetrics;
  submissions: CodingSubmissionRecord[];
}

export function createCodingPerformancePdfDocument(
  input: CodingPerformancePdfInput,
): JsPdfWithAutoTable {
  const doc = createDocument();
  const { metrics, submissions } = input;
  const studentName = pdfSafeText(input.studentName || 'Authenticated Student');
  const targetRole = pdfSafeText(input.targetRole || 'Software Engineer');
  const generatedDate = formatGenerationDate();
  const reportTitle = `Coding Interview & Practice Report - ${targetRole}`;

  doc.setFillColor(...COLORS.slate900);
  doc.rect(0, 0, PAGE_WIDTH, 38, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.indigo100);
  doc.text('TALENTIQ AI  |  CODING INTERVIEW & SANDBOX PERFORMANCE DOSSIER', PAGE_MARGIN_X, 13);

  doc.setFontSize(16.5);
  doc.setTextColor(...COLORS.white);
  doc.text('Coding Interview & Practice Report', PAGE_MARGIN_X, 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.slate200);
  doc.text(
    `Student: ${studentName}  |  Target: ${targetRole}  |  Generated: ${generatedDate}`,
    PAGE_MARGIN_X,
    31,
  );

  let y = 46;
  const prefLangLabel = metrics.preferredLanguage
    ? CODING_LANGUAGE_LABELS[metrics.preferredLanguage as CodingLanguage]
    : 'Not established';

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.4,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    body: [
      [
        'Problems Solved / Attempted',
        `${metrics.problemsSolved} / ${metrics.totalAttempted} (Pool: ${metrics.totalProblemsAvailable})`,
        'Acceptance Rate',
        metrics.totalSubmissions > 0
          ? `${metrics.acceptanceRate}% (${metrics.successfulSubmissions}/${metrics.totalSubmissions})`
          : 'No submissions yet',
      ],
      [
        'Practice Streak',
        `${metrics.currentStreakDays} day(s) current (Longest: ${metrics.longestStreakDays} day(s))`,
        'Preferred Language',
        pdfSafeText(prefLangLabel),
      ],
      [
        'Avg Attempts / Solved',
        metrics.avgAttemptsPerSolved !== null ? String(metrics.avgAttemptsPerSolved) : 'N/A',
        'Timed Coding Exams',
        metrics.completedExamsCount > 0
          ? `${metrics.completedExamsCount} completed (Avg: ${metrics.averageExamScorePct ?? 0}%)`
          : 'None completed yet',
      ],
    ],
    columnStyles: {
      0: { cellWidth: 42, fontStyle: 'bold', fillColor: COLORS.slate50 },
      1: { cellWidth: 49 },
      2: { cellWidth: 38, fontStyle: 'bold', fillColor: COLORS.slate50 },
      3: { cellWidth: 53 },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('1. Difficulty & Curriculum Track Mastery', PAGE_MARGIN_X, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.indigo700,
      textColor: COLORS.white,
      fontStyle: 'bold',
    },
    head: [['Category / Track', 'Available', 'Attempted', 'Solved', 'Completion']],
    body: [
      ...metrics.difficultyProgress.map((d) => [
        `Difficulty: ${d.difficulty}`,
        String(d.availableCount),
        String(d.attemptedCount),
        String(d.solvedCount),
        `${d.completionPct}%`,
      ]),
      ...metrics.topicGroupProgress.map((tg) => [
        pdfSafeText(tg.topicGroup),
        String(tg.availableCount),
        String(tg.attemptedCount),
        String(tg.solvedCount),
        `${tg.completionPct}%`,
      ]),
    ],
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;
  if (y > 220) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.slate900);
  doc.text('2. Recent Deterministic Sandbox Submissions', PAGE_MARGIN_X, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: PAGE_MARGIN_X, right: PAGE_MARGIN_X },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: 2,
      textColor: COLORS.slate900,
      lineColor: COLORS.slate200,
    },
    headStyles: {
      fillColor: COLORS.slate900,
      textColor: COLORS.white,
      fontStyle: 'bold',
    },
    head: [['Problem', 'Difficulty', 'Language', 'Verdict', 'Tests', 'Runtime', 'AI Review Complexity']],
    body:
      submissions.length > 0
        ? submissions.slice(0, 15).map((s) => [
            pdfSafeText(s.problemTitle),
            s.difficulty,
            s.language.toUpperCase(),
            pdfSafeText(s.status),
            `${s.passedTests}/${s.totalTests}`,
            `${s.executionTimeMs}ms`,
            s.aiReview
              ? pdfSafeText(`${s.aiReview.estimatedTimeComplexity} / ${s.aiReview.estimatedSpaceComplexity}`)
              : 'Not reviewed',
          ])
        : [['No coding submissions saved yet', '-', '-', '-', '-', '-', '-']],
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 8;
  if (y > 255) {
    doc.addPage();
    y = TOP_CONTENT_Y;
  }

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.slate600);
  doc.text(
    doc.splitTextToSize(pdfSafeText(CODING_AI_ADVISORY_NOTICE), CONTENT_WIDTH),
    PAGE_MARGIN_X,
    y,
  );

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.slate500);
    doc.text(`${reportTitle}  |  Generated ${generatedDate}`, PAGE_MARGIN_X, 290);
    doc.text(`Page ${i} of ${totalPages}`, PAGE_WIDTH - PAGE_MARGIN_X, 290, {
      align: 'right',
    });
  }

  return doc;
}

export function downloadCodingPerformancePdf(
  input: CodingPerformancePdfInput,
): string {
  const doc = createCodingPerformancePdfDocument(input);
  const fileName = buildPdfFileName('coding-practice-report', input.targetRole);
  doc.save(fileName);
  return fileName;
}




