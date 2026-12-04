/**
 * Query hooks for the score endpoints.
 *
 * Keyed to match the per-datacall aggregate and progress requests Home makes,
 * so they become cache hits once Home reads through the query layer. See
 * docs/data-fetching.md.
 *
 * @module utils/scores
 */
import {
  useQueries,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query'
import axiosInstance from '@/axiosConfig'
import { apiPaths, queryKeys } from '@/api/keys'
import { type QueryHookOptions } from '@/queryClient'
import { EMPTY_LIST } from '@/utils/emptyList'
import type { ScoreAggregate, ScoreDiffEntry, ScoreProgress } from '@/types'

/** Historical data calls are immutable; only the newest call's rows move. */
const HISTORY_STALE_MS = 5 * 60_000
const HISTORY_GC_MS = 10 * 60_000

/**
 * How long one system's aggregates stay fresh. Every score write invalidates
 * the `scores` prefix, so a saved answer still shows up at once; this only
 * spares the refetch when moving between System Detail and Pillar Scores.
 */
const SYSTEM_AGGREGATES_STALE_MS = 5 * 60_000

/**
 * Fetches score aggregates. Omitting `datacallId` returns the full per-cycle
 * series - see `apiPaths.scores.history`.
 *
 * Always resolves to an array: the backend serializes an empty result as JSON
 * null on some endpoints (ztmf#346).
 * @param {object} params - datacallId / systemId / includePillars.
 * @param {AbortSignal} [signal] - Abort signal from the query.
 * @returns {Promise<ScoreAggregate[]>} The aggregate rows.
 */
export async function fetchScoreAggregates(
  params: {
    datacallId?: number
    systemId?: number
    includePillars?: boolean
  } = {},
  signal?: AbortSignal
): Promise<ScoreAggregate[]> {
  const response = await axiosInstance.get<{ data: ScoreAggregate[] | null }>(
    apiPaths.scores.aggregate(params),
    { signal }
  )
  return response.data.data ?? []
}

/**
 * Fetches per-system questionnaire progress for one data call.
 * @param {number} datacallId - The data call.
 * @param {AbortSignal} [signal] - Abort signal from the query.
 * @returns {Promise<ScoreProgress[]>} The progress rows.
 */
export async function fetchScoreProgress(
  datacallId: number,
  signal?: AbortSignal
): Promise<ScoreProgress[]> {
  const response = await axiosInstance.get<{ data: ScoreProgress[] | null }>(
    apiPaths.scores.progress(datacallId),
    { signal }
  )
  return response.data.data ?? []
}

/**
 * Fetches the answer-by-answer difference between two data calls for one
 * system, in questionnaire order.
 * @param {number} fromDatacallId - The older call.
 * @param {number} toDatacallId - The newer call.
 * @param {number} systemId - The system to compare.
 * @param {AbortSignal} [signal] - Abort signal from the query.
 * @returns {Promise<ScoreDiffEntry[]>} The diff rows.
 */
export async function fetchScoreDiff(
  fromDatacallId: number,
  toDatacallId: number,
  systemId: number,
  signal?: AbortSignal
): Promise<ScoreDiffEntry[]> {
  const response = await axiosInstance.get<{ data: ScoreDiffEntry[] | null }>(
    apiPaths.scores.diff(fromDatacallId, toDatacallId, systemId),
    // The comparison shows its own failure message. Without this a 403 also
    // raises the interceptor's permission snackbar, and suppressing the cache
    // boundary does not help: handleQueryError already returns early for an
    // auth-handled error.
    { signal, skipPermissionNotification: true }
  )
  return response.data.data ?? []
}

/**
 * The diff between two data calls for one system.
 *
 * Disabled until both ends are chosen and they differ, which is also what the
 * caller's "pick two calls" empty state covers. Silent at the cache boundary:
 * the comparison renders its own failure message, and a snackbar beside it
 * would say the same thing twice.
 *
 * Pass `enabled: open` from a modal. Both callers keep the dialog mounted and
 * only toggle a prop, so without it the query stays an observer after close:
 * it refetches in the background whenever an answer write invalidates the
 * `scores` prefix, and a reopen never reads the server, so a change someone
 * else made would show the old diff for as long as the page stays open.
 *
 * @param {number} [fromDatacallId] - The older call.
 * @param {number} [toDatacallId] - The newer call.
 * @param {number} systemId - The system to compare.
 * @param {QueryHookOptions} [options] - `enabled`, for a caller that only
 *   reads while it is open.
 * @returns {UseQueryResult<ScoreDiffEntry[]>} The query result.
 */
export function useScoreDiff(
  fromDatacallId: number | undefined,
  toDatacallId: number | undefined,
  systemId: number,
  options: QueryHookOptions = {}
): UseQueryResult<ScoreDiffEntry[]> {
  const ready =
    fromDatacallId !== undefined &&
    toDatacallId !== undefined &&
    fromDatacallId !== toDatacallId
  return useQuery({
    queryKey: queryKeys.scores.diff(
      fromDatacallId ?? 0,
      toDatacallId ?? 0,
      systemId
    ),
    queryFn: ({ signal }) =>
      fetchScoreDiff(
        fromDatacallId as number,
        toDatacallId as number,
        systemId,
        signal
      ),
    enabled: ready && options.enabled !== false,
    meta: { suppressErrorNotification: true },
  })
}

/**
 * Per-datacall aggregates for a set of calls, as an array aligned to
 * `datacallIds` by index - the shape `buildDashboardMaps` consumes.
 *
 * A failed or still-pending call yields EMPTY_LIST rather than collapsing the
 * array, preserving both the index alignment and the "one call's failure does
 * not sink the batch" behavior the dashboard relies on.
 * @param {number[]} datacallIds - Active call ids, newest first.
 * @param {QueryHookOptions} [options] - Standard enabled flag.
 * @returns {{scoresPerCall: ScoreAggregate[][], isPending: boolean, isError: boolean}} Aligned rows and load state.
 */
export function useDatacallAggregates(
  datacallIds: number[],
  options: QueryHookOptions = {}
): {
  scoresPerCall: ScoreAggregate[][]
  isPending: boolean
  isInitialLoad: boolean
  isError: boolean
} {
  return useQueries({
    queries: datacallIds.map((id) => ({
      queryKey: queryKeys.scores.aggregate({ datacallId: id }),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchScoreAggregates({ datacallId: id }, signal),
      enabled: options.enabled !== false,
      // The dashboard renders an unscored system the same way whether the
      // read failed or the system has no score, and the fan-out means one
      // bad call would toast on every visit.
      meta: { suppressErrorNotification: true },
    })),
    // `combine` is structurally memoized by the library, so the returned
    // arrays keep a stable identity between renders and a consumer can use
    // them as memo dependencies without re-running on every paint.
    combine: (results) => ({
      scoresPerCall: results.map((r) => r.data ?? (EMPTY_LIST as never[])),
      isPending: results.some((r) => r.isPending),
      // Distinct from isPending: switching another data call on adds pending
      // queries beside ones that already answered, and a caller that swaps
      // its whole view for a spinner then would lose the user's filters.
      isInitialLoad: results.length > 0 && results.every((r) => r.isPending),
      isError: results.some((r) => r.isError),
    }),
  })
}

/**
 * Per-datacall progress rows, aligned to `datacallIds` by index.
 * @param {number[]} datacallIds - Active call ids, newest first.
 * @param {QueryHookOptions} [options] - Standard enabled flag.
 * @returns {{progressPerCall: ScoreProgress[][], isPending: boolean, isError: boolean}} Aligned rows and load state.
 */
export function useDatacallProgress(
  datacallIds: number[],
  options: QueryHookOptions = {}
): {
  progressPerCall: ScoreProgress[][]
  isPending: boolean
  isInitialLoad: boolean
  isError: boolean
} {
  return useQueries({
    queries: datacallIds.map((id) => ({
      queryKey: queryKeys.scores.progress(id),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchScoreProgress(id, signal),
      enabled: options.enabled !== false,
      meta: { suppressErrorNotification: true },
    })),
    combine: (results) => ({
      progressPerCall: results.map((r) => r.data ?? (EMPTY_LIST as never[])),
      isPending: results.some((r) => r.isPending),
      isInitialLoad: results.length > 0 && results.every((r) => r.isPending),
      isError: results.some((r) => r.isError),
    }),
  })
}

/**
 * Pillar-level detail for ONE data call.
 *
 * Deliberately a single call rather than the whole active set: pillars
 * multiply the row count by roughly the pillar count, and one anchor call is
 * enough to chart a pillar profile.
 * @param {number} [datacallId] - The anchor call; disabled when undefined.
 * @param {QueryHookOptions} [options] - Standard enabled flag.
 * @returns {UseQueryResult<ScoreAggregate[]>} The query result.
 */
export function usePillarAggregates(
  datacallId: number | undefined,
  options: QueryHookOptions = {}
): UseQueryResult<ScoreAggregate[]> {
  return useQuery({
    queryKey: queryKeys.scores.aggregate({
      datacallId,
      includePillars: true,
    }),
    queryFn: ({ signal }) =>
      fetchScoreAggregates(
        { datacallId: datacallId as number, includePillars: true },
        signal
      ),
    enabled: datacallId !== undefined && options.enabled !== false,
  })
}

/**
 * Fetches every data call's aggregate for one system, pillars included.
 * @param {number} systemId - The FISMA system.
 * @param {AbortSignal} [signal] - Abort signal from the query.
 * @returns {Promise<ScoreAggregate[]>} One row per scored data call.
 */
export async function fetchSystemAggregates(
  systemId: number,
  signal?: AbortSignal
): Promise<ScoreAggregate[]> {
  const response = await axiosInstance.get<{ data: ScoreAggregate[] | null }>(
    apiPaths.scores.aggregateBySystem(systemId),
    { signal }
  )
  return response.data.data ?? []
}

/**
 * One system's aggregates across every data call, with pillar scores. Feeds
 * the System Detail score hero and the Pillar Scores page, which share the
 * cache entry.
 *
 * Pass `enabled` from the page's system lookup: a system outside the
 * caller's scope answers 403 here, and the permission snackbar that raises
 * would sit on top of the page's own not-found state.
 *
 * Silent at the cache boundary. Both pages render an unscored system the same
 * way whether the read failed or there is nothing to show, which is how they
 * behaved before they read through the query layer.
 *
 * @param {number} [systemId] - The FISMA system; disabled when missing or NaN.
 * @param {QueryHookOptions} [options] - `enabled`, for the lookup gate.
 * @returns {UseQueryResult<ScoreAggregate[]>} The query result.
 */
export function useSystemAggregates(
  systemId: number | undefined,
  options: QueryHookOptions = {}
): UseQueryResult<ScoreAggregate[]> {
  const ready =
    systemId !== undefined && Number.isFinite(systemId) && systemId > 0
  return useQuery({
    queryKey: queryKeys.scores.aggregateBySystem(systemId ?? 0),
    queryFn: ({ signal }) => fetchSystemAggregates(systemId as number, signal),
    enabled: ready && options.enabled !== false,
    staleTime: SYSTEM_AGGREGATES_STALE_MS,
    meta: { suppressErrorNotification: true },
  })
}

/**
 * The full per-cycle series across every data call, for trend charts.
 *
 * Expensive server-side - it spans every scored (system, call) pair - so it
 * never requests pillars and is cached longer than the per-call queries.
 * @param {QueryHookOptions} [options] - Standard enabled flag.
 * @returns {UseQueryResult<ScoreAggregate[]>} The query result.
 */
export function useScoreHistory(
  options: QueryHookOptions = {}
): UseQueryResult<ScoreAggregate[]> {
  return useQuery({
    queryKey: queryKeys.scores.history(),
    queryFn: ({ signal }) => fetchScoreAggregates({}, signal),
    enabled: options.enabled !== false,
    staleTime: HISTORY_STALE_MS,
    gcTime: HISTORY_GC_MS,
  })
}
