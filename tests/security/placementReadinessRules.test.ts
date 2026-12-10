import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Module 04 Stage 4.5 — Placement Readiness Snapshot Rules & Schema Invariants', () => {
  it('enforces immutable owner-only placementReadinessSnapshots rules in firestore.rules', () => {
    const rulesText = fs.readFileSync(
      path.resolve(process.cwd(), 'firestore.rules'),
      'utf8',
    );

    expect(rulesText).toContain(
      'function isValidPlacementReadinessSnapshot(data, uid, snapshotId)',
    );
    expect(rulesText).toContain('data.createdAt == request.time');
    expect(rulesText).toContain('match /placementReadinessSnapshots/{snapshotId}');
    expect(rulesText).toMatch(
      /match \/placementReadinessSnapshots\/\{snapshotId\}[\s\S]*allow get: if isValidId\(uid\) &&\s*isValidId\(snapshotId\) &&\s*isVerifiedOwner\(uid\);/,
    );
    expect(rulesText).toMatch(
      /match \/placementReadinessSnapshots\/\{snapshotId\}[\s\S]*allow list: if isValidId\(uid\) &&\s*isVerifiedOwner\(uid\) &&\s*resource\.data\.uid == request\.auth\.uid;/,
    );
    expect(rulesText).toMatch(
      /match \/placementReadinessSnapshots\/\{snapshotId\}[\s\S]*allow update: if false;/,
    );
    expect(rulesText).toMatch(
      /match \/placementReadinessSnapshots\/\{snapshotId\}[\s\S]*isValidPlacementReadinessSnapshot\(incoming\(\), uid, snapshotId\);/,
    );
  });

  it('registers PlacementReadinessSnapshot entity and collection path in firebase-blueprint.json', () => {
    const blueprint = JSON.parse(
      fs.readFileSync(
        path.resolve(process.cwd(), 'firebase-blueprint.json'),
        'utf8',
      ),
    );

    expect(blueprint.entities.PlacementReadinessSnapshot).toBeDefined();
    expect(
      blueprint.firestore['/users/{uid}/placementReadinessSnapshots/{snapshotId}'],
    ).toBeDefined();
  });
});
