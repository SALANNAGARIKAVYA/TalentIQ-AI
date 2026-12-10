import { z } from 'zod';

export const ASSESSMENT_CATEGORIES = [
  'Quantitative Aptitude',
  'Logical Reasoning',
  'Verbal Ability',
  'Data Interpretation',
  'Technical MCQs',
  'Mixed Placement Test',
] as const;

export type AssessmentCategory = (typeof ASSESSMENT_CATEGORIES)[number];

export const QUANTITATIVE_APTITUDE_TOPICS = [
  'Number System',
  'Simplification',
  'Percentages',
  'Ratio and Proportion',
  'Average',
  'Profit and Loss',
  'Simple and Compound Interest',
  'Time and Work',
  'Pipes and Cisterns',
  'Time Speed and Distance',
  'Problems on Trains',
  'Boats and Streams',
  'Ages',
  'Mixtures and Alligations',
  'Permutations and Combinations',
  'Probability',
  'Mensuration',
  'Algebra',
  'Number Series',
] as const;

export const LOGICAL_REASONING_TOPICS = [
  'Number and Alphabet Series',
  'Coding and Decoding',
  'Blood Relations',
  'Direction Sense',
  'Seating Arrangement',
  'Syllogisms',
  'Analogies',
  'Classification',
  'Logical Puzzles',
  'Statement and Conclusion',
  'Statement and Assumption',
  'Data Sufficiency',
  'Clocks and Calendars',
  'Analytical Reasoning',
] as const;

export const VERBAL_ABILITY_TOPICS = [
  'English Grammar',
  'Sentence Correction',
  'Error Identification',
  'Synonyms and Antonyms',
  'Vocabulary',
  'Fill in the Blanks',
  'Reading Comprehension',
  'Para Jumbles',
  'Active and Passive Voice',
  'Direct and Indirect Speech',
  'Sentence Completion',
  'Professional Communication',
] as const;

export const DATA_INTERPRETATION_TOPICS = [
  'Data Tables',
  'Bar Charts',
  'Line Charts',
  'Pie Charts',
  'Case Studies',
  'Percentage Comparisons',
  'Growth Calculations',
  'Revenue and Profit Analysis',
] as const;

export const TECHNICAL_MCQ_TOPICS = [
  'Python',
  'Java',
  'C and C++',
  'JavaScript',
  'HTML and CSS',
  'React',
  'SQL',
  'DBMS',
  'Object-Oriented Programming',
  'Data Structures',
  'Operating Systems',
  'Computer Networks',
  'Software Engineering',
  'Machine Learning',
  'Artificial Intelligence',
  'Excel',
  'Power BI',
  'Cloud Computing',
  'REST APIs',
] as const;

export const MIXED_PLACEMENT_TOPICS = [
  'Percentages',
  'Profit and Loss',
  'Time and Work',
  'Time Speed and Distance',
  'Coding and Decoding',
  'Syllogisms',
  'Seating Arrangement',
  'Reading Comprehension',
  'Sentence Correction',
  'Data Tables',
  'Bar Charts',
  'Data Structures',
  'SQL',
  'Object-Oriented Programming',
  'JavaScript',
  'Python',
] as const;

export const TOPICS_BY_ASSESSMENT_CATEGORY: Record<
  AssessmentCategory,
  readonly string[]
> = {
  'Quantitative Aptitude': QUANTITATIVE_APTITUDE_TOPICS,
  'Logical Reasoning': LOGICAL_REASONING_TOPICS,
  'Verbal Ability': VERBAL_ABILITY_TOPICS,
  'Data Interpretation': DATA_INTERPRETATION_TOPICS,
  'Technical MCQs': TECHNICAL_MCQ_TOPICS,
  'Mixed Placement Test': MIXED_PLACEMENT_TOPICS,
};

export const ALL_ASSESSMENT_TOPICS: readonly string[] = Array.from(
  new Set([
    ...QUANTITATIVE_APTITUDE_TOPICS,
    ...LOGICAL_REASONING_TOPICS,
    ...VERBAL_ABILITY_TOPICS,
    ...DATA_INTERPRETATION_TOPICS,
    ...TECHNICAL_MCQ_TOPICS,
  ]),
);

export const ASSESSMENT_DIFFICULTIES = [
  'Beginner',
  'Intermediate',
  'Advanced',
] as const;
export type AssessmentDifficulty = (typeof ASSESSMENT_DIFFICULTIES)[number];

export const ASSESSMENT_LANGUAGES = ['English', 'Telugu', 'Hindi'] as const;
export type AssessmentLanguage = (typeof ASSESSMENT_LANGUAGES)[number];

export const ASSESSMENT_QUESTION_COUNTS = [10, 20, 30, 50, 100] as const;
export type AssessmentQuestionCount = (typeof ASSESSMENT_QUESTION_COUNTS)[number];

export const ASSESSMENT_DURATIONS_MINUTES = [10, 15, 30, 45, 60, 90] as const;
export type AssessmentDurationMinutes =
  (typeof ASSESSMENT_DURATIONS_MINUTES)[number];

export const ASSESSMENT_MODES = ['Practice', 'Examination'] as const;
export type AssessmentMode = (typeof ASSESSMENT_MODES)[number];

export const NEGATIVE_MARK_RATIOS = [0.25, 0.33, 0.5] as const;
export type NegativeMarkRatio = (typeof NEGATIVE_MARK_RATIOS)[number];

export const COMPANY_ORIENTED_PRESETS = [
  'None',
  'TCS',
  'Infosys',
  'Wipro',
  'HCLTech',
  'Cognizant',
  'Accenture',
  'Deloitte',
  'Capgemini',
  'Tech Mahindra',
  'Zoho',
  'Amazon',
  'Microsoft',
  'Custom Company',
] as const;
export type CompanyOrientedPreset = (typeof COMPANY_ORIENTED_PRESETS)[number];

export const COMPANY_PRESET_DETAILS: Record<
  CompanyOrientedPreset,
  {
    label: string;
    focusSummary: string;
    recommendedCategories: AssessmentCategory[];
    defaultTopics: string[];
  }
> = {
  None: {
    label: 'Standard Placement Track',
    focusSummary: 'General placement preparation across your chosen subjects.',
    recommendedCategories: ['Quantitative Aptitude', 'Mixed Placement Test'],
    defaultTopics: ['Percentages', 'Time and Work', 'Time Speed and Distance'],
  },
  TCS: {
    label: 'TCS Placement-Oriented Practice',
    focusSummary:
      'Practice set emphasizing numerical foundations, reasoning, verbal clarity, and foundational programming concepts.',
    recommendedCategories: ['Mixed Placement Test', 'Quantitative Aptitude'],
    defaultTopics: [
      'Number System',
      'Percentages',
      'Time and Work',
      'Syllogisms',
      'Sentence Correction',
      'C and C++',
      'Data Structures',
    ],
  },
  Infosys: {
    label: 'Infosys Placement-Oriented Practice',
    focusSummary:
      'Practice set emphasizing analytical puzzles, data sufficiency, verbal precision, and pseudocode/OOP fundamentals.',
    recommendedCategories: ['Mixed Placement Test', 'Logical Reasoning'],
    defaultTopics: [
      'Logical Puzzles',
      'Data Sufficiency',
      'Reading Comprehension',
      'Permutations and Combinations',
      'Object-Oriented Programming',
      'SQL',
    ],
  },
  Wipro: {
    label: 'Wipro Placement-Oriented Practice',
    focusSummary:
      'Practice set covering aptitude basics, logical series, grammar, and introductory coding/DBMS skills.',
    recommendedCategories: ['Mixed Placement Test', 'Quantitative Aptitude'],
    defaultTopics: [
      'Simplification',
      'Ratio and Proportion',
      'Number and Alphabet Series',
      'Error Identification',
      'Java',
      'SQL',
    ],
  },
  HCLTech: {
    label: 'HCLTech Placement-Oriented Practice',
    focusSummary:
      'Practice set focused on core aptitude, computer networks, operating systems, and structured reasoning.',
    recommendedCategories: ['Mixed Placement Test', 'Technical MCQs'],
    defaultTopics: [
      'Percentages',
      'Coding and Decoding',
      'Computer Networks',
      'Operating Systems',
      'DBMS',
    ],
  },
  Cognizant: {
    label: 'Cognizant Placement-Oriented Practice',
    focusSummary:
      'Practice set combining quantitative reasoning, data interpretation, SQL/DBMS, and software engineering concepts.',
    recommendedCategories: ['Mixed Placement Test', 'Data Interpretation'],
    defaultTopics: [
      'Profit and Loss',
      'Data Tables',
      'Logical Puzzles',
      'SQL',
      'Java',
      'Software Engineering',
    ],
  },
  Accenture: {
    label: 'Accenture Placement-Oriented Practice',
    focusSummary:
      'Practice set oriented toward critical reasoning, communication, MS Office/cloud essentials, and programming logic.',
    recommendedCategories: ['Mixed Placement Test', 'Technical MCQs'],
    defaultTopics: [
      'Statement and Conclusion',
      'Professional Communication',
      'Cloud Computing',
      'Excel',
      'Python',
      'JavaScript',
    ],
  },
  Deloitte: {
    label: 'Deloitte Placement-Oriented Practice',
    focusSummary:
      'Practice set emphasizing business data interpretation, analytical case studies, SQL, Excel, and verbal reasoning.',
    recommendedCategories: ['Data Interpretation', 'Mixed Placement Test'],
    defaultTopics: [
      'Revenue and Profit Analysis',
      'Bar Charts',
      'Case Studies',
      'SQL',
      'Excel',
      'Power BI',
      'Reading Comprehension',
    ],
  },
  Capgemini: {
    label: 'Capgemini Placement-Oriented Practice',
    focusSummary:
      'Practice set focusing on communication, analytical reasoning, pseudocode, data structures, and REST/cloud topics.',
    recommendedCategories: ['Mixed Placement Test', 'Technical MCQs'],
    defaultTopics: [
      'Sentence Correction',
      'Coding and Decoding',
      'Data Structures',
      'REST APIs',
      'DBMS',
    ],
  },
  'Tech Mahindra': {
    label: 'Tech Mahindra Placement-Oriented Practice',
    focusSummary:
      'Practice set highlighting core arithmetic, grammar, blood relations, OOP, and software testing basics.',
    recommendedCategories: ['Mixed Placement Test', 'Verbal Ability'],
    defaultTopics: [
      'Time Speed and Distance',
      'Blood Relations',
      'English Grammar',
      'Object-Oriented Programming',
      'Software Engineering',
    ],
  },
  Zoho: {
    label: 'Zoho Placement-Oriented Practice',
    focusSummary:
      'Practice set emphasizing output tracing, debugging, C/C++/Java fundamentals, pointers/memory, and logical problem solving.',
    recommendedCategories: ['Technical MCQs', 'Logical Reasoning'],
    defaultTopics: [
      'C and C++',
      'Java',
      'Data Structures',
      'Analytical Reasoning',
      'Number Series',
    ],
  },
  Amazon: {
    label: 'Amazon Placement-Oriented Practice',
    focusSummary:
      'Practice set emphasizing algorithmic complexity, data structures, OOP, distributed/cloud systems, and analytical reasoning.',
    recommendedCategories: ['Technical MCQs', 'Mixed Placement Test'],
    defaultTopics: [
      'Data Structures',
      'Object-Oriented Programming',
      'Operating Systems',
      'Cloud Computing',
      'REST APIs',
      'Probability',
    ],
  },
  Microsoft: {
    label: 'Microsoft Placement-Oriented Practice',
    focusSummary:
      'Practice set focusing on algorithms, data structures, system fundamentals, computer networks, and problem solving.',
    recommendedCategories: ['Technical MCQs', 'Mixed Placement Test'],
    defaultTopics: [
      'Data Structures',
      'Operating Systems',
      'Computer Networks',
      'DBMS',
      'TypeScript',
      'Cloud Computing',
    ].filter((topic) => (TECHNICAL_MCQ_TOPICS as readonly string[]).includes(topic)),
  },
  'Custom Company': {
    label: 'Custom Company-Oriented Practice',
    focusSummary:
      'Tailor practice questions around your chosen company name and optional employer-provided pattern or job description.',
    recommendedCategories: ['Mixed Placement Test', 'Technical MCQs'],
    defaultTopics: ['Percentages', 'Logical Puzzles', 'Data Structures', 'SQL'],
  },
};

export const COMPANY_PRACTICE_DISCLAIMER =
  'Company-oriented assessments are practice simulations designed from standard placement domains and any pattern/JD you provide. They do not represent leaked, proprietary, or official company examination papers.';

export const TARGET_ASSESSMENT_ROLES = [
  'Software Engineer / Developer',
  'Full Stack Developer',
  'Backend Engineer',
  'Frontend Developer',
  'Data Analyst',
  'Data Scientist / ML Engineer',
  'Cloud / DevOps Engineer',
  'QA / Test Engineer',
  'Business Analyst',
  'Graduate Engineer Trainee',
] as const;

export const ASSESSMENT_STATUSES = ['in_progress', 'submitted', 'expired'] as const;
export type AssessmentStatus = (typeof ASSESSMENT_STATUSES)[number];

export const QUESTION_OPTION_IDS = ['A', 'B', 'C', 'D'] as const;
export type QuestionOptionId = (typeof QUESTION_OPTION_IDS)[number];

export const QUESTION_SUBTYPES = [
  'calculation',
  'conceptual',
  'output',
  'debugging',
  'scenario',
  'data_interpretation',
  'reading_comprehension',
] as const;
export type QuestionSubType = (typeof QUESTION_SUBTYPES)[number];

export const AssessmentConfigSchema = z
  .object({
    category: z.enum(ASSESSMENT_CATEGORIES),
    selectedTopics: z
      .array(z.string().trim().min(2).max(80))
      .min(1, 'Select at least one assessment topic.')
      .max(25, 'Select at most 25 topics per assessment.'),
    targetRole: z.string().trim().min(2, 'Target role is required.').max(100),
    difficulty: z.enum(ASSESSMENT_DIFFICULTIES),
    language: z.enum(ASSESSMENT_LANGUAGES),
    questionCount: z.union([
      z.literal(10),
      z.literal(20),
      z.literal(30),
      z.literal(50),
      z.literal(100),
    ]),
    durationMinutes: z.union([
      z.literal(10),
      z.literal(15),
      z.literal(30),
      z.literal(45),
      z.literal(60),
      z.literal(90),
    ]),
    negativeMarkingEnabled: z.boolean(),
    negativeMarkRatio: z.union([z.literal(0.25), z.literal(0.33), z.literal(0.5)]),
    mode: z.enum(ASSESSMENT_MODES),
    companyPreset: z.enum(COMPANY_ORIENTED_PRESETS).default('None'),
    customCompanyName: z.string().trim().max(100).default(''),
    employerPatternOrJd: z.string().trim().max(4000).default(''),
  })
  .superRefine((cfg, ctx) => {
    const uniqueTopics = new Set(cfg.selectedTopics.map((t) => t.toLowerCase()));
    if (uniqueTopics.size !== cfg.selectedTopics.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['selectedTopics'],
        message: 'Duplicate topics detected in selection.',
      });
    }
    if (
      cfg.companyPreset === 'Custom Company' &&
      cfg.customCompanyName.trim().length < 2
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customCompanyName'],
        message: 'Enter a company name when Custom Company preset is selected.',
      });
    }
  });

export type AssessmentConfig = z.infer<typeof AssessmentConfigSchema>;

export const DataInterpretationSeriesSchema = z.object({
  name: z.string().trim().min(1).max(80),
  values: z.array(z.number().finite()).min(2).max(16),
});

export const DataInterpretationVisualSchema = z.object({
  chartType: z.enum(['table', 'bar', 'line', 'pie']),
  title: z.string().trim().min(3).max(160),
  unit: z.string().trim().max(40).default(''),
  columns: z.array(z.string().trim().min(1).max(60)).min(2).max(10),
  rows: z.array(z.array(z.union([z.string(), z.number()])).min(2).max(10)).min(2).max(12),
  categories: z.array(z.string().trim().min(1).max(60)).max(16).default([]),
  series: z.array(DataInterpretationSeriesSchema).max(6).default([]),
  notes: z.string().trim().max(240).default(''),
});

export type DataInterpretationVisual = z.infer<
  typeof DataInterpretationVisualSchema
>;

export const AssessmentQuestionOptionSchema = z.object({
  id: z.enum(QUESTION_OPTION_IDS),
  text: z.string().trim().min(1).max(400),
});
export type AssessmentQuestionOption = z.infer<
  typeof AssessmentQuestionOptionSchema
>;

export const AssessmentQuestionSchema = z.object({
  questionId: z.string().trim().min(2).max(40),
  order: z.number().int().min(1).max(100),
  category: z.enum(ASSESSMENT_CATEGORIES),
  topic: z.string().trim().min(2).max(80),
  difficulty: z.enum(ASSESSMENT_DIFFICULTIES),
  subType: z.enum(QUESTION_SUBTYPES),
  passageText: z.string().trim().max(2400).default(''),
  codeSnippet: z.string().trim().max(2400).default(''),
  visualData: DataInterpretationVisualSchema.nullable().default(null),
  questionText: z.string().trim().min(10).max(1800),
  options: z.array(AssessmentQuestionOptionSchema).length(4),
  correctOptionId: z.enum(QUESTION_OPTION_IDS),
  hint: z.string().trim().max(400).default(''),
  detailedSolution: z.string().trim().min(10).max(2500),
  formula: z.string().trim().max(500).default(''),
  explanation: z.string().trim().min(10).max(1800),
  localizedExplanation: z.string().trim().max(2000).default(''),
  alternativeMethod: z.string().trim().max(1200).default(''),
  marks: z.number().int().min(1).max(5).default(1),
  estimatedTimeSec: z.number().int().min(20).max(300).default(60),
});
export type AssessmentQuestion = z.infer<typeof AssessmentQuestionSchema>;

export const StudentAssessmentQuestionSchema = AssessmentQuestionSchema.omit({
  correctOptionId: true,
  detailedSolution: true,
  formula: true,
  explanation: true,
  localizedExplanation: true,
  alternativeMethod: true,
});
export type StudentAssessmentQuestion = z.infer<
  typeof StudentAssessmentQuestionSchema
>;

export function toStudentSafeAssessmentQuestion(
  q: AssessmentQuestion,
  mode: AssessmentMode,
): StudentAssessmentQuestion {
  return {
    questionId: q.questionId,
    order: q.order,
    category: q.category,
    topic: q.topic,
    difficulty: q.difficulty,
    subType: q.subType,
    passageText: q.passageText,
    codeSnippet: q.codeSnippet,
    visualData: q.visualData,
    questionText: q.questionText,
    options: q.options,
    hint: mode === 'Practice' ? q.hint : '',
    marks: q.marks,
    estimatedTimeSec: q.estimatedTimeSec,
  };
}

export const AssessmentResponseInputSchema = z.object({
  questionId: z.string().trim().min(2).max(40),
  selectedOptionId: z.enum(QUESTION_OPTION_IDS).nullable(),
  markedForReview: z.boolean().default(false),
  timeSpentSec: z.number().min(0).max(10800).default(0),
  answeredAtMs: z.number().int().min(0).nullable().default(null),
});
export type AssessmentResponseInput = z.infer<
  typeof AssessmentResponseInputSchema
>;

export const AssessmentGenerateRequestSchema = z.object({
  config: AssessmentConfigSchema,
  recentFingerprints: z.array(z.string().trim().max(240)).max(80).default([]),
});
export type AssessmentGenerateRequest = z.infer<
  typeof AssessmentGenerateRequestSchema
>;

export const AssessmentGenerateApiResponseSchema = z.object({
  sessionId: z.string().trim().min(6).max(80),
  startedAtMs: z.number().int().positive(),
  deadlineAtMs: z.number().int().positive(),
  effectiveCompanyLabel: z.string().trim().max(120),
  companyDisclaimer: z.string().trim().max(400),
  questions: z.array(StudentAssessmentQuestionSchema).min(1),
  sealedAnswerKey: z.string().trim().min(20),
});
export type AssessmentGenerateApiResponse = z.infer<
  typeof AssessmentGenerateApiResponseSchema
>;

export const AssessmentVerifyPracticeRequestSchema = z.object({
  sessionId: z.string().trim().min(6).max(80),
  questionId: z.string().trim().min(2).max(40),
  selectedOptionId: z.enum(QUESTION_OPTION_IDS).nullable(),
  action: z.enum(['hint', 'check']),
  startedAtMs: z.number().int().positive(),
  deadlineAtMs: z.number().int().positive(),
  config: AssessmentConfigSchema,
  sealedAnswerKey: z.string().trim().min(20),
});

export const AssessmentVerifyPracticeApiResponseSchema = z.object({
  questionId: z.string().trim().min(2).max(40),
  action: z.enum(['hint', 'check']),
  hint: z.string(),
  isCorrect: z.boolean().nullable(),
  correctOptionId: z.enum(QUESTION_OPTION_IDS).nullable(),
  detailedSolution: z.string().nullable(),
  formula: z.string().nullable(),
  explanation: z.string().nullable(),
  localizedExplanation: z.string().nullable(),
  alternativeMethod: z.string().nullable(),
});
export type AssessmentVerifyPracticeApiResponse = z.infer<
  typeof AssessmentVerifyPracticeApiResponseSchema
>;

export const AssessmentSubmitRequestSchema = z.object({
  sessionId: z.string().trim().min(6).max(80),
  startedAtMs: z.number().int().positive(),
  deadlineAtMs: z.number().int().positive(),
  config: AssessmentConfigSchema,
  responses: z.array(AssessmentResponseInputSchema).min(1).max(100),
  elapsedSeconds: z.number().min(0).max(10800),
  timedOut: z.boolean().default(false),
  sealedAnswerKey: z.string().trim().min(20),
});

export const TopicPerformanceBreakdownSchema = z.object({
  topic: z.string(),
  category: z.string(),
  total: z.number().int().min(0),
  attempted: z.number().int().min(0),
  correct: z.number().int().min(0),
  incorrect: z.number().int().min(0),
  unanswered: z.number().int().min(0),
  accuracyPct: z.number().min(0).max(100),
  avgTimeSec: z.number().min(0),
});
export type TopicPerformanceBreakdown = z.infer<
  typeof TopicPerformanceBreakdownSchema
>;

export const DifficultyPerformanceBreakdownSchema = z.object({
  difficulty: z.enum(ASSESSMENT_DIFFICULTIES),
  total: z.number().int().min(0),
  attempted: z.number().int().min(0),
  correct: z.number().int().min(0),
  incorrect: z.number().int().min(0),
  unanswered: z.number().int().min(0),
  accuracyPct: z.number().min(0).max(100),
});
export type DifficultyPerformanceBreakdown = z.infer<
  typeof DifficultyPerformanceBreakdownSchema
>;

export const AssessmentQuestionReviewItemSchema = z.object({
  questionId: z.string(),
  order: z.number().int().min(1),
  category: z.enum(ASSESSMENT_CATEGORIES),
  topic: z.string(),
  difficulty: z.enum(ASSESSMENT_DIFFICULTIES),
  subType: z.enum(QUESTION_SUBTYPES),
  passageText: z.string().default(''),
  codeSnippet: z.string().default(''),
  visualData: DataInterpretationVisualSchema.nullable().default(null),
  questionText: z.string(),
  options: z.array(AssessmentQuestionOptionSchema).length(4),
  selectedOptionId: z.enum(QUESTION_OPTION_IDS).nullable(),
  correctOptionId: z.enum(QUESTION_OPTION_IDS),
  isAttempted: z.boolean(),
  isCorrect: z.boolean(),
  markedForReview: z.boolean(),
  timeSpentSec: z.number().min(0),
  estimatedTimeSec: z.number().int().min(1),
  marks: z.number().int().min(1),
  marksAwarded: z.number(),
  detailedSolution: z.string(),
  formula: z.string(),
  explanation: z.string(),
  localizedExplanation: z.string(),
  alternativeMethod: z.string(),
});
export type AssessmentQuestionReviewItem = z.infer<
  typeof AssessmentQuestionReviewItemSchema
>;

export const DeterministicAssessmentMetricsSchema = z.object({
  totalQuestions: z.number().int().min(1),
  attemptedCount: z.number().int().min(0),
  correctCount: z.number().int().min(0),
  incorrectCount: z.number().int().min(0),
  unansweredCount: z.number().int().min(0),
  totalMarks: z.number().min(1),
  grossMarksObtained: z.number(),
  negativeMarksDeducted: z.number().min(0),
  marksObtained: z.number(),
  scorePercentage: z.number().min(0).max(100),
  accuracyPercentage: z.number().min(0).max(100),
  completionPercentage: z.number().min(0).max(100),
  totalTimeSpentSec: z.number().min(0),
  averageResponseTimeSec: z.number().min(0),
  strongestTopics: z.array(z.string()),
  weakestTopics: z.array(z.string()),
  topicBreakdown: z.array(TopicPerformanceBreakdownSchema),
  difficultyBreakdown: z.array(DifficultyPerformanceBreakdownSchema),
  timeManagementAnalysis: z.object({
    pacingSummary: z.string(),
    averageEstimatedTimeSec: z.number().min(0),
    averageActualTimeSec: z.number().min(0),
    rushedIncorrectCount: z.number().int().min(0),
    slowQuestionIds: z.array(z.string()),
  }),
  recommendedImprovementPlan: z.array(z.string()),
});
export type DeterministicAssessmentMetrics = z.infer<
  typeof DeterministicAssessmentMetricsSchema
>;

export const AssessmentSubmitApiResponseSchema = z.object({
  sessionId: z.string(),
  status: z.enum(['submitted', 'expired']),
  submittedAtMs: z.number().int().positive(),
  timedOut: z.boolean(),
  metrics: DeterministicAssessmentMetricsSchema,
  questionReviews: z.array(AssessmentQuestionReviewItemSchema).min(1),
});
export type AssessmentSubmitApiResponse = z.infer<
  typeof AssessmentSubmitApiResponseSchema
>;

export const STUDY_PLAN_PRESETS = ['7_days', '15_days', '30_days', 'custom'] as const;
export type StudyPlanPreset = (typeof STUDY_PLAN_PRESETS)[number];

export const AssessmentStudyPlanRequestSchema = z
  .object({
    sourceReportId: z.string().trim().min(2).max(120),
    targetRole: z.string().trim().min(2).max(100),
    category: z.enum(ASSESSMENT_CATEGORIES),
    preset: z.enum(STUDY_PLAN_PRESETS),
    durationDays: z.number().int().min(3).max(60),
    weakTopics: z.array(z.string().trim().min(1).max(80)).min(1).max(20),
    strongTopics: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
    overallAccuracyPct: z.number().min(0).max(100),
    averageResponseTimeSec: z.number().min(0),
    resumeEvidencedSkills: z.array(z.string().trim().max(80)).max(30).default([]),
    skillGapMissingSkills: z.array(z.string().trim().max(80)).max(25).default([]),
  })
  .superRefine((val, ctx) => {
    if (val.preset === '7_days' && val.durationDays !== 7) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['durationDays'],
        message: '7-day preset requires durationDays = 7.',
      });
    } else if (val.preset === '15_days' && val.durationDays !== 15) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['durationDays'],
        message: '15-day preset requires durationDays = 15.',
      });
    } else if (val.preset === '30_days' && val.durationDays !== 30) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['durationDays'],
        message: '30-day preset requires durationDays = 30.',
      });
    }
  });
export type AssessmentStudyPlanRequest = z.infer<
  typeof AssessmentStudyPlanRequestSchema
>;

export const AssessmentStudyPlanDaySchema = z.object({
  dayNumber: z.number().int().min(1).max(60),
  focusTopic: z.string().trim().min(2).max(100),
  objective: z.string().trim().min(4).max(300),
  practiceActivity: z.string().trim().min(4).max(400),
  targetQuestionCount: z.number().int().min(5).max(100),
  estimatedMinutes: z.number().int().min(15).max(360),
});
export type AssessmentStudyPlanDay = z.infer<typeof AssessmentStudyPlanDaySchema>;

export const AssessmentStudyPlanDataSchema = z.object({
  title: z.string().trim().min(4).max(160),
  summary: z.string().trim().min(10).max(800),
  assessmentVsResumeNote: z.string().trim().min(10).max(600),
  focusTopics: z.array(z.string().trim().min(2).max(80)).min(1),
  days: z.array(AssessmentStudyPlanDaySchema).min(3).max(60),
});
export type AssessmentStudyPlanData = z.infer<typeof AssessmentStudyPlanDataSchema>;

export const AssessmentStudyPlanApiResponseSchema = z.object({
  plan: AssessmentStudyPlanDataSchema,
});

// ---------------------------------------------------------------------------
// Deduplication & Consistency Validation
// ---------------------------------------------------------------------------

export function normalizeAssessmentQuestionFingerprint(questionText: string): string {
  return questionText
    .toLowerCase()
    .replace(/[`'".,?!:;()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

const PLACEHOLDER_TEXT_REGEX =
  /\b(tbd|todo|placeholder|insert here|lorem ipsum|n\/a option)\b/i;

function roundNumeric(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function extractNumericTokens(text: string): number[] {
  const matches = text.match(/-?\d+(?:,\d{3})*(?:\.\d+)?/g);
  if (!matches) return [];
  const nums: number[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/,/g, '');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) {
      nums.push(parsed);
    }
  }
  return nums;
}

function numbersRoughlyEqual(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  if (diff <= 0.05) return true;
  const maxAbs = Math.max(Math.abs(a), Math.abs(b), 1);
  return diff / maxAbs <= 0.005;
}

export interface QuestionConsistencyResult {
  valid: boolean;
  reason?: string;
}

/**
 * Verifies option uniqueness, placeholder absence, DI visual integrity, and
 * basic numeric/arithmetic consistency between detailedSolution and the selected
 * correctOptionId before delivering questions to students.
 */
export function verifyAssessmentQuestionConsistency(
  question: AssessmentQuestion,
): QuestionConsistencyResult {
  const seenOptionTexts = new Set<string>();
  const optionIds = new Set<string>();

  for (const opt of question.options) {
    optionIds.add(opt.id);
    const norm = opt.text.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!norm || PLACEHOLDER_TEXT_REGEX.test(norm)) {
      return { valid: false, reason: `Invalid or placeholder option ${opt.id}.` };
    }
    if (seenOptionTexts.has(norm)) {
      return { valid: false, reason: `Duplicate option text detected (${opt.id}).` };
    }
    seenOptionTexts.add(norm);
  }

  for (const requiredId of QUESTION_OPTION_IDS) {
    if (!optionIds.has(requiredId)) {
      return { valid: false, reason: `Missing required option ${requiredId}.` };
    }
  }

  if (PLACEHOLDER_TEXT_REGEX.test(question.questionText)) {
    return { valid: false, reason: 'Question contains placeholder text.' };
  }

  const correctOption = question.options.find(
    (opt) => opt.id === question.correctOptionId,
  );
  if (!correctOption) {
    return { valid: false, reason: 'correctOptionId does not exist in options.' };
  }

  // Validate DI visual dataset structural integrity
  if (question.category === 'Data Interpretation' || question.visualData) {
    const visual = question.visualData;
    if (!visual) {
      return {
        valid: false,
        reason: 'Data Interpretation question is missing structured visualData.',
      };
    }

    const colCount = visual.columns.length;
    for (let rIdx = 0; rIdx < visual.rows.length; rIdx += 1) {
      if (visual.rows[rIdx].length !== colCount) {
        return {
          valid: false,
          reason: `DI table row ${rIdx + 1} has ${visual.rows[rIdx].length} cells instead of ${colCount}.`,
        };
      }
    }

    if (visual.chartType !== 'table') {
      if (visual.categories.length === 0 || visual.series.length === 0) {
        return {
          valid: false,
          reason: `Chart type "${visual.chartType}" requires non-empty categories and series.`,
        };
      }
      for (const s of visual.series) {
        if (s.values.length !== visual.categories.length) {
          return {
            valid: false,
            reason: `Chart series "${s.name}" length (${s.values.length}) mismatches categories (${visual.categories.length}).`,
          };
        }
      }
    }
  }

  // Deterministic math/solution consistency verification for Quantitative & DI
  if (
    question.category === 'Quantitative Aptitude' ||
    question.category === 'Data Interpretation' ||
    question.subType === 'calculation'
  ) {
    const optionNums = extractNumericTokens(correctOption.text);
    if (optionNums.length === 1) {
      const optionValue = optionNums[0];
      // Look for an explicit final "= <number>" or "Answer: <number>" in detailedSolution
      const trailingLines = question.detailedSolution
        .split(/\n|\.(?=\s|$)/)
        .map((line) => line.trim())
        .filter(Boolean);
      const lastRelevantLine = trailingLines[trailingLines.length - 1] ?? '';
      const eqMatch = lastRelevantLine.match(
        /(?:=|is|answer[:\s]+)\s*[$₹€]?\s*(-?\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:%|km\/h|m\/s|hrs?|hours?|days?|years?|units?|lakhs?|crores?)?$/i,
      );
      if (eqMatch) {
        const solvedNumber = Number(eqMatch[1].replace(/,/g, ''));
        if (Number.isFinite(solvedNumber) && !numbersRoughlyEqual(solvedNumber, optionValue)) {
          // Ensure it wasn't just matching an integer fraction numerator/denominator when option has a ratio like "3:4"
          if (!correctOption.text.includes(':')) {
            return {
              valid: false,
              reason: `Solution final value (${solvedNumber}) does not match correct option (${correctOption.text}).`,
            };
          }
        }
      }

      // Check whether any incorrect option holds the exact same standalone number without distinct unit
      for (const other of question.options) {
        if (other.id === correctOption.id) continue;
        const otherNums = extractNumericTokens(other.text);
        if (
          otherNums.length === 1 &&
          numbersRoughlyEqual(otherNums[0], optionValue) &&
          other.text.replace(/[\d.,\s]/g, '').toLowerCase() ===
            correctOption.text.replace(/[\d.,\s]/g, '').toLowerCase()
        ) {
          return {
            valid: false,
            reason: `Options ${correctOption.id} and ${other.id} represent identical values.`,
          };
        }
      }
    }
  }

  return { valid: true };
}

// ---------------------------------------------------------------------------
// Strictly Deterministic Automatic Scoring Engine
// ---------------------------------------------------------------------------

export function computeDeterministicAssessmentScore(params: {
  questions: AssessmentQuestion[];
  responses: AssessmentResponseInput[];
  config: Pick<
    AssessmentConfig,
    'negativeMarkingEnabled' | 'negativeMarkRatio' | 'durationMinutes'
  >;
  elapsedSeconds: number;
}): {
  metrics: DeterministicAssessmentMetrics;
  questionReviews: AssessmentQuestionReviewItem[];
} {
  const { questions, responses, config, elapsedSeconds } = params;
  const responseByQId = new Map(responses.map((r) => [r.questionId, r]));

  let attemptedCount = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let totalMarks = 0;
  let grossMarksObtained = 0;
  let negativeMarksDeducted = 0;
  let sumAttemptedTimeSec = 0;
  let sumEstimatedTimeSec = 0;
  let rushedIncorrectCount = 0;
  const slowQuestionIds: string[] = [];

  const topicMap = new Map<
    string,
    {
      topic: string;
      category: string;
      total: number;
      attempted: number;
      correct: number;
      incorrect: number;
      unanswered: number;
      timeSec: number;
    }
  >();

  const diffMap = new Map<
    AssessmentDifficulty,
    {
      difficulty: AssessmentDifficulty;
      total: number;
      attempted: number;
      correct: number;
      incorrect: number;
      unanswered: number;
    }
  >();
  for (const d of ASSESSMENT_DIFFICULTIES) {
    diffMap.set(d, {
      difficulty: d,
      total: 0,
      attempted: 0,
      correct: 0,
      incorrect: 0,
      unanswered: 0,
    });
  }

  const questionReviews: AssessmentQuestionReviewItem[] = [];

  for (const q of questions) {
    const resp = responseByQId.get(q.questionId);
    const selectedOptionId = resp?.selectedOptionId ?? null;
    const isAttempted = selectedOptionId !== null;
    const isCorrect = isAttempted && selectedOptionId === q.correctOptionId;
    const markedForReview = Boolean(resp?.markedForReview);
    const timeSpentSec = Math.max(
      0,
      Math.min(config.durationMinutes * 60 + 60, Math.round(resp?.timeSpentSec ?? 0)),
    );

    const marks = q.marks || 1;
    totalMarks += marks;
    sumEstimatedTimeSec += q.estimatedTimeSec || 60;

    let marksAwarded = 0;
    if (isAttempted) {
      attemptedCount += 1;
      sumAttemptedTimeSec += timeSpentSec;
      if (isCorrect) {
        correctCount += 1;
        marksAwarded = marks;
        grossMarksObtained += marks;
      } else {
        incorrectCount += 1;
        if (config.negativeMarkingEnabled) {
          const deduction = roundNumeric(marks * config.negativeMarkRatio, 2);
          negativeMarksDeducted = roundNumeric(negativeMarksDeducted + deduction, 2);
          marksAwarded = -deduction;
        }
        if (timeSpentSec > 0 && timeSpentSec < (q.estimatedTimeSec || 60) * 0.4) {
          rushedIncorrectCount += 1;
        }
      }
    } else {
      unansweredCount += 1;
    }

    if (timeSpentSec > (q.estimatedTimeSec || 60) * 1.75) {
      slowQuestionIds.push(q.questionId);
    }

    const existingTopic = topicMap.get(q.topic) ?? {
      topic: q.topic,
      category: q.category,
      total: 0,
      attempted: 0,
      correct: 0,
      incorrect: 0,
      unanswered: 0,
      timeSec: 0,
    };
    existingTopic.total += 1;
    if (isAttempted) {
      existingTopic.attempted += 1;
      existingTopic.timeSec += timeSpentSec;
      if (isCorrect) existingTopic.correct += 1;
      else existingTopic.incorrect += 1;
    } else {
      existingTopic.unanswered += 1;
    }
    topicMap.set(q.topic, existingTopic);

    const existingDiff = diffMap.get(q.difficulty)!;
    existingDiff.total += 1;
    if (isAttempted) {
      existingDiff.attempted += 1;
      if (isCorrect) existingDiff.correct += 1;
      else existingDiff.incorrect += 1;
    } else {
      existingDiff.unanswered += 1;
    }

    questionReviews.push({
      questionId: q.questionId,
      order: q.order,
      category: q.category,
      topic: q.topic,
      difficulty: q.difficulty,
      subType: q.subType,
      passageText: q.passageText,
      codeSnippet: q.codeSnippet,
      visualData: q.visualData,
      questionText: q.questionText,
      options: q.options,
      selectedOptionId,
      correctOptionId: q.correctOptionId,
      isAttempted,
      isCorrect,
      markedForReview,
      timeSpentSec,
      estimatedTimeSec: q.estimatedTimeSec,
      marks,
      marksAwarded,
      detailedSolution: q.detailedSolution,
      formula: q.formula,
      explanation: q.explanation,
      localizedExplanation: q.localizedExplanation,
      alternativeMethod: q.alternativeMethod,
    });
  }

  const totalQuestions = questions.length;
  const marksObtained = roundNumeric(grossMarksObtained - negativeMarksDeducted, 2);
  const scorePercentage =
    totalMarks > 0
      ? Math.max(0, Math.min(100, roundNumeric((marksObtained / totalMarks) * 100, 1)))
      : 0;
  const accuracyPercentage =
    attemptedCount > 0 ? roundNumeric((correctCount / attemptedCount) * 100, 1) : 0;
  const completionPercentage =
    totalQuestions > 0 ? roundNumeric((attemptedCount / totalQuestions) * 100, 1) : 0;

  const clampedTotalTimeSec = Math.max(
    0,
    Math.min(config.durationMinutes * 60, Math.round(elapsedSeconds)),
  );
  const averageResponseTimeSec =
    attemptedCount > 0
      ? roundNumeric(
          (sumAttemptedTimeSec > 0 ? sumAttemptedTimeSec : clampedTotalTimeSec) /
            attemptedCount,
          1,
        )
      : 0;

  const topicBreakdown: TopicPerformanceBreakdown[] = Array.from(topicMap.values())
    .map((t) => ({
      topic: t.topic,
      category: t.category,
      total: t.total,
      attempted: t.attempted,
      correct: t.correct,
      incorrect: t.incorrect,
      unanswered: t.unanswered,
      accuracyPct:
        t.attempted > 0 ? roundNumeric((t.correct / t.attempted) * 100, 1) : 0,
      avgTimeSec:
        t.attempted > 0 ? roundNumeric(t.timeSec / t.attempted, 1) : 0,
    }))
    .sort((a, b) => a.topic.localeCompare(b.topic));

  const difficultyBreakdown: DifficultyPerformanceBreakdown[] = Array.from(
    diffMap.values(),
  )
    .filter((d) => d.total > 0)
    .map((d) => ({
      ...d,
      accuracyPct:
        d.attempted > 0 ? roundNumeric((d.correct / d.attempted) * 100, 1) : 0,
    }));

  const attemptedTopics = topicBreakdown.filter((t) => t.attempted > 0);
  const strongestTopics = [...attemptedTopics]
    .filter((t) => t.accuracyPct >= 70)
    .sort((a, b) => b.accuracyPct - a.accuracyPct || b.correct - a.correct)
    .slice(0, 4)
    .map((t) => t.topic);

  const weakestTopics = [...topicBreakdown]
    .filter((t) => t.accuracyPct < 70 || t.unanswered === t.total)
    .sort((a, b) => a.accuracyPct - b.accuracyPct || b.incorrect - a.incorrect)
    .slice(0, 5)
    .map((t) => t.topic);

  const avgEstimatedTimeSec =
    totalQuestions > 0 ? roundNumeric(sumEstimatedTimeSec / totalQuestions, 1) : 60;

  let pacingSummary =
    'Steady time distribution across attempted questions relative to benchmark solving times.';
  if (attemptedCount === 0) {
    pacingSummary = 'No questions were attempted during this assessment.';
  } else if (rushedIncorrectCount >= Math.max(2, Math.ceil(attemptedCount * 0.25))) {
    pacingSummary = `${rushedIncorrectCount} incorrect response(s) took under 40% of estimated solving time—slow down on calculation checks before locking answers.`;
  } else if (averageResponseTimeSec > avgEstimatedTimeSec * 1.35) {
    pacingSummary = `Average response time (${averageResponseTimeSec}s) exceeded the ${avgEstimatedTimeSec}s target pace; mark lengthy items for review and revisit after securing quick wins.`;
  } else if (unansweredCount > Math.ceil(totalQuestions * 0.25)) {
    pacingSummary = `${unansweredCount} question(s) remained unanswered at submission; tighten per-question timeboxes on tougher items.`;
  }

  const recommendedImprovementPlan: string[] = [];
  if (weakestTopics.length > 0) {
    recommendedImprovementPlan.push(
      `Prioritize targeted concept & formula drills on: ${weakestTopics.slice(0, 3).join(', ')}.`,
    );
  }
  if (incorrectCount > 0) {
    recommendedImprovementPlan.push(
      `Use Solution Review to re-solve the ${incorrectCount} missed question(s) step-by-step and retry them in Practice Mode.`,
    );
  }
  if (config.negativeMarkingEnabled && negativeMarksDeducted > 0) {
    recommendedImprovementPlan.push(
      `${negativeMarksDeducted} mark(s) were deducted for incorrect guesses; avoid blind elimination below 50/50 certainty in negative-marked tests.`,
    );
  }
  if (recommendedImprovementPlan.length === 0) {
    recommendedImprovementPlan.push(
      'Strong overall accuracy across attempted topics—step up difficulty or attempt a Mixed Placement timed test next.',
    );
  }

  return {
    metrics: {
      totalQuestions,
      attemptedCount,
      correctCount,
      incorrectCount,
      unansweredCount,
      totalMarks,
      grossMarksObtained,
      negativeMarksDeducted,
      marksObtained,
      scorePercentage,
      accuracyPercentage,
      completionPercentage,
      totalTimeSpentSec: clampedTotalTimeSec,
      averageResponseTimeSec,
      strongestTopics,
      weakestTopics,
      topicBreakdown,
      difficultyBreakdown,
      timeManagementAnalysis: {
        pacingSummary,
        averageEstimatedTimeSec: avgEstimatedTimeSec,
        averageActualTimeSec: averageResponseTimeSec,
        rushedIncorrectCount,
        slowQuestionIds,
      },
      recommendedImprovementPlan,
    },
    questionReviews,
  };
}
