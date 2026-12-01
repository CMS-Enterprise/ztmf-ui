import { buildQuestionCardState } from './questionCardState'
import { DEFAULT_NOTES_PROMPT } from './components/EvidenceNotesField'
import {
  COMPLETE_HINT_MSG,
  NEXT_HINT_MSG,
  NOTES_UPDATE_REQUIRED_MSG,
} from '@/constants'
import type { QuestionScores } from '@/types'

type Args = Parameters<typeof buildQuestionCardState>[0]

/**
 * A saved, unedited answer on the middle question of an open call, with
 * nothing pending. Each test changes only what its rule reads.
 */
const base: Args = {
  isReadOnly: false,
  isOpenCall: true,
  insightsPending: false,
  hasJustificationContext: false,
  hasPriorResponse: false,
  notePrompt: 'Describe your inventory.',
  notes: 'All devices tracked.',
  initNotes: 'All devices tracked.',
  selectQuestionOption: 10,
  initQuestionChoice: 10,
  questionScores: {},
  carryState: 'none',
  priorReviewBlocked: false,
  headUndoable: false,
  hasScore: true,
  selectedFunctionId: 2,
  stepFunctionId: [1, 2, 3],
}

const build = (over: Partial<Args> = {}) =>
  buildQuestionCardState({ ...base, ...over })

const aiRow = { notes_is_ai_summary: true } as QuestionScores

describe('buildQuestionCardState', () => {
  describe('notes field', () => {
    it('uses the evidence field when there is nothing to review', () => {
      expect(build().notesField).toBe('evidence')
    })

    it('uses the justification field when there is a prior response or suggestion', () => {
      expect(build({ hasJustificationContext: true }).notesField).toBe(
        'justification'
      )
    })

    it('asks for a notes update when the answer changed but the notes did not', () => {
      const card = build({ selectQuestionOption: 11 })
      expect(card.needsNotesUpdate).toBe(true)
      expect(card.notesError).toBe(NOTES_UPDATE_REQUIRED_MSG)
    })

    it('has no notes error on an unchanged answer', () => {
      const card = build()
      expect(card.needsNotesUpdate).toBe(false)
      expect(card.notesError).toBeUndefined()
    })
  })

  describe('footer', () => {
    it('shows the question prompt and a character count', () => {
      expect(build().footer).toEqual({
        showAiBadge: false,
        prompt: 'Describe your inventory.',
        count: 'All devices tracked.'.length,
      })
    })

    it('falls back to the default prompt', () => {
      expect(build({ notePrompt: '' }).footer.prompt).toBe(DEFAULT_NOTES_PROMPT)
    })

    it('drops the count on a read-only session', () => {
      expect(build({ isReadOnly: true }).footer.count).toBeUndefined()
    })

    it('leaves prompt and count to the justification field', () => {
      const { footer } = build({ hasJustificationContext: true })
      expect(footer.prompt).toBeUndefined()
      expect(footer.count).toBeUndefined()
    })

    it('shows the AI badge when the selected answer has AI-summarized notes', () => {
      expect(build({ questionScores: { 10: aiRow } }).footer.showAiBadge).toBe(
        true
      )
    })

    it('hides the AI badge with no answer selected', () => {
      expect(
        build({ selectQuestionOption: -1, questionScores: { 10: aiRow } })
          .footer.showAiBadge
      ).toBe(false)
    })
  })

  describe('carried-forward strip', () => {
    it('offers Confirm and the helper on an untouched carried-forward answer', () => {
      expect(build({ carryState: 'unconfirmed' }).carryForward).toEqual({
        showConfirm: true,
        showUndo: false,
        showHelper: true,
      })
    })

    it('hides the helper when a prior response explains the answer instead', () => {
      const { carryForward } = build({
        carryState: 'unconfirmed',
        hasPriorResponse: true,
      })
      expect(carryForward.showConfirm).toBe(true)
      expect(carryForward.showHelper).toBe(false)
    })

    it('hides Confirm once the answer is edited, since Next saves it', () => {
      expect(
        build({ carryState: 'unconfirmed', notes: 'Edited.' }).carryForward
          .showConfirm
      ).toBe(false)
    })

    it('hides Confirm while a prior-response review is open', () => {
      expect(
        build({ carryState: 'unconfirmed', priorReviewBlocked: true })
          .carryForward.showConfirm
      ).toBe(false)
    })

    it('offers Undo on an updated answer the server says can be undone', () => {
      expect(
        build({ carryState: 'updated', headUndoable: true }).carryForward
      ).toEqual({ showConfirm: false, showUndo: true, showHelper: false })
    })

    it('hides Undo while the answer is edited', () => {
      expect(
        build({
          carryState: 'updated',
          headUndoable: true,
          selectQuestionOption: 11,
        }).carryForward.showUndo
      ).toBe(false)
    })

    it('shows neither button on a read-only session', () => {
      expect(
        build({ carryState: 'unconfirmed', isReadOnly: true }).carryForward
      ).toEqual({ showConfirm: false, showUndo: false, showHelper: false })
    })
  })

  it('shows the draft status unless the session is read-only', () => {
    expect(build().showDraftStatus).toBe(true)
    expect(build({ isReadOnly: true }).showDraftStatus).toBe(false)
  })

  describe('nav', () => {
    it('offers Next with its hint in the middle of the questionnaire', () => {
      expect(build().nav).toEqual({
        isLastQuestion: false,
        previousDisabled: false,
        nextDisabled: false,
        nextLabel: 'Next question >',
        navHint: NEXT_HINT_MSG,
      })
    })

    it('disables Previous on the first question', () => {
      expect(build({ selectedFunctionId: 1 }).nav.previousDisabled).toBe(true)
    })

    it('offers Complete with its hint on the last question of an open call', () => {
      const { nav } = build({ selectedFunctionId: 3 })
      expect(nav.isLastQuestion).toBe(true)
      expect(nav.nextLabel).toBe('Complete')
      expect(nav.navHint).toBe(COMPLETE_HINT_MSG)
    })

    it('drops the hint on the last question of a closed call, which wraps instead', () => {
      const { nav } = build({ selectedFunctionId: 3, isOpenCall: false })
      expect(nav.nextLabel).toBe('Complete')
      expect(nav.navHint).toBe('')
    })

    it('drops the hint on a read-only session', () => {
      expect(build({ isReadOnly: true }).nav.navHint).toBe('')
    })

    it.each([
      ['a notes update is needed', { selectQuestionOption: 11 }],
      ['insights are still loading', { insightsPending: true }],
      ['a prior-response review is open', { priorReviewBlocked: true }],
    ])('disables Next when %s', (_, over) => {
      expect(build(over).nav.nextDisabled).toBe(true)
    })
  })
})
