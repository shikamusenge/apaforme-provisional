export type LangCode = 'KI' | 'EN' | 'FR';

export interface CourseRef {
  id: string;
  code: string;
  title?: string;
}

/** What an admin picks when assigning: an optional course and an optional exam. */
export interface Assignment {
  maxTrials?: number | null;
  durationMinutes?: number | null;
  courseId?: string | null;
  examId?: string | null;
}

export interface Candidate {
  id: string;
  nationalId: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  photoPath?: string | null;
  preferredLang: LangCode;
  status: 'ACTIVE' | 'BLOCKED';
  /** Portal login number (digits only). */
  phone?: string | null;
  maxTrials?: number | null;
  durationMinutes?: number | null;
  assignedAt?: string | null;
  courseId?: string | null;
  assignedExamId?: string | null;
  /** Flattened for display; mirrors course.code when no title is set. */
  courseTitle?: string | null;
  course?: (CourseRef & { titles: { lang: LangCode; title: string }[] }) | null;
  assignedExam?: { id: string; title: string; status: string; numQuestions: number; timerMinutes: number; passPercent: number } | null;
  pc?: { id: string; code: string; name?: string | null } | null;
}

export interface Pc {
  id: string;
  code: string;
  name?: string | null;
  status: 'FREE' | 'BUSY';
  candidate?: Candidate | null;
  lastActiveAt?: string | null;
}

export interface QuestionContent {
  id: string;
  lang: LangCode;
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
}

export interface Question {
  id: string;
  number: number;
  pattern?: string | null;
  category?: string | null;
  imagePath?: string | null;
  optionImageA?: string | null;
  optionImageB?: string | null;
  optionImageC?: string | null;
  optionImageD?: string | null;
  correctLetter: 'A' | 'B' | 'C' | 'D' | null;
  /** True when the question belongs to a single exam instead of the shared bank. */
  isCustom?: boolean;
  customExamId?: string | null;
  contents: QuestionContent[];
}

export interface Exam {
  id: string;
  title: string;
  description?: string | null;
  timerMinutes: number;
  passPercent: number;
  numQuestions: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
  courseId?: string | null;
  courseTitle?: string | null;
  /** Price of one exam trial in the portal; null/0 means trials are not sold. */
  priceRwf?: number | null;
  _count?: { sessions: number; questions: number; customQuestions?: number; finishedSessions?: number };
}

export interface LocalizedText {
  en: string;
  fr: string;
  ki: string;
}

export type OptionImages = { A: string | null; B: string | null; C: string | null; D: string | null };

export interface ExamQuestionPayload {
  id: string;
  number: number;
  imagePath?: string | null;
  /** Present in lesson practice quizzes (instant feedback); not sent to the PC exam. */
  correctLetter?: 'A' | 'B' | 'C' | 'D' | null;
  text: LocalizedText;
  options: { A: LocalizedText; B: LocalizedText; C: LocalizedText; D: LocalizedText };
  optionImages?: OptionImages | null;
  selected?: ('A' | 'B' | 'C' | 'D') | null;
}

export interface SessionPayload {
  session: {
    id: string;
    status: string;
    startedAt?: string | null;
    timeRemaining?: number | null;
    currentQuestion: number;
    answeredCount: number;
    totalQuestions: number;
  };
  exam: {
    id: string;
    title: string;
    timerMinutes: number;
    passPercent: number;
    shuffleOptions: boolean;
  };
  candidate: Pick<Candidate, 'id' | 'firstName' | 'lastName' | 'middleName' | 'nationalId' | 'photoPath' | 'preferredLang'>;
  questions: ExamQuestionPayload[];
}

export interface ExamResult {
  id: string;
  sessionId: string;
  attemptNo: number;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  scorePercent: number;
  passed: boolean;
  awardedAt: string;
  candidate?: {
    id: string;
    name: string;
    nationalId: string;
    photoPath?: string | null;
    preferredLang?: LangCode;
  };
  pcCode?: string | null;
  durationSecs?: number | null;
}

export interface SessionReviewItem {
  number: number;
  imagePath?: string | null;
  text: LocalizedText;
  options: { A: LocalizedText; B: LocalizedText; C: LocalizedText; D: LocalizedText };
  optionImages?: OptionImages | null;
  correctLetter: 'A' | 'B' | 'C' | 'D' | null;
  selectedLetter: 'A' | 'B' | 'C' | 'D' | null;
  isCorrect: boolean | null;
}

export interface SessionReview {
  session: {
    id: string;
    status: string;
    startedAt?: string | null;
    endedAt?: string | null;
    timeRemaining?: number | null;
    createdAt: string;
  };
  exam: { id: string; title: string; passPercent: number; timerMinutes: number };
  candidate: {
    id: string;
    firstName: string;
    lastName: string;
    middleName?: string | null;
    nationalId: string;
    photoPath?: string | null;
    preferredLang: LangCode;
  };
  pc: { id: string; code: string } | null;
  result: {
    id: string;
    scorePercent: number;
    passed: boolean;
    correctCount: number;
    wrongCount: number;
    unansweredCount: number;
    totalQuestions: number;
    awardedAt: string;
  } | null;
  answers: SessionReviewItem[];
}

// ---------- Lessons ----------
export type LessonStatus = 'DRAFT' | 'PUBLISHED';

export interface LessonSummary {
  id: string;
  slug: string;
  category?: string | null;
  coverPath?: string | null;
  title: string;
  summary: string;
  blockCount: number;
  quizCount: number;
}

export interface LessonBlockImagePayload {
  id: string;
  path: string;
  /** Caption in the requested language (falls back server-side when missing). */
  caption: string | null;
}

export interface LessonBlockPayload {
  id: string;
  order: number;
  imagePath?: string | null;
  videoPath?: string | null;
  /** Every illustration of the block, in order; legacy single images appear here too. */
  images: LessonBlockImagePayload[];
  heading: string;
  body: string;
  videoUrl: string | null;
}

export interface LessonDetail extends LessonSummary {
  blocks: LessonBlockPayload[];
  /** Practice questions picked from the bank; correctLetter enables instant feedback. */
  quiz: ExamQuestionPayload[];
}

// ---------- E-learning (student course dashboard) ----------

/** One student's saved standing on one lesson, as maintained by the server. */
export interface LearnProgress {
  contentRead: boolean;
  answeredCount: number;
  correctCount: number;
  quizCount: number;
  bestPercent: number | null;
  lastPercent: number | null;
  quizAttempts: number;
  completedAt: string | null;
  /** 0–100: half content read, half exercise answered. */
  percent: number;
}

export interface LearnLessonSummary {
  position: number;
  id: string;
  slug: string;
  category?: string | null;
  coverPath?: string | null;
  title: string;
  summary: string;
  blockCount: number;
  quizCount: number;
  progress: LearnProgress;
}

export interface LearnCourse {
  id: string;
  code: string;
  category?: string | null;
  title: string;
  summary: string;
  lessons: LearnLessonSummary[];
  exams: { id: string; title: string; numQuestions: number; timerMinutes: number; passPercent: number }[];
  stats: { lessonCount: number; lessonsRead: number; exercisesDone: number; percent: number };
}

/** A lesson as the student sees it: content, exercise (with saved picks) + progress. */
export interface LearnLessonDetail {
  id: string;
  slug: string;
  category?: string | null;
  coverPath?: string | null;
  title: string;
  summary: string;
  blocks: LessonBlockPayload[];
  quiz: ExamQuestionPayload[];
  progress: LearnProgress;
}

export interface LessonTitleRow {
  lang: 'KI' | 'EN' | 'FR';
  title: string;
  summary: string;
}
export interface LessonBlockContentRow {
  lang: 'KI' | 'EN' | 'FR';
  heading: string;
  body: string;
  videoUrl: string;
}

export interface LessonBlockImageRow {
  /** Absent for images added in the editor that have not been saved yet. */
  id?: string;
  path: string;
  captions: { lang: 'KI' | 'EN' | 'FR'; caption: string }[];
}

export interface LessonBlockRow {
  /** Absent for blocks added in the editor that have not been saved yet. */
  id?: string;
  order: number;
  imagePath: string | null;
  videoPath: string | null;
  images: LessonBlockImageRow[];
  contents: LessonBlockContentRow[];
}

export interface AdminLessonSummary {
  id: string;
  slug: string;
  category?: string | null;
  coverPath?: string | null;
  order: number;
  status: LessonStatus;
  titleEn: string;
  titleKi: string;
  titleFr: string;
  blockCount: number;
  quizCount: number;
}

// ---------- Courses ----------
export type CourseStatus = 'DRAFT' | 'PUBLISHED';

export interface CourseTitleRow {
  lang: LangCode;
  title: string;
  summary: string;
}

export interface AdminCourseSummary {
  id: string;
  code: string;
  category?: string | null;
  status: CourseStatus;
  order: number;
  titleEn: string;
  titleKi: string;
  titleFr: string;
  lessonCount: number;
  examCount: number;
  candidateCount: number;
  /** Selling price in the portal; null/0 means the course is free. */
  priceRwf: number | null;
}

/** A lesson as nested inside course lesson links (raw row; titles joined separately). */
export interface LessonRow {
  id: string;
  slug: string;
  category?: string | null;
  coverPath?: string | null;
  order: number;
  status: LessonStatus;
  createdAt?: string;
  updatedAt?: string;
}

/** A lesson as it appears inside a course, with its title already resolved. */
export interface CourseLessonRef {
  id: string;
  slug: string;
  category?: string | null;
  coverPath?: string | null;
  status: string;
  title: string;
  summary: string;
}

export interface AdminCourseDetail {
  id: string;
  code: string;
  category?: string | null;
  status: CourseStatus;
  order: number;
  priceRwf: number | null;
  titles: { lang: LangCode; title: string; summary: string | null }[];
  lessonLinks: { id: string; order: number; lesson: LessonRow & { titles: { lang: LangCode; title: string; summary: string | null }[] } }[];
  exams: Exam[];
  candidates: Pick<Candidate, 'id' | 'nationalId' | 'firstName' | 'lastName' | 'photoPath' | 'assignedExamId'>[];
}

/** The exam's question set: bank picks plus questions written for this exam. */
export interface ExamQuestionSet {
  selected: Question[];
  custom: Question[];
  customCount: number;
}

// ---------- Live monitor (admin dashboard) ----------

export interface MonitorSummary {
  totalPcs: number;
  busyPcs: number;
  freePcs: number;
  totalSessions: number;
  activeSessions: number;
  finishedSessions: number;
}

export type MonitorPc = Pc & {
  candidate?: (Pick<
    Candidate,
    'id' | 'firstName' | 'lastName' | 'photoPath' | 'maxTrials' | 'durationMinutes' | 'courseTitle'
  > & {
    assignedExam: { id: string; title: string; status: string } | null;
  }) | null;
  activeSession?: { id: string; examTitle: string; startedAt?: string | null; timeRemaining?: number | null } | null;
  lastResult?: {
    id: string;
    examTitle: string;
    endedAt?: string | null;
    result: { passed: boolean; scorePercent: number; correctCount: number; totalQuestions: number } | null;
  } | null;
};

// ---------- Student portal (self-service) ----------

/** The logged-in portal account — a Candidate with login credentials. */
export interface PortalStudent {
  id: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  phone?: string | null;
  nationalId: string;
  preferredLang: LangCode;
  status: 'ACTIVE' | 'BLOCKED';
  purchasedTrials: number;
}

/** One course card on the portal dashboard. */
export interface PortalCourseItem {
  id: string;
  code: string;
  category?: string | null;
  title: string;
  summary: string;
  priceRwf: number | null;
  hasAccess: boolean;
  lessonCount: number;
  examCount: number;
  percent: number;
}

/** A course detail as the portal serves it: the station shape plus access flags. */
export interface PortalCourse extends LearnCourse {
  priceRwf: number | null;
  hasAccess: boolean;
}

export type PaymentProvider = 'MOMO_MTN' | 'MOMO_AIRTEL' | 'MOCK' | 'MANUAL';
export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';

/** Everything for sale in the portal shop, plus the providers that can take money. */
export interface PortalShop {
  providers: PaymentProvider[];
  student: { purchasedTrials: number };
  courses: {
    id: string;
    title: string;
    summary: string;
    priceRwf: number;
    lessonCount: number;
    owned: boolean;
  }[];
  exams: {
    id: string;
    title: string;
    priceRwf: number;
    numQuestions: number;
    timerMinutes: number;
    passPercent: number;
    courseId: string | null;
    courseTitle: string | null;
  }[];
}

export interface PortalPayment {
  id: string;
  kind: 'COURSE' | 'TRIALS';
  trials: number;
  amount: number;
  currency: string;
  provider: PaymentProvider;
  status: PaymentStatus;
  phoneNumber: string | null;
  note: string | null;
  courseTitle: string | null;
  examTitle: string | null;
  createdAt: string;
  paidAt: string | null;
  providerRef?: string | null;
}

/** What a gateway tells the checkout screen to do next (push prompt, demo box, transfer instructions…). */
export interface CheckoutInstruction {
  mode: string;
  amount?: number;
  currency?: string;
  message?: string;
  [key: string]: unknown;
}