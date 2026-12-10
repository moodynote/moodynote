import type { TFunction } from 'i18next';
import { z } from 'zod';
import { ApiRequestError } from './api-client';

export const errorMessage = (error: unknown, t: TFunction): string => {
  if (error instanceof ApiRequestError) {
    const retryAfterSeconds = error.details?.retryAfterSeconds;
    if (
      error.code === 'RATE_LIMITED' &&
      typeof retryAfterSeconds === 'number' &&
      retryAfterSeconds > 0
    ) {
      return t('error.RATE_LIMITED_FOR', {
        count: Math.max(1, Math.ceil(retryAfterSeconds / 60)),
      });
    }

    const translationKey = `error.${error.code}`;
    const translated = t(translationKey);
    return translated === translationKey ? t('error.INTERNAL_ERROR') : translated;
  }

  return t('error.INTERNAL_ERROR');
};

const issueSchema = z.object({
  path: z.string(),
  message: z.string(),
  code: z.string().optional(),
  minimum: z.number().optional(),
  maximum: z.number().optional(),
  format: z.string().optional(),
  origin: z.string().optional(),
});
type Issue = z.infer<typeof issueSchema>;

const issueMessage = (issue: Issue, t: TFunction): string => {
  switch (issue.code) {
    case 'too_small':
      if (issue.origin === 'number' && issue.minimum !== undefined) {
        return t('validation.atLeast', { count: issue.minimum });
      }
      return issue.minimum === undefined || issue.minimum <= 1
        ? t('validation.required')
        : t('validation.minLength', { count: issue.minimum });
    case 'too_big':
      if (issue.origin === 'number' && issue.maximum !== undefined) {
        return t('validation.atMost', { count: issue.maximum });
      }
      return issue.maximum === undefined
        ? t('validation.invalid')
        : t('validation.maxLength', { count: issue.maximum });
    case 'invalid_format':
      if (issue.format === 'email') return t('validation.email');
      if (issue.format === 'url') return t('validation.url');
      return t('validation.invalid');
    case 'invalid_type':
      return t('validation.required');
    default:
      return t('validation.invalid');
  }
};

export const fieldErrors = (error: unknown, t: TFunction): Record<string, string> => {
  if (!(error instanceof ApiRequestError) || error.code !== 'VALIDATION_FAILED') return {};

  const parsedIssues = z.array(issueSchema).safeParse(error.details?.issues);
  if (!parsedIssues.success) return {};

  const messagesByField: Record<string, string> = {};
  for (const issue of parsedIssues.data) {
    messagesByField[issue.path] ??= issueMessage(issue, t);
  }
  return messagesByField;
};
