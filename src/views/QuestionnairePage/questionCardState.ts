import {
  COMPLETE_HINT_MSG,
  NEXT_HINT_MSG,
  NOTES_UPDATE_REQUIRED_MSG,
} from '@/constants'
import type { QuestionScoreMap } from '@/utils/questionScores'
import { DEFAULT_NOTES_PROMPT } from './components/EvidenceNotesField'
import { canConfirmCarryForward, type CarryForwardState } from './confirmState'
import { needsNotesUpdateForChoiceChange } from './saveGuard'
import { canUndoAnswer } from './undoState'

/** Every show/hide and label decision the question card makes. */
export type QuestionCardState = {
  /**
   * 'justification' when there is a prior response or an Insights suggestion
   * to review, 'evidence' otherwise.
   */
  notesField: 'justification' | 'evidence'
  /** The answer changed but the notes didn't change enough to explain it. */
  needsNotesUpdate: boolean
  /** The notes field's error message, set only when needsNotesUpdate. */
  notesError: string | undefined
  footer: {
    showAiBadge: boolean
    /** Unset on the justification field, which shows its own prompt. */
    prompt: string | undefined
    /** Unset on the justification field and on read-only sessions. */
    count: number | undefined
  }
  carryForward: {
    showConfirm: boolean
    showUndo: boolean
    showHelper: boolean
  }
  showDraftStatus: boolean
  nav: {
    isLastQuestion: boolean
    previousDisabled: boolean
    nextDisabled: boolean
    nextLabel: 'Complete' | 'Next question >'
    /** Empty wherever a hint would misstate what the button does. */
    navHint: string
  }
}

/**
 * Works out what the question card shows from facts the page already has.
 *
 * Pure, so each rule can be tested without rendering the page. The rules for
 * Confirm, Undo and the notes check live in confirmState, undoState and
 * saveGuard; this only combines them.
 *
 * @param {object} args - The facts the card's rules read.
 * @param {boolean} args.isReadOnly - The session can't save.
 * @param {boolean} args.confirmable - Carried-forward answers can be confirmed.
 * @param {boolean} args.insightsPending - Insights are still loading.
 * @param {boolean} args.hasJustificationContext - There is a prior response or suggestion to review.
 * @param {boolean} args.hasPriorResponse - There is a carried-forward prior response.
 * @param {string} args.notePrompt - The question's notes prompt, '' if none.
 * @param {string} args.notes - The notes on screen.
 * @param {string} args.initNotes - The notes the question loaded with.
 * @param {number} args.selectQuestionOption - The selected option id, -1 if none.
 * @param {number} args.initQuestionChoice - The option id the question loaded with, -1 if none.
 * @param {QuestionScoreMap} args.questionScores - Answer rows keyed by option id.
 * @param {CarryForwardState} args.carryState - Confirmation state of the saved answer.
 * @param {boolean} args.priorReviewBlocked - A prior-response review is still open.
 * @param {boolean} args.headUndoable - The server says the latest change can be undone.
 * @param {boolean} args.hasScore - The question has a saved answer row.
 * @param {number} args.selectedFunctionId - The functionid on screen.
 * @param {number[]} args.stepFunctionId - Every functionid in walk order.
 * @returns {QuestionCardState} What the card shows.
 */
export const buildQuestionCardState = (args: {
  isReadOnly: boolean
  confirmable: boolean
  insightsPending: boolean
  hasJustificationContext: boolean
  hasPriorResponse: boolean
  notePrompt: string
  notes: string
  initNotes: string
  selectQuestionOption: number
  initQuestionChoice: number
  questionScores: QuestionScoreMap
  carryState: CarryForwardState
  priorReviewBlocked: boolean
  headUndoable: boolean
  hasScore: boolean
  selectedFunctionId: number
  stepFunctionId: number[]
}): QuestionCardState => {
  const {
    isReadOnly,
    confirmable,
    hasJustificationContext,
    priorReviewBlocked,
    stepFunctionId,
  } = args

  // Blocks Next and explains why under the notes field. See saveGuard.ts.
  const needsNotesUpdate = needsNotesUpdateForChoiceChange(args)

  // Any change from the answer and notes the question loaded with. Next saves
  // an edit, so Confirm and Undo step aside rather than offer a second way to
  // the same write. Deliberately leaves out a resolved prior-response review,
  // unlike the unsaved-edits check that guards leaving the question.
  const answerDirty =
    args.selectQuestionOption !== args.initQuestionChoice ||
    args.notes !== args.initNotes

  const showConfirm = canConfirmCarryForward({
    state: args.carryState,
    dirty: answerDirty,
    isReadOnly,
    priorReviewBlocked,
  })
  const showUndo = canUndoAnswer({
    headUndoable: args.headUndoable,
    state: args.carryState,
    dirty: answerDirty,
    isReadOnly,
    hasScore: args.hasScore,
    priorReviewBlocked,
    confirmable,
  })

  // Shared by the button label, the click handler and the hint, so they
  // can't disagree about which question is last.
  const isLastQuestion =
    args.selectedFunctionId === stepFunctionId[stepFunctionId.length - 1]

  // A read-only session never saves, so neither hint applies. Complete's hint
  // holds only while answers can be confirmed: otherwise it wraps to question
  // 1 instead of summarizing. Next behaves the same on both.
  const navHint = isReadOnly
    ? ''
    : !isLastQuestion
      ? NEXT_HINT_MSG
      : confirmable
        ? COMPLETE_HINT_MSG
        : ''

  return {
    notesField: hasJustificationContext ? 'justification' : 'evidence',
    needsNotesUpdate,
    notesError: needsNotesUpdate ? NOTES_UPDATE_REQUIRED_MSG : undefined,
    footer: {
      showAiBadge:
        args.selectQuestionOption >= 0 &&
        args.questionScores[args.selectQuestionOption]?.notes_is_ai_summary ===
          true,
      prompt: hasJustificationContext
        ? undefined
        : args.notePrompt || DEFAULT_NOTES_PROMPT,
      count:
        hasJustificationContext || isReadOnly ? undefined : args.notes.length,
    },
    carryForward: {
      showConfirm,
      showUndo,
      // Follows the button, so the sentence can't describe an action that
      // isn't there. Hidden on Insights questions, where the justification
      // card explains it instead.
      showHelper: showConfirm && !args.hasPriorResponse,
    },
    showDraftStatus: !isReadOnly,
    nav: {
      isLastQuestion,
      previousDisabled: args.selectedFunctionId === stepFunctionId[0],
      nextDisabled:
        needsNotesUpdate || args.insightsPending || priorReviewBlocked,
      nextLabel: isLastQuestion ? 'Complete' : 'Next question >',
      navHint,
    },
  }
}
