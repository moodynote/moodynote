import { notificationPath, type Notification } from '@moodynote/shared-types';

export const destinationOf = (notification: Notification): string =>
  notificationPath(notification.payload);
