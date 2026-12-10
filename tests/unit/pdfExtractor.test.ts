// @vitest-environment node
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const pdfJsTestHooks = vi.hoisted(() => ({
  forcePasswordError: false,
}));

vi.mock('pdfjs-dist', async () => {
  const legacy = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const req = createRequire(import.meta.url);
  const legacyWorkerHref = pathToFileURL(
    req.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs'),
  ).href;

  return {
    ...legacy,
    getDocument: (src: Parameters<typeof legacy.getDocument>[0]) => {
      if (pdfJsTestHooks.forcePasswordError) {
        return {
          promise: Promise.reject(new Error('PasswordException: No password given')),
        };
      }
      legacy.GlobalWorkerOptions.workerSrc = legacyWorkerHref;
      const normalizedSrc =
        src && typeof src === 'object' && 'data' in src && src.data instanceof ArrayBuffer
          ? { ...src, data: new Uint8Array(src.data) }
          : src;
      return legacy.getDocument(normalizedSrc);
    },
  };
});

import {
  MAX_RESUME_TEXT_LENGTH,
  extractTextFromPdf,
  formatFileSize,
  validatePdfFile,
} from '../../src/utils/pdfExtractor';
import {
  UNICODE_RESUME_TEXT,
  VALID_MULTI_PAGE_RESUME_TEXT,
  VALID_SINGLE_PAGE_RESUME_TEXT,
  buildLongResumeText,
  createBlankScannedPdfFile,
  createCorruptedPdfFile,
  createEmptyPdfFile,
  createEncryptedMarkerPdfFile,
  createOversizedPdfFile,
  createSyntheticPdfFile,
  createUnsupportedDocxFile,
} from '../fixtures/syntheticResumeFixtures';

describe('PDF Validation & Text Extraction (AI Resume Analyzer)', () => {
  it('validates and extracts readable text from a valid 1-page synthetic PDF', async () => {
    const file = createSyntheticPdfFile({
      fileName: 'valid-one-page.pdf',
      pages: [VALID_SINGLE_PAGE_RESUME_TEXT],
    });

    expect(validatePdfFile(file)).toBeNull();
    const result = await extractTextFromPdf(file);

    expect(result.pageCount).toBe(1);
    expect(result.wasTruncated).toBe(false);
    expect(result.text).toContain('Cloud Task Orchestrator');
    expect(result.text).toContain('TypeScript');
  });

  it('extracts text across multiple pages from a multi-page synthetic PDF', async () => {
    const sections = VALID_MULTI_PAGE_RESUME_TEXT.split(
      'Additional Projects & Architecture Experience:',
    );
    const file = createSyntheticPdfFile({
      fileName: 'valid-two-page.pdf',
      pages: [
        sections[0],
        `Additional Projects & Architecture Experience:${sections[1]}`,
      ],
    });

    const result = await extractTextFromPdf(file);
    expect(result.pageCount).toBe(2);
    expect(result.text).toContain('Cloud Task Orchestrator');
    expect(result.text).toContain('Distributed Cache Simulation');
  });

  it('rejects empty 0-byte PDF files before invoking PDF parser', async () => {
    const emptyFile = createEmptyPdfFile();
    expect(validatePdfFile(emptyFile)).toBe('The selected PDF file is empty.');
    await expect(extractTextFromPdf(emptyFile)).rejects.toThrow(
      'The selected PDF file is empty.',
    );
  });

  it('rejects scanned / image-only PDFs with insufficient extractable text (<60 alnum chars)', async () => {
    const scannedPdf = createBlankScannedPdfFile();
    await expect(extractTextFromPdf(scannedPdf)).rejects.toThrow(
      /scanned or image-only PDF/i,
    );
  });

  it('rejects corrupted PDF byte streams with a user-friendly error', async () => {
    const corruptedPdf = createCorruptedPdfFile();
    await expect(extractTextFromPdf(corruptedPdf)).rejects.toThrow(
      /valid, uncorrupted PDF document/i,
    );
  });

  it('rejects password-protected PDFs cleanly', async () => {
    const encryptedFile = createEncryptedMarkerPdfFile();
    pdfJsTestHooks.forcePasswordError = true;
    try {
      await expect(extractTextFromPdf(encryptedFile)).rejects.toThrow(
        /password-protected/i,
      );
    } finally {
      pdfJsTestHooks.forcePasswordError = false;
    }
  });

  it('rejects unsupported non-PDF file types (.docx, .txt)', async () => {
    const docx = createUnsupportedDocxFile();
    const txt = new File(['plain text resume'], 'resume.txt', { type: 'text/plain' });

    expect(validatePdfFile(docx)).toBe('Only PDF files (.pdf) are supported.');
    expect(validatePdfFile(txt)).toBe('Only PDF files (.pdf) are supported.');
    await expect(extractTextFromPdf(docx)).rejects.toThrow('Only PDF files (.pdf) are supported.');
  });

  it('rejects oversized PDF files exceeding the 5 MB limit', async () => {
    const oversized = createOversizedPdfFile();
    expect(validatePdfFile(oversized)).toBe('File size exceeds the 5 MB maximum limit.');
    await expect(extractTextFromPdf(oversized)).rejects.toThrow(
      'File size exceeds the 5 MB maximum limit.',
    );
  });

  it('handles resumes containing Unicode characters cleanly', async () => {
    const unicodePdf = createSyntheticPdfFile({
      fileName: 'unicode-resume.pdf',
      pages: [UNICODE_RESUME_TEXT],
    });

    const result = await extractTextFromPdf(unicodePdf);
    expect(result.pageCount).toBe(1);
    expect(result.text).toContain('TypeScript');
    expect(result.text).toContain('Multilingual Document Indexer');
  });

  it('truncates extracted resume text exceeding 40,000 characters and flags wasTruncated', async () => {
    const longResume = buildLongResumeText(45_000);
    const lines = longResume.match(/.{1,90}/g) ?? [longResume];
    const pages: string[] = [];
    for (let i = 0; i < lines.length; i += 45) {
      pages.push(lines.slice(i, i + 45).join('\n'));
    }

    const longPdf = createSyntheticPdfFile({
      fileName: 'long-resume-45k.pdf',
      pages,
    });

    const result = await extractTextFromPdf(longPdf);
    expect(result.wasTruncated).toBe(true);
    expect(result.text.length).toBeLessThanOrEqual(MAX_RESUME_TEXT_LENGTH);
  });

  it('formats file sizes accurately across bytes, KB, and MB', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.50 MB');
  });
});
