import { buildQuestionProgress } from './questionProgress'
import { buildScoreByFunction } from './confirmState'
import type { Category } from './helpers'
import type { FismaQuestion, QuestionScores, ScoreStatus } from '@/types'
import type { QuestionScoreMap } from '@/utils/questionScores'

const question = (
  functionid: number,
  pillar: string,
  name = `Fn${functionid}`
): FismaQuestion => ({
  questionid: functionid + 1000,
  question: `Q ${functionid}`,
  notesprompt: '',
  pillar: { pillar, pillarid: 1, order: 1 },
  function: {
    functionid,
    function: name,
    description: '',
    datacenterenvironment: 'Hybrid',
    order: 101,
  },
})

const devices: Category = {
  name: 'Devices',
  steps: [question(1, 'Devices', 'AppInventory'), question(2, 'Devices')],
}
const identity: Category = {
  name: 'Identity',
  steps: [question(3, 'Identity'), question(4, 'Identity', 'IdentityStores')],
}
const categories = [devices, identity]

/** An answer row for one function, keyed the way the API keys them. */
const row = (functionid: number, status?: ScoreStatus): QuestionScores => ({
  scoreid: functionid,
  fismasystemid: 10,
  datecalculated: 0,
  notes: '',
  functionoptionid: functionid * 10,
  datacallid: 5,
  ...(status ? { status } : {}),
  functionoption: {
    functionoptionid: functionid * 10,
    functionid,
    score: 1,
    optionname: 'opt',
    description: '',
  },
})

const scores = (...rows: QuestionScores[]): QuestionScoreMap =>
  Object.fromEntries(rows.map((r) => [r.functionoptionid, r]))

const build = (
  questionScores: QuestionScoreMap,
  { confirmable = true, selectedFunctionId = 1 } = {}
) =>
  buildQuestionProgress({
    categories,
    questionScores,
    scoreByFunction: buildScoreByFunction(questionScores),
    confirmable,
    selectedFunctionId,
  })

describe('buildQuestionProgress', () => {
  it('counts every step as a question and nothing answered with no rows', () => {
    const p = build({})
    expect(p.totalQuestions).toBe(4)
    expect(p.totalAnswered).toBe(0)
    expect(p.answeredFunctionIds.size).toBe(0)
  })

  it('leaves an unconfirmed carried-forward row incomplete on an open call', () => {
    const p = build(scores(row(1, 'not_started'), row(2, 'done')))
    expect([...p.answeredFunctionIds]).toEqual([2])
    expect(p.answeredCountInCategory(devices)).toBe(1)
    expect(p.totalAnswered).toBe(1)
  })

  it('counts any row as answered on a closed call', () => {
    const p = build(scores(row(1, 'not_started'), row(3, 'done')), {
      confirmable: false,
    })
    expect(p.answeredCountInCategory(devices)).toBe(1)
    expect(p.answeredCountInCategory(identity)).toBe(1)
    expect(p.totalAnswered).toBe(2)
  })

  it('counts a row without a status as answered (older API)', () => {
    expect(build(scores(row(1))).totalAnswered).toBe(1)
  })

  it('leaves rows for functions no longer in the questionnaire out of the total', () => {
    const p = build(scores(row(1, 'done'), row(99, 'done')))
    expect(p.answeredFunctionIds.has(99)).toBe(true)
    expect(p.totalAnswered).toBe(1)
  })

  it('skips a row with no functionoption, since it cannot be tied to a question', () => {
    const { functionoption: _, ...orphan } = row(1, 'done')
    const p = build(scores(orphan))
    expect(p.answeredFunctionIds.size).toBe(0)
    expect(p.totalAnswered).toBe(0)
  })

  it('handles a questionnaire with no pillars', () => {
    const p = buildQuestionProgress({
      categories: [],
      questionScores: {},
      scoreByFunction: {},
      confirmable: true,
      selectedFunctionId: 1,
    })
    expect(p.totalQuestions).toBe(0)
    expect(p.totalAnswered).toBe(0)
    expect(p.currentCategory).toBeUndefined()
  })

  it('counts the answers each pillar still needs confirmed', () => {
    const p = build(
      scores(row(1, 'not_started'), row(2, 'not_started'), row(3, 'done'))
    )
    expect(p.toConfirmCountInCategory(devices)).toBe(2)
    expect(p.toConfirmCountInCategory(identity)).toBe(0)
  })

  it('has nothing to confirm on a closed call', () => {
    const p = build(scores(row(1, 'not_started')), { confirmable: false })
    expect(p.toConfirmCountInCategory(devices)).toBe(0)
    expect(p.carryStateFor(1)).toBe('none')
  })

  it('classifies each question for the section rail', () => {
    const p = build(scores(row(1, 'not_started'), row(2, 'done')))
    expect(p.carryStateFor(1)).toBe('unconfirmed')
    expect(p.carryStateFor(2)).toBe('updated')
    expect(p.carryStateFor(3)).toBe('none')
  })

  it('finds the selected question and spaces its name', () => {
    const p = build({}, { selectedFunctionId: 1 })
    expect(p.currentCategory).toBe(devices)
    expect(p.currentCategoryName).toBe('Devices')
    expect(p.currentFunctionIndex).toBe(0)
    expect(p.currentFunctionName).toBe('App Inventory')
  })

  it('gives the position inside the pillar, not the questionnaire', () => {
    const p = build({}, { selectedFunctionId: 4 })
    expect(p.currentCategoryName).toBe('Identity')
    expect(p.currentFunctionIndex).toBe(1)
    expect(p.currentFunctionName).toBe('Identity Stores')
  })

  it('falls back to empty values when no pillar holds the selection', () => {
    const p = build({}, { selectedFunctionId: 0 })
    expect(p.currentCategory).toBeUndefined()
    expect(p.currentCategoryName).toBe('')
    expect(p.currentFunctionIndex).toBe(0)
    expect(p.currentFunctionName).toBe('')
  })
})
