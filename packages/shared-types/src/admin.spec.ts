import { describe, expect, it } from 'vitest';
import { instanceSettingsUpdateSchema } from './admin.js';
import { MAX_FILE_BYTES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from './asset.js';

describe('instanceSettingsUpdateSchema', () => {
  it('takes an image limit up to the largest image the API reads', () => {
    const limits = {
      videoBytes: MAX_VIDEO_BYTES,
      fileBytes: MAX_FILE_BYTES,
      workspaceQuotaBytes: null,
    };
    const isAccepted = (imageBytes: number): boolean =>
      instanceSettingsUpdateSchema.safeParse({ uploadLimits: { ...limits, imageBytes } }).success;

    expect(isAccepted(MAX_IMAGE_BYTES)).toBe(true);
    expect(isAccepted(MAX_IMAGE_BYTES + 1)).toBe(false);
  });
});
