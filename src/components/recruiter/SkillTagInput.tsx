import { KeyboardEvent, useId, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { containsUnsafeMarkup, sanitizePlainText } from '../../schemas/jobSchema';
import { cn } from '../../utils/cn';
import { normalizeSkillName } from '../../utils/skillCoverage';

interface SkillTagInputProps {
  label: string;
  values: string[];
  onChange: (nextValues: string[]) => void;
  placeholder?: string;
  helperText?: string;
  error?: string;
  maxItems?: number;
  maxLength?: number;
  required?: boolean;
  suggestions?: readonly string[];
  excludedKeys?: readonly string[];
  dedupeMode?: 'skill' | 'case-insensitive';
}

export function SkillTagInput({
  label,
  values,
  onChange,
  placeholder = 'Type an entry and press Enter',
  helperText,
  error,
  maxItems = 30,
  maxLength = 60,
  required = false,
  suggestions = [],
  excludedKeys = [],
  dedupeMode = 'skill',
}: SkillTagInputProps) {
  const inputId = useId();
  const [draftValue, setDraftValue] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const normalizeKey = (val: string) =>
    dedupeMode === 'skill'
      ? normalizeSkillName(val)
      : val.trim().toLowerCase().replace(/\s+/g, ' ');

  const commitTags = (rawInput: string) => {
    const segments = rawInput
      .split(',')
      .map((s) => sanitizePlainText(s).replace(/\s+/g, ' '))
      .filter(Boolean);

    if (segments.length === 0) {
      setDraftValue('');
      return;
    }

    const existingKeys = new Set(values.map(normalizeKey));
    const blockedKeys = new Set(excludedKeys.map(normalizeKey));
    const additions: string[] = [];
    let rejectedReason: string | null = null;

    for (const seg of segments) {
      if (containsUnsafeMarkup(seg)) {
        rejectedReason = 'Entries cannot contain HTML or script patterns.';
        continue;
      }
      const bounded = seg.slice(0, maxLength);
      const key = normalizeKey(bounded);
      if (!key) continue;

      if (blockedKeys.has(key)) {
        rejectedReason = `"${bounded}" is already listed under Required Technical Skills.`;
        continue;
      }
      if (existingKeys.has(key)) {
        rejectedReason = `"${bounded}" is already added.`;
        continue;
      }
      if (values.length + additions.length >= maxItems) {
        rejectedReason = `Maximum of ${maxItems} entries allowed.`;
        break;
      }
      existingKeys.add(key);
      additions.push(bounded);
    }

    setLocalError(rejectedReason);
    if (additions.length > 0) {
      onChange([...values, ...additions]);
    }
    setDraftValue('');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commitTags(draftValue);
      return;
    }

    if (e.key === 'Backspace' && draftValue === '' && values.length > 0) {
      e.preventDefault();
      onChange(values.slice(0, -1));
      setLocalError(null);
    }
  };

  const removeAtIndex = (indexToRemove: number) => {
    onChange(values.filter((_, idx) => idx !== indexToRemove));
    setLocalError(null);
  };

  const existingKeySet = new Set(values.map(normalizeKey));
  const excludedKeySet = new Set(excludedKeys.map(normalizeKey));
  const availableSuggestions = suggestions.filter((s) => {
    const key = normalizeKey(s);
    return !existingKeySet.has(key) && !excludedKeySet.has(key);
  });

  const displayError = error || localError;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-slate-900"
        >
          {label}{' '}
          {required && <span className="text-red-600" aria-hidden="true">*</span>}
        </label>
        <span className="font-mono tabular-nums text-xs text-slate-500">
          {values.length}/{maxItems}
        </span>
      </div>

      <div
        className={cn(
          'rounded-lg border bg-white p-2.5 transition-colors focus-within:ring-2 focus-within:ring-indigo-600 focus-within:border-indigo-600',
          displayError ? 'border-red-300' : 'border-slate-300',
        )}
      >
        {values.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {values.map((item, idx) => (
              <span
                key={`${normalizeKey(item)}-${idx}`}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-900"
              >
                <span>{item}</span>
                <button
                  type="button"
                  onClick={() => removeAtIndex(idx)}
                  className="rounded p-0.5 text-indigo-600 hover:bg-indigo-100 hover:text-indigo-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 cursor-pointer"
                  aria-label={`Remove ${item}`}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            id={inputId}
            type="text"
            value={draftValue}
            onChange={(e) => {
              setDraftValue(e.target.value);
              if (localError) setLocalError(null);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            maxLength={maxLength}
            aria-invalid={Boolean(displayError)}
            className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none py-1"
          />
          <button
            type="button"
            onClick={() => commitTags(draftValue)}
            disabled={!draftValue.trim() || values.length >= maxItems}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {availableSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-xs text-slate-500">Quick add:</span>
          {availableSuggestions.slice(0, 6).map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => commitTags(suggestion)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-900 transition-colors cursor-pointer"
            >
              + {suggestion}
            </button>
          ))}
        </div>
      )}

      {displayError ? (
        <p className="text-xs text-red-700" role="alert">
          {displayError}
        </p>
      ) : (
        helperText && <p className="text-xs text-slate-500">{helperText}</p>
      )}
    </div>
  );
}
