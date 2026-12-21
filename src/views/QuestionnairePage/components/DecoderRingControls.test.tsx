import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axiosInstance from '@/axiosConfig'
import { renderWithQueryClient } from '@/test-utils/renderWithQueryClient'
import type { QuestionControls, SystemControls } from '@/types'
import DecoderRingControls from './DecoderRingControls'

jest.mock('@/axiosConfig', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}))
jest.mock('@/utils/exportSystems', () => ({ saveDownload: jest.fn() }))

const get = axiosInstance.get as jest.Mock

// The API answers for every function in the questionnaire; these tests view 7.
const respond = ({
  notInCatalog,
  controls,
  profile = null,
  ...catalog
}: QuestionControls & { profile?: SystemControls['profile'] }) =>
  get.mockResolvedValue({
    data: {
      data: {
        ...catalog,
        profile,
        functions: { 7: { notInCatalog, controls } },
      },
    },
  })

const control = (n: number, baselines = ['Low', 'Moderate']) => ({
  controlNumber: `AC-${String(n).padStart(2, '0')}`,
  oscalId: null,
  title: `Control ${n}`,
  parentControlNumber: null,
  maturities: ['INITIAL'],
  baselines,
  href: `http://dr.test/control/AC-${String(n).padStart(2, '0')}`,
})

const chip = (name: string | RegExp) => screen.findByRole('button', { name })
const openExport = async () =>
  userEvent.click(
    await screen.findByRole('button', { name: 'Export controls' })
  )

describe('DecoderRingControls', () => {
  beforeEach(() => {
    get.mockReset()
  })

  it('is a region in the rail, naming its catalog', async () => {
    respond({
      status: 'ok',
      catalogLabel: 'CMS ARS 5.2',
      controls: [control(1)],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )

    expect(
      await screen.findByRole('region', { name: 'Related controls' })
    ).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith(
      '/fismasystems/1/controls?functionid=7',
      expect.anything()
    )
    expect(
      screen.getByText('CMS ARS 5.2, from Decoder Ring')
    ).toBeInTheDocument()
  })

  it("asks for the system's catalog", async () => {
    respond({
      status: 'ok',
      catalogLabel: 'NIST SP 800-53 Rev 5',
      controls: [control(1)],
    })
    renderWithQueryClient(
      <DecoderRingControls
        functionId={7}
        functionIds={[7]}
        fismaSystemId={1001}
      />
    )
    expect(
      await screen.findByText('NIST SP 800-53 Rev 5, from Decoder Ring')
    ).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith(
      '/fismasystems/1001/controls?functionid=7',
      expect.anything()
    )
  })

  it("shows a chip per control and the picked control's details", async () => {
    respond({ status: 'ok', controls: [control(1), control(2)] })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )

    const c2 = await chip('AC-02 Control 2')
    expect(screen.queryByText('Control 2')).not.toBeInTheDocument()
    await userEvent.click(c2)
    expect(c2).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Control 2')).toBeInTheDocument()
    expect(screen.getByText('Supports Initial maturity')).toBeInTheDocument()
    expect(
      screen.getByText('Required for Low, Moderate systems')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', {
        name: 'View AC-02 in Decoder Ring (opens in a new tab)',
      })
    ).toHaveAttribute('href', 'http://dr.test/control/AC-02')

    await userEvent.click(c2)
    expect(screen.queryByText('Control 2')).not.toBeInTheDocument()
  })

  it('shows no link when the API sends none (users outside CMS)', async () => {
    respond({ status: 'ok', controls: [{ ...control(2), href: undefined }] })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )

    await userEvent.click(await chip('AC-02 Control 2'))
    expect(screen.getByText('Control 2')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it("offers ZTMF's export in place of Decoder Ring's links on a NIST system", async () => {
    respond({
      status: 'ok',
      catalogKey: 'nist-800-53-r5',
      catalogLabel: 'NIST SP 800-53 Rev. 5.2.0',
      controls: [{ ...control(2), href: undefined }],
    })
    renderWithQueryClient(
      <DecoderRingControls
        functionId={7}
        functionIds={[7]}
        fismaSystemId={1}
        datacallId={3}
      />
    )

    await userEvent.click(await chip('AC-02 Control 2'))
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /for their full text/ })
    ).not.toBeInTheDocument()
    await userEvent.hover(
      screen.getByRole('button', { name: 'About Decoder Ring' })
    )
    expect(
      await screen.findByText(
        /For full control details, use the export button\./
      )
    ).toBeInTheDocument()
    get.mockResolvedValueOnce({ data: new Blob() })
    await userEvent.click(
      screen.getByRole('button', {
        name: "Export this question's controls with their full text (.xlsx), with the next level highlighted",
      })
    )
    expect(get).toHaveBeenLastCalledWith(
      '/fismasystems/1/controls/export?datacallid=3&functionid=7&needed=true',
      { responseType: 'blob' }
    )
  })

  it('offers no export hint to a CMS system without links (Entra users)', async () => {
    respond({
      status: 'ok',
      catalogKey: 'cms-ars-5.2',
      controls: [{ ...control(2), href: undefined }],
    })
    renderWithQueryClient(
      <DecoderRingControls
        functionId={7}
        functionIds={[7]}
        fismaSystemId={1}
        datacallId={3}
      />
    )

    await userEvent.click(await chip('AC-02 Control 2'))
    expect(screen.getByText('Control 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /export/i })).toBeNull()
  })

  it('lists only what the system needs, counting HVA on top of its level', async () => {
    respond({
      profile: { level: 'Moderate', hva: true, source: 'system' },
      status: 'ok',
      controls: [
        control(1, ['Low', 'Moderate', 'High']),
        control(2, ['HVA']),
        control(3, ['High']),
      ],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )

    expect(
      await screen.findByText('This system is FIPS Moderate and an HVA')
    ).toBeInTheDocument()
    // AC-01 by its level and AC-02 as an HVA; AC-03 is not needed, so hidden.
    expect(await chip('AC-01 Control 1')).toBeInTheDocument()
    expect(await chip('AC-02 Control 2')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /^AC-03/ })
    ).not.toBeInTheDocument()

    await userEvent.click(
      screen.getByRole('button', {
        name: 'Show 1 not required for this system',
      })
    )
    await userEvent.click(
      await chip('AC-03 Control 3, not required for this system')
    )
    expect(screen.getByText('Not required for this system')).toBeInTheDocument()

    // Hiding the picked chip closes its details too.
    await userEvent.click(
      screen.getByRole('button', {
        name: 'Hide controls not required for this system',
      })
    )
    expect(
      screen.queryByText('Not required for this system')
    ).not.toBeInTheDocument()
  })

  it('says when the FIPS level comes from Insights', async () => {
    respond({
      status: 'ok',
      profile: { level: 'Moderate', hva: false, source: 'insights' },
      controls: [control(1)],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    expect(
      await screen.findByText('This system is FIPS Moderate (from Insights)')
    ).toBeInTheDocument()
  })

  it('says so when the system needs none of the mapped controls', async () => {
    respond({
      profile: { level: 'Low', hva: false, source: 'system' },
      status: 'ok',
      controls: [control(3, ['High'])],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    expect(
      await screen.findByText(
        'None of the mapped controls are required for this system.'
      )
    ).toBeInTheDocument()
  })

  it('lists Supplemental as tailoring, not as a kind of system', async () => {
    respond({ status: 'ok', controls: [control(1, ['Supplemental'])] })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )

    await userEvent.click(await chip('AC-01 Control 1'))
    expect(
      screen.getByText('Supplemental: optional, for tailoring')
    ).toBeInTheDocument()
    expect(screen.queryByText(/Required for/)).not.toBeInTheDocument()
  })

  it("shows CISA's designation when the catalog carries one", async () => {
    respond({
      status: 'ok',
      catalogLabel: 'NIST SP 800-53 Rev 5',
      controls: [{ ...control(2), designation: 'KEY' }],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )

    await userEvent.click(await chip('AC-02 Control 2'))
    expect(screen.getByText('CISA: Key control')).toBeInTheDocument()
  })

  it('caps a long row until asked', async () => {
    respond({
      status: 'ok',
      controls: Array.from({ length: 20 }, (_, i) => control(i + 1)),
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )

    expect(await screen.findAllByRole('listitem')).toHaveLength(16)
    await userEvent.click(screen.getByRole('button', { name: 'Show 4 more' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(20)
  })

  it('explains what Decoder Ring is on focus', async () => {
    respond({
      status: 'ok',
      catalogLabel: 'CMS ARS 5.2',
      controls: [control(2)],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )

    const about = await screen.findByRole('button', {
      name: 'About Decoder Ring',
    })
    while (document.activeElement !== about) await userEvent.tab()
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      /lookup tool that maps security controls/
    )
  })

  it('explains a stale response', async () => {
    respond({ status: 'stale', controls: [control(2)] })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    expect(
      await screen.findByText(
        "Decoder Ring isn't responding; showing the last copy."
      )
    ).toBeInTheDocument()
  })

  it.each([
    [
      'Decoder Ring is unreachable',
      () => respond({ status: 'unavailable', controls: [] }),
    ],
    [
      'the request fails',
      () => get.mockRejectedValue(new Error('Network Error')),
    ],
  ])('shows nothing when %s', async (_, arrange) => {
    arrange()
    const { container } = renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    await waitFor(() => expect(get).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 0))
    expect(container).toBeEmptyDOMElement()
  })

  it('keeps the loaded controls when a refetch fails', async () => {
    respond({ status: 'ok', controls: [control(2)] })
    const { queryClient } = renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    expect(await chip('AC-02 Control 2')).toBeInTheDocument()

    get.mockRejectedValue(new Error('Network Error'))
    await queryClient.refetchQueries()
    expect(
      screen.getByRole('button', { name: 'AC-02 Control 2' })
    ).toBeInTheDocument()
    expect(screen.queryByText(/isn't responding/)).not.toBeInTheDocument()
  })

  it('reads a control missing its list fields as empty', async () => {
    get.mockResolvedValue({
      data: {
        data: {
          status: 'ok',
          profile: { level: 'High', hva: false, source: 'system' },
          functions: {
            7: {
              controls: [{ controlNumber: 'AU-02', title: 'Event Logging' }],
            },
          },
        },
      },
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    expect(
      await screen.findByText(
        'None of the mapped controls are required for this system.'
      )
    ).toBeInTheDocument()
  })

  it("labels NIST's Privacy baseline instead of counting it as a kind of system", async () => {
    respond({
      status: 'ok',
      controls: [control(1, ['Low', 'Moderate', 'High', 'Privacy'])],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )

    await userEvent.click(await chip('AC-01 Control 1'))
    expect(
      screen.getByText('Required for Low, Moderate, High systems')
    ).toBeInTheDocument()
    expect(
      screen.getByText('Privacy: required when the system processes PII')
    ).toBeInTheDocument()
  })

  it('reads the whole questionnaire once, then shows each question from it', async () => {
    get.mockResolvedValue({
      data: {
        data: {
          status: 'ok',
          functions: {
            7: { controls: [control(1)] },
            8: { controls: [control(2)] },
          },
        },
      },
    })
    const { rerender } = renderWithQueryClient(
      <DecoderRingControls
        functionId={7}
        functionIds={[7, 8]}
        fismaSystemId={1}
      />
    )
    expect(await chip('AC-01 Control 1')).toBeInTheDocument()

    rerender(
      <DecoderRingControls
        functionId={8}
        functionIds={[7, 8]}
        fismaSystemId={1}
      />
    )
    expect(await chip('AC-02 Control 2')).toBeInTheDocument()
    expect(get).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledWith(
      '/fismasystems/1/controls?functionid=7&functionid=8',
      expect.anything()
    )
  })

  it('waits for the system before asking', async () => {
    respond({ status: 'ok', controls: [control(1)] })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} />
    )
    await new Promise((r) => setTimeout(r, 50))
    expect(get).not.toHaveBeenCalled()
  })

  it('qualifies an If Applicable designation', async () => {
    respond({
      status: 'ok',
      controls: [{ ...control(2), designation: 'KEY', ifApplicable: true }],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    await userEvent.click(await chip('AC-02 Control 2'))
    expect(
      screen.getByText('CISA: Key control, if applicable')
    ).toBeInTheDocument()
  })

  it("doesn't call a control not required on what ZTMF doesn't record", async () => {
    respond({
      profile: { level: 'Low', hva: null, source: 'system' },
      status: 'ok',
      controls: [
        control(1, ['HVA']),
        control(2, ['Privacy']),
        control(3, ['High']),
      ],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    // HVA-only and Privacy-only stay listed; only the High control is set aside.
    await userEvent.click(await chip('AC-01 Control 1'))
    expect(
      screen.getByText('Required if the system is an HVA')
    ).toBeInTheDocument()
    await userEvent.click(await chip('AC-02 Control 2'))
    expect(
      screen.queryByText('Not required for this system')
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'Show 1 not required for this system',
      })
    ).toBeInTheDocument()
  })

  it("says when the system's catalog doesn't cover the function", async () => {
    respond({
      status: 'ok',
      catalogLabel: 'NIST SP 800-53 Rev 5',
      notInCatalog: true,
      controls: [],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    expect(
      await screen.findByText(
        "NIST SP 800-53 Rev 5 doesn't map this question's Zero Trust function."
      )
    ).toBeInTheDocument()
  })

  it('says when nothing is mapped', async () => {
    respond({ status: 'ok', controls: [] })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    expect(
      await screen.findByText('No controls are mapped to this question yet.')
    ).toBeInTheDocument()
  })

  it.each([
    [
      'decoder ring is not configured',
      () => respond({ status: 'disabled', controls: [] }),
    ],
    [
      'the user cannot read the system',
      () =>
        get.mockRejectedValue(
          Object.assign(new Error('Forbidden'), {
            isAxiosError: true,
            response: { status: 403 },
          })
        ),
    ],
    [
      'the API has no controls route',
      () =>
        get.mockRejectedValue(
          Object.assign(new Error('Not Found'), {
            isAxiosError: true,
            response: { status: 404 },
          })
        ),
    ],
  ])('stays hidden when %s', async (_, arrange) => {
    arrange()
    const { container } = renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    await waitFor(() => expect(get).toHaveBeenCalled())
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('exports the listed controls from ZTMF on a NIST system, following the toggle', async () => {
    respond({
      profile: { level: 'Low', hva: false, source: 'system' },
      status: 'ok',
      catalogKey: 'nist-800-53-r5',
      controls: [
        { ...control(1, ['Low']), href: undefined },
        { ...control(3, ['High']), href: undefined },
      ],
    })
    renderWithQueryClient(
      <DecoderRingControls
        functionId={7}
        functionIds={[7]}
        fismaSystemId={1}
        datacallId={3}
      />
    )
    const exportButton = () =>
      screen.findByRole('button', {
        name: /^Export this question's controls with their full text/,
      })

    get.mockResolvedValueOnce({ data: new Blob() })
    await userEvent.click(await exportButton())
    expect(get).toHaveBeenLastCalledWith(
      '/fismasystems/1/controls/export?datacallid=3&functionid=7&needed=true',
      { responseType: 'blob' }
    )

    await userEvent.click(
      screen.getByRole('button', {
        name: 'Show 1 not required for this system',
      })
    )
    get.mockResolvedValueOnce({ data: new Blob() })
    await userEvent.click(await exportButton())
    expect(get).toHaveBeenLastCalledWith(
      '/fismasystems/1/controls/export?datacallid=3&functionid=7',
      { responseType: 'blob' }
    )
  })

  it('exports the listed controls from Decoder Ring, following the toggle', async () => {
    respond({
      profile: { level: 'Low', hva: false, source: 'system' },
      status: 'ok',
      publicUrl: 'http://dr.test',
      controls: [control(1, ['Low']), control(3, ['High'])],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )

    await openExport()
    const download = screen.getByRole('menuitem', {
      name: 'Download 1 control (.xlsx)',
    })
    expect(
      new URL(download.getAttribute('href')!).searchParams.get('pick')
    ).toBe('AC-01')
    expect(
      screen.getByRole('menuitem', {
        name: 'More options in Decoder Ring (opens in a new tab)',
      })
    ).toHaveAttribute(
      'href',
      'http://dr.test/export?pick=AC-01&enhancements=without'
    )

    await userEvent.keyboard('{Escape}')
    await userEvent.click(
      screen.getByRole('button', {
        name: 'Show 1 not required for this system',
      })
    )
    await openExport()
    const all = screen.getByRole('menuitem', {
      name: 'Download 2 controls (.xlsx)',
    })
    expect(new URL(all.getAttribute('href')!).searchParams.get('pick')).toBe(
      'AC-01,AC-03'
    )
  })

  it('offers no export without a Decoder Ring to send to', async () => {
    respond({ status: 'ok', controls: [control(1)] })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    expect(await chip('AC-01 Control 1')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Export controls' })
    ).not.toBeInTheDocument()
  })

  it("offers no export while Decoder Ring isn't responding", async () => {
    respond({
      status: 'stale',
      publicUrl: 'http://dr.test',
      controls: [control(1)],
    })
    renderWithQueryClient(
      <DecoderRingControls functionId={7} functionIds={[7]} fismaSystemId={1} />
    )
    expect(
      await screen.findByText(
        "Decoder Ring isn't responding; showing the last copy."
      )
    ).toBeInTheDocument()
    expect(await chip('AC-01 Control 1')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Export controls' })
    ).not.toBeInTheDocument()
  })

  it('hides the not-required controls again on the next question', async () => {
    const controls = [control(1, ['Low']), control(3, ['High'])]
    get.mockResolvedValue({
      data: {
        data: {
          status: 'ok',
          profile: { level: 'Low', hva: false, source: 'system' },
          publicUrl: 'http://dr.test',
          functions: { 7: { controls }, 8: { controls } },
        },
      },
    })
    const { rerender } = renderWithQueryClient(
      <DecoderRingControls
        functionId={7}
        functionIds={[7, 8]}
        fismaSystemId={1}
      />
    )
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'Show 1 not required for this system',
      })
    )
    await openExport()
    expect(
      screen.getByRole('menuitem', { name: /^Download 2 controls/ })
    ).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')

    rerender(
      <DecoderRingControls
        functionId={8}
        functionIds={[7, 8]}
        fismaSystemId={1}
      />
    )
    expect(
      await screen.findByRole('button', {
        name: 'Show 1 not required for this system',
      })
    ).toBeInTheDocument()
    await openExport()
    expect(
      screen.getByRole('menuitem', { name: /^Download 1 control/ })
    ).toBeInTheDocument()
  })
})
