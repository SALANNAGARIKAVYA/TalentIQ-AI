import fs from 'node:fs';
import path from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SafeMarkdownRenderer } from '../../src/components/common/SafeMarkdownRenderer';

describe('Module 04 Stage 4.5 — Career Assistant Security, Rules & XSS Protection', () => {
  it('enforces owner-only verified student rules for careerAssistantThreads and careerStudyPlans in firestore.rules', () => {
    const rulesText = fs.readFileSync(
      path.resolve(process.cwd(), 'firestore.rules'),
      'utf8',
    );

    expect(rulesText).toContain('function isValidCareerAssistantThread(data, uid, threadId)');
    expect(rulesText).toContain('function isValidCareerStudyPlan(data, uid, planId)');
    expect(rulesText).toContain('match /careerAssistantThreads/{threadId}');
    expect(rulesText).toContain('match /careerStudyPlans/{planId}');

    expect(rulesText).toMatch(
      /match \/careerAssistantThreads\/\{threadId\}[\s\S]*allow get: if isValidId\(uid\) &&\s*isValidId\(threadId\) &&\s*isVerifiedOwner\(uid\);/,
    );
    expect(rulesText).toMatch(
      /match \/careerStudyPlans\/\{planId\}[\s\S]*allow list: if isValidId\(uid\) &&\s*isVerifiedOwner\(uid\) &&\s*resource\.data\.uid == request\.auth\.uid;/,
    );
  });

  it('registers CareerAssistantThread and CareerStudyPlan in firebase-blueprint.json', () => {
    const blueprint = JSON.parse(
      fs.readFileSync(
        path.resolve(process.cwd(), 'firebase-blueprint.json'),
        'utf8',
      ),
    );

    expect(blueprint.entities.CareerAssistantThread).toBeDefined();
    expect(blueprint.entities.CareerStudyPlan).toBeDefined();
    expect(
      blueprint.firestore['/users/{uid}/careerAssistantThreads/{threadId}'],
    ).toBeDefined();
    expect(
      blueprint.firestore['/users/{uid}/careerStudyPlans/{planId}'],
    ).toBeDefined();
  });

  it('renders Markdown safely without dangerouslySetInnerHTML and strips javascript: / data: URLs', () => {
    const componentSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/common/SafeMarkdownRenderer.tsx'),
      'utf8',
    );
    expect(componentSource).not.toContain('dangerouslySetInnerHTML');

    render(
      <MemoryRouter>
        <SafeMarkdownRenderer
          content={`# Guidance\nCheck [Unsafe Link](javascript:alert(1)) and [Safe Link](https://react.dev) or [Assessments](/student/assessments).\n<script>window.__xss=1</script>`}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Unsafe Link/).closest('a')).toBeNull();
    expect(screen.getByRole('link', { name: 'Safe Link' })).toHaveAttribute(
      'href',
      'https://react.dev/',
    );
    expect(screen.getByRole('link', { name: 'Assessments' })).toHaveAttribute(
      'href',
      '/student/assessments',
    );
  });
});
