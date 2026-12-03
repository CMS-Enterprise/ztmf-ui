import type { FismaQuestion, Question } from '@/types'
import { formatDateTime } from '@/utils/dates'

/**
 * Shape of a pillar group as the Questionnaire page builds it: just the
 * pillar name and the ordered set of question/function steps. Exported
 * so extracted components (PillarRail, SectionRail) can type their props
 * without re-declaring the shape.
 */
export type Category = {
  name: string
  steps: FismaQuestion[]
}

/**
 * Groups a questionnaire payload by pillar, preserving the order the API sent.
 *
 * The order is the server's: `FindQuestionsByFismaSystem` sorts by
 * `pillars.ordr, questions.ordr, functions.ordr, questionid`, which keeps a
 * pillar's questions contiguous, so first appearance is that pillar's rank.
 * There is deliberately no sort here — this used to re-rank the payload through
 * two hardcoded maps keyed on pillar and function *names*, which dropped any
 * renamed or newly added function to the bottom of its pillar (ztmf-misc#393).
 *
 * @param {FismaQuestion[]} questions - The questionnaire payload, in API order.
 * @returns {Category[]} One category per pillar, pillars and steps in API order.
 */
export const groupQuestionsByPillar = (
  questions: FismaQuestion[]
): Category[] => {
  const categories: Category[] = []
  const byName = new Map<string, Category>()

  questions.forEach((question) => {
    const name = question.pillar.pillar
    let category = byName.get(name)
    if (!category) {
      category = { name, steps: [] }
      byName.set(name, category)
      categories.push(category)
    }
    category.steps.push(question)
  })

  return categories
}

/**
 * The sidebar's view of a questionnaire: pillars with their steps, every
 * functionid in display order, and each functionid's position in that order
 * (what Next and Back step through).
 */
export type QuestionNav = {
  categories: Category[]
  stepFunctionId: number[]
  functionIdIdx: Record<number, number>
}

/**
 * Builds the sidebar's view of a questionnaire payload, keeping API order.
 *
 * @param {FismaQuestion[]} questions - The questionnaire payload, in API order.
 * @returns {QuestionNav} Categories, ordered functionids, and their positions.
 */
export const buildQuestionNav = (questions: FismaQuestion[]): QuestionNav => {
  const categories = groupQuestionsByPillar(questions)
  const stepFunctionId = categories.flatMap((category) =>
    category.steps.map((step) => step.function.functionid)
  )
  const functionIdIdx: Record<number, number> = {}
  stepFunctionId.forEach((functionid, index) => {
    functionIdIdx[functionid] = index
  })
  return { categories, stepFunctionId, functionIdIdx }
}

/**
 * Indexes a questionnaire payload by functionid, the id the page navigates by,
 * keeping only what the question card renders.
 *
 * @param {FismaQuestion[]} questions - The questionnaire payload.
 * @returns {Record<number, Question>} The card fields keyed by functionid.
 */
export const indexQuestionsByFunction = (
  questions: FismaQuestion[]
): Record<number, Question> => {
  const byFunction: Record<number, Question> = {}
  questions.forEach((question) => {
    byFunction[question.function.functionid] = {
      questionid: question.questionid,
      question: question.question,
      notesprompt: question.notesprompt,
      description: question.function.description,
      pillar: question.pillar.pillar,
      function: question.function.function,
    }
  })
  return byFunction
}

/**
 * Converts a CamelCase or kebab-case input into a lowercase, hyphen-
 * separated slug suitable for URLs. Camel boundaries are split with a
 * dash; whitespace becomes dashes.
 *
 *   "ApplicationsAndWorkloads" -> "applications-and-workloads"
 *   "Cross Cutting"            -> "cross-cutting"
 *
 * @param {string} str - Raw label.
 * @returns {string} The URL slug.
 */
export const toSlug = (str: string): string =>
  str
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replaceAll(' ', '-')

/**
 * Turns a stored function name into a display label. The stored value used
 * in URLs doesn't change.
 *
 * A name that already has a space is written for display, so it comes back
 * as is. Otherwise the name is CamelCase, and:
 * - a new word starts where a lowercase letter or digit is followed by a
 *   capital and then a lowercase letter (so "AppInventory" becomes "App Inventory").
 *   Requiring the lowercase letter after the capital keeps acronyms and
 *   mixed-case words whole ("NPEs", "VMs", "SaaS").
 * - a mixed-case word that ends in a lowercase letter and then a capital,
 *   like "SaaS", is split from the word after it ("SaaSIdentity" becomes
 *   "SaaS Identity"). A word ending in two capitals, like "iOS", is not.
 * - "&" between two words gets a space on each side ("Risk&Compliance" becomes
 *   "Risk & Compliance"), but an acronym like "R&D" stays tight.
 * - "-" separates the pillar from the topic in names like
 *   "Application-SecurityTesting", so it gets a space on each side
 *   (it becomes "Application - Security Testing").
 * @param {string} str - The stored function name.
 * @returns {string} The label to show.
 */
export const addSpace = (str: string): string =>
  str.includes(' ')
    ? str
    : str
        .replace(/([a-z0-9]|[a-z][A-Z])(?=[A-Z][a-z])/g, '$1 ')
        .replace(/([a-z])&(?=[A-Z])/g, '$1 & ')
        .replaceAll('-', ' - ')

/**
 * Format a Date as a relative time string ("just now", "2 min ago",
 * "3 hr ago", or a full timestamp for anything older than a day). Used
 * by the SaveIndicator and the page header subtitle so "last saved"
 * reads in the user's expected casual time language.
 * @param {Date} d - The reference time.
 * @returns {string} A human-friendly relative time string.
 */
export function relativeTimeFrom(d: Date): string {
  const seconds = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000))
  if (seconds < 30) return 'just now'
  if (seconds < 90) return '1 min ago'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  return formatDateTime(d)
}
