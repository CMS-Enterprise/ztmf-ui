import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isAuthHandled } from '@/utils/notify'
import {
  indexScoresByOption,
  latestEditedAt,
  questionScoresQuery,
  type QuestionScoreMap,
} from '@/utils/questionScores'

/**
 * Rereads the questionnaire's saved answers after a write, and keeps the
 * "last saved" time the save indicator shows.
 *
 * `reread` is rebuilt on every render, so it always reads the data call that
 * is on screen when it is called.
 *
 * @param datacallID - The data call the questionnaire has loaded.
 * @returns `reread`, which refetches the answers into the cache and returns
 *   them indexed by functionoptionid (undefined on failure, so a caller falls
 *   back to what it already had); the `lastSavedAt` time; and its setter, which
 *   is stable and safe to call from effects.
 */
export function useScoresReread(datacallID: number) {
  const queryClient = useQueryClient()
  // Updated on every successful save, so the indicator reads "Saved just now"
  // without waiting for the scores refetch.
  const [lastSavedAt, setLastSavedAt] = React.useState<Date | null>(null)

  const reread = async (
    systemId: number | string | undefined
  ): Promise<QuestionScoreMap | undefined> => {
    try {
      const rows = await queryClient.fetchQuery({
        ...questionScoresQuery(datacallID, Number(systemId)),
        retry: false,
      })
      const hashTable = indexScoresByOption(rows)
      // Seed the "last saved" indicator from the freshest score row so the
      // header subtitle reads "last saved 2 min ago" on first paint instead
      // of waiting for a save in this session.
      const latest = latestEditedAt(rows)
      if (latest) setLastSavedAt(latest)
      return hashTable
    } catch (error) {
      if (isAuthHandled(error)) return undefined
      console.error('Error fetching question scores:', error)
      return undefined
    }
  }

  return { reread, lastSavedAt, setLastSavedAt }
}
