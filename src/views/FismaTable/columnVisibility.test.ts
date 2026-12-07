import { NARROW_HIDDEN_FIELDS, fismaColumnVisibility } from './columnVisibility'

describe('fismaColumnVisibility', () => {
  it('shows every column on a wide window', () => {
    expect(fismaColumnVisibility(false)).toEqual({})
  })

  it('hides exactly the four reference columns on a narrow window', () => {
    expect(fismaColumnVisibility(true)).toEqual({
      datacenterenvironment: false,
      fips: false,
      isso_name: false,
      opdiv: false,
    })
  })

  it('keeps the identity, score, progress and actions columns on a narrow window', () => {
    const model = fismaColumnVisibility(true)
    for (const field of [
      'fismaname',
      'fismaacronym',
      'Score',
      'datacallprogress',
      'actions',
    ]) {
      expect(model).not.toHaveProperty(field)
    }
  })

  it('builds the narrow model from the exported field list', () => {
    expect(Object.keys(fismaColumnVisibility(true)).sort()).toEqual(
      [...NARROW_HIDDEN_FIELDS].sort()
    )
  })
})
