/**
 * Central definitions for API endpoint paths and TanStack Query cache keys.
 *
 * `apiPaths` gives each backend endpoint one canonical spelling and owns
 * dynamic path/query construction so callers do not duplicate URL strings.
 * `queryKeys` mirrors those resources as hierarchical cache identifiers,
 * allowing related queries to be invalidated together after server writes.
 *
 * This module names requests and cached resources only. Axios remains the
 * transport, and callers still own request configuration and error handling.
 *
 * @module api/keys
 */
type ApiId = string | number
type QueryValue = string | number | boolean | null | undefined

/**
 * Appends encoded query values to an API path. Array values intentionally use
 * repeated parameters because the export endpoint expects `fsids=1&fsids=2`.
 *
 * Encoding note: URLSearchParams uses form-style query encoding, including
 * `+` for spaces. Keep free-text parameters in Axios `params` unless a path
 * factory specifically needs to own their serialized representation.
 */
function withQuery(
  path: string,
  values: Record<string, QueryValue | readonly ApiId[]>
): string {
  const query = new URLSearchParams()

  Object.entries(values).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((item) => query.append(key, String(item)))
    } else if (value !== undefined && value !== null) {
      query.set(key, String(value))
    }
  })

  const encoded = query.toString()
  return encoded ? `${path}?${encoded}` : path
}

/**
 * The three dimensions of a `/scores/aggregate` request. Every combination is
 * a distinct response, so path and cache key are built from one shared shape
 * to keep them in lockstep.
 *
 * Omitting `datacallId` is meaningful, not a mistake: the endpoint then
 * returns one row per (datacall, system) pair, which is the full historical
 * series. That request is expensive server-side - see `history`.
 */
type ScoreAggregateParams = {
  datacallId?: ApiId
  systemId?: ApiId
  includePillars?: boolean
}

function scoresAggregatePath(params: ScoreAggregateParams): string {
  return withQuery('/scores/aggregate', {
    datacallid: params.datacallId,
    fismasystemid: params.systemId,
    // Omit rather than send `false`, matching fismaSystems.list.
    include_pillars: params.includePillars || undefined,
  })
}

/**
 * Canonical API paths. Callers may continue using Axios directly, but endpoint
 * spelling and dynamic path construction live here instead of in each view.
 *
 * Every path starts with `/`, which is safe ONLY because Axios combines it
 * with the deliberately relative `baseURL: 'api/v1/'` by trimming the
 * boundary slashes and concatenating the strings. The resulting request stays
 * relative to the document path, including under `/pr/<repo>/<n>/`. Under
 * `fetch` or `new URL` semantics a leading slash would instead resolve against
 * the origin and silently drop the PR prefix, so do not hand these paths to
 * anything but the shared Axios instance.
 */
export const apiPaths = {
  auth: {
    lookup: '/auth/lookup',
    logout: '/auth/logout',
  },
  datacalls: {
    root: '/datacalls',
    latest: '/datacalls/latest',
    export: (datacallId: ApiId, systemIds: readonly ApiId[] = []) =>
      withQuery(`/datacalls/${datacallId}/export`, { fsids: systemIds }),
  },
  dataCenterEnvironments: '/datacenterenvironments',
  events: {
    root: '/events',
    view: '/events/view',
  },
  fismaSystems: {
    root: '/fismasystems',
    list: (decommissioned = false) =>
      withQuery('/fismasystems', {
        decommissioned: decommissioned || undefined,
      }),
    detail: (systemId: ApiId) => `/fismasystems/${systemId}`,
    questions: (systemId: ApiId, datacallId?: ApiId) =>
      withQuery(`/fismasystems/${systemId}/questions`, {
        datacallid: datacallId,
      }),
    controls: (systemId: ApiId, functionIds: readonly ApiId[]) =>
      withQuery(`/fismasystems/${systemId}/controls`, {
        functionid: functionIds,
      }),
    controlsExport: (
      systemId: ApiId,
      datacallId: ApiId,
      functionId?: ApiId,
      neededOnly = false
    ) =>
      withQuery(`/fismasystems/${systemId}/controls/export`, {
        datacallid: datacallId,
        functionid: functionId,
        needed: neededOnly ? 'true' : undefined,
      }),
    delegates: (systemId: ApiId) => `/fismasystems/${systemId}/delegates`,
    delegate: (systemId: ApiId, userId: ApiId) =>
      `/fismasystems/${systemId}/delegates/${userId}`,
    delegateCandidates: (systemId: ApiId) =>
      `/fismasystems/${systemId}/delegate-candidates`,
    reactivate: (systemId: ApiId) => `/fismasystems/${systemId}/reactivate`,
    targetMaturity: (systemId: ApiId) =>
      `/fismasystems/${systemId}/target-maturity`,
  },
  functionOptions: (questionId: ApiId) => `/functions/${questionId}/options`,
  insights: '/insights',
  massEmails: '/massemails',
  opdivs: {
    root: '/opdivs',
    detail: (opdivId: ApiId) => `/opdivs/${opdivId}`,
    systemDelegateEnabled: (opdivId: ApiId) =>
      `/opdivs/${opdivId}/system-delegate-enabled`,
  },
  questionnaireVersions: '/questionnaire-versions',
  scores: {
    root: '/scores',
    detail: (scoreId: ApiId) => `/scores/${scoreId}`,
    confirm: (scoreId: ApiId) => `/scores/${scoreId}/confirm`,
    revisions: (scoreId: ApiId) => `/scores/${scoreId}/revisions`,
    undo: (scoreId: ApiId) => `/scores/${scoreId}/revisions/undo`,
    list: (
      datacallId: ApiId,
      systemId: ApiId | undefined,
      includeFunctionOption = false
    ) =>
      withQuery('/scores', {
        datacallid: datacallId,
        // Preserve the pre-factory URL contract: an unexpectedly missing
        // system id must be rejected by the API, not broaden into all systems.
        fismasystemid: String(systemId),
        include: includeFunctionOption ? 'functionoption' : undefined,
      }),
    aggregate: (params: ScoreAggregateParams = {}) =>
      scoresAggregatePath(params),
    aggregateByDatacall: (datacallId: ApiId) =>
      scoresAggregatePath({ datacallId }),
    // `systemId` is temporarily optional while the current questionnaire
    // context is being migrated; retain its existing request shape until the
    // query layer gives that state an explicit enabled guard.
    aggregateBySystem: (systemId: ApiId | undefined) =>
      scoresAggregatePath({
        systemId: String(systemId),
        includePillars: true,
      }),
    /**
     * Full per-cycle series across every data call. Spans every scored
     * (system, call) pair server-side, so treat it as a lazy request and
     * never combine it with `includePillars`.
     */
    history: () => scoresAggregatePath({}),
    progress: (datacallId: ApiId) =>
      withQuery('/scores/progress', { datacallid: datacallId }),
    diff: (fromDatacallId: ApiId, toDatacallId: ApiId, systemId: ApiId) =>
      withQuery('/scores/diff', {
        from: fromDatacallId,
        to: toDatacallId,
        fismasystemid: systemId,
      }),
  },
  systemAttributes: '/systemattributes',
  systemEnrichment: (fismaUid: ApiId) => `/systemenrichment/${fismaUid}`,
  users: {
    root: '/users',
    current: '/users/current',
    detail: (userId: ApiId) => `/users/${userId}`,
    restore: (userId: ApiId) => `/users/${userId}/restore`,
    assignedOpdivs: (userId: ApiId) => `/users/${userId}/assignedopdivs`,
    opdivs: (userId: ApiId) => `/users/${userId}/opdivs`,
    assignedFismaSystems: (userId: ApiId) =>
      `/users/${userId}/assignedfismasystems`,
    assignedFismaSystem: (userId: ApiId, systemId: ApiId) =>
      `/users/${userId}/assignedfismasystems/${systemId}`,
    assignableFismaSystems: (userId: ApiId) =>
      `/users/${userId}/assignablefismasystems`,
  },
} as const

/**
 * Normalizes an id for use inside a cache key.
 *
 * `hashKey` stringifies keys, so the number 42 and the string '42' hash to
 * different entries for the same URL and an invalidation of one would miss the
 * other. Route params arrive as strings while most callers hold numbers, so
 * both spellings exist in the codebase. Collapsing to a string here keeps one
 * resource on one cache entry.
 *
 * @param id - The identifier to normalize, or undefined for an absent one.
 * @returns The id as a string, or undefined when no id was given.
 */
function keyId(id: ApiId): string
function keyId(id: ApiId | undefined): string | undefined
function keyId(id: ApiId | undefined): string | undefined {
  return id === undefined ? undefined : String(id)
}

/**
 * Cache key for `/scores/aggregate`, carrying all three request dimensions.
 *
 * `includePillars` is part of the key on purpose: the pillar-bearing and
 * pillar-free responses for the same data call are different payloads, and
 * keying them together would let whichever landed second win, so a consumer
 * reading `pillarscores` would intermittently see `undefined`.
 */
function scoresAggregateKey(params: ScoreAggregateParams) {
  return [
    'scores',
    'aggregate',
    {
      datacallId: keyId(params.datacallId),
      systemId: keyId(params.systemId),
      includePillars: params.includePillars === true,
    },
  ] as const
}

/**
 * Hierarchical TanStack Query keys. Parameters that affect a response remain
 * structured values so broad prefixes can invalidate related cached reads.
 * Identifiers pass through `keyId` so a numeric and a string spelling of the
 * same id share one cache entry.
 */
export const queryKeys = {
  datacalls: {
    all: ['datacalls'] as const,
    list: () => ['datacalls', 'list'] as const,
  },
  dataCenterEnvironments: {
    all: ['data-center-environments'] as const,
    list: () => ['data-center-environments', 'list'] as const,
  },
  events: {
    all: ['events'] as const,
    list: (params: Record<string, QueryValue>) =>
      ['events', 'list', params] as const,
  },
  fismaSystems: {
    all: ['fisma-systems'] as const,
    lists: () => ['fisma-systems', 'list'] as const,
    list: (decommissioned = false) =>
      ['fisma-systems', 'list', { decommissioned }] as const,
    details: () => ['fisma-systems', 'detail'] as const,
    detail: (systemId: ApiId) =>
      ['fisma-systems', 'detail', keyId(systemId)] as const,
    questions: (systemId: ApiId, datacallId?: ApiId) =>
      [
        'fisma-systems',
        'detail',
        keyId(systemId),
        'questions',
        { datacallId: keyId(datacallId) },
      ] as const,
    controls: (systemId: ApiId, functionIds: readonly ApiId[]) =>
      [
        'fisma-systems',
        'detail',
        keyId(systemId),
        'controls',
        { functionIds: functionIds.map((id) => keyId(id)) },
      ] as const,
    delegates: (systemId: ApiId) =>
      ['fisma-systems', 'detail', keyId(systemId), 'delegates'] as const,
    // Prefix over every search term, so a roster write can invalidate all
    // cached candidate lists for the system at once.
    delegateCandidateLists: (systemId: ApiId) =>
      [
        'fisma-systems',
        'detail',
        keyId(systemId),
        'delegate-candidates',
      ] as const,
    delegateCandidates: (systemId: ApiId, search = '') =>
      [
        'fisma-systems',
        'detail',
        keyId(systemId),
        'delegate-candidates',
        { search },
      ] as const,
  },
  functionOptions: (questionId: ApiId) =>
    ['functions', keyId(questionId), 'options'] as const,
  insights: (systemId: ApiId) =>
    ['insights', { systemId: keyId(systemId) }] as const,
  opdivs: {
    all: ['opdivs'] as const,
    list: (includeInactive = false) =>
      ['opdivs', 'list', { includeInactive }] as const,
  },
  questionnaireVersions: {
    all: ['questionnaire-versions'] as const,
    list: () => ['questionnaire-versions', 'list'] as const,
  },
  scores: {
    all: ['scores'] as const,
    detail: (scoreId: ApiId) => ['scores', 'detail', keyId(scoreId)] as const,
    // Hangs off the detail segment so invalidating a score also drops its
    // history, matching the fisma-systems delegates sub-resource shape.
    revisions: (scoreId: ApiId) =>
      ['scores', 'detail', keyId(scoreId), 'revisions'] as const,
    list: (datacallId: ApiId, systemId: ApiId, includeFunctionOption = false) =>
      [
        'scores',
        'list',
        {
          datacallId: keyId(datacallId),
          systemId: keyId(systemId),
          includeFunctionOption,
        },
      ] as const,
    aggregate: (params: ScoreAggregateParams = {}) =>
      scoresAggregateKey(params),
    aggregateByDatacall: (datacallId: ApiId) =>
      scoresAggregateKey({ datacallId }),
    aggregateBySystem: (systemId: ApiId) =>
      scoresAggregateKey({ systemId, includePillars: true }),
    /** Key for {@link apiPaths.scores.history} - the same request as
     *  `aggregate({})`, named for the trend chart that reads it. */
    history: () => scoresAggregateKey({}),
    progress: (datacallId: ApiId) =>
      ['scores', 'progress', { datacallId: keyId(datacallId) }] as const,
    diff: (fromDatacallId: ApiId, toDatacallId: ApiId, systemId: ApiId) =>
      [
        'scores',
        'diff',
        {
          fromDatacallId: keyId(fromDatacallId),
          toDatacallId: keyId(toDatacallId),
          systemId: keyId(systemId),
        },
      ] as const,
  },
  systemAttributes: (selectableOnly = true) =>
    ['system-attributes', { selectableOnly }] as const,
  systemEnrichment: (fismaUid: ApiId) =>
    ['system-enrichment', keyId(fismaUid)] as const,
  users: {
    all: ['users'] as const,
    list: (deleted = false) => ['users', 'list', { deleted }] as const,
    detail: (userId: ApiId) => ['users', 'detail', keyId(userId)] as const,
    assignedOpdivs: (userId: ApiId) =>
      ['users', 'detail', keyId(userId), 'assigned-opdivs'] as const,
    assignedFismaSystems: (userId: ApiId) =>
      ['users', 'detail', keyId(userId), 'assigned-fisma-systems'] as const,
    assignableFismaSystems: (userId: ApiId) =>
      ['users', 'detail', keyId(userId), 'assignable-fisma-systems'] as const,
  },
} as const
