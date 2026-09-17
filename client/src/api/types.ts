export type LangCode = 'KI' | 'EN' | 'FR';

export interface Candidate {
  id: string;
  nationalId: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  photoPath?: string | null;
  preferredLang: LangCode;
  status: 'ACTIVE' | 'BLOCKED';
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
  correctLetter: 'A' | 'B' | 'C' | 'D' | null;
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
  _count?: { sessions: number; questions: number; examResults: number };
}

export interface LocalizedText {
  en: string;
  fr: string;
  ki: string;
}

export interface ExamQuestionPayload {
  id: string;
  number: number;
  imagePath?: string | null;
  text: LocalizedText;
  options: { A: LocalizedText; B: LocalizedText; C: LocalizedText; D: LocalizedText };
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
  candidate: Pick<Candidate, 'id' | 'firstName' | 'lastName' | 'middleName' | 'photoPath'>;
  questions: ExamQuestionPayload[];
}

export interface ExamResult {
  id: string;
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
  };
  pcCode?: string | null;
  durationSecs?: number | null;
}