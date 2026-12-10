import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_RESUME_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_RESUME_TEXT_LENGTH = 40000;

export interface ExtractedPdfResult {
  text: string;
  pageCount: number;
  wasTruncated: boolean;
}

export function validatePdfFile(file: File): string | null {
  const isPdfMime = file.type === 'application/pdf';
  const hasPdfExtension = file.name.toLowerCase().endsWith('.pdf');

  if (!isPdfMime && !hasPdfExtension) {
    return 'Only PDF files (.pdf) are supported.';
  }

  if (file.size === 0) {
    return 'The selected PDF file is empty.';
  }

  if (file.size > MAX_RESUME_FILE_SIZE_BYTES) {
    return 'File size exceeds the 5 MB maximum limit.';
  }

  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function extractTextFromPdf(file: File): Promise<ExtractedPdfResult> {
  const validationError = validatePdfFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const arrayBuffer = await file.arrayBuffer();
  let pdfDoc: pdfjsLib.PDFDocumentProxy;

  try {
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    pdfDoc = await loadingTask.promise;
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('password')) {
      throw new Error(
        'This PDF is password-protected. Please upload an unlocked, text-based PDF resume.',
      );
    }
    throw new Error(
      'Unable to read this PDF file. Please verify that it is a valid, uncorrupted PDF document.',
    );
  }

  const pageTexts: string[] = [];

  for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
    const page = await pdfDoc.getPage(pageNumber);
    const content = await page.getTextContent();

    let lastY: number | null = null;
    const lines: string[] = [];
    let currentLine = '';

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const textItem = item as { str: string; transform?: number[] };
      const y = Array.isArray(textItem.transform) ? textItem.transform[5] : null;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = textItem.str;
      } else {
        currentLine = currentLine
          ? `${currentLine}${currentLine.endsWith(' ') || textItem.str.startsWith(' ') ? '' : ' '}${textItem.str}`
          : textItem.str;
      }

      if (y !== null) {
        lastY = y;
      }
    }

    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }

    if (lines.length > 0) {
      pageTexts.push(lines.join('\n'));
    }
  }

  const combinedText = pageTexts.join('\n\n').trim();
  const alphanumericCount = combinedText.replace(/[^a-zA-Z0-9]/g, '').length;

  if (alphanumericCount < 60) {
    throw new Error(
      'No readable text could be extracted from this PDF. It appears to be a scanned or image-only PDF. Please export a text-based PDF from Google Docs, Microsoft Word, or LaTeX and try again.',
    );
  }

  const wasTruncated = combinedText.length > MAX_RESUME_TEXT_LENGTH;
  const text = wasTruncated
    ? combinedText.slice(0, MAX_RESUME_TEXT_LENGTH).trim()
    : combinedText;

  return {
    text,
    pageCount: pdfDoc.numPages,
    wasTruncated,
  };
}
