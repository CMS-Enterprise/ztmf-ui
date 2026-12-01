import * as React from 'react'
import type { QuestionScoreMap } from '@/utils/questionScores'
import type { PriorReviewState } from './JustificationField/JustificationField'
import type { DraftStatus } from './useQuestionDraft'

type UsePriorReviewArgs = {
  // The system x data call x question on screen. Also the key the page puts
  // on JustificationField.
  justificationContextId: string
  // The context the answer and notes were last seeded for. The review is only
  // decided once this matches the one on screen.
  loadedResponseContextId: string
  loadingQuestion: boolean
  // Last year's answer for this question, if the insights payload has one.
  priorResponse: { label: string; text: string } | undefined
  isReadOnly: boolean
  questionScores: QuestionScoreMap
  selectQuestionOption: number
  initQuestionChoice: number
  notes: string
  initNotes: string
  draftStatus: DraftStatus
}

/**
 * The review of a carried-forward prior response: whether the user must
 * Insert or Dismiss last year's answer before they can move on, and whether
 * resolving it still has to be saved.
 *
 * The review is scoped to one system x data call x question x prior-text
 * context, and decided once per context by an initializer effect. Accepting
 * or dismissing cannot be reset by the notes change it causes, but a new
 * question, a status change or a re-seed of the notes can.
 *
 * @param args - The context on screen and the answer's edited and seeded values.
 * @param args.justificationContextId - The system x data call x question on screen.
 * @param args.loadedResponseContextId - The context the answer was last seeded for.
 * @param args.loadingQuestion - The question is still loading.
 * @param args.priorResponse - Last year's answer for this question, if any.
 * @param args.isReadOnly - The session can't save, so no review is required.
 * @param args.questionScores - Saved rows keyed by option id.
 * @param args.selectQuestionOption - The selected option id, -1 if none.
 * @param args.initQuestionChoice - The option id the question was seeded with.
 * @param args.notes - The notes on screen.
 * @param args.initNotes - The notes the question was seeded with.
 * @param args.draftStatus - Whether a draft was restored, which skips the review.
 * @returns `state`; `needsSave`, which marks a resolved required review as an
 *   unsaved current-call action even when the resulting text is identical to
 *   the seeded response; `blocked`, true while the review is pending or not
 *   yet decided; `update`, for JustificationField's Insert and Dismiss; and
 *   `markSaved`, which clears `needsSave` after a save or confirm lands.
 */
export function usePriorReview({
  justificationContextId,
  loadedResponseContextId,
  loadingQuestion,
  priorResponse,
  isReadOnly,
  questionScores,
  selectQuestionOption,
  initQuestionChoice,
  notes,
  initNotes,
  draftStatus,
}: UsePriorReviewArgs) {
  const [priorReview, setPriorReview] = React.useState<{
    contextId: string
    state: PriorReviewState
    needsSave: boolean
  }>({ contextId: '', state: 'not-required', needsSave: false })

  const priorReviewContextId = JSON.stringify([
    justificationContextId,
    priorResponse?.text ?? null,
    isReadOnly,
    // The review gate reads scores.status (see untouchedThisCycle below), so a
    // status change is a context change. Without this the initializer
    // short-circuits on an unchanged contextId and cannot re-arm: undo returns
    // a row to not_started, but the blank-box + "Insert into response"
    // presentation every other unconfirmed carried-forward answer gets would
    // only reappear after navigating away and back (ztmf-misc#392). The saved
    // row, not the selected radio, or every radio click would reset the review.
    questionScores[initQuestionChoice]?.status ?? null,
    // Moves when the re-seed lands, so an undo that restores only the notes
    // re-runs the initializer against them rather than the edited text.
    initNotes,
  ])
  // A context that has not yet been evaluated is synchronously treated as
  // initializing. This keeps the editor and Next button blocked during the
  // render before the initializer effect runs.
  const state: PriorReviewState =
    !priorResponse || isReadOnly
      ? 'not-required'
      : loadedResponseContextId === justificationContextId &&
          priorReview.contextId === priorReviewContextId
        ? priorReview.state
        : 'initializing'
  const needsSave =
    priorReview.contextId === priorReviewContextId && priorReview.needsSave

  const update = (next: PriorReviewState) => {
    setPriorReview((current) => ({
      contextId: priorReviewContextId,
      state: next,
      // Resolving a required review is an unsaved current-call action even if
      // the resulting text is byte-for-byte identical to the seeded response.
      needsSave:
        (current.contextId === priorReviewContextId && current.needsSave) ||
        state === 'pending',
    }))
  }

  // Only the context that was on screen when the write started is cleared.
  const markSaved = () => {
    setPriorReview((current) =>
      current.contextId === priorReviewContextId
        ? { ...current, needsSave: false }
        : current
    )
  }

  // A score copied from the prior data call has no edit event for the current
  // call. When its notes exactly match last_score_notes, keep that text as
  // context rather than silently treating it as the current submitted answer.
  // The context id makes this an initializer: accepting/dismissing cannot be
  // reset by the resulting notes state change, but navigating to a new question
  // can.
  React.useEffect(() => {
    if (loadingQuestion || loadedResponseContextId !== justificationContextId)
      return
    const currentScore =
      selectQuestionOption >= 0
        ? questionScores[selectQuestionOption]
        : undefined
    if (priorReview.contextId === priorReviewContextId) return

    // "Untouched this cycle": prefer the persisted scores.status so this gate
    // and the progress count cannot diverge; fall back to the older
    // no-edit-event proxy for a backend that does not serve status yet.
    const untouchedThisCycle = currentScore?.status
      ? currentScore.status === 'not_started'
      : !currentScore?.last_edited_at
    const isUnreviewedCarryForward =
      !isReadOnly &&
      !!priorResponse &&
      !!currentScore &&
      untouchedThisCycle &&
      draftStatus !== 'restored' &&
      notes.trim() === priorResponse.text.trim()
    setPriorReview({
      contextId: priorReviewContextId,
      state: isUnreviewedCarryForward ? 'pending' : 'not-required',
      needsSave: false,
    })
  }, [
    priorResponse,
    draftStatus,
    isReadOnly,
    loadingQuestion,
    loadedResponseContextId,
    notes,
    priorReview.contextId,
    priorReviewContextId,
    justificationContextId,
    questionScores,
    selectQuestionOption,
  ])

  return {
    state,
    needsSave,
    blocked: state === 'pending' || state === 'initializing',
    update,
    markSaved,
  }
}
