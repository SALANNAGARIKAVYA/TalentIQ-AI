import { auth } from '../firebase';
import type {
  CampusPlacementDriveInput,
  CampusPlacementDriveRecord,
  PlacementCoordinatorRecord,
} from '../types';

export class CampusDriveApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'CampusDriveApiError';
    this.status = status;
    if (code) this.code = code;
  }
}

async function fetchAuthedCampusJson<T>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const user = auth?.currentUser;
  if (!user) {
    throw new CampusDriveApiError('Authentication required.', 401, 'unauthenticated');
  }

  let token = await user.getIdToken();
  let res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });

  if (res.status === 401 && auth?.currentUser) {
    token = await auth.currentUser.getIdToken(true);
    res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init.headers ?? {}),
      },
    });
  }

  const text = await res.text();
  let body: Record<string, unknown> | null = null;
  if (text.trim()) {
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = null;
    }
  }

  if (!res.ok) {
    throw new CampusDriveApiError(
      typeof body?.error === 'string'
        ? body.error
        : `Request failed with HTTP ${res.status}.`,
      res.status,
      typeof body?.code === 'string' ? body.code : undefined,
    );
  }

  return (body ?? {}) as T;
}

export const campusDriveService = {
  async listOpenCampusDrives(): Promise<{
    drives: CampusPlacementDriveRecord[];
    isPlacementCoordinator: boolean;
  }> {
    const res = await fetchAuthedCampusJson<{
      drives?: CampusPlacementDriveRecord[];
      isPlacementCoordinator?: boolean;
    }>('/api/campus/drives');
    return {
      drives: Array.isArray(res.drives) ? res.drives : [],
      isPlacementCoordinator: res.isPlacementCoordinator === true,
    };
  },

  async listManagedCampusDrives(): Promise<CampusPlacementDriveRecord[]> {
    const res = await fetchAuthedCampusJson<{
      drives?: CampusPlacementDriveRecord[];
    }>('/api/campus/drives?scope=manage');
    return Array.isArray(res.drives) ? res.drives : [];
  },

  async createCampusDrive(
    payload: CampusPlacementDriveInput,
  ): Promise<CampusPlacementDriveRecord> {
    const res = await fetchAuthedCampusJson<{ drive: CampusPlacementDriveRecord }>(
      '/api/campus/drives',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return res.drive;
  },

  async updateCampusDrive(
    driveId: string,
    payload: Partial<CampusPlacementDriveInput>,
  ): Promise<CampusPlacementDriveRecord> {
    const res = await fetchAuthedCampusJson<{ drive: CampusPlacementDriveRecord }>(
      `/api/campus/drives/${encodeURIComponent(driveId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    return res.drive;
  },

  async listPlacementCoordinators(): Promise<PlacementCoordinatorRecord[]> {
    const res = await fetchAuthedCampusJson<{
      coordinators?: PlacementCoordinatorRecord[];
    }>('/api/admin/placement-coordinators');
    return Array.isArray(res.coordinators) ? res.coordinators : [];
  },

  async grantPlacementCoordinator(payload: {
    uid: string;
    email: string;
    fullName: string;
    institution: string;
  }): Promise<PlacementCoordinatorRecord> {
    const res = await fetchAuthedCampusJson<{
      coordinator: PlacementCoordinatorRecord;
    }>('/api/admin/placement-coordinators', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.coordinator;
  },

  async revokePlacementCoordinator(uid: string): Promise<void> {
    await fetchAuthedCampusJson<{ ok: boolean }>(
      `/api/admin/placement-coordinators/${encodeURIComponent(uid)}`,
      { method: 'DELETE' },
    );
  },
};
