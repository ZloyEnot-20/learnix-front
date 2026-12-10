"use client"

import { useDeferredValue, useEffect, useMemo, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { AppDatePicker } from "@/components/ui/app-date-picker"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Atom,
  BookMarked,
  BookOpen,
  BookOpenText,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  FlaskConical,
  Folder,
  Headphones,
  Infinity,
  Languages,
  Leaf,
  ListChecks,
  Mic,
  Monitor,
  PenLine,
  Search,
  SpellCheck,
  UserPlus,
  Users,
} from "lucide-react"
import ExercisePreviewDialog from "@/components/exercises/exercise-preview-dialog"
import MaterialsGrid from "@/components/exercises/materials-grid"
import ExplanationPreview from "@/components/exercises/explanation-preview"
import ExerciseTypeFilter, {
  type ExerciseTypeValue,
} from "@/components/exercises/exercise-type-filter"
import { getMaterialsForTopic } from "@/lib/grammar-materials"
import {
  formatDuration,
  groupExercisesByTopic,
  buildTopicSummaries,
  topicTitle,
  type TopicMeta,
  type TopicSummary,
} from "@/lib/grammar-utils"
import { folderColorClass } from "@/lib/folder-colors"
import type { GrammarExercise } from "@/lib/grammar-types"
import { exerciseMatchesType } from "@/lib/grammar-question-types"
import {
  listVocabDecks,
  fetchVocabDecks,
  onVocabDecksInvalidate,
  vocabHomeworkSlug,
  type VocabDeck,
} from "@/lib/vocabulary-data"
import {
  listPodcasts,
  fetchPodcasts,
  onPodcastsInvalidate,
  podcastHomeworkSlug,
  podcastHasWords,
  type PodcastEpisode,
} from "@/lib/podcast-data"
import { ReadingTypeFilters } from "@/components/exercises/reading-type-filters"
import { ListeningTypeFilters } from "@/components/exercises/listening-type-filters"
import {
  listReadings,
  fetchReadingSummaries,
  fetchReading,
  readingHomeworkSlug,
  filterCefrReadingsByLevel,
  filterIeltsReadings,
  type IeltsReadingSummary,
} from "@/lib/reading-data"
import {
  listListenings,
  fetchListeningSummaries,
  listeningHomeworkSlug,
  type IeltsListeningSummary,
} from "@/lib/listening-data"
import {
  collectAvailableReadingTypes,
  filterReadingsByQuestionType,
  readingQuestionTypeLabel,
  sortReadingQuestionTypes,
} from "@/lib/reading-question-types"
import {
  collectAvailableListeningTypes,
  filterListeningsByQuestionType,
  listeningQuestionTypeLabel,
  sortListeningQuestionTypes,
} from "@/lib/listening-question-types"
import {
  IELTS_LEVEL,
  IELTS_LEVEL_KEY,
  IELTS_LEVEL_PALETTE,
  IELTS_SUBJECT_FOLDERS,
  cefrReadingStats,
  ieltsCategoryStats,
  ieltsFolderStats,
  isIeltsLevel,
} from "@/lib/ielts-exercises"
import type { Group } from "@/lib/admin-storage"
import { groupMemberCount } from "@/lib/admin-storage"
import { homeworkApi, subjectsApi, type Subject } from "@/lib/api"
import { useAdminData } from "@/lib/admin-data-context"
import { selectableGroups } from "@/lib/entry-test-group"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { useToast } from "@/hooks/use-toast"
import { LevelFolderCardsSkeleton } from "./skeletons"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import {
  ExerciseAssignTable,
  type AssignableExercisePayload,
} from "@/components/admin/exercise-assign-table"
import { BulkAssignDialog } from "@/components/admin/bulk-assign-dialog"
import {
  grammarExerciseToTableRow,
  vocabDeckToTableRow,
  podcastToTableRow,
  readingToTableRow,
  listeningToTableRow,
} from "@/lib/exercise-table-mappers"

const DIFFICULTY_META: Record<
  GrammarExercise["difficulty"],
  { label: string; cls: string; dot: string }
> = {
  easy: {
    label: "Easy",
    cls: "bg-emerald-50 text-emerald-700 ring-emerald-200/60",
    dot: "bg-emerald-500",
  },
  medium: {
    label: "Medium",
    cls: "bg-amber-50 text-amber-800 ring-amber-200/60",
    dot: "bg-amber-500",
  },
  hard: {
    label: "Hard",
    cls: "bg-rose-50 text-rose-700 ring-rose-200/60",
    dot: "bg-rose-500",
  },
  mixed: {
    label: "Mixed",
    cls: "bg-violet-50 text-violet-700 ring-violet-200/60",
    dot: "bg-violet-500",
  },
}

const LEVEL_PALETTE: Record<string, string> = {
  A1: "bg-emerald-100 text-emerald-700 ring-emerald-200/70",
  A2: "bg-lime-100 text-lime-800 ring-lime-200/70",
  B1: "bg-sky-100 text-sky-700 ring-sky-200/70",
  B2: "bg-amber-100 text-amber-800 ring-amber-200/70",
  C1: "bg-rose-100 text-rose-700 ring-rose-200/70",
  C2: "bg-purple-100 text-purple-700 ring-purple-200/70",
}

interface SubjectFolder {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  cls: string
}

/** Skill folders inside CEFR levels (English only). IELTS skills live under the IELTS folder. */
const CEFR_SUBJECT_FOLDER_DEFS: Omit<SubjectFolder, "label">[] = [
  { id: "grammar", icon: SpellCheck, cls: "bg-amber-100 text-amber-800 ring-amber-200/70" },
  { id: "vocabulary", icon: BookMarked, cls: "bg-violet-100 text-violet-700 ring-violet-200/70" },
  { id: "reading", icon: BookOpen, cls: "bg-sky-100 text-sky-700 ring-sky-200/70" },
  { id: "podcasts", icon: Headphones, cls: "bg-indigo-100 text-indigo-700 ring-indigo-200/70" },
  { id: "speaking", icon: Mic, cls: "bg-sky-100 text-sky-700 ring-sky-200/70" },
  { id: "writing", icon: PenLine, cls: "bg-emerald-100 text-emerald-700 ring-emerald-200/70" },
]

/** Grade / collection folders for non-English curriculum subjects. */
const GENERAL_GRADE_FOLDERS: { key: string; label: string; cls: string }[] = [
  { key: "g1", label: "Grade 1", cls: "bg-emerald-100 text-emerald-700 ring-emerald-200/70" },
  { key: "g2", label: "Grade 2", cls: "bg-lime-100 text-lime-800 ring-lime-200/70" },
  { key: "g3", label: "Grade 3", cls: "bg-sky-100 text-sky-700 ring-sky-200/70" },
  { key: "g4", label: "Grade 4", cls: "bg-cyan-100 text-cyan-800 ring-cyan-200/70" },
  { key: "g5", label: "Grade 5", cls: "bg-amber-100 text-amber-800 ring-amber-200/70" },
  { key: "g6", label: "Grade 6", cls: "bg-orange-100 text-orange-800 ring-orange-200/70" },
  { key: "g7", label: "Grade 7", cls: "bg-rose-100 text-rose-700 ring-rose-200/70" },
  { key: "g8", label: "Grade 8", cls: "bg-violet-100 text-violet-700 ring-violet-200/70" },
  { key: "g9", label: "Grade 9", cls: "bg-purple-100 text-purple-700 ring-purple-200/70" },
  { key: "collection", label: "Collection", cls: "bg-slate-100 text-slate-700 ring-slate-200/70" },
]

function curriculumIcon(subject: Subject): React.ComponentType<{ className?: string }> {
  const key = (subject.key ?? "").toLowerCase()
  if (subject.isEnglish || key === "english") return Languages
  if (key === "math" || key === "mathematics") return Calculator
  if (key === "physics") return Atom
  if (key === "chemistry") return FlaskConical
  if (key === "biology") return Leaf
  if (key === "it") return Monitor
  return BookMarked
}

function curriculumAccent(subject: Subject): string {
  const key = (subject.key ?? "").toLowerCase()
  if (subject.isEnglish || key === "english") return "bg-sky-100 text-sky-700 ring-sky-200/70"
  if (key === "math" || key === "mathematics") return "bg-violet-100 text-violet-700 ring-violet-200/70"
  if (key === "physics") return "bg-indigo-100 text-indigo-700 ring-indigo-200/70"
  if (key === "chemistry") return "bg-emerald-100 text-emerald-700 ring-emerald-200/70"
  if (key === "biology") return "bg-lime-100 text-lime-800 ring-lime-200/70"
  if (key === "it") return "bg-slate-100 text-slate-700 ring-slate-200/70"
  return "bg-amber-100 text-amber-800 ring-amber-200/70"
}

function levelBadgeClass(level: string): string {
  const key = level.split(/[-–]/)[0].trim().toUpperCase()
  return LEVEL_PALETTE[key] ?? "bg-slate-100 text-slate-700 ring-slate-200/70"
}

function prettifySubtopic(subtopic: string): string {
  return subtopic
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ")
}

const CEFR_ORDER = ["A1", "A2", "B1", "B2", "C1", "C2"]

/** Visible CEFR level folders (C2/Expert is hidden — content folds into C1). */
const LEVELS: { key: string; label: string }[] = [
  { key: "A1", label: "Beginner" },
  { key: "A2", label: "Elementary" },
  { key: "B1", label: "Intermediate" },
  { key: "B2", label: "Upper-Intermediate" },
  { key: "C1", label: "Advanced" },
]

const LEVEL_LABELS: Record<string, string> = {
  A1: "Beginner",
  A2: "Elementary",
  B1: "Intermediate",
  B2: "Upper-Intermediate",
  C1: "Advanced",
  C2: "Expert",
  Other: "Other",
}

/** The entry (lowest) CEFR level a topic belongs to — used to bucket it into a folder. */
function primaryLevel(levels: string[]): string {
  let best = Number.MAX_SAFE_INTEGER
  for (const l of levels) {
    for (const part of l.split(/[-–]/)) {
      const idx = CEFR_ORDER.indexOf(part.trim().toUpperCase())
      if (idx >= 0 && idx < best) best = idx
    }
  }
  return best === Number.MAX_SAFE_INTEGER ? "Other" : CEFR_ORDER[best]
}

/** Map any level (incl. "Other") onto a visible band (A1–C1). C2 folds into C1. */
function clampToFixedLevel(level: string): string {
  if (level === "C2") return "C1"
  return CEFR_ORDER.includes(level) ? level : "A1"
}

/**
 * The folder a topic lives in: its *dominant* level (most common entry level
 * across its exercises) rather than the absolute minimum, so a wide-ranging
 * topic isn't dragged into the lowest folder by one introductory exercise.
 * Placeholder topics without exercises fall back to their declared range.
 */
function topicFolderLevel(topic: TopicSummary): string {
  if (!topic.exercises.length) return primaryLevel(topic.levels)
  const counts = new Map<string, number>()
  for (const ex of topic.exercises) {
    const lvl = primaryLevel([ex.level])
    counts.set(lvl, (counts.get(lvl) ?? 0) + 1)
  }
  const order = [...CEFR_ORDER, "Other"]
  let bestLevel = "Other"
  let bestCount = -1
  for (const [lvl, count] of counts) {
    if (count > bestCount || (count === bestCount && order.indexOf(lvl) < order.indexOf(bestLevel))) {
      bestLevel = lvl
      bestCount = count
    }
  }
  return bestLevel
}

function summariseLevels(levels: string[]): { display: string; cls: string } {
  const all = new Set<string>()
  for (const l of levels) {
    l.split(/[-–]/).forEach((p) => {
      const trimmed = p.trim().toUpperCase()
      if (trimmed) all.add(trimmed)
    })
  }
  const sorted = [...all]
    .filter((x) => CEFR_ORDER.includes(x))
    .sort((a, b) => CEFR_ORDER.indexOf(a) - CEFR_ORDER.indexOf(b))
  if (sorted.length === 0) {
    return { display: levels[0] ?? "—", cls: "bg-slate-100 text-slate-700" }
  }
  const min = sorted[0]
  const max = sorted[sorted.length - 1]
  const display = min === max ? min : `${min}–${max}`
  const palette: Record<string, string> = {
    A1: "bg-emerald-100 text-emerald-700",
    A2: "bg-lime-100 text-lime-800",
    B1: "bg-sky-100 text-sky-700",
    B2: "bg-amber-100 text-amber-800",
    C1: "bg-rose-100 text-rose-700",
    C2: "bg-purple-100 text-purple-700",
  }
  return { display, cls: palette[min] ?? "bg-slate-100 text-slate-700" }
}

interface ExercisesSectionProps {
  /** Used when assigning homework — author label. */
  createdByName: string
  /** If true, shows the "Assign to group" button for admin/teacher. */
  canAssign: boolean
  /** Optional: notify parent when homework is assigned (e.g. to refresh badges). */
  onHomeworkAssigned?: () => void
}

export default function ExercisesSection({
  createdByName,
  canAssign,
  onHomeworkAssigned,
}: ExercisesSectionProps) {
  const { toast } = useToast()
  const { t, locale } = useI18n()
  const CEFR_SUBJECT_FOLDERS: SubjectFolder[] = useMemo(
    () =>
      CEFR_SUBJECT_FOLDER_DEFS.map((f) => ({
        ...f,
        label: t(`exercises.cat.${f.id}`),
      })),
    [t],
  )
  const GENERAL_GRADE_FOLDERS_I18N = useMemo(
    () =>
      GENERAL_GRADE_FOLDERS.map((f) => ({
        ...f,
        label: t(`exercises.grade.${f.key}`),
      })),
    [t],
  )
  const LEVELS_I18N = useMemo(
    () =>
      LEVELS.map((l) => ({
        ...l,
        label: t(
          ({
            A1: "exercises.cefr.beginner",
            A2: "exercises.cefr.elementary",
            B1: "exercises.cefr.intermediate",
            B2: "exercises.cefr.upperIntermediate",
            C1: "exercises.cefr.advanced",
          } as Record<string, string>)[l.key] ?? "exercises.cefr.other",
        ),
      })),
    [t],
  )
  const difficultyMeta = useMemo(
    () =>
      (Object.keys(DIFFICULTY_META) as (keyof typeof DIFFICULTY_META)[]).reduce(
        (acc, key) => {
          acc[key] = { ...DIFFICULTY_META[key], label: t(`exercises.difficulty.${key}`) }
          return acc
        },
        {} as typeof DIFFICULTY_META,
      ),
    [t],
  )
  const levelLabels = useMemo(
    () => ({
      A1: t("exercises.cefr.beginner"),
      A2: t("exercises.cefr.elementary"),
      B1: t("exercises.cefr.intermediate"),
      B2: t("exercises.cefr.upperIntermediate"),
      C1: t("exercises.cefr.advanced"),
      C2: t("exercises.cefr.expert"),
      Other: t("exercises.cefr.other"),
    }),
    [t],
  )
  const {
    groups,
    exercises,
    topicsMeta,
    exercisesReady,
  } = useAdminData()
  const assignableGroups = useMemo(() => selectableGroups(groups), [groups])

  /** Org curriculum subject (English, Math, …) — first navigation step. */
  const [curriculumSubjects, setCurriculumSubjects] = useState<Subject[]>([])
  const [curriculumLoading, setCurriculumLoading] = useState(true)
  const [selectedCurriculum, setSelectedCurriculum] = useState<Subject | null>(null)

  const [selectedLevel, setSelectedLevel] = useState<string | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null)
  const [levelSearch, setLevelSearch] = useState("")
  const deferredSearch = useDeferredValue(levelSearch)
  const [topicTab, setTopicTab] = useState<"exercises" | "materials" | "explanation">("exercises")
  const [topicTypeFilter, setTopicTypeFilter] = useState<ExerciseTypeValue>("all")
  const [previewDeck, setPreviewDeck] = useState<VocabDeck | null>(null)
  const [previewPodcast, setPreviewPodcast] = useState<PodcastEpisode | null>(null)
  const [previewReading, setPreviewReading] = useState<IeltsReadingSummary | null>(null)
  const [previewTarget, setPreviewTarget] = useState<GrammarExercise | null>(null)
  const [selectedExerciseIds, setSelectedExerciseIds] = useState<string[]>([])
  const [bulkAssignOpen, setBulkAssignOpen] = useState(false)
  const [bulkAssignItems, setBulkAssignItems] = useState<AssignableExercisePayload[]>([])
  const loading = !exercisesReady

  useEffect(() => {
    let cancelled = false
    setCurriculumLoading(true)
    subjectsApi
      .list()
      .then((rows) => {
        if (!cancelled) {
          setCurriculumSubjects(rows.filter((s) => !s.isHidden).sort((a, b) => a.sortOrder - b.sortOrder))
        }
      })
      .catch(() => {
        if (!cancelled) setCurriculumSubjects([])
      })
      .finally(() => {
        if (!cancelled) setCurriculumLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const curriculumLabel = (s: Subject) =>
    locale === "ru" ? s.nameRu : locale === "en" ? s.nameEn : s.nameUz

  const resetInsideCurriculum = () => {
    setSelectedLevel(null)
    setSelectedCategory(null)
    setSelectedTopic(null)
    setLevelSearch("")
  }

  const exitCurriculum = () => {
    setSelectedCurriculum(null)
    resetInsideCurriculum()
  }

  const isEnglishCurriculum = selectedCurriculum?.isEnglish === true

  const openBulkAssign = (items: AssignableExercisePayload[]) => {
    setBulkAssignItems(items)
    setBulkAssignOpen(true)
  }

  const handleBulkAssigned = () => {
    setSelectedExerciseIds([])
    setBulkAssignOpen(false)
    setBulkAssignItems([])
    onHomeworkAssigned?.()
  }

  const grammarTopics = useMemo<TopicSummary[]>(() => {
    return buildTopicSummaries(exercises, topicsMeta).filter(
      (t) =>
        t.category === "grammar" ||
        t.category === "vocabulary" ||
        t.category === "speaking",
    )
  }, [exercises, topicsMeta])

  const colorBySlug = useMemo(() => {
    const m = new Map<string, string>()
    for (const meta of topicsMeta) {
      if (meta.color) m.set(meta.slug, meta.color)
    }
    return m
  }, [topicsMeta])

  const [vocabDecks, setVocabDecks] = useState<VocabDeck[]>(() => listVocabDecks())
  useEffect(() => {
    const reload = () => void fetchVocabDecks().then(setVocabDecks)
    reload()
    return onVocabDecksInvalidate(reload)
  }, [])

  const [podcasts, setPodcasts] = useState<PodcastEpisode[]>(() => listPodcasts())
  useEffect(() => {
    const reload = () => void fetchPodcasts().then(setPodcasts)
    reload()
    return onPodcastsInvalidate(reload)
  }, [])

  const [readings, setReadings] = useState<IeltsReadingSummary[]>(() => listReadings())
  const [readingsLoading, setReadingsLoading] = useState(true)
  const [listenings, setListenings] = useState<IeltsListeningSummary[]>(() => listListenings())
  const [listeningsLoading, setListeningsLoading] = useState(true)
  const [readingTypeFilter, setReadingTypeFilter] = useState<string | null>(null)
  const [listeningTypeFilter, setListeningTypeFilter] = useState<string | null>(null)
  useEffect(() => {
    void fetchReadingSummaries()
      .then(setReadings)
      .finally(() => setReadingsLoading(false))
  }, [])

  useEffect(() => {
    void fetchListeningSummaries()
      .then(setListenings)
      .finally(() => setListeningsLoading(false))
  }, [])

  const ieltsReadings = useMemo(() => filterIeltsReadings(readings), [readings])
  const cefrReadingsForLevel = useMemo(
    () =>
      selectedLevel && !isIeltsLevel(selectedLevel)
        ? filterCefrReadingsByLevel(readings, selectedLevel)
        : [],
    [readings, selectedLevel],
  )
  const activeReadings = useMemo(() => {
    if (!selectedLevel) return readings
    return isIeltsLevel(selectedLevel) ? ieltsReadings : cefrReadingsForLevel
  }, [readings, selectedLevel, ieltsReadings, cefrReadingsForLevel])

  const readingQuestionTypes = useMemo(
    () => collectAvailableReadingTypes(activeReadings),
    [activeReadings],
  )
  const filteredReadings = useMemo(
    () => filterReadingsByQuestionType(activeReadings, readingTypeFilter),
    [activeReadings, readingTypeFilter],
  )
  const listeningQuestionTypes = useMemo(
    () => collectAvailableListeningTypes(listenings),
    [listenings],
  )
  const filteredListenings = useMemo(
    () => filterListeningsByQuestionType(listenings, listeningTypeFilter),
    [listenings, listeningTypeFilter],
  )

  useEffect(() => {
    setReadingTypeFilter(null)
    setListeningTypeFilter(null)
  }, [selectedCategory])

  useEffect(() => {
    setSelectedExerciseIds([])
  }, [
    selectedLevel,
    selectedCategory,
    selectedTopic,
    topicTypeFilter,
    readingTypeFilter,
    listeningTypeFilter,
    deferredSearch,
  ])

  const ieltsStats = useMemo(() => ieltsFolderStats(readings, listenings), [readings, listenings])

  // Exactly the six fixed levels, with their content folded in. Topics/decks
  // whose CEFR band falls outside A1–C2 are bucketed into the nearest fixed band.
  const levelFolders = useMemo(() => {
    const topicsByLevel = new Map<string, TopicSummary[]>()
    for (const t of grammarTopics) {
      const lvl = clampToFixedLevel(topicFolderLevel(t))
      if (!topicsByLevel.has(lvl)) topicsByLevel.set(lvl, [])
      topicsByLevel.get(lvl)!.push(t)
    }
    return LEVELS_I18N.map(({ key, label }) => {
      const list = topicsByLevel.get(key) ?? []
      return {
        level: key,
        label,
        topics: list,
        exerciseCount: list.reduce((acc, t) => acc + t.exerciseCount, 0),
        questionCount: list.reduce((acc, t) => acc + t.questionCount, 0),
        wordCount: vocabDecks
          .filter((d) => clampToFixedLevel(primaryLevel([d.level])) === key)
          .reduce((acc, d) => acc + d.words.length, 0),
        // Only grammar topic colours tint the level folder — speaking uses rose
        // per-topic and must not override the fixed A1–C2 palette.
        color: list
          .filter((t) => t.category === "grammar")
          .map((t) => colorBySlug.get(t.topic))
          .find(Boolean),
      }
    })
  }, [grammarTopics, colorBySlug, vocabDecks])

  const vocabDecksForLevel = useMemo(
    () =>
      selectedLevel
        ? vocabDecks.filter((d) => clampToFixedLevel(primaryLevel([d.level])) === selectedLevel)
        : [],
    [selectedLevel, vocabDecks],
  )
  const podcastsForLevel = useMemo(
    () =>
      selectedLevel
        ? podcasts.filter((p) => clampToFixedLevel(primaryLevel([p.level])) === selectedLevel)
        : [],
    [selectedLevel, podcasts],
  )
  const activeLevelFolder = useMemo(
    () => levelFolders.find((f) => f.level === selectedLevel) ?? null,
    [levelFolders, selectedLevel],
  )

  const levelTopics = useMemo(
    () => activeLevelFolder?.topics ?? [],
    [activeLevelFolder],
  )

  const selectedTopicMeta = useMemo<TopicSummary | null>(() => {
    if (!selectedTopic) return null
    return grammarTopics.find((t) => t.topic === selectedTopic) ?? null
  }, [selectedTopic, grammarTopics])

  const topicExercises = useMemo(() => {
    if (!selectedTopic) return []
    return exercises.filter((e) => e.topic === selectedTopic)
  }, [exercises, selectedTopic])

  const visibleTopicExercises = useMemo(
    () =>
      topicTypeFilter === "all"
        ? topicExercises
        : topicExercises.filter((e) => exerciseMatchesType(e, topicTypeFilter)),
    [topicExercises, topicTypeFilter],
  )

  useEffect(() => {
    setTopicTab("exercises")
    setTopicTypeFilter("all")
  }, [selectedTopic])

  const topicSummary = useMemo(() => {
    if (!selectedTopic || topicExercises.length === 0) return null
    return groupExercisesByTopic(topicExercises)[0] ?? null
  }, [selectedTopic, topicExercises])

  // Defer the heavy filtering behind the keystrokes so typing stays smooth, and
  // memoise it so it only recomputes when the query or catalogue changes.
  const searchHits = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase()
    // Only search once the query is meaningful (3+ chars) to avoid noise/lag.
    if (query.length < 3) {
      return {
        query: "",
        topics: [] as TopicSummary[],
        exercises: [] as GrammarExercise[],
        podcasts: [] as PodcastEpisode[],
      }
    }
    const topics = grammarTopics.filter((t) =>
      `${t.title} ${t.topic} ${t.description ?? ""} ${t.levels.join(" ")}`
        .toLowerCase()
        .includes(query),
    )
    const exerciseHits = exercises.filter((e) =>
      `${e.title} ${e.slug} ${e.subtopic} ${e.topic} ${e.level} ${e.description}`
        .toLowerCase()
        .includes(query),
    )
    const podcastHits = podcasts.filter((p) =>
      `${p.title} ${p.slug} ${p.topic} ${p.description ?? ""} ${p.level}`
        .toLowerCase()
        .includes(query),
    )
    return { query, topics, exercises: exerciseHits, podcasts: podcastHits }
  }, [deferredSearch, grammarTopics, exercises, podcasts])

  // ─── Curriculum subject picker (English, Math, …) ────────────────────────
  if (!selectedCurriculum) {
    return (
      <div className="space-y-6">
        {curriculumLoading ? (
          <section className="space-y-4">
            <div className="space-y-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-80" />
            </div>
            <LevelFolderCardsSkeleton count={6} />
          </section>
        ) : curriculumSubjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center">
            <p className="font-medium text-slate-900">{t("exercises.empty.noSubjects")}</p>
            <p className="text-sm text-slate-500">
              {t("exercises.empty.noSubjectsHint")}
            </p>
          </div>
        ) : (
          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{t("exercises.chooseSubject")}</h2>
              <p className="text-sm text-slate-500">{t("exercises.chooseSubjectHint")}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {curriculumSubjects.map((subject) => {
                const Icon = curriculumIcon(subject)
                const accent = curriculumAccent(subject)
                return (
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() => {
                      resetInsideCurriculum()
                      setSelectedCurriculum(subject)
                    }}
                    className="group flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md sm:p-5"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl shadow-sm ring-1",
                        accent,
                      )}
                    >
                      <Icon className="h-6 w-6" />
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <h3 className="text-base font-semibold text-slate-900">
                        {curriculumLabel(subject)}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {subject.isEnglish
                          ? t("exercises.englishLevelsHint")
                          : t("exercises.schoolLevelsHint")}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        )}
      </div>
    )
  }

  // ─── Non-English: grade / collection folders ─────────────────────────────
  if (!isEnglishCurriculum && !selectedTopic && !selectedLevel) {
    return (
      <div className="space-y-5">
        <Breadcrumbs
          items={[
            { label: t("nav.exercises"), onClick: exitCurriculum },
            { label: curriculumLabel(selectedCurriculum) },
          ]}
        />
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{t("exercises.chooseLevel")}</h2>
          <p className="text-sm text-slate-500">
            Open a grade folder or the collection to browse topics for{" "}
            {curriculumLabel(selectedCurriculum)}.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={exitCurriculum}
          className="gap-1.5 border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
        >
          <ChevronLeft className="h-4 w-4" />
          {t("exercises.back")}
        </Button>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {GENERAL_GRADE_FOLDERS_I18N.map((folder) => (
            <LevelFolderCard
              key={folder.key}
              level={folder.key}
              label={folder.label}
              topicCount={0}
              exerciseCount={0}
              questionCount={0}
              colorCls={folder.cls}
              onOpen={() => setSelectedLevel(folder.key)}
            />
          ))}
        </div>
      </div>
    )
  }

  if (!isEnglishCurriculum && !selectedTopic && selectedLevel) {
    const grade =
      GENERAL_GRADE_FOLDERS.find((f) => f.key === selectedLevel)?.label ?? selectedLevel
    return (
      <div className="space-y-5">
        <Breadcrumbs
          items={[
            { label: t("nav.exercises"), onClick: exitCurriculum },
            {
              label: curriculumLabel(selectedCurriculum),
              onClick: () => setSelectedLevel(null),
            },
            { label: grade },
          ]}
        />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{grade}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {curriculumLabel(selectedCurriculum)} · topic folders
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setSelectedLevel(null)}
          className="gap-1.5 border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
        >
          <ChevronLeft className="h-4 w-4" />
          {t("exercises.back")}
        </Button>
        <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center">
          <p className="font-medium text-slate-900">{t("exercises.comingSoon")}</p>
          <p className="text-sm text-slate-500">
            Topic folders for {curriculumLabel(selectedCurriculum)} · {grade} have not been added
            yet.
          </p>
        </div>
      </div>
    )
  }

  // ─── English: CEFR / IELTS level folders ─────────────────────────────────
  if (isEnglishCurriculum && !selectedTopic && !selectedLevel) {
    const query = searchHits.query
    const topicResults = searchHits.topics
    const exerciseResults = searchHits.exercises
    const podcastResults = searchHits.podcasts
    const totalMatches = podcastResults.length + topicResults.length + exerciseResults.length
    return (
      <div className="space-y-6">
        <Breadcrumbs
          items={[
            { label: t("nav.exercises"), onClick: exitCurriculum },
            { label: curriculumLabel(selectedCurriculum) },
          ]}
        />
        {loading ? (
          <section className="space-y-4">
            <div className="space-y-2">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-4 w-80" />
            </div>
            <Skeleton className="h-10 w-full sm:max-w-md rounded-md" />
            <LevelFolderCardsSkeleton count={6} />
          </section>
        ) : levelFolders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center">
            <p className="font-medium text-slate-900">{t("exercises.empty.noExercises")}</p>
            <p className="text-sm text-slate-500">
              {t("exercises.empty.noExercisesHint")}
            </p>
          </div>
        ) : (
          <section className="space-y-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {query ? t("exercises.searchResults") : t("exercises.chooseLevel")}
                  </h2>
                  <p className="text-sm text-slate-500">
                    {query
                      ? t("exercises.search.resultsMatching", { n: totalMatches, q: levelSearch.trim() })
                      : t("exercises.foldersHint")}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={exitCurriculum}
                  className="gap-1.5 border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
                >
                  <ChevronLeft className="h-4 w-4" />
                  {t("exercises.subjects")}
                </Button>
              </div>
              <div className="w-full sm:max-w-md">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={levelSearch}
                    onChange={(e) => setLevelSearch(e.target.value)}
                    placeholder={t("exercises.searchPlaceholder")}
                    className="pl-9"
                  />
                </div>
                {!query && levelSearch.trim().length > 0 && (
                  <p className="mt-1.5 text-xs text-slate-400 duration-200 animate-in fade-in-0">
                    Type at least 3 characters to search.
                  </p>
                )}
              </div>
            </div>

            {query ? (
              totalMatches === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center duration-200 animate-in fade-in-0">
                  <p className="font-medium text-slate-900">{t("exercises.search.nothingFound")}</p>
                  <p className="text-sm text-slate-500">
                    Try a different word, or clear the search to browse by level.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {podcastResults.length > 0 && (
                    <div className="space-y-2.5 duration-300 animate-in fade-in-0 slide-in-from-bottom-1">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Podcasts · {podcastResults.length}
                      </h3>
                      <ExerciseAssignTable
                        rows={podcastResults.map(podcastToTableRow)}
                        canAssign={canAssign}
                        selectedIds={selectedExerciseIds}
                        onSelectionChange={setSelectedExerciseIds}
                        onBulkAssign={openBulkAssign}
                        onPreview={(row) => {
                          const episode = podcastResults.find((p) => p.slug === row.id)
                          if (episode) setPreviewPodcast(episode)
                        }}
                        levelBadgeClass={levelBadgeClass}
                      />
                    </div>
                  )}

                  {topicResults.length > 0 && (
                    <div className="space-y-2.5 duration-300 animate-in fade-in-0 slide-in-from-bottom-1">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Folders · {topicResults.length}
                      </h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {topicResults.map((t) => (
                          <TopicHubCard
                            key={t.topic}
                            topic={t}
                            onSelect={() => setSelectedTopic(t.topic)}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {exerciseResults.length > 0 && (
                    <div className="space-y-2.5 duration-300 animate-in fade-in-0 slide-in-from-bottom-1">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {t("exercises.search.exercisesCount", { n: exerciseResults.length })}
                      </h3>
                      <ExerciseAssignTable
                        rows={exerciseResults.map((ex) =>
                          grammarExerciseToTableRow(ex, DIFFICULTY_META),
                        )}
                        canAssign={canAssign}
                        selectedIds={selectedExerciseIds}
                        onSelectionChange={setSelectedExerciseIds}
                        onBulkAssign={openBulkAssign}
                        onPreview={(row) => {
                          const ex = exerciseResults.find((e) => e.id === row.id)
                          if (ex) setPreviewTarget(ex)
                        }}
                        levelBadgeClass={levelBadgeClass}
                      />
                    </div>
                  )}
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 gap-3 duration-300 animate-in fade-in-0 sm:grid-cols-2 lg:grid-cols-3">
                {levelFolders.map((folder) => (
                  <LevelFolderCard
                    key={folder.level}
                    level={folder.level}
                    label={folder.label}
                    topicCount={folder.topics.length}
                    exerciseCount={folder.exerciseCount}
                    questionCount={folder.questionCount}
                    wordCount={folder.wordCount}
                    colorCls={folderColorClass(folder.color)}
                    onOpen={() => setSelectedLevel(folder.level)}
                  />
                ))}
                <LevelFolderCard
                  level={IELTS_LEVEL_KEY}
                  label={IELTS_LEVEL.label}
                  badge="IELTS"
                  topicCount={ieltsStats.sectionCount}
                  exerciseCount={ieltsStats.passageCount}
                  questionCount={ieltsStats.questionCount}
                  colorCls={IELTS_LEVEL_PALETTE + " ring-indigo-200/70"}
                  onOpen={() => setSelectedLevel(IELTS_LEVEL_KEY)}
                />
              </div>
            )}
          </section>
        )}

        <ExercisePreviewDialog
          exercise={previewTarget}
          open={!!previewTarget}
          onOpenChange={(open) => !open && setPreviewTarget(null)}
        />
        <PodcastPreviewDialog
          episode={previewPodcast}
          open={!!previewPodcast}
          onOpenChange={(open) => !open && setPreviewPodcast(null)}
        />
        <ReadingPreviewDialog
          test={previewReading}
          open={!!previewReading}
          onOpenChange={(open) => !open && setPreviewReading(null)}
        />

        <BulkAssignDialog
          items={bulkAssignItems}
          groups={assignableGroups}
          open={bulkAssignOpen}
          onOpenChange={setBulkAssignOpen}
          onAssigned={handleBulkAssigned}
          createdByName={createdByName}
        />
      </div>
    )
  }

  // ─── Category folders view (inside a level) ──────────────────────────────
  if (!selectedTopic && selectedLevel && !selectedCategory) {
    const subjectFolders = isIeltsLevel(selectedLevel) ? IELTS_SUBJECT_FOLDERS : CEFR_SUBJECT_FOLDERS
    const statsFor = (id: string): { count: number; lines: string[] } => {
      if (isIeltsLevel(selectedLevel)) {
        return ieltsCategoryStats(id, readings, listenings)
      }
      if (id === "vocabulary") {
        const words = vocabDecksForLevel.reduce((acc, d) => acc + d.words.length, 0)
        return {
          count: vocabDecksForLevel.length,
          lines: [
            t("appExercises.nDecks", { n: vocabDecksForLevel.length }),
            t("appExercises.nWords", { n: words }),
          ],
        }
      }
      if (id === "podcasts") {
        const withWords = podcastsForLevel.filter((p) => podcastHasWords(p)).length
        return {
          count: podcastsForLevel.length,
          lines: [
            t("appExercises.nEpisodes", { n: podcastsForLevel.length }),
            withWords > 0 ? t("appExercises.withWords", { n: withWords }) : t("exercises.listeningPractice"),
          ],
        }
      }
      if (id === "reading") {
        return isIeltsLevel(selectedLevel)
          ? ieltsCategoryStats(id, readings, listenings)
          : cefrReadingStats(selectedLevel, readings)
      }
      const topics = levelTopics.filter((t) => t.category === id)
      const exercises = topics.reduce((acc, t) => acc + t.exerciseCount, 0)
      const questions = topics.reduce((acc, t) => acc + t.questionCount, 0)
      return {
        count: topics.length,
        lines: [
          t("appExercises.nTopics", { n: topics.length }),
          t("appExercises.nExercises", { n: exercises }),
          t("appExercises.nQuestions", { n: questions }),
        ],
      }
    }
    return (
      <div className="space-y-5">
        <Breadcrumbs
          items={[
            { label: t("nav.exercises"), onClick: exitCurriculum },
            {
              label: curriculumLabel(selectedCurriculum),
              onClick: () => {
                setSelectedLevel(null)
                setSelectedCategory(null)
              },
            },
            { label: isIeltsLevel(selectedLevel) ? IELTS_LEVEL.label : selectedLevel },
          ]}
        />
        <div>
          <div className="flex items-center gap-2.5">
            <span
              className={cn(
                "inline-flex items-center rounded-xl px-3 py-1 text-xl font-bold ring-1",
                isIeltsLevel(selectedLevel)
                  ? IELTS_LEVEL_PALETTE + " ring-indigo-200/70"
                  : folderColorClass(activeLevelFolder?.color) ?? levelBadgeClass(selectedLevel),
              )}
            >
              {isIeltsLevel(selectedLevel) ? IELTS_LEVEL.label : selectedLevel}
            </span>
            {!isIeltsLevel(selectedLevel) ? (
              <span className="text-base font-medium text-slate-500">
                {activeLevelFolder?.label ??
                  levelLabels[selectedLevel as keyof typeof levelLabels] ??
                  ""}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {isIeltsLevel(selectedLevel) ? t("exercises.chooseExamSkill") : t("exercises.chooseSection")}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setSelectedLevel(null)}
          className="gap-1.5 border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
        >
          <ChevronLeft className="h-4 w-4" />
          {t("exercises.back")}
        </Button>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {subjectFolders.map((folder) => {
            const stats = statsFor(folder.id)
            return (
              <SubjectFolderCard
                key={folder.id}
                folder={folder}
                count={stats.count}
                lines={stats.lines}
                onOpen={() => setSelectedCategory(folder.id)}
              />
            )
          })}
        </div>
      </div>
    )
  }

  // ─── Topics-in-category view ──────────────────────────────────────────────
  if (!selectedTopic && selectedLevel && selectedCategory) {
    const subjectFolders = isIeltsLevel(selectedLevel) ? IELTS_SUBJECT_FOLDERS : CEFR_SUBJECT_FOLDERS
    const subject = subjectFolders.find((f) => f.id === selectedCategory)
    const isVocab = selectedCategory === "vocabulary"
    const isPodcasts = selectedCategory === "podcasts"
    const isReading = selectedCategory === "reading"
    const isListening = selectedCategory === "listening" && isIeltsLevel(selectedLevel)
    const topics = levelTopics.filter((t) => t.category === selectedCategory)
    const count = isVocab
      ? vocabDecksForLevel.length
      : isPodcasts
        ? podcastsForLevel.length
        : isReading
          ? activeReadings.length
          : isListening
            ? listenings.length
            : topics.length
    const levelLabel = isIeltsLevel(selectedLevel) ? IELTS_LEVEL.label : selectedLevel
    return (
      <div className="space-y-5">
        <Breadcrumbs
          items={[
            { label: t("nav.exercises"), onClick: exitCurriculum },
            {
              label: curriculumLabel(selectedCurriculum),
              onClick: () => {
                setSelectedLevel(null)
                setSelectedCategory(null)
              },
            },
            { label: levelLabel, onClick: () => setSelectedCategory(null) },
            { label: subject?.label ?? selectedCategory },
          ]}
        />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{subject?.label ?? selectedCategory}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {levelLabel} · {count}{" "}
            {isVocab ? "deck" : isPodcasts ? "podcast" : isReading ? "passage" : isListening ? "test" : "topic"}
            {count === 1 ? "" : "s"}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setSelectedCategory(null)}
          className="gap-1.5 border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
        >
          <ChevronLeft className="h-4 w-4" />
          {t("exercises.back")}
        </Button>
        {count === 0 && !(isReading && readingsLoading) && !(isListening && listeningsLoading) ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center">
            <p className="font-medium text-slate-900">{t("exercises.comingSoon")}</p>
            <p className="text-sm text-slate-500">
              {t("appExercises.comingSoonSection", {
                label: subject?.label ?? t("appExercises.these"),
              })}
            </p>
          </div>
        ) : isVocab ? (
          <ExerciseAssignTable
            rows={vocabDecksForLevel.map(vocabDeckToTableRow)}
            canAssign={canAssign}
            selectedIds={selectedExerciseIds}
            onSelectionChange={setSelectedExerciseIds}
            onBulkAssign={openBulkAssign}
            onPreview={(row) => {
              const deck = vocabDecksForLevel.find((d) => d.slug === row.id)
              if (deck) setPreviewDeck(deck)
            }}
            levelBadgeClass={levelBadgeClass}
            emptyMessage={t("exercises.empty.noVocabDecks")}
          />
        ) : isPodcasts ? (
          <ExerciseAssignTable
            rows={podcastsForLevel.map(podcastToTableRow)}
            canAssign={canAssign}
            selectedIds={selectedExerciseIds}
            onSelectionChange={setSelectedExerciseIds}
            onBulkAssign={openBulkAssign}
            onPreview={(row) => {
              const episode = podcastsForLevel.find((p) => p.slug === row.id)
              if (episode) setPreviewPodcast(episode)
            }}
            levelBadgeClass={levelBadgeClass}
            emptyMessage={t("exercises.empty.noPodcasts")}
          />
        ) : isReading ? (
          <>
            <ReadingTypeFilters
              types={readingQuestionTypes}
              readings={readings}
              activeType={readingTypeFilter}
              onChange={setReadingTypeFilter}
            />
            {filteredReadings.length === 0 && !readingsLoading ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center">
                <p className="font-medium text-slate-900">{t("exercises.empty.noPassages")}</p>
                <p className="text-sm text-slate-500">
                  {readingTypeFilter
                    ? t("exercises.empty.noPassagesFilter", {
                        type: readingQuestionTypeLabel(readingTypeFilter),
                      })
                    : t("exercises.readingNotReady")}
                </p>
                {readingTypeFilter ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => setReadingTypeFilter(null)}
                  >
                    {t("exercises.showAllPassages")}
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="mt-4">
                <ExerciseAssignTable
                  rows={filteredReadings.map(readingToTableRow)}
                  loading={readingsLoading}
                  canAssign={canAssign}
                  selectedIds={selectedExerciseIds}
                  onSelectionChange={setSelectedExerciseIds}
                  onBulkAssign={openBulkAssign}
                  onPreview={(row) => {
                    const test = filteredReadings.find((r) => r.slug === row.id)
                    if (test) setPreviewReading(test)
                  }}
                  levelBadgeClass={levelBadgeClass}
                  emptyMessage={t("exercises.empty.noReadingPassages")}
                />
              </div>
            )}
          </>
        ) : isListening ? (
          <>
            <ListeningTypeFilters
              types={listeningQuestionTypes}
              listenings={listenings}
              activeType={listeningTypeFilter}
              onChange={setListeningTypeFilter}
            />
            {filteredListenings.length === 0 && !listeningsLoading ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center">
                <p className="font-medium text-slate-900">{t("exercises.empty.noListening")}</p>
                <p className="text-sm text-slate-500">
                  {listeningTypeFilter
                    ? t("exercises.empty.noPassagesFilter", {
                        type: listeningQuestionTypeLabel(listeningTypeFilter),
                      })
                    : t("exercises.listeningNotReady")}
                </p>
                {listeningTypeFilter ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => setListeningTypeFilter(null)}
                  >
                    {t("exercises.showAllTests")}
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="mt-4">
                <ExerciseAssignTable
                  rows={filteredListenings.map(listeningToTableRow)}
                  loading={listeningsLoading}
                  canAssign={canAssign}
                  selectedIds={selectedExerciseIds}
                  onSelectionChange={setSelectedExerciseIds}
                  onBulkAssign={openBulkAssign}
                  levelBadgeClass={levelBadgeClass}
                  emptyMessage={t("exercises.empty.noListeningTests")}
                />
              </div>
            )}
          </>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {topics.map((t) => (
              <TopicHubCard key={t.topic} topic={t} onSelect={() => setSelectedTopic(t.topic)} />
            ))}
          </div>
        )}

        <VocabPreviewDialog
          deck={previewDeck}
          open={!!previewDeck}
          onOpenChange={(open) => !open && setPreviewDeck(null)}
        />

        <PodcastPreviewDialog
          episode={previewPodcast}
          open={!!previewPodcast}
          onOpenChange={(open) => !open && setPreviewPodcast(null)}
        />

        <ReadingPreviewDialog
          test={previewReading}
          open={!!previewReading}
          onOpenChange={(open) => !open && setPreviewReading(null)}
        />

        <BulkAssignDialog
          items={bulkAssignItems}
          groups={assignableGroups}
          open={bulkAssignOpen}
          onOpenChange={setBulkAssignOpen}
          onAssigned={handleBulkAssigned}
          createdByName={createdByName}
        />
      </div>
    )
  }

  // ─── Topic detail view ──────────────────────────────────────────────────
  if (!selectedTopic) return null
  const title = topicTitle(selectedTopic)
  const totalCount = topicExercises.length
  const topicMaterials = getMaterialsForTopic(selectedTopic)
  const hasMaterials = topicMaterials.length > 0
  const topicLevel =
    selectedLevel ?? (selectedTopicMeta ? primaryLevel(selectedTopicMeta.levels) : null)
  const topicCategory = selectedCategory ?? selectedTopicMeta?.category ?? "grammar"
  const topicSubject =
    CEFR_SUBJECT_FOLDERS.find((f) => f.id === topicCategory) ??
    IELTS_SUBJECT_FOLDERS.find((f) => f.id === topicCategory)

  return (
    <div className="space-y-4">
      <Breadcrumbs
        items={[
          { label: t("nav.exercises"), onClick: exitCurriculum },
          ...(selectedCurriculum
            ? [
                {
                  label: curriculumLabel(selectedCurriculum),
                  onClick: () => {
                    setSelectedTopic(null)
                    setSelectedLevel(null)
                    setSelectedCategory(null)
                  },
                },
              ]
            : []),
          ...(topicLevel
            ? [
                {
                  label: topicLevel,
                  onClick: () => {
                    setSelectedTopic(null)
                    setSelectedCategory(null)
                    setSelectedLevel(topicLevel)
                  },
                },
              ]
            : []),
          {
            label: topicSubject?.label ?? topicCategory,
            onClick: () => setSelectedTopic(null),
          },
          { label: title },
        ]}
      />
      <div>
        <h2 className="text-2xl font-bold text-slate-900">{title}</h2>
        {topicSummary && (
          <p className="mt-1 text-sm text-slate-500">
            {topicSummary.exerciseCount} exercise{topicSummary.exerciseCount === 1 ? "" : "s"} ·{" "}
            {topicSummary.questionCount} question{topicSummary.questionCount === 1 ? "" : "s"} ·{" "}
            {topicSummary.levels.join(", ")}
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setSelectedTopic(null)}
        className="gap-1.5 border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
      >
        <ChevronLeft className="h-4 w-4" />
        {t("exercises.back")}
      </Button>

      {/* <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/70 p-1">
        <button
          type="button"
          onClick={() => setTopicTab("exercises")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            topicTab === "exercises"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900",
          )}
        >
          <ListChecks className="h-4 w-4" />
          {t("exercises.tab.exercises")}
          <span className="ml-1 rounded-full bg-slate-200 px-1.5 text-[10px] font-semibold tabular-nums text-slate-700">
            {totalCount}
          </span>
        </button>
        {hasMaterials && (
          <button
            type="button"
            onClick={() => setTopicTab("materials")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              topicTab === "materials"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            <FileText className="h-4 w-4" />
            Materials
            <span className="ml-1 rounded-full bg-slate-200 px-1.5 text-[10px] font-semibold tabular-nums text-slate-700">
              {topicMaterials.length}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setTopicTab("explanation")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            topicTab === "explanation"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900",
          )}
        >
          <BookOpenText className="h-4 w-4" />
          Explanation
          <span className="ml-1 rounded-full bg-amber-100 px-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
            Soon
          </span>
        </button>
      </div> */}

      {topicTab === "materials" ? (
        <MaterialsGrid materials={topicMaterials} />
      ) : topicTab === "explanation" ? (
        <ExplanationPreview />
      ) : (
        <>
          <div className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900">
              {topicTypeFilter === "all"
                ? t("appExercises.allExercises", { n: totalCount, title })
                : t("appExercises.filteredExercises", {
                    n: visibleTopicExercises.length,
                    title,
                  })}
            </h3>
            {topicExercises.length > 0 && (
              <ExerciseTypeFilter
                exercises={topicExercises}
                value={topicTypeFilter}
                onChange={setTopicTypeFilter}
              />
            )}
          </div>

          {topicExercises.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-200 to-amber-400 ring-1 ring-amber-300/50">
            <Folder className="h-6 w-6 text-amber-900 fill-amber-100" />
          </div>
          <p className="mt-3 font-semibold text-slate-900">
            {selectedTopicMeta?.comingSoon
              ? t("exercises.comingSoon")
              : t("exercises.empty.noExercises")}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {selectedTopicMeta?.description ?? t("exercises.topicNotReady")}
          </p>
        </div>
      ) : visibleTopicExercises.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center">
          <p className="font-semibold text-slate-900">{t("exercises.empty.noType")}</p>
          <p className="mt-1 text-sm text-slate-500">{t("exercises.empty.noTypeHint")}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setTopicTypeFilter("all")}
            className="mt-4 border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
          >
            {t("exercises.showAllTypes")}
          </Button>
        </div>
      ) : (
        <ExerciseAssignTable
          rows={visibleTopicExercises.map((ex) =>
            grammarExerciseToTableRow(ex, DIFFICULTY_META),
          )}
          canAssign={canAssign}
          selectedIds={selectedExerciseIds}
          onSelectionChange={setSelectedExerciseIds}
          onBulkAssign={openBulkAssign}
          onPreview={(row) => {
            const ex = visibleTopicExercises.find((e) => e.id === row.id)
            if (ex) setPreviewTarget(ex)
          }}
          levelBadgeClass={levelBadgeClass}
          emptyMessage={t("exercises.empty.noTypeShort")}
        />
          )}
        </>
      )}

      <BulkAssignDialog
        items={bulkAssignItems}
        groups={assignableGroups}
        open={bulkAssignOpen}
        onOpenChange={setBulkAssignOpen}
        onAssigned={handleBulkAssigned}
        createdByName={createdByName}
      />

      <ExercisePreviewDialog
        exercise={previewTarget}
        open={!!previewTarget}
        onOpenChange={(open) => !open && setPreviewTarget(null)}
      />
    </div>
  )
}

function Breadcrumbs({
  items,
}: {
  items: { label: string; onClick?: () => void }[]
}) {
  const { t } = useI18n()

  return (
    <nav aria-label={t("exercises.breadcrumb")} className="flex flex-wrap items-center gap-1 text-sm">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1
        return (
          <span key={idx} className="inline-flex items-center gap-1">
            {item.onClick && !isLast ? (
              <button
                type="button"
                onClick={item.onClick}
                className="font-medium text-slate-500 transition-colors hover:text-slate-900"
              >
                {item.label}
              </button>
            ) : (
              <span className={cn(isLast ? "font-semibold text-slate-900" : "text-slate-500")}>
                {item.label}
              </span>
            )}
            {!isLast && <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}
          </span>
        )
      })}
    </nav>
  )
}

function LevelFolderCard({
  level,
  label,
  badge,
  topicCount,
  exerciseCount,
  questionCount,
  wordCount = 0,
  colorCls,
  comingSoon = false,
  onOpen,
}: {
  level: string
  label?: string
  badge?: string
  topicCount: number
  exerciseCount: number
  questionCount: number
  wordCount?: number
  colorCls?: string
  comingSoon?: boolean
  onOpen: () => void
}) {
  const { t } = useI18n()
  const cls =
    colorCls ?? LEVEL_PALETTE[level] ?? "bg-slate-100 text-slate-700 ring-slate-200/70"
  const cefrLabel =
    (
      {
        A1: t("exercises.cefr.beginner"),
        A2: t("exercises.cefr.elementary"),
        B1: t("exercises.cefr.intermediate"),
        B2: t("exercises.cefr.upperIntermediate"),
        C1: t("exercises.cefr.advanced"),
        C2: t("exercises.cefr.expert"),
        Other: t("exercises.cefr.other"),
      } as Record<string, string>
    )[level] ?? level
  return (
    <button
      type="button"
      onClick={comingSoon ? undefined : onOpen}
      disabled={comingSoon}
      aria-disabled={comingSoon}
      className={cn(
        "group flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-all duration-200 sm:gap-3 sm:p-5",
        comingSoon
          ? "cursor-not-allowed opacity-60"
          : "hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          aria-hidden
          className={cn(
            "flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl shadow-sm ring-1",
            cls,
          )}
        >
          <Folder className="h-6 w-6" />
        </span>
        <div className="flex items-center gap-1.5">
          {comingSoon && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-slate-500 ring-1 ring-slate-200/70">
              {t("common.soon")}
            </span>
          )}
          {(badge || !comingSoon) && (
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1", cls)}>
              {badge ?? level}
            </span>
          )}
        </div>
      </div>
      <div>
        <h3 className="text-base font-semibold text-slate-900">{label ?? cefrLabel}</h3>
        <p className="mt-0.5 text-xs text-slate-500">
          {comingSoon ? t("exercises.comingSoon") : `${topicCount} · ${exerciseCount} · ${questionCount}`}
        </p>
        {!comingSoon && wordCount > 0 && (
          <p className="mt-0.5 text-xs text-slate-500">{t("exercises.wordsCount", { n: wordCount })}</p>
        )}
      </div>
    </button>
  )
}

function SubjectFolderCard({
  folder,
  count,
  lines,
  onOpen,
}: {
  folder: SubjectFolder
  count: number
  lines: string[]
  onOpen: () => void
}) {
  const { t } = useI18n()

  const Icon = folder.icon
  const empty = count === 0
  return (
    <button
      type="button"
      onClick={empty ? undefined : onOpen}
      disabled={empty}
      aria-disabled={empty}
      className={cn(
        "group flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-all duration-200 sm:gap-3 sm:p-5",
        empty
          ? "cursor-not-allowed opacity-60"
          : "hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          aria-hidden
          className={cn(
            "flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl shadow-sm ring-1",
            folder.cls,
          )}
        >
          <Icon className="h-6 w-6" />
        </span>
        {empty && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Soon
          </span>
        )}
      </div>
      <div>
        <h3 className="text-base font-semibold text-slate-900">{folder.label}</h3>
        {empty ? (
          <p className="mt-0.5 text-xs text-slate-500">{t("exercises.comingSoon")}</p>
        ) : (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {lines.map((line) => (
              <span
                key={line}
                className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
              >
                {line}
              </span>
            ))}
          </div>
        )}
      </div>
    </button>
  )
}

function VocabDeckCard({
  deck,
  canAssign,
  onAssign,
  onPreview,
}: {
  deck: VocabDeck
  canAssign: boolean
  onAssign: () => void
  onPreview: () => void
}) {
  const { t } = useI18n()

  return (
    <div className="flex h-full flex-col rounded-2xl border border-violet-200/80 bg-white p-4 shadow-sm sm:rounded-3xl sm:p-5">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 sm:pb-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span
            aria-hidden
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-400 to-fuchsia-500 text-white shadow-sm sm:h-10 sm:w-10"
          >
            <BookMarked className="h-4 w-4 sm:h-5 sm:w-5" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <h3 className="text-base font-semibold text-slate-900 sm:text-lg">{deck.title}</h3>
            <div className="flex flex-wrap gap-1.5 text-xs text-slate-600 sm:gap-2">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 sm:px-2.5 sm:py-1">{t("exercises.wordsCount", { n: deck.words.length })}</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 sm:px-2.5 sm:py-1">{t("exercises.flashcardsQuiz")}</span>
            </div>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">
          {deck.level}
        </span>
      </div>
      <p className="mt-3 line-clamp-3 flex-1 text-sm leading-relaxed text-slate-600 sm:mt-4">{deck.description}</p>
      <div className="mt-3 flex flex-col gap-2 sm:mt-4 sm:flex-row sm:flex-wrap">
        {canAssign && (
          <Button
            size="sm"
            onClick={onAssign}
            className="h-9 w-full gap-1.5 bg-blue-500 text-white hover:bg-blue-600 sm:flex-1"
          >
            <UserPlus className="h-4 w-4" />
            {t("exercises.assign")}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={onPreview}
          className={cn("h-9 w-full gap-1.5 sm:w-auto", !canAssign && "sm:ml-auto")}
        >
          <Eye className="h-4 w-4" />
          {t("exercises.preview")}
        </Button>
        <Button asChild size="sm" variant="outline" className="h-9 w-full gap-1.5 sm:w-auto">
          <a href={`/vocabulary/${deck.slug}`} target="_blank" rel="noreferrer">
            <BookOpen className="h-4 w-4" />
            {t("exercises.open")}
          </a>
        </Button>
      </div>
    </div>
  )
}

/** Read-only modal listing every word in a vocabulary deck. */
function VocabPreviewDialog({
  deck,
  open,
  onOpenChange,
}: {
  deck: VocabDeck | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useI18n()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-violet-500" />
            {deck?.title ?? t("exercises.vocabDeck")}
          </DialogTitle>
          <DialogDescription>
            {deck ? (
              <>
                <span className="font-medium text-slate-900">{t("exercises.wordsCount", { n: deck.words.length })}</span>
                <span className="text-slate-500"> · {deck.level}</span>
              </>
            ) : (
              t("exercises.deckPreview")
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
          {deck?.words.map((word, i) => (
            <div
              key={word.id ?? `${word.term}-${i}`}
              className="rounded-xl border border-slate-200 bg-white p-3"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-slate-900">{word.term}</span>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                  {word.partOfSpeech}
                </span>
              </div>
              {word.definition && (
                <p className="mt-1 text-sm text-slate-600">{word.definition}</p>
              )}
              {(word.translation || word.translationUz) && (
                <p className="mt-1 text-sm text-slate-500">
                  {[word.translation, word.translationUz].filter(Boolean).join(" · ")}
                </p>
              )}
              {word.example && (
                <p className="mt-1 text-sm italic text-slate-400">“{word.example}”</p>
              )}
            </div>
          ))}
        </div>
        <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
          <Button asChild variant="outline" className="gap-1.5">
            <a href={deck ? `/vocabulary/${deck.slug}` : "#"} target="_blank" rel="noreferrer">
              <BookOpen className="h-4 w-4" />
              {t("exercises.openDeck")}
            </a>
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function PodcastCard({
  episode,
  canAssign,
  onAssign,
  onPreview,
}: {
  episode: PodcastEpisode
  canAssign: boolean
  onAssign: () => void
  onPreview: () => void
}) {
  const { t } = useI18n()

  const hasWords = podcastHasWords(episode)
  return (
    <div className="flex h-full flex-col rounded-2xl border border-indigo-200/80 bg-white p-4 shadow-sm sm:rounded-3xl sm:p-5">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 sm:pb-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span
            aria-hidden
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-400 to-violet-500 text-white shadow-sm sm:h-10 sm:w-10"
          >
            <Headphones className="h-4 w-4 sm:h-5 sm:w-5" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <h3 className="text-base font-semibold text-slate-900 sm:text-lg">{episode.title}</h3>
            <div className="flex flex-wrap gap-1.5 text-xs text-slate-600 sm:gap-2">
              <span className="rounded-full bg-slate-100 px-2.5 py-1">{episode.topic}</span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 capitalize">
                {episode.difficulty}
              </span>
              {episode.durationMinutes > 0 && (
                <span className="rounded-full bg-slate-100 px-2.5 py-1">
                  {episode.durationMinutes} min
                </span>
              )}
              {hasWords && (
                <span className="rounded-full bg-violet-100 px-2.5 py-1 text-violet-700">
                  {t("exercises.wordsCount", { n: episode.words.length })}
                </span>
              )}
              {!hasWords && (
                <span className="rounded-full bg-slate-100 px-2.5 py-1">{t("exercises.listenOnly")}</span>
              )}
            </div>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
          {episode.level}
        </span>
      </div>
      <p className="mt-3 line-clamp-3 flex-1 text-sm leading-relaxed text-slate-600 sm:mt-4">
        {episode.description || t("exercises.podcastEpisode")}
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:mt-4 sm:flex-row">
        {canAssign && (
          <Button
            size="sm"
            onClick={onAssign}
            className="h-9 w-full gap-1.5 bg-blue-500 text-white hover:bg-blue-600 sm:flex-1"
          >
            <UserPlus className="h-4 w-4" />
            {t("exercises.assign")}
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={onPreview} className="h-9 w-full gap-1.5 sm:w-auto">
          <Eye className="h-4 w-4" />
          {t("exercises.preview")}
        </Button>
      </div>
    </div>
  )
}

function PodcastPreviewDialog({
  episode,
  open,
  onOpenChange,
}: {
  episode: PodcastEpisode | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useI18n()

  const hasWords = episode ? podcastHasWords(episode) : false
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Headphones className="h-4 w-4 text-indigo-500" />
            {episode?.title ?? "Podcast"}
          </DialogTitle>
          <DialogDescription>
            {episode ? (
              <>
                <span className="font-medium text-slate-900">
                  {episode.topic} · {episode.level}
                </span>
                <span className="text-slate-500 capitalize"> · {episode.difficulty}</span>
                {episode.durationMinutes > 0 && (
                  <span className="text-slate-500"> · {episode.durationMinutes} min</span>
                )}
              </>
            ) : (
              t("exercises.podcastPreview")
            )}
          </DialogDescription>
        </DialogHeader>
        {episode?.audioUrl && (
          <audio controls className="w-full" src={episode.audioUrl}>
            {t("exercises.audioUnsupported")}
          </audio>
        )}
        {episode?.description && (
          <p className="text-sm text-slate-600">{episode.description}</p>
        )}
        {hasWords && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t("exercises.wordsCount", { n: episode!.words.length })}
            </h4>
            <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
              {episode!.words.map((entry, i) => (
                <div
                  key={`${entry.word}-${i}`}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <span className="font-medium text-slate-900">{entry.word}</span>
                  {entry.definition && (
                    <p className="mt-1 text-slate-600">{entry.definition}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ReadingPreviewDialog({
  test,
  open,
  onOpenChange,
}: {
  test: IeltsReadingSummary | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useI18n()

  const [loading, setLoading] = useState(false)
  const [passagePreview, setPassagePreview] = useState<string>("")
  const [partTitles, setPartTitles] = useState<string[]>([])

  useEffect(() => {
    if (!open || !test) {
      setPassagePreview("")
      setPartTitles([])
      return
    }
    let cancelled = false
    setLoading(true)
    void fetchReading(test.slug)
      .then((doc) => {
        if (cancelled || !doc) return
        const parts = doc.data.parts ?? []
        setPartTitles(
          parts.map((part) => part.passageTitle || part.title || `Part ${part.partNumber}`),
        )
        const firstPassage = parts[0]?.passage ?? ""
        setPassagePreview(firstPassage.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, test])

  const typeLabels = test
    ? sortReadingQuestionTypes(test.questionTypes ?? []).map(readingQuestionTypeLabel)
    : []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-sky-500" />
            {test?.title ?? "Reading"}
          </DialogTitle>
          <DialogDescription>
            {test ? (
              <>
                <span className="font-medium text-slate-900">
                  {t("exercises.questionsCount", { n: test.questionCount })} · {t("exercises.minShort", { n: test.totalTimeMinutes })}
                </span>
                {test.subtitle ? (
                  <span className="text-slate-500"> · {test.subtitle}</span>
                ) : null}
              </>
            ) : (
              t("exercises.readingPreview")
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {typeLabels.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {typeLabels.map((label) => (
                <span
                  key={label}
                  className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800"
                >
                  {label}
                </span>
              ))}
            </div>
          )}
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
            </div>
          ) : (
            <>
              {partTitles.length > 0 && (
                <div className="space-y-1">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {t("exercises.passages")}
                  </h4>
                  <ul className="space-y-1 text-sm text-slate-700">
                    {partTitles.map((title) => (
                      <li key={title} className="rounded-lg border border-slate-200 px-3 py-2">
                        {title}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {passagePreview ? (
                <div className="space-y-1">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {t("exercises.passagePreview")}
                  </h4>
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm leading-relaxed text-slate-700 line-clamp-6">
                    {passagePreview}
                  </p>
                </div>
              ) : null}
            </>
          )}
        </div>
        <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ReadingCard({
  test,
  canAssign,
  onAssign,
  onPreview,
}: {
  test: IeltsReadingSummary
  canAssign: boolean
  onAssign: () => void
  onPreview: () => void
}) {
  const { t } = useI18n()

  const typeLabels = sortReadingQuestionTypes(test.questionTypes ?? []).map(
    readingQuestionTypeLabel,
  )
  return (
    <div className="flex h-full flex-col rounded-2xl border border-sky-200/80 bg-white p-4 shadow-sm sm:rounded-3xl sm:p-5">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 sm:pb-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span
            aria-hidden
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-blue-500 text-white shadow-sm sm:h-10 sm:w-10"
          >
            <BookOpen className="h-4 w-4 sm:h-5 sm:w-5" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <h3 className="text-base font-semibold text-slate-900 sm:text-lg">{test.title}</h3>
            <div className="flex flex-wrap gap-1.5 text-xs text-slate-600 sm:gap-2">
              {typeLabels.map((label) => (
                <span
                  key={label}
                  className="rounded-full bg-sky-50 px-2.5 py-1 font-medium text-sky-800"
                >
                  {label}
                </span>
              ))}
              <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium">
                {t("exercises.questionsCount", { n: test.questionCount })}
              </span>
            </div>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-700">
          IELTS
        </span>
      </div>
      <p className="mt-3 line-clamp-3 flex-1 text-sm leading-relaxed text-slate-600 sm:mt-4">
        IELTS Academic reading passage with auto-scoring.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:mt-4 sm:flex-row">
        {canAssign && (
          <Button
            size="sm"
            onClick={onAssign}
            className="h-9 w-full gap-1.5 bg-blue-500 text-white hover:bg-blue-600 sm:flex-1"
          >
            <UserPlus className="h-4 w-4" />
            {t("exercises.assignToGroup")}
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={onPreview} className="h-9 w-full gap-1.5 sm:w-auto">
          <Eye className="h-4 w-4" />
          {t("exercises.preview")}
        </Button>
      </div>
    </div>
  )
}

function ListeningListRow({
  test,
  canAssign,
  onAssign,
}: {
  test: IeltsListeningSummary
  canAssign: boolean
  onAssign: () => void
}) {
  const { t } = useI18n()

  const typeLabels = sortListeningQuestionTypes(test.questionTypes ?? []).map(
    listeningQuestionTypeLabel,
  )
  return (
    <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span
          aria-hidden
          className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm"
        >
          <Headphones className="h-4 w-4" />
        </span>
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 sm:text-base">{test.title}</h3>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
              IELTS
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs text-slate-600">
            {test.subtitle ? (
              <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-800">
                {test.subtitle}
              </span>
            ) : null}
            {typeLabels.map((label) => (
              <span
                key={label}
                className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700"
              >
                {label}
              </span>
            ))}
            <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium">
              {t("exercises.questionsCount", { n: test.questionCount })}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium">
              {test.totalTimeMinutes} min
            </span>
          </div>
        </div>
      </div>
      {canAssign ? (
        <Button
          size="sm"
          onClick={onAssign}
          className="h-9 shrink-0 gap-1.5 bg-amber-500 text-white hover:bg-amber-600 sm:w-auto"
        >
          <UserPlus className="h-4 w-4" />
          {t("exercises.assign")}
        </Button>
      ) : null}
    </div>
  )
}

function AssignListeningDialog({
  test,
  groups,
  open,
  onOpenChange,
  onAssigned,
  createdByName,
}: {
  test: IeltsListeningSummary | null
  groups: Group[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onAssigned: () => void
  createdByName: string
}) {
  const { t } = useI18n()

  const { toast } = useToast()
  const [groupId, setGroupId] = useState<string>("")
  const [dueDate, setDueDate] = useState<string>("")
  const [unlimited, setUnlimited] = useState(true)
  const [timeLimit, setTimeLimit] = useState<string>("30")
  const [assigning, setAssigning] = useState(false)

  useEffect(() => {
    if (!open) return
    setGroupId("")
    setUnlimited(true)
    setTimeLimit(String(Math.max(30, test?.totalTimeMinutes || 30)))
    setDueDate(new Date(Date.now() + 1000 * 60 * 60 * 24 * 3).toISOString().slice(0, 10))
  }, [open, test])

  const submit = async () => {
    if (!test) return
    if (!groupId) {
      toast({ title: t("exercises.toast.pickGroup"), variant: "destructive" })
      return
    }
    if (!dueDate) {
      toast({ title: t("exercises.toast.pickDue"), variant: "destructive" })
      return
    }
    const parsedLimit = Number.parseInt(timeLimit, 10)
    if (!unlimited && (!Number.isFinite(parsedLimit) || parsedLimit <= 0)) {
      toast({ title: t("exercises.toast.validTime"), variant: "destructive" })
      return
    }
    const limitMinutes = unlimited ? undefined : parsedLimit
    const estimatedMinutes = limitMinutes ?? Math.max(30, test.totalTimeMinutes || 30)
    setAssigning(true)
    try {
      await homeworkApi.create({
        title: t("exercises.hwTitle.listening", { title: test.title }),
        description: t("exercises.hwDesc.listening", {
          title: test.title,
          questions: t("exercises.questionsCount", { n: test.questionCount }),
        }),
        subject: "listening",
        groupId,
        dueAt: new Date(dueDate).toISOString(),
        estimatedMinutes,
        timeLimitMinutes: limitMinutes,
        createdBy: createdByName,
        exerciseSlug: listeningHomeworkSlug(test.slug),
      })
      onAssigned()
    } catch (err) {
      toast({
        title: t("exercises.toast.assignFailed"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setAssigning(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-slate-500" />
            {t("exercises.assignListening")}
          </DialogTitle>
          <DialogDescription>
            {test ? (
              <>
                <span className="font-medium text-slate-900">{test.title}</span>
                <span className="text-slate-500"> · {t("exercises.questionsCount", { n: test.questionCount })}</span>
              </>
            ) : (
              t("exercises.pickGroupAndDue")
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>{t("exercises.groupRequired")}</Label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger>
                <SelectValue placeholder={groups.length === 0 ? t("exercises.noGroupsYet") : t("exercises.toast.pickGroup")} />
              </SelectTrigger>
              <SelectContent>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assign-listening-due">{t("exercises.dueRequired")}</Label>
            <AppDatePicker
              id="assign-listening-due"
              value={dueDate}
              onChange={setDueDate}
              aria-label={t("exercises.dueRequired")}
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t("exercises.timeLimit")}</Label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setUnlimited((v) => !v)}
                aria-pressed={unlimited}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                  unlimited
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
                )}
              >
                <Infinity className="h-3.5 w-3.5" />
                {t("exercises.unlimited")}
              </button>
              {!unlimited && (
                <div className="flex items-center gap-1.5">
                  <div className="relative">
                    <Clock className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="number"
                      min={1}
                      value={timeLimit}
                      onChange={(e) => setTimeLimit(e.target.value)}
                      className="h-9 w-24 pl-8"
                    />
                  </div>
                  <span className="text-xs text-slate-500">{t("appExercises.minutesUnit")}</span>
                </div>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {unlimited
                ? t("exercises.audioPlaysOnce")
                : t("exercises.countdownListening")}
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={assigning}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void submit()} disabled={assigning || !test}>
            {assigning ? t("exercises.assigning") : t("exercises.assign")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AssignReadingDialog({
  test,
  groups,
  open,
  onOpenChange,
  onAssigned,
  createdByName,
}: {
  test: IeltsReadingSummary | null
  groups: Group[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onAssigned: () => void
  createdByName: string
}) {
  const { t } = useI18n()

  const { toast } = useToast()
  const [groupId, setGroupId] = useState<string>("")
  const [dueDate, setDueDate] = useState<string>("")
  const [unlimited, setUnlimited] = useState(false)
  const [timeLimit, setTimeLimit] = useState<string>("20")
  const [assigning, setAssigning] = useState(false)

  useEffect(() => {
    if (!open) return
    setGroupId("")
    setUnlimited(false)
    setTimeLimit(String(Math.max(15, test?.totalTimeMinutes || 20)))
    setDueDate(new Date(Date.now() + 1000 * 60 * 60 * 24 * 3).toISOString().slice(0, 10))
  }, [open, test])

  const submit = async () => {
    if (!test) return
    if (!groupId) {
      toast({ title: t("exercises.toast.pickGroup"), variant: "destructive" })
      return
    }
    if (!dueDate) {
      toast({ title: t("exercises.toast.pickDue"), variant: "destructive" })
      return
    }
    const parsedLimit = Number.parseInt(timeLimit, 10)
    if (!unlimited && (!Number.isFinite(parsedLimit) || parsedLimit <= 0)) {
      toast({ title: t("exercises.toast.validTime"), variant: "destructive" })
      return
    }
    const limitMinutes = unlimited ? undefined : parsedLimit
    const estimatedMinutes = limitMinutes ?? Math.max(15, test.totalTimeMinutes || 20)
    setAssigning(true)
    try {
      await homeworkApi.create({
        title: t("exercises.hwTitle.reading", { title: test.title }),
        description: t("exercises.hwDesc.reading", {
          title: test.title,
          questions: t("exercises.questionsCount", { n: test.questionCount }),
        }),
        subject: "reading",
        groupId,
        dueAt: new Date(dueDate).toISOString(),
        estimatedMinutes,
        timeLimitMinutes: limitMinutes,
        createdBy: createdByName,
        exerciseSlug: readingHomeworkSlug(test.slug),
      })
      onAssigned()
    } catch (err) {
      toast({
        title: t("exercises.toast.assignFailed"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setAssigning(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-slate-500" />
            {t("exercises.assignReading")}
          </DialogTitle>
          <DialogDescription>
            {test ? (
              <>
                <span className="font-medium text-slate-900">{test.title}</span>
                <span className="text-slate-500"> · {t("exercises.questionsCount", { n: test.questionCount })}</span>
              </>
            ) : (
              t("exercises.pickGroupAndDue")
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>{t("exercises.groupRequired")}</Label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger>
                <SelectValue placeholder={groups.length === 0 ? t("exercises.noGroupsYet") : t("exercises.toast.pickGroup")} />
              </SelectTrigger>
              <SelectContent>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assign-reading-due">{t("exercises.dueRequired")}</Label>
            <AppDatePicker
              id="assign-reading-due"
              value={dueDate}
              onChange={setDueDate}
              aria-label={t("exercises.dueRequired")}
            />
          </div>

          <div className="space-y-1.5">
            <Label>{t("exercises.timeLimit")}</Label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setUnlimited((v) => !v)}
                aria-pressed={unlimited}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                  unlimited
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
                )}
              >
                <Infinity className="h-3.5 w-3.5" />
                {t("exercises.unlimited")}
              </button>
              {!unlimited && (
                <div className="flex items-center gap-1.5">
                  <div className="relative">
                    <Clock className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="number"
                      min={1}
                      value={timeLimit}
                      onChange={(e) => setTimeLimit(e.target.value)}
                      className="h-9 w-24 pl-8"
                    />
                  </div>
                  <span className="text-xs text-slate-500">{t("appExercises.minutesUnit")}</span>
                </div>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {unlimited
                ? t("exercises.studentsUnlimitedTime")
                : t("exercises.countdownReading")}
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={assigning}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void submit()} disabled={assigning || !test}>
            {assigning ? t("exercises.assigning") : t("exercises.assign")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AssignPodcastDialog({
  episode,
  groups,
  open,
  onOpenChange,
  onAssigned,
  createdByName,
}: {
  episode: PodcastEpisode | null
  groups: Group[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onAssigned: () => void
  createdByName: string
}) {
  const { t } = useI18n()

  const { toast } = useToast()
  const { students } = useAdminData()
  const [groupId, setGroupId] = useState<string>("")
  const [dueDate, setDueDate] = useState<string>("")
  const [assigning, setAssigning] = useState(false)

  useEffect(() => {
    if (!open) return
    setGroupId("")
    setDueDate(new Date(Date.now() + 1000 * 60 * 60 * 24 * 3).toISOString().slice(0, 10))
  }, [open])

  const submit = async () => {
    if (!episode) return
    if (!groupId) {
      toast({ title: t("exercises.toast.pickGroup"), variant: "destructive" })
      return
    }
    if (!dueDate) {
      toast({ title: t("exercises.toast.pickDue"), variant: "destructive" })
      return
    }
    setAssigning(true)
    try {
      await homeworkApi.create({
        title: t("exercises.hwTitle.podcast", { title: episode.title }),
        description: podcastHasWords(episode)
          ? t("exercises.hwDesc.podcastWithVocab")
          : t("exercises.hwDesc.podcast", { title: episode.title }),
        subject: "listening",
        groupId,
        dueAt: new Date(dueDate).toISOString(),
        estimatedMinutes: Math.max(5, episode.durationMinutes || 10),
        createdBy: createdByName,
        exerciseSlug: podcastHomeworkSlug(episode.slug),
      })
      onAssigned()
    } catch (err) {
      toast({
        title: t("exercises.toast.assignFailed"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setAssigning(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-slate-500" />
            {t("exercises.assignPodcast")}
          </DialogTitle>
          <DialogDescription>
            {episode ? (
              <>
                <span className="font-medium text-slate-900">{episode.title}</span>
                <span className="text-slate-500"> · {episode.level}</span>
              </>
            ) : (
              t("exercises.pickGroupAndDue")
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>{t("exercises.groupRequired")}</Label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger>
                <SelectValue placeholder={groups.length === 0 ? t("exercises.noGroupsYet") : t("exercises.toast.pickGroup")} />
              </SelectTrigger>
              <SelectContent>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {g.name}
                      <span className="text-xs text-slate-500">
                        · {groupMemberCount(students, g.id)} student
                        {groupMemberCount(students, g.id) === 1 ? "" : "s"}
                      </span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assign-podcast-due">{t("exercises.dueRequired")}</Label>
            <AppDatePicker
              id="assign-podcast-due"
              value={dueDate}
              onChange={setDueDate}
              aria-label={t("exercises.dueRequired")}
            />
          </div>
        </div>
        <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
          <Button
            onClick={submit}
            disabled={assigning || !episode}
            className="gap-1.5 bg-blue-500 hover:bg-blue-600"
          >
            {assigning ? t("exercises.assigning") : t("exercises.assignToGroup")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Compact exercise card shown directly in global search results. */
function PodcastSearchCard({
  episode,
  onOpenFolder,
  onPreview,
  onAssign,
}: {
  episode: PodcastEpisode
  onOpenFolder: () => void
  onPreview: () => void
  onAssign?: () => void
}) {
  const { t } = useI18n()
  const base = DIFFICULTY_META[episode.difficulty as GrammarExercise["difficulty"]] ?? DIFFICULTY_META.easy
  const diff = { ...base, label: t(`exercises.difficulty.${episode.difficulty}`) }
  const hasWords = podcastHasWords(episode)
  return (
    <Card className="h-full overflow-hidden border-indigo-200/80 transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md">
      <CardContent className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={onOpenFolder}
            className="text-left text-[11px] font-medium uppercase tracking-wider text-indigo-600 hover:text-indigo-900"
          >
            {t("exercises.podcast")}
          </button>
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1",
              levelBadgeClass(episode.level),
            )}
          >
            {episode.level}
          </span>
        </div>

        <h4 className="text-sm font-bold leading-snug text-slate-900">{episode.title}</h4>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
          <span className="rounded-md bg-slate-50 px-2 py-0.5">{episode.topic}</span>
          {episode.durationMinutes > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-0.5">
              <Clock className="h-3 w-3 text-slate-400" />
              <span className="tabular-nums">{t("exercises.minShort", { n: episode.durationMinutes })}</span>
            </span>
          )}
          {hasWords && (
            <span className="rounded-md bg-violet-50 px-2 py-0.5 text-violet-700">
              {t("exercises.wordsCount", { n: episode.words.length })}
            </span>
          )}
          <span
            className={cn(
              "ml-auto inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-semibold ring-1",
              diff.cls,
            )}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", diff.dot)} />
            {diff.label}
          </span>
        </div>

        <div className="mt-auto flex flex-col gap-2 pt-1 sm:flex-row">
          {onAssign && (
            <Button
              size="sm"
              onClick={onAssign}
              className="h-8 w-full gap-1.5 bg-blue-500 text-white hover:bg-blue-600 sm:flex-1"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {t("exercises.assign")}
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={onPreview}
            className={cn("h-8 w-full gap-1.5 sm:w-auto", !onAssign && "sm:ml-auto")}
          >
            <Eye className="h-3.5 w-3.5" />
            {t("exercises.preview")}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function ExerciseSearchCard({
  exercise: ex,
  onOpenTopic,
  onPreview,
  onAssign,
}: {
  exercise: GrammarExercise
  onOpenTopic: () => void
  onPreview: () => void
  onAssign?: () => void
}) {
  const { t } = useI18n()

  const baseDiff = DIFFICULTY_META[ex.difficulty]
  const diff = baseDiff ? { ...baseDiff, label: t(`exercises.difficulty.${ex.difficulty}`) } : baseDiff
  return (
    <Card className="h-full overflow-hidden border-slate-200/80 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
      <CardContent className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={onOpenTopic}
            className="text-left text-[11px] font-medium uppercase tracking-wider text-slate-500 hover:text-slate-900"
          >
            {topicTitle(ex.topic)}
          </button>
          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1", levelBadgeClass(ex.level))}>
            {ex.level}
          </span>
        </div>

        <h4 className="text-sm font-bold leading-snug text-slate-900">{ex.title}</h4>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
          <span className="rounded-md bg-slate-50 px-2 py-0.5">{prettifySubtopic(ex.subtopic)}</span>
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-0.5">
            <ListChecks className="h-3 w-3 text-slate-400" />
            <span className="tabular-nums">{ex.totalQuestions}</span>
          </span>
          <span className={cn("ml-auto inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-semibold ring-1", diff.cls)}>
            <span className={cn("h-1.5 w-1.5 rounded-full", diff.dot)} />
            {diff.label}
          </span>
        </div>

        <div className="mt-auto flex flex-col gap-2 pt-1 sm:flex-row">
          {onAssign && (
            <Button size="sm" onClick={onAssign} className="h-8 w-full gap-1.5 bg-blue-500 text-white hover:bg-blue-600 sm:flex-1">
              <UserPlus className="h-3.5 w-3.5" />
              {t("exercises.assign")}
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={onPreview}
            className={cn("h-8 w-full gap-1.5 sm:w-auto", !onAssign && "sm:ml-auto")}
          >
            <Eye className="h-3.5 w-3.5" />
            {t("exercises.preview")}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function TopicHubCard({
  topic,
  onSelect,
}: {
  topic: TopicSummary
  onSelect: () => void
}) {
  const { t } = useI18n()

  const lvl = summariseLevels(topic.levels)
  const empty = topic.exerciseCount === 0
  const disabled = empty || topic.comingSoon
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onSelect}
      disabled={disabled}
      aria-disabled={disabled}
      className={cn("text-left group", disabled && "cursor-not-allowed")}
    >
      <div
        className={cn(
          "relative h-full rounded-2xl border border-slate-200/80 bg-white text-card-foreground shadow-sm transition-all duration-200 sm:rounded-3xl",
          disabled ? "opacity-60" : "group-hover:-translate-y-1 group-hover:shadow-lg",
        )}
      >
        {(topic.comingSoon || empty) && (
          <span className="absolute -top-2 left-4 inline-flex items-center rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow-sm sm:left-6">
            {topic.comingSoon ? t("exercises.comingSoon") : t("exercises.empty.noExercises")}
          </span>
        )}
        <div className="flex flex-col space-y-1.5 border-b border-slate-100 p-4 pb-4 sm:p-6 sm:pb-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span
                aria-hidden
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-200 to-amber-400 shadow-sm ring-1 ring-amber-300/50 sm:h-10 sm:w-10"
              >
                <Folder className="h-4 w-4 text-amber-900 fill-amber-100 sm:h-5 sm:w-5" />
              </span>
              <div className="min-w-0 space-y-1.5">
                <h3 className="text-base font-semibold text-slate-900 sm:text-lg">{topic.title}</h3>
                <div className="flex flex-wrap gap-1.5 text-xs text-slate-600 sm:gap-2">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1">{topic.exerciseCount}</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1">{topic.questionCount}</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1">
                    {formatDuration(topic.totalMinutes)}
                  </span>
                </div>
              </div>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                lvl.cls,
              )}
            >
              {lvl.display}
            </span>
          </div>
        </div>
        <div className="p-4 pt-4 sm:p-6 sm:pt-5">
          <p className="line-clamp-3 text-sm leading-relaxed text-slate-600">
            {topic.description ??
              `${topic.exerciseCount} · ${topic.questionCount} · ${topic.title}${
                topic.levels.length > 0 ? ` · ${topic.levels.join(", ")}` : ""
              }`}
          </p>
        </div>
      </div>
    </button>
  )
}

function AssignVocabDialog({
  deck,
  groups,
  open,
  onOpenChange,
  onAssigned,
  createdByName,
}: {
  deck: VocabDeck | null
  groups: Group[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onAssigned: () => void
  createdByName: string
}) {
  const { t } = useI18n()

  const { toast } = useToast()
  const { students } = useAdminData()
  const [groupId, setGroupId] = useState<string>("")
  const [dueDate, setDueDate] = useState<string>("")
  const [assigning, setAssigning] = useState(false)

  useEffect(() => {
    if (!open) return
    setGroupId("")
    setDueDate(new Date(Date.now() + 1000 * 60 * 60 * 24 * 3).toISOString().slice(0, 10))
  }, [open])

  const submit = async () => {
    if (!deck) return
    if (!groupId) {
      toast({ title: t("exercises.toast.pickGroup"), variant: "destructive" })
      return
    }
    if (!dueDate) {
      toast({ title: t("exercises.toast.pickDue"), variant: "destructive" })
      return
    }
    setAssigning(true)
    try {
      await homeworkApi.create({
        title: t("exercises.hwTitle.vocabulary", { title: deck.title }),
        description: t("exercises.hwDesc.vocab", {
          title: deck.title,
          n: deck.words.length,
        }),
        subject: "vocabulary",
        groupId,
        dueAt: new Date(dueDate).toISOString(),
        estimatedMinutes: Math.max(5, Math.round(deck.words.length / 3)),
        createdBy: createdByName,
        exerciseSlug: vocabHomeworkSlug(deck.slug),
      })
      onAssigned()
    } catch (err) {
      toast({
        title: t("exercises.toast.assignFailed"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setAssigning(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-slate-500" />
            {t("exercises.assignVocab")}
          </DialogTitle>
          <DialogDescription>
            {deck ? (
              <>
                <span className="font-medium text-slate-900">{deck.title}</span>
                <span className="text-slate-500"> · {t("exercises.wordsCount", { n: deck.words.length })}</span>
              </>
            ) : (
              t("exercises.pickGroupAndDue")
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>{t("exercises.groupRequired")}</Label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger>
                <SelectValue placeholder={groups.length === 0 ? t("exercises.noGroupsYet") : t("exercises.toast.pickGroup")} />
              </SelectTrigger>
              <SelectContent>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {g.name}
                      <span className="text-xs text-slate-500">
                        · {groupMemberCount(students, g.id)} student{groupMemberCount(students, g.id) === 1 ? "" : "s"}
                      </span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assign-vocab-due">{t("exercises.dueRequired")}</Label>
            <AppDatePicker
              id="assign-vocab-due"
              value={dueDate}
              onChange={setDueDate}
              aria-label={t("exercises.dueRequired")}
            />
          </div>
        </div>
        <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
          <Button
            onClick={submit}
            loading={assigning}
            disabled={groups.length === 0}
            className="bg-blue-500 hover:bg-blue-600 gap-1.5"
          >
            <UserPlus className="h-4 w-4" />
            {t("exercises.assign")}
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AssignDialog({
  exercise,
  groups,
  open,
  onOpenChange,
  onAssigned,
  createdByName,
}: {
  exercise: GrammarExercise | null
  groups: Group[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onAssigned: () => void
  createdByName: string
}) {
  const { t } = useI18n()

  const { toast } = useToast()
  const { students } = useAdminData()
  const [groupId, setGroupId] = useState<string>("")
  const [dueDate, setDueDate] = useState<string>("")
  const [unlimited, setUnlimited] = useState<boolean>(true)
  const [timeLimit, setTimeLimit] = useState<string>("20")
  const [assigning, setAssigning] = useState(false)

  useEffect(() => {
    if (!open) return
    setGroupId("")
    setUnlimited(true)
    setTimeLimit(String(exercise?.estimatedTime ?? 20))
    setDueDate(
      new Date(Date.now() + 1000 * 60 * 60 * 24 * 3).toISOString().slice(0, 10),
    )
  }, [open, exercise])

  const submit = async () => {
    if (!exercise) return
    if (!groupId) {
      toast({ title: t("exercises.toast.pickGroup"), variant: "destructive" })
      return
    }
    if (!dueDate) {
      toast({ title: t("exercises.toast.pickDue"), variant: "destructive" })
      return
    }
    const parsedLimit = Number.parseInt(timeLimit, 10)
    if (!unlimited && (!Number.isFinite(parsedLimit) || parsedLimit <= 0)) {
      toast({ title: t("exercises.toast.validTime"), variant: "destructive" })
      return
    }
    setAssigning(true)
    try {
      await homeworkApi.create({
        title: exercise.title,
        description: exercise.description,
        subject: exercise.category === "speaking" ? "speaking" : "grammar",
        groupId,
        dueAt: new Date(dueDate).toISOString(),
        estimatedMinutes: Math.max(1, exercise.estimatedTime),
        createdBy: createdByName,
        exerciseSlug: exercise.slug,
        timeLimitMinutes: unlimited ? undefined : parsedLimit,
      })
      onAssigned()
    } catch (err) {
      toast({
        title: t("exercises.toast.assignFailed"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setAssigning(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-slate-500" />
            {t("exercises.assignExercise")}
          </DialogTitle>
          <DialogDescription>
            {exercise ? (
              <>
                <span className="font-medium text-slate-900">{exercise.title}</span>
                <span className="text-slate-500"> · {t("exercises.questionsCount", { n: exercise.totalQuestions })}</span>
              </>
            ) : (
              t("exercises.pickGroupAndDue")
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>{t("exercises.groupRequired")}</Label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger>
                <SelectValue
                  placeholder={groups.length === 0 ? t("exercises.noGroupsYet") : t("exercises.toast.pickGroup")}
                />
              </SelectTrigger>
              <SelectContent>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {g.name}
                      <span className="text-xs text-slate-500">
                        · {groupMemberCount(students, g.id)} student
                        {groupMemberCount(students, g.id) === 1 ? "" : "s"}
                      </span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assign-due">{t("exercises.dueRequired")}</Label>
            <AppDatePicker
              id="assign-due"
              value={dueDate}
              onChange={setDueDate}
              aria-label={t("exercises.dueRequired")}
            />
          </div>

          <div className="space-y-1.5">
            <Label>{t("exercises.timeLimit")}</Label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setUnlimited((v) => !v)}
                aria-pressed={unlimited}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                  unlimited
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
                )}
              >
                <Infinity className="h-3.5 w-3.5" />
                {t("exercises.unlimited")}
              </button>
              {!unlimited && (
                <div className="flex items-center gap-1.5">
                  <div className="relative">
                    <Clock className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="number"
                      min={1}
                      value={timeLimit}
                      onChange={(e) => setTimeLimit(e.target.value)}
                      className="h-9 w-24 pl-8"
                    />
                  </div>
                  <span className="text-xs text-slate-500">{t("appExercises.minutesUnit")}</span>
                </div>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {unlimited
                ? t("exercises.studentsUnlimitedTime")
                : t("exercises.countdownExercise")}
            </p>
          </div>
        </div>
        <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
          <Button
            onClick={submit}
            loading={assigning}
            disabled={groups.length === 0}
            className="bg-blue-500 hover:bg-blue-600 gap-1.5"
          >
            <UserPlus className="h-4 w-4" />
            {t("exercises.assign")}
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
