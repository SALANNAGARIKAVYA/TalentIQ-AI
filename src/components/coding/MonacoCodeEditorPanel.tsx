import { useEffect, useRef, useState } from 'react';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import {
  Check,
  Copy,
  Maximize2,
  Minimize2,
  RotateCcw,
  Sparkles,
  Undo2,
  Redo2,
} from 'lucide-react';
import {
  CODING_LANGUAGE_LABELS,
  type CodingLanguage,
  type ExecutionProviderStatus,
} from '../../schemas/codingSchema';

let monacoConfigured = false;
function ensureMonacoConfigured() {
  if (monacoConfigured) return;
  try {
    loader.config({ monaco });
    monacoConfigured = true;
  } catch {
    // Non-browser test environments ignore Monaco worker setup cleanly
  }
}

const MONACO_LANGUAGE_MAP: Record<CodingLanguage, string> = {
  python: 'python',
  javascript: 'javascript',
  c: 'c',
  cpp: 'cpp',
  java: 'java',
  sql: 'sql',
};

interface MonacoCodeEditorPanelProps {
  language: CodingLanguage;
  supportedLanguages: CodingLanguage[];
  code: string;
  onChangeCode: (next: string) => void;
  onChangeLanguage: (nextLang: CodingLanguage) => void;
  onResetStarterCode: () => void;
  onRunShortcut: () => void;
  onSubmitShortcut: () => void;
  executionStatus: ExecutionProviderStatus | null;
  draftSavedAtMs: number | null;
  isSavingDraft: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  readOnly?: boolean;
}

export function MonacoCodeEditorPanel({
  language,
  supportedLanguages,
  code,
  onChangeCode,
  onChangeLanguage,
  onResetStarterCode,
  onRunShortcut,
  onSubmitShortcut,
  executionStatus,
  draftSavedAtMs,
  isSavingDraft,
  isFullscreen,
  onToggleFullscreen,
  readOnly = false,
}: MonacoCodeEditorPanelProps) {
  ensureMonacoConfigured();

  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const runCallbackRef = useRef(onRunShortcut);
  const submitCallbackRef = useRef(onSubmitShortcut);
  runCallbackRef.current = onRunShortcut;
  submitCallbackRef.current = onSubmitShortcut;

  const [theme, setTheme] = useState<'vs-dark' | 'light'>('vs-dark');
  const [fontSize, setFontSize] = useState<number>(14);
  const [copied, setCopied] = useState(false);
  const [monacoReady, setMonacoReady] = useState(false);
  const isJsdomEnv =
    typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);

  useEffect(() => {
    if (!isFullscreen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onToggleFullscreen();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isFullscreen, onToggleFullscreen]);

  const handleMount: OnMount = (editor, monacoInstance) => {
    editorRef.current = editor;
    setMonacoReady(true);

    editor.addCommand(
      monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.Enter,
      () => {
        runCallbackRef.current();
      },
    );
    editor.addCommand(
      monacoInstance.KeyMod.CtrlCmd |
        monacoInstance.KeyMod.Shift |
        monacoInstance.KeyCode.Enter,
      () => {
        submitCallbackRef.current();
      },
    );
  };

  const handleUndo = () => {
    editorRef.current?.trigger('toolbar', 'undo', null);
  };

  const handleRedo = () => {
    editorRef.current?.trigger('toolbar', 'redo', null);
  };

  const handleFormat = () => {
    editorRef.current?.getAction('editor.action.formatDocument')?.run();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const lineCount = Math.max(1, code.split('\n').length);

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Editor Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="coding-language-select" className="sr-only">
            Programming Language
          </label>
          <select
            id="coding-language-select"
            value={language}
            disabled={readOnly}
            onChange={(e) => onChangeLanguage(e.target.value as CodingLanguage)}
            className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none"
          >
            {supportedLanguages.map((lang) => {
              const langMeta = executionStatus?.languages[lang];
              const unavailable = langMeta && !langMeta.available;
              return (
                <option key={lang} value={lang}>
                  {CODING_LANGUAGE_LABELS[lang]}
                  {unavailable ? ' (Unavailable)' : ''}
                </option>
              );
            })}
          </select>

          <label htmlFor="coding-fontsize-select" className="sr-only">
            Editor Font Size
          </label>
          <select
            id="coding-fontsize-select"
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
            className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-mono text-slate-700 focus:border-indigo-600 focus:outline-none"
          >
            {[12, 13, 14, 16, 18, 20].map((sz) => (
              <option key={sz} value={sz}>
                {sz}px
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              setTheme((prev) => (prev === 'vs-dark' ? 'light' : 'vs-dark'))
            }
            className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            {theme === 'vs-dark' ? 'Dark Editor' : 'Light Editor'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="hidden sm:inline text-[11px] text-slate-500 mr-1 tabular-nums">
            {isSavingDraft
              ? 'Saving draft...'
              : draftSavedAtMs
                ? `Saved ${new Date(draftSavedAtMs).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : 'Auto-draft ready'}
          </span>

          <button
            type="button"
            onClick={handleUndo}
            disabled={!monacoReady || readOnly}
            title="Undo"
            aria-label="Undo"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleRedo}
            disabled={!monacoReady || readOnly}
            title="Redo"
            aria-label="Redo"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleFormat}
            disabled={!monacoReady || readOnly}
            title="Format Code"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden md:inline">Format</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            title="Copy Code"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden md:inline">{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={onResetStarterCode}
            disabled={readOnly}
            title="Reset to starter code"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden md:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen'}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Language unavailability notice if applicable */}
      {executionStatus && !executionStatus.languages[language]?.available && (
        <div className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {executionStatus.languages[language]?.reason ||
            `${CODING_LANGUAGE_LABELS[language]} runtime is unavailable on this container unless configured with an external Judge0/Piston execution endpoint or local JDK.`}
        </div>
      )}

      {/* Editor Surface */}
      <div
        className={`relative w-full ${isFullscreen ? 'h-[58vh]' : 'h-[360px] sm:h-[400px]'} ${
          theme === 'vs-dark' ? 'bg-slate-950' : 'bg-white'
        }`}
      >
        {isJsdomEnv ? (
          <textarea
            aria-label="Code Editor"
            value={code}
            readOnly={readOnly}
            onChange={(e) => onChangeCode(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'Enter') {
                e.preventDefault();
                onSubmitShortcut();
              } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                onRunShortcut();
              }
            }}
            spellCheck={false}
            style={{ fontSize: `${fontSize}px` }}
            className={`h-full w-full resize-none p-4 font-mono leading-relaxed focus:outline-none ${
              theme === 'vs-dark'
                ? 'bg-slate-950 text-slate-100'
                : 'bg-white text-slate-900'
            }`}
          />
        ) : (
          <Editor
            height="100%"
            language={MONACO_LANGUAGE_MAP[language]}
            theme={theme}
            value={code}
            onChange={(val) => onChangeCode(val ?? '')}
            onMount={handleMount}
            loading={
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Initializing Monaco code editor...
              </div>
            }
            options={{
              readOnly,
              fontSize,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: language === 'python' || language === 'sql' ? 4 : 2,
              wordWrap: 'on',
              suggestOnTriggerCharacters: true,
              quickSuggestions: true,
              padding: { top: 12, bottom: 12 },
            }}
          />
        )}
      </div>

      {/* Footer shortcut bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
        <span>
          Shortcuts: <kbd className="font-mono font-semibold text-slate-700">Ctrl/Cmd+Enter</kbd> Run &middot;{' '}
          <kbd className="font-mono font-semibold text-slate-700">Ctrl/Cmd+Shift+Enter</kbd> Submit
        </span>
        <span className="font-mono tabular-nums">
          {lineCount} line{lineCount === 1 ? '' : 's'} &middot; {code.length} chars
        </span>
      </div>
    </div>
  );
}
