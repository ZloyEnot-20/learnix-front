"use client"

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Label } from "@/components/ui/label"
import type { ReadingQuestion } from "@/lib/test-types"
import { useI18n } from "@/lib/i18n/i18n-provider"

interface YesNoNotGivenQuestionProps {
  question: ReadingQuestion
  answer: string
  onAnswerChange: (questionId: number, answer: string) => void
}

export function YesNoNotGivenQuestion({ question, answer, onAnswerChange }: YesNoNotGivenQuestionProps) {
  const { t } = useI18n()
  return (
    <div className="mb-6 p-4 bg-white rounded border">
      <div className="flex items-start gap-3 mb-3">
        <div className="flex-shrink-0 w-8 h-8 bg-gray-200 rounded flex items-center justify-center font-semibold text-sm">
          {question.id}
        </div>
        <p className="text-sm leading-relaxed">{question.question}</p>
      </div>
      <RadioGroup value={answer} onValueChange={(value) => onAnswerChange(question.id, value)} className="ml-11">
        <div className="flex items-center space-x-2 mb-2">
          <RadioGroupItem value="YES" id={`q${question.id}-yes`} />
          <Label htmlFor={`q${question.id}-yes`} className="cursor-pointer text-sm">
            {t("questionTypes.yes")}
          </Label>
        </div>
        <div className="flex items-center space-x-2 mb-2">
          <RadioGroupItem value="NO" id={`q${question.id}-no`} />
          <Label htmlFor={`q${question.id}-no`} className="cursor-pointer text-sm">
            {t("questionTypes.no")}
          </Label>
        </div>
        <div className="flex items-center space-x-2">
          <RadioGroupItem value="NOT GIVEN" id={`q${question.id}-not-given`} />
          <Label htmlFor={`q${question.id}-not-given`} className="cursor-pointer text-sm">
            {t("questionTypes.notGiven")}
          </Label>
        </div>
      </RadioGroup>
    </div>
  )
}
