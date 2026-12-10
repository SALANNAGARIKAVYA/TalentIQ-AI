import { FormEvent, useState } from 'react';
import { User } from 'firebase/auth';
import { AlertCircle } from 'lucide-react';
import { Button } from './Button';
import { authService } from '../services/authService';
import { PlatformUser, UserRole } from '../types';
import { cn } from '../utils/cn';
import {
  validateCompanyName,
  validateFullName,
  validateInstitution,
} from '../utils/validation';

interface ProfileRecoveryFormProps {
  user: User;
  defaultRole?: UserRole;
  defaultFullName?: string;
  defaultInstitution?: string;
  defaultCompanyName?: string;
  onRecovered: (profile: PlatformUser) => void;
  onSignOut?: () => void;
}

export function ProfileRecoveryForm({
  user,
  defaultRole = 'student',
  defaultFullName = '',
  defaultInstitution = '',
  defaultCompanyName = '',
  onRecovered,
  onSignOut,
}: ProfileRecoveryFormProps) {
  const [role, setRole] = useState<UserRole>(defaultRole);
  const [fullName, setFullName] = useState(defaultFullName || user.displayName || '');
  const [institution, setInstitution] = useState(defaultInstitution);
  const [companyName, setCompanyName] = useState(defaultCompanyName);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const nameErr = validateFullName(fullName);
    if (nameErr) {
      setError(nameErr);
      return;
    }

    if (role === 'student') {
      const instErr = validateInstitution(institution);
      if (instErr) {
        setError(instErr);
        return;
      }
    } else {
      const compErr = validateCompanyName(companyName);
      if (compErr) {
        setError(compErr);
        return;
      }
    }

    setIsSaving(true);
    try {
      const result = await authService.completePendingProfile(user, {
        fullName: fullName.trim(),
        role,
        institution: role === 'student' ? institution.trim() : '',
        companyName: role === 'recruiter' ? companyName.trim() : '',
      });

      if (result.status === 'success' && result.data) {
        onRecovered(result.data);
      } else {
        setError(result.message);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div>
        <span className="block text-sm font-medium text-slate-800 mb-2">
          Account Role
        </span>
        <div
          role="group"
          aria-label="Account Role"
          className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1 border border-slate-200"
        >
          <button
            type="button"
            onClick={() => setRole('student')}
            className={cn(
              'min-h-10 rounded-md px-3 py-2 text-sm font-medium text-center transition-colors cursor-pointer',
              role === 'student'
                ? 'bg-white text-indigo-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900',
            )}
            aria-pressed={role === 'student'}
          >
            Student / Candidate
          </button>
          <button
            type="button"
            onClick={() => setRole('recruiter')}
            className={cn(
              'min-h-10 rounded-md px-3 py-2 text-sm font-medium text-center transition-colors cursor-pointer',
              role === 'recruiter'
                ? 'bg-white text-indigo-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900',
            )}
            aria-pressed={role === 'recruiter'}
          >
            Recruiter
          </button>
        </div>
      </div>

      <div>
        <label
          htmlFor="recovery-name"
          className="block text-sm font-medium text-slate-800 mb-1.5"
        >
          Full Name
        </label>
        <input
          id="recovery-name"
          type="text"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Your full name"
          className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
        />
      </div>

      {role === 'student' ? (
        <div>
          <label
            htmlFor="recovery-institution"
            className="block text-sm font-medium text-slate-800 mb-1.5"
          >
            University or Institution
          </label>
          <input
            id="recovery-institution"
            type="text"
            value={institution}
            onChange={(e) => setInstitution(e.target.value)}
            placeholder="e.g., National Institute of Technology"
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>
      ) : (
        <div>
          <label
            htmlFor="recovery-company"
            className="block text-sm font-medium text-slate-800 mb-1.5"
          >
            Company Name
          </label>
          <input
            id="recovery-company"
            type="text"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="e.g., Northstar Systems"
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button type="submit" variant="primary" size="md" disabled={isSaving} className="flex-1">
          {isSaving ? 'Saving Profile...' : 'Save Profile'}
        </Button>
        {onSignOut && (
          <Button type="button" variant="secondary" size="md" onClick={onSignOut}>
            Sign Out
          </Button>
        )}
      </div>
    </form>
  );
}
