import { useQuery } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import axiosInstance from '@/axiosConfig'
import { apiPaths, queryKeys } from '@/api/keys'
import type { QuestionControl, SystemControls } from '@/types'
import { saveDownload } from '@/utils/exportSystems'

// An older API or decoder ring can leave a list field out; read it as empty.
const withLists = (c: QuestionControl): QuestionControl => ({
  ...c,
  maturities: Array.isArray(c.maturities) ? c.maturities : [],
  baselines: Array.isArray(c.baselines) ? c.baselines : [],
})

const NO_SYSTEM_CONTROLS: SystemControls = { status: 'disabled', functions: {} }

/** Decoder Ring sections show only while the API can read Decoder Ring, or serves its last copy. */
export const hasDecoderRing = (
  c: SystemControls | undefined
): c is SystemControls => c?.status === 'ok' || c?.status === 'stale'

/**
 * Fetches several of a system's functions' controls in one request, read from
 * the system's catalog once. A body without a functions map reads as
 * unavailable, so a bad response cannot break the page.
 */
export async function fetchSystemControls(
  systemId: number,
  functionIds: readonly number[],
  signal?: AbortSignal
): Promise<SystemControls> {
  let response
  try {
    response = await axiosInstance.get<{ data?: SystemControls }>(
      apiPaths.fismaSystems.controls(systemId, functionIds),
      // The card renders a refusal itself, by hiding; no permission snackbar.
      { signal, skipPermissionNotification: true }
    )
  } catch (err) {
    // An API without the route (deployed ahead of the backend) has no decoder
    // ring either, and a system the user cannot read has nothing to show:
    // hide the controls rather than report an outage.
    const status = isAxiosError(err) ? err.response?.status : undefined
    if (status === 404 || status === 403) return NO_SYSTEM_CONTROLS
    throw err
  }
  const data = response.data?.data
  if (!data || typeof data.functions !== 'object' || data.functions === null)
    return { status: 'unavailable', functions: {} }
  const functions: SystemControls['functions'] = {}
  for (const [id, fc] of Object.entries(data.functions)) {
    functions[id] = {
      ...fc,
      controls: Array.isArray(fc?.controls) ? fc.controls.map(withLists) : [],
    }
  }
  return { ...data, functions }
}

/**
 * Reads several of a system's functions' controls at once, for the
 * questionnaire's controls card and the Pillar Scores breakdown. While decoder
 * ring answers, refetched on every open and on refocus, so a change there shows
 * on a refresh within seconds; the API revalidates at most every 15 seconds.
 * Otherwise (off, unavailable or an error) refocus leaves it alone.
 * @param systemId - The system; its OpDiv picks the catalog.
 * @param functionIds - The functions to read; nothing is read while empty.
 */
export function useSystemControls(
  systemId: number | undefined,
  functionIds: readonly number[]
) {
  return useQuery({
    queryKey: queryKeys.fismaSystems.controls(systemId ?? 0, functionIds),
    queryFn: ({ signal }) =>
      fetchSystemControls(systemId!, functionIds, signal),
    enabled: systemId !== undefined && functionIds.length > 0,
    staleTime: (q) => (hasDecoderRing(q.state.data) ? 0 : 5 * 60_000),
    refetchOnWindowFocus: (q) => hasDecoderRing(q.state.data),
    meta: { suppressErrorNotification: true },
  })
}

/**
 * Downloads the system's controls for its questions as one workbook: Decoder
 * Ring's export of them, with ZTMF's questions sheet and the next-level controls
 * filled for this data call's answers. With a function, only that question's;
 * with neededOnly, only the controls the system needs.
 */
export async function exportSystemControls(
  systemId: number,
  datacallId: number,
  functionId?: number,
  neededOnly = false
): Promise<void> {
  const response = await axiosInstance.get(
    apiPaths.fismaSystems.controlsExport(
      systemId,
      datacallId,
      functionId,
      neededOnly
    ),
    { responseType: 'blob' }
  )
  saveDownload(response)
}
