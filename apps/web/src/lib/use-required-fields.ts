import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export const useRequiredFields = () => {
  const { t } = useTranslation();
  const formRef = useRef<HTMLFormElement>(null);
  const [blockedPresses, setBlockedPresses] = useState(0);

  useEffect(() => {
    if (blockedPresses > 0) {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [blockedPresses]);

  return {
    formRef,
    blocksSubmit: (...failedChecks: boolean[]): boolean => {
      const isBlocked = failedChecks.some(Boolean);
      setBlockedPresses((count) => (isBlocked ? count + 1 : 0));
      return isBlocked;
    },
    requiredError: (isEmpty: boolean): string | undefined =>
      blockedPresses > 0 && isEmpty ? t('validation.required') : undefined,
    hasBlockedSubmit: blockedPresses > 0,
  };
};
