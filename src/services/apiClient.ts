import { ServiceResult } from '../types';

export interface RequestOptions extends RequestInit {
  token?: string;
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api';

export class ApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string = API_BASE_URL) {
    this.baseUrl = baseUrl;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public async request<T>(
    endpoint: string,
    options: RequestOptions = {},
  ): Promise<ServiceResult<T>> {
    const { token, headers, ...rest } = options;
    const mergedHeaders = new Headers(headers);
    mergedHeaders.set('Content-Type', 'application/json');

    if (token) {
      mergedHeaders.set('Authorization', `Bearer ${token}`);
    }

    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        ...rest,
        headers: mergedHeaders,
      });

      if (!response.ok) {
        const errorText = await response.text();
        return {
          status: 'error',
          message: errorText || `Request failed with status ${response.status}.`,
        };
      }

      const data = (await response.json()) as T;
      return {
        status: 'success',
        message: 'Request completed.',
        data,
      };
    } catch {
      return {
        status: 'error',
        message: 'Unable to reach platform API service.',
      };
    }
  }
}

export const apiClient = new ApiClient();
