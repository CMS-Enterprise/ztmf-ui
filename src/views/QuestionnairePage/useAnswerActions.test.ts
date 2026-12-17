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

jest.mock('@/utils/notify', () => ({
  ...jest.requireActual('@/utils/notify'),
  notify: jest.fn(),
}))

import axiosInstance from '@/axiosConfig'
import { act, renderHook } from '@testing-library/react'
import { createTestQueryClient } from '@/test-utils/createTestQueryClient'
import { queryWrapper } from '@/test-utils/queryWrapper'
import { markAuthHandled, notify } from '@/utils/notify'
import {
  questionScoresQuery,
  type QuestionScoreMap,
} from '@/utils/questionScores'
import { ERROR_MESSAGES, STATUS_MESSAGES } from '@/constants'
import type { QuestionScores } from '@/types'
import { ANSWER_HISTORY_PANEL_ID } from './AnswerHistoryPanel'
import { useAnswerActions } from './useAnswerActions'
import { REVISION_CONFLICT, UNDO_CONFLICT_MESSAGE } from './useAnswerHistory'

type Args = Parameters<typeof useAnswerActions>[0]

const mock = new MockAdapter(axiosInstance)
const SYSTEM = 1002
const DATACALL = 5
const SCORE_ID = 6001

const row = (overrides: Partial<QuestionScores> = {}) =>
  ({
    scoreid: SCORE_ID,
    fismasystemid: SYSTEM,
    datacallid: DATACALL,
    functionoptionid: 100,
    notes: 'saved notes',
    status: 'not_started',
    functionoption: { functionoptionid: 100, functionid: 7006 },
    ...overrides,
  }) as unknown as QuestionScores

const CATEGORIES = [
  {
    name: 'Identity',
    steps: [
      {
        function: { functionid: 7006, function: 'IdentityVerification' },
        pillar: 'Identity',
      },
    ],
  },
] as unknown as Args['categories']

function build(overrides: Partial<Args> = {}) {
  const args: Args = {
    system: SYSTEM,
    datacallID: DATACALL,
    questionId: 7006,
    isReadOnly: false,
    confirmable: true,
    currentSavedScore: row(),
    answer: {
      selectQuestionOption: 100,
      initQuestionChoice: 100,
      notes: 'saved notes',
      initNotes: 'saved notes',
      scoreid: SCORE_ID,
    },
    optionIds: () => [100, 101],
    reseed: jest.fn(),
    priorReview: { needsSave: false, markSaved: jest.fn() },
    draft: { clear: jest.fn(), invalidatePending: jest.fn() },
    scores: {
      reread: jest.fn().mockResolvedValue(undefined),
      setLastSavedAt: jest.fn(),
    },
    answerHistory: {
      open: false,
      undo: {
        mutateAsync: ({ scoreid }: { scoreid: number }) =>
          axiosInstance.post(apiPaths.scores.undo(scoreid), {}),
      },
    } as unknown as Args['answerHistory'],
    categories: CATEGORIES,
    scoreByFunction: { 7006: row() },
    ...overrides,
  }
  const queryClient = createTestQueryClient()
  const hook = renderHook((props: Args) => useAnswerActions(props), {
    initialProps: args,
    wrapper: queryWrapper(queryClient),
  })
  return { ...hook, args, queryClient }
}

const edited = (answer: Partial<Args['answer']> = {}): Partial<Args> => ({
  answer: {
    selectQuestionOption: 100,
    initQuestionChoice: 100,
    notes: 'new notes',
    initNotes: 'saved notes',
    scoreid: SCORE_ID,
    ...answer,
  },
})

beforeEach(() => {
  mock.reset()
  jest.mocked(notify).mockClear()
})

describe('saveResponse', () => {
  it('updates an existing answer and records the save', async () => {
    mock.onPut(apiPaths.scores.detail(SCORE_ID)).reply(200, { data: {} })
    const { result, args } = build(edited())

    await act(() => result.current.saveResponse())

    expect(mock.history.put).toHaveLength(1)
    expect(JSON.parse(mock.history.put[0].data)).toEqual({
      fismasystemid: SYSTEM,
      notes: 'new notes',
      functionoptionid: 100,
      datacallid: DATACALL,
      notes_is_ai_summary: false,
    })
    expect(args.scores.setLastSavedAt).toHaveBeenCalledWith(expect.any(Date))
    expect(args.draft.clear).toHaveBeenCalled()
    expect(args.priorReview.markSaved).toHaveBeenCalled()
    expect(args.scores.reread).toHaveBeenCalledWith(SYSTEM)
    expect(notify).toHaveBeenCalledWith(
      STATUS_MESSAGES.saved,
      'success',
      expect.anything()
    )
  })

  it('creates the answer when there is no saved row yet', async () => {
    mock.onPost(apiPaths.scores.root).reply(200, { data: {} })
    const { result } = build(
      edited({ scoreid: 0, initQuestionChoice: -1, initNotes: '' })
    )

    await act(() => result.current.saveResponse())

    expect(mock.history.post).toHaveLength(1)
    expect(mock.history.put).toHaveLength(0)
  })

  it('writes nothing for an unchanged answer and clears its draft', async () => {
    const { result, args } = build()

    await act(() => result.current.saveResponse())

    expect(mock.history.put).toHaveLength(0)
    expect(mock.history.post).toHaveLength(0)
    expect(args.draft.clear).toHaveBeenCalled()
  })

  it('confirms an unchanged answer when a required review was resolved', async () => {
    mock.onPut(apiPaths.scores.confirm(SCORE_ID)).reply(200, { data: {} })
    const { result, args } = build({
      priorReview: { needsSave: true, markSaved: jest.fn() },
    })

    await act(() => result.current.saveResponse())

    expect(mock.history.put.map((r) => r.url)).toEqual([
      apiPaths.scores.confirm(SCORE_ID),
    ])
    expect(args.priorReview.markSaved).toHaveBeenCalled()
  })

  it('does not save a changed choice until the notes change too', async () => {
    const { result } = build(
      edited({ selectQuestionOption: 101, notes: 'saved notes' })
    )

    await act(() => result.current.saveResponse())

    expect(mock.history.put).toHaveLength(0)
  })

  it('tells the user when the save fails, and keeps the draft', async () => {
    mock.onPut(apiPaths.scores.detail(SCORE_ID)).reply(500)
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    const { result, args } = build(edited())

    await act(() => result.current.saveResponse())

    expect(notify).toHaveBeenCalledWith(
      ERROR_MESSAGES.tryAgain,
      'error',
      expect.anything()
    )
    expect(args.draft.clear).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })
})

describe('confirm', () => {
  it('confirms the saved row and flips its cached status to done', async () => {
    mock.onPut(apiPaths.scores.confirm(SCORE_ID)).reply(200, { data: {} })
    const { result, queryClient, args } = build()
    const key = questionScoresQuery(DATACALL, SYSTEM).queryKey
    queryClient.setQueryData(key, [row()])

    await act(() => result.current.confirm())

    expect(queryClient.getQueryData(key)?.[0].status).toBe('done')
    expect(args.draft.clear).toHaveBeenCalled()
    expect(result.current.confirming).toBe(false)
  })

  it('does nothing without a saved row', async () => {
    const { result } = build({ currentSavedScore: undefined })

    await act(() => result.current.confirm())

    expect(mock.history.put).toHaveLength(0)
  })

  it('tells the user when the confirm fails, and leaves the answer as it was', async () => {
    mock.onPut(apiPaths.scores.confirm(SCORE_ID)).reply(500)
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    const { result, queryClient, args } = build()
    const key = questionScoresQuery(DATACALL, SYSTEM).queryKey
    queryClient.setQueryData(key, [row()])

    await act(() => result.current.confirm())

    expect(notify).toHaveBeenCalledWith(
      ERROR_MESSAGES.tryAgain,
      'error',
      expect.anything()
    )
    expect(notify).not.toHaveBeenCalledWith(
      STATUS_MESSAGES.saved,
      'success',
      expect.anything()
    )
    expect(args.priorReview.markSaved).not.toHaveBeenCalled()
    expect(args.draft.clear).not.toHaveBeenCalled()
    expect(args.scores.reread).not.toHaveBeenCalled()
    expect(queryClient.getQueryData(key)?.[0].status).toBe('not_started')
    expect(result.current.confirming).toBe(false)
    errorSpy.mockRestore()
  })

  it('sends one request for a double click and shows it is busy meanwhile', async () => {
    let reply: (value: [number, unknown]) => void = () => {}
    mock
      .onPut(apiPaths.scores.confirm(SCORE_ID))
      .reply(() => new Promise((resolve) => (reply = resolve)))
    const { result } = build()

    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.confirm()
    })
    expect(result.current.confirming).toBe(true)

    // The second click runs the handler from the render after the first.
    let second: Promise<void> = Promise.resolve()
    act(() => {
      second = result.current.confirm()
    })
    await act(async () => {
      reply([200, { data: {} }])
      await Promise.all([first, second])
    })

    expect(mock.history.put).toHaveLength(1)
    expect(result.current.confirming).toBe(false)
  })
})

describe('undo', () => {
  it('reverts the answer and clears the draft', async () => {
    mock.onPost(apiPaths.scores.undo(SCORE_ID)).reply(200, { data: {} })
    const { result, args } = build()

    await act(() => result.current.undo(91))

    expect(mock.history.post).toHaveLength(1)
    expect(args.draft.clear).toHaveBeenCalled()
  })

  it('sends one request for a double click', async () => {
    mock.onPost(apiPaths.scores.undo(SCORE_ID)).reply(200, { data: {} })
    const { result } = build()

    await act(() =>
      Promise.all([result.current.undo(91), result.current.undo(91)])
    )

    expect(mock.history.post).toHaveLength(1)
  })

  it('warns about a conflict and rereads the answers', async () => {
    mock
      .onPost(apiPaths.scores.undo(SCORE_ID))
      .reply(409, { error: 'changed', code: REVISION_CONFLICT })
    const { result, args } = build()

    await act(() => result.current.undo(91))

    expect(args.scores.reread).toHaveBeenCalledWith(SYSTEM)
    expect(notify).toHaveBeenCalledWith(
      UNDO_CONFLICT_MESSAGE,
      'warning',
      expect.anything()
    )
  })

  it('does not warn about a conflict once the user has moved on', async () => {
    let reply: (value: [number, unknown]) => void = () => {}
    mock
      .onPost(apiPaths.scores.undo(SCORE_ID))
      .reply(() => new Promise((resolve) => (reply = resolve)))
    const { result, rerender, args } = build()

    let pending: Promise<void> = Promise.resolve()
    act(() => {
      pending = result.current.undo(91)
    })
    rerender({ ...args, questionId: 7001 })
    await act(async () => {
      reply([409, { error: 'changed', code: REVISION_CONFLICT }])
      await pending
    })

    // Same system and data call, so the answers are still reread.
    expect(args.scores.reread).toHaveBeenCalledWith(SYSTEM)
    expect(notify).not.toHaveBeenCalledWith(
      UNDO_CONFLICT_MESSAGE,
      'warning',
      expect.anything()
    )
  })
})

describe('undo outcomes', () => {
  let historyButton: HTMLButtonElement
  let panel: HTMLDivElement

  beforeEach(() => {
    historyButton = document.createElement('button')
    historyButton.id = 'view-answer-history'
    panel = document.createElement('div')
    panel.id = ANSWER_HISTORY_PANEL_ID
    panel.tabIndex = -1
    document.body.append(historyButton, panel)
  })

  afterEach(() => {
    historyButton.remove()
    panel.remove()
  })

  it('shows the server reason when it refuses, rereads and refocuses', async () => {
    mock.onPost(apiPaths.scores.undo(SCORE_ID)).reply(400, {
      error: 'invalid',
      data: { expected_head_revisionid: 'the answer has changed' },
    })
    const { result, args } = build()

    await act(() => result.current.undo(91))

    expect(args.scores.reread).toHaveBeenCalledWith(SYSTEM)
    expect(notify).toHaveBeenCalledWith(
      'the answer has changed',
      'warning',
      expect.anything()
    )
    expect(args.draft.clear).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(historyButton)
  })

  it('focuses the history panel when it is open', async () => {
    mock.onPost(apiPaths.scores.undo(SCORE_ID)).reply(400, {
      error: 'invalid',
      data: { expected_head_revisionid: 'the answer has changed' },
    })
    const answerHistory = {
      open: true,
      undo: {
        mutateAsync: () => axiosInstance.post(apiPaths.scores.undo(SCORE_ID)),
      },
    } as unknown as Args['answerHistory']
    const { result } = build({ answerHistory })

    await act(() => result.current.undo(91))

    expect(document.activeElement).toBe(panel)
  })

  it('stays quiet when the sign-in check already handled the error', async () => {
    const answerHistory = {
      open: false,
      undo: {
        mutateAsync: () => Promise.reject(markAuthHandled(new Error('403'))),
      },
    } as unknown as Args['answerHistory']
    const { result, args } = build({ answerHistory })

    await act(() => result.current.undo(91))

    expect(notify).not.toHaveBeenCalled()
    expect(args.scores.reread).not.toHaveBeenCalled()
    expect(args.draft.clear).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(historyButton)
  })

  it('skips the reread and the warning when the system changes mid-undo', async () => {
    let reply: (value: [number, unknown]) => void = () => {}
    mock
      .onPost(apiPaths.scores.undo(SCORE_ID))
      .reply(() => new Promise((resolve) => (reply = resolve)))
    const { result, rerender, args } = build()

    let pending: Promise<void> = Promise.resolve()
    act(() => {
      pending = result.current.undo(91)
    })
    rerender({ ...args, system: 1003 })
    await act(async () => {
      reply([409, { error: 'changed', code: REVISION_CONFLICT }])
      await pending
    })

    expect(args.scores.reread).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
    expect(document.activeElement).not.toBe(historyButton)
  })

  it('skips the reread when the data call changes mid-undo', async () => {
    let reply: (value: [number, unknown]) => void = () => {}
    mock
      .onPost(apiPaths.scores.undo(SCORE_ID))
      .reply(() => new Promise((resolve) => (reply = resolve)))
    const { result, rerender, args } = build()

    let pending: Promise<void> = Promise.resolve()
    act(() => {
      pending = result.current.undo(91)
    })
    rerender({ ...args, datacallID: DATACALL + 1 })
    await act(async () => {
      reply([400, { data: { expected_head_revisionid: 'drifted' } }])
      await pending
    })

    expect(args.scores.reread).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  })

  it('does not clear the new system draft when the undo succeeds after a switch', async () => {
    let reply: (value: [number, unknown]) => void = () => {}
    mock
      .onPost(apiPaths.scores.undo(SCORE_ID))
      .reply(() => new Promise((resolve) => (reply = resolve)))
    const { result, rerender, args } = build()

    let pending: Promise<void> = Promise.resolve()
    act(() => {
      pending = result.current.undo(91)
    })
    rerender({ ...args, system: 1003 })
    await act(async () => {
      reply([200, { data: {} }])
      await pending
    })

    expect(args.draft.clear).not.toHaveBeenCalled()
    expect(args.scores.reread).not.toHaveBeenCalled()
    expect(document.activeElement).not.toBe(historyButton)
  })
})

describe('complete', () => {
  it('saves, re-seeds from the fresh answers and opens the summary', async () => {
    mock.onPut(apiPaths.scores.detail(SCORE_ID)).reply(200, { data: {} })
    const fresh = {
      100: row({ status: 'done', notes: 'new notes' }),
    } as QuestionScoreMap
    const reread = jest.fn().mockResolvedValue(fresh)
    const { result, args } = build({
      ...edited(),
      scores: { reread, setLastSavedAt: jest.fn() },
    })

    await act(() => result.current.complete())

    expect(args.draft.invalidatePending).toHaveBeenCalled()
    expect(mock.history.put).toHaveLength(1)
    expect(args.reseed).toHaveBeenCalledWith({
      funcOptId: 100,
      choice: 100,
      notes: 'new notes',
      scoreid: SCORE_ID,
    })
    expect(result.current.confirmSummary).toMatchObject({ total: 1 })

    act(() => result.current.closeSummary())
    expect(result.current.confirmSummary).toBeNull()
  })

  it('falls back to the answers on screen when the reread fails', async () => {
    const { result, args } = build({ isReadOnly: true })

    await act(() => result.current.complete())

    expect(mock.history.put).toHaveLength(0)
    expect(args.reseed).not.toHaveBeenCalled()
    expect(result.current.confirmSummary).toMatchObject({ total: 1 })
  })
})
