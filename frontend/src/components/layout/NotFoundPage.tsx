import { ArrowLeft, Compass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../app/routes';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../ui/Button';
import { Card, CardBody } from '../ui/Card';

export function NotFoundPage() {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();

  const primaryTarget = isAuthenticated ? ROUTES.DASHBOARD : ROUTES.LOGIN;
  const primaryLabel = isAuthenticated ? t('nav.dashboard') : t('auth.signIn');

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardBody className="space-y-4 py-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand">
            <Compass className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <p className="font-mono text-xs font-semibold tracking-wider text-brand uppercase">
              404 · {t('nav.notFound', { defaultValue: 'Page Not Found' })}
            </p>
            <h1 className="text-lg font-semibold text-ink">
              We could not find that MSME360 route
            </h1>
            <p className="text-xs leading-relaxed text-ink-muted">
              The page you requested does not exist or has moved. Use the navigation below to
              return to a supported workspace route.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <Link to={primaryTarget}>
              <Button variant="primary">
                <ArrowLeft className="h-4 w-4" />
                <span>Go to {primaryLabel}</span>
              </Button>
            </Link>
            {!isAuthenticated && (
              <Link to={ROUTES.REGISTER}>
                <Button variant="secondary">{t('auth.createAccount')}</Button>
              </Link>
            )}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
