import type { ChangeEvent, ComponentProps } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { Spinner } from '@cmsgov/design-system'
import Card from '@/components/ui/Card'
import { MAX_QUESTIONNAIRE_NOTES_LENGTH } from '@/constants'
import type { InsightPayload, QuestionChoice } from '@/types'
import AnswerHistoryPanel, { UndoAnswerButton } from '../AnswerHistoryPanel'
import type { CarryForwardState } from '../confirmState'
import FipsBaselineStrip from '../FipsBaselineStrip'
import type { FipsBaseline } from '../fipsBaseline'
import InsightsPanel from '../InsightsPanel/InsightsPanel'
import JustificationField, {
  type PriorReviewState,
} from '../JustificationField/JustificationField'
import type { QuestionCardState } from '../questionCardState'
import QuestionRadioGroup from '../QuestionRadioGroup'
import type { DraftStatus } from '../useQuestionDraft'
import CarryForwardStrip from './CarryForwardStrip'
import DraftStatusAlert from './DraftStatusAlert'
import EvidenceNotesField from './EvidenceNotesField'
import NotesFooter from './NotesFooter'
import QuestionHeading, { type QuestionHeadingProps } from './QuestionHeading'
import QuestionNavFooter from './QuestionNavFooter'
import type { SaveIndicatorProps } from './SaveIndicator'

/** Props for {@link QuestionCard}. */
export type QuestionCardProps = {
  /** Every show/hide and label decision, from buildQuestionCardState. */
  view: QuestionCardState
  heading: QuestionHeadingProps
  /** The question is loading: show the spinner in place of the form. */
  loading: boolean
  /** The session can't save, so the answer and notes are disabled. */
  readOnly: boolean
  /** The FIPS baseline for the strip and the options. Null hides both. */
  fipsBaseline: FipsBaseline | null
  /** The data call on screen, used to label prior responses. */
  viewedDatacall: string
  insights: {
    /** Insights are still loading. */
    pending: boolean
    /** The question's Insights row, if it has one. */
    current?: InsightPayload
    /** The database questionid the row belongs to. */
    questionId?: number
    /** The system's OpDiv has Insights: option badges and the suggestion. */
    enabled: boolean
    /** Show the full Insights panel. */
    showPanel: boolean
  }
  answer: {
    /** Changing it remounts the options, for an out-of-band re-seed. */
    radioKey: number
    options: QuestionChoice[]
    /** The selected option id, -1 if none. */
    selected: number
    onChange: (event: ChangeEvent<HTMLInputElement>) => void
  }
  notes: {
    value: string
    onChange: (value: string) => void
    /** The question's notes prompt, '' if none. */
    prompt: string
  }
  /** Used only when view.notesField is 'justification'. */
  justification: {
    /** Remounts the field when the system, data call or question changes. */
    contextId: string
    priorResponse: ComponentProps<typeof JustificationField>['priorResponse']
    reviewState: PriorReviewState
    onReview: (state: PriorReviewState) => void
  }
  carryForward: {
    state: CarryForwardState
    /** A confirm is in flight. */
    confirming: boolean
    onConfirm: () => void
    /** The Undo button's props, when there is a change to undo. */
    undo?: ComponentProps<typeof UndoAnswerButton>
  }
  draftStatus: DraftStatus
  /** The history drawer. Its undo gate comes from view.carryForward. */
  history: Omit<ComponentProps<typeof AnswerHistoryPanel>, 'canUndo'> & {
    /** Opens the drawer. Omitted when there is no history to show. */
    onOpen?: () => void
  }
  saveIndicator: SaveIndicatorProps
  onPrevious: () => void
  onNext: () => void
}

/**
 * The question card in the middle of the questionnaire: the heading, the
 * Insights and FIPS context, the answer options, the notes editor, the
 * carried-forward strip, the draft status, and the Previous and Next row.
 *
 * Markup only. What it shows comes from `view`, and the page keeps the form
 * state and the handlers.
 * @param {QuestionCardProps} props - Component props.
 * @returns {JSX.Element} The card.
 */
export default function QuestionCard({
  view,
  heading,
  loading,
  readOnly,
  fipsBaseline,
  viewedDatacall,
  insights,
  answer,
  notes,
  justification,
  carryForward,
  draftStatus,
  history,
  saveIndicator,
  onPrevious,
  onNext,
}: QuestionCardProps) {
  const { onOpen: onViewHistory, ...historyPanel } = history
  return (
    <Card sx={{ p: 3 }}>
      <QuestionHeading {...heading} />
      {insights.pending && (
        <Typography
          role="status"
          variant="caption"
          sx={{ color: 'text.secondary' }}
        >
          Checking for prior responses...
        </Typography>
      )}
      {fipsBaseline && <FipsBaselineStrip {...fipsBaseline} />}
      {insights.showPanel && insights.current && (
        <InsightsPanel
          payload={insights.current}
          questionId={insights.questionId}
        />
      )}
      {loading ? (
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            py: 4,
          }}
        >
          <Spinner size="big" />
        </Box>
      ) : (
        <>
          {/* The box key remounts the options on an out-of-band re-seed. */}
          <Box key={answer.radioKey} sx={{ mb: 2 }}>
            {/* Native-radio group (see QuestionRadioGroup) rather than CMSDS
                ChoiceList: it carries the same option insight badges plus the
                FIPS baseline treatment (per-option warn styling, divider,
                above-baseline badge/notice) that a flat ChoiceList can't
                express.

                The FIPS baseline (a federal-wide concept) comes from the
                system record, so it renders for every OpDiv.
                showInsightBadges suppresses only the Insights option chips
                for OpDivs without Insights. */}
            <QuestionRadioGroup
              options={answer.options}
              name="radio-choices"
              selectedValue={answer.selected}
              onChange={answer.onChange}
              disabled={readOnly}
              insight={insights.current}
              baseline={fipsBaseline}
              showInsightBadges={insights.enabled}
              viewedDatacall={viewedDatacall}
            />
          </Box>
          {view.notesField === 'justification' ? (
            // Carried-forward prior response and/or an Insights suggestion
            // exist: render the review-aware justification editor. It owns
            // its own label, char counter, and (for CMS calls) the
            // suggestion card.
            <JustificationField
              key={justification.contextId}
              contextId={justification.contextId}
              label={notes.prompt || 'Justification'}
              value={notes.value}
              onChange={notes.onChange}
              insight={insights.current}
              priorResponse={justification.priorResponse}
              showInsightSuggestion={insights.enabled}
              viewedDatacall={viewedDatacall}
              priorReviewState={justification.reviewState}
              onPriorReview={justification.onReview}
              disabled={readOnly}
              error={view.needsNotesUpdate}
              helperText={view.notesError}
              maxLength={MAX_QUESTIONNAIRE_NOTES_LENGTH}
            />
          ) : (
            <EvidenceNotesField
              value={notes.value}
              onChange={notes.onChange}
              notePrompt={notes.prompt}
              disabled={readOnly}
              errorText={view.notesError}
            />
          )}
          {/* JustificationField renders its own prompt and counter. */}
          <NotesFooter
            showAiBadge={view.footer.showAiBadge}
            prompt={view.footer.prompt}
            count={view.footer.count}
          />
          <CarryForwardStrip
            state={carryForward.state}
            showConfirm={view.carryForward.showConfirm}
            confirming={carryForward.confirming}
            onConfirm={carryForward.onConfirm}
            showHelper={view.carryForward.showHelper}
            // Hidden while the form is dirty: undoing saved state under
            // unsaved edits would discard them silently.
            undo={
              view.carryForward.showUndo &&
              carryForward.undo && <UndoAnswerButton {...carryForward.undo} />
            }
          />
          {view.showDraftStatus && <DraftStatusAlert status={draftStatus} />}
          <AnswerHistoryPanel
            {...historyPanel}
            canUndo={view.carryForward.showUndo}
          />
          <QuestionNavFooter
            previousDisabled={view.nav.previousDisabled}
            onPrevious={onPrevious}
            saveIndicator={saveIndicator}
            onViewHistory={onViewHistory}
            nextDisabled={view.nav.nextDisabled}
            onNext={onNext}
            nextLabel={view.nav.nextLabel}
            navHint={view.nav.navHint}
          />
        </>
      )}
    </Card>
  )
}
