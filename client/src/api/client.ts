import type {
  AdminCourseDetail,
  AdminCourseSummary,
  AdminLessonSummary,
  AnalyticsData,
  Assignment,
  CourseLessonRef,
  ExamQuestionSet,
  LearnCourse,
  LearnLessonDetail,
  LearnProgress,
  LessonExamAttempt,
  LessonExamResult,
  LessonExamAttemptHistoryItem,
  LessonPracticePayload,
  MonitorPc,
  MonitorSummary,
  Question,
} from './types';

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

  assignPc: (token: string, id: string, pcId: string, opts?: Assignment) =>
    request<{ success: boolean; candidate: unknown; pc: unknown }>(`/admin/candidates/${id}/assign-pc`, {
      method: 'POST',
      body: JSON.stringify({
        pcId,
        maxTrials: opts?.maxTrials ?? null,
        durationMinutes: opts?.durationMinutes ?? null,
        courseId: opts?.courseId ?? null,
        examId: opts?.examId ?? null,
      }),
    }, token),

  releasePc: (token: string, id: string) =>
    request<{ success: boolean; candidate: unknown }>(`/admin/candidates/${id}/release-pc`, { method: 'POST' }, token),

  resetCandidateLessons: (token: string, id: string, courseId?: string) =>
    request<{ success: boolean; lessonsReset: number; answersCleared: number; rowsReset: number }>(
      `/admin/candidates/${id}/reset-lessons`,
      { method: 'POST', body: JSON.stringify(courseId ? { courseId } : {}) },
      token,
    ),

  candidateHistory: (token: string, id: string) =>
    request<{ success: boolean; data: unknown }>(`/admin/candidates/${id}/history`, {}, token),

  // PCs
  listPcs: (token: string) => request<{ success: boolean; data: unknown[] }>('/admin/pcs', {}, token),
  updatePc: (token: string, id: string, data: { code?: string; name?: string | null; macAddress?: string }) =>
    request<{ success: boolean; data: unknown }>(`/admin/pcs/${id}`, { method: 'PUT', body: JSON.stringify(data) }, token),
  createPc: (token: string, data: { code: string; name?: string; macAddress?: string }) =>
    request<{ success: boolean; data: unknown }>('/admin/pcs', { method: 'POST', body: JSON.stringify(data) }, token),
  bulkPcs: (token: string, codes: string[], macs?: string[]) =>
    request<{ success: boolean; created: number; skipped: number }>('/admin/pcs/bulk', {
      method: 'POST',
      body: JSON.stringify(macs ? { codes, macs } : { codes }),
    }, token),
  deletePc: (token: string, id: string) =>
    request<{ success: boolean }>(`/admin/pcs/${id}`, { method: 'DELETE' }, token),

  // Questions
  listQuestions: (token: string, params = '') =>
    request<{ success: boolean; data: Question[]; total: number; page: number; perPage: number }>(`/admin/questions${params}`, {}, token),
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
  questionImage: async (token: string, id: string, file: File, slot: 'image' | 'A' | 'B' | 'C' | 'D' = 'image') => {
    const fd = new FormData();
    fd.append('image', file);
    fd.append('slot', slot);
    const res = await fetch(`${BASE}/admin/questions/${id}/image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    const body = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string; data?: { imagePath?: string | null } };
    if (!res.ok || body.success === false) throw new Error(body.message ?? `Upload failed (${res.status})`);
    return body.data ?? { imagePath: null };
  },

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
    request<{ success: boolean; data: unknown[]; summary?: { attempts: number; candidates: number; passed: number; passRate: number; avgScore: number; bestScore: number } }>(
      `/admin/exams/${id}/results`, {}, token),
  examSessionDetail: (token: string, sessionId: string) =>
    request<{ success: boolean; data: unknown }>(`/admin/exams/session/${sessionId}`, {}, token),
  examQuestionSet: (token: string, id: string) =>
    request<{ success: boolean; data: ExamQuestionSet }>(`/admin/exams/${id}/questions`, {}, token),
  saveExamQuestions: (token: string, id: string, questionIds: string[]) =>
    request<{ success: boolean; data: unknown }>(`/admin/exams/${id}/questions`, {
      method: 'PUT',
      body: JSON.stringify({ questionIds }),
    }, token),
  /** Write a question that belongs only to this exam; it is linked in automatically. */
  createExamCustomQuestion: (token: string, id: string, data: unknown) =>
    request<{ success: boolean; data: Question }>(`/admin/exams/${id}/questions`, {
      method: 'POST',
      body: JSON.stringify(data),
    }, token),
  removeExamQuestion: (token: string, id: string, questionId: string) =>
    request<{ success: boolean; deleted: boolean }>(`/admin/exams/${id}/questions/${questionId}`, {
      method: 'DELETE',
    }, token),

  // Courses (public reading + admin authoring)
  courses: (lang: string) => request<{ success: boolean; data: unknown[] }>(`/courses?lang=${lang.toUpperCase()}`),
  adminCourses: (token: string) => request<{ success: boolean; data: AdminCourseSummary[] }>('/admin/courses', {}, token),
  adminCourse: (token: string, id: string) =>
    request<{ success: boolean; data: AdminCourseDetail }>(`/admin/courses/${id}`, {}, token),
  createCourse: (token: string, data: unknown) =>
    request<{ success: boolean; data: unknown }>('/admin/courses', { method: 'POST', body: JSON.stringify(data) }, token),
  updateCourse: (token: string, id: string, data: unknown) =>
    request<{ success: boolean; data: unknown }>(`/admin/courses/${id}`, { method: 'PUT', body: JSON.stringify(data) }, token),
  saveCourseLessons: (token: string, id: string, lessonIds: string[]) =>
    request<{ success: boolean; data: CourseLessonRef[] }>(`/admin/courses/${id}/lessons`, {
      method: 'PUT',
      body: JSON.stringify({ lessonIds }),
    }, token),
  deleteCourse: (token: string, id: string) =>
    request<{ success: boolean }>(`/admin/courses/${id}`, { method: 'DELETE' }, token),

  // Monitor
  monitor: (token: string) =>
    request<{ success: boolean; data: { summary: MonitorSummary; grid: MonitorPc[] } }>('/admin/monitor', {}, token),

  // Analytics report
  adminAnalytics: (token: string, days = 30) =>
    request<{ success: boolean; data: AnalyticsData }>(`/admin/analytics?days=${days}`, {}, token),

  // Admin accounts
  adminUsers: (token: string) =>
    request<{ success: boolean; data: unknown[] }>('/admin/users', {}, token),
  createAdminUser: (token: string, data: Record<string, unknown>) =>
    request<{ success: boolean; data: unknown }>('/admin/users', { method: 'POST', body: JSON.stringify(data) }, token),
  updateAdminUser: (token: string, id: string, data: Record<string, unknown>) =>
    request<{ success: boolean; data: unknown }>(`/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }, token),
  deleteAdminUser: (token: string, id: string) =>
    request<{ success: boolean }>(`/admin/users/${id}`, { method: 'DELETE' }, token),

  // Portal payments (admin)
  adminPayments: (token: string, status = '') =>
    request<{ success: boolean; data: unknown[]; pending: number }>(
      `/admin/payments${status ? `?status=${status}` : ''}`,
      {},
      token,
    ),
  approvePayment: (token: string, id: string) =>
    request<{ success: boolean; data: unknown }>(`/admin/payments/${id}/approve`, { method: 'POST', body: JSON.stringify({}) }, token),
  rejectPayment: (token: string, id: string) =>
    request<{ success: boolean; data: unknown }>(`/admin/payments/${id}/reject`, { method: 'POST', body: JSON.stringify({}) }, token),

  // Lessons (public reading + admin authoring)
  lessons: (lang: string) => request<{ success: boolean; data: unknown[] }>(`/lessons?lang=${lang.toUpperCase()}`),
  lesson: (slug: string, lang: string) =>
    request<{ success: boolean; data: unknown }>(`/lessons/${encodeURIComponent(slug)}?lang=${lang.toUpperCase()}`),
  adminLessons: (token: string) => request<{ success: boolean; data: AdminLessonSummary[] }>('/admin/lessons', {}, token),
  adminLesson: (token: string, id: string) => request<{ success: boolean; data: unknown }>(`/admin/lessons/${id}`, {}, token),
  createLesson: (token: string, data: unknown) =>
    request<{ success: boolean; data: { id: string; slug: string } }>('/admin/lessons', {
      method: 'POST',
      body: JSON.stringify(data),
    }, token),
  updateLesson: (token: string, id: string, data: unknown) =>
    request<{ success: boolean; data: unknown }>(`/admin/lessons/${id}`, { method: 'PUT', body: JSON.stringify(data) }, token),
  saveLessonBlocks: (token: string, id: string, blocks: unknown[]) =>
    request<{ success: boolean; data: unknown[] }>(`/admin/lessons/${id}/blocks`, {
      method: 'PUT',
      body: JSON.stringify({ blocks }),
    }, token),
  saveLessonQuiz: (token: string, id: string, items: { questionId: string }[]) =>
    request<{ success: boolean; data: unknown[] }>(`/admin/lessons/${id}/quiz`, {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }, token),
  deleteLesson: (token: string, id: string) =>
    request<{ success: boolean }>(`/admin/lessons/${id}`, { method: 'DELETE' }, token),
  /** Upload an image or video once; returns the managed path to attach to a cover/block. */
  uploadLessonAsset: async (token: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`${BASE}/admin/lessons/asset`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    const body = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string; data?: { path: string; kind: string } };
    if (!res.ok || body.success === false) throw new Error(body.message ?? `Upload failed (${res.status})`);
    return body.data!;
  },

  /** Upload a .ppt/.pptx onto a block; the server renders a PDF next to it. */
  uploadLessonPresentation: async (token: string, lessonId: string, blockId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`${BASE}/admin/lessons/${lessonId}/blocks/${blockId}/presentation`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    const body = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      message?: string;
      data?: { presentationPath?: string | null; presentationPdfPath?: string | null };
    };
    if (!res.ok || body.success === false) throw new Error(body.message ?? `Upload failed (${res.status})`);
    return body.data!;
  },

  deleteLessonPresentation: (token: string, lessonId: string, blockId: string) =>
    request<{ success: boolean }>(`/admin/lessons/${lessonId}/blocks/${blockId}/presentation`, { method: 'DELETE' }, token),

  /** Upload the whole-lesson deck for one language; the server renders a PDF next to it. */
  uploadLessonDeck: async (token: string, lessonId: string, lang: string, file: File) => {
    const fd = new FormData();
    fd.append('lang', lang);
    fd.append('file', file);
    const res = await fetch(`${BASE}/admin/lessons/${lessonId}/deck`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    const body = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      message?: string;
      data?: { lang: string; path: string; pdfPath: string | null };
    };
    if (!res.ok || body.success === false) throw new Error(body.message ?? `Upload failed (${res.status})`);
    return body.data!;
  },
  deleteLessonDeck: (token: string, lessonId: string, lang: string) =>
    request<{ success: boolean }>(`/admin/lessons/${lessonId}/deck/${lang}`, { method: 'DELETE' }, token),

  /** Create or update this lesson's graded exam (one exam per lesson). */
  saveLessonExam: (token: string, lessonId: string, data: unknown) =>
    request<{ success: boolean; data: unknown }>(`/admin/lessons/${lessonId}/exam`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }, token),
  deleteLessonExam: (token: string, lessonId: string) =>
    request<{ success: boolean }>(`/admin/lessons/${lessonId}/exam`, { method: 'DELETE' }, token),

  // PC client
  pcLogin: (code: string, macAddress?: string) =>
    request<{
      success: boolean;
      token: string;
      pc: { code: string; name?: string | null };
      candidate: unknown | null;
      course: { id: string; code: string; title: string } | null;
      assignedExam: { id: string; title: string; numQuestions: number; timerMinutes: number; passPercent: number } | null;
    }>('/pc/login', { method: 'POST', body: JSON.stringify(macAddress ? { code, macAddress } : { code }) }),
  pcExams: (token: string) =>
    request<{ success: boolean; data: unknown[]; locked: boolean }>('/pc/exams', {}, token),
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

  // E-learning (station): the candidate's assigned course, lessons and progress
  pcCourse: (token: string, lang: string) =>
    request<{ success: boolean; data: LearnCourse | null }>(`/pc/course?lang=${lang.toUpperCase()}`, {}, token),
  pcCourseLesson: (token: string, slug: string, lang: string) =>
    request<{ success: boolean; data: LearnLessonDetail }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}?lang=${lang.toUpperCase()}`,
      {},
      token,
    ),
  pcLessonRead: (token: string, slug: string) =>
    request<{ success: boolean; progress: LearnProgress }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/read`,
      { method: 'POST', body: JSON.stringify({}) },
      token,
    ),
  pcLessonAnswer: (token: string, slug: string, questionId: string, letter: string | null) =>
    request<{ success: boolean; isCorrect: boolean | null; progress: LearnProgress }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/answer`,
      { method: 'POST', body: JSON.stringify({ questionId, letter }) },
      token,
    ),
  pcLessonReset: (token: string, slug: string) =>
    request<{ success: boolean; progress: LearnProgress }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/reset`,
      { method: 'POST', body: JSON.stringify({}) },
      token,
    ),
  /** Slide deck of one block, converted on demand (inline preview, no download). */
  pcLessonSlides: (token: string, slug: string, blockId: string) =>
    request<{ success: boolean; data: { presentationPath: string; presentationPdfPath: string | null } }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/blocks/${blockId}/slides`,
      {},
      token,
    ),
  lessonSlides: (slug: string, blockId: string) =>
    request<{ success: boolean; data: { presentationPath: string; presentationPdfPath: string | null } }>(
      `/lessons/${encodeURIComponent(slug)}/blocks/${blockId}/slides`,
    ),
  /** Whole-lesson deck of one language, converted on demand. */
  pcLessonDeckSlides: async (token: string, slug: string, lang: string) => {
    const res = await request<{ success: boolean; data: { lang: string; path: string; pdfPath: string | null } }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/deck/slides?lang=${encodeURIComponent(lang)}`,
      {},
      token,
    );
    return { presentationPath: res.data.path, presentationPdfPath: res.data.pdfPath };
  },
  lessonDeckSlides: async (slug: string, lang: string) => {
    const res = await request<{ success: boolean; data: { lang: string; path: string; pdfPath: string | null } }>(
      `/lessons/${encodeURIComponent(slug)}/deck/slides?lang=${encodeURIComponent(lang)}`,
    );
    return { presentationPath: res.data.path, presentationPdfPath: res.data.pdfPath };
  },
  /** The lesson's graded exam: start/resume, answer one pick, submit for a pass mark. */
  pcLessonExamStart: (token: string, slug: string) =>
    request<{ success: boolean } & LessonExamAttempt>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/exam/start`,
      { method: 'POST', body: JSON.stringify({}) },
      token,
    ),
  pcLessonExamAnswer: (
    token: string,
    slug: string,
    sessionId: string,
    questionId: string,
    letter: string | null,
    timeRemaining?: number,
  ) =>
    request<{ success: boolean; answer: { questionId: string; selected: string | null } }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/exam/answer`,
      { method: 'POST', body: JSON.stringify({ sessionId, questionId, letter, timeRemaining }) },
      token,
    ),
  pcLessonExamSubmit: (token: string, slug: string, sessionId: string) =>
    request<{ success: boolean; result: LessonExamResult }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/exam/submit`,
      { method: 'POST', body: JSON.stringify({ sessionId }) },
      token,
    ),
  pcLessonExamHistory: (token: string, slug: string) =>
    request<{ success: boolean; data: LessonExamAttemptHistoryItem[] }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/exam/history`,
      {},
      token,
    ),
  pcLessonExamPractice: (token: string, slug: string) =>
    request<{ success: boolean; data: LessonPracticePayload }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/exam/practice`,
      {},
      token,
    ),
  pcLessonExamHistory: (token: string, slug: string) =>
    request<{ success: boolean; data: LessonExamAttemptHistoryItem[] }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/exam/history`,
      {},
      token,
    ),
};
