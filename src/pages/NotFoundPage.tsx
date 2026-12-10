import { MainLayout } from '../layouts/MainLayout';
import { Button } from '../components/Button';
import { ROUTES } from '../utils/routes';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Page Not Found — TalentIQ AI');

  return (
    <MainLayout>
      <section className="mx-auto max-w-3xl px-4 py-28 sm:px-6 lg:px-8 text-center">
        <p className="font-mono text-sm font-medium text-indigo-700">404</p>
        <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
          Page Not Found
        </h1>
        <p className="mt-4 text-base text-slate-600">
          The page you requested could not be located on TalentIQ AI.
        </p>
        <div className="mt-8 flex items-center justify-center gap-4">
          <Button to={ROUTES.HOME} variant="primary">
            Back to Home
          </Button>
          <Button to={ROUTES.LOGIN} variant="secondary">
            Sign In
          </Button>
        </div>
      </section>
    </MainLayout>
  );
}
