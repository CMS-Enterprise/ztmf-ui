import {
  toSlug,
  addSpace,
  relativeTimeFrom,
  groupQuestionsByPillar,
  buildQuestionNav,
  indexQuestionsByFunction,
} from './helpers'
import type { FismaQuestion } from '@/types'

describe('toSlug', () => {
  test('splits CamelCase into hyphenated lowercase', () => {
    expect(toSlug('ApplicationsAndWorkloads')).toBe(
      'applications-and-workloads'
    )
    expect(toSlug('AppInventory')).toBe('app-inventory')
  })

  test('converts whitespace to hyphens', () => {
    expect(toSlug('Cross Cutting')).toBe('cross-cutting')
  })

  test('passes through already-lowercase tokens unchanged', () => {
    expect(toSlug('data')).toBe('data')
  })
})

describe('addSpace', () => {
  // Unspaced names paired with the label the JSDoc rules produce. Grouped by
  // topic; the shared table at the bottom also checks spacing on all of them.
  const camelCases: Array<[string, string]> = [
    ['AppInventory', 'App Inventory'],
    ['CrossCutting', 'Cross Cutting'],
    ['SecureDevDeployWorkflow', 'Secure Dev Deploy Workflow'],
    ['Tier2Access', 'Tier2 Access'],
    ['Data', 'Data'],
    ['Logging', 'Logging'],
  ]

  const mixedCaseWords: Array<[string, string]> = [
    ['SaaS', 'SaaS'],
    ['PaaS', 'PaaS'],
    ['IaaS', 'IaaS'],
    // A mixed-case word that ends in a capital is split from the next word.
    ['SaaSIdentity', 'SaaS Identity'],
    ['CloudSaaSGovernance', 'Cloud SaaS Governance'],
    ['ManagedSaaS', 'Managed SaaS'],
    ['PaaSPlatform', 'PaaS Platform'],
    ['ManagedIaaSHosting', 'Managed IaaS Hosting'],
    ['DevSecOpsSaaSTools', 'Dev Sec Ops SaaS Tools'],
    ['DevSecOps', 'Dev Sec Ops'],
    ['iOSDevices', 'iOSDevices'],
  ]

  const acronyms: Array<[string, string]> = [
    ['NPEs', 'NPEs'],
    ['VMs', 'VMs'],
    ['APIs', 'APIs'],
    // No split before an acronym: the capital after "d" is not followed by a
    // lowercase letter.
    ['ManagedAPIs', 'ManagedAPIs'],
  ]

  const ampersands: Array<[string, string]> = [
    ['R&D', 'R&D'],
    ['Risk&Compliance', 'Risk & Compliance'],
    ['RiskManagement&Compliance', 'Risk Management & Compliance'],
    ['R&DGovernance', 'R&DGovernance'],
    ['EnterpriseR&D', 'EnterpriseR&D'],
    ['R&DEnterpriseGovernance', 'R&DEnterprise Governance'],
    ['Identity&APIs', 'Identity & APIs'],
    ['APIs&Identity', 'APIs & Identity'],
    ['API&Identity', 'API&Identity'],
  ]

  const hyphens: Array<[string, string]> = [
    ['Application-SecurityTesting', 'Application - Security Testing'],
    ['Authentication-NPEs', 'Authentication - NPEs'],
    ['ComplianceMonitoring-VMs', 'Compliance Monitoring - VMs'],
    ['IdentityStores-APIs', 'Identity Stores - APIs'],
    ['AccessAuthorization-API', 'Access Authorization - API'],
    ['Cross-Governance', 'Cross - Governance'],
    ['Application-SaaSIdentity', 'Application - SaaS Identity'],
  ]

  test.each(camelCases)('splits CamelCase name %s as %s', (input, expected) => {
    expect(addSpace(input)).toBe(expected)
  })

  test.each(mixedCaseWords)(
    'keeps mixed-case word whole in %s as %s',
    (input, expected) => {
      expect(addSpace(input)).toBe(expected)
    }
  )

  test.each(acronyms)('keeps acronym whole in %s as %s', (input, expected) => {
    expect(addSpace(input)).toBe(expected)
  })

  test.each(ampersands)('formats "&" in %s as %s', (input, expected) => {
    expect(addSpace(input)).toBe(expected)
  })

  test.each(hyphens)(
    'puts spaces around the hyphen in %s as %s',
    (input, expected) => {
      expect(addSpace(input)).toBe(expected)
    }
  )

  test.each([
    'Station Cross-Cutting Controls',
    'Fire-Control Application Security',
    'R&D Enterprise Governance',
    'Risk & Compliance',
    'Risk &Compliance',
    'SaaS Identity',
    'Cloud SaaSGovernance',
    'Managed SaaS',
    'AppInventory Overview',
  ])('returns name that already has spaces as given: %s', (input) => {
    expect(addSpace(input)).toBe(input)
  })

  test.each([
    ...camelCases,
    ...mixedCaseWords,
    ...acronyms,
    ...ampersands,
    ...hyphens,
  ])('leaves no double, leading or trailing space in %s', (input) => {
    const result = addSpace(input)
    expect(result).not.toContain('  ')
    expect(result).toBe(result.trim())
  })
})

describe('relativeTimeFrom', () => {
  // relativeTimeFrom calls Date.now() at runtime, so freeze the clock
  // around each case to assert against a known reference.
  const FIXED_NOW = new Date('2026-06-25T12:00:00Z').getTime()
  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(FIXED_NOW)
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  test('"just now" for under 30 seconds ago', () => {
    expect(relativeTimeFrom(new Date(FIXED_NOW - 5_000))).toBe('just now')
    expect(relativeTimeFrom(new Date(FIXED_NOW - 29_000))).toBe('just now')
  })

  test('"1 min ago" for the 30-90 second band', () => {
    expect(relativeTimeFrom(new Date(FIXED_NOW - 30_000))).toBe('1 min ago')
    expect(relativeTimeFrom(new Date(FIXED_NOW - 89_000))).toBe('1 min ago')
  })

  test('"N min ago" for the under-hour band', () => {
    expect(relativeTimeFrom(new Date(FIXED_NOW - 5 * 60_000))).toBe('5 min ago')
    expect(relativeTimeFrom(new Date(FIXED_NOW - 59 * 60_000))).toBe(
      '59 min ago'
    )
  })

  test('"N hr ago" for under-day band', () => {
    expect(relativeTimeFrom(new Date(FIXED_NOW - 2 * 3600_000))).toBe(
      '2 hr ago'
    )
    expect(relativeTimeFrom(new Date(FIXED_NOW - 23 * 3600_000))).toBe(
      '23 hr ago'
    )
  })

  test('falls back to a localized date string for anything 24h+ old', () => {
    const out = relativeTimeFrom(new Date(FIXED_NOW - 25 * 3600_000))
    // The locale-specific format varies by runtime; assert it is not one of
    // the relative buckets and that it contains a year (a reliable invariant
    // for the dateStyle: 'medium' format).
    expect(out).not.toMatch(/ago$|^just now$/)
    expect(out).toMatch(/2026/)
  })

  test('clamps a future Date to "just now" rather than going negative', () => {
    expect(relativeTimeFrom(new Date(FIXED_NOW + 10_000))).toBe('just now')
  })
})

describe('groupQuestionsByPillar', () => {
  let nextId = 0

  const makeQuestion = (pillarName: string, fnName: string): FismaQuestion => {
    nextId += 1
    return {
      questionid: nextId,
      question: '',
      notesprompt: '',
      pillar: { pillarid: 0, pillar: pillarName, order: 0 },
      function: {
        functionid: nextId,
        function: fnName,
        description: '',
        datacenterenvironment: '',
        order: 0,
      },
    }
  }

  test('keeps pillars in the order the API returned them', () => {
    const grouped = groupQuestionsByPillar([
      makeQuestion('Devices', 'PolicyEnforcement'),
      makeQuestion('Identity', 'Authentication-Users'),
    ])

    expect(grouped.map((c) => c.name)).toEqual(['Devices', 'Identity'])
  })

  test('keeps a pillar\u2019s functions in the order the API returned them', () => {
    const grouped = groupQuestionsByPillar([
      makeQuestion('Identity', 'Identity-Governance'),
      makeQuestion('Identity', 'Authentication-Users'),
    ])

    expect(grouped[0].steps.map((s) => s.function.function)).toEqual([
      'Identity-Governance',
      'Authentication-Users',
    ])
  })

  test('ranks a pillar by its first appearance even if rows are interleaved', () => {
    const grouped = groupQuestionsByPillar([
      makeQuestion('Identity', 'Authentication-Users'),
      makeQuestion('Devices', 'PolicyEnforcement'),
      makeQuestion('Identity', 'AccessManagement'),
    ])

    expect(grouped.map((c) => c.name)).toEqual(['Identity', 'Devices'])
    expect(grouped[0].steps).toHaveLength(2)
  })

  test('returns no categories for an empty payload', () => {
    expect(groupQuestionsByPillar([])).toEqual([])
  })

  test('does not mutate the input array', () => {
    const input = [
      makeQuestion('Identity', 'Authentication-Users'),
      makeQuestion('Devices', 'PolicyEnforcement'),
    ]
    const snapshot = [...input]

    groupQuestionsByPillar(input)

    expect(input).toEqual(snapshot)
  })
})

const fq = (
  functionid: number,
  pillar: string,
  questionid = functionid + 100
): FismaQuestion =>
  ({
    questionid,
    question: `Q${functionid}`,
    notesprompt: `N${functionid}`,
    pillar: { pillar },
    function: {
      functionid,
      function: `F${functionid}`,
      description: `D${functionid}`,
    },
  }) as unknown as FismaQuestion

describe('buildQuestionNav', () => {
  test('orders steps by pillar in API order and indexes their positions', () => {
    const nav = buildQuestionNav([
      fq(3, 'Identity'),
      fq(9, 'Devices'),
      fq(1, 'Identity'),
    ])
    expect(nav.categories.map((c) => c.name)).toEqual(['Identity', 'Devices'])
    expect(nav.stepFunctionId).toEqual([3, 1, 9])
    expect(nav.functionIdIdx).toEqual({ 3: 0, 1: 1, 9: 2 })
  })

  test('is empty for no questions', () => {
    expect(buildQuestionNav([])).toEqual({
      categories: [],
      stepFunctionId: [],
      functionIdIdx: {},
    })
  })
})

describe('indexQuestionsByFunction', () => {
  test('keys the card fields by functionid', () => {
    expect(indexQuestionsByFunction([fq(7, 'Data')])).toEqual({
      7: {
        questionid: 107,
        question: 'Q7',
        notesprompt: 'N7',
        description: 'D7',
        pillar: 'Data',
        function: 'F7',
      },
    })
  })
})
