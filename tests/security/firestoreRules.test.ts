import fs from 'node:fs';
import path from 'node:path';
import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  SYNTHETIC_RECRUITER_UID,
  SYNTHETIC_SECOND_STUDENT_UID,
  SYNTHETIC_STUDENT_UID,
  TEST_PROJECT_ID,
} from '../fixtures/syntheticAuthFixtures';
import { SYNTHETIC_GEMINI_ANALYSIS_RESULT } from '../fixtures/syntheticResumeFixtures';
import {
  SYNTHETIC_SKILL_GAP_RECORD,
  createSyntheticRoadmapData,
} from '../fixtures/syntheticCareerChainFixtures';

const [emulatorHost, emulatorPortStr] = (
  process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8088'
).split(':');
const emulatorPort = Number(emulatorPortStr) || 8088;

async function isFirestoreEmulatorRunning(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 300);
    const res = await fetch(
      `http://${emulatorHost}:${emulatorPort}/emulator/v1/projects/${TEST_PROJECT_ID}/databases/(default)`,
      { signal: controller.signal },
    );
    clearTimeout(timer);
    const ct = res.headers.get('content-type') ?? '';
    return ct.includes('application/json');
  } catch {
    return false;
  }
}

const emulatorAvailable = await isFirestoreEmulatorRunning();
const requireEmulator = process.env.REQUIRE_FIRESTORE_EMULATOR === '1';

if (!emulatorAvailable && !requireEmulator) {
  console.info(
    `[firestoreRules.test] Firestore Emulator not running on ${emulatorHost}:${emulatorPort} (requires Java). Skipping live emulator assertions cleanly.`,
  );
}

describe.skipIf(!emulatorAvailable && !requireEmulator)(
  'Cloud Firestore Security Rules Verification (Emulator)',
  () => {
    let testEnv: RulesTestEnvironment;

    beforeAll(async () => {
      const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
      testEnv = await initializeTestEnvironment({
        projectId: TEST_PROJECT_ID,
        firestore: {
          rules,
          host: emulatorHost,
          port: emulatorPort,
        },
      });
    });

    beforeEach(async () => {
      await testEnv.clearFirestore();
    });

    afterAll(async () => {
      if (testEnv) {
        await testEnv.cleanup();
      }
    });

    it('denies unauthenticated reads and writes across users and subcollections', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      await assertFails(getDoc(doc(unauthDb, 'users', SYNTHETIC_STUDENT_UID)));
      await assertFails(
        setDoc(doc(unauthDb, 'users', SYNTHETIC_STUDENT_UID), {
          uid: SYNTHETIC_STUDENT_UID,
          fullName: 'Anon',
          email: 'anon@example.com',
          role: 'student',
          institution: 'Uni',
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    });

    it('denies cross-student profile reads and prevents self-role escalation on profile update', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', SYNTHETIC_STUDENT_UID), {
          uid: SYNTHETIC_STUDENT_UID,
          fullName: 'Jordan Student',
          email: 'jordan@example.edu',
          role: 'student',
          institution: 'Synthetic Tech',
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      const otherStudentDb = testEnv
        .authenticatedContext(SYNTHETIC_SECOND_STUDENT_UID, { email_verified: true })
        .firestore();
      await assertFails(getDoc(doc(otherStudentDb, 'users', SYNTHETIC_STUDENT_UID)));

      const studentDb = testEnv
        .authenticatedContext(SYNTHETIC_STUDENT_UID, { email_verified: true })
        .firestore();
      await assertFails(
        updateDoc(doc(studentDb, 'users', SYNTHETIC_STUDENT_UID), {
          role: 'recruiter',
          updatedAt: serverTimestamp(),
        }),
      );

      await assertSucceeds(
        updateDoc(doc(studentDb, 'users', SYNTHETIC_STUDENT_UID), {
          fullName: 'Jordan Updated',
          updatedAt: serverTimestamp(),
        }),
      );
    });

    it('rejects unverified users and recruiters from creating student resumeAnalyses', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', SYNTHETIC_RECRUITER_UID), {
          uid: SYNTHETIC_RECRUITER_UID,
          fullName: 'Taylor Recruiter',
          email: 'taylor@example.com',
          role: 'recruiter',
          institution: '',
          companyName: 'Northstar',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      const unverifiedStudentDb = testEnv
        .authenticatedContext(SYNTHETIC_STUDENT_UID, { email_verified: false })
        .firestore();
      await assertFails(
        setDoc(
          doc(unverifiedStudentDb, 'users', SYNTHETIC_STUDENT_UID, 'resumeAnalyses', 'res001'),
          {
            analysisId: 'res001',
            uid: SYNTHETIC_STUDENT_UID,
            fileName: 'resume.pdf',
            targetRole: 'Software Developer',
            results: SYNTHETIC_GEMINI_ANALYSIS_RESULT,
            createdAt: serverTimestamp(),
          },
        ),
      );

      const recruiterDb = testEnv
        .authenticatedContext(SYNTHETIC_RECRUITER_UID, { email_verified: true })
        .firestore();
      await assertFails(
        setDoc(
          doc(recruiterDb, 'users', SYNTHETIC_RECRUITER_UID, 'resumeAnalyses', 'res001'),
          {
            analysisId: 'res001',
            uid: SYNTHETIC_RECRUITER_UID,
            fileName: 'resume.pdf',
            targetRole: 'Software Developer',
            results: SYNTHETIC_GEMINI_ANALYSIS_RESULT,
            createdAt: serverTimestamp(),
          },
        ),
      );
    });

    it('enforces parent chain linkage and atomic batch roadmap + progress creation for verified students', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', SYNTHETIC_STUDENT_UID), {
          uid: SYNTHETIC_STUDENT_UID,
          fullName: 'Jordan Student',
          email: 'jordan@example.edu',
          role: 'student',
          institution: 'Synthetic Tech',
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      const studentDb = testEnv
        .authenticatedContext(SYNTHETIC_STUDENT_UID, { email_verified: true })
        .firestore();

      // Orphan skillGap without resumeAnalyses fails
      await assertFails(
        setDoc(
          doc(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'skillGapAnalyses', 'gap001'),
          {
            analysisId: 'gap001',
            uid: SYNTHETIC_STUDENT_UID,
            sourceResumeAnalysisId: 'missingResume',
            sourceFileName: 'resume.pdf',
            targetRole: 'Software Developer',
            coverageMetrics: SYNTHETIC_SKILL_GAP_RECORD.coverageMetrics,
            evaluation: SYNTHETIC_SKILL_GAP_RECORD.evaluation,
            createdAt: serverTimestamp(),
          },
        ),
      );

      // Valid chain: resume -> skillGap -> batch(roadmap + progress)
      await assertSucceeds(
        setDoc(doc(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'resumeAnalyses', 'res001'), {
          analysisId: 'res001',
          uid: SYNTHETIC_STUDENT_UID,
          fileName: 'resume.pdf',
          targetRole: 'Software Developer',
          results: SYNTHETIC_GEMINI_ANALYSIS_RESULT,
          createdAt: serverTimestamp(),
        }),
      );

      await assertSucceeds(
        setDoc(doc(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'skillGapAnalyses', 'gap001'), {
          analysisId: 'gap001',
          uid: SYNTHETIC_STUDENT_UID,
          sourceResumeAnalysisId: 'res001',
          sourceFileName: 'resume.pdf',
          targetRole: 'Software Developer',
          coverageMetrics: SYNTHETIC_SKILL_GAP_RECORD.coverageMetrics,
          evaluation: SYNTHETIC_SKILL_GAP_RECORD.evaluation,
          createdAt: serverTimestamp(),
        }),
      );

      const batch = writeBatch(studentDb);
      const roadmapRef = doc(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'learningRoadmaps', 'rm001');
      const progressRef = doc(
        studentDb,
        'users',
        SYNTHETIC_STUDENT_UID,
        'learningRoadmapProgress',
        'rm001',
      );
      batch.set(roadmapRef, {
        roadmapId: 'rm001',
        uid: SYNTHETIC_STUDENT_UID,
        sourceSkillGapAnalysisId: 'gap001',
        sourceFileName: 'resume.pdf',
        targetRole: 'Software Developer',
        preferences: {
          durationDays: 15,
          dailyHours: 2,
          learningLevel: 'Intermediate',
          learningStyle: 'Balanced',
        },
        roadmap: createSyntheticRoadmapData(15),
        createdAt: serverTimestamp(),
      });
      batch.set(progressRef, {
        roadmapId: 'rm001',
        uid: SYNTHETIC_STUDENT_UID,
        completedTaskIds: [],
        completedMilestoneIds: [],
        completedCapstoneItemIds: [],
        currentDay: 1,
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(batch.commit());

      await assertSucceeds(
        updateDoc(progressRef, {
          completedTaskIds: ['day-1'],
          completedMilestoneIds: [],
          completedCapstoneItemIds: [],
          currentDay: 2,
          updatedAt: serverTimestamp(),
        }),
      );

      const savedProgress = await getDoc(progressRef);
      expect(savedProgress.exists()).toBe(true);
      expect(savedProgress.data()?.completedTaskIds).toEqual(['day-1']);
    });

    it('enforces recruiter company profile ownership, single company doc ID, role check, and shadow-field rejection', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', SYNTHETIC_RECRUITER_UID), {
          uid: SYNTHETIC_RECRUITER_UID,
          fullName: 'Taylor Recruiter',
          email: 'taylor@example.com',
          role: 'recruiter',
          institution: '',
          companyName: 'Northstar Corp',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(ctx.firestore(), 'users', SYNTHETIC_STUDENT_UID), {
          uid: SYNTHETIC_STUDENT_UID,
          fullName: 'Jordan Student',
          email: 'jordan@example.edu',
          role: 'student',
          institution: 'Synthetic Tech',
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      const recruiterDb = testEnv
        .authenticatedContext(SYNTHETIC_RECRUITER_UID, { email_verified: true })
        .firestore();
      const studentDb = testEnv
        .authenticatedContext(SYNTHETIC_STUDENT_UID, { email_verified: true })
        .firestore();

      const validCompanyPayload = {
        uid: SYNTHETIC_RECRUITER_UID,
        companyName: 'Northstar Systems Inc.',
        industry: 'Enterprise Software',
        companySize: '51-200',
        website: 'https://northstar.example.com',
        location: 'Bengaluru, India',
        description:
          'Building cloud software and developer productivity infrastructure for distributed teams.',
        designation: 'Lead Technical Recruiter',
        department: 'Engineering Talent',
        workEmail: 'taylor@northstar.example.com',
        linkedInUrl: 'https://linkedin.com/company/northstar-systems',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      // Duplicate/non-canonical doc ID fails
      await assertFails(
        setDoc(
          doc(recruiterDb, 'users', SYNTHETIC_RECRUITER_UID, 'recruiterProfile', 'company_dup'),
          validCompanyPayload,
        ),
      );

      // Student account cannot create recruiter company profile
      await assertFails(
        setDoc(
          doc(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'recruiterProfile', 'company'),
          {
            ...validCompanyPayload,
            uid: SYNTHETIC_STUDENT_UID,
          },
        ),
      );

      // Shadow field (isVerified: true) fails
      await assertFails(
        setDoc(
          doc(recruiterDb, 'users', SYNTHETIC_RECRUITER_UID, 'recruiterProfile', 'company'),
          {
            ...validCompanyPayload,
            isVerified: true,
          },
        ),
      );

      // Verified recruiter succeeds on canonical singleton doc
      const companyRef = doc(
        recruiterDb,
        'users',
        SYNTHETIC_RECRUITER_UID,
        'recruiterProfile',
        'company',
      );
      await assertSucceeds(setDoc(companyRef, validCompanyPayload));

      // Cross-user read denied
      await assertFails(
        getDoc(doc(studentDb, 'users', SYNTHETIC_RECRUITER_UID, 'recruiterProfile', 'company')),
      );

      // Recruiter update allowed only for mutable fields, regional LinkedIn URL, and server timestamp
      await assertSucceeds(
        updateDoc(companyRef, {
          location: 'Hyderabad, India',
          linkedInUrl: 'https://in.linkedin.com/company/northstar-systems',
          updatedAt: serverTimestamp(),
        }),
      );

      // Unverified recruiter cannot read or write company profile
      const unverifiedRecruiterDb = testEnv
        .authenticatedContext(SYNTHETIC_RECRUITER_UID, { email_verified: false })
        .firestore();
      await assertFails(getDoc(doc(unverifiedRecruiterDb, 'users', SYNTHETIC_RECRUITER_UID, 'recruiterProfile', 'company')));
      await assertFails(
        updateDoc(doc(unverifiedRecruiterDb, 'users', SYNTHETIC_RECRUITER_UID, 'recruiterProfile', 'company'), {
          location: 'Remote',
          updatedAt: serverTimestamp(),
        }),
      );
    });

    it('enforces Stage 3.2 job lifecycle rules, private compensation isolation, and student read restrictions', async () => {
      const otherRecruiterUid = 'syntheticRecruiterUid002';
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', SYNTHETIC_RECRUITER_UID), {
          uid: SYNTHETIC_RECRUITER_UID,
          fullName: 'Taylor Recruiter',
          email: 'taylor@example.com',
          role: 'recruiter',
          institution: '',
          companyName: 'Northstar Systems Inc.',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(ctx.firestore(), 'users', otherRecruiterUid), {
          uid: otherRecruiterUid,
          fullName: 'Morgan Recruiter',
          email: 'morgan@example.com',
          role: 'recruiter',
          institution: '',
          companyName: 'Horizon Labs',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(ctx.firestore(), 'users', SYNTHETIC_STUDENT_UID), {
          uid: SYNTHETIC_STUDENT_UID,
          fullName: 'Jordan Student',
          email: 'jordan@example.edu',
          role: 'student',
          institution: 'Synthetic Tech',
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      const recruiterDb = testEnv
        .authenticatedContext(SYNTHETIC_RECRUITER_UID, { email_verified: true })
        .firestore();
      const otherRecruiterDb = testEnv
        .authenticatedContext(otherRecruiterUid, { email_verified: true })
        .firestore();
      const studentDb = testEnv
        .authenticatedContext(SYNTHETIC_STUDENT_UID, { email_verified: true })
        .firestore();
      const unauthDb = testEnv.unauthenticatedContext().firestore();

      const { Timestamp } = await import('firebase/firestore');
      const futureDeadline = Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const pastDeadline = Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000);

      const basePublishedJob = {
        jobId: 'jobPub001',
        recruiterId: SYNTHETIC_RECRUITER_UID,
        companyName: 'Northstar Systems Inc.',
        title: 'Platform Engineer',
        department: 'Core Platform',
        category: 'Software Engineering',
        employmentType: 'Full-time',
        workplaceType: 'Hybrid',
        location: 'Bengaluru, India',
        vacancies: 2,
        education: "Bachelor's Degree",
        eligibleDegrees: ['B.Tech'],
        graduationYears: [2026],
        experienceMin: 1,
        experienceMax: 3,
        requiredSkills: ['TypeScript', 'React'],
        preferredSkills: ['Docker'],
        softSkills: ['Communication'],
        certifications: [],
        salaryMin: null,
        salaryMax: null,
        stipend: null,
        currency: 'INR',
        salaryFrequency: 'Yearly',
        salaryVisible: false,
        benefits: ['Health Insurance'],
        description: 'Build distributed services and analytics dashboards with strict security.',
        responsibilities: ['Architect scalable web modules'],
        qualifications: ['Strong TypeScript skills'],
        preferredQualifications: [],
        selectionProcess: 'Coding assessment -> Technical panel',
        applicationDeadline: futureDeadline,
        additionalInfo: '',
        status: 'published',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        publishedAt: serverTimestamp(),
        closedAt: null,
      };

      // Student & unauthenticated users cannot create jobs
      await assertFails(
        setDoc(doc(studentDb, 'jobs', 'jobStudentDenied'), {
          ...basePublishedJob,
          jobId: 'jobStudentDenied',
          recruiterId: SYNTHETIC_STUDENT_UID,
        }),
      );
      await assertFails(setDoc(doc(unauthDb, 'jobs', 'jobAnonDenied'), basePublishedJob));

      // Leaking non-null salary on public doc when salaryVisible == false fails
      await assertFails(
        setDoc(doc(recruiterDb, 'jobs', 'jobLeakSalary'), {
          ...basePublishedJob,
          jobId: 'jobLeakSalary',
          salaryMin: 1200000,
        }),
      );

      // Expired deadline cannot be published
      await assertFails(
        setDoc(doc(recruiterDb, 'jobs', 'jobPastDeadline'), {
          ...basePublishedJob,
          jobId: 'jobPastDeadline',
          applicationDeadline: pastDeadline,
        }),
      );

      // Recruiter atomically publishes job with hidden salary + private/compensation
      const publishBatch = writeBatch(recruiterDb);
      publishBatch.set(doc(recruiterDb, 'jobs', 'jobPub001'), basePublishedJob);
      publishBatch.set(doc(recruiterDb, 'jobs', 'jobPub001', 'private', 'compensation'), {
        jobId: 'jobPub001',
        recruiterId: SYNTHETIC_RECRUITER_UID,
        salaryMin: 1200000,
        salaryMax: 1800000,
        stipend: null,
        currency: 'INR',
        salaryFrequency: 'Yearly',
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(publishBatch.commit());

      // Student can read published non-expired job, but NOT private/compensation
      await assertSucceeds(getDoc(doc(studentDb, 'jobs', 'jobPub001')));
      await assertFails(
        getDoc(doc(studentDb, 'jobs', 'jobPub001', 'private', 'compensation')),
      );
      await assertFails(getDoc(doc(unauthDb, 'jobs', 'jobPub001')));

      // Student & recruiter queryable list rules (`allow list`)
      await assertSucceeds(
        getDocs(
          query(
            collection(studentDb, 'jobs'),
            where('status', '==', 'published'),
            where('applicationDeadline', '>', Timestamp.fromMillis(Date.now() + 15_000)),
            orderBy('applicationDeadline', 'asc'),
            limit(50),
          ),
        ),
      );
      await assertSucceeds(
        getDocs(
          query(
            collection(recruiterDb, 'jobs'),
            where('recruiterId', '==', SYNTHETIC_RECRUITER_UID),
            limit(50),
          ),
        ),
      );
      await assertFails(getDocs(query(collection(studentDb, 'jobs'), limit(10))));

      // Another recruiter cannot update or read another recruiter's private compensation
      await assertFails(
        updateDoc(doc(otherRecruiterDb, 'jobs', 'jobPub001'), {
          status: 'closed',
          closedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      await assertFails(
        getDoc(doc(otherRecruiterDb, 'jobs', 'jobPub001', 'private', 'compensation')),
      );

      // Recruiter closes job -> student can no longer read closed job
      await assertSucceeds(
        updateDoc(doc(recruiterDb, 'jobs', 'jobPub001'), {
          status: 'closed',
          closedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      await assertFails(getDoc(doc(studentDb, 'jobs', 'jobPub001')));
    });

    it('enforces student ownership, published active job check, and anti-spoofing on users/{uid}/savedJobs/{jobId}', async () => {
      const { deleteDoc, Timestamp } = await import('firebase/firestore');
      const futureDeadline = Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const pastDeadline = Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000);

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = ctx.firestore();
        await setDoc(doc(adminDb, 'users', SYNTHETIC_RECRUITER_UID), {
          uid: SYNTHETIC_RECRUITER_UID,
          fullName: 'Taylor Recruiter',
          email: 'taylor@example.com',
          role: 'recruiter',
          institution: '',
          companyName: 'Northstar Systems Inc.',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(adminDb, 'users', SYNTHETIC_STUDENT_UID), {
          uid: SYNTHETIC_STUDENT_UID,
          fullName: 'Jordan Student',
          email: 'jordan@example.edu',
          role: 'student',
          institution: 'Synthetic Tech',
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(adminDb, 'users', SYNTHETIC_SECOND_STUDENT_UID), {
          uid: SYNTHETIC_SECOND_STUDENT_UID,
          fullName: 'Alex Student',
          email: 'alex@example.edu',
          role: 'student',
          institution: 'Synthetic Tech',
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const baseJob = {
          recruiterId: SYNTHETIC_RECRUITER_UID,
          companyName: 'Northstar Systems Inc.',
          title: 'Frontend Engineer',
          department: 'Product Engineering',
          category: 'Software Engineering',
          employmentType: 'Full-time',
          workplaceType: 'Remote',
          location: 'Bengaluru, India',
          vacancies: 2,
          education: "Bachelor's Degree",
          eligibleDegrees: ['B.Tech'],
          graduationYears: [2026],
          experienceMin: 0,
          experienceMax: 2,
          requiredSkills: ['React', 'TypeScript'],
          preferredSkills: [],
          softSkills: [],
          certifications: [],
          salaryMin: 800000,
          salaryMax: 1200000,
          stipend: null,
          currency: 'INR',
          salaryFrequency: 'Yearly',
          salaryVisible: true,
          benefits: [],
          description: 'Build accessible web applications with React and TypeScript.',
          responsibilities: ['Develop UI workflows'],
          qualifications: ['React and TypeScript fundamentals'],
          preferredQualifications: [],
          selectionProcess: 'Coding round -> Interview',
          additionalInfo: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          publishedAt: serverTimestamp(),
          closedAt: null,
        };

        await setDoc(doc(adminDb, 'jobs', 'jobActive01'), {
          ...baseJob,
          jobId: 'jobActive01',
          status: 'published',
          applicationDeadline: futureDeadline,
        });
        await setDoc(doc(adminDb, 'jobs', 'jobDraft01'), {
          ...baseJob,
          jobId: 'jobDraft01',
          status: 'draft',
          publishedAt: null,
          applicationDeadline: futureDeadline,
        });
        await setDoc(doc(adminDb, 'jobs', 'jobExpired01'), {
          ...baseJob,
          jobId: 'jobExpired01',
          status: 'published',
          applicationDeadline: pastDeadline,
        });
      });

      const studentDb = testEnv
        .authenticatedContext(SYNTHETIC_STUDENT_UID, { email_verified: true })
        .firestore();
      const otherStudentDb = testEnv
        .authenticatedContext(SYNTHETIC_SECOND_STUDENT_UID, { email_verified: true })
        .firestore();
      const recruiterDb = testEnv
        .authenticatedContext(SYNTHETIC_RECRUITER_UID, { email_verified: true })
        .firestore();

      const validBookmark = {
        jobId: 'jobActive01',
        uid: SYNTHETIC_STUDENT_UID,
        jobTitle: 'Frontend Engineer',
        companyName: 'Northstar Systems Inc.',
        location: 'Bengaluru, India',
        employmentType: 'Full-time',
        workplaceType: 'Remote',
        applicationDeadline: futureDeadline,
        savedAt: serverTimestamp(),
      };

      // Draft or expired job cannot be saved
      await assertFails(
        setDoc(doc(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'savedJobs', 'jobDraft01'), {
          ...validBookmark,
          jobId: 'jobDraft01',
        }),
      );
      await assertFails(
        setDoc(doc(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'savedJobs', 'jobExpired01'), {
          ...validBookmark,
          jobId: 'jobExpired01',
          applicationDeadline: pastDeadline,
        }),
      );

      // Spoofed title or companyName rejected
      await assertFails(
        setDoc(doc(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'savedJobs', 'jobActive01'), {
          ...validBookmark,
          jobTitle: 'Spoofed Title',
        }),
      );

      // Recruiter account cannot save student bookmarks
      await assertFails(
        setDoc(doc(recruiterDb, 'users', SYNTHETIC_RECRUITER_UID, 'savedJobs', 'jobActive01'), {
          ...validBookmark,
          uid: SYNTHETIC_RECRUITER_UID,
        }),
      );

      // Verified student saves valid published future job
      const savedRef = doc(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'savedJobs', 'jobActive01');
      await assertSucceeds(setDoc(savedRef, validBookmark));

      // Cross-student read and delete blocked
      await assertFails(
        getDoc(doc(otherStudentDb, 'users', SYNTHETIC_STUDENT_UID, 'savedJobs', 'jobActive01')),
      );
      await assertFails(
        deleteDoc(doc(otherStudentDb, 'users', SYNTHETIC_STUDENT_UID, 'savedJobs', 'jobActive01')),
      );

      // Owner can update? No (immutable bookmark doc, delete/create instead)
      await assertFails(
        updateDoc(savedRef, {
          jobTitle: 'Updated',
        }),
      );

      // Owner can read, list (filtered by uid), and delete bookmark; cross-user list denied
      await assertSucceeds(getDoc(savedRef));
      await assertSucceeds(
        getDocs(
          query(
            collection(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'savedJobs'),
            where('uid', '==', SYNTHETIC_STUDENT_UID),
            limit(50),
          ),
        ),
      );
      await assertFails(
        getDocs(
          query(
            collection(otherStudentDb, 'users', SYNTHETIC_STUDENT_UID, 'savedJobs'),
            where('uid', '==', SYNTHETIC_STUDENT_UID),
            limit(50),
          ),
        ),
      );
      await assertSucceeds(deleteDoc(savedRef));
    });

    it('enforces strict student ownership, verified email, published job & resume references, and immutability on users/{uid}/jobMatchAnalyses/{analysisId}', async () => {
      const futureDeadline = Timestamp.fromMillis(Date.now() + 7 * 86_400_000);
      const pastDeadline = Timestamp.fromMillis(Date.now() - 86_400_000);

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = ctx.firestore();
        await setDoc(doc(adminDb, 'users', SYNTHETIC_RECRUITER_UID), {
          uid: SYNTHETIC_RECRUITER_UID,
          fullName: 'Taylor Recruiter',
          email: 'taylor@example-corp.com',
          role: 'recruiter',
          institution: '',
          companyName: 'Northstar Systems Inc.',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(adminDb, 'users', SYNTHETIC_STUDENT_UID), {
          uid: SYNTHETIC_STUDENT_UID,
          fullName: 'Jordan Student',
          email: 'jordan@example.edu',
          role: 'student',
          institution: 'Synthetic Tech',
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(adminDb, 'users', SYNTHETIC_SECOND_STUDENT_UID), {
          uid: SYNTHETIC_SECOND_STUDENT_UID,
          fullName: 'Alex Student',
          email: 'alex@example.edu',
          role: 'student',
          institution: 'Synthetic Tech',
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(
          doc(adminDb, 'users', SYNTHETIC_STUDENT_UID, 'resumeAnalyses', 'resValid01'),
          {
            analysisId: 'resValid01',
            uid: SYNTHETIC_STUDENT_UID,
            fileName: 'Jordan_Resume.pdf',
            targetRole: 'Frontend Engineer',
            results: {
              overallScore: 86,
              roleRelevanceScore: 88,
              resumeStructureScore: 84,
              projectExperienceScore: 82,
              technicalSkills: ['React', 'TypeScript'],
              softSkills: ['Communication'],
              educationSummary: 'B.Tech CS (2026)',
              projectExperience: ['Web Portal'],
              workExperience: ['Intern'],
              strengths: ['React'],
              weaknesses: ['Kubernetes'],
              matchingSkills: ['React'],
              missingSkills: ['Kubernetes'],
              recommendations: ['Practice Kubernetes'],
              rubricNote: 'Rubric note',
            },
            createdAt: serverTimestamp(),
          },
        );
        const baseJob = {
          recruiterId: SYNTHETIC_RECRUITER_UID,
          companyName: 'Northstar Systems Inc.',
          title: 'Frontend Engineer',
          department: 'Product Engineering',
          category: 'Software Engineering',
          employmentType: 'Full-time',
          workplaceType: 'Remote',
          location: 'Bengaluru, India',
          vacancies: 2,
          education: "Bachelor's Degree",
          eligibleDegrees: ['B.Tech'],
          graduationYears: [2026],
          experienceMin: 0,
          experienceMax: 2,
          requiredSkills: ['React', 'TypeScript'],
          preferredSkills: [],
          softSkills: [],
          certifications: [],
          salaryMin: 800000,
          salaryMax: 1200000,
          stipend: null,
          currency: 'INR',
          salaryFrequency: 'Yearly',
          salaryVisible: true,
          benefits: [],
          description: 'Build accessible web applications with React and TypeScript.',
          responsibilities: ['Develop UI workflows'],
          qualifications: ['React and TypeScript fundamentals'],
          preferredQualifications: [],
          selectionProcess: 'Coding round -> Interview',
          additionalInfo: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          publishedAt: serverTimestamp(),
          closedAt: null,
        };
        await setDoc(doc(adminDb, 'jobs', 'jobMatchActive01'), {
          ...baseJob,
          jobId: 'jobMatchActive01',
          status: 'published',
          applicationDeadline: futureDeadline,
        });
        await setDoc(doc(adminDb, 'jobs', 'jobMatchClosed01'), {
          ...baseJob,
          jobId: 'jobMatchClosed01',
          status: 'closed',
          closedAt: serverTimestamp(),
          applicationDeadline: pastDeadline,
        });
      });

      const studentDb = testEnv
        .authenticatedContext(SYNTHETIC_STUDENT_UID, { email_verified: true })
        .firestore();
      const unverifiedDb = testEnv
        .authenticatedContext(SYNTHETIC_STUDENT_UID, { email_verified: false })
        .firestore();
      const otherStudentDb = testEnv
        .authenticatedContext(SYNTHETIC_SECOND_STUDENT_UID, { email_verified: true })
        .firestore();
      const recruiterDb = testEnv
        .authenticatedContext(SYNTHETIC_RECRUITER_UID, { email_verified: true })
        .firestore();

      const validMatchDoc = {
        analysisId: 'matchDoc01',
        uid: SYNTHETIC_STUDENT_UID,
        jobId: 'jobMatchActive01',
        jobTitle: 'Frontend Engineer',
        companyName: 'Northstar Systems Inc.',
        employmentType: 'Full-time',
        workplaceType: 'Remote',
        location: 'Bengaluru, India',
        jobStatusAtAnalysis: 'published',
        applicationDeadline: futureDeadline,
        sourceResumeAnalysisId: 'resValid01',
        sourceResumeFileName: 'Jordan_Resume.pdf',
        targetRole: 'Frontend Engineer',
        algorithmVersion: '3.4.0',
        resumeVersion: 'abcd1234',
        jobVersion: 'ef567890',
        compatibilityScore: 88,
        compatibilityBand: 'Very High Compatibility',
        evidenceCoverage: 95,
        meetsMandatoryRequirements: true,
        scoreBreakdown: {
          overallScore: 88,
          compatibilityBand: 'Very High Compatibility',
          evidenceCoverage: 95,
          meetsMandatoryRequirements: true,
          eligibilityConcerns: [],
          matchedRequiredSkills: ['React', 'TypeScript'],
          missingRequiredSkills: [],
          matchedPreferredSkills: [],
          missingPreferredSkills: [],
          matchedSoftSkills: [],
          missingSoftSkills: [],
          criteria: [
            {
              key: 'requiredSkills',
              label: 'Required Technical Skills',
              weight: 40,
              applicable: true,
              status: 'matched',
              earnedPoints: 40,
              maxPoints: 40,
              evidenceSummary: 'Matched 2 of 2.',
              matchedItems: ['React', 'TypeScript'],
              missingItems: [],
            },
            {
              key: 'preferredSkills',
              label: 'Preferred Technical Skills',
              weight: 15,
              applicable: false,
              status: 'not_specified',
              earnedPoints: 0,
              maxPoints: 15,
              evidenceSummary: 'None',
              matchedItems: [],
              missingItems: [],
            },
            {
              key: 'education',
              label: 'Education',
              weight: 15,
              applicable: true,
              status: 'matched',
              earnedPoints: 15,
              maxPoints: 15,
              evidenceSummary: 'Matched',
              matchedItems: ["Bachelor's Degree"],
              missingItems: [],
            },
            {
              key: 'experience',
              label: 'Experience',
              weight: 15,
              applicable: true,
              status: 'matched',
              earnedPoints: 15,
              maxPoints: 15,
              evidenceSummary: 'Matched',
              matchedItems: [],
              missingItems: [],
            },
            {
              key: 'softSkills',
              label: 'Soft Skills',
              weight: 10,
              applicable: false,
              status: 'not_specified',
              earnedPoints: 0,
              maxPoints: 10,
              evidenceSummary: 'None',
              matchedItems: [],
              missingItems: [],
            },
            {
              key: 'workplaceLocation',
              label: 'Workplace',
              weight: 5,
              applicable: true,
              status: 'missing_evidence',
              earnedPoints: 0,
              maxPoints: 5,
              evidenceSummary: 'Not set',
              matchedItems: [],
              missingItems: [],
            },
          ],
        },
        aiExplanation: {
          overallSummary: 'Strong match backed by React and TypeScript projects.',
          advisoryDisclaimer: 'Advisory notice: decisions are made by humans.',
          recommendationReasons: ['Matched required React and TypeScript skills.'],
          evidencedMatchingSkills: ['React', 'TypeScript'],
          missingOrUnverifiedSkills: [],
          eligibilityConcerns: [],
          relevantProjectExperience: ['Web Portal'],
          suggestedResumeImprovements: ['Add measurable impact'],
          recommendedLearningPriorities: [],
          practicalPreparationActivities: ['Review React performance patterns'],
        },
        createdAt: serverTimestamp(),
      };

      const matchRef = doc(
        studentDb,
        'users',
        SYNTHETIC_STUDENT_UID,
        'jobMatchAnalyses',
        'matchDoc01',
      );

      // Unverified email denied
      await assertFails(
        setDoc(
          doc(unverifiedDb, 'users', SYNTHETIC_STUDENT_UID, 'jobMatchAnalyses', 'matchDoc01'),
          validMatchDoc,
        ),
      );

      // Recruiter denied
      await assertFails(
        setDoc(
          doc(recruiterDb, 'users', SYNTHETIC_RECRUITER_UID, 'jobMatchAnalyses', 'matchDoc01'),
          { ...validMatchDoc, uid: SYNTHETIC_RECRUITER_UID },
        ),
      );

      // Missing sourceResumeAnalysisId or closed job denied
      await assertFails(
        setDoc(matchRef, {
          ...validMatchDoc,
          sourceResumeAnalysisId: 'nonexistentResume',
        }),
      );
      await assertFails(
        setDoc(matchRef, {
          ...validMatchDoc,
          jobId: 'jobMatchClosed01',
        }),
      );

      // Valid student write succeeds
      await assertSucceeds(setDoc(matchRef, validMatchDoc));

      // Updates denied (immutable snapshot), cross-student read/list/delete denied
      await assertFails(updateDoc(matchRef, { compatibilityScore: 100 }));
      await assertFails(
        getDoc(
          doc(otherStudentDb, 'users', SYNTHETIC_STUDENT_UID, 'jobMatchAnalyses', 'matchDoc01'),
        ),
      );
      await assertFails(
        getDocs(
          query(
            collection(otherStudentDb, 'users', SYNTHETIC_STUDENT_UID, 'jobMatchAnalyses'),
            where('uid', '==', SYNTHETIC_STUDENT_UID),
            limit(60),
          ),
        ),
      );
      await assertFails(
        deleteDoc(
          doc(otherStudentDb, 'users', SYNTHETIC_STUDENT_UID, 'jobMatchAnalyses', 'matchDoc01'),
        ),
      );

      // Owner get, list, delete succeed
      await assertSucceeds(getDoc(matchRef));
      await assertSucceeds(
        getDocs(
          query(
            collection(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'jobMatchAnalyses'),
            where('uid', '==', SYNTHETIC_STUDENT_UID),
            limit(60),
          ),
        ),
      );
      await assertSucceeds(deleteDoc(matchRef));
    });

    it('enforces Stage 3.5 application rules, private PDF resume isolation, external tracker, and notifications', async () => {
      const futureDeadline = Timestamp.fromMillis(Date.now() + 7 * 86_400_000);
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = ctx.firestore();
        await setDoc(doc(adminDb, 'users', SYNTHETIC_RECRUITER_UID), {
          uid: SYNTHETIC_RECRUITER_UID,
          fullName: 'Taylor Recruiter',
          email: 'taylor@example.com',
          role: 'recruiter',
          institution: '',
          companyName: 'Northstar Systems Inc.',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(adminDb, 'users', SYNTHETIC_STUDENT_UID), {
          uid: SYNTHETIC_STUDENT_UID,
          fullName: 'Jordan Student',
          email: 'jordan@example.edu',
          role: 'student',
          institution: 'Synthetic Tech',
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(adminDb, 'jobs', 'jobApp01'), {
          jobId: 'jobApp01',
          recruiterId: SYNTHETIC_RECRUITER_UID,
          companyName: 'Northstar Systems Inc.',
          title: 'Backend Engineer',
          department: 'Platform',
          category: 'Software Engineering',
          employmentType: 'Full-time',
          workplaceType: 'Remote',
          location: 'Bengaluru, India',
          vacancies: 1,
          education: "Bachelor's Degree",
          eligibleDegrees: ['B.Tech'],
          graduationYears: [2026],
          experienceMin: 0,
          experienceMax: 2,
          requiredSkills: ['TypeScript'],
          preferredSkills: [],
          softSkills: [],
          certifications: [],
          salaryMin: null,
          salaryMax: null,
          stipend: null,
          currency: 'INR',
          salaryFrequency: 'Yearly',
          salaryVisible: false,
          benefits: [],
          description: 'Build reliable backend APIs.',
          responsibilities: ['API development'],
          qualifications: ['TypeScript'],
          preferredQualifications: [],
          selectionProcess: 'Interview',
          applicationDeadline: futureDeadline,
          additionalInfo: '',
          status: 'published',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          publishedAt: serverTimestamp(),
          closedAt: null,
        });
      });

      const studentDb = testEnv
        .authenticatedContext(SYNTHETIC_STUDENT_UID, { email_verified: true })
        .firestore();
      const otherStudentDb = testEnv
        .authenticatedContext(SYNTHETIC_SECOND_STUDENT_UID, { email_verified: true })
        .firestore();
      const recruiterDb = testEnv
        .authenticatedContext(SYNTHETIC_RECRUITER_UID, { email_verified: true })
        .firestore();

      const appId = `${SYNTHETIC_STUDENT_UID}__jobApp01`;
      const appRef = doc(studentDb, 'applications', appId);
      const validAppDoc = {
        applicationId: appId,
        jobId: 'jobApp01',
        recruiterId: SYNTHETIC_RECRUITER_UID,
        studentId: SYNTHETIC_STUDENT_UID,
        jobTitle: 'Backend Engineer',
        companyName: 'Northstar Systems Inc.',
        location: 'Bengaluru, India',
        employmentType: 'Full-time',
        workplaceType: 'Remote',
        applicationDeadlineMs: futureDeadline.toMillis(),
        applicantDetails: {
          fullName: 'Jordan Student',
          email: 'jordan@example.edu',
          contactNumber: '+91 98765 43210',
          university: 'Synthetic Tech',
          degreeSpecialization: 'B.Tech CS',
          graduationYear: 2026,
          relevantSkills: ['TypeScript'],
          portfolioUrl: '',
          githubUrl: '',
          linkedInUrl: '',
          availability: 'Immediately',
          consentSharedWithRecruiter: true,
        },
        resumeReference: {
          mode: 'uploaded_pdf',
          fileName: 'Resume.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1200,
          resumeAnalysisId: null,
          resumeScore: null,
          targetRole: null,
          hasPrivateFile: true,
        },
        coverLetter: 'Excited to apply for the Backend Engineer role with TypeScript experience.',
        compatibilityScore: 84,
        eligibilitySummary: {
          passedMandatoryChecks: true,
          advisoryNotes: [],
        },
        status: 'Submitted',
        recruiterNotes: '',
        statusHistory: [
          {
            status: 'Submitted',
            changedByUid: SYNTHETIC_STUDENT_UID,
            changedByRole: 'student',
            changedAtMs: Date.now(),
            note: 'Submitted',
          },
        ],
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await assertSucceeds(setDoc(appRef, validAppDoc));
      await assertSucceeds(
        setDoc(doc(studentDb, 'applications', appId, 'private', 'resume'), {
          applicationId: appId,
          jobId: 'jobApp01',
          studentId: SYNTHETIC_STUDENT_UID,
          recruiterId: SYNTHETIC_RECRUITER_UID,
          fileName: 'Resume.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1200,
          contentBase64: 'JVBERi0xLjc=',
          uploadedAt: serverTimestamp(),
        }),
      );

      // Recruiter and student owner can read private resume; unrelated student cannot
      await assertSucceeds(getDoc(doc(recruiterDb, 'applications', appId, 'private', 'resume')));
      await assertFails(getDoc(doc(otherStudentDb, 'applications', appId, 'private', 'resume')));

      // Student external application tracker
      await assertSucceeds(
        setDoc(doc(studentDb, 'users', SYNTHETIC_STUDENT_UID, 'externalApplications', 'ext__r1'), {
          applicationId: 'ext__r1',
          uid: SYNTHETIC_STUDENT_UID,
          jobId: 'r1',
          source: 'remotive',
          sourceLabel: 'Remotive',
          jobTitle: 'React Dev',
          companyName: 'RemoteWorks',
          location: 'Remote',
          employmentType: 'Full-time',
          workplaceType: 'Remote',
          applicationUrl: 'https://remoteworks.example.com/apply',
          status: 'Redirected to Official Site',
          notes: '',
          redirectedAtMs: Date.now(),
          appliedAtMs: null,
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
        }),
      );
      await assertFails(
        getDoc(doc(recruiterDb, 'users', SYNTHETIC_STUDENT_UID, 'externalApplications', 'ext__r1')),
      );
    });

    it('enforces verified-student active-only read access and admin-only writes on externalJobs/{jobId}', async () => {
      const nowMs = Date.now();
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = ctx.firestore();
        await setDoc(doc(adminDb, 'users', SYNTHETIC_STUDENT_UID), {
          uid: SYNTHETIC_STUDENT_UID,
          fullName: 'Jordan Student',
          email: 'jordan@example.edu',
          role: 'student',
          institution: 'Synthetic Tech',
          companyName: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(adminDb, 'users', SYNTHETIC_RECRUITER_UID), {
          uid: SYNTHETIC_RECRUITER_UID,
          fullName: 'Taylor Recruiter',
          email: 'taylor@example.com',
          role: 'recruiter',
          institution: '',
          companyName: 'Northstar Systems Inc.',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const baseExternal = {
          externalJobId: '9001',
          dedupKey: 'dedup_9001',
          source: 'remotive',
          sourceType: 'aggregator_api',
          sourceLabel: 'Remotive',
          attributionText: 'Aggregated from Remotive.',
          title: 'Frontend TypeScript Developer',
          companyName: 'Orbit Systems',
          companyWebsite: 'https://orbitsystems.example.com',
          companyLogoUrl: null,
          description: 'Build React TypeScript apps.',
          location: 'Remote - India',
          country: 'India',
          isIndiaOrRemote: true,
          workplaceType: 'Remote',
          employmentType: 'Full-time',
          experienceMin: 0,
          experienceMax: 2,
          requiredSkills: ['React', 'TypeScript'],
          preferredSkills: [],
          educationRequirements: null,
          salaryMin: null,
          salaryMax: null,
          currency: null,
          salaryFrequency: null,
          salaryVisible: false,
          applicationUrl: 'https://orbitsystems.example.com/apply/9001',
          sourceUrl: 'https://remotive.com/jobs/9001',
          postedAtMs: nowMs - 3600_000,
          applicationDeadlineMs: null,
          fetchedAtMs: nowMs,
          lastSeenAtMs: nowMs,
          lastVerifiedAtMs: nowMs,
        };
        await setDoc(doc(adminDb, 'externalJobs', 'ext_active_1'), {
          ...baseExternal,
          jobId: 'ext_active_1',
          status: 'active',
        });
        await setDoc(doc(adminDb, 'externalJobs', 'ext_inactive_1'), {
          ...baseExternal,
          jobId: 'ext_inactive_1',
          status: 'inactive',
        });
      });

      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const unverifiedStudentDb = testEnv
        .authenticatedContext(SYNTHETIC_STUDENT_UID, { email_verified: false })
        .firestore();
      const studentDb = testEnv
        .authenticatedContext(SYNTHETIC_STUDENT_UID, { email_verified: true })
        .firestore();
      const recruiterDb = testEnv
        .authenticatedContext(SYNTHETIC_RECRUITER_UID, { email_verified: true })
        .firestore();

      await assertFails(getDoc(doc(unauthDb, 'externalJobs', 'ext_active_1')));
      await assertFails(getDoc(doc(unverifiedStudentDb, 'externalJobs', 'ext_active_1')));
      await assertFails(getDoc(doc(recruiterDb, 'externalJobs', 'ext_active_1')));
      await assertFails(getDoc(doc(studentDb, 'externalJobs', 'ext_inactive_1')));

      // Verified student can read active doc & list with status == 'active', never unfiltered list or writes
      await assertSucceeds(getDoc(doc(studentDb, 'externalJobs', 'ext_active_1')));
      await assertSucceeds(
        getDocs(
          query(
            collection(studentDb, 'externalJobs'),
            where('status', '==', 'active'),
            limit(50),
          ),
        ),
      );
      await assertFails(getDocs(query(collection(studentDb, 'externalJobs'), limit(50))));
      await assertFails(
        updateDoc(doc(studentDb, 'externalJobs', 'ext_active_1'), { title: 'Tampered' }),
      );
    });
  },
);

describe('Stage 3.4.1, 3.5 & 3.6 Firestore Security Rules Static Contracts', () => {
  it('declares admin custom claim, externalJobs, Stage 3.5 application rules, and Stage 3.6 marketplace rules', () => {
    const rulesText = fs.readFileSync(
      path.resolve(process.cwd(), 'firestore.rules'),
      'utf8',
    );
    expect(rulesText).toContain('request.auth.token.admin == true');
    expect(rulesText).toContain('match /externalJobs/{jobId}');
    expect(rulesText).toContain("resource.data.status == 'active'");
    expect(rulesText).toContain('incoming().keys().hasOnly([');
    expect(rulesText).toContain('match /jobSources/{sourceId}');
    expect(rulesText).toContain('match /applications/{applicationId}');
    expect(rulesText).toContain('match /private/{docId}');
    expect(rulesText).toContain('match /externalApplications/{applicationId}');
    expect(rulesText).toContain('match /notifications/{notificationId}');
    expect(rulesText).toContain('isValidJobApplicationSchema');
    expect(rulesText).toContain('isValidRecruiterApplicationTransition');
    expect(rulesText).toContain('isValidExternalTrackedApplication');
    expect(rulesText).toContain('isValidAppNotification');
    expect(rulesText).toContain('match /placementCoordinators/{coordinatorUid}');
    expect(rulesText).toContain('match /campusDrives/{driveId}');
    expect(rulesText).toContain('match /universalProfile/{profileDocId}');
    expect(rulesText).toContain('match /campusDriveRegistrations/{registrationId}');
    expect(rulesText).toContain('match /recruiterVerifications/{recruiterUid}');
    expect(rulesText).toContain('match /adminAuditLogs/{logId}');
    expect(rulesText).toContain('match /recruiterSettings/{settingId}');
    expect(rulesText).toContain('isValidInterviewSchedule');
    expect(rulesText).toContain('isValidCampusDriveRegistration');
    expect(rulesText).toContain('isValidRecruiterVerification');
    expect(rulesText).toContain('isValidAdminAuditLog');
    expect(rulesText).toContain('isValidRecruiterSettings');
    expect(rulesText).toContain("'campus_drive'");
  });
});
