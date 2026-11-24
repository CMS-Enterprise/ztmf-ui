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

type UseAnswerActionsArgs = {
  system: number | undefined
  datacallID: number
  // The saved row behind the question on screen, if it has one.
  currentSavedScore: QuestionScores | undefined
  priorReview: { markSaved: () => void }
  draft: { clear: () => void }
  scores: {
    reread: (
      systemId: number | string | undefined
    ) => Promise<QuestionScoreMap | undefined>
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
 *   with `confirming` while it runs, and `confirmScoreById`, the confirm write
 *   itself, which a save also uses for a resolved prior-response review.
 */
export function useAnswerActions({
  system,
  datacallID,
  currentSavedScore,
  priorReview,
  draft,
  scores,
}: UseAnswerActionsArgs) {
  const queryClient = useQueryClient()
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

  return { confirming, confirm, confirmScoreById }
}
