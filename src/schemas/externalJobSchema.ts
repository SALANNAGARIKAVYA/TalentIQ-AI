import { z } from 'zod';
import {
  EMPLOYMENT_TYPES,
  SALARY_CURRENCIES,
  SALARY_FREQUENCIES,
  WORKPLACE_TYPES,
  containsUnsafeMarkup,
  sanitizePlainText,
} from './jobSchema.ts';
import type {
  EmploymentType,
  ExternalJobRecord,
  JobPostingRecord,
  OfficialPlatformSearchLink,
  SalaryCurrency,
  SalaryFrequency,
  WorkplaceType,
} from '../types/index.ts';

export const EXTERNAL_SOURCE_PROVIDERS = [
  'adzuna',
  'remotive',
  'greenhouse',
  'lever',
  'company_feed',
  'agensi',
] as const;
export type ExternalJobSourceProvider = (typeof EXTERNAL_SOURCE_PROVIDERS)[number];

export const ALL_JOB_SOURCE_PROVIDERS = [
  ...EXTERNAL_SOURCE_PROVIDERS,
  'talentiq_recruiter',
] as const;
export type JobSourceProvider = (typeof ALL_JOB_SOURCE_PROVIDERS)[number];

export const SOURCE_TYPES = [
  'aggregator_api',
  'ats_feed',
  'company_feed',
  'internal_recruiter',
  'official_search_link',
] as const;
export type JobSourceType = (typeof SOURCE_TYPES)[number];

export const EXTERNAL_JOB_STATUSES = [
  'active',
  'expired',
  'stale',
  'inactive',
] as const;
export type ExternalJobStatus = (typeof EXTERNAL_JOB_STATUSES)[number];

export const SOURCE_CONNECTION_STATUSES = [
  'connected',
  'partial',
  'error',
  'configuration_required',
  'rate_limited',
  'disabled',
] as const;
export type SourceConnectionStatus = (typeof SOURCE_CONNECTION_STATUSES)[number];

export const IST_SYNC_SCHEDULE_WINDOWS = [
  { hourIst: 6, minuteIst: 0, label: '06:00 IST (Morning Sync)' },
  { hourIst: 12, minuteIst: 0, label: '12:00 IST (Midday Sync)' },
  { hourIst: 18, minuteIst: 0, label: '18:00 IST (Evening Sync)' },
  { hourIst: 23, minuteIst: 0, label: '23:00 IST (Nightly Sync & Stale Cleanup)' },
] as const;

export const RECRUITMENT_SAFETY_NOTICE =
  'TalentIQ AI aggregates listings from verified public job APIs and official ATS boards. Never pay any security deposit, registration fee, or interview fee to external recruiters or agencies. Always verify the hiring domain before submitting personal documents.';

export const JOB_SOURCE_LABELS: Record<JobSourceProvider, string> = {
  adzuna: 'Adzuna',
  remotive: 'Remotive',
  greenhouse: 'Greenhouse ATS',
  lever: 'Lever ATS',
  company_feed: 'Company Career Feed',
  agensi: 'Agensi.io',
  talentiq_recruiter: 'TalentIQ Recruiter',
};

export const OFFICIAL_SEARCH_LINK_PLATFORMS = [
  {
    platform: 'LinkedIn',
    note: 'Official LinkedIn job search (external redirect — no unauthorized scraping)',
    buildUrl: (role: string, location: string) =>
      `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(role)}&location=${encodeURIComponent(location || 'India')}`,
  },
  {
    platform: 'Naukri',
    note: 'Official Naukri.com search portal for India roles',
    buildUrl: (role: string, location: string) => {
      const slugRole = (role || 'software engineer')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const slugLoc = (location || 'india')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      return `https://www.naukri.com/${slugRole || 'jobs'}-jobs-in-${slugLoc || 'india'}?k=${encodeURIComponent(role)}&l=${encodeURIComponent(location || 'India')}`;
    },
  },
  {
    platform: 'Indeed',
    note: 'Official Indeed India job search',
    buildUrl: (role: string, location: string) =>
      `https://in.indeed.com/jobs?q=${encodeURIComponent(role)}&l=${encodeURIComponent(location || 'India')}`,
  },
  {
    platform: 'Unstop',
    note: 'Official Unstop campus hiring, hackathons & internships',
    buildUrl: (role: string) =>
      `https://unstop.com/jobs?search=${encodeURIComponent(role)}`,
  },
  {
    platform: 'Internshala',
    note: 'Official Internshala fresher jobs & internships',
    buildUrl: (role: string) =>
      `https://internshala.com/internships/keywords-${encodeURIComponent(
        (role || 'software').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      )}/`,
  },
] as const;

export function buildOfficialPlatformSearchLinks(
  role = 'Software Engineer',
  location = 'India',
): OfficialPlatformSearchLink[] {
  const cleanRole = sanitizePlainText(role).slice(0, 80) || 'Software Engineer';
  const cleanLocation = sanitizePlainText(location).slice(0, 80) || 'India';
  return OFFICIAL_SEARCH_LINK_PLATFORMS.map((entry) => ({
    platform: entry.platform,
    searchUrl: entry.buildUrl(cleanRole, cleanLocation),
    queryRole: cleanRole,
    queryLocation: cleanLocation,
    note: entry.note,
  }));
}

/**
 * Validates that an external URL uses HTTPS (or HTTP only when explicitly permitted for legacy RSS)
 * and rejects localhost, loopback, private IPv4/IPv6 ranges, cloud metadata hosts, and script URIs.
 */
export function isSafeExternalHttpUrl(
  rawUrl: string,
  options: { allowHttp?: boolean } = {},
): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed.length > 2000) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  const allowedProtocols = options.allowHttp ? ['https:', 'http:'] : ['https:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return false;
  }

  if (parsed.username || parsed.password) {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;

  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }

  // Block IPv4 private / loopback / link-local / CGNAT / metadata ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return false;
    }
  }

  // Block IPv6 unique local / link-local / loopback representations
  if (
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80') ||
    host === '::' ||
    host.startsWith('::ffff:127.') ||
    host.startsWith('::ffff:10.') ||
    host.startsWith('::ffff:169.254.') ||
    host.startsWith('::ffff:192.168.')
  ) {
    return false;
  }

  return true;
}

export function sanitizeExternalUrlOrNull(
  rawUrl: unknown,
  options: { allowHttp?: boolean } = {},
): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  return isSafeExternalHttpUrl(trimmed, options) ? trimmed : null;
}

function stableFnvHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function generateDeterministicExternalJobId(
  source: ExternalJobSourceProvider,
  externalJobId: string,
): string {
  const cleanExternal = String(externalJobId)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 48);
  const digest = stableFnvHex(`${source}::${externalJobId}`);
  const id = `ext_${source}_${cleanExternal || 'item'}_${digest}`.slice(0, 120);
  return id.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function computeDeduplicationFingerprint(
  companyName: string,
  title: string,
  location: string,
  workplaceType: string,
): string {
  const norm = (val: string) =>
    sanitizePlainText(val)
      .toLowerCase()
      .replace(/\b(inc|llc|ltd|pvt|private|limited|corp|technologies|solutions)\b/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const rawKey = [norm(companyName), norm(title), norm(location), norm(workplaceType)].join('|');
  return `dedup_${stableFnvHex(rawKey)}`;
}

const HTML_ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&ndash;': '-',
  '&mdash;': '-',
  '&bull;': '*',
  '&rsquo;': "'",
  '&lsquo;': "'",
  '&rdquo;': '"',
  '&ldquo;': '"',
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(
      /&(amp|lt|gt|quot|apos|nbsp|ndash|mdash|bull|rsquo|lsquo|rdquo|ldquo|#39);/gi,
      (match) => HTML_ENTITY_MAP[match.toLowerCase()] ?? match,
    )
    .replace(/&#(\d+);/g, (_match, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 126
        ? String.fromCharCode(code)
        : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 126
        ? String.fromCharCode(code)
        : ' ';
    });
}

export function stripHtmlToPlainText(rawHtml: string, maxLength = 7500): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  // Decode once first for Greenhouse double-encoded HTML, then strip script/style/tags cleanly.
  const decoded = decodeHtmlEntities(rawHtml);
  const withoutDangerousBlocks = decoded
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, ' ');
  const withBreaks = withoutDangerousBlocks
    .replace(/<\/(p|div|li|h[1-6]|tr|section)>/gi, '\n')
    .replace(/<(br|hr)\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ');
  const stripped = decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, ' '));

  const normalizedLines = stripped
    .split('\n')
    .map((line) => sanitizePlainText(line).replace(/\s+/g, ' ').trim())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0));

  return normalizedLines.join('\n').slice(0, maxLength).trim();
}

const KNOWN_TECHNICAL_SKILL_DICTIONARY: readonly string[] = [
  'JavaScript',
  'TypeScript',
  'Python',
  'Java',
  'C++',
  'C#',
  'Go',
  'Rust',
  'Kotlin',
  'Swift',
  'Ruby',
  'PHP',
  'SQL',
  'React',
  'Next.js',
  'Angular',
  'Vue.js',
  'Node.js',
  'Express',
  'Django',
  'Flask',
  'FastAPI',
  'Spring Boot',
  'HTML',
  'CSS',
  'Tailwind CSS',
  'PostgreSQL',
  'MySQL',
  'MongoDB',
  'Redis',
  'Firebase',
  'Firestore',
  'GraphQL',
  'REST API',
  'Docker',
  'Kubernetes',
  'Amazon Web Services',
  'AWS',
  'Google Cloud Platform',
  'GCP',
  'Azure',
  'Terraform',
  'CI/CD',
  'Git',
  'Linux',
  'Machine Learning',
  'Deep Learning',
  'Generative AI',
  'PyTorch',
  'TensorFlow',
  'Scikit-learn',
  'Pandas',
  'NumPy',
  'Spark',
  'Kafka',
  'Power BI',
  'Tableau',
  'Excel',
  'Figma',
  'Playwright',
  'Jest',
  'Vitest',
];

function escapeSkillRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractKnownSkillsFromText(
  text: string,
  explicitTags: readonly string[] = [],
  maxSkills = 16,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  const pushSkill = (candidate: string) => {
    const cleaned = sanitizePlainText(candidate).replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length > 48 || containsUnsafeMarkup(cleaned)) return;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  };

  for (const tag of explicitTags) {
    if (out.length >= maxSkills) break;
    pushSkill(tag);
  }

  const corpus = (text || '').toLowerCase();
  if (corpus) {
    for (const skill of KNOWN_TECHNICAL_SKILL_DICTIONARY) {
      if (out.length >= maxSkills) break;
      const escaped = escapeSkillRegex(skill.toLowerCase());
      const pattern = new RegExp(`(^|[^a-z0-9+#.])${escaped}([^a-z0-9+#.]|$)`, 'i');
      if (pattern.test(corpus)) {
        pushSkill(skill);
      }
    }
  }

  return out.slice(0, maxSkills);
}

export function inferWorkplaceType(
  rawWorkplace: string | null | undefined,
  location: string,
  title: string,
  description: string,
): WorkplaceType {
  const combined = `${rawWorkplace ?? ''} ${location} ${title}`.toLowerCase();
  if (/\bhybrid\b/.test(combined)) return 'Hybrid';
  if (/\b(remote|work from home|wfh|distributed|anywhere)\b/.test(combined)) {
    return 'Remote';
  }
  if (/\b(on-?site|onsite|in-?office|office)\b/.test(combined)) {
    return 'On-site';
  }
  if (/\b100%\s+remote|fully\s+remote\b/i.test(description)) {
    return 'Remote';
  }
  return 'On-site';
}

export function inferEmploymentType(
  rawType: string | null | undefined,
  title: string,
): EmploymentType {
  const combined = `${rawType ?? ''} ${title}`.toLowerCase();
  if (/\b(intern|internship|trainee|apprentice|co-?op)\b/.test(combined)) {
    return 'Internship';
  }
  if (/\b(part[-_\s]?time)\b/.test(combined)) {
    return 'Part-time';
  }
  if (/\b(contract|freelance|temporary|consultant)\b/.test(combined)) {
    return 'Contract';
  }
  if (/\b(graduate|fresher|campus|entry[-_\s]?level|new grad)\b/.test(combined)) {
    return 'Full-time';
  }
  return 'Full-time';
}

export function inferCountryAndIndiaPriority(
  location: string,
  explicitCountry?: string | null,
): { country: string; isIndiaOrRemote: boolean } {
  const locLower = `${location} ${explicitCountry ?? ''}`.toLowerCase();
  const explicitUpper = (explicitCountry ?? '').trim().toUpperCase();
  const indiaCities = [
    'india',
    'bengaluru',
    'bangalore',
    'hyderabad',
    'pune',
    'mumbai',
    'chennai',
    'delhi',
    'ncr',
    'gurgaon',
    'gurugram',
    'noida',
    'kolkata',
    'ahmedabad',
    'kochi',
    'jaipur',
    'indore',
    'chandigarh',
    'coimbatore',
    'thiruvananthapuram',
  ];
  if (explicitUpper === 'IN' || indiaCities.some((city) => locLower.includes(city))) {
    return { country: 'India', isIndiaOrRemote: true };
  }
  if (
    /\b(worldwide|global|anywhere|apac|asia|remote)\b/.test(locLower)
  ) {
    return {
      country: sanitizePlainText(explicitCountry ?? '').slice(0, 80) || 'Global / Remote',
      isIndiaOrRemote: true,
    };
  }
  if (/\b(united states|usa|\bus\b|san francisco|new york|seattle|austin|boston)\b/.test(locLower)) {
    return { country: 'United States', isIndiaOrRemote: false };
  }
  if (/\b(united kingdom|\buk\b|london|manchester)\b/.test(locLower)) {
    return { country: 'United Kingdom', isIndiaOrRemote: false };
  }
  if (/\b(canada|toronto|vancouver)\b/.test(locLower)) {
    return { country: 'Canada', isIndiaOrRemote: false };
  }
  if (/\b(germany|berlin|munich|europe|eu|ireland|dublin|netherlands|amsterdam)\b/.test(locLower)) {
    return {
      country: sanitizePlainText(explicitCountry ?? '').slice(0, 80) || 'Europe',
      isIndiaOrRemote: false,
    };
  }
  return {
    country: sanitizePlainText(explicitCountry ?? '').slice(0, 80) || 'International',
    isIndiaOrRemote: false,
  };
}

export function scoreStudentJobRelevancePriority(input: {
  title: string;
  location: string;
  explicitCountry?: string | null;
  category?: string | null;
}): number {
  const titleLower = (input.title ?? '').toLowerCase();
  const locLower = `${input.location ?? ''} ${input.explicitCountry ?? ''}`.toLowerCase();
  const catLower = (input.category ?? '').toLowerCase();
  const { country } = inferCountryAndIndiaPriority(
    input.location ?? '',
    input.explicitCountry ?? null,
  );

  let score = 0;
  if (country === 'India') {
    score += 6;
  }
  if (
    /\b(intern|internship|fresher|new grad|graduate|trainee|apprentice|off[-_\s]?campus|campus|entry[-_\s]?level|associate|sde[-_\s]?1|sde[-_\s]?i|junior)\b/.test(
      titleLower,
    )
  ) {
    score += 4;
  }
  if (/\b(remote|worldwide|anywhere|work from home|wfh|apac)\b/.test(locLower)) {
    score += 3;
  }
  if (
    /\b(software|engineer|developer|frontend|backend|full[-_\s]?stack|data|analyst|machine learning|ml|ai|cloud|devops|qa|test|security|sde|product|mobile|android|ios|it)\b/.test(
      `${titleLower} ${catLower}`,
    )
  ) {
    score += 2;
  }
  return score;
}

export function inferExperienceRangeFromText(
  title: string,
  description: string,
): { experienceMin: number | null; experienceMax: number | null } {
  const titleLower = title.toLowerCase();
  const explicitMatch = description.match(
    /\b(\d{1,2})\s*(?:-|to|–)\s*(\d{1,2})\s*(?:\+?\s*)?(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp)\b/i,
  );
  if (explicitMatch) {
    const min = Number(explicitMatch[1]);
    const max = Number(explicitMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && max >= min && max <= 40) {
      return { experienceMin: min, experienceMax: max };
    }
  }

  const singleMatch = description.match(
    /\b(\d{1,2})\s*\+\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp)\b/i,
  );
  if (singleMatch) {
    const min = Number(singleMatch[1]);
    if (Number.isFinite(min) && min <= 40) {
      return { experienceMin: min, experienceMax: Math.min(40, min + 3) };
    }
  }

  if (/\b(intern|internship|fresher|new grad|graduate|entry[-_\s]?level)\b/.test(titleLower)) {
    return { experienceMin: 0, experienceMax: 1 };
  }

  return { experienceMin: null, experienceMax: null };
}

export function parseSalaryRangeSafely(input: {
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryText?: string | null;
  defaultCurrency?: SalaryCurrency;
  defaultFrequency?: SalaryFrequency;
}): {
  salaryMin: number | null;
  salaryMax: number | null;
  currency: SalaryCurrency;
  salaryFrequency: SalaryFrequency;
  salaryVisible: boolean;
} {
  let min =
    typeof input.salaryMin === 'number' && Number.isFinite(input.salaryMin) && input.salaryMin > 0
      ? Math.round(input.salaryMin)
      : null;
  let max =
    typeof input.salaryMax === 'number' && Number.isFinite(input.salaryMax) && input.salaryMax > 0
      ? Math.round(input.salaryMax)
      : null;

  let currency: SalaryCurrency = input.defaultCurrency ?? 'USD';
  let salaryFrequency: SalaryFrequency = input.defaultFrequency ?? 'Yearly';

  if (min === null && max === null && input.salaryText) {
    const txt = input.salaryText.trim();
    if (/₹|inr|rs\.?|lpa/i.test(txt)) currency = 'INR';
    else if (/€|eur/i.test(txt)) currency = 'EUR';
    else if (/£|gbp/i.test(txt)) currency = 'GBP';
    else if (/\$|usd/i.test(txt)) currency = 'USD';

    if (/\/\s*month|monthly|per month/i.test(txt)) salaryFrequency = 'Monthly';
    else if (/\/\s*hour|hourly|per hour/i.test(txt)) salaryFrequency = 'Hourly';

    const rangeMatch = txt.match(/([\d,]+)\s*[-–to]+\s*([\d,]+)/i);
    if (rangeMatch) {
      const a = Number(rangeMatch[1].replace(/,/g, ''));
      const b = Number(rangeMatch[2].replace(/,/g, ''));
      if (Number.isFinite(a) && a > 0) min = Math.round(a);
      if (Number.isFinite(b) && b > 0) max = Math.round(b);
    } else {
      const single = txt.match(/([\d,]{3,})/);
      if (single) {
        const val = Number(single[1].replace(/,/g, ''));
        if (Number.isFinite(val) && val > 0) {
          min = Math.round(val);
        }
      }
    }
  }

  if (min !== null && max !== null && max < min) {
    [min, max] = [max, min];
  }

  return {
    salaryMin: min,
    salaryMax: max,
    currency,
    salaryFrequency,
    salaryVisible: min !== null || max !== null,
  };
}

export function isExternalJobActiveAndUnexpired(
  job: Pick<ExternalJobRecord, 'status' | 'applicationDeadlineMs'>,
  nowMs = Date.now(),
): boolean {
  if (job.status !== 'active') return false;
  if (
    typeof job.applicationDeadlineMs === 'number' &&
    job.applicationDeadlineMs > 0 &&
    job.applicationDeadlineMs < nowMs
  ) {
    return false;
  }
  return true;
}

/**
 * Adapts a normalized ExternalJobRecord into a JobPostingRecord shape so the Stage 3.4
 * deterministic matching engine evaluates external & recruiter jobs uniformly without
 * fabricating unverified academic or experience constraints.
 */
export function toJobPostingRecordFromExternal(
  ext: Omit<ExternalJobRecord, 'externalJobId' | 'dedupKey' | 'lastSeenAtMs'>,
): JobPostingRecord {
  const expMin = ext.experienceMin ?? 0;
  const expMax = ext.experienceMax ?? Math.max(expMin + 2, 3);
  return {
    jobId: ext.jobId,
    recruiterId: `external:${ext.source}`,
    companyName: ext.companyName,
    title: ext.title,
    department: JOB_SOURCE_LABELS[ext.source],
    category: 'Software Engineering',
    employmentType: ext.employmentType,
    workplaceType: ext.workplaceType,
    location: ext.location,
    vacancies: 1,
    education: 'Any Graduate',
    eligibleDegrees: [],
    graduationYears: [],
    experienceMin: expMin,
    experienceMax: expMax,
    requiredSkills: ext.requiredSkills,
    preferredSkills: ext.preferredSkills,
    softSkills: [],
    certifications: [],
    salaryMin: ext.salaryMin,
    salaryMax: ext.salaryMax,
    stipend: ext.employmentType === 'Internship' ? ext.salaryMin : null,
    currency: ext.currency ?? 'USD',
    salaryFrequency: ext.salaryFrequency ?? 'Yearly',
    salaryVisible: ext.salaryVisible,
    benefits: [],
    description: ext.description,
    responsibilities: [],
    qualifications: ext.educationRequirements ? [ext.educationRequirements] : [],
    preferredQualifications: [],
    selectionProcess: '',
    applicationDeadline: null,
    additionalInfo: ext.attributionText,
    status: ext.status === 'active' ? 'published' : 'closed',
    effectiveStatus: ext.status === 'active' ? 'published' : 'expired',
  };
}

// ---------------------------------------------------------------------------
// Zod Validation Schemas
// ---------------------------------------------------------------------------

export const ExternalJobRecordSchema = z.object({
  jobId: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  externalJobId: z.string().trim().min(1).max(200),
  dedupKey: z.string().trim().min(1).max(128),
  source: z.enum(EXTERNAL_SOURCE_PROVIDERS),
  sourceType: z.enum(SOURCE_TYPES),
  sourceLabel: z.string().trim().min(1).max(80),
  attributionText: z.string().trim().min(1).max(240),
  title: z.string().trim().min(2).max(180),
  companyName: z.string().trim().min(1).max(160),
  companyWebsite: z.string().trim().max(500).nullable(),
  companyLogoUrl: z.string().trim().max(500).nullable(),
  description: z.string().trim().min(1).max(8000),
  location: z.string().trim().min(1).max(160),
  country: z.string().trim().min(1).max(80),
  isIndiaOrRemote: z.boolean(),
  workplaceType: z.enum(WORKPLACE_TYPES),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  experienceMin: z.number().min(0).max(40).nullable(),
  experienceMax: z.number().min(0).max(40).nullable(),
  requiredSkills: z.array(z.string().trim().min(1).max(60)).max(25),
  preferredSkills: z.array(z.string().trim().min(1).max(60)).max(25),
  educationRequirements: z.string().trim().max(300).nullable(),
  salaryMin: z.number().min(0).nullable(),
  salaryMax: z.number().min(0).nullable(),
  currency: z.enum(SALARY_CURRENCIES).nullable(),
  salaryFrequency: z.enum(SALARY_FREQUENCIES).nullable(),
  salaryVisible: z.boolean(),
  applicationUrl: z.string().trim().min(8).max(2000),
  sourceUrl: z.string().trim().min(8).max(2000),
  postedAtMs: z.number().int().nullable(),
  applicationDeadlineMs: z.number().int().nullable(),
  fetchedAtMs: z.number().int(),
  lastSeenAtMs: z.number().int(),
  lastVerifiedAtMs: z.number().int(),
  status: z.enum(EXTERNAL_JOB_STATUSES),
});

export const StudentJobPreferencesSchema = z.object({
  preferredRoles: z.array(z.string().trim().min(1).max(80)).max(10),
  preferredIndustries: z.array(z.string().trim().min(1).max(60)).max(10).optional().default([]),
  preferredLocations: z.array(z.string().trim().min(1).max(80)).max(10),
  preferredCountries: z.array(z.string().trim().min(1).max(60)).max(10).optional().default([]),
  preferredWorkplaceTypes: z.array(z.enum(WORKPLACE_TYPES)).max(3),
  preferredEmploymentTypes: z.array(z.enum(EMPLOYMENT_TYPES)).max(5),
  preferredSkills: z.array(z.string().trim().min(1).max(60)).max(20),
  graduationYear: z.number().int().min(2015).max(2035).nullable().optional().default(null),
  experienceLevel: z.enum(['all', 'fresher', '0-2', '2-5', '5+']),
  minimumSalary: z.number().min(0).max(100_000_000).nullable(),
  currency: z.enum(SALARY_CURRENCIES),
  openToInternships: z.boolean().optional().default(true),
  inAppAlertsEnabled: z.boolean(),
  deadlineRemindersEnabled: z.boolean().optional().default(true),
  emailAlertsOptIn: z.boolean(),
  digestFrequency: z.enum(['daily', 'weekly', 'off']),
});

export const AdminSourceUpdateRequestSchema = z.object({
  sourceId: z.enum(EXTERNAL_SOURCE_PROVIDERS),
  enabled: z.boolean().optional(),
  greenhouseBoardTokens: z
    .array(z.string().trim().regex(/^[a-zA-Z0-9_-]{2,64}$/))
    .max(15)
    .optional(),
  leverCompanySlugs: z
    .array(z.string().trim().regex(/^[a-zA-Z0-9_-]{2,64}$/))
    .max(15)
    .optional(),
  companyFeedUrls: z
    .array(
      z
        .string()
        .trim()
        .refine((u) => isSafeExternalHttpUrl(u), {
          message: 'Company feed URL must be a valid public HTTPS URL.',
        }),
    )
    .max(10)
    .optional(),
});
