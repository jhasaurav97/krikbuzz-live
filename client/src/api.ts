import type { ChatMessage, Leader, Match, BallEvent } from './contracts';

export type ApiError = Error & { code?: string; status?: number };

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers ?? {}) },
  });
  const body = (await response.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
  };
  if (!response.ok) {
    const error = new Error(
      body.error?.message ?? `Request failed (${response.status})`,
    ) as ApiError;
    error.code = body.error?.code;
    error.status = response.status;
    throw error;
  }
  return body as T;
}
export const auth = (path: 'login' | 'signup', body: object) =>
  request<{ token: string; user: { id: string; name: string; email: string } }>(
    `/api/auth/${path}`,
    { method: 'POST', body: JSON.stringify(body) },
  );
export const matches = () => request<Match[]>('/api/matches');
export const ballsSince = (id: string, since: number) =>
  request<{ balls: BallEvent[] }>(`/api/matches/${id}/balls?since=${since}`);
export const leaderboard = (id: string) => request<Leader[]>(`/api/matches/${id}/leaderboard`);
export const history = (id: string) => request<ChatMessage[]>(`/api/matches/${id}/chat`);
export const postChat = (id: string, token: string, text: string) =>
  request<ChatMessage>(`/api/matches/${id}/chat`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ text }),
  });
export const predict = (
  id: string,
  token: string,
  body: { innings: number; over: number; bucket: string },
) =>
  request(`/api/matches/${id}/predictions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
export const ask = (id: string, question: string) =>
  request<{ answer: string }>(`/api/matches/${id}/ask`, {
    method: 'POST',
    body: JSON.stringify({ question }),
  });
