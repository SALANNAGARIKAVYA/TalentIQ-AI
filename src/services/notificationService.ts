import { auth } from '../firebase';
import type { AppNotificationRecord } from '../types';

async function getBearerToken(forceRefresh = false): Promise<string> {
  const user = auth?.currentUser;
  if (!user) {
    throw new Error('Authentication required.');
  }
  return user.getIdToken(forceRefresh);
}

async function fetchAuthedJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  let token = await getBearerToken(false);
  let res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });

  if (res.status === 401 && auth?.currentUser) {
    token = await getBearerToken(true);
    res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init.headers ?? {}),
      },
    });
  }

  if (!res.ok) {
    let msg = `Notification request failed (HTTP ${res.status}).`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) msg = body.error;
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(msg);
  }

  return (await res.json()) as T;
}

export const notificationService = {
  async getNotifications(): Promise<{
    notifications: AppNotificationRecord[];
    unreadCount: number;
  }> {
    const data = await fetchAuthedJson<{
      notifications?: AppNotificationRecord[];
      unreadCount?: number;
    }>('/api/notifications');
    const notifications = Array.isArray(data.notifications) ? data.notifications : [];
    const unreadCount =
      typeof data.unreadCount === 'number'
        ? data.unreadCount
        : notifications.filter((n) => !n.read).length;
    return { notifications, unreadCount };
  },

  async markNotificationRead(notificationId: string): Promise<void> {
    await fetchAuthedJson(
      `/api/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'PATCH' },
    );
  },

  async markAllNotificationsRead(): Promise<void> {
    await fetchAuthedJson('/api/notifications/read-all', { method: 'POST' });
  },
};
