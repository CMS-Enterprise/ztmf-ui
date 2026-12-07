/**
 * Mutation hook for the datacall answers export.
 *
 * @module hooks/useExportSystemAnswers
 */
import { useMutation, type UseMutationResult } from '@tanstack/react-query'
import { ERROR_MESSAGES } from '@/constants'
import { exportSystemAnswers } from '@/utils/exportSystems'
import { isAuthHandled, notify } from '@/utils/notify'

/** What one export needs: the datacall, and optionally the systems in it. */
export type ExportSystemAnswersVars = {
  datacallId: number
  /** Leave out to export every system in the datacall. */
  fsids?: Array<number | string>
}

/**
 * Downloads the answers export for a datacall. The request, the filename
 * taken from content-disposition and the download itself all stay in
 * `exportSystemAnswers`; this hook adds the pending flag and the failure toast
 * that every export button shows.
 *
 * The toast is skipped when the auth interceptor already handled the error,
 * since it has shown its own message or sent the user to sign in.
 *
 * Kept apart from `utils/exportSystems` so a test that mocks
 * `exportSystemAnswers` there also replaces the call made here.
 *
 * @returns {UseMutationResult<void, unknown, ExportSystemAnswersVars>} The
 *   mutation. Call `mutate({ datacallId, fsids })` and read `isPending`.
 */
export function useExportSystemAnswers(): UseMutationResult<
  void,
  unknown,
  ExportSystemAnswersVars
> {
  return useMutation({
    mutationFn: ({ datacallId, fsids }: ExportSystemAnswersVars) =>
      exportSystemAnswers(datacallId, fsids),
    onError: (error) => {
      if (!isAuthHandled(error)) {
        notify(ERROR_MESSAGES.tryAgain, 'warning', { autoHideDuration: 4000 })
      }
    },
  })
}
