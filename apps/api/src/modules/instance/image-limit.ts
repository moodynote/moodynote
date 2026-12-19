import { MAX_IMAGE_BYTES } from '@moodynote/shared-types';
import type { InstanceSettingsRow } from '../../database/schema';

// A limit saved before the field had a maximum can be over it.
export const imageLimitOf = ({ uploadLimits }: Pick<InstanceSettingsRow, 'uploadLimits'>): number =>
  Math.min(uploadLimits.imageBytes, MAX_IMAGE_BYTES);
