import type { QuestionScoreMap } from '@/utils/questionScores'
import type { QuestionScores } from '@/types'
import {
  carryForwardState,
  isQuestionComplete,
  type CarryForwardState,
} from './confirmState'
import { addSpace, type Category } from './helpers'

/** What the progress bar, both rails and the question heading read. */
export type QuestionProgress = {
  /** Every question in the questionnaire (the progress denominator). */
  totalQuestions: number
  /** Completed questions that are still in the questionnaire. */
  totalAnswered: number
  /** Functionids whose answer counts as complete. */
  answeredFunctionIds: Set<number>
  /** Completed questions in one pillar. */
  answeredCountInCategory: (cat: Category) => number
  /** Carried-forward answers in one pillar that still need confirming. */
  toConfirmCountInCategory: (cat: Category) => number
  /** Confirmation state of one question's answer. */
  carryStateFor: (functionid: number) => CarryForwardState
  /** The pillar holding the selected question, if any. */
  currentCategory: Category | undefined
  /** That pillar's name, or '' when no pillar holds the question. */
  currentCategoryName: string
  /** The selected question's position in its pillar (0-based). */
  currentFunctionIndex: number
  /** The selected question's function name, spaced for display. */
  currentFunctionName: string
}

/**
 * Works out questionnaire progress and the selected question's position.
 *
 * Plain function, not a hook: the page calls it below its early returns.
 * The pillar list is short (< 10), so recomputing it each render is cheap.
 *
 * Completion takes more than an answer row while answers can be confirmed: a
 * carried-forward `not_started` row stays incomplete until it is confirmed or
 * edited. Other closed calls and responses without a status keep the old
 * row-presence rule (see isQuestionComplete).
 *
 * @param {object} args - The questionnaire facts progress is built from.
 * @param {Category[]} args.categories - Pillars and their questions, in display order.
 * @param {QuestionScoreMap} args.questionScores - Answer rows keyed by functionoptionid.
 * @param {Record<number, QuestionScores>} args.scoreByFunction - The same rows keyed by functionid.
 * @param {boolean} args.confirmable - Whether carried-forward answers can be confirmed.
 * @param {number} args.selectedFunctionId - The functionid on screen.
 * @returns {QuestionProgress} Counts, per-pillar lookups and the current position.
 */
export const buildQuestionProgress = ({
  categories,
  questionScores,
  scoreByFunction,
  confirmable,
  selectedFunctionId,
}: {
  categories: Category[]
  questionScores: QuestionScoreMap
  scoreByFunction: Record<number, QuestionScores>
  confirmable: boolean
  selectedFunctionId: number
}): QuestionProgress => {
  const totalQuestions = categories.reduce(
    (acc, cat) => acc + cat.steps.length,
    0
  )

  const answeredFunctionIds = new Set<number>()
  for (const row of Object.values(questionScores)) {
    const functionid = row.functionoption?.functionid
    if (
      typeof functionid === 'number' &&
      isQuestionComplete(row, confirmable)
    ) {
      answeredFunctionIds.add(functionid)
    }
  }

  const answeredCountInCategory = (cat: Category): number =>
    cat.steps.filter((s) => answeredFunctionIds.has(s.function.functionid))
      .length

  const carryStateFor = (functionid: number): CarryForwardState =>
    carryForwardState(scoreByFunction[functionid], confirmable)

  // Every pillar shows how many carried-forward answers still need
  // confirming, so the remaining work can be seen without opening each one.
  const toConfirmCountInCategory = (cat: Category): number =>
    cat.steps.filter(
      (s) => carryStateFor(s.function.functionid) === 'unconfirmed'
    ).length

  // Score history can hold functions that no longer apply after an
  // environment or scope change. Count only the steps totalQuestions counts,
  // so the numerator can't pass the denominator.
  const totalAnswered = categories.reduce(
    (acc, cat) => acc + answeredCountInCategory(cat),
    0
  )

  const currentCategory = categories.find((c) =>
    c.steps.some((s) => s.function.functionid === selectedFunctionId)
  )
  const currentFunctionIndex = currentCategory
    ? currentCategory.steps.findIndex(
        (s) => s.function.functionid === selectedFunctionId
      )
    : 0
  const currentStep = currentCategory?.steps[currentFunctionIndex]

  return {
    totalQuestions,
    totalAnswered,
    answeredFunctionIds,
    answeredCountInCategory,
    toConfirmCountInCategory,
    carryStateFor,
    currentCategory,
    currentCategoryName: currentCategory?.name ?? '',
    currentFunctionIndex,
    currentFunctionName: currentStep
      ? addSpace(currentStep.function.function)
      : '',
  }
}
