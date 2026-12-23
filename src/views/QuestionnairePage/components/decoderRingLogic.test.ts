import {
  exportUrls,
  isNistCatalog,
  nextLevelControls,
} from './decoderRingLogic'

const control = (
  n: string,
  maturities: string[],
  baselines = ['Low', 'Moderate', 'High']
) => ({
  controlNumber: n,
  oscalId: null,
  title: n,
  parentControlNumber: null,
  maturities,
  baselines,
})

describe('nextLevelControls', () => {
  const controls = [
    control('TRAD', ['TRADITIONAL']),
    control('INIT', ['INITIAL']),
    control('ADV', ['ADVANCED']),
    control('OPT', ['OPTIMAL']),
    control('ADV-HIGH-ONLY', ['ADVANCED'], ['High']),
  ]
  const moderate = { level: 'Moderate' as const, hva: false }

  it('picks the levels above the answer, up to the FIPS target', () => {
    // Moderate expects Advanced (3); answered Traditional (1).
    expect([...nextLevelControls(controls, moderate, 1)]).toEqual([
      'INIT',
      'ADV',
    ])
  })
  it('targets Optimal for an HVA, whatever its FIPS level', () => {
    const lowHva = { level: 'Low' as const, hva: true }
    expect([...nextLevelControls(controls, lowHva, 2)]).toEqual(['ADV', 'OPT'])
  })
  it('leaves out controls the system does not need', () => {
    expect(nextLevelControls(controls, moderate, 2).has('ADV-HIGH-ONLY')).toBe(
      false
    )
  })
  it('leaves out controls whose need ZTMF cannot tell', () => {
    const unsure = [
      control('PRIVACY', ['INITIAL'], ['Privacy']),
      control('HVA', ['INITIAL'], ['HVA']),
    ]
    expect(nextLevelControls(unsure, { level: 'Low', hva: null }, 1).size).toBe(
      0
    )
  })
  it('is empty at or above the target', () => {
    expect(nextLevelControls(controls, moderate, 3).size).toBe(0)
    expect(nextLevelControls(controls, moderate, 4).size).toBe(0)
  })
  it('reaches Optimal for a High system', () => {
    expect([
      ...nextLevelControls(controls, { level: 'High', hva: false }, 3),
    ]).toEqual(['OPT'])
  })
  it('is empty without a FIPS level', () => {
    expect(nextLevelControls(controls, null, 1).size).toBe(0)
  })
})

describe('exportUrls', () => {
  it('picks exactly these controls, without bringing enhancements along', () => {
    const { file, page } = exportUrls('http://dr.test', [
      control('AC-02', []),
      control('AC-02(01)', []),
    ])
    const fileUrl = new URL(file)
    expect(fileUrl.origin + fileUrl.pathname).toBe('http://dr.test/api/export')
    expect(fileUrl.searchParams.get('pick')).toBe('AC-02,AC-02(01)')
    expect(fileUrl.searchParams.get('enhancements')).toBe('without')
    expect(fileUrl.searchParams.get('format')).toBe('xlsx')

    const pageUrl = new URL(page)
    expect(pageUrl.origin + pageUrl.pathname).toBe('http://dr.test/export')
    expect(pageUrl.searchParams.get('pick')).toBe('AC-02,AC-02(01)')
    expect(pageUrl.searchParams.get('enhancements')).toBe('without')
    expect(pageUrl.searchParams.has('format')).toBe(false)
  })
})

describe('isNistCatalog', () => {
  it('is NIST only for a NIST catalog key', () => {
    expect(isNistCatalog('nist-800-53-r5')).toBe(true)
    expect(isNistCatalog('cms-ars-5.2')).toBe(false)
    expect(isNistCatalog(undefined)).toBe(false)
  })
})
