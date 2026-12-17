import {
  fireEvent,
  screen,
  waitFor,
  within,
  act,
  configure as rtlConfigure,
} from '@testing-library/react'
import { renderWithQueryClient } from '@/test-utils/renderWithQueryClient'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { Routes as AppRoutes } from '@/router/constants'
import { COMPLETE_HINT_MSG, NEXT_HINT_MSG } from '@/constants'
import { apiPaths, queryKeys } from '@/api/keys'
import type { userData } from '@/types'

// Rendered-component coverage for three QuestionnairePage effect paths from
// the encrypted-drafts hardening (#481, closes #475):
//   1. Scores fetch 403 (auth-handled) still commits the questions batch.
//   2. Read-only sessions evict a lingering draft; an in-flight save from
//      before the flip cannot resurrect it.
//   3. An out-of-band scores refresh re-seeds the current answer without
//      overwriting in-progress edits or posting a duplicate score.

jest.mock('@/utils/config', () => ({
  __esModule: true,
  default: { INSIGHTS_SUGGEST_FIX_ENABLED: false },
}))

jest.mock('@/axiosConfig', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}))
const axios = require('@/axiosConfig').default as {
  get: jest.Mock
  post: jest.Mock
  put: jest.Mock
}

// The questionnaire POSTs a fire-and-forget 'events/view' analytics ping on
// every question open (time-spent tracking, #368). These assertions care about
// score *saves* (POST 'scores'), so filter the view pings out.
const saveScorePosts = () =>
  axios.post.mock.calls.filter((c: unknown[]) => c[0] === apiPaths.scores.root)

const saveDraftMock = jest
  .fn<
    Promise<boolean>,
    [string, number, number, number, unknown, () => boolean]
  >()
  .mockResolvedValue(true)
const clearDraftMock = jest
  .fn<Promise<void>, unknown[]>()
  .mockResolvedValue(undefined)
const loadDraftMock = jest
  .fn<Promise<null>, unknown[]>()
  .mockResolvedValue(null)
const hasDeclinedDraftMock = jest
  .fn<Promise<boolean>, unknown[]>()
  .mockResolvedValue(false)

jest.mock('./draftStore', () => ({
  saveDraft: (...args: unknown[]) =>
    saveDraftMock(...(args as Parameters<typeof saveDraftMock>)),
  loadDraft: (...args: unknown[]) => loadDraftMock(...args),
  clearDraft: (...args: unknown[]) => clearDraftMock(...args),
  hasDeclinedDraft: (...args: unknown[]) => hasDeclinedDraftMock(...args),
}))

const notifyMock = jest.fn()
jest.mock('@/utils/notify', () => {
  const actual = jest.requireActual('@/utils/notify')
  return {
    ...actual,
    notify: (...args: unknown[]) => notifyMock(...args),
  }
})

// Stub the insights panel and option badges with recognizable text so the
// justification-integration tests can assert their presence/absence without
// depending on the real panel's internals. OptionInsightBadges renders nothing
// when no insight is passed, matching the real component - so the existing
// effect-path tests (which run with insights disabled) are unaffected.
jest.mock('./InsightsPanel/InsightsPanel', () => {
  const react = require('react')
  return {
    __esModule: true,
    default: () => react.createElement('div', null, 'ZTMF Insights panel'),
    OptionInsightBadges: ({ insight }: { insight?: unknown }) =>
      insight
        ? react.createElement('span', null, 'ZTMF Insights option badge')
        : null,
  }
})

// react-router memoizes its DataRoutes wrapper, so parent rerenders with
// identical router props don't propagate to QuestionnairePage. Wire the
// context mock to a subscribable store (useSyncExternalStore) so calling
// setMockCtx from a test forces the memoized subtree to re-render.
const mockCtxListeners = new Set<() => void>()
let mockCtxValue: Record<string, unknown> = {}
function setMockCtx(next: Record<string, unknown>) {
  mockCtxValue = next
  mockCtxListeners.forEach((l) => l())
}
jest.mock('../Title/Context', () => ({
  useContextProp: () => {
    const react = require('react')
    return react.useSyncExternalStore(
      (cb: () => void) => {
        mockCtxListeners.add(cb)
        return () => mockCtxListeners.delete(cb)
      },
      () => mockCtxValue
    )
  },
}))

// Import after mocks so the page picks them up.
import QuestionnairePage from './QuestionnairePage'

const QUESTIONS = [
  {
    questionid: 900,
    question: 'Question for Imperial Identity Verification',
    notesprompt: 'Notes',
    pillar: { pillar: 'Identity' },
    function: {
      functionid: 7006,
      function: 'Imperial Identity Verification',
      description: 'IIV description',
      datacenterenvironment: 'Imperial-Fleet',
    },
  },
  {
    questionid: 901,
    question: 'Question for Imperial Device Management',
    notesprompt: 'Notes',
    pillar: { pillar: 'Devices' },
    function: {
      functionid: 7001,
      function: 'Imperial Device Management',
      description: 'IDM description',
      datacenterenvironment: 'Imperial-Fleet',
    },
  },
]

const OPTIONS_7006 = [
  {
    functionoptionid: 100,
    description: 'Baseline',
    score: 1,
  },
  {
    functionoptionid: 101,
    description: 'Advanced',
    score: 2,
  },
]

const SSD_EX = {
  fismasystemid: 1002,
  fismaacronym: 'SSD-EX',
  fismaname: 'Super Star Destroyer Executor Command Systems',
  datacenterenvironment: 'Imperial-Fleet',
  opdiv_id: 9,
}

function makeCtx(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    userInfo: {
      userid: 'u-1',
      email: 'grand.moff@deathstar.empire',
      fullname: 'Grand Moff Tarkin',
      role: 'OWNER',
    } as userData,
    latestDataCallId: 5,
    latestDatacall: 'FY2026 Q1',
    latestDeadline: '2099-12-31T23:59:59Z',
    selectedDatacall: {
      datacallid: 5,
      datacall: 'FY2026 Q1',
      datecreated: '',
      deadline: '2099-12-31T23:59:59Z',
    },
    datacalls: [
      {
        datacallid: 5,
        datacall: 'FY2026 Q1',
        datecreated: '',
        deadline: '2099-12-31T23:59:59Z',
      },
    ],
    activeDatacallIds: [5],
    fismaSystems: [SSD_EX],
    showDecommissioned: false,
    setShowDecommissioned: jest.fn(),
    datacenterEnvironments: [],
    opdivs: [],
    opdivsLoaded: true,
    fismaSystemsLoaded: true,
    ...overrides,
  }
}

function renderAt(path: string) {
  const router = createMemoryRouter(
    [{ path: AppRoutes.QUESTIONNAIRE, element: <QuestionnairePage /> }],
    { initialEntries: [path] }
  )
  const provider = <RouterProvider router={router} />
  const utils = renderWithQueryClient(provider)
  // Answer options are cached, so a second run of the question-load effect
  // within the stale window would make no request and the "fetched once"
  // assertions could not see it. Zero stale time on that key alone keeps them
  // honest without making the questions observers refetch.
  utils.queryClient.setQueryDefaults(['functions'], { staleTime: 0 })
  return { ...utils, rerender: () => utils.rerender(provider) }
}

const DEEP_LINK =
  '/questionnaire/system/1002/FY2026_Q1/identity/imperial-identity-verification'

// The dashboard reads its aggregates and progress counts through the query
// cache under the default stale time, and both are derived from answers. A
// write here that does not invalidate leaves a user who saves and returns
// within the minute reading their old score out of cache, which is the bug
// the cache was introduced to fix.
describe('score writes invalidate the cached reads', () => {
  it('on a saved answer', async () => {
    const user = userEvent.setup()
    axios.get.mockImplementation((url: string) => {
      if (url.includes('/questions'))
        return Promise.resolve({ data: { data: QUESTIONS } })
      if (url.includes('/options'))
        return Promise.resolve({ data: { data: OPTIONS_7006 } })
      return Promise.resolve({ data: { data: [] } })
    })
    axios.post.mockResolvedValue({ data: { data: {} } })

    const { queryClient } = renderAt(DEEP_LINK)
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries')

    await user.click(await screen.findByLabelText(/baseline/i))
    await user.click(screen.getByText(/^Next question/i))

    await waitFor(() => expect(saveScorePosts()).toHaveLength(1))
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.scores.all,
      })
    )
  })
})

beforeEach(() => {
  jest.clearAllMocks()
  setMockCtx(makeCtx())
  axios.get.mockReset()
  axios.post.mockReset()
  axios.put.mockReset()
  // clearAllMocks wipes .mockResolvedValue defaults set at declaration
  // time, so re-establish per-test.
  saveDraftMock.mockResolvedValue(true)
  clearDraftMock.mockResolvedValue(undefined)
  loadDraftMock.mockResolvedValue(null)
  hasDeclinedDraftMock.mockResolvedValue(false)
})

// ---------------------------------------------------------------------------
// 1. Scores 403 (auth-handled) still commits the questions batch
// ---------------------------------------------------------------------------

test('scores fetch 403 (auth-handled) still commits questions and opens the target function', async () => {
  // The interceptor tags handled errors with __authHandled; the notify util's
  // isAuthHandled() checks for that exact prop.
  const authError = Object.assign(new Error('forbidden'), {
    __authHandled: true,
  })
  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root)) return Promise.reject(authError)
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })

  renderAt(DEEP_LINK)

  // The [questionId] effect's fetchOptions call is the observable that
  // proves the batch committed - it only fires after setQuestionId ran.
  await waitFor(() =>
    expect(
      axios.get.mock.calls.some(
        (c: unknown[]) =>
          typeof c[0] === 'string' &&
          (c[0] as string).includes('functions/7006/options')
      )
    ).toBe(true)
  )
  // Sidebar/URL committed together with the content; not stuck loading. The
  // header carries a persistent completion progressbar, so "not loading" means
  // that bar is the only progressbar left - the loading spinner is gone.
  await waitFor(() => {
    const bars = screen.getAllByRole('progressbar')
    expect(bars).toHaveLength(1)
    expect(bars[0]).toHaveAccessibleName(/overall questionnaire completion/i)
  })
  // Auth-handled path is silent - no "try again" toast fires.
  expect(
    notifyMock.mock.calls.some(
      (c) => typeof c[0] === 'string' && /try again/i.test(c[0])
    )
  ).toBe(false)
})

// ---------------------------------------------------------------------------
// 2. Read-only sessions evict the current-question draft; in-flight save
//    from before the flip cannot resurrect it (isCurrent returns false).
// ---------------------------------------------------------------------------

test('read-only session evicts the current-question draft on mount', async () => {
  // Past-deadline datacall makes the session read-only for a non-admin role.
  const pastDeadline = '2001-01-01T00:00:00Z'
  setMockCtx(
    makeCtx({
      userInfo: {
        userid: 'u-1',
        email: 'x@x',
        fullname: 'ISSO',
        role: 'ISSO',
      } as userData,
      latestDeadline: pastDeadline,
      selectedDatacall: {
        datacallid: 5,
        datacall: 'FY2026 Q1',
        datecreated: '',
        deadline: pastDeadline,
      },
      datacalls: [
        {
          datacallid: 5,
          datacall: 'FY2026 Q1',
          datecreated: '',
          deadline: pastDeadline,
        },
      ],
    })
  )

  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root))
      return Promise.resolve({ data: { data: [] } })
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })

  renderAt(DEEP_LINK)

  // fetchOptions in the read-only branch bumps saveGenRef and evicts. The
  // eviction is the observable; the paired saveGenRef++ at the same
  // callsite (QuestionnairePage.tsx around the fetchOptions read-only
  // branch) is what disarms any in-flight save from before the flip -
  // its captured currentGen no longer matches, so its isCurrent()
  // returns false and the localStorage write is skipped. That mechanism
  // is unit-tested end-to-end in draftStore.test.ts.
  await waitFor(() =>
    expect(clearDraftMock).toHaveBeenCalledWith('u-1', 1002, 7006, 5)
  )
  // No draft ever loaded in a read-only session either.
  expect(loadDraftMock).not.toHaveBeenCalled()
})

// ---------------------------------------------------------------------------
// 2c. Time-spent view pings (#368): every session emits one 'events/view' per
//     opened question with the DB questionid. The payload carries no readonly
//     flag - editor-vs-viewer is decided server-side from role + deadline.
// ---------------------------------------------------------------------------

const viewPings = () =>
  axios.post.mock.calls.filter((c: unknown[]) => c[0] === apiPaths.events.view)

// The store declines rather than deletes, but the no-edits clear fires
// whenever on-screen values match the server's - exactly what a declined load
// leaves behind. Without the guard, opening the question deletes the entry.
test('does not clear a draft the store declined to read', async () => {
  loadDraftMock.mockResolvedValue(null)
  hasDeclinedDraftMock.mockResolvedValue(true)

  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root))
      return Promise.resolve({ data: { data: [] } })
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })

  renderAt(DEEP_LINK)

  // Let the debounce effect run its no-edits branch, where the clear happened.
  await waitFor(() => expect(loadDraftMock).toHaveBeenCalled())
  await waitFor(() => expect(hasDeclinedDraftMock).toHaveBeenCalled())
  await waitFor(() => expect(viewPings()).toHaveLength(1))
  expect(clearDraftMock).not.toHaveBeenCalled()
})

// The other decline path: unreachable key store, so the version is valid and a
// version comparison would report false and let the clear below delete it.
test('does not clear a draft the store kept when the key was unreachable', async () => {
  loadDraftMock.mockResolvedValue(null)
  hasDeclinedDraftMock.mockResolvedValue(true)

  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root))
      return Promise.resolve({ data: { data: [] } })
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })

  renderAt(DEEP_LINK)

  await waitFor(() => expect(hasDeclinedDraftMock).toHaveBeenCalled())
  await waitFor(() => expect(viewPings()).toHaveLength(1))
  expect(clearDraftMock).not.toHaveBeenCalled()
  // Asked for the question actually on screen, not a stale one.
  expect(hasDeclinedDraftMock).toHaveBeenCalledWith('u-1', 1002, 7006, 5)
})

test('clears a draft-free question as before, when nothing was declined', async () => {
  loadDraftMock.mockResolvedValue(null)
  hasDeclinedDraftMock.mockResolvedValue(false)

  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root))
      return Promise.resolve({ data: { data: [] } })
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })

  renderAt(DEEP_LINK)

  // Counterpart: the pre-existing cleanup must survive the guard.
  await waitFor(() =>
    expect(clearDraftMock).toHaveBeenCalledWith('u-1', 1002, 7006, 5)
  )
})

test('records an events/view ping with the DB questionid when a question opens', async () => {
  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root))
      return Promise.resolve({ data: { data: [] } })
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })

  renderAt(DEEP_LINK)

  // The opened function is 7006 (Imperial Identity Verification), whose DB
  // questionid is 900 - the payload must carry the questionid, not the
  // functionid, and the system + data call from context. No readonly flag: the
  // server derives editor-vs-viewer.
  await waitFor(() => expect(viewPings()).toHaveLength(1))
  expect(viewPings()[0][1]).toEqual({
    fismasystemid: 1002,
    datacallid: 5,
    questionid: 900,
  })
})

test('records an events/view ping in a read-only session too', async () => {
  const pastDeadline = '2001-01-01T00:00:00Z'
  setMockCtx(
    makeCtx({
      userInfo: {
        userid: 'u-1',
        email: 'x@x',
        fullname: 'ISSO',
        role: 'ISSO',
      } as userData,
      latestDeadline: pastDeadline,
      selectedDatacall: {
        datacallid: 5,
        datacall: 'FY2026 Q1',
        datecreated: '',
        deadline: pastDeadline,
      },
      datacalls: [
        {
          datacallid: 5,
          datacall: 'FY2026 Q1',
          datecreated: '',
          deadline: pastDeadline,
        },
      ],
    })
  )

  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root))
      return Promise.resolve({ data: { data: [] } })
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })

  renderAt(DEEP_LINK)

  // Read-only viewers are captured too (#368) - the ping still fires; whether
  // it counts as viewer time is decided server-side, so the body is identical.
  await waitFor(() => expect(viewPings()).toHaveLength(1))
  expect(viewPings()[0][1]).toEqual({
    fismasystemid: 1002,
    datacallid: 5,
    questionid: 900,
  })
})

// ---------------------------------------------------------------------------
// 3. Out-of-band scores refresh re-seeds the answer
// ---------------------------------------------------------------------------

// A tiny deferred-promise helper for tests that need to hold /scores in
// flight while other work progresses.
function createDeferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

const answeredBaseline = {
  functionoptionid: 100,
  scoreid: 5001,
  notes: '',
  fismasystemid: 1002,
  datacallid: 5,
  last_edited_at: '2026-06-01T00:00:00Z',
  last_edited_by: 'u-1',
}

// ---------------------------------------------------------------------------
// 1b. Datacall-switch trigger (same effect path as system-switch above)
// ---------------------------------------------------------------------------

test('scores 403 (auth-handled) on a datacall switch also commits the questions batch', async () => {
  // The fetchData effect handles both a system change and a datacall change
  // (its deps include selectedDatacall, latestDataCallId, datacalls). We
  // exercise the datacall-switch path here to confirm the auth-handled
  // fall-through at the same call site covers both triggers.
  const authError = Object.assign(new Error('forbidden'), {
    __authHandled: true,
  })
  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root)) return Promise.reject(authError)
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })

  const { rerender } = renderAt(DEEP_LINK)
  await waitFor(() =>
    expect(
      axios.get.mock.calls.some(
        (c: unknown[]) =>
          typeof c[0] === 'string' &&
          (c[0] as string).includes('functions/7006/options')
      )
    ).toBe(true)
  )

  // Swap to a different datacall. selectedDatacall and datacalls both change
  // identity; that trips the fetchData deps and the effect re-runs.
  const firstBatchCount = axios.get.mock.calls.filter(
    (c: unknown[]) =>
      typeof c[0] === 'string' &&
      (c[0] as string).startsWith(`${apiPaths.scores.root}?datacallid=`)
  ).length
  await act(async () => {
    setMockCtx(
      makeCtx({
        selectedDatacall: {
          datacallid: 5,
          datacall: 'FY2026 Q1',
          datecreated: '',
          deadline: '2099-12-31T23:59:59Z',
        },
        datacalls: [
          {
            datacallid: 5,
            datacall: 'FY2026 Q1',
            datecreated: '',
            deadline: '2099-12-31T23:59:59Z',
          },
        ],
      })
    )
    rerender()
  })
  await waitFor(() => {
    const secondBatchCount = axios.get.mock.calls.filter(
      (c: unknown[]) =>
        typeof c[0] === 'string' &&
        (c[0] as string).startsWith(`${apiPaths.scores.root}?datacallid=`)
    ).length
    expect(secondBatchCount).toBeGreaterThan(firstBatchCount)
  })
  // Second batch's fetchOptions also fires - the target function is opened
  // again after the datacall switch's 403 fall-through.
  const optionsCallCount = axios.get.mock.calls.filter(
    (c: unknown[]) =>
      typeof c[0] === 'string' &&
      (c[0] as string).includes('functions/7006/options')
  ).length
  expect(optionsCallCount).toBeGreaterThanOrEqual(1)
  // Auth-handled path stays silent across both triggers.
  expect(
    notifyMock.mock.calls.some(
      (c) => typeof c[0] === 'string' && /try again/i.test(c[0])
    )
  ).toBe(false)
})

// ---------------------------------------------------------------------------
// 2b. Editable -> read-only flip disarms an in-flight autosave (isCurrent
//     returns false after the paired saveGenRef++ in fetchOptions).
// ---------------------------------------------------------------------------

test('editable to read-only flip disarms an in-flight autosave', async () => {
  jest.useFakeTimers()
  const user = userEvent.setup({
    advanceTimers: (ms) => jest.advanceTimersByTime(ms),
  })
  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root))
      return Promise.resolve({ data: { data: [] } })
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })

  const { rerender } = renderAt(DEEP_LINK)
  // Flush the initial fetch chain (fake timers don't fire microtasks).
  await act(async () => {})
  const notes = (await screen.findByLabelText(
    /supporting evidence/i
  )) as HTMLTextAreaElement

  // Typing schedules a saveDraft on the debounce timer.
  await user.type(notes, 'unsaved draft')
  await act(async () => {
    jest.advanceTimersByTime(1500)
  })
  await act(async () => {})

  expect(saveDraftMock).toHaveBeenCalled()
  // The 6th arg is the isCurrent callback captured at save time.
  const isCurrent = saveDraftMock.mock.calls[0][5] as () => boolean
  expect(isCurrent()).toBe(true)

  // Flip to read-only via a past-deadline datacall + non-admin role.
  await act(async () => {
    setMockCtx(
      makeCtx({
        userInfo: {
          userid: 'u-1',
          email: 'x@x',
          fullname: 'ISSO',
          role: 'ISSO',
        } as userData,
        latestDeadline: '2001-01-01T00:00:00Z',
        selectedDatacall: {
          datacallid: 5,
          datacall: 'FY2026 Q1',
          datecreated: '',
          deadline: '2001-01-01T00:00:00Z',
        },
        datacalls: [
          {
            datacallid: 5,
            datacall: 'FY2026 Q1',
            datecreated: '',
            deadline: '2001-01-01T00:00:00Z',
          },
        ],
      })
    )
    rerender()
  })
  await act(async () => {
    jest.runOnlyPendingTimers()
  })
  await act(async () => {})

  // fetchOptions' read-only branch bumps saveGenRef and evicts the draft.
  expect(clearDraftMock).toHaveBeenCalled()
  // The in-flight save's captured isCurrent now returns false: the paired
  // saveGenRef++ made currentGen stale, so a resolving encrypt-then-write
  // path would short-circuit before touching localStorage.
  expect(isCurrent()).toBe(false)

  jest.useRealTimers()
})

// ---------------------------------------------------------------------------
// 3a. Out-of-band scores refresh re-seeds an idle question's answer
//     (the L901 [questionScores, questionId] effect).
// ---------------------------------------------------------------------------

test('out-of-band scores refresh re-seeds the answer after save-and-back', async () => {
  const user = userEvent.setup()
  const scoresGate = createDeferred<{ data: { data: unknown[] } }>()
  let scoresCallCount = 0
  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root)) {
      scoresCallCount++
      if (scoresCallCount === 1) return Promise.resolve({ data: { data: [] } })
      // Second call = fetchQuestionScores fired by saveResponse. Hold it
      // so the user can navigate back before it resolves.
      return scoresGate.promise
    }
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })
  axios.post.mockResolvedValue({ data: { data: {} } })

  renderAt(DEEP_LINK)

  // Q1 renders unanswered.
  const baseline = (await screen.findByLabelText(
    /baseline/i
  )) as HTMLInputElement
  await waitFor(() => expect(baseline.checked).toBe(false))

  // Answer Q1, click Next -> POST fires, fetchQuestionScores GET goes in
  // flight (held by scoresGate) and questionId moves to Q2.
  await user.click(baseline)
  await user.click(screen.getByText(/^Next question/i))
  await waitFor(() => expect(saveScorePosts()).toHaveLength(1))

  // Back to Q1. fetchOptions runs with an empty scores ref (the second
  // /scores call is still pending), so Q1 briefly shows unanswered.
  await user.click(screen.getByText(/Previous/i))
  const backBaseline = (await screen.findByLabelText(
    /baseline/i
  )) as HTMLInputElement
  await waitFor(() => expect(backBaseline.checked).toBe(false))

  // Now resolve the deferred /scores with the answer. The L901 re-seed
  // effect fires with a matching questionId and updated questionScores.
  await act(async () => {
    scoresGate.resolve({ data: { data: [answeredBaseline] } })
  })
  await waitFor(() => {
    const el = screen.getByLabelText(/baseline/i) as HTMLInputElement
    expect(el.checked).toBe(true)
  })
  // No duplicate POST - re-seed picked up the existing scoreid.
  expect(saveScorePosts()).toHaveLength(1)
})

// ---------------------------------------------------------------------------
// 3b. Same out-of-band refresh must NOT overwrite an unsaved in-progress edit.
// ---------------------------------------------------------------------------

test('out-of-band scores refresh does not overwrite an unsaved in-progress edit', async () => {
  // Uses the same save+back scenario as 3a but the user picks a different
  // option after returning to Q1. When the deferred scores GET (from the
  // background fetchQuestionScores) resolves with Baseline as the saved
  // answer, the L901 effect's shouldReseedAnswer must see the unsaved
  // Advanced pick and skip the reseed. That path is what keeps a user's
  // in-progress change from silently reverting to the last-saved state.
  const user = userEvent.setup()
  const scoresGate = createDeferred<{ data: { data: unknown[] } }>()
  let scoresCallCount = 0
  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root)) {
      scoresCallCount++
      if (scoresCallCount === 1) return Promise.resolve({ data: { data: [] } })
      return scoresGate.promise
    }
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })
  axios.post.mockResolvedValue({ data: { data: {} } })

  renderAt(DEEP_LINK)

  // Save Baseline on Q1, click Next -> fetchQuestionScores in flight.
  const baseline = (await screen.findByLabelText(
    /baseline/i
  )) as HTMLInputElement
  await user.click(baseline)
  await user.click(screen.getByText(/^Next question/i))
  await waitFor(() => expect(saveScorePosts()).toHaveLength(1))

  // Back to Q1 - fetchOptions seeds from an empty ref so Q1 shows
  // unanswered, and initQuestionChoice is now -1.
  await user.click(screen.getByText(/Previous/i))
  await waitFor(() => {
    const el = screen.getByLabelText(/baseline/i) as HTMLInputElement
    expect(el.checked).toBe(false)
  })

  // User makes an in-progress edit: pick Advanced. This is the state
  // the re-seed guard must protect.
  const advanced = (await screen.findByLabelText(
    /advanced/i
  )) as HTMLInputElement
  await user.click(advanced)
  await waitFor(() => expect(advanced.checked).toBe(true))

  // Now the deferred scores GET resolves with the previously-saved
  // Baseline. shouldReseedAnswer sees the unsaved Advanced pick and
  // returns false; the effect does NOT overwrite state.
  await act(async () => {
    scoresGate.resolve({ data: { data: [answeredBaseline] } })
  })
  // Give the [questionScores,questionId] effect a chance to run.
  await new Promise((r) => setTimeout(r, 50))

  const advancedAfter = screen.getByLabelText(/advanced/i) as HTMLInputElement
  expect(advancedAfter.checked).toBe(true)
  const baselineAfter = screen.getByLabelText(/baseline/i) as HTMLInputElement
  expect(baselineAfter.checked).toBe(false)
})

test('the questionId effect reads live scores via ref and seeds the answer at mount', async () => {
  // #481 replaced questionScores-in-deps with a stable ref so the effect
  // runs exactly once per questionId and always reads the freshest scores
  // map. Concrete observable: when /scores returns Q1 answered on mount,
  // the [questionId] effect's fetchOptions must mark the option checked
  // and NOT re-run itself after questionScores state updates. That in
  // turn keeps the debounce effect from racing a clearDraft against a
  // re-seeded initial value (the original #481 failure mode).
  const answeredScore = {
    functionoptionid: 100,
    scoreid: 5001,
    notes: 'prior context',
    fismasystemid: 1002,
    datacallid: 5,
    last_edited_at: '2026-06-01T00:00:00Z',
    last_edited_by: 'u-1',
  }
  axios.get.mockImplementation((url: string) => {
    if (url.includes('/questions'))
      return Promise.resolve({ data: { data: QUESTIONS } })
    if (url.startsWith(apiPaths.scores.root))
      return Promise.resolve({ data: { data: [answeredScore] } })
    if (url.includes('/options'))
      return Promise.resolve({ data: { data: OPTIONS_7006 } })
    return Promise.resolve({ data: { data: [] } })
  })

  renderAt(DEEP_LINK)

  // Options render with the saved answer marked - the ref-based seed
  // fired with the up-to-date scores map.
  await waitFor(() => expect(screen.getByText('Baseline')).toBeInTheDocument())
  const baseline = screen.getByLabelText(/baseline/i) as HTMLInputElement
  await waitFor(() => expect(baseline.checked).toBe(true))
  const advanced = screen.getByLabelText(/advanced/i) as HTMLInputElement
  expect(advanced.checked).toBe(false)

  // fetchOptions fired exactly once for the target function - the ref
  // avoided the second effect run that questionScores-in-deps caused.
  const optionsCalls = axios.get.mock.calls.filter(
    (c: unknown[]) =>
      typeof c[0] === 'string' &&
      (c[0] as string).includes('functions/7006/options')
  )
  expect(optionsCalls).toHaveLength(1)

  // No POST fired - the saved answer was seeded from GET, not written
  // back as a fresh score.
  expect(saveScorePosts()).toHaveLength(0)
})

// ---------------------------------------------------------------------------
// 4. ZTMF Insights justification-field wiring (#527/#529).
//    - The insights layer (panel, option badges, suggestion) is gated on the
//      SYSTEM's OpDiv (opdivs.insights_enabled), not the viewed call's name:
//      an enabled OpDiv keeps its insights inside the unified HHS-named cycle
//      (the FY2026 regression), and a disabled OpDiv never sees the layer.
//    - The review-aware JustificationField renders regardless of OpDiv.
//    - A carried-forward prior response blocks submission until reviewed, and
//      the initial insights lookup blocks submission until it settles.
//    - A question with no justification context keeps the plain notes field.
// ---------------------------------------------------------------------------

const PRIOR_RESPONSE = 'MFA is enforced through Okta policies.'

const JUSTIFICATION_QUESTION = {
  questionid: 900,
  question: 'How does the system authenticate users?',
  notesprompt: 'Explain the authentication mechanisms.',
  pillar: { pillar: 'Identity' },
  function: {
    functionid: 7006,
    function: 'Imperial Identity Verification',
    description: 'Authenticate users.',
    datacenterenvironment: 'Imperial-Fleet',
  },
}

const JUSTIFICATION_OPTIONS = [
  { functionoptionid: 100, description: 'Baseline', score: 1 },
  { functionoptionid: 101, description: 'Advanced', score: 2 },
]

// Carried forward from the prior data call: no edit event for the current call
// (last_edited_at null) and its notes match the insight's last_score_notes, so
// it is treated as context requiring an explicit review, not a submitted answer.
const CARRY_FORWARD_SCORE = {
  scoreid: 5001,
  fismasystemid: 1002,
  notes: PRIOR_RESPONSE,
  functionoptionid: 100,
  datacallid: 5,
  last_edited_at: null,
  last_edited_by: null,
}

const INSIGHT_ROW = {
  fismasystemid: 1002,
  questionid: 900,
  synced_at: '2026-07-14T00:00:00Z',
  payload: {
    suggested_score: 1,
    suggested_label: 'Baseline',
    cfacts_auth_methods: 'IDM-Okta',
    last_score: 1,
    last_score_notes: PRIOR_RESPONSE,
    // A prior cycle, distinct from the FY2026 Q1 / FY25 ZTM calls under test, so
    // the carried-forward response is offered as last year's context.
    last_datacall: 'FY2025 Q1',
    // FIPS data is a federal-wide concept; must render for both CMS and HHS.
    fips_impact_level: 'Low',
    fips_ceiling: 2,
  },
}

const HHS_ZTM = {
  datacallid: 6,
  datacall: 'FY25 ZTM',
  datecreated: '',
  deadline: '2099-12-31T23:59:59Z',
}

const HHS_DEEP_LINK =
  '/questionnaire/system/1002/FY25_ZTM/identity/imperial-identity-verification'

// SSD-EX (opdiv_id 9) belongs to the insights-enabled OpDiv; 2 is a disabled
// OpDiv for the negative case.
const OPDIV_ROWS = [
  {
    opdiv_id: 9,
    code: 'CMS',
    name: 'Centers for Medicare & Medicaid Services',
    is_parent: false,
    active: true,
    system_delegate_enabled: false,
    insights_enabled: true,
  },
  {
    opdiv_id: 2,
    code: 'ACF',
    name: 'Administration for Children and Families',
    is_parent: false,
    active: true,
    system_delegate_enabled: false,
    insights_enabled: false,
  },
]

describe('QuestionnairePage justification integration', () => {
  type InsightsResponse = { data: { data: unknown[] } }

  // These integration tests wait for the full questionnaire to load before
  // asserting the insights gate. CI runners can exceed RTL's 1s default while
  // rendering that page, even though every mocked request resolves immediately.
  beforeAll(() => {
    rtlConfigure({ asyncUtilTimeout: 4000 })
  })
  afterAll(() => {
    rtlConfigure({ asyncUtilTimeout: 1000 })
  })

  // This block is the insights-enabled variant: SSD-EX's OpDiv (9) carries
  // insights_enabled, so the layer is expected on unless a test says otherwise.
  const insightsCtx = (overrides: Record<string, unknown> = {}) =>
    makeCtx({ opdivs: OPDIV_ROWS, ...overrides })

  function installMocks({
    insightRows = [INSIGHT_ROW] as unknown[],
    insightsResponse,
    options = JUSTIFICATION_OPTIONS,
  }: {
    insightRows?: unknown[]
    insightsResponse?: Promise<InsightsResponse>
    options?: unknown[]
  } = {}) {
    axios.get.mockImplementation((url: string) => {
      if (url === apiPaths.insights) {
        return (
          insightsResponse ?? Promise.resolve({ data: { data: insightRows } })
        )
      }
      if (url.includes('/questions'))
        return Promise.resolve({ data: { data: [JUSTIFICATION_QUESTION] } })
      if (url.startsWith(apiPaths.scores.root))
        return Promise.resolve({ data: { data: [CARRY_FORWARD_SCORE] } })
      if (url.includes('/options'))
        return Promise.resolve({ data: { data: options } })
      return Promise.resolve({ data: { data: [] } })
    })
    axios.post.mockResolvedValue({ data: {} })
    axios.put.mockResolvedValue({ data: {} })
  }

  it('keeps the insights layer on an HHS-named call for an insights-enabled OpDiv, and persists an accepted prior response', async () => {
    installMocks()
    setMockCtx(
      insightsCtx({
        latestDataCallId: 6,
        latestDatacall: 'FY25 ZTM',
        selectedDatacall: HHS_ZTM,
        datacalls: [HHS_ZTM],
      })
    )

    renderAt(HHS_DEEP_LINK)

    // The JustificationField appears (there is a prior response to review)...
    const response = await screen.findByRole('textbox', {
      name: 'Current response',
    })
    expect(await screen.findByText('Review required')).toBeInTheDocument()
    // ...but the pending review empties the on-screen value and blocks submit.
    expect(response).toHaveValue('')

    // The FIPS baseline is a federal-wide concept and must appear for HHS too.
    expect(await screen.findByText('Low baseline')).toBeInTheDocument()

    // The insights layer follows the system's OpDiv, not the call name: an
    // insights-enabled OpDiv keeps its panel inside the HHS-named cycle (the
    // FY2026 single-call regression this gate change fixes).
    expect(await screen.findByText('ZTMF Insights panel')).toBeInTheDocument()
    expect(
      (await screen.findAllByText('ZTMF Insights option badge')).length
    ).toBeGreaterThan(0)
    expect(
      await screen.findByText('Suggested justification')
    ).toBeInTheDocument()

    const complete = screen.getByRole('button', { name: 'Complete' })
    expect(complete).toBeDisabled()

    // Accepting the required review must land even though the text equals
    // the seeded prior response - via the confirm endpoint, since the old
    // identical-body answer PUT was silently discarded by the backend's
    // no-op guard. Insert alone performs no write (like the
    // insights-suggestion card's Insert); the resolved review lands on the
    // next navigation, so the two adjacent Insert buttons behave alike.
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Insert previous ISSO response into current response',
      })
    )
    expect(response).toHaveValue(PRIOR_RESPONSE)
    expect(complete).toBeEnabled()
    expect(axios.put).not.toHaveBeenCalled()

    fireEvent.click(complete)

    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(apiPaths.scores.confirm(5001))
    )
    // The unchanged answer body must NOT be re-PUT - that path re-stamps
    // nothing server-side and would clear notes_is_ai_summary on a real
    // change-detection miss.
    expect(axios.put).not.toHaveBeenCalledWith(
      apiPaths.scores.detail(5001),
      expect.anything()
    )
  })

  it('shows the insights panel, option badges, and suggestion for a CMS data call', async () => {
    installMocks()
    setMockCtx(insightsCtx())

    renderAt(DEEP_LINK)

    expect(await screen.findByText('ZTMF Insights panel')).toBeInTheDocument()
    expect(
      (await screen.findAllByText('ZTMF Insights option badge')).length
    ).toBeGreaterThan(0)
    expect(
      await screen.findByText('Suggested justification')
    ).toBeInTheDocument()
    expect(
      await screen.findByText("Last year's response - FY2025 Q1")
    ).toBeInTheDocument()
  })

  it('hides the insights layer when the system belongs to an insights-disabled OpDiv', async () => {
    installMocks()
    setMockCtx(
      insightsCtx({
        opdivs: [{ ...OPDIV_ROWS[0], insights_enabled: false }, OPDIV_ROWS[1]],
        fismaSystems: [{ ...SSD_EX, fips: 'Low', hva: false }],
      })
    )

    renderAt(DEEP_LINK)

    // The justification review context still renders...
    expect(await screen.findByText('Review required')).toBeInTheDocument()
    // ...and the federal-wide FIPS baseline stays, from the system record.
    expect(await screen.findByText('Low baseline')).toBeInTheDocument()
    // ...but every insights surface is suppressed, regardless of call name.
    expect(screen.queryByText('ZTMF Insights panel')).not.toBeInTheDocument()
    expect(
      screen.queryByText('ZTMF Insights option badge')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('Suggested justification')
    ).not.toBeInTheDocument()
  })

  it('keeps the gate closed and submission blocked until the OpDiv lookup settles', async () => {
    installMocks()
    setMockCtx(insightsCtx({ opdivs: [], opdivsLoaded: false }))

    renderAt(DEEP_LINK)

    // Insights rows resolved instantly, but the OpDiv capability list has
    // not - the gate stays closed and the page still reads as pending, so
    // the panel cannot pop in after the user has already advanced.
    const complete = await screen.findByRole('button', { name: 'Complete' })
    expect(
      await screen.findByText('Checking for prior responses...')
    ).toBeInTheDocument()
    expect(complete).toBeDisabled()
    expect(screen.queryByText('ZTMF Insights panel')).not.toBeInTheDocument()

    await act(async () => {
      setMockCtx(insightsCtx({ opdivsLoaded: true }))
    })

    expect(await screen.findByText('ZTMF Insights panel')).toBeInTheDocument()
    expect(
      screen.queryByText('Checking for prior responses...')
    ).not.toBeInTheDocument()
  })

  it('blocks submission until the initial insights lookup settles', async () => {
    let resolveInsights: ((value: InsightsResponse) => void) | null = null
    const insightsResponse = new Promise<InsightsResponse>((resolve) => {
      resolveInsights = resolve
    })
    installMocks({ insightsResponse })
    setMockCtx(insightsCtx())

    renderAt(DEEP_LINK)

    const complete = await screen.findByRole('button', { name: 'Complete' })
    expect(
      await screen.findByText('Checking for prior responses...')
    ).toBeInTheDocument()
    expect(complete).toBeDisabled()

    await act(async () => {
      resolveInsights?.({ data: { data: [INSIGHT_ROW] } })
    })

    expect(await screen.findByText('Review required')).toBeInTheDocument()
    expect(
      screen.queryByText('Checking for prior responses...')
    ).not.toBeInTheDocument()
    // Still blocked: the carried-forward response now requires review.
    expect(complete).toBeDisabled()
  })

  describe('FIPS baseline from the system record (#764)', () => {
    // A system in the insights-disabled OpDiv (ACF), which the API never sends
    // Insights rows for, so the baseline can only come from the record.
    const FOUR_OPTIONS = [
      { functionoptionid: 100, description: 'Traditional', score: 1 },
      { functionoptionid: 101, description: 'Initial', score: 2 },
      { functionoptionid: 102, description: 'Advanced', score: 3 },
      { functionoptionid: 103, description: 'Optimal', score: 4 },
    ]
    const renderSystem = (record: {
      fips: string | null
      hva: boolean | null
    }) => {
      installMocks({ insightRows: [], options: FOUR_OPTIONS })
      setMockCtx(
        insightsCtx({ fismaSystems: [{ ...SSD_EX, opdiv_id: 2, ...record }] })
      )
      renderAt(DEEP_LINK)
    }

    it.each([
      ['Low', 2],
      ['Moderate', 1],
    ])(
      'shows the strip and markers for a %s system with no Insights payload',
      async (fips, aboveCount) => {
        renderSystem({ fips, hva: false })
        expect(
          await screen.findByText(`FIPS ${fips.toUpperCase()}`)
        ).toBeInTheDocument()
        expect(await screen.findByText(`${fips} baseline`)).toBeInTheDocument()
        expect(
          screen.getAllByText(`(above the ${fips} baseline)`, { exact: false })
        ).toHaveLength(aboveCount)
        expect(
          screen.queryByText('ZTMF Insights panel')
        ).not.toBeInTheDocument()
      }
    )

    it('holds the strip and the markers until insights load, then shows both', async () => {
      let resolveInsights: ((value: InsightsResponse) => void) | null = null
      const insightsResponse = new Promise<InsightsResponse>((resolve) => {
        resolveInsights = resolve
      })
      installMocks({ insightsResponse })
      setMockCtx(
        insightsCtx({ fismaSystems: [{ ...SSD_EX, fips: 'Low', hva: false }] })
      )
      renderAt(DEEP_LINK)

      expect(
        await screen.findByText('Checking for prior responses...')
      ).toBeInTheDocument()
      expect(screen.queryByText(/baseline/i)).not.toBeInTheDocument()

      await act(async () => {
        resolveInsights?.({ data: { data: [INSIGHT_ROW] } })
      })

      expect(await screen.findByText('ZTMF Insights panel')).toBeInTheDocument()
      expect(screen.getByText('FIPS LOW')).toBeInTheDocument()
      expect(screen.getByText('Low baseline')).toBeInTheDocument()
    })

    it('ignores a payload FIPS for an OpDiv with Insights turned off', async () => {
      installMocks({ options: FOUR_OPTIONS })
      setMockCtx(insightsCtx({ fismaSystems: [{ ...SSD_EX, opdiv_id: 2 }] }))
      renderAt(DEEP_LINK)
      expect(await screen.findByText('Traditional')).toBeInTheDocument()
      expect(screen.queryByText(/baseline/i)).not.toBeInTheDocument()
    })

    it.each([
      ['High', { fips: 'High', hva: false }],
      ['an HVA', { fips: 'Low', hva: true }],
      ['no FIPS', { fips: null, hva: false }],
      ['an unknown HVA', { fips: 'Low', hva: null }],
    ])('shows no baseline for %s', async (_label, record) => {
      renderSystem(record)
      expect(await screen.findByText('Traditional')).toBeInTheDocument()
      expect(screen.queryByText(/baseline/i)).not.toBeInTheDocument()
    })
  })

  it('keeps the plain four-row notes field when the question has no justification context', async () => {
    installMocks({ insightRows: [] })
    setMockCtx(insightsCtx())

    renderAt(DEEP_LINK)

    expect(
      await screen.findByText('Explain the authentication mechanisms.')
    ).toBeInTheDocument()
    const response = screen.getByRole('textbox', {
      name: /supporting evidence/i,
    })
    expect(response).toHaveAttribute('rows', '4')
    expect(
      screen.queryByRole('textbox', { name: 'Current response' })
    ).not.toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Carried-forward confirmation: badge, inline Confirm, the #413
// browse-is-write-free guard, and the Complete summary.
// ---------------------------------------------------------------------------

describe('carried-forward confirmation', () => {
  // CI runners execute this suite ~3x slower than a dev machine, and these
  // tests each begin by awaiting a full page load - RTL's default 1s
  // findBy/waitFor timeout flaked there while the question was still
  // loading. Raise the async ceiling for this block only; passing tests are
  // unaffected (they resolve as soon as the DOM settles).
  beforeAll(() => {
    rtlConfigure({ asyncUtilTimeout: 4000 })
    jest.setTimeout(15000)
  })
  afterAll(() => {
    rtlConfigure({ asyncUtilTimeout: 1000 })
    jest.setTimeout(5000)
  })

  const OPTIONS_7001 = [
    { functionoptionid: 200, description: 'Baseline', score: 1 },
    { functionoptionid: 201, description: 'Advanced', score: 2 },
  ]

  // A row copied by the FY2026 rollover: status not_started, no edit event.
  const carried7006 = (status: 'not_started' | 'done' = 'not_started') => ({
    scoreid: 6001,
    fismasystemid: 1002,
    notes: 'carried justification',
    functionoptionid: 100,
    datacallid: 5,
    status,
    functionoption: {
      functionoptionid: 100,
      functionid: 7006,
      score: 1,
      optionname: 'Baseline',
      description: 'Baseline',
    },
    last_edited_at: null,
    last_edited_by: null,
  })

  const done7001 = () => ({
    scoreid: 6002,
    fismasystemid: 1002,
    notes: 'answered this cycle',
    functionoptionid: 200,
    datacallid: 5,
    status: 'done',
    functionoption: {
      functionoptionid: 200,
      functionid: 7001,
      score: 1,
      optionname: 'Baseline',
      description: 'Baseline',
    },
  })

  const doneOutsideQuestionnaire = () => ({
    ...done7001(),
    scoreid: 6999,
    functionoptionid: 999,
    functionoption: {
      functionoptionid: 999,
      functionid: 7999,
      score: 1,
      optionname: 'Baseline',
      description: 'No longer applicable',
    },
  })

  const DEVICES_LINK =
    '/questionnaire/system/1002/FY2026_Q1/devices/imperial-device-management'

  // The guidance sentence, asserted by exact text so a copy change has to be
  // deliberate.
  const HELPER_COPY =
    'Review the carried-forward answer and confirm it, or write a new justification, before continuing.'

  // A past-deadline cycle. OWNER stays writable past the deadline, so this
  // isolates the closed-call gate from the read-only one. Before FY26, closed
  // calls have nothing to confirm.
  const closedCallCtx = (fiscal_year = 2025) => {
    const deadline = '2001-01-01T00:00:00Z'
    const call = {
      datacallid: 5,
      datacall: 'FY2026 Q1',
      datecreated: '',
      deadline,
      fiscal_year,
    }
    return {
      latestDeadline: deadline,
      selectedDatacall: call,
      datacalls: [call],
    }
  }

  // Serves a mutable scores list and, like the real backend, flips the
  // targeted row to done when the confirm endpoint is hit - so the refetch
  // after a confirm returns the confirmed row instead of resurrecting the
  // original fixture. Insights/OpDiv rows default to empty (the non-CMS
  // variant); pass them to exercise the prior-response card.
  function installScoreMocks(
    scores: Array<{ scoreid: number }>,
    { insightRows = [] as unknown[] }: { insightRows?: unknown[] } = {}
  ) {
    let rows = scores
    axios.get.mockImplementation((url: string) => {
      if (url === apiPaths.insights)
        return Promise.resolve({ data: { data: insightRows } })
      if (url.includes('/questions'))
        return Promise.resolve({ data: { data: QUESTIONS } })
      const withHistory = rows.find(
        (row) => url === apiPaths.scores.revisions(row.scoreid)
      )
      if (withHistory)
        return Promise.resolve({
          data: {
            data: {
              scoreid: withHistory.scoreid,
              fismasystemid: 1002,
              datacallid: 5,
              head: {
                revisionid: 91,
                revision_no: 2,
                kind: 'update',
                undoable: true,
              },
              revisions: [],
            },
          },
        })
      if (url.startsWith(apiPaths.scores.root))
        return Promise.resolve({ data: { data: rows } })
      if (url.includes('functions/7006/options'))
        return Promise.resolve({ data: { data: OPTIONS_7006 } })
      if (url.includes('functions/7001/options'))
        return Promise.resolve({ data: { data: OPTIONS_7001 } })
      return Promise.resolve({ data: { data: [] } })
    })
    axios.post.mockImplementation((url: string) => {
      // Undo restores the row's previous side, which for a carried-forward
      // answer means notes and status both go back.
      const undone = rows.find(
        (row) => url === apiPaths.scores.undo(row.scoreid)
      )
      if (undone) {
        rows = rows.map((row) =>
          row.scoreid === undone.scoreid
            ? { ...row, status: 'not_started', notes: 'carried justification' }
            : row
        )
      }
      return Promise.resolve({ data: { data: {} } })
    })
    axios.put.mockImplementation((url: string) => {
      const confirmedRow = rows.find(
        (row) => url === apiPaths.scores.confirm(row.scoreid)
      )
      if (confirmedRow) {
        rows = rows.map((row) =>
          row.scoreid === confirmedRow.scoreid
            ? { ...row, status: 'done' }
            : row
        )
      }
      return Promise.resolve({ data: { data: {} } })
    })
  }

  // Overlays the history route with a full head row, swapped for `after` once
  // the undo POST is sent, so a test can watch the server retire the button.
  function serveHistory(
    scoreid: number,
    {
      after = {},
      undo,
    }: { after?: Record<string, unknown>; undo?: () => Promise<unknown> } = {}
  ) {
    const head = {
      revisionid: 91,
      scoreid,
      revision_no: 2,
      kind: 'update',
      createdat: '2026-09-18T14:02:11Z',
      actor: { userid: 'u-1', name: 'Isso User', email: '', role: 'ISSO' },
      prev: { optionname: 'Baseline', notes: 'carried justification' },
      new: { optionname: 'Baseline', notes: 'edited this cycle' },
      undoable: true,
    }
    let undone = false
    const baseGet = axios.get.getMockImplementation()!
    const basePost = axios.post.getMockImplementation()!
    axios.get.mockImplementation((url: string) => {
      if (url !== apiPaths.scores.revisions(scoreid)) return baseGet(url)
      const current = undone ? { ...head, ...after } : head
      return Promise.resolve({
        data: {
          data: {
            scoreid,
            fismasystemid: 1002,
            datacallid: 5,
            head: current,
            revisions: [current],
          },
        },
      })
    })
    axios.post.mockImplementation((url: string, ...rest: unknown[]) => {
      if (url !== apiPaths.scores.undo(scoreid)) return basePost(url, ...rest)
      undone = true
      return undo ? undo() : basePost(url, ...rest)
    })
  }

  // Same reason as the save path above: a confirm changes the answer's status,
  // which the dashboard's progress count is derived from.
  it('invalidates the cached score reads on a confirm', async () => {
    installScoreMocks([carried7006()])

    const { queryClient } = renderAt(DEEP_LINK)
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries')

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    )

    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(apiPaths.scores.confirm(6001))
    )
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: queryKeys.scores.all,
      })
    )
  })

  it('badges an unconfirmed carried-forward answer in the question view and sidebar, and confirms it with one dedicated PUT', async () => {
    installScoreMocks([carried7006()])

    renderAt(DEEP_LINK)

    // Question-view badge (role="status" so the flip below is announced).
    const badge = await screen.findByText('Carried forward - not yet confirmed')
    expect(badge).toBeInTheDocument()
    // Sidebar marker for the same fact, on the carried question only.
    expect(screen.getAllByText('Not yet confirmed')).toHaveLength(1)
    expect(screen.getByText('0 of 2')).toBeInTheDocument()
    expect(screen.getByText('0 of 1 answered')).toBeInTheDocument()

    // The explicit act: exactly one confirm PUT, no answer PUT/POST.
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    )
    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(apiPaths.scores.confirm(6001))
    )
    expect(axios.put).toHaveBeenCalledTimes(1)
    expect(saveScorePosts()).toHaveLength(0)

    // Feedback is the badge swapping to its confirmed state.
    expect(
      await screen.findByText('Updated this data call')
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Carried forward - not yet confirmed')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    ).not.toBeInTheDocument()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    expect(screen.getByText('1 of 1 answered')).toBeInTheDocument()
  })

  it('marks cached score queries stale after a confirm, so dashboards refetch', async () => {
    installScoreMocks([carried7006()])
    const { queryClient } = renderAt(DEEP_LINK)
    const aggregateKey = queryKeys.scores.aggregateByDatacall(1)
    queryClient.setQueryData(aggregateKey, [])

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    )
    await waitFor(() =>
      expect(queryClient.getQueryState(aggregateKey)?.isInvalidated).toBe(true)
    )
  })

  it('marks cached score queries stale after a saved answer, so dashboards refetch', async () => {
    installScoreMocks([])
    const { queryClient } = renderAt(DEEP_LINK)
    const aggregateKey = queryKeys.scores.aggregateByDatacall(1)
    queryClient.setQueryData(aggregateKey, [])

    fireEvent.click(await screen.findByLabelText(/baseline/i))
    fireEvent.click(screen.getByText(/^Next question/i))
    await waitFor(() => expect(saveScorePosts()).toHaveLength(1))
    await waitFor(() =>
      expect(queryClient.getQueryState(aggregateKey)?.isInvalidated).toBe(true)
    )
  })

  it('excludes score rows outside the current questionnaire from the top progress count', async () => {
    installScoreMocks([done7001(), doneOutsideQuestionnaire()])

    renderAt(DEVICES_LINK)

    expect(await screen.findByText('1 of 2')).toBeInTheDocument()
    expect(screen.queryByText('2 of 2')).not.toBeInTheDocument()
  })

  it('keeps Next write-free on an untouched carried-forward question (#413)', async () => {
    installScoreMocks([carried7006()])

    renderAt(DEEP_LINK)

    await screen.findByText('Carried forward - not yet confirmed')
    fireEvent.click(screen.getByRole('button', { name: /Next/ }))

    // Navigation happened (the next question's options load)...
    await waitFor(() =>
      expect(
        axios.get.mock.calls.some(
          (c: unknown[]) =>
            typeof c[0] === 'string' &&
            (c[0] as string).includes('functions/7001/options')
        )
      ).toBe(true)
    )
    // ...and no write of any kind was issued.
    expect(axios.put).not.toHaveBeenCalled()
    expect(saveScorePosts()).toHaveLength(0)
  })

  it('yields the Confirm button and its guidance to the edit path the moment the question is dirty', async () => {
    installScoreMocks([carried7006()])

    renderAt(DEEP_LINK)

    await screen.findByRole('button', {
      name: 'Confirm this answer is still accurate',
    })
    expect(screen.getByText(HELPER_COPY)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: /Advanced/ }))

    expect(
      screen.queryByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    ).not.toBeInTheDocument()
    // The guidance retires with the button: once the user is editing, telling
    // them to write a new justification describes what they are already doing.
    expect(screen.queryByText(HELPER_COPY)).not.toBeInTheDocument()
    // The badge still shows - the row is still unconfirmed until saved.
    expect(
      screen.getByText('Carried forward - not yet confirmed')
    ).toBeInTheDocument()
  })

  it('keeps a resolved prior-response review resolved while the radio changes', async () => {
    // The review context reads the SAVED row's status, not the selected
    // radio's; keyed on the radio, each click reset the review and the box
    // re-blanked on returning to the saved option (ztmf-misc#392).
    installScoreMocks([carried7006()], {
      insightRows: [
        {
          fismasystemid: 1002,
          questionid: 900,
          synced_at: '2026-07-14T00:00:00Z',
          payload: {
            last_score_notes: 'carried justification',
            last_datacall: 'FY2025 Q1',
          },
        },
      ],
    })

    renderAt(DEEP_LINK)

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Insert previous ISSO response into current response',
      })
    )
    const box = screen.getByRole('textbox', { name: 'Current response' })
    await waitFor(() => expect(box).toHaveValue('carried justification'))

    fireEvent.click(screen.getByLabelText(/advanced/i))
    fireEvent.click(screen.getByLabelText(/baseline/i))

    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Current response' })
      ).toHaveValue('carried justification')
    )
    expect(
      screen.queryByRole('button', {
        name: 'Insert previous ISSO response into current response',
      })
    ).not.toBeInTheDocument()
  })

  it('saves a resolved prior-response review on Next and does not ask for it again on return', async () => {
    // Pins the review's whole round trip: Insert marks it as an unsaved
    // action, Next lands it through the confirm endpoint and clears that
    // mark, the next question decides its own review, and coming back reads
    // the confirmed row instead of re-arming the old one.
    installScoreMocks([carried7006(), done7001()], {
      insightRows: [
        {
          fismasystemid: 1002,
          questionid: 900,
          synced_at: '2026-07-14T00:00:00Z',
          payload: {
            last_score_notes: 'carried justification',
            last_datacall: 'FY2025 Q1',
          },
        },
      ],
    })

    renderAt(DEEP_LINK)

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Insert previous ISSO response into current response',
      })
    )
    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Current response' })
      ).toHaveValue('carried justification')
    )

    fireEvent.click(screen.getByRole('button', { name: 'Next question >' }))

    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(apiPaths.scores.confirm(6001))
    )
    expect(
      await screen.findByDisplayValue('answered this cycle')
    ).toBeInTheDocument()

    fireEvent.click(screen.getByText(/Previous/i))

    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Current response' })
      ).toHaveValue('carried justification')
    )
    // The card stays, but with nothing left to insert.
    expect(
      screen.getByRole('button', {
        name: 'Insert previous ISSO response into current response',
      })
    ).toBeDisabled()
    expect(screen.queryByText('Review required')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Next question >' })
    ).toBeEnabled()
    // One confirm, for the review; returning wrote nothing.
    expect(axios.put).toHaveBeenCalledTimes(1)
  })

  it('keeps the guidance off a resolved prior-response card, where the button returns', async () => {
    // Pins !currentPriorResponse: a resolved review unblocks the button, so
    // that term is the only thing keeping the strip quiet on insights
    // questions, where the card owns the explanation.
    installScoreMocks([carried7006()], {
      insightRows: [
        {
          fismasystemid: 1002,
          questionid: 900,
          synced_at: '2026-07-14T00:00:00Z',
          payload: {
            last_score_notes: 'carried justification',
            last_datacall: 'FY2025 Q1',
          },
        },
      ],
    })

    renderAt(DEEP_LINK)

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Insert previous ISSO response into current response',
      })
    )

    // The review is resolved, so the Confirm button is offered...
    expect(
      await screen.findByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    ).toBeInTheDocument()
    // ...but the card owns the explanation on this variant.
    expect(screen.queryByText(HELPER_COPY)).not.toBeInTheDocument()
  })

  it('returns an HHS answer to its unconfirmed presentation on undo, carried text in the box', async () => {
    // The non-insights counterpart of the re-arm test below: with no prior
    // response there is no review to re-arm, so an unconfirmed answer shows
    // its carried text in the box, the helper copy and Confirm. Undo must land
    // there too, not on the CMS blank-box presentation.
    const edited = { ...carried7006('done'), notes: 'edited this cycle' }
    installScoreMocks([edited])

    renderAt(DEEP_LINK)

    expect(
      await screen.findByText('Updated this data call')
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: /supporting evidence/i })
      ).toHaveValue('edited this cycle')
    )

    const undoButton = await screen.findByRole('button', {
      name: 'Undo last change',
    })
    undoButton.focus()
    fireEvent.click(undoButton)

    expect(
      await screen.findByText('Carried forward - not yet confirmed')
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    ).toBeInTheDocument()
    expect(screen.getByText(HELPER_COPY)).toBeInTheDocument()
    // The focused button unmounted; focus lands on View history, not <body>.
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute(
        'id',
        'view-answer-history'
      )
    )
    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: /supporting evidence/i })
      ).toHaveValue('carried justification')
    )
    expect(
      screen.queryByRole('button', {
        name: 'Insert previous ISSO response into current response',
      })
    ).not.toBeInTheDocument()
  })

  it('re-arms the prior-response review when an undo returns the row to not_started', async () => {
    // The blank-box + "Insert into response" presentation is gated on
    // scores.status === 'not_started', so undo returning a row to that state
    // has to put the question back into it. The review initializer
    // short-circuits on an unchanged contextId, which is why status is part of
    // that context - without it the presentation would only reappear after
    // navigating away and back, and the same answer would look different
    // depending on how you arrived at it (ztmf-misc#392).
    installScoreMocks([carried7006('done')], {
      insightRows: [
        {
          fismasystemid: 1002,
          questionid: 900,
          synced_at: '2026-07-14T00:00:00Z',
          payload: {
            last_score_notes: 'carried justification',
            last_datacall: 'FY2025 Q1',
          },
        },
      ],
    })

    renderAt(DEEP_LINK)

    // Answered this cycle: the review is resolved, so the box is the ordinary
    // editor holding the saved justification.
    expect(
      await screen.findByText('Updated this data call')
    ).toBeInTheDocument()
    // With a prior response the editor is labelled 'Current response'; the
    // card holds the previous one alongside it.
    const box = screen.getByRole('textbox', { name: 'Current response' })
    await waitFor(() => expect(box).toHaveValue('carried justification'))

    fireEvent.click(
      await screen.findByRole('button', { name: 'Undo last change' })
    )

    // Back to an unconfirmed carried-forward answer, presented exactly as one:
    // the box is blanked pending review, so the previous text is reached
    // through the card's insert affordance rather than sitting in the editor.
    expect(
      await screen.findByText('Carried forward - not yet confirmed')
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Current response' })
      ).toHaveValue('')
    )
    expect(
      screen.getByRole('button', {
        name: 'Insert previous ISSO response into current response',
      })
    ).toBeInTheDocument()
  })

  it('re-arms the prior-response review when an undo restores only the justification', async () => {
    // The undo's re-seed and the review initializer run in the same commit, so
    // without initNotes in the context id the initializer reads the edited
    // notes and never re-runs once the carried text is back.
    const edited = { ...carried7006('done'), notes: 'edited this cycle' }
    installScoreMocks([edited], {
      insightRows: [
        {
          fismasystemid: 1002,
          questionid: 900,
          synced_at: '2026-07-14T00:00:00Z',
          payload: {
            last_score_notes: 'carried justification',
            last_datacall: 'FY2025 Q1',
          },
        },
      ],
    })

    renderAt(DEEP_LINK)

    const box = await screen.findByRole('textbox', { name: 'Current response' })
    await waitFor(() => expect(box).toHaveValue('edited this cycle'))

    fireEvent.click(
      await screen.findByRole('button', { name: 'Undo last change' })
    )

    expect(
      await screen.findByText('Carried forward - not yet confirmed')
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Current response' })
      ).toHaveValue('')
    )
    expect(
      screen.getByRole('button', {
        name: 'Insert previous ISSO response into current response',
      })
    ).toBeInTheDocument()
  })

  it('drops the Undo button and keeps focus off <body> when an undo is refused past the deadline', async () => {
    // The interceptor toasts the 403 and tags it handled; the refetch is what
    // lets the server's call-closed reason take the stale button away.
    const edited = { ...carried7006('done'), notes: 'edited this cycle' }
    installScoreMocks([edited])
    serveHistory(edited.scoreid, {
      after: { undoable: false, reason: 'This data call is closed.' },
      undo: () => Promise.reject({ __authHandled: true }),
    })

    renderAt(DEEP_LINK)

    const undoButton = await screen.findByRole('button', {
      name: 'Undo last change',
    })
    undoButton.focus()
    fireEvent.click(undoButton)

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Undo last change' })
      ).not.toBeInTheDocument()
    )
    expect(document.activeElement).toHaveAttribute('id', 'view-answer-history')
  })

  it('does not warn about an undo conflict once the user has moved to another question', async () => {
    const edited = { ...carried7006('done'), notes: 'edited this cycle' }
    installScoreMocks([edited])
    let reject: (reason: unknown) => void = () => {}
    serveHistory(edited.scoreid, {
      undo: () => new Promise((_resolve, rej) => (reject = rej)),
    })

    const { queryClient } = renderAt(DEEP_LINK)

    fireEvent.click(
      await screen.findByRole('button', { name: 'Undo last change' })
    )
    await waitFor(() =>
      expect(
        axios.post.mock.calls.some(
          ([url]: [string]) => url === apiPaths.scores.undo(edited.scoreid)
        )
      ).toBe(true)
    )
    fireEvent.click(screen.getByText(/^Next question/i))
    // Moved on means the next question has loaded. Rejecting earlier races
    // its load: while the old answer is still on screen its history query is
    // observed, so the invalidation below refetches at once and never reads
    // as invalidated.
    expect(
      await screen.findByText('Question for Imperial Device Management')
    ).toBeInTheDocument()
    await act(async () => {
      reject({
        isAxiosError: true,
        response: { status: 409, data: { code: 'REVISION_CONFLICT' } },
      })
    })

    // Its stale head is dropped, to be refetched on return.
    await waitFor(() =>
      expect(
        queryClient.getQueryState(queryKeys.scores.revisions(edited.scoreid))
          ?.isInvalidated
      ).toBe(true)
    )
    expect(
      notifyMock.mock.calls.some(([message]) =>
        String(message).startsWith('Someone else changed this answer')
      )
    ).toBe(false)
  })

  it('drops an undo conflict that arrives while the next question is still loading', async () => {
    const edited = { ...carried7006('done'), notes: 'edited this cycle' }
    installScoreMocks([edited])
    let reject: (reason: unknown) => void = () => {}
    serveHistory(edited.scoreid, {
      undo: () => new Promise((_resolve, rej) => (reject = rej)),
    })
    // Hold the next question's options so it stays mid-load while the undo
    // is rejected. Once the conflict is sent, the server's row carries the
    // other writer's notes, so the conflict's reread brings changed answers
    // into the page mid-load.
    const optionsGate = createDeferred<{ data: { data: unknown[] } }>()
    let conflicted = false
    const baseGet = axios.get.getMockImplementation()!
    axios.get.mockImplementation((url: string) => {
      if (url.includes('functions/7001/options')) return optionsGate.promise
      if (conflicted && url.startsWith(`${apiPaths.scores.root}?`))
        return Promise.resolve({
          data: { data: [{ ...edited, notes: 'written by someone else' }] },
        })
      return baseGet(url)
    })
    const scoreReads = () =>
      axios.get.mock.calls.filter(
        (c: unknown[]) =>
          typeof c[0] === 'string' &&
          (c[0] as string).startsWith(`${apiPaths.scores.root}?`)
      ).length

    renderAt(DEEP_LINK)

    fireEvent.click(
      await screen.findByRole('button', { name: 'Undo last change' })
    )
    await waitFor(() =>
      expect(
        axios.post.mock.calls.some(
          ([url]: [string]) => url === apiPaths.scores.undo(edited.scoreid)
        )
      ).toBe(true)
    )
    fireEvent.click(screen.getByText(/^Next question/i))
    await waitFor(() =>
      expect(
        axios.get.mock.calls.some(
          (c: unknown[]) =>
            typeof c[0] === 'string' &&
            (c[0] as string).includes('functions/7001/options')
        )
      ).toBe(true)
    )
    expect(
      screen.queryByText('Question for Imperial Device Management')
    ).not.toBeInTheDocument()

    const readsBefore = scoreReads()
    conflicted = true
    await act(async () => {
      reject({
        isAxiosError: true,
        response: { status: 409, data: { code: 'REVISION_CONFLICT' } },
      })
    })
    // The conflict still rereads the answers for this cycle, and that read
    // lands while the next question is loading.
    await waitFor(() => expect(scoreReads()).toBeGreaterThan(readsBefore))

    await act(async () => {
      optionsGate.resolve({ data: { data: OPTIONS_7001 } })
    })
    expect(
      await screen.findByText('Question for Imperial Device Management')
    ).toBeInTheDocument()
    await waitFor(() => {
      const bars = screen.getAllByRole('progressbar')
      expect(bars).toHaveLength(1)
      expect(bars[0]).toHaveAccessibleName(/overall questionnaire completion/i)
    })

    // The next question has no saved answer, and the undone question's
    // answer and notes are not carried onto it.
    expect(
      (screen.getByLabelText(/baseline/i) as HTMLInputElement).checked
    ).toBe(false)
    expect(
      (screen.getByLabelText(/advanced/i) as HTMLInputElement).checked
    ).toBe(false)
    expect(screen.getByLabelText(/supporting evidence/i)).toHaveValue('')

    // No warning about a question no longer on screen, and nothing written.
    expect(
      notifyMock.mock.calls.some(([message]) =>
        String(message).startsWith('Someone else changed this answer')
      )
    ).toBe(false)
    expect(
      notifyMock.mock.calls.some(([, variant]) => variant === 'error')
    ).toBe(false)
    expect(saveScorePosts()).toHaveLength(0)
    expect(axios.put).not.toHaveBeenCalled()
    expect(
      saveDraftMock.mock.calls.some(([, , questionId]) => questionId === 7001)
    ).toBe(false)
  })

  it('keeps focus inside the drawer after an undo from it', async () => {
    const edited = { ...carried7006('done'), notes: 'edited this cycle' }
    installScoreMocks([edited])
    serveHistory(edited.scoreid, {
      after: { kind: 'undo', undoable: false },
    })

    renderAt(DEEP_LINK)

    fireEvent.click(await screen.findByRole('button', { name: 'View history' }))
    const drawer = await screen.findByRole('dialog', { name: 'Answer history' })
    const undoButton = await within(drawer).findByRole('button', {
      name: 'Undo last change',
    })
    undoButton.focus()
    fireEvent.click(undoButton)

    await waitFor(() =>
      expect(
        within(drawer).queryByRole('button', { name: 'Undo last change' })
      ).not.toBeInTheDocument()
    )
    await waitFor(() => expect(document.activeElement).toBe(drawer))
  })

  it('returns focus to View history when the drawer closes while an undo from it is in flight', async () => {
    const edited = { ...carried7006('done'), notes: 'edited this cycle' }
    installScoreMocks([edited])
    let resolve: (value: unknown) => void = () => {}
    serveHistory(edited.scoreid, {
      after: { kind: 'undo', undoable: false },
      undo: () => new Promise((res) => (resolve = res)),
    })

    renderAt(DEEP_LINK)

    fireEvent.click(await screen.findByRole('button', { name: 'View history' }))
    const drawer = await screen.findByRole('dialog', { name: 'Answer history' })
    fireEvent.click(
      await within(drawer).findByRole('button', { name: 'Undo last change' })
    )
    await waitFor(() =>
      expect(
        axios.post.mock.calls.some(
          ([url]: [string]) => url === apiPaths.scores.undo(edited.scoreid)
        )
      ).toBe(true)
    )
    fireEvent.keyDown(drawer, { key: 'Escape' })
    await act(async () => {
      resolve({ data: { data: {} } })
    })

    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute(
        'id',
        'view-answer-history'
      )
    )
  })

  it('offers an admin Undo in the drawer on a closed call, but not in the strip', async () => {
    // OWNER keeps write access past the deadline, and the server's admin
    // bypass marks the head undoable.
    const edited = { ...carried7006('done'), notes: 'edited this cycle' }
    installScoreMocks([edited])
    serveHistory(edited.scoreid)
    setMockCtx(makeCtx(closedCallCtx()))

    renderAt(DEEP_LINK)

    // Checked before opening: the modal drawer aria-hides the page behind it.
    const viewHistory = await screen.findByRole('button', {
      name: 'View history',
    })
    expect(
      screen.queryByRole('button', { name: 'Undo last change' })
    ).not.toBeInTheDocument()
    fireEvent.click(viewHistory)
    const drawer = await screen.findByRole('dialog', { name: 'Answer history' })
    expect(
      await within(drawer).findByRole('button', { name: 'Undo last change' })
    ).toBeInTheDocument()
  })

  it('shows the badge but no Confirm button to a read-only admin', async () => {
    installScoreMocks([carried7006()])
    setMockCtx(
      makeCtx({
        userInfo: {
          userid: 'u-2',
          email: 'auditor@hhs.gov',
          fullname: 'Read Only',
          role: 'HHS_READONLY_ADMIN',
        } as userData,
      })
    )

    renderAt(DEEP_LINK)

    expect(
      await screen.findByText('Carried forward - not yet confirmed')
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    ).not.toBeInTheDocument()
    // No action to take, so no instruction to take it.
    expect(screen.queryByText(HELPER_COPY)).not.toBeInTheDocument()
  })

  it('states what makes the carried answer count, and describes the Confirm button with it', async () => {
    installScoreMocks([carried7006()])

    renderAt(DEEP_LINK)

    expect(await screen.findByText(HELPER_COPY)).toBeInTheDocument()
    // The reason is announced with the action, not as a second live region.
    expect(
      screen.getByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    ).toHaveAccessibleDescription(HELPER_COPY)

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    )

    // Confirmed: the instruction retires with the button.
    expect(
      await screen.findByText('Updated this data call')
    ).toBeInTheDocument()
    expect(screen.queryByText(HELPER_COPY)).not.toBeInTheDocument()
  })

  it('leaves the guidance to the prior-response card when one is shown', async () => {
    // The insights variant blanks the field and explains itself through the
    // card's own review message; a second sentence here would duplicate it.
    installScoreMocks([carried7006()], {
      insightRows: [
        {
          fismasystemid: 1002,
          questionid: 900,
          synced_at: '2026-07-14T00:00:00Z',
          payload: {
            last_score_notes: 'carried justification',
            last_datacall: 'FY2025 Q1',
          },
        },
      ],
    })

    renderAt(DEEP_LINK)

    expect(
      await screen.findByText(
        'Review the previous response and insert it, or dismiss it and write a new justification, to continue.'
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(HELPER_COPY)).not.toBeInTheDocument()
  })

  it('renders no carried-forward treatment on a closed call before FY26', async () => {
    installScoreMocks([carried7006()])
    setMockCtx(makeCtx(closedCallCtx()))

    renderAt(DEEP_LINK)

    // The saved answer is on screen, so a badge would be too.
    await waitFor(() =>
      expect(
        screen
          .getAllByRole('radio')
          .some((r) => (r as HTMLInputElement).checked)
      ).toBe(true)
    )
    expect(
      screen.queryByText('Carried forward - not yet confirmed')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    ).not.toBeInTheDocument()
  })

  it('lets an admin confirm on a closed FY26 call', async () => {
    installScoreMocks([carried7006()])
    setMockCtx(
      makeCtx({
        ...closedCallCtx(2026),
        userInfo: {
          userid: 'u-3',
          email: 'opdiv.admin@hhs.gov',
          fullname: 'OpDiv Admin',
          role: 'OPDIV_ADMIN',
        } as userData,
      })
    )

    renderAt(DEEP_LINK)

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    )
    expect(
      await screen.findByText('Updated this data call')
    ).toBeInTheDocument()
  })

  it('summarizes what is left when an admin completes a closed FY26 call', async () => {
    installScoreMocks([carried7006()])
    setMockCtx(makeCtx(closedCallCtx(2026)))

    renderAt(DEVICES_LINK)

    fireEvent.click(await screen.findByRole('button', { name: 'Complete' }))
    expect(
      await screen.findByText('Carried forward - needs confirmation (1)')
    ).toBeInTheDocument()
  })

  it('leaves a closed FY26 call unchanged for an ISSO', async () => {
    installScoreMocks([carried7006()])
    setMockCtx(
      makeCtx({
        ...closedCallCtx(2026),
        userInfo: {
          userid: 'u-4',
          email: 'isso@hhs.gov',
          fullname: 'Isso',
          role: 'ISSO',
          assignedfismasystems: [1002],
        } as unknown as userData,
      })
    )

    renderAt(DEEP_LINK)

    expect(
      await screen.findByText(
        /This datacall has closed|This datacall is closed/i
      )
    ).toBeInTheDocument()
    await screen.findByRole('button', { name: /Next/ })
    expect(
      screen.queryByText('Carried forward - not yet confirmed')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', {
        name: 'Confirm this answer is still accurate',
      })
    ).not.toBeInTheDocument()
  })

  it('explains what Complete does on the last question, and describes the button with it', async () => {
    // ISSOs read "Complete" as "submit the whole questionnaire" and asked
    // whether the last question can be saved on its own at all.
    installScoreMocks([carried7006()])

    renderAt(DEVICES_LINK)

    const complete = await screen.findByRole('button', { name: 'Complete' })
    // A hint, not standing text: nothing is drawn on the page until asked for.
    // (The sr-only copy backing aria-describedby is in the DOM but not
    // rendered, which is why this asserts on the tooltip and not on the text.)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    // It describes the action rather than renaming it.
    expect(complete).toHaveAccessibleName('Complete')
    expect(complete).toHaveAccessibleDescription(COMPLETE_HINT_MSG)

    await userEvent.hover(complete)

    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      COMPLETE_HINT_MSG
    )
    // The Tooltip's own wiring lands on the span wrapper CmsButton forces (it
    // cannot hold a ref). aria-label there would be prohibited - a roleless
    // element must not be named - so describeChild has to stay on.
    expect(complete.parentElement).not.toHaveAttribute('aria-label')

    await userEvent.unhover(complete)
    await waitFor(() =>
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    )

    // Keyboard users reach it too: the hint is not hover-only. MUI opens on
    // focus only when the last input was a key, and it tracks that in
    // module-level state (@mui/utils useIsFocusVisible) that any earlier
    // mousedown in this file latches off - so model the real sequence, keydown
    // then focus, rather than focusing alone.
    fireEvent.keyDown(document.body, { key: 'Tab' })
    act(() => complete.focus())

    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      COMPLETE_HINT_MSG
    )
  })

  it('explains what Next does on a question that is not last', async () => {
    installScoreMocks([carried7006()])

    // 7006 (Identity) is the first of the two questions, so the button is Next.
    renderAt(DEEP_LINK)

    const next = await screen.findByRole('button', { name: /Next/ })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(next).toHaveAccessibleDescription(NEXT_HINT_MSG)

    await userEvent.hover(next)

    expect(await screen.findByRole('tooltip')).toHaveTextContent(NEXT_HINT_MSG)
    // The two variants must not bleed into each other: Next makes no promise
    // about a summary, which only Complete produces.
    expect(screen.queryByText(COMPLETE_HINT_MSG)).not.toBeInTheDocument()
  })

  it('keeps the Next hint on a closed call, where Next still saves', async () => {
    // Deliberately asymmetric with Complete below: the closed-call wrap-around
    // only affects the last question, so Next's wording stays true. OWNER stays
    // writable past the deadline, isolating the open-call gate from read-only.
    installScoreMocks([carried7006()])
    setMockCtx(makeCtx(closedCallCtx()))

    renderAt(DEEP_LINK)

    const next = await screen.findByRole('button', { name: /Next/ })
    expect(next).toHaveAccessibleDescription(NEXT_HINT_MSG)
  })

  it('shows no navigation hint in a read-only session, which never saves', async () => {
    installScoreMocks([carried7006()])
    setMockCtx(
      makeCtx({
        userInfo: {
          userid: 'u-2',
          email: 'auditor@hhs.gov',
          fullname: 'Read Only',
          role: 'HHS_READONLY_ADMIN',
        } as userData,
      })
    )

    renderAt(DEEP_LINK)

    const next = await screen.findByRole('button', { name: /Next/ })
    await userEvent.hover(next)

    expect(next).toHaveAccessibleDescription('')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    // Suppressed means suppressed: no stray name on the wrapper either.
    expect(next.parentElement).not.toHaveAttribute('aria-label')
  })

  it('omits the Complete explanation on a closed call, where it would misstate the behavior', async () => {
    // A past-deadline call keeps the old wrap-around to question 1 rather than
    // saving and summarizing, so the sentence must not appear.
    installScoreMocks([carried7006()])
    setMockCtx(makeCtx(closedCallCtx()))

    renderAt(DEVICES_LINK)

    const complete = await screen.findByRole('button', { name: 'Complete' })
    await userEvent.hover(complete)

    expect(screen.queryByText(COMPLETE_HINT_MSG)).not.toBeInTheDocument()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('Complete summarizes unconfirmed and unanswered questions with working jump links', async () => {
    // Devices (7001) is the last question; it has no row at all. Identity
    // (7006) carries an unconfirmed answer.
    installScoreMocks([carried7006()])

    renderAt(DEVICES_LINK)

    const complete = await screen.findByRole('button', { name: 'Complete' })
    fireEvent.click(complete)

    // The summary reads a freshly-awaited scores fetch, then opens.
    expect(await screen.findByText('Before you finish')).toBeInTheDocument()
    expect(
      screen.getByText('0 of 2 answers counted as updated for this data call.')
    ).toBeInTheDocument()
    expect(
      screen.getByText('Carried forward - needs confirmation (1)')
    ).toBeInTheDocument()
    expect(screen.getByText('Unanswered (1)')).toBeInTheDocument()

    // No loop back to question 1: Complete opened the summary instead of
    // silently navigating.
    expect(
      axios.get.mock.calls.some(
        (c: unknown[]) =>
          typeof c[0] === 'string' &&
          (c[0] as string).includes('functions/7006/options')
      )
    ).toBe(false)

    // The jump link navigates to the listed question.
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Identity - Imperial Identity Verification',
      })
    )
    await waitFor(() =>
      expect(
        axios.get.mock.calls.some(
          (c: unknown[]) =>
            typeof c[0] === 'string' &&
            (c[0] as string).includes('functions/7006/options')
        )
      ).toBe(true)
    )
    expect(screen.queryByText('Before you finish')).not.toBeInTheDocument()
  })

  it('Complete shows the success state and stops looping when everything is updated', async () => {
    installScoreMocks([carried7006('done'), done7001()])

    renderAt(DEVICES_LINK)

    const complete = await screen.findByRole('button', { name: 'Complete' })
    fireEvent.click(complete)

    expect(
      await screen.findByText('Questionnaire complete')
    ).toBeInTheDocument()
    expect(
      screen.getByText('2 of 2 answers counted as updated for this data call.')
    ).toBeInTheDocument()
    // No writes fired: everything was already done, and Complete must not
    // manufacture one.
    expect(axios.put).not.toHaveBeenCalled()
    expect(saveScorePosts()).toHaveLength(0)
    // And no silent wrap-around to the first question.
    expect(
      axios.get.mock.calls.some(
        (c: unknown[]) =>
          typeof c[0] === 'string' &&
          (c[0] as string).includes('functions/7006/options')
      )
    ).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// 5. Reads served from the cache, and reloads that land on the same question.
// ---------------------------------------------------------------------------

const OPTIONS_7001_CACHED = [
  { functionoptionid: 200, description: 'Managed', score: 1 },
  { functionoptionid: 201, description: 'Unmanaged', score: 2 },
]

// The questionnaire's own read of its answers, not a history or undo call.
const scoreListCalls = () =>
  axios.get.mock.calls.filter(
    (c: unknown[]) =>
      typeof c[0] === 'string' &&
      (c[0] as string).startsWith(`${apiPaths.scores.root}?`)
  )

const optionsCallsFor = (functionId: number) =>
  axios.get.mock.calls.filter(
    (c: unknown[]) =>
      typeof c[0] === 'string' &&
      (c[0] as string).includes(`functions/${functionId}/options`)
  )

// With the question loaded, the persistent completion bar is the only
// progressbar left on the page.
const expectSpinnerCleared = async () =>
  waitFor(() => {
    const bars = screen.getAllByRole('progressbar')
    expect(bars).toHaveLength(1)
    expect(bars[0]).toHaveAccessibleName(/overall questionnaire completion/i)
  })

describe('answer options served from the cache', () => {
  it('shows a revisited question with its options and saved answer without fetching its options again', async () => {
    const user = userEvent.setup()
    axios.get.mockImplementation((url: string) => {
      if (url.includes('/questions'))
        return Promise.resolve({ data: { data: QUESTIONS } })
      if (url.startsWith(apiPaths.scores.root))
        return Promise.resolve({ data: { data: [answeredBaseline] } })
      if (url.includes('functions/7006/options'))
        return Promise.resolve({ data: { data: OPTIONS_7006 } })
      if (url.includes('functions/7001/options'))
        return Promise.resolve({ data: { data: OPTIONS_7001_CACHED } })
      return Promise.resolve({ data: { data: [] } })
    })
    axios.post.mockResolvedValue({ data: { data: {} } })

    // Same harness as renderAt, minus the zero stale time on options, so the
    // revisit reads them the way production does.
    const router = createMemoryRouter(
      [{ path: AppRoutes.QUESTIONNAIRE, element: <QuestionnairePage /> }],
      { initialEntries: [DEEP_LINK] }
    )
    renderWithQueryClient(<RouterProvider router={router} />)

    await waitFor(() =>
      expect(
        (screen.getByLabelText(/baseline/i) as HTMLInputElement).checked
      ).toBe(true)
    )
    expect(optionsCallsFor(7006)).toHaveLength(1)

    await user.click(screen.getByText(/^Next question/i))
    expect(
      await screen.findByText('Question for Imperial Device Management')
    ).toBeInTheDocument()
    expect(screen.getByLabelText(/^managed/i)).toBeInTheDocument()

    await user.click(screen.getByText(/Previous/i))
    expect(
      await screen.findByText('Question for Imperial Identity Verification')
    ).toBeInTheDocument()

    // Both options render, the saved one checked, from the cached entry.
    await waitFor(() =>
      expect(
        (screen.getByLabelText(/baseline/i) as HTMLInputElement).checked
      ).toBe(true)
    )
    expect(
      (screen.getByLabelText(/advanced/i) as HTMLInputElement).checked
    ).toBe(false)
    expect(screen.queryByLabelText(/^managed/i)).not.toBeInTheDocument()
    await expectSpinnerCleared()
    expect(optionsCallsFor(7006)).toHaveLength(1)
    expect(optionsCallsFor(7001)).toHaveLength(1)
    // An untouched answer is not written back on either step.
    expect(saveScorePosts()).toHaveLength(0)
  })
})

describe('a reload that lands on the same question', () => {
  it('shows the answer another tab saved in between, without saving anything itself', async () => {
    let scoreRows: unknown[] = [answeredBaseline]
    let questionRows = QUESTIONS
    axios.get.mockImplementation((url: string) => {
      if (url.includes('/questions'))
        return Promise.resolve({ data: { data: questionRows } })
      if (url.startsWith(apiPaths.scores.root))
        return Promise.resolve({ data: { data: scoreRows } })
      if (url.includes('/options'))
        return Promise.resolve({ data: { data: OPTIONS_7006 } })
      return Promise.resolve({ data: { data: [] } })
    })

    const { queryClient } = renderAt(DEEP_LINK)
    await waitFor(() =>
      expect(
        (screen.getByLabelText(/baseline/i) as HTMLInputElement).checked
      ).toBe(true)
    )
    await expectSpinnerCleared()
    await waitFor(() => expect(viewPings()).toHaveLength(1))

    // The questions are cached for a minute, so a reload would not read them
    // again. Zero stale time lets the reload pick up the reworded question.
    // The page's own observers keep their infinite stale time.
    queryClient.setQueryDefaults(['fisma-systems'], { staleTime: 0 })

    // Another tab answers Advanced with new notes, and the question is
    // reworded on the server.
    scoreRows = [
      {
        ...answeredBaseline,
        functionoptionid: 101,
        notes: 'Saved from another tab',
        last_edited_at: '2026-06-02T00:00:00Z',
      },
    ]
    questionRows = [
      { ...QUESTIONS[0], question: 'Reworded identity question' },
      QUESTIONS[1],
    ]
    const scoreReadsBefore = scoreListCalls().length
    saveDraftMock.mockClear()
    clearDraftMock.mockClear()

    // The data-call list refetching with equal contents reloads the page for
    // the same system, data call and question.
    act(() =>
      setMockCtx({
        ...mockCtxValue,
        datacalls: [...(mockCtxValue.datacalls as unknown[])],
      })
    )

    await waitFor(() =>
      expect(scoreListCalls().length).toBeGreaterThan(scoreReadsBefore)
    )
    expect(
      await screen.findByText('Reworded identity question')
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(
        (screen.getByLabelText(/advanced/i) as HTMLInputElement).checked
      ).toBe(true)
    )
    expect(
      (screen.getByLabelText(/baseline/i) as HTMLInputElement).checked
    ).toBe(false)
    expect(screen.getByLabelText(/supporting evidence/i)).toHaveValue(
      'Saved from another tab'
    )
    await expectSpinnerCleared()

    // Give a late re-seed or draft debounce time to fire, then check the
    // reload left the server answer as the clean, unedited state.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1200))
    })
    expect(
      (screen.getByLabelText(/advanced/i) as HTMLInputElement).checked
    ).toBe(true)
    expect(screen.getByLabelText(/supporting evidence/i)).toHaveValue(
      'Saved from another tab'
    )
    expect(saveScorePosts()).toHaveLength(0)
    expect(axios.put).not.toHaveBeenCalled()
    expect(saveDraftMock).not.toHaveBeenCalled()
    // The page is on the same question, so the view is not recorded again.
    expect(viewPings()).toHaveLength(1)
  })
})
