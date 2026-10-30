import type {
  LearnCourse,
  LearnLessonDetail,
  LearnProgress,
  LessonExamAttempt,
  LessonExamAttemptHistoryItem,
  LessonExamResult,
  LessonPracticePayload,
  PortalCertificate,
  PortalCourseItem,
  PortalExamResult,
  PortalPayment,
  PortalShop,
  PortalStudent,
} from './types';

const BASE = '/api';
const TOKEN_KEY = 'studentToken';

export const studentToken = () => localStorage.getItem(TOKEN_KEY) ?? '';
export const hasStudentToken = () => Boolean(localStorage.getItem(TOKEN_KEY));
export const rememberStudent = (token: string) => localStorage.setItem(TOKEN_KEY, token);
export const forgetStudent = () => localStorage.removeItem(TOKEN_KEY);

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  const token = studentToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  const body = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string; data?: unknown };

  if (!res.ok || body.success === false) {
    const message = body.message ?? `Request failed (${res.status})`;
    // An expired portal session drops the student back at the login screen —
    // but never while they are already signing in or registering.
    if (res.status === 401 && !path.startsWith('/student/login') && !path.startsWith('/student/register')) {
      forgetStudent();
      if (!location.pathname.startsWith('/portal/login') && !location.pathname.startsWith('/portal/register')) {
        location.href = '/portal/login';
      }
    }
    throw new Error(message);
  }
  return body as T;
}

export interface RegisterInput {
  phone: string;
  password: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  nationalId: string;
  preferredLang?: 'KI' | 'EN' | 'FR';
}

export interface CheckoutInput {
  kind: 'COURSE' | 'TRIALS';
  courseId?: string;
  examId?: string;
  trials?: number;
  provider: 'MOMO_MTN' | 'MOMO_AIRTEL' | 'MOCK' | 'MANUAL';
  phoneNumber?: string | null;
  note?: string | null;
}

export const studentApi = {
  register: (input: RegisterInput) =>
    request<{ success: boolean; token: string; student: PortalStudent }>('/student/register', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  login: (phone: string, password: string) =>
    request<{ success: boolean; token: string; student: PortalStudent }>('/student/login', {
      method: 'POST',
      body: JSON.stringify({ phone, password }),
    }),

  me: () => request<{ success: boolean; data: PortalStudent }>('/student/me'),

  courses: (lang: string) =>
    request<{ success: boolean; data: PortalCourseItem[] }>(`/student/courses?lang=${lang.toUpperCase()}`),

  course: (code: string, lang: string) =>
    request<{ success: boolean; data: LearnCourse & { priceRwf: number | null; hasAccess: boolean } }>(
      `/student/course/${encodeURIComponent(code)}?lang=${lang.toUpperCase()}`,
    ),

  lesson: (slug: string, lang: string) =>
    request<{ success: boolean; data: LearnLessonDetail }>(
      `/student/course/lesson/${encodeURIComponent(slug)}?lang=${lang.toUpperCase()}`,
    ),

  lessonRead: (slug: string) =>
    request<{ success: boolean; progress: LearnProgress }>(
      `/student/course/lesson/${encodeURIComponent(slug)}/read`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  lessonAnswer: (slug: string, questionId: string, letter: string | null) =>
    request<{ success: boolean; isCorrect: boolean | null; progress: LearnProgress }>(
      `/student/course/lesson/${encodeURIComponent(slug)}/answer`,
      { method: 'POST', body: JSON.stringify({ questionId, letter }) },
    ),

  lessonReset: (slug: string) =>
    request<{ success: boolean; progress: LearnProgress }>(
      `/student/course/lesson/${encodeURIComponent(slug)}/reset`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  /** Slide deck of one block, converted on demand (inline preview, no download). */
  lessonSlides: (slug: string, blockId: string) =>
    request<{ success: boolean; data: { presentationPath: string; presentationPdfPath: string | null } }>(
      `/student/course/lesson/${encodeURIComponent(slug)}/blocks/${blockId}/slides`,
    ),

  /** Whole-lesson deck of one language, converted on demand. */
  lessonDeckSlides: async (slug: string, lang: string) => {
    const res = await request<{ success: boolean; data: { lang: string; path: string; pdfPath: string | null } }>(
      `/student/course/lesson/${encodeURIComponent(slug)}/deck/slides?lang=${encodeURIComponent(lang)}`,
    );
    return { presentationPath: res.data.path, presentationPdfPath: res.data.pdfPath };
  },

  /** The lesson's graded exam: start/resume, answer one pick, submit for a pass mark. */
  lessonExamStart: (slug: string) =>
    request<{ success: boolean } & LessonExamAttempt>(
      `/student/course/lesson/${encodeURIComponent(slug)}/exam/start`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  lessonExamAnswer: (slug: string, sessionId: string, questionId: string, letter: string | null, timeRemaining?: number) =>
    request<{ success: boolean; answer: { questionId: string; selected: string | null } }>(
      `/student/course/lesson/${encodeURIComponent(slug)}/exam/answer`,
      { method: 'POST', body: JSON.stringify({ sessionId, questionId, letter, timeRemaining }) },
    ),

  lessonExamSubmit: (slug: string, sessionId: string) =>
    request<{ success: boolean; result: LessonExamResult }>(
      `/student/course/lesson/${encodeURIComponent(slug)}/exam/submit`,
      { method: 'POST', body: JSON.stringify({ sessionId }) },
    ),

  /** Free practice: the exam's questions with answers — no session, no attempt. */
  lessonExamPractice: (slug: string) =>
    request<{ success: boolean; data: LessonPracticePayload }>(
      `/student/course/lesson/${encodeURIComponent(slug)}/exam/practice`,
    ),
  lessonExamHistory: (slug: string) =>
    request<{ success: boolean; data: LessonExamAttemptHistoryItem[] }>(
      `/student/course/lesson/${encodeURIComponent(slug)}/exam/history`,
    ),

  shop: (lang: string) => request<{ success: boolean; data: PortalShop }>(`/student/shop?lang=${lang.toUpperCase()}`),

  checkout: (input: CheckoutInput) =>
    request<{ success: boolean; data: PortalPayment; checkout: Record<string, unknown> }>('/student/checkout', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  payments: (lang: string) =>
    request<{ success: boolean; data: PortalPayment[] }>(`/student/payments?lang=${lang.toUpperCase()}`),

  results: () =>
    request<{ success: boolean; data: { exams: PortalExamResult[]; certificates: PortalCertificate[] } }>(
      '/student/results',
    ),

  payment: (id: string, lang: string) =>
    request<{ success: boolean; data: PortalPayment; student: PortalStudent }>(
      `/student/payments/${id}?lang=${lang.toUpperCase()}`,
    ),

  simulate: (id: string, outcome: 'SUCCESS' | 'FAILED') =>
    request<{ success: boolean; data: PortalPayment; student: PortalStudent }>(
      `/student/payments/${id}/simulate`,
      { method: 'POST', body: JSON.stringify({ outcome }) },
    ),

  logout: () => {
    forgetStudent();
    location.href = '/portal/login';
  },
};
