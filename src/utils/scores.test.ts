import MockAdapter from 'axios-mock-adapter'

// Replace the app's axios instance with a bare one so the real interceptor's
// router graph stays out of this suite.
jest.mock('@/utils/notify', () => {
  const actual = jest.requireActual('@/utils/notify')
  return { ...actual, notify: jest.fn() }
})

jest.mock('@/axiosConfig', () => {
  const axios = require('axios').default
  return { __esModule: true, default: axios.create({ baseURL: '/api/v1/' }) }
})

import { act, renderHook, waitFor } from '@testing-library/react'
import { createTestQueryClient } from '@/test-utils/createTestQueryClient'
import { queryWrapper } from '@/test-utils/queryWrapper'
import axiosInstance from '@/axiosConfig'
import { notify } from '@/utils/notify'
import {
  fetchScoreAggregates,
  fetchScoreProgress,
  useDatacallAggregates,
  useDatacallProgress,
  useScoreDiff,
  useSystemAggregates,
} from './scores'
import { apiPaths, queryKeys } from '@/api/keys'

const mock = new MockAdapter(axiosInstance)
const mockedNotify = notify as jest.Mock
afterEach(() => mock.reset())
beforeEach(() => mockedNotify.mockClear())

const aggUrl = (id: number) => `/scores/aggregate?datacallid=${id}`
const progUrl = (id: number) => `/scores/progress?datacallid=${id}`

describe('score fetchers', () => {
  it('unwrap the envelope and coerce null to an empty list', async () => {
    mock.onGet(aggUrl(1)).reply(200, { data: null })
    mock.onGet(progUrl(1)).reply(200, { data: null })

    await expect(fetchScoreAggregates({ datacallId: 1 })).resolves.toEqual([])
    await expect(fetchScoreProgress(1)).resolves.toEqual([])
  })
})

describe('useDatacallAggregates and useDatacallProgress', () => {
  it('keeps the rest of the batch when one call fails', async () => {
    mock.onGet(aggUrl(1)).reply(200, { data: [{ fismasystemid: 11 }] })
    mock.onGet(aggUrl(2)).reply(500)
    mock.onGet(progUrl(1)).reply(200, { data: [{ fismasystemid: 11 }] })
    mock.onGet(progUrl(2)).reply(200, { data: [{ fismasystemid: 22 }] })

    const wrapper = queryWrapper(createTestQueryClient())
    const agg = renderHook(() => useDatacallAggregates([1, 2]), { wrapper })
    const prog = renderHook(() => useDatacallProgress([1, 2]), { wrapper })

    await waitFor(() => expect(agg.result.current.isPending).toBe(false))
    await waitFor(() => expect(prog.result.current.isPending).toBe(false))
    // The failed call resolves to an empty list in its own slot rather than
    // sinking the batch, so the calls that answered still render.
    expect(agg.result.current.scoresPerCall[0]).toHaveLength(1)
    expect(agg.result.current.scoresPerCall[1]).toEqual([])
    expect(prog.result.current.progressPerCall[1]).toHaveLength(1)
  })

  it('returns per-call rows in the order the ids were given', async () => {
    mock.onGet(aggUrl(7)).reply(200, { data: [{ fismasystemid: 77 }] })
    mock.onGet(aggUrl(8)).reply(200, { data: [] })
    mock.onGet(progUrl(7)).reply(200, { data: [] })
    mock.onGet(progUrl(8)).reply(200, { data: [{ fismasystemid: 88 }] })

    const wrapper = queryWrapper(createTestQueryClient())
    const agg = renderHook(() => useDatacallAggregates([7, 8]), { wrapper })
    const prog = renderHook(() => useDatacallProgress([7, 8]), { wrapper })

    await waitFor(() => expect(agg.result.current.isPending).toBe(false))
    await waitFor(() => expect(prog.result.current.isPending).toBe(false))
    // buildDashboardMaps zips these against the id array, so a reordering
    // would silently attribute one call's scores to another.
    expect(agg.result.current.scoresPerCall[0]).toHaveLength(1)
    expect(prog.result.current.progressPerCall[1]).toHaveLength(1)
  })
})

// FismaTable rebuilds its rows from the maps the dashboard derives from
// this, so a fresh object every render makes every checkbox click recompute
// the grid.
it('returns the same object across renders while the data is unchanged', async () => {
  mock.onGet(aggUrl(3)).reply(200, { data: [{ fismasystemid: 33 }] })
  mock.onGet(progUrl(3)).reply(200, { data: [] })

  const { result, rerender } = renderHook(() => useDatacallAggregates([3]), {
    wrapper: queryWrapper(createTestQueryClient()),
  })

  await waitFor(() => expect(result.current.isPending).toBe(false))
  const first = result.current
  rerender()
  rerender()
  expect(result.current.scoresPerCall).toBe(first.scoresPerCall)
})

// isInitialLoad drives a spinner that replaces the whole dashboard, so it has
// to mean "nothing to show yet", not "a read is in flight". Switching another
// call on would otherwise unmount the table and lose the user's filters.
it('reports isInitialLoad false once one call has answered', async () => {
  mock.onGet(aggUrl(1)).reply(200, { data: [{ fismasystemid: 11 }] })
  mock.onGet(progUrl(1)).reply(200, { data: [] })
  // The second call never answers, standing in for one just switched on.
  mock.onGet(aggUrl(2)).reply(() => new Promise(() => {}))
  mock.onGet(progUrl(2)).reply(() => new Promise(() => {}))

  const { result, rerender } = renderHook(
    ({ ids }) => useDatacallAggregates(ids),
    {
      wrapper: queryWrapper(createTestQueryClient()),
      initialProps: { ids: [1] },
    }
  )
  await waitFor(() => expect(result.current.isInitialLoad).toBe(false))

  rerender({ ids: [1, 2] })

  // isPending is true (call 2 is in flight) but there is something to show.
  expect(result.current.isPending).toBe(true)
  expect(result.current.isInitialLoad).toBe(false)
  expect(result.current.scoresPerCall[0]).toHaveLength(1)
})

describe('score query options', () => {
  // The dashboard renders an unscored system the same way whether the read
  // failed or the system has no score, and the fan-out means one bad call
  // would toast on every visit. The code this replaced only logged.
  it('keep a failed read out of the global snackbar', async () => {
    mock.onGet(aggUrl(1)).reply(500)
    mock.onGet(progUrl(1)).reply(500)

    const wrapper = queryWrapper(createTestQueryClient())
    const agg = renderHook(() => useDatacallAggregates([1]), { wrapper })
    const prog = renderHook(() => useDatacallProgress([1]), { wrapper })

    await waitFor(() => expect(agg.result.current.isPending).toBe(false))
    await waitFor(() => expect(prog.result.current.isPending).toBe(false))
    expect(mockedNotify).not.toHaveBeenCalled()
  })
})

const diffUrl = /\/scores\/diff/

describe('useScoreDiff', () => {
  it('does not ask the server to compare a data call with itself', async () => {
    mock.onGet(diffUrl).reply(200, { data: [] })

    const { result } = renderHook(() => useScoreDiff(5, 5, 1002), {
      wrapper: queryWrapper(createTestQueryClient()),
    })

    await waitFor(() => expect(result.current.isPending).toBe(true))
    expect(mock.history.get).toHaveLength(0)
  })

  it('waits until both ends are chosen', async () => {
    mock.onGet(diffUrl).reply(200, { data: [] })

    renderHook(() => useScoreDiff(5, undefined, 1002), {
      wrapper: queryWrapper(createTestQueryClient()),
    })

    await new Promise((r) => setTimeout(r, 30))
    expect(mock.history.get).toHaveLength(0)
  })

  // suppressErrorNotification does not cover this case: handleQueryError
  // returns early for an auth-handled error, so the snackbar that would
  // double-report a 403 is the interceptor's, not the cache boundary's.
  it('opts the diff read out of the interceptor permission snackbar', async () => {
    mock.onGet(diffUrl).reply(403)

    const { result } = renderHook(() => useScoreDiff(4, 5, 1002), {
      wrapper: queryWrapper(createTestQueryClient()),
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(mock.history.get[0].skipPermissionNotification).toBe(true)
  })

  // The comparison renders its own failure message, so a snackbar beside it
  // would report the same thing twice.
  it('keeps a failed diff out of the global snackbar', async () => {
    mock.onGet(diffUrl).reply(500)

    const { result } = renderHook(() => useScoreDiff(4, 5, 1002), {
      wrapper: queryWrapper(createTestQueryClient()),
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(mockedNotify).not.toHaveBeenCalled()
  })
})

describe('useSystemAggregates', () => {
  const DEATH_STAR = 1138
  const systemUrl = apiPaths.scores.aggregateBySystem(DEATH_STAR)
  const ROWS = [{ datacallid: 5, fismasystemid: DEATH_STAR, systemscore: 3.4 }]

  afterEach(() => jest.useRealTimers())

  it('reads every call for the system, pillars included', async () => {
    mock.onGet(systemUrl).reply(200, { data: ROWS })

    const { result } = renderHook(() => useSystemAggregates(DEATH_STAR), {
      wrapper: queryWrapper(createTestQueryClient()),
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual(ROWS)
    expect(mock.history.get.map((r) => r.url)).toEqual([systemUrl])
    expect(systemUrl).toBe(
      `/scores/aggregate?fismasystemid=${DEATH_STAR}&include_pillars=true`
    )
  })

  it('coerces a null envelope to an empty list', async () => {
    mock.onGet(systemUrl).reply(200, { data: null })

    const { result } = renderHook(() => useSystemAggregates(DEATH_STAR), {
      wrapper: queryWrapper(createTestQueryClient()),
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual([])
  })

  // A route param that is missing or not a number parses to undefined, NaN or
  // 0, and none of those names a system.
  it.each([
    ['undefined', undefined],
    ['NaN', Number.NaN],
    ['0', 0],
  ])('sends nothing when the id is %s', async (_label, id) => {
    mock.onGet(/\/scores\/aggregate/).reply(200, { data: ROWS })

    const { result } = renderHook(() => useSystemAggregates(id), {
      wrapper: queryWrapper(createTestQueryClient()),
    })

    await new Promise((r) => setTimeout(r, 30))
    expect(result.current.fetchStatus).toBe('idle')
    expect(mock.history.get).toHaveLength(0)
  })

  // The pages pass the system lookup here, so a system outside the caller's
  // scope never gets the 403 that would raise the permission snackbar.
  it('waits while enabled is false and reads once it turns true', async () => {
    mock.onGet(systemUrl).reply(200, { data: ROWS })

    const { result, rerender } = renderHook(
      ({ enabled }) => useSystemAggregates(DEATH_STAR, { enabled }),
      {
        wrapper: queryWrapper(createTestQueryClient()),
        initialProps: { enabled: false },
      }
    )

    await new Promise((r) => setTimeout(r, 30))
    expect(mock.history.get).toHaveLength(0)

    rerender({ enabled: true })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mock.history.get).toHaveLength(1)
  })

  it('caches under the shared aggregateBySystem key', async () => {
    mock.onGet(systemUrl).reply(200, { data: ROWS })
    const client = createTestQueryClient()

    const { result } = renderHook(() => useSystemAggregates(DEATH_STAR), {
      wrapper: queryWrapper(client),
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(
      client.getQueryData(queryKeys.scores.aggregateBySystem(DEATH_STAR))
    ).toEqual(ROWS)
  })

  // System Detail and Pillar Scores mount this one after the other, so the
  // second page should read what the first one loaded.
  it('serves a second mount within five minutes from the cache', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
    mock.onGet(systemUrl).reply(200, { data: ROWS })
    const wrapper = queryWrapper(createTestQueryClient())

    const first = renderHook(() => useSystemAggregates(DEATH_STAR), {
      wrapper,
    })
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))
    first.unmount()

    act(() => {
      jest.advanceTimersByTime(4 * 60_000)
    })

    const second = renderHook(() => useSystemAggregates(DEATH_STAR), {
      wrapper,
    })
    expect(second.result.current.data).toEqual(ROWS)
    expect(second.result.current.isStale).toBe(false)
    expect(mock.history.get).toHaveLength(1)
  })

  it('refetches on a mount once the five minutes have passed', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
    mock.onGet(systemUrl).reply(200, { data: ROWS })
    const wrapper = queryWrapper(createTestQueryClient())

    const first = renderHook(() => useSystemAggregates(DEATH_STAR), {
      wrapper,
    })
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))
    // The first page stays mounted so the entry cannot be garbage collected;
    // only its age decides whether the next mount goes to the network.

    act(() => {
      jest.advanceTimersByTime(5 * 60_000 + 1)
    })

    renderHook(() => useSystemAggregates(DEATH_STAR), { wrapper })
    await waitFor(() => expect(mock.history.get).toHaveLength(2))
  })

  // Both pages render an unscored system the same way whether the read failed
  // or there was nothing to show, so a toast would only add noise.
  it('keeps a failed read out of the global snackbar', async () => {
    mock.onGet(systemUrl).reply(500)

    const { result } = renderHook(() => useSystemAggregates(DEATH_STAR), {
      wrapper: queryWrapper(createTestQueryClient()),
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(mockedNotify).not.toHaveBeenCalled()
  })
})
