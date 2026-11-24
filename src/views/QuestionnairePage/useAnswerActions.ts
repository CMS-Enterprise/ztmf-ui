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
import {
  shouldPersistResponse,
  needsNotesUpdateForChoiceChange,
} from './saveGuard'

type UseAnswerActionsArgs = {
  system: number | undefined
  datacallID: number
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
 *   review was resolved.
 */
export function useAnswerActions({
  system,
  datacallID,
  currentSavedScore,
  answer,
  priorReview,
  draft,
  scores,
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

  return { confirming, confirm, saveResponse }
}
