import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axiosInstance from '@/axiosConfig'
import { apiPaths, queryKeys } from '@/api/keys'
import { vocabularyQueryOptions, type QueryHookOptions } from '@/queryClient'
import { EMPTY_LIST } from '@/utils/emptyList'
import type { OpDiv } from '@/types'

// Fixed text rather than the parsed API error: this is the only OpDiv fetch
// site, so one failure leaves an empty list for the whole session and the
// system form's Save stuck. The server's wording would not say that.
const OPDIVS_LOAD_ERROR =
  'Failed to load the OpDiv list. OpDiv names and pickers may be incomplete - please reload.'

/**
 * Fetches the OpDiv reference list from GET /api/v1/opdivs.
 *
 * The endpoint is open to any authenticated user. By default the
 * backend filters to active rows only; pass includeInactive to retrieve
 * deactivated rows as well (used by audit and historical-reference UI).
 *
 * Always resolves to an array: the backend serializes an empty result as JSON
 * null on some endpoints (ztmf#346), and this response feeds the shared Outlet
 * context, so a null would throw in every consumer at once.
 */
export async function fetchOpDivs(
  includeInactive = false,
  signal?: AbortSignal
): Promise<OpDiv[]> {
  const response = await axiosInstance.get<{ data: OpDiv[] | null }>(
    apiPaths.opdivs.root,
    {
      params: includeInactive ? { active_only: false } : undefined,
      signal,
    }
  )
  return response.data.data ?? []
}

/**
 * Reads the OpDiv reference list for a component. Cached for the session
 * under `vocabularyQueryOptions`; the write hooks below invalidate it, so a
 * change made in OpDiv admin reaches every consumer of the shared list.
 *
 * Unlike the other vocabularies, a failed load is worth a toast, so this one
 * falls through to the cache boundary with its own message.
 *
 * Returns the load state too: the questionnaire's insights gate has to tell
 * "not fetched yet" from "fetched, and there are none".
 *
 * Title holds the inactive-inclusive superset for the app. Read it from the
 * Outlet context or call this with `includeInactive` true, which shares that
 * cache entry; a call with false is a second entry and a second request for
 * the same list.
 *
 * @param includeInactive - Pass true to include deactivated rows.
 * @param options - See QueryHookOptions.
 * @returns The rows, whether the load has settled (on failure too), and
 *   whether it failed. The toast comes from the cache boundary, but the
 *   OpDiv scope guards branch on the failure themselves.
 */
export function useOpDivs(
  includeInactive = false,
  options: QueryHookOptions = {}
): { opdivs: OpDiv[]; opdivsLoaded: boolean; opdivsError: boolean } {
  const { data, isPending, isError } = useQuery({
    queryKey: queryKeys.opdivs.list(includeInactive),
    queryFn: ({ signal }) => fetchOpDivs(includeInactive, signal),
    enabled: options.enabled,
    meta: { errorMessage: OPDIVS_LOAD_ERROR },
    ...vocabularyQueryOptions,
  })
  return {
    opdivs: data ?? EMPTY_LIST,
    opdivsLoaded: !isPending,
    opdivsError: isError,
  }
}

/**
 * Request body for POST /opdivs and PUT /opdivs/{opdiv_id} (OpDivInput).
 * `active` is honored on update only - a new OpDiv is always created active.
 */
export type OpDivInput = {
  code: string
  name: string
  is_parent?: boolean
  active?: boolean
  // Per-OpDiv ZTMF Insights capability. The backend only touches the column
  // when the field is present, so callers that omit it leave it untouched.
  insights_enabled?: boolean
}

/**
 * Creates an OpDiv via POST /opdivs (OWNER only). Returns the created row.
 * A 400 carries a field-level message under data.code (e.g. a duplicate
 * active code) - callers should surface it inline via parseApiError.
 */
export async function createOpDiv(input: OpDivInput): Promise<OpDiv> {
  const response = await axiosInstance.post<{ data: OpDiv }>(
    apiPaths.opdivs.root,
    input
  )
  return response.data.data
}

/**
 * Updates or deactivates an OpDiv via PUT /opdivs/{opdiv_id} (OWNER only).
 * Set active=false to soft-deactivate. The endpoint returns 204 (no body).
 */
export async function updateOpDiv(
  opdivId: number,
  input: OpDivInput
): Promise<void> {
  await axiosInstance.put(apiPaths.opdivs.detail(opdivId), input)
}

/**
 * Mutation for creating an OpDiv. On success it invalidates every cached
 * OpDiv list so the shared copy refetches. Error handling stays with the
 * caller, which routes a 400's field-level message inline.
 *
 * @returns The mutation, taking an OpDivInput.
 */
export function useCreateOpDiv() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createOpDiv,
    // Not returned: awaiting the invalidation would hold the mutation
    // pending until the list refetches, keeping the dialog open. The write
    // is done; the list catches up behind it, as it did before.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.opdivs.all })
    },
  })
}

/**
 * Mutation for updating or deactivating an OpDiv. The endpoint returns no
 * body, so the cache cannot be seeded from the response and is invalidated
 * instead. Error handling stays with the caller.
 *
 * @returns The mutation, taking the target id and its OpDivInput.
 */
export function useUpdateOpDiv() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ opdivId, input }: { opdivId: number; input: OpDivInput }) =>
      updateOpDiv(opdivId, input),
    // Not returned: awaiting the invalidation would hold the mutation
    // pending until the list refetches, keeping the dialog open. The write
    // is done; the list catches up behind it, as it did before.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.opdivs.all })
    },
  })
}
