import {
  notificationListSchema,
  notificationPreferencesSchema,
  type NotificationId,
  type NotificationList,
  type NotificationPreference,
  type NotificationPreferences,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiRequest } from '../../lib/api-client';

const POLL_INTERVAL_MS = 60_000;

export const useNotifications = () =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: ({ signal }) =>
      apiRequest('/notifications', { schema: notificationListSchema, signal }),
    refetchInterval: POLL_INTERVAL_MS,
    refetchOnWindowFocus: true,
  });

export const useMarkNotificationsRead = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest('/notifications/read', { method: 'POST', schema: z.unknown() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
};

export const useRemoveNotifications = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: NotificationId | null) =>
      apiRequest(id === null ? '/notifications' : `/notifications/${id}`, {
        method: 'DELETE',
        schema: z.unknown(),
      }),
    onMutate: (id) => {
      queryClient.setQueryData<NotificationList>(['notifications'], (list) => {
        if (list === undefined) return list;
        const kept = id === null ? [] : list.items.filter((notification) => notification.id !== id);
        const unreadCount = kept.filter((notification) => notification.readAt === null).length;
        return { items: kept, unread: Math.min(list.unread, unreadCount) };
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
};

export const useNotificationPreferences = () =>
  useQuery({
    queryKey: ['notifications', 'preferences'],
    queryFn: ({ signal }) =>
      apiRequest('/notifications/preferences', { schema: notificationPreferencesSchema, signal }),
  });

export const useSaveNotificationPreferences = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (preferences: NotificationPreference[]) =>
      apiRequest('/notifications/preferences', {
        method: 'PUT',
        body: {
          items: preferences,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        schema: notificationPreferencesSchema,
      }),
    onMutate: (preferences) => {
      const previousPreferences = queryClient.getQueryData<NotificationPreferences>([
        'notifications',
        'preferences',
      ]);
      if (previousPreferences !== undefined) {
        queryClient.setQueryData(['notifications', 'preferences'], {
          ...previousPreferences,
          items: preferences,
        });
      }
      return previousPreferences;
    },
    onError: (_error, _preferences, previousPreferences) => {
      if (previousPreferences !== undefined)
        queryClient.setQueryData(['notifications', 'preferences'], previousPreferences);
    },
    onSuccess: (savedPreferences) => {
      queryClient.setQueryData(['notifications', 'preferences'], savedPreferences);
      void queryClient.invalidateQueries({ queryKey: ['notifications'], exact: true });
    },
  });
};
