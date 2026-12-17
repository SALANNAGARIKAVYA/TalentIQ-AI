import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { ResumeUploadCard } from '../../components/resume/ResumeUploadCard';
import { TargetRoleSelector } from '../../components/resume/TargetRoleSelector';
import { AnalysisReportView } from '../../components/resume/AnalysisReportView';
import { AnalysisHistorySection } from '../../components/resume/AnalysisHistorySection';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { mapFirebaseError } from '../../firebase';
import { resumeService } from '../../services/resumeService';
import {
  ResumeAnalysisRecord,
  ResumeAnalysisResult,
  TargetJobRole,
} from '../../types';
import { extractTextFromPdf } from '../../utils/pdfExtractor';
import { downloadResumeAnalysisPdf } from '../../services/pdfReportService';

interface ActiveReportState {
  analysisId?: string;
  fileName: string;
  targetRole: string;
  analysis: ResumeAnalysisResult;
  createdAtLabel?: string;
}

function mergeHistoryRecords(
  incoming: ResumeAnalysisRecord[],
  existing: ResumeAnalysisRecord[],
): ResumeAnalysisRecord[] {
  const byId = new Map<string, ResumeAnalysisRecord>();
  for (const item of existing) {
    byId.set(item.analysisId, item);
  }
  for (const item of incoming) {
    byId.set(item.analysisId, item);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const aTime = a.createdAt ? a.createdAt.toMillis() : 0;
    const bTime = b.createdAt ? b.createdAt.toMillis() : 0;
    return bTime - aTime;
  });
}

function formatCreatedAtLabel(createdAt: ResumeAnalysisRecord['createdAt']): string {
  return createdAt
    ? createdAt.toDate().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : 'Saved Report';
}

export function ResumeAnalyzerPage() {
  useDocumentTitle('AI Resume Analyzer — TalentIQ AI');
  const { userProfile, firebaseUser } = useAuth();

  const [file, setFile] = useState<File | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [pageCount, setPageCount] = useState(0);
  const [wasTruncated, setWasTruncated] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionError, setExtractionError] = useState<string | null>(null);

  const [targetRole, setTargetRole] = useState<TargetJobRole>('Software Developer');
  const [customRoleTitle, setCustomRoleTitle] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [consentConfirmed, setConsentConfirmed] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [saveWarning, setSaveWarning] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<ActiveReportState | null>(null);

  const [history, setHistory] = useState<ResumeAnalysisRecord[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const isAnalyzingRef = useRef(false);
  const historyLoadSeqRef = useRef(0);

  const uid = userProfile?.uid || firebaseUser?.uid || '';
  const studentName =
    userProfile?.fullName || firebaseUser?.displayName || 'Authenticated Student';

  const loadHistory = useCallback(async () => {
    const seq = ++historyLoadSeqRef.current;
    if (!uid) {
      setHistory([]);
      setActiveReport(null);
      setHistoryError(null);
      setIsHistoryLoading(false);
      return;
    }

    setIsHistoryLoading(true);
    setHistoryError(null);
    try {
      const items = await resumeService.getResumeAnalysisHistory(uid);
      if (historyLoadSeqRef.current !== seq) {
        return;
      }
      setHistory((prev) => mergeHistoryRecords(items, prev.filter((p) => p.uid === uid)));
    } catch (error) {
      if (historyLoadSeqRef.current !== seq) {
        return;
      }
      setHistoryError(mapFirebaseError(error));
    } finally {
      if (historyLoadSeqRef.current === seq) {
        setIsHistoryLoading(false);
      }
    }
  }, [uid]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleFileSelected = async (selectedFile: File) => {
    setFile(selectedFile);
    setExtractedText('');
    setPageCount(0);
    setWasTruncated(false);
    setExtractionError(null);
    setAnalysisError(null);
    setIsExtracting(true);

    try {
      const extracted = await extractTextFromPdf(selectedFile);
      setExtractedText(extracted.text);
      setPageCount(extracted.pageCount);
      setWasTruncated(extracted.wasTruncated);
    } catch (error) {
      setExtractionError(
        error instanceof Error
          ? error.message
          : 'Unable to extract text from the selected PDF.',
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleRemoveFile = () => {
    setFile(null);
    setExtractedText('');
    setPageCount(0);
    setWasTruncated(false);
    setExtractionError(null);
    setAnalysisError(null);
  };

  const isCustomRoleValid =
    targetRole !== 'Custom Job Role' || customRoleTitle.trim().length >= 2;

  const canAnalyze =
    Boolean(file) &&
    extractedText.length >= 80 &&
    !isExtracting &&
    !extractionError &&
    isCustomRoleValid &&
    consentConfirmed;

  const handleAnalyze = async () => {
    if (!file || !uid || isAnalyzingRef.current) return;

    setAnalysisError(null);
    setSaveWarning(null);

    if (targetRole === 'Custom Job Role' && customRoleTitle.trim().length < 2) {
      setAnalysisError('Enter a custom job role title (at least 2 characters).');
      return;
    }

    if (!consentConfirmed) {
      setAnalysisError(
        'Please confirm the privacy notice before sending resume text for analysis.',
      );
      return;
    }

    isAnalyzingRef.current = true;
    setIsAnalyzing(true);
    const idempotencyKey = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    try {
      const response = await resumeService.analyzeResumeWithAI({
        resumeText: extractedText,
        targetRole,
        customRoleTitle: customRoleTitle.trim(),
        jobDescription: jobDescription.trim(),
        consentConfirmed,
      });

      let savedRecord: ResumeAnalysisRecord | null = null;
      try {
        savedRecord = await resumeService.saveResumeAnalysis(uid, {
          fileName: file.name,
          targetRole: response.targetRole,
          results: response.analysis,
          idempotencyKey,
        });
        historyLoadSeqRef.current += 1;
        setHistory((prev) => mergeHistoryRecords([savedRecord!], prev));
      } catch (saveErr) {
        setSaveWarning(
          `Analysis completed, but saving to Firestore history failed (${mapFirebaseError(saveErr)}). Make sure the updated Firestore security rules for users/{uid}/resumeAnalyses are published.`,
        );
      }

      setActiveReport({
        analysisId: savedRecord?.analysisId,
        fileName: file.name,
        targetRole: response.targetRole,
        analysis: response.analysis,
        createdAtLabel: savedRecord?.createdAt
          ? formatCreatedAtLabel(savedRecord.createdAt)
          : 'Just now',
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      setAnalysisError(
        error instanceof Error
          ? error.message
          : 'Unable to complete resume analysis right now.',
      );
    } finally {
      isAnalyzingRef.current = false;
      setIsAnalyzing(false);
    }
  };

  const handleAnalyzeAnother = () => {
    setActiveReport(null);
    setAnalysisError(null);
    setSaveWarning(null);
    handleRemoveFile();
    setConsentConfirmed(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectHistoryReport = (record: ResumeAnalysisRecord) => {
    setAnalysisError(null);
    setSaveWarning(null);
    setActiveReport({
      analysisId: record.analysisId,
      fileName: record.fileName,
      targetRole: record.targetRole,
      analysis: record.results,
      createdAtLabel: formatCreatedAtLabel(record.createdAt),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteHistoryReport = async (analysisId: string) => {
    if (!uid) return;
    try {
      await resumeService.deleteResumeAnalysis(uid, analysisId);
      setHistory((prev) => prev.filter((item) => item.analysisId !== analysisId));
      if (activeReport?.analysisId === analysisId) {
        setActiveReport(null);
      }
    } catch (error) {
      setHistoryError(mapFirebaseError(error));
    }
  };

  return (
    <DashboardLayout
      pageTitle="AI Resume Analyzer"
      breadcrumb="Student Workspace / Resume Analyzer"
    >
      <div className="space-y-8">
        {activeReport ? (
          <AnalysisReportView
            fileName={activeReport.fileName}
            targetRole={activeReport.targetRole}
            analysis={activeReport.analysis}
            createdAtLabel={activeReport.createdAtLabel}
            saveWarning={saveWarning}
            onAnalyzeAnother={handleAnalyzeAnother}
            onDownloadPdf={() => {
              downloadResumeAnalysisPdf({
                studentName,
                fileName: activeReport.fileName,
                targetRole: activeReport.targetRole,
                analysisDateLabel: activeReport.createdAtLabel,
                analysis: activeReport.analysis,
              });
            }}
          />
        ) : (
          <div className="space-y-6">
            <ResumeUploadCard
              file={file}
              extractedText={extractedText}
              pageCount={pageCount}
              wasTruncated={wasTruncated}
              isExtracting={isExtracting}
              extractionError={extractionError}
              disabled={isAnalyzing}
              onFileSelected={handleFileSelected}
              onRemoveFile={handleRemoveFile}
            />

            <TargetRoleSelector
              targetRole={targetRole}
              customRoleTitle={customRoleTitle}
              jobDescription={jobDescription}
              consentConfirmed={consentConfirmed}
              canAnalyze={canAnalyze}
              isAnalyzing={isAnalyzing}
              onTargetRoleChange={setTargetRole}
              onCustomRoleChange={setCustomRoleTitle}
              onJobDescriptionChange={setJobDescription}
              onConsentChange={setConsentConfirmed}
              onAnalyze={() => void handleAnalyze()}
            />

            {isAnalyzing && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-5 flex items-center gap-4">
                <div className="h-5 w-5 rounded-full border-2 border-indigo-700 border-t-transparent animate-spin shrink-0" />
                <div>
                  <p className="font-display text-sm font-semibold text-indigo-950">
                    Analyzing resume against {targetRole === 'Custom Job Role' ? customRoleTitle : targetRole}
                  </p>
                  <p className="text-xs text-slate-700 mt-0.5">
                    Evaluating structure, skill coverage, and project depth using TalentIQ AI rubric...
                  </p>
                </div>
              </div>
            )}

            {analysisError && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
              >
                <AlertCircle
                  className="h-4 w-4 text-red-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="leading-relaxed">{analysisError}</p>
              </div>
            )}
          </div>
        )}

        <AnalysisHistorySection
          history={history}
          isLoading={isHistoryLoading}
          error={historyError}
          selectedAnalysisId={activeReport?.analysisId}
          onSelectReport={handleSelectHistoryReport}
          onDownloadReport={(record) => {
            const analysisDateLabel = record.createdAt
              ? record.createdAt.toDate().toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })
              : 'Saved Report';
            downloadResumeAnalysisPdf({
              studentName,
              fileName: record.fileName,
              targetRole: record.targetRole,
              analysisDateLabel,
              analysis: record.results,
            });
          }}
          onDeleteReport={(id) => void handleDeleteHistoryReport(id)}
          onRetryLoad={() => void loadHistory()}
        />
      </div>
    </DashboardLayout>
  );
}
