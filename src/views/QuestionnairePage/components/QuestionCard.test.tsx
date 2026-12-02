import { fireEvent, render, screen } from '@testing-library/react'
import type { InsightPayload } from '@/types'
import QuestionCard, { type QuestionCardProps } from './QuestionCard'
import type { QuestionCardState } from '../questionCardState'

// InsightsPanel (and the option badges the radio group pulls from it) read
// @/utils/config, which uses import.meta.env and can't load under Jest.
jest.mock('@/utils/config', () => ({
  __esModule: true,
  default: { INSIGHTS_SUGGEST_FIX_ENABLED: false },
}))

// The card only decides whether the panel shows, so a stand-in is enough.
jest.mock('../InsightsPanel/InsightsPanel', () => {
  const react = require('react')
  return {
    __esModule: true,
    default: () => react.createElement('div', null, 'ZTMF Insights panel'),
    OptionInsightBadges: () => null,
  }
})

const NEXT_HINT = 'Saves this answer and opens the next question.'
const NOTES_ERROR = 'Update the notes to explain the new answer.'

const insight: InsightPayload = {
  suggested_score: 2,
  suggested_label: 'Initial',
}

const baseView: QuestionCardState = {
  notesField: 'evidence',
  needsNotesUpdate: false,
  notesError: undefined,
  footer: { showAiBadge: false, prompt: undefined, count: undefined },
  carryForward: { showConfirm: false, showUndo: false, showHelper: false },
  showDraftStatus: false,
  nav: {
    isLastQuestion: false,
    previousDisabled: false,
    nextDisabled: false,
    nextLabel: 'Next question >',
    navHint: NEXT_HINT,
  },
}

/**
 * Builds a full set of card props with every flag off, so each test turns on
 * only what it checks.
 * @param {Partial<QuestionCardProps>} overrides - Props to replace.
 * @returns {QuestionCardProps} The props.
 */
const buildProps = (
  overrides: Partial<QuestionCardProps> = {}
): QuestionCardProps => ({
  view: baseView,
  heading: {
    pillar: 'Identity',
    functionName: 'Authentication',
    current: 1,
    total: 5,
    question: 'How do users sign in?',
    description: '',
  },
  loading: false,
  readOnly: false,
  fipsBaseline: null,
  viewedDatacall: 'FY2026',
  insights: {
    pending: false,
    current: undefined,
    questionId: undefined,
    enabled: false,
    showPanel: false,
  },
  answer: {
    radioKey: 1,
    options: [
      { label: 'Traditional answer', value: 11, score: 1 },
      { label: 'Initial answer', value: 12, score: 2 },
    ],
    selected: -1,
    onChange: jest.fn(),
  },
  notes: { value: '', onChange: jest.fn(), prompt: '' },
  justification: {
    contextId: 'system-1:FY2026:q-1',
    priorResponse: undefined,
    reviewState: 'not-required',
    onReview: jest.fn(),
  },
  carryForward: {
    state: 'none',
    confirming: false,
    onConfirm: jest.fn(),
    undo: undefined,
  },
  draftStatus: 'saved',
  history: {
    open: false,
    onClose: jest.fn(),
    revisions: [],
    isPending: false,
    isError: false,
    isUndoing: false,
    onUndo: jest.fn(),
    onOpen: undefined,
  },
  saveIndicator: { lastSavedAt: null, isReadOnly: false },
  onPrevious: jest.fn(),
  onNext: jest.fn(),
  ...overrides,
})

const renderCard = (overrides: Partial<QuestionCardProps> = {}) =>
  render(<QuestionCard {...buildProps(overrides)} />)

const undoProps = {
  head: { revisionid: 7, kind: 'update' as const },
  disabled: false,
  onUndo: jest.fn(),
}

describe('QuestionCard', () => {
  describe('loading', () => {
    it('shows the spinner and none of the form while loading', () => {
      renderCard({ loading: true })
      expect(screen.getByRole('status')).toHaveTextContent('Loading')
      expect(screen.queryAllByRole('radio')).toHaveLength(0)
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: '< Previous' })
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Next question >' })
      ).not.toBeInTheDocument()
    })

    it('shows the form and no spinner once loaded', () => {
      renderCard()
      expect(screen.queryByText('Loading')).not.toBeInTheDocument()
      expect(screen.getAllByRole('radio')).toHaveLength(2)
      expect(
        screen.getByRole('textbox', { name: /Supporting evidence/ })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: '< Previous' })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Next question >' })
      ).toBeInTheDocument()
    })
  })

  describe('context above the form', () => {
    it('shows the prior-responses check only while Insights are pending', () => {
      const { rerender } = renderCard()
      expect(
        screen.queryByText('Checking for prior responses...')
      ).not.toBeInTheDocument()
      rerender(
        <QuestionCard
          {...buildProps({
            insights: { ...buildProps().insights, pending: true },
          })}
        />
      )
      expect(
        screen.getByText('Checking for prior responses...')
      ).toBeInTheDocument()
    })

    it('shows the Insights panel when showPanel and an Insights row are both set', () => {
      renderCard({
        insights: {
          ...buildProps().insights,
          showPanel: true,
          current: insight,
        },
      })
      expect(screen.getByText('ZTMF Insights panel')).toBeInTheDocument()
    })

    it('hides the Insights panel when showPanel is off', () => {
      renderCard({
        insights: {
          ...buildProps().insights,
          showPanel: false,
          current: insight,
        },
      })
      expect(screen.queryByText('ZTMF Insights panel')).not.toBeInTheDocument()
    })

    it('hides the Insights panel when there is no Insights row', () => {
      renderCard({
        insights: {
          ...buildProps().insights,
          showPanel: true,
          current: undefined,
        },
      })
      expect(screen.queryByText('ZTMF Insights panel')).not.toBeInTheDocument()
    })

    it('shows the FIPS strip only when there is a baseline', () => {
      const { rerender } = renderCard()
      expect(
        screen.queryByText(/Baseline for this system is/)
      ).not.toBeInTheDocument()
      rerender(
        <QuestionCard
          {...buildProps({
            fipsBaseline: { level: 'Moderate', ceiling: 3 },
          })}
        />
      )
      expect(
        screen.getByText(/Baseline for this system is/)
      ).toBeInTheDocument()
    })
  })

  describe('notes field', () => {
    it('shows the evidence field when view.notesField is evidence', () => {
      renderCard()
      expect(
        screen.getByRole('textbox', { name: /Supporting evidence/ })
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('textbox', { name: 'Current response' })
      ).not.toBeInTheDocument()
    })

    it('shows the justification field labelled with the notes prompt', () => {
      renderCard({
        view: { ...baseView, notesField: 'justification' },
        notes: {
          ...buildProps().notes,
          prompt: 'Describe your MFA rollout',
        },
      })
      expect(
        screen.getByRole('heading', { name: 'Describe your MFA rollout' })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('textbox', { name: 'Current response' })
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('textbox', { name: /Supporting evidence/ })
      ).not.toBeInTheDocument()
    })

    it('labels the justification field "Justification" when the prompt is empty', () => {
      renderCard({ view: { ...baseView, notesField: 'justification' } })
      expect(
        screen.getByRole('heading', { name: 'Justification' })
      ).toBeInTheDocument()
    })

    it('shows the notes error under the evidence field', () => {
      renderCard({
        view: { ...baseView, needsNotesUpdate: true, notesError: NOTES_ERROR },
      })
      expect(
        screen.getByRole('textbox', { name: /Supporting evidence/ })
      ).toHaveAccessibleDescription(NOTES_ERROR)
    })

    it('shows the notes error under the justification field', () => {
      renderCard({
        view: {
          ...baseView,
          notesField: 'justification',
          needsNotesUpdate: true,
          notesError: NOTES_ERROR,
        },
      })
      expect(screen.getByText(NOTES_ERROR)).toBeInTheDocument()
      expect(
        screen.getByRole('textbox', { name: 'Current response' })
      ).toHaveAttribute('aria-invalid', 'true')
    })

    it('passes typed evidence notes to notes.onChange', () => {
      const onChange = jest.fn()
      renderCard({ notes: { ...buildProps().notes, onChange } })
      fireEvent.change(
        screen.getByRole('textbox', { name: /Supporting evidence/ }),
        { target: { value: 'MFA is enforced' } }
      )
      expect(onChange).toHaveBeenCalledWith('MFA is enforced')
    })

    it('passes typed justification notes to notes.onChange', () => {
      const onChange = jest.fn()
      renderCard({
        view: { ...baseView, notesField: 'justification' },
        notes: { ...buildProps().notes, onChange },
      })
      fireEvent.change(
        screen.getByRole('textbox', { name: 'Current response' }),
        { target: { value: 'MFA is enforced' } }
      )
      expect(onChange).toHaveBeenCalledWith('MFA is enforced')
    })
  })

  describe('answer options', () => {
    it('calls answer.onChange when an option is picked', () => {
      const onChange = jest.fn()
      renderCard({ answer: { ...buildProps().answer, onChange } })
      fireEvent.click(screen.getByRole('radio', { name: /Initial answer/ }))
      expect(onChange).toHaveBeenCalledTimes(1)
    })
  })

  describe('read-only sessions', () => {
    it('disables the options and the evidence field', () => {
      renderCard({ readOnly: true })
      for (const radio of screen.getAllByRole('radio')) {
        expect(radio).toBeDisabled()
      }
      expect(
        screen.getByRole('textbox', { name: /Supporting evidence/ })
      ).toBeDisabled()
    })

    it('disables the justification field', () => {
      renderCard({
        readOnly: true,
        view: { ...baseView, notesField: 'justification' },
      })
      expect(
        screen.getByRole('textbox', { name: 'Current response' })
      ).toBeDisabled()
    })

    it('leaves the options and notes enabled when not read-only', () => {
      renderCard()
      for (const radio of screen.getAllByRole('radio')) {
        expect(radio).toBeEnabled()
      }
      expect(
        screen.getByRole('textbox', { name: /Supporting evidence/ })
      ).toBeEnabled()
    })
  })

  describe('carried-forward strip', () => {
    const carried = (
      overrides: Partial<QuestionCardProps['carryForward']> = {}
    ) => ({
      ...buildProps().carryForward,
      state: 'unconfirmed' as const,
      ...overrides,
    })

    it('shows Confirm when view.carryForward.showConfirm is set and calls onConfirm', () => {
      const onConfirm = jest.fn()
      renderCard({
        view: {
          ...baseView,
          carryForward: { ...baseView.carryForward, showConfirm: true },
        },
        carryForward: carried({ onConfirm }),
      })
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Confirm this answer is still accurate',
        })
      )
      expect(onConfirm).toHaveBeenCalledTimes(1)
    })

    it('hides Confirm when view.carryForward.showConfirm is off', () => {
      renderCard({ carryForward: carried() })
      expect(
        screen.queryByRole('button', {
          name: 'Confirm this answer is still accurate',
        })
      ).not.toBeInTheDocument()
    })

    it('shows Undo when view.carryForward.showUndo and undo props are both set', () => {
      renderCard({
        view: {
          ...baseView,
          carryForward: { ...baseView.carryForward, showUndo: true },
        },
        carryForward: carried({ undo: undoProps }),
      })
      expect(
        screen.getByRole('button', { name: 'Undo last change' })
      ).toBeInTheDocument()
    })

    it('hides Undo when view.carryForward.showUndo is off', () => {
      renderCard({ carryForward: carried({ undo: undoProps }) })
      expect(
        screen.queryByRole('button', { name: 'Undo last change' })
      ).not.toBeInTheDocument()
    })

    it('hides Undo when there are no undo props', () => {
      renderCard({
        view: {
          ...baseView,
          carryForward: { ...baseView.carryForward, showUndo: true },
        },
        carryForward: carried({ undo: undefined }),
      })
      expect(
        screen.queryByRole('button', { name: 'Undo last change' })
      ).not.toBeInTheDocument()
    })
  })

  describe('draft status', () => {
    it('shows the draft alert when view.showDraftStatus is set', () => {
      renderCard({ view: { ...baseView, showDraftStatus: true } })
      expect(screen.getByText(/Draft saved/)).toBeInTheDocument()
    })

    it('hides the draft alert when view.showDraftStatus is off', () => {
      renderCard()
      expect(screen.queryByText(/Draft saved/)).not.toBeInTheDocument()
    })
  })

  describe('navigation', () => {
    it('labels the forward button "Next question >" with its hint', () => {
      renderCard()
      expect(
        screen.getByRole('button', { name: 'Next question >' })
      ).toHaveAccessibleDescription(NEXT_HINT)
    })

    it('labels the forward button "Complete" on the last question', () => {
      renderCard({
        view: {
          ...baseView,
          nav: { ...baseView.nav, isLastQuestion: true, nextLabel: 'Complete' },
        },
      })
      expect(
        screen.getByRole('button', { name: 'Complete' })
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Next question >' })
      ).not.toBeInTheDocument()
    })

    it('calls onNext and onPrevious on click', () => {
      const onNext = jest.fn()
      const onPrevious = jest.fn()
      renderCard({ onNext, onPrevious })
      fireEvent.click(screen.getByRole('button', { name: 'Next question >' }))
      fireEvent.click(screen.getByRole('button', { name: '< Previous' }))
      expect(onNext).toHaveBeenCalledTimes(1)
      expect(onPrevious).toHaveBeenCalledTimes(1)
    })

    it('disables Next and Previous when the view says so', () => {
      renderCard({
        view: {
          ...baseView,
          nav: { ...baseView.nav, nextDisabled: true, previousDisabled: true },
        },
      })
      expect(
        screen.getByRole('button', { name: 'Next question >' })
      ).toBeDisabled()
      expect(screen.getByRole('button', { name: '< Previous' })).toBeDisabled()
    })

    it('leaves Next and Previous enabled when the view allows them', () => {
      renderCard()
      expect(
        screen.getByRole('button', { name: 'Next question >' })
      ).toBeEnabled()
      expect(screen.getByRole('button', { name: '< Previous' })).toBeEnabled()
    })

    it('shows View history only when history.onOpen is set, and calls it', () => {
      const { rerender } = renderCard()
      expect(
        screen.queryByRole('button', { name: 'View history' })
      ).not.toBeInTheDocument()
      const onOpen = jest.fn()
      rerender(
        <QuestionCard
          {...buildProps({ history: { ...buildProps().history, onOpen } })}
        />
      )
      fireEvent.click(screen.getByRole('button', { name: 'View history' }))
      expect(onOpen).toHaveBeenCalledTimes(1)
    })
  })

  // A remount drops keyboard focus from the old element, which a user notices
  // and a plain prop update does not cause.
  describe('remounting', () => {
    it('remounts the options when answer.radioKey changes', () => {
      const props = buildProps()
      const { rerender } = render(<QuestionCard {...props} />)
      screen.getByRole('radio', { name: /Initial answer/ }).focus()

      rerender(<QuestionCard {...props} answer={{ ...props.answer }} />)
      expect(
        screen.getByRole('radio', { name: /Initial answer/ })
      ).toHaveFocus()

      rerender(
        <QuestionCard {...props} answer={{ ...props.answer, radioKey: 2 }} />
      )
      expect(
        screen.getByRole('radio', { name: /Initial answer/ })
      ).not.toHaveFocus()
    })

    it('remounts the justification field when justification.contextId changes', () => {
      const props = buildProps({
        view: { ...baseView, notesField: 'justification' },
      })
      const { rerender } = render(<QuestionCard {...props} />)
      screen.getByRole('textbox', { name: 'Current response' }).focus()

      rerender(
        <QuestionCard {...props} notes={{ ...props.notes, value: 'edited' }} />
      )
      expect(
        screen.getByRole('textbox', { name: 'Current response' })
      ).toHaveFocus()

      rerender(
        <QuestionCard
          {...props}
          justification={{
            ...props.justification,
            contextId: 'system-1:FY2026:q-2',
          }}
        />
      )
      expect(
        screen.getByRole('textbox', { name: 'Current response' })
      ).not.toHaveFocus()
    })
  })
})
