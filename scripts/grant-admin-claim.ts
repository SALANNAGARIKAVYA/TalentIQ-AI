/**
 * Trusted one-time server-side administrator provisioning script for TalentIQ AI.
 *
 * Assigns or revokes the Firebase Auth custom claim `{ admin: true }` via Firebase Admin SDK
 * using Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS or gcloud ADC).
 *
 * Usage:
 *   npm run admin:grant-claim -- --email owner@example.com
 *   npm run admin:grant-claim -- --uid <FIREBASE_UID>
 *   npm run admin:grant-claim -- --email owner@example.com --revoke
 *
 * Security notes:
 * - Never embeds credentials or passwords in source code.
 * - Requires an email-verified Firebase Auth user before granting admin privileges.
 * - Preserves all existing custom claims on the target user record.
 */

import fs from 'node:fs';
import path from 'node:path';
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { getOrInitFirebaseAdminApp } from '../server/firebase/adminCredential.ts';

interface CliArgs {
  email?: string;
  uid?: string;
  revoke: boolean;
  projectId?: string;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { revoke: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--email' && argv[i + 1]) {
      args.email = argv[i + 1].trim().toLowerCase();
      i += 1;
    } else if (token === '--uid' && argv[i + 1]) {
      args.uid = argv[i + 1].trim();
      i += 1;
    } else if (token === '--project' && argv[i + 1]) {
      args.projectId = argv[i + 1].trim();
      i += 1;
    } else if (token === '--revoke') {
      args.revoke = true;
    }
  }
  return args;
}

function resolveFirebaseProjectId(override?: string): string {
  if (override) return override;
  const envProj = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
  if (envProj?.trim()) return envProj.trim();

  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId?.trim()) return parsed.projectId.trim();
    }
  } catch {
    // Fall back cleanly
  }

  return 'talentiq-ai-9837e';
}

function printUsage(): void {
  console.error(
    [
      'Usage:',
      '  npm run admin:grant-claim -- --email <verified-admin-email>',
      '  npm run admin:grant-claim -- --uid <firebase-user-uid>',
      '  npm run admin:grant-claim -- --email <admin-email> --revoke',
      '',
      'Prerequisites:',
      '  1. Set GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json',
      '     OR run: gcloud auth application-default login',
      '  2. Ensure the service account / caller holds roles/firebaseauth.admin on the Firebase project.',
    ].join('\n'),
  );
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (!args.email && !args.uid) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  if (args.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(args.email)) {
    console.error('Error: Invalid email format.');
    process.exitCode = 1;
    return;
  }

  if (args.uid && !/^[a-zA-Z0-9_-]{1,128}$/.test(args.uid)) {
    console.error('Error: Invalid Firebase UID format.');
    process.exitCode = 1;
    return;
  }

  const projectId = resolveFirebaseProjectId(args.projectId);
  const { app } = getOrInitFirebaseAdminApp(projectId);

  const adminAuth = getAuth(app);

  let user: UserRecord;
  try {
    user = args.email
      ? await adminAuth.getUserByEmail(args.email)
      : await adminAuth.getUser(args.uid!);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(
      `Failed to look up Firebase user in project "${projectId}".`,
    );
    console.error(
      'Ensure GOOGLE_APPLICATION_CREDENTIALS or gcloud Application Default Credentials are configured with roles/firebaseauth.admin on a user-owned Firebase project.',
    );
    console.error(`Detail: ${message}`);
    process.exitCode = 1;
    return;
  }

  if (!args.revoke && !user.emailVerified) {
    console.error(
      `Refusing to grant admin claim to UID "${user.uid}": emailVerified is false. Verify the account email first.`,
    );
    process.exitCode = 1;
    return;
  }

  const existingClaims = { ...(user.customClaims ?? {}) } as Record<string, unknown>;
  if (args.revoke) {
    delete existingClaims.admin;
  } else {
    existingClaims.admin = true;
  }

  await adminAuth.setCustomUserClaims(user.uid, existingClaims);

  const updated = await adminAuth.getUser(user.uid);
  console.log(
    JSON.stringify(
      {
        ok: true,
        projectId,
        uid: updated.uid,
        emailVerified: updated.emailVerified,
        adminClaimAssigned: updated.customClaims?.admin === true,
        nextStep:
          'Sign out and sign back in (or call currentUser.getIdToken(true)) in the web app to refresh the JWT with the updated admin custom claim.',
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('Unexpected error assigning custom claims:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
