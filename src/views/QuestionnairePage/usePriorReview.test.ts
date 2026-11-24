import { act, renderHook } from '@testing-library/react'
import type { QuestionScoreMap } from '@/utils/questionScores'
import { usePriorReview } from './usePriorReview'

type Args = Parameters<typeof usePriorReview>[0]

const PRIOR = { label: 'FY2025 Q1', text: 'carried justification' }

const scores = (
  status: 'not_started' | 'done' | undefined,
  last_edited_at: string | null = null
) =>
  ({
    100: {
      scoreid: 6001,
      functionoptionid: 100,
      notes: PRIOR.text,
      status,
      last_edited_at,
    },
  }) as unknown as QuestionScoreMap

const base = (overrides: Partial<Args> = {}): Args => ({
  justificationContextId: 'ctx-1',
  loadedResponseContextId: 'ctx-1',
  loadingQuestion: false,
  priorResponse: PRIOR,
  isReadOnly: false,
  questionScores: scores('not_started'),
  selectQuestionOption: 100,
  initQuestionChoice: 100,
  notes: PRIOR.text,
  initNotes: PRIOR.text,
  draftStatus: 'idle',
  ...overrides,
})

const setup = (args: Args) =>
  renderHook((props: Args) => usePriorReview(props), { initialProps: args })

describe('usePriorReview', () => {
  it('requires a review of an untouched carried-forward answer whose notes match', () => {
    const { result } = setup(base())
    expect(result.current.state).toBe('pending')
    expect(result.current.blocked).toBe(true)
    expect(result.current.needsSave).toBe(false)
  })

  it('is not required without a prior response, or when read-only', () => {
    expect(setup(base({ priorResponse: undefined })).result.current.state).toBe(
      'not-required'
    )
    const readOnly = setup(base({ isReadOnly: true })).result.current
    expect(readOnly.state).toBe('not-required')
    expect(readOnly.blocked).toBe(false)
  })

  it('stays initializing until the seeded answer belongs to the question on screen', () => {
    const { result, rerender } = setup(
      base({ loadedResponseContextId: 'ctx-0' })
    )
    expect(result.current.state).toBe('initializing')
    expect(result.current.blocked).toBe(true)

    rerender(base({ loadingQuestion: true }))
    expect(result.current.state).toBe('initializing')

    rerender(base())
    expect(result.current.state).toBe('pending')
  })

  it.each([
    ['the answer was confirmed this cycle', { questionScores: scores('done') }],
    [
      'the notes were edited',
      { notes: 'something new', initNotes: 'something new' },
    ],
    ['a draft was restored', { draftStatus: 'restored' as const }],
    ['nothing is selected', { selectQuestionOption: -1 }],
  ])('is not required when %s', (_label, overrides) => {
    const { result } = setup(base(overrides))
    expect(result.current.state).toBe('not-required')
    expect(result.current.blocked).toBe(false)
  })

  it('falls back to the edit time when the backend serves no status', () => {
    expect(
      setup(base({ questionScores: scores(undefined) })).result.current.state
    ).toBe('pending')
    expect(
      setup(
        base({
          questionScores: scores(undefined, '2026-11-01T00:00:00Z'),
        })
      ).result.current.state
    ).toBe('not-required')
  })

  it('marks a resolved review as an unsaved action, and markSaved clears it', () => {
    const { result } = setup(base())
    act(() => result.current.update('accepted'))
    expect(result.current.state).toBe('accepted')
    expect(result.current.blocked).toBe(false)
    expect(result.current.needsSave).toBe(true)

    act(() => result.current.markSaved())
    expect(result.current.state).toBe('accepted')
    expect(result.current.needsSave).toBe(false)
  })

  it('keeps the review resolved while the notes change under it', () => {
    const { result, rerender } = setup(base())
    act(() => result.current.update('dismissed'))
    rerender(base({ notes: '' }))
    rerender(base({ notes: 'typing a new answer' }))
    expect(result.current.state).toBe('dismissed')
    expect(result.current.needsSave).toBe(true)
  })

  it('does not mark an update as unsaved when no review was required', () => {
    const { result } = setup(base({ questionScores: scores('done') }))
    act(() => result.current.update('accepted'))
    expect(result.current.needsSave).toBe(false)
  })

  it('re-arms when the saved row goes back to not_started', () => {
    const { result, rerender } = setup(base({ questionScores: scores('done') }))
    expect(result.current.state).toBe('not-required')

    rerender(base({ questionScores: scores('not_started') }))
    expect(result.current.state).toBe('pending')
  })

  it('re-arms when a re-seed restores only the notes', () => {
    const edited = { notes: 'edited', initNotes: 'edited' }
    const { result, rerender } = setup(base(edited))
    expect(result.current.state).toBe('not-required')

    rerender(base())
    expect(result.current.state).toBe('pending')
  })

  it('leaves a newer question alone when an earlier save lands', () => {
    const { result, rerender } = setup(base())
    act(() => result.current.update('accepted'))
    const markEarlierSaved = result.current.markSaved

    const next = {
      justificationContextId: 'ctx-2',
      loadedResponseContextId: 'ctx-2',
    }
    rerender(base(next))
    expect(result.current.state).toBe('pending')
    act(() => result.current.update('accepted'))
    expect(result.current.needsSave).toBe(true)

    act(() => markEarlierSaved())
    expect(result.current.needsSave).toBe(true)
  })
})
