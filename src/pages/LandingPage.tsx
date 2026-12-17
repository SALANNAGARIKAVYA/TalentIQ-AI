import { MainLayout } from '../layouts/MainLayout';
import { HeroSection } from '../components/HeroSection';
import { ModulesSection } from '../components/ModulesSection';
import { HowItWorksSection } from '../components/HowItWorksSection';
import { AudienceSection } from '../components/AudienceSection';
import { FaqLegalContactSection } from '../components/FaqLegalContactSection';
import { CtaSection } from '../components/CtaSection';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function LandingPage() {
  useDocumentTitle('TalentIQ AI — Recruitment & Career Intelligence Platform');

  return (
    <MainLayout>
      <HeroSection />
      <ModulesSection />
      <HowItWorksSection />
      <AudienceSection />
      <FaqLegalContactSection />
      <CtaSection />
    </MainLayout>
  );
}
