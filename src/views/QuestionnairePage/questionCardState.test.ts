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
 * An unedited answer on the middle question of an open call, with nothing
 * pending. carryState 'none' on an open call means the saved row has no
 * status (older API). Each test changes only what its rule reads.
 */
const base: Args = {
  isReadOnly: false,
  confirmable: true,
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

    it('keeps the prompt but drops the count on a read-only session', () => {
      expect(build({ isReadOnly: true }).footer).toEqual({
        showAiBadge: false,
        prompt: 'Describe your inventory.',
        count: undefined,
      })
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

    it('hides the AI badge with no answer selected, even if a row sits at -1', () => {
      // Defensive guard: no real row is keyed -1, but the badge must not
      // read one if it ever shows up.
      expect(
        build({ selectQuestionOption: -1, questionScores: { [-1]: aiRow } })
          .footer.showAiBadge
      ).toBe(false)
    })

    it('follows the selected option, not the one the question loaded with', () => {
      expect(
        build({ selectQuestionOption: 11, questionScores: { 10: aiRow } })
          .footer.showAiBadge
      ).toBe(false)
      expect(
        build({ selectQuestionOption: 11, questionScores: { 11: aiRow } })
          .footer.showAiBadge
      ).toBe(true)
    })

    it('hides the AI badge when the selected answer has hand-written notes', () => {
      const humanRow = { notes_is_ai_summary: false } as QuestionScores
      expect(
        build({ questionScores: { 10: humanRow } }).footer.showAiBadge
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

    it('offers Undo on a closed call, where there is no carried-forward state', () => {
      expect(
        build({ confirmable: false, carryState: 'none', headUndoable: true })
          .carryForward.showUndo
      ).toBe(true)
    })

    it('hides Undo when the server says the latest change cannot be undone', () => {
      expect(
        build({ carryState: 'updated', headUndoable: false }).carryForward
          .showUndo
      ).toBe(false)
    })

    it.each([
      ['the session is read-only', { isReadOnly: true }],
      ['a prior-response review is open', { priorReviewBlocked: true }],
      ['the question has no saved answer row', { hasScore: false }],
    ])('hides Undo when %s', (_, over) => {
      expect(
        build({ carryState: 'updated', headUndoable: true, ...over })
          .carryForward.showUndo
      ).toBe(false)
    })

    describe('on an open call where everything else allows Undo', () => {
      const ready = { headUndoable: true, hasScore: true }

      it.each([['none'], ['unconfirmed']] as const)(
        "hides Undo when the answer is marked '%s'",
        (carryState) => {
          expect(build({ ...ready, carryState }).carryForward.showUndo).toBe(
            false
          )
        }
      )

      it("shows Undo when the answer is marked 'updated'", () => {
        expect(
          build({ ...ready, carryState: 'updated' }).carryForward.showUndo
        ).toBe(true)
      })
    })

    it('hides Undo when only the notes were edited', () => {
      expect(
        build({
          carryState: 'updated',
          headUndoable: true,
          notes: 'Edited.',
        }).carryForward.showUndo
      ).toBe(false)
    })

    it('hides Confirm when only the answer was changed', () => {
      expect(
        build({ carryState: 'unconfirmed', selectQuestionOption: 11 })
          .carryForward.showConfirm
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
      const { nav } = build({ selectedFunctionId: 3, confirmable: false })
      expect(nav.nextLabel).toBe('Complete')
      expect(nav.navHint).toBe('')
    })

    it('keeps the Next hint in the middle of a closed call', () => {
      expect(build({ confirmable: false }).nav.navHint).toBe(NEXT_HINT_MSG)
    })

    it('drops the hint on a read-only session', () => {
      expect(build({ isReadOnly: true }).nav.navHint).toBe('')
    })

    it('drops the hint on the last question of a read-only session', () => {
      expect(
        build({ selectedFunctionId: 3, isReadOnly: true }).nav.navHint
      ).toBe('')
    })

    it('treats a one-question walk as both first and last', () => {
      const { nav } = build({ stepFunctionId: [2], selectedFunctionId: 2 })
      expect(nav.isLastQuestion).toBe(true)
      expect(nav.previousDisabled).toBe(true)
    })

    it('treats an empty walk as neither first nor last', () => {
      // Pins current behavior only. The page shows a "no questions" message
      // instead of the card when there are no questions, and the card shows
      // a spinner in place of the nav row while questions load.
      const { nav } = build({ stepFunctionId: [] })
      expect(nav.isLastQuestion).toBe(false)
      expect(nav.previousDisabled).toBe(false)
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
