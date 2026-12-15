import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axiosInstance from '@/axiosConfig'
import { renderWithQueryClient } from '@/test-utils/renderWithQueryClient'
import { notify } from '@/utils/notify'
import { saveDownload } from '@/utils/exportSystems'
import QuestionBreakdown from './QuestionBreakdown'

jest.mock('@/axiosConfig', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}))
jest.mock('@/utils/notify', () => ({
  __esModule: true,
  notify: jest.fn(),
  isAuthHandled: () => false,
}))
jest.mock('@/utils/exportSystems', () => ({
  __esModule: true,
  saveDownload: jest.fn(),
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
        answered: true,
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
          profile: { level: 'Moderate', hva: false, source: 'system' },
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
      <QuestionBreakdown fismasystemid={3} datacallid={9} />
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

  it('says when the FIPS level comes from Insights', async () => {
    get.mockResolvedValue({
      data: {
        data: {
          status: 'ok',
          profile: { level: 'Low', hva: null, source: 'insights' },
          functions: { '517': { controls: [control('AC-02', ['INITIAL'])] } },
        },
      },
    })
    renderWithQueryClient(
      <QuestionBreakdown fismasystemid={3} datacallid={9} />
    )
    expect(
      await screen.findByText(/with the FIPS level from Insights\.$/)
    ).toBeInTheDocument()
  })

  it.each(['disabled', 'unavailable'])(
    'adds no column where decoder ring is %s',
    async (status) => {
      // Controls that would fill the column, were the status one that shows it.
      get.mockResolvedValue({
        data: {
          data: {
            status,
            functions: { '517': { controls: [control('AC-02', ['INITIAL'])] } },
          },
        },
      })
      renderWithQueryClient(
        <QuestionBreakdown fismasystemid={3} datacallid={9} />
      )
      expect(await screen.findByText('AccessManagement')).toBeInTheDocument()
      await waitFor(() => expect(get).toHaveBeenCalled())
      await new Promise((r) => setTimeout(r, 0))
      expect(screen.queryByText('Related controls')).not.toBeInTheDocument()
    }
  )

  const controlsAre = (status: string) => ({
    data: {
      data: {
        status,
        catalogLabel: 'CMS ARS 5.2',
        functions: { '517': { controls: [control('AC-02', ['INITIAL'])] } },
      },
    },
  })
  const exportButton = (options = {}) =>
    screen.findByRole('button', {
      name: 'Export controls (.xlsx), with the next level highlighted',
      ...options,
    })

  it("exports every question's controls for the data call shown", async () => {
    get.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('/export')
          ? { data: 'xlsx', headers: {} }
          : controlsAre('ok')
      )
    )
    renderWithQueryClient(
      <QuestionBreakdown fismasystemid={3} datacallid={9} />
    )

    await userEvent.click(await exportButton())
    expect(get).toHaveBeenCalledWith(
      '/fismasystems/3/controls/export?datacallid=9',
      { responseType: 'blob' }
    )
    expect(saveDownload).toHaveBeenCalled()
  })

  it("exports one question's controls from its open row", async () => {
    get.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('/export')
          ? { data: 'xlsx', headers: {} }
          : controlsAre('ok')
      )
    )
    renderWithQueryClient(
      <QuestionBreakdown fismasystemid={3} datacallid={9} />
    )

    await userEvent.click(
      await screen.findByRole('button', { name: /^1 control/ })
    )
    await userEvent.click(
      screen.getByRole('button', {
        name: "Export this question's controls (.xlsx), with the next level highlighted",
      })
    )
    expect(get).toHaveBeenCalledWith(
      '/fismasystems/3/controls/export?datacallid=9&functionid=517',
      { responseType: 'blob' }
    )
    expect(saveDownload).toHaveBeenCalled()
  })

  it.each([
    [503, /^Decoder Ring isn't responding/],
    [429, /^Exports are busy right now/],
    [404, /^There are no controls to export/],
  ])('explains an export answered %i', async (code, message) => {
    get.mockImplementation((url: string) =>
      url.includes('/export')
        ? Promise.reject(
            Object.assign(new Error(String(code)), {
              isAxiosError: true,
              response: { status: code },
            })
          )
        : Promise.resolve(controlsAre('ok'))
    )
    renderWithQueryClient(
      <QuestionBreakdown fismasystemid={3} datacallid={9} />
    )

    await userEvent.click(await exportButton())
    expect(notify).toHaveBeenCalledWith(
      expect.stringMatching(message),
      'warning',
      expect.anything()
    )
  })

  it("offers no export while Decoder Ring isn't responding", async () => {
    get.mockResolvedValue(controlsAre('stale'))
    renderWithQueryClient(
      <QuestionBreakdown fismasystemid={3} datacallid={9} />
    )
    expect(await screen.findByText('Related controls')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^1 control/ }))
    expect(
      screen.queryByRole('button', { name: /^Export/ })
    ).not.toBeInTheDocument()
  })

  it('offers no system export when no question has controls', async () => {
    get.mockResolvedValue({
      data: {
        data: {
          status: 'ok',
          catalogLabel: 'CMS ARS 5.2',
          functions: { '517': { controls: [] } },
        },
      },
    })
    renderWithQueryClient(
      <QuestionBreakdown fismasystemid={3} datacallid={9} />
    )
    expect(await screen.findByText('None mapped')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /^Export/ })
    ).not.toBeInTheDocument()
  })

  it('closes an open row once Decoder Ring stops answering', async () => {
    get.mockResolvedValue(controlsAre('ok'))
    const { queryClient } = renderWithQueryClient(
      <QuestionBreakdown fismasystemid={3} datacallid={9} />
    )
    await userEvent.click(
      await screen.findByRole('button', { name: /^1 control/ })
    )
    expect(document.getElementById('controls-517')).toBeInTheDocument()

    get.mockResolvedValue({
      data: {
        data: {
          status: 'unavailable',
          functions: { '517': { controls: [] } },
        },
      },
    })
    await queryClient.refetchQueries()
    await waitFor(() =>
      expect(screen.queryByText('Related controls')).not.toBeInTheDocument()
    )
    expect(document.getElementById('controls-517')).not.toBeInTheDocument()
  })
})
