import { Button } from '@moodynote/ui';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from './notice';

/** A class, as React has no hook that catches render errors. */
export class RouteErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error(error, errorInfo);
  }

  override render(): ReactNode {
    if (this.state.error === null) return this.props.children;
    return <RouteCrashed onReset={() => this.setState({ error: null })} />;
  }
}

const RouteCrashed = ({ onReset }: { onReset: () => void }) => {
  const { t } = useTranslation();

  return (
    <Notice hint={t('error.crashed.hint')} title={t('error.crashed.title')}>
      <Button onClick={onReset} variant="primary">
        {t('common.retry')}
      </Button>
    </Notice>
  );
};
