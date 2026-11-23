import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axiosInstance from '@/axiosConfig'
import { renderWithQueryClient } from '@/test-utils/renderWithQueryClient'
import QuestionBreakdown from './QuestionBreakdown'

jest.mock('@/axiosConfig', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}))
jest.mock('@/utils/config', () => ({
  __esModule: true,
  default: { DECODER_RING_LINKS_ENABLED: true },
}))
jest.mock('./useQuestionBreakdown', () => ({
  useQuestionBreakdown: () => ({
    loading: false,
    pillarOptions: ['Identity'],
    rows: [
      {
        scoreid: 1,
        questionid: 10,
        question: 'How does the system authorize user access?',
        pillar: 'Identity',
        position: 0,
        functionName: 'AccessManagement',
        functionid: 517,
        rawScore: 2,
        displayScore: 2.5,
        tier: 'Initial',
      },
    ],
  }),
}))

const get = axiosInstance.get as jest.Mock
const control = (
  n: string,
  maturities: string[],
  baselines = ['Low', 'Moderate', 'High']
) => ({
  controlNumber: n,
  oscalId: null,
  title: `Title ${n}`,
  parentControlNumber: null,
  maturities,
  baselines,
})

describe('QuestionBreakdown related controls', () => {
  beforeEach(() => get.mockReset())

  it('counts each row’s controls, golds the next level, and opens the chips', async () => {
    get.mockResolvedValue({
      data: {
        data: {
          status: 'ok',
          catalogLabel: 'CMS ARS 5.2',
          functions: {
            '517': {
              controls: [
                control('AC-02', ['INITIAL']),
                control('AC-03', ['ADVANCED']),
                control('AC-06', ['OPTIMAL']),
              ],
            },
          },
        },
      },
    })
    renderWithQueryClient(
      <QuestionBreakdown
        fismasystemid={3}
        datacallid={9}
        systemProfile={{ level: 'Moderate', hva: false }}
      />
    )

    const toggle = await screen.findByRole('button', {
      name: '3 controls 1 for next level',
    })
    expect(get).toHaveBeenCalledWith(
      '/fismasystems/3/controls?functionid=517',
      expect.anything()
    )
    expect(
      screen.getByText(
        /Filled: controls tagged for a maturity between the answer/
      )
    ).toBeInTheDocument()

    await userEvent.click(toggle)
    // Answered Initial, Moderate targets Advanced: only AC-03 is next.
    expect(
      screen.getByRole('button', {
        name: 'AC-03 Title AC-03, for a level this system has yet to reach',
      })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'AC-02 Title AC-02' })
    ).toBeInTheDocument()
  })

  it('adds no column where decoder ring is off', async () => {
    get.mockResolvedValue({
      data: { data: { status: 'disabled', functions: {} } },
    })
    renderWithQueryClient(
      <QuestionBreakdown
        fismasystemid={3}
        datacallid={9}
        systemProfile={null}
      />
    )
    expect(await screen.findByText('AccessManagement')).toBeInTheDocument()
    expect(screen.queryByText('Related controls')).not.toBeInTheDocument()
  })
})
