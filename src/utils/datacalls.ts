import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axiosInstance from '@/axiosConfig'
import { apiPaths, queryKeys } from '@/api/keys'
import type { QueryHookOptions } from '@/queryClient'
import { EMPTY_LIST } from '@/utils/emptyList'
import { sortDatacallsByDeadline } from '@/utils/sortDatacallsByDeadline'
import type { datacall, DatacallCadence } from '@/types'

/**
 * Reads every data call, newest deadline first.
 *
 * "Latest" means the furthest-out deadline rather than the highest id, because
 * a historical load can carry a higher id than the real current call. The sort
 * lives in `select` so every consumer sees the same order without repeating it,
 * and so a refetch cannot briefly hand back an unsorted list.
 *
 * @param signal - Optional AbortSignal to cancel the request.
 * @returns The data calls as served.
 */
export async function fetchDatacalls(
  signal?: AbortSignal
): Promise<datacall[]> {
  const res = await axiosInstance.get<{ data: datacall[] | null }>(
    apiPaths.datacalls.root,
    { signal }
  )
  return res.data.data ?? []
}

/**
 * Reads the deadline-sorted data calls for a component.
 *
 * @param options - `enabled`, for a layout that must not fetch before the
 *   session loader has authenticated.
 * @returns The sorted rows, whether the first load has settled, whether the
 *   last read failed, whether a read failed before any list loaded, and a
 *   function that reads the list again.
 */
export function useDatacalls(options: QueryHookOptions = {}): {
  datacalls: datacall[]
  datacallsLoaded: boolean
  datacallsError: boolean
  datacallsLoadFailed: boolean
  refetchDatacalls: () => void
} {
  const { data, isPending, isError, isLoadingError, refetch } = useQuery({
    queryKey: queryKeys.datacalls.list(),
    queryFn: ({ signal }) => fetchDatacalls(signal),
    select: sortDatacallsByDeadline,
    enabled: options.enabled,
    // Same reason as the systems list: the OpDiv dashboard renders this
    // failure itself, through datacallsError.
    meta: { suppressErrorNotification: true },
  })
  return {
    datacalls: data ?? EMPTY_LIST,
    datacallsLoaded: !isPending,
    // The OpDiv dashboard renders its own message when this read fails.
    datacallsError: isError,
    // True only when no list has loaded yet. A failed background refetch
    // keeps the list it had, so a caller can keep showing it.
    datacallsLoadFailed: isLoadingError,
    // For a retry button, since this read never toasts on failure.
    refetchDatacalls: () => {
      void refetch()
    },
  }
}

/** Request body for POST /datacalls. */
export type DatacallInput = {
  /** Free-text title. */
  datacall: string
  /** Four-digit fiscal year, e.g. 2027. Required by the backend. */
  fiscal_year: number
  /** Optional; the backend defaults to annual. */
  cadence?: DatacallCadence
  /** Deadline as an ISO 8601 timestamp. */
  deadline: string
}

/**
 * Creates a data call.
 *
 * @param input - The title, fiscal year, cadence and deadline for the new call.
 */
export async function createDatacall(input: DatacallInput): Promise<void> {
  await axiosInstance.post(apiPaths.datacalls.root, input)
}

/**
 * Mutation that creates a data call.
 *
 * On success every cached data-call list is invalidated, which is what the
 * layout's picker and the comparison modal both refresh from.
 *
 * Not awaited, so the dialog closes on the write rather than waiting for a
 * list that nothing is rendering from yet. Error handling stays with the
 * caller, which routes a 400's field map to the matching inputs.
 *
 * @returns The mutation, taking a DatacallInput.
 */
export function useCreateDatacall() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createDatacall,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.datacalls.all })
    },
  })
}
