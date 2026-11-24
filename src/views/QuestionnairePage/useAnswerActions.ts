import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import axiosInstance from '@/axiosConfig'
import { apiPaths, queryKeys } from '@/api/keys'
import { ERROR_MESSAGES, STATUS_MESSAGES } from '@/constants'
import { isAuthHandled, notify } from '@/utils/notify'
import {
  questionScoresQuery,
  type QuestionScoreMap,
} from '@/utils/questionScores'
import type { QuestionScores } from '@/types'
import { ANSWER_HISTORY_PANEL_ID } from './AnswerHistoryPanel'
import {
  classifyUndoError,
  UNDO_CONFLICT_MESSAGE,
  type useAnswerHistory,
} from './useAnswerHistory'
import {
  shouldPersistResponse,
  needsNotesUpdateForChoiceChange,
} from './saveGuard'

type UseAnswerActionsArgs = {
  system: number | undefined
  datacallID: number
  // The functionid of the question on screen.
  questionId: number | null
  // The saved row behind the question on screen, if it has one.
  currentSavedScore: QuestionScores | undefined
  // The answer as edited, and the values it was seeded with. scoreid is 0
  // when the question has no saved row yet.
  answer: {
    selectQuestionOption: number
    initQuestionChoice: number
    notes: string
    initNotes: string
    scoreid: number
  }
  priorReview: { needsSave: boolean; markSaved: () => void }
  draft: { clear: () => void }
  scores: {
    reread: (
      systemId: number | string | undefined
    ) => Promise<QuestionScoreMap | undefined>
    setLastSavedAt: (at: Date) => void
  }
  answerHistory: ReturnType<typeof useAnswerHistory>
}

/**
 * The writes the questionnaire makes to an answer.
 *
 * Nothing here is memoized: the handlers are rebuilt on every render, so each
 * click works with the answer, system and data call that were on screen when
 * it happened.
 *
 * @returns `confirm` for the "Confirm this answer is still accurate" button,
 *   with `confirming` while it runs; and `saveResponse`, which writes the
 *   answer when it changed, or confirms it when only a required prior-response
 *   review was resolved; and `undo`, which reverts the answer to the value its
 *   latest revision replaced.
 */
export function useAnswerActions({
  system,
  datacallID,
  questionId,
  currentSavedScore,
  answer,
  priorReview,
  draft,
  scores,
  answerHistory,
}: UseAnswerActionsArgs) {
  const queryClient = useQueryClient()
  const {
    selectQuestionOption,
    initQuestionChoice,
    notes,
    initNotes,
    scoreid,
  } = answer
  const [confirming, setConfirming] = React.useState(false)

  // The explicit act behind "Confirm this answer is still accurate": flips
  // the row's status to done via the confirm endpoint - the ordinary PUT
  // cannot express agreement, its no-op guard (correctly) drops an unchanged
  // body (#412/#413). Shared with saveResponse's resolved-review path.
  const confirmScoreById = async (id: number): Promise<boolean> => {
    try {
      await axiosInstance.put(apiPaths.scores.confirm(id))
      void queryClient.invalidateQueries({ queryKey: queryKeys.scores.all })
      notify(STATUS_MESSAGES.saved, 'success', { autoHideDuration: 1500 })
      draft.clear()
      priorReview.markSaved()
      // Flip the badge immediately (role="status" announces the change);
      // the refetch then brings the authoritative row, audit fields included.
      if (system !== undefined) {
        queryClient.setQueryData(
          questionScoresQuery(datacallID, system).queryKey,
          (rows) =>
            rows?.map((row) =>
              row.scoreid === id ? { ...row, status: 'done' as const } : row
            )
        )
      }
      scores.reread(system)
      return true
    } catch (error) {
      if (isAuthHandled(error)) return false
      console.error('Error confirming score:', error)
      notify(ERROR_MESSAGES.tryAgain, 'error', { autoHideDuration: 2500 })
      return false
    }
  }

  const confirm = async () => {
    if (!currentSavedScore || confirming) return
    setConfirming(true)
    try {
      await confirmScoreById(currentSavedScore.scoreid)
    } finally {
      setConfirming(false)
    }
  }

  const saveResponse = async () => {
    // Resolving a required carried-forward review is itself a current-call
    // action, even when the final text is byte-for-byte identical to the
    // seeded notes. Persist it so the audit trail records the affirmative
    // review.
    const resolvedPriorReview =
      priorReview.needsSave && selectQuestionOption >= 0
    if (
      !shouldPersistResponse({
        selectQuestionOption,
        initQuestionChoice,
        notes,
        initNotes,
      })
    ) {
      // Nothing changed on the answer fields. A resolved required review is
      // still an affirmative act that must land - the ordinary PUT's no-op
      // guard would silently drop an identical body, so route it through the
      // confirm endpoint.
      if (resolvedPriorReview && scoreid) {
        await confirmScoreById(scoreid)
        return
      }
      draft.clear()
      return
    }
    // Backstop: the Next button is disabled when this fires, but a future
    // save trigger (autosave, dedicated Save, route-leave hook) would
    // reach saveResponse without knowing about the rule. Cheap insurance.
    if (
      needsNotesUpdateForChoiceChange({
        selectQuestionOption,
        initQuestionChoice,
        notes,
        initNotes,
      })
    ) {
      return
    }
    try {
      if (scoreid) {
        await axiosInstance.put(apiPaths.scores.detail(scoreid), {
          fismasystemid: system,
          notes: notes,
          functionoptionid: selectQuestionOption,
          datacallid: datacallID,
          // The user is editing the note, so it is no longer an AI summary.
          // The dirty-check above skips this PUT when content is unchanged,
          // so an identical "edit" correctly keeps the badge.
          notes_is_ai_summary: false,
        })
      } else {
        await axiosInstance.post(apiPaths.scores.root, {
          fismasystemid: system,
          notes: notes,
          functionoptionid: selectQuestionOption,
          datacallid: datacallID,
        })
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.scores.all })
      notify(STATUS_MESSAGES.saved, 'success', { autoHideDuration: 1500 })
      scores.setLastSavedAt(new Date())
      draft.clear()
      priorReview.markSaved()
      scores.reread(system)
    } catch (error) {
      if (isAuthHandled(error)) return
      console.error('Error saving score:', error)
      notify(ERROR_MESSAGES.tryAgain, 'error', { autoHideDuration: 2500 })
    }
  }

  // The third sibling of saveResponse and confirmScoreById. Reverts to the
  // value the head revision replaced, sending that revision's id so the server
  // refuses rather than silently reverting a change this session never saw.
  const undoInFlight = React.useRef(false)
  // questionId, not scoreid: scoreid only moves once the next question loads.
  // The cycle is kept apart so a reload of its scores can tell whether it is
  // still the one on screen.
  const undoContextRef = React.useRef({ cycle: '', question: '' })
  React.useLayoutEffect(() => {
    undoContextRef.current = {
      cycle: `${system}:${datacallID}`,
      question: String(questionId),
    }
  }, [system, datacallID, questionId])
  const historyOpenRef = React.useRef(false)
  React.useLayoutEffect(() => {
    historyOpenRef.current = answerHistory.open
  }, [answerHistory.open])
  const undo = async (revisionid: number) => {
    // isPending lags the click by a render; a double-click would otherwise
    // send the same token twice and report its own undo as a conflict.
    if (undoInFlight.current) return
    undoInFlight.current = true
    const { cycle, question } = undoContextRef.current
    const sameCycle = () => undoContextRef.current.cycle === cycle
    const movedOn = () =>
      !sameCycle() || undoContextRef.current.question !== question
    // The Undo button can unmount when history refetches; keep focus off
    // <body>. Skipped if the user has since moved to another question. The
    // drawer's state is read now, since it may have opened or closed since.
    const refocus = () => {
      if (movedOn()) return
      document
        .getElementById(
          historyOpenRef.current
            ? ANSWER_HISTORY_PANEL_ID
            : 'view-answer-history'
        )
        ?.focus()
    }
    try {
      await answerHistory.undo.mutateAsync({ scoreid, revisionid })
      notify(STATUS_MESSAGES.saved, 'success', { autoHideDuration: 1500 })
      // The draft state now belongs to whichever question is on screen.
      if (movedOn()) return
      draft.clear()
      refocus()
    } catch (error) {
      const outcome = classifyUndoError(error)
      // The hook has already refetched the undone row's history, which drops
      // a stale button. A warning about it is skipped once the user has moved
      // on, since it would read as being about the question on screen.
      if (outcome.kind === 'handled') {
        // A past-deadline 403 lands here.
        refocus()
        return
      }
      if (outcome.kind === 'conflict' || outcome.kind === 'refused') {
        // Someone else wrote the answer, or it drifted, so the one on screen
        // may be stale too.
        if (sameCycle()) scores.reread(system)
        if (movedOn()) return
        if (outcome.kind === 'conflict') {
          notify(UNDO_CONFLICT_MESSAGE, 'warning', { autoHideDuration: 4000 })
        } else {
          notify(outcome.message, 'warning', { autoHideDuration: 6000 })
        }
        refocus()
        return
      }
      notify(outcome.message, 'error', { autoHideDuration: 2500 })
      refocus()
    } finally {
      undoInFlight.current = false
    }
  }

  return { confirming, confirm, saveResponse, undo }
}
