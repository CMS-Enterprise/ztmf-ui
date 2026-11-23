import { nextLevelControls } from './decoderRingLogic'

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
