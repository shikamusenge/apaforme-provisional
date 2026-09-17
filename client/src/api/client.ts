const BASE = '/api';

async function request<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, { ...options, headers });

  const body = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string; details?: unknown; data?: unknown };

  if (!res.ok || body.success === false) {
    const message = body.message ?? `Request failed (${res.status})`;
    if (res.status === 401) {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('pcToken');
      localStorage.removeItem('pcCode');
      if (!location.pathname.startsWith('/admin/login')) {
        const redirect = location.pathname.startsWith('/admin') ? '/admin/login' : '/';
        location.href = redirect;
      }
    }
    throw new Error(message);
  }
  return body as T;
}

export const api = {
  // Admin auth
  adminLogin: (username: string, password: string) =>
    request<{ success: boolean; token: string; admin: unknown }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  adminMe: (token: string) => request<{ success: boolean; admin: unknown }>('/auth/me', {}, token),

  // Candidates
  listCandidates: (token: string, params = '') =>
    request<{ success: boolean; data: unknown[]; total: number }>(`/admin/candidates${params}`, {}, token),

  getCandidate: (token: string, id: string) =>
    request<{ success: boolean; data: unknown }>(`/admin/candidates/${id}`, {}, token),

  createCandidate: (token: string, data: Record<string, unknown>) =>
    request<{ success: boolean; data: unknown }>('/admin/candidates', { method: 'POST', body: JSON.stringify(data) }, token),

  updateCandidate: (token: string, id: string, data: Record<string, unknown>) =>
    request<{ success: boolean; data: unknown }>(`/admin/candidates/${id}`, { method: 'PUT', body: JSON.stringify(data) }, token),

  deleteCandidate: (token: string, id: string) =>
    request<{ success: boolean }>(`/admin/candidates/${id}`, { method: 'DELETE' }, token),

  assignPc: (token: string, id: string, pcId: string) =>
    request<{ success: boolean; candidate: unknown; pc: unknown }>(`/admin/candidates/${id}/assign-pc`, {
      method: 'POST',
      body: JSON.stringify({ pcId }),
    }, token),

  releasePc: (token: string, id: string) =>
    request<{ success: boolean; candidate: unknown }>(`/admin/candidates/${id}/release-pc`, { method: 'POST' }, token),

  // PCs
  listPcs: (token: string) => request<{ success: boolean; data: unknown[] }>('/admin/pcs', {}, token),
  createPc: (token: string, data: { code: string; name?: string }) =>
    request<{ success: boolean; data: unknown }>('/admin/pcs', { method: 'POST', body: JSON.stringify(data) }, token),
  bulkPcs: (token: string, codes: string[]) =>
    request<{ success: boolean; created: number; skipped: number }>('/admin/pcs/bulk', {
      method: 'POST',
      body: JSON.stringify({ codes }),
    }, token),
  deletePc: (token: string, id: string) =>
    request<{ success: boolean }>(`/admin/pcs/${id}`, { method: 'DELETE' }, token),

  // Questions
  listQuestions: (token: string, params = '') =>
    request<{ success: boolean; data: unknown[]; total: number }>(`/admin/questions${params}`, {}, token),
  questionCounts: (token: string) =>
    request<{ success: boolean; data: { total: number; withImage: number; withoutImage: number } }>('/admin/questions/counts', {}, token),
  createQuestion: (token: string, data: unknown) =>
    request<{ success: boolean; data: unknown }>('/admin/questions', { method: 'POST', body: JSON.stringify(data) }, token),
  updateQuestion: (token: string, id: string, data: unknown) =>
    request<{ success: boolean; data: unknown }>(`/admin/questions/${id}`, { method: 'PUT', body: JSON.stringify(data) }, token),
  deleteQuestion: (token: string, id: string) =>
    request<{ success: boolean }>(`/admin/questions/${id}`, { method: 'DELETE' }, token),
  importQuestions: (token: string, questions: unknown[]) =>
    request<{ success: boolean; created: number; updated: number; total: number }>('/admin/questions/import', {
      method: 'POST',
      body: JSON.stringify({ questions }),
    }, token),

  // Exams
  listExams: (token: string) => request<{ success: boolean; data: unknown[] }>('/admin/exams', {}, token),
  createExam: (token: string, data: unknown) =>
    request<{ success: boolean; data: unknown }>('/admin/exams', { method: 'POST', body: JSON.stringify(data) }, token),
  updateExam: (token: string, id: string, data: unknown) =>
    request<{ success: boolean; data: unknown }>(`/admin/exams/${id}`, { method: 'PUT', body: JSON.stringify(data) }, token),
  deleteExam: (token: string, id: string) =>
    request<{ success: boolean }>(`/admin/exams/${id}`, { method: 'DELETE' }, token),
  activateExam: (token: string, id: string) =>
    request<{ success: boolean; data: unknown }>(`/admin/exams/${id}/activate`, { method: 'POST' }, token),
  closeExam: (token: string, id: string) =>
    request<{ success: boolean; data: unknown }>(`/admin/exams/${id}/close`, { method: 'POST' }, token),
  examResults: (token: string, id: string) =>
    request<{ success: boolean; data: unknown[] }>(`/admin/exams/${id}/results`, {}, token),

  // Monitor
  monitor: (token: string) =>
    request<{ success: boolean; data: { summary: unknown; grid: unknown[] } }>('/admin/monitor', {}, token),

  // PC client
  pcLogin: (code: string) =>
    request<{ success: boolean; token: string; pc: { code: string; name?: string | null }; candidate: unknown | null }>(
      '/pc/login',
      { method: 'POST', body: JSON.stringify({ code }) },
    ),
  pcExams: (token: string) =>
    request<{ success: boolean; data: unknown[] }>('/pc/exams', {}, token),
  pcStart: (token: string, examId: string, language: string) =>
    request<Record<string, unknown>>('/pc/start', { method: 'POST', body: JSON.stringify({ examId, language }) }, token),
  pcAnswer: (token: string, sessionId: string, questionId: string, letter: string | null, timeRemaining: number) =>
    request<{ success: boolean }>('/pc/answer', {
      method: 'POST',
      body: JSON.stringify({ sessionId, questionId, letter, timeRemaining }),
    }, token),
  pcSubmit: (token: string, sessionId: string) =>
    request<{ success: boolean; result: unknown }>('/pc/submit', { method: 'POST', body: JSON.stringify({ sessionId }) }, token),
  pcSession: (token: string, sessionId: string) =>
    request<Record<string, unknown>>('/pc/session', { method: 'POST', body: JSON.stringify({ sessionId }) }, token),
};