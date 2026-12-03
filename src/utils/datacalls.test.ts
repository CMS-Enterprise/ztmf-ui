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
import { queryKeys } from '@/api/keys'
import axiosInstance from '@/axiosConfig'
import { notify } from '@/utils/notify'
import { createDatacall, useCreateDatacall, useDatacalls } from './datacalls'

const mock = new MockAdapter(axiosInstance)
const mockedNotify = notify as jest.Mock
beforeEach(() => mockedNotify.mockClear())
afterEach(() => mock.reset())

const INPUT = {
  datacall: 'FY27 Zero Trust data call',
  fiscal_year: 2027,
  cadence: 'annual' as const,
  deadline: '2027-09-30T23:59:59.000Z',
}

describe('createDatacall', () => {
  it('posts the title, fiscal year, cadence and deadline as given', async () => {
    mock.onPost('/datacalls').reply(201)

    await expect(createDatacall(INPUT)).resolves.toBeUndefined()

    expect(mock.history.post).toHaveLength(1)
    expect(JSON.parse(mock.history.post[0].data)).toEqual(INPUT)
  })
})

describe('useCreateDatacall', () => {
  it('invalidates every cached data-call list on success', async () => {
    mock.onPost('/datacalls').reply(201)
    const client = createTestQueryClient()
    // Two entries under the same prefix, so the assertion proves the whole
    // prefix is invalidated rather than one exact key.
    client.setQueryData(queryKeys.datacalls.all, [])
    client.setQueryData(queryKeys.datacalls.list(), [])

    const { result } = renderHook(() => useCreateDatacall(), {
      wrapper: queryWrapper(client),
    })
    await act(async () => {
      await result.current.mutateAsync(INPUT)
    })

    const stale = (key: readonly unknown[]) =>
      client.getQueryState(key)?.isInvalidated
    expect(stale(queryKeys.datacalls.all)).toBe(true)
    expect(stale(queryKeys.datacalls.list())).toBe(true)
  })

  it('does not invalidate when the write fails', async () => {
    mock
      .onPost('/datacalls')
      .reply(400, { data: { datacall: 'already exists' } })
    const client = createTestQueryClient()
    client.setQueryData(queryKeys.datacalls.list(), [])

    const { result } = renderHook(() => useCreateDatacall(), {
      wrapper: queryWrapper(client),
    })
    await act(async () => {
      await expect(result.current.mutateAsync(INPUT)).rejects.toBeDefined()
    })

    // A rejected create leaves the picker alone; the caller renders the
    // field error and the dialog stays open on the unchanged list.
    expect(
      client.getQueryState(queryKeys.datacalls.list())?.isInvalidated
    ).toBe(false)
  })
})

describe('useDatacalls on a failed load', () => {
  // The OpDiv dashboard renders this failure itself, through datacallsError. A
  // snackbar beside its panel reports the same thing twice, and the code this
  // replaced only logged.
  it('reports the error without raising a snackbar', async () => {
    mock.onGet(new RegExp('^/datacalls')).reply(500)

    const { result } = renderHook(() => useDatacalls(), {
      wrapper: queryWrapper(createTestQueryClient()),
    })

    await waitFor(() => expect(result.current.datacallsError).toBe(true))
    expect(mockedNotify).not.toHaveBeenCalled()
  })
})

describe('useDatacalls refetchDatacalls', () => {
  it('reads the list again and clears the error after a failed first read', async () => {
    const rows = [
      {
        datacallid: 2,
        datacall: 'FY2026',
        datecreated: '2026-01-01T00:00:00Z',
        deadline: '2026-09-30T00:00:00Z',
        fiscal_year: 2026,
        cadence: 'annual' as const,
      },
    ]
    mock.onGet(new RegExp('^/datacalls')).replyOnce(500)
    mock.onGet(new RegExp('^/datacalls')).replyOnce(200, { data: rows })

    const { result } = renderHook(() => useDatacalls(), {
      wrapper: queryWrapper(createTestQueryClient()),
    })
    await waitFor(() => expect(result.current.datacallsError).toBe(true))
    expect(result.current.datacalls).toEqual([])

    act(() => {
      result.current.refetchDatacalls()
    })

    await waitFor(() => expect(result.current.datacallsError).toBe(false))
    expect(result.current.datacalls).toEqual(rows)
    expect(mock.history.get).toHaveLength(2)
  })
})

describe('useDatacalls load and fetch flags', () => {
  const ROWS = [
    {
      datacallid: 2,
      datacall: 'FY2026',
      datecreated: '2026-01-01T00:00:00Z',
      deadline: '2026-09-30T00:00:00Z',
      fiscal_year: 2026,
      cadence: 'annual' as const,
    },
  ]

  it('sets datacallsLoadFailed when the first read fails', async () => {
    mock.onGet(new RegExp('^/datacalls')).reply(500)

    const { result } = renderHook(() => useDatacalls(), {
      wrapper: queryWrapper(createTestQueryClient()),
    })

    await waitFor(() => expect(result.current.datacallsLoadFailed).toBe(true))
    expect(result.current.datacallsError).toBe(true)
    expect(result.current.datacalls).toEqual([])
  })

  it('leaves datacallsLoadFailed false after a successful load', async () => {
    mock.onGet(new RegExp('^/datacalls')).reply(200, { data: ROWS })

    const { result } = renderHook(() => useDatacalls(), {
      wrapper: queryWrapper(createTestQueryClient()),
    })

    await waitFor(() => expect(result.current.datacallsLoaded).toBe(true))
    expect(result.current.datacallsLoadFailed).toBe(false)
    expect(result.current.datacallsError).toBe(false)
    expect(result.current.datacalls).toEqual(ROWS)
  })

  it('keeps datacallsLoadFailed false and the rows when a later read fails', async () => {
    mock.onGet(new RegExp('^/datacalls')).replyOnce(200, { data: ROWS })
    mock.onGet(new RegExp('^/datacalls')).replyOnce(500)

    const { result } = renderHook(() => useDatacalls(), {
      wrapper: queryWrapper(createTestQueryClient()),
    })
    await waitFor(() => expect(result.current.datacalls).toEqual(ROWS))

    act(() => {
      result.current.refetchDatacalls()
    })

    await waitFor(() => expect(result.current.datacallsError).toBe(true))
    expect(result.current.datacallsLoadFailed).toBe(false)
    expect(result.current.datacalls).toEqual(ROWS)
    expect(mock.history.get).toHaveLength(2)
  })
})
