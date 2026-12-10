// Shared admin/domain types. All data flows through the backend API (see
// `lib/api.ts`); this module only holds the TypeScript shapes that components
// and the API layer import. No mock users or seed data live here.

export type Subject = "reading" | "listening" | "writing" | "speaking" | "grammar" | "vocabulary"

export interface GroupSubject {
  id: string
  key?: string | null
  nameUz: string
  nameRu: string
  nameEn: string
  isEnglish: boolean
  isHidden?: boolean
}

export interface GroupRoom {
  id: string
  name: string
  capacity: number | null
  archived?: boolean
}

export interface Group {
  id: string
  name: string
  description?: string
  teacherId?: string
  /** Display name from API list/detail — avoid loading /users just for labels. */
  teacherName?: string | null
  subjectId?: string | null
  subject?: GroupSubject | null
  roomId?: string | null
  room?: GroupRoom | null
  /** Computed by the API from User.groupId; prefer `studentsInGroup()` when students are loaded. */
  studentIds: string[]
  monthlyFee?: number
  /** JS weekday indices: 0 = Sun … 6 = Sat */
  lessonWeekdays?: number[]
  lessonStartTime?: string
  lessonEndTime?: string
  createdAt: string
}

/** Group members — canonical membership is Student.groupId (User collection). */
export function studentsInGroup(students: Student[], groupId: string): Student[] {
  const id = String(groupId)
  return students.filter((s) => s.groupId != null && String(s.groupId) === id)
}

export function groupMemberCount(students: Student[], groupId: string): number {
  return studentsInGroup(students, groupId).length
}

/** Effective monthly fee: stored on student or inherited from their group. */
export function studentMonthlyFee(student: Student, group?: Group | null): number {
  if (typeof student.monthlyFee === "number") return student.monthlyFee
  if (typeof group?.monthlyFee === "number") return group.monthlyFee
  return 0
}

export interface Student {
  id: string
  login: string
  name: string
  email?: string
  phone?: string
  groupId?: string
  joinedAt: string
  /** When the student was assigned to the current group (for attendance). */
  groupJoinedAt?: string
  monthlyFee?: number
  notes?: string
  targetBand?: number | null
  targetExamDate?: string | null
  isActive?: boolean
  deletedAt?: string | null
  lastLoginAt?: string | null
}

export type StaffType = "super_admin" | "admin" | "teacher"

export interface StaffUser {
  id: string
  login: string
  email: string
  name: string
  type: StaffType
  isPremium?: boolean
  /** Resolved RBAC permission strings (from role + extras). */
  permissions?: string[]
  /** Raw extra grants stored on the user (`students.view_all`, …). */
  legacyPermissions?: string[]
  roleId?: string | null
  role?: { id: string | null; key: string; name: string } | null
  teaches?: boolean
}

export type HomeworkStatus =
  | "pending"
  | "in_progress"
  | "paused"
  | "needs_retry"
  | "submitted"
  | "graded"

export interface HomeworkAssignment {
  id: string
  title: string
  description: string
  subject: Subject
  groupId: string
  dueAt: string
  estimatedMinutes: number
  createdAt: string
  createdBy: string
  /** Optional reference to a grammar/vocab exercise by slug. */
  exerciseSlug?: string
  /** Countdown limit in minutes for the student. Undefined = unlimited. */
  timeLimitMinutes?: number
  masteryMode?: boolean
  requiredAccuracy?: number
}

export interface HomeworkMistake {
  questionId: number
  prompt: string
  userAnswer: string
  correctAnswer: string
  explanation?: string
  /** Teacher IELTS band for a speaking recording (0–9, legacy). */
  score?: number
  /** Speaking rubric scores (1–10) set by the teacher. */
  grammarScore?: number
  vocabularyScore?: number
  fluencyScore?: number
  pronunciationScore?: number
  /** Teacher feedback for a single speaking recording. */
  feedback?: string
    /** Auto-generated speech-to-text (Whisper) — may be inaccurate. */
    transcription?: string
  }

export interface HomeworkAttemptItem {
  questionId: number
  prompt: string
  isCorrect: boolean
}

export interface ReadingAnswerRecord {
  questionId: number
  userAnswer: string
}

export interface HomeworkAttempt {
  totalQuestions: number
  correctCount: number
  durationSeconds?: number
  failedDueToCheating?: boolean
  cheatingReason?: string
  mistakes: HomeworkMistake[]
  /** True when the student ran out of time before finishing all questions. */
  timedOut?: boolean
  /** How many questions the student actually reached before time ran out. */
  answeredCount?: number
  /** Per-question answers for IELTS reading homework. */
  readingAnswers?: ReadingAnswerRecord[]
  mode?: "full" | "mistakes_only"
  passed?: boolean
  items?: HomeworkAttemptItem[]
  listeningStats?: {
    totalListenSeconds: number
    seekCount: number
    rewindCount: number
    forwardCount: number
    seeks: Array<{ fromSeconds: number; toSeconds: number; atMs: number }>
    listenedSegments?: Array<{ startSeconds: number; endSeconds: number }>
    podcastDurationSeconds: number
    completedListening: boolean
    wordsReviewed: number
  }
}

export interface HomeworkSubmission {
  id: string
  homeworkId: string
  studentId: string
  topic?: string
  subject?: Subject
  homeworkTitle?: string
  assignedAt?: string
  lastEntryAt?: string
  entryCount?: number
  violationCount?: number
  elapsedSeconds?: number
  status: HomeworkStatus
  score?: number
  /** When the student opened/began the exercise. */
  startedAt?: string
  submittedAt?: string
  feedback?: string
  attempt?: HomeworkAttempt
  attempts?: HomeworkAttempt[]
  masteryMode?: boolean
  attemptsCount?: number
  integrityStatus?: "ok" | "cheating_suspicion" | "cheating_detected"
  pausedAt?: string
  pauseUsed?: boolean
  events?: Array<{
    at: string
    type: string
    reason?: string
    entryCount?: number
    metadata?: Record<string, unknown>
  }>
}

export type PaymentStatus = "pending" | "partial" | "paid" | "overdue"

export interface Payment {
  id: string
  studentId: string
  groupId: string
  amount: number
  paidAmount?: number
  periodMonth?: string
  periodLabel: string
  dueDate: string
  paidDate?: string
  method?: "cash" | "card" | "transfer" | null
  discountAmount?: number
  status: PaymentStatus
  notes?: string
  createdBy?: string | null
  createdByName?: string | null
}

export type AttendanceStatus = "present" | "absent" | "late" | "excused"

export interface AttendanceRecord {
  studentId: string
  status?: AttendanceStatus
  notes?: string
}

export interface LessonSession {
  id: string
  groupId: string
  date: string
  topic?: string
  notes?: string
  fromSchedule?: boolean
  roomId?: string | null
  room?: GroupRoom | null
  canceled?: boolean
  cancelReason?: string
  /** Only `teacher` reduces conducted-lessons KPI. */
  cancelFault?: "teacher" | "student" | "admin" | "external"
  attendanceMarked?: boolean
  attendance: AttendanceRecord[]
  createdAt: string
  updatedAt: string
}

export interface StudentHomeworkEntry {
  homework: HomeworkAssignment
  submission: HomeworkSubmission
}

export type ControlWorkSubject = "vocabulary" | "grammar" | "reading" | "listening" | "writing"

export interface ControlWorkStep {
  subject: ControlWorkSubject
  title: string
  exerciseSlug?: string
  deckSlug?: string
  testId?: string
  topic?: string
}

export interface ControlWork {
  id: string
  title: string
  description: string
  groupId: string
  dueAt: string
  timeLimitMinutes?: number
  createdBy: string
  createdAt: string
  steps: ControlWorkStep[]
}

export interface ControlWorkStepResult {
  stepIndex: number
  status: "pending" | "completed"
  attempt?: HomeworkAttempt
  submittedAt?: string
}

export interface ControlWorkSubmission {
  id: string
  controlWorkId: string
  studentId: string
  status: HomeworkStatus
  currentStep: number
  stepResults: ControlWorkStepResult[]
  score?: number
  startedAt?: string
  submittedAt?: string
  feedback?: string
  integrityStatus?: "ok" | "cheating_suspicion" | "cheating_detected"
  pausedAt?: string
  pauseUsed?: boolean
}

export interface StudentControlWorkEntry {
  controlWork: ControlWork
  submission: ControlWorkSubmission
}

export interface StudentProgress {
  totalHomework: number
  completedHomework: number
  pendingHomework: number
  averageScore: number | null
  upcomingPayment?: Payment
  unpaidTotal: number
  paidTotal: number
}
