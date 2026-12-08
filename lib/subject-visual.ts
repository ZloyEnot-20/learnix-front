import type { ComponentType } from "react"
import {
  Atom,
  BookMarked,
  BookText,
  Calculator,
  FlaskConical,
  Languages,
  Leaf,
  Monitor,
} from "lucide-react"

type SubjectVisualInput = {
  key?: string | null
  isEnglish?: boolean
  nameEn?: string | null
  nameRu?: string | null
  nameUz?: string | null
} | null | undefined

function normalizeSubjectKey(subject: SubjectVisualInput): string {
  if (!subject) return ""
  const raw = (subject.key ?? "").trim().toLowerCase()
  if (raw) return raw

  if (subject.isEnglish) return "english"

  const label = [subject.nameEn, subject.nameRu, subject.nameUz]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()

  if (!label) return ""
  if (/\b(english|ingliz|английск)/.test(label)) return "english"
  if (/\b(math|mathematics|matematika|математик)/.test(label)) return "math"
  if (/\b(physics|fizika|физик)/.test(label)) return "physics"
  if (/\b(chemistry|kimyo|хими)/.test(label)) return "chemistry"
  if (/\b(biology|biologiya|биологи)/.test(label)) return "biology"
  if (/\b(\bit\b|информат|программ)/.test(label)) return "it"
  if (/\b(russian|rus |русский)/.test(label)) return "russian"
  return ""
}

/** Lucide icon for a curriculum / group subject. */
export function subjectIcon(
  subject: SubjectVisualInput,
): ComponentType<{ className?: string }> {
  const key = normalizeSubjectKey(subject)
  if (key === "english") return Languages
  if (key === "math" || key === "mathematics") return Calculator
  if (key === "physics") return Atom
  if (key === "chemistry") return FlaskConical
  if (key === "biology") return Leaf
  if (key === "it") return Monitor
  if (key === "russian") return BookText
  return BookMarked
}

/** Soft accent classes for subject icon chips (idle / unselected). */
export function subjectAccentClass(subject: SubjectVisualInput): string {
  const key = normalizeSubjectKey(subject)
  if (key === "english") return "bg-sky-50 text-sky-700"
  if (key === "math" || key === "mathematics") return "bg-violet-50 text-violet-700"
  if (key === "physics") return "bg-indigo-50 text-indigo-700"
  if (key === "chemistry") return "bg-emerald-50 text-emerald-700"
  if (key === "biology") return "bg-lime-50 text-lime-800"
  if (key === "it") return "bg-slate-100 text-slate-700"
  if (key === "russian") return "bg-rose-50 text-rose-700"
  return "bg-amber-50 text-amber-800"
}

/** Badge / pill colors for subject-tagged group labels. */
export function subjectBadgeClass(subject: SubjectVisualInput): string {
  const key = normalizeSubjectKey(subject)
  if (key === "english") return "border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-50"
  if (key === "math" || key === "mathematics")
    return "border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-50"
  if (key === "physics") return "border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-50"
  if (key === "chemistry")
    return "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-50"
  if (key === "biology") return "border-lime-200 bg-lime-50 text-lime-900 hover:bg-lime-50"
  if (key === "it") return "border-slate-200 bg-slate-100 text-slate-800 hover:bg-slate-100"
  if (key === "russian") return "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-50"
  return "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-50"
}
