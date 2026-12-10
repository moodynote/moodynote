import { useTranslation } from 'react-i18next';
import { showToast } from './toast';

export const useCopy = () => {
  const { t } = useTranslation();

  return (text: string): void => {
    navigator.clipboard.writeText(text).then(
      () => showToast({ text: t('list.copied') }),
      () => showToast({ text: t('list.notCopied'), failed: true }),
    );
  };
};
