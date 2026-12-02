import MockAdapter from 'axios-mock-adapter'
import { apiPaths } from '@/api/keys'

jest.mock('@/axiosConfig', () => {
  const axios = require('axios').default
  const { handleAuthError } = require('@/utils/authInterceptor')
  const instance = axios.create({ baseURL: 'api/v1/' })
  instance.interceptors.response.use(
    (response: unknown) => response,
    handleAuthError
  )
  return { __esModule: true, default: instance }
})

jest.mock('@/router/router', () => ({
  __esModule: true,
  default: { navigate: jest.fn(), revalidate: jest.fn(), state: {} },
}))

import axiosInstance from '@/axiosConfig'
import { act, renderHook } from '@testing-library/react'
import { createTestQueryClient } from '@/test-utils/createTestQueryClient'
import { queryWrapper } from '@/test-utils/queryWrapper'
import { useScoresReread } from './useScoresReread'

const mock = new MockAdapter(axiosInstance)
const DATACALL = 5
const SYSTEM = 1002
const path = apiPaths.scores.list(DATACALL, SYSTEM, true)

const row = (functionoptionid: number, last_edited_at?: string) => ({
  scoreid: functionoptionid * 10,
  fismasystemid: SYSTEM,
  datacallid: DATACALL,
  functionoptionid,
  notes: `notes ${functionoptionid}`,
  last_edited_at,
})

function setup() {
  const queryClient = createTestQueryClient()
  return renderHook(() => useScoresReread(DATACALL), {
    wrapper: queryWrapper(queryClient),
  })
}

afterEach(() => mock.reset())

it('starts with no last-saved time', () => {
  const { result } = setup()
  expect(result.current.lastSavedAt).toBeNull()
})

it('returns the answers by functionoptionid and seeds last saved from the newest edit', async () => {
  mock.onGet(path).reply(200, {
    data: [
      row(1, '2026-11-01T10:00:00Z'),
      row(2, '2026-11-03T10:00:00Z'),
      row(3),
    ],
  })
  const { result } = setup()

  let map: Awaited<ReturnType<typeof result.current.reread>>
  await act(async () => {
    map = await result.current.reread(SYSTEM)
  })

  expect(Object.keys(map!).map(Number)).toEqual([1, 2, 3])
  expect(map![2].scoreid).toBe(20)
  expect(result.current.lastSavedAt).toEqual(new Date('2026-11-03T10:00:00Z'))
})

it('leaves last saved alone when no row has an edit time', async () => {
  mock.onGet(path).reply(200, { data: [row(1)] })
  const { result } = setup()
  const before = new Date('2026-10-01T00:00:00Z')
  act(() => result.current.setLastSavedAt(before))

  await act(async () => {
    await result.current.reread(SYSTEM)
  })

  expect(result.current.lastSavedAt).toBe(before)
})

it('returns undefined and logs when the read fails', async () => {
  mock.onGet(path).reply(500)
  const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
  const { result } = setup()

  let map: Awaited<ReturnType<typeof result.current.reread>> = {}
  await act(async () => {
    map = await result.current.reread(SYSTEM)
  })

  expect(map).toBeUndefined()
  expect(errorSpy).toHaveBeenCalledWith(
    'Error fetching question scores:',
    expect.anything()
  )
  errorSpy.mockRestore()
})
