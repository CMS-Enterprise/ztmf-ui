/**
 * Type definitions for the application.
 * @module types
 */

export type AppConfig = AppFeatureFlags & AppEnvironment

export type AppFeatureFlags = {
  IDP_ENABLED: boolean
  // Gates the ZTMF Insights "How to fix" remediation text on the questionnaire.
  // Off everywhere while we decide whether to offer fixes.
  INSIGHTS_SUGGEST_FIX_ENABLED: boolean
  // Shows "View in Decoder Ring" links on a question's controls (ztmf-misc#446).
  // Off until the environment's users are confirmed able to reach decoder ring.
  DECODER_RING_LINKS_ENABLED: boolean
}

// Environment-derived settings. IS_NONPROD gates the development banner; the
// DEV_* overrides let the deployed dev environment inject testing-specific copy
// and contact links at build time without committing them to the repo.
export type AppEnvironment = {
  IS_NONPROD: boolean
  DEV_BANNER_MESSAGE: string
  DEV_FEEDBACK_URL: string
  DEV_CONTACT_EMAIL: string
  // Help page contact address; blank hides the email button.
  HELP_EMAIL: string
}

export type FormField = {
  name: string
  label?: string
  type: string
  required?: boolean
  disabled?: boolean
  multiline?: boolean
  value?: string | number | boolean | null
  component: React.ElementType
}
export type UserRole =
  | 'OWNER'
  | 'HHS_ADMIN'
  | 'HHS_READONLY_ADMIN'
  | 'OPDIV_ADMIN'
  | 'OPDIV_READONLY_ADMIN'
  | 'ISSO'
  | 'ISSM'
  | 'SYSTEM_DELEGATE'

export type OpDiv = {
  opdiv_id: number
  code: string
  name: string
  is_parent: boolean
  active: boolean
  // Per-OpDiv "Add System Delegate Role" capability. NOT NULL on the backend
  // (defaults false), so every OpDiv resolves to a real boolean. Gates the
  // ISSO delegate self-service surface for systems in this OpDiv.
  system_delegate_enabled: boolean
  // Per-OpDiv ZTMF Insights capability. When true, systems in this OpDiv
  // surface the internal insights layer (panel, option badges, suggested
  // justification) in the questionnaire. Backed by opdivs.insights_enabled;
  // the backend serializes it from a nullable column, so treat a missing
  // value as disabled.
  insights_enabled?: boolean | null
}

// A system delegate as returned by GET /fismasystems/:id/delegates (the
// roster). access_expires_at is RFC3339; null means never expires (only
// non-delegate users are null, so a delegate row always carries a date).
export type DelegateRow = {
  userid: string
  fullname: string
  email: string
  access_expires_at: string | null
}

// An attachable delegate candidate from
// GET /fismasystems/:id/delegate-candidates. The backend returns only
// eligible users (already a delegate, in the system's OpDiv, not deleted,
// not already attached), so the picker trusts the list as-is.
export type DelegateCandidate = {
  userid: string
  fullname: string
  email: string
  // The candidate query returns the full user row, so this always arrives
  // (null only for a non-expiring account). Optional here so fixtures can
  // omit it. An expired candidate can still be attached, but stays denied at
  // auth until renewed, so the picker flags it.
  access_expires_at?: string | null
}

// One known datacenter environment from GET /api/v1/datacenterenvironments.
// `datacenterenvironment` is the raw value stored on a system; `category` is
// the reporting bucket the raw value resolves to (and the dropdown label);
// `selectable` marks values offered in the picker (legacy/alias values are
// still returned so existing systems resolve). Rows arrive ordered by `ordr`.
export type DataCenterEnvironment = {
  datacenterenvironment: string
  category: string
  scoring_key: string | null
  selectable: boolean
  ordr: number
}

// One allowed value for an extended-metadata field, from
// GET /api/v1/systemattributes. `field` is the column ("fips", "system_type",
// "cloud_service_model", ...); `value` is a canonical option. `selectable` false
// hides a row from the dropdown. Rows arrive ordered by `ordr`. The endpoint is
// a plain allowed-values list; field help copy lives in the UI, not here.
export type SystemAttribute = {
  field: string
  value: string
  selectable: boolean
  ordr: number
}

export type userData = {
  userid: string
  email: string
  fullname: string
  role: UserRole
  assignedfismasystems?: number[]
  identity_provider?: 'okta' | 'entra'
  assignedopdivids?: number[] | null
}
export type RequestOptions = {
  method: string
  headers: Headers
  redirect: 'follow' | 'error' | 'manual'
}
// One audit-trail row from GET /events. The backend serializes the resource
// column as "type", and resolves the initiating user server-side (ztmf#565):
// a soft-deleted user still resolves, with userdeleted true as the cue to
// mark the retired account.
export type EventWithUser = {
  eventid: number
  userid: string
  action: string
  type: string
  createdat: string
  payload: unknown
  userfullname: string
  useremail: string
  userdeleted: boolean
}

// One page of the audit trail. limit/offset echo what the server actually
// applied after defaulting and clamping; total counts every match.
export type EventsPage = {
  events: EventWithUser[]
  total: number
  limit: number
  offset: number
}

export type FismaSystemType = {
  fismasystemid: number
  fismauid: string
  fismaacronym: string
  fismaname: string
  fismasubsystem: string
  component: string
  mission: string
  fismaimpactlevel: string
  issoemail: string | null
  sdl_sync_enabled: boolean | null
  datacenterenvironment: string
  datacallcontact?: string
  groupacronym?: string
  groupname?: string
  divisionname?: string
  decommissioned: boolean
  decommissioned_date: string | null
  decommissioned_by: string | null
  decommissioned_notes: string | null
  reactivated_by: string | null
  reactivated_date: string | null
  reactivation_notes: string | null
  opdiv_id?: number | null
  // Extended metadata fields, typed and canonicalized by the backend.
  // Enum strings carry a canonical value or null; the tri-state booleans are
  // true / false / null = Unknown; cloud_service_model is a decomposed list.
  //
  // isso_name is asymmetric between read and write, and that asymmetry is the
  // contract. A read may return either the stored override or a name the backend
  // resolved from the ISSO's user record, and the payload does not say which. A
  // write always stores. So echoing back a value the user did not edit converts a
  // resolved name into a permanent stored override for that system, silently, and
  // no server-side rule rejects it.
  //
  // The guarantee therefore lives in this client, by decision rather than by
  // accident: send only the fields the user changed. buildExtendedDiff does that,
  // and it needs a real baseline to work. Any move toward sending the whole
  // object reintroduces the bug with every existing test still green.
  isso_name?: string | null
  hva?: boolean | null
  fips?: string | null
  system_type?: string | null
  cloud_system?: boolean | null
  cloud_service_model?: string[] | null
  cloud_vendor?: string | null
  system_operator?: string | null
  goco_coco_gogo?: string | null
  system_owner?: string | null
  system_owner_email?: string | null
  legacy?: boolean | null
  // Risk-based target maturity (ztmf#398). null = no target asserted yet;
  // the UI presents the Advanced default.
  target_maturity_tier?: string | null
  target_maturity_justification?: string | null
}
export type FismaSystems = {
  fismaSystems: FismaSystemType[]
}

export type functionScores = {
  [key: number]: number
}

export type FismaFunction = {
  functionid: number
  function: string
  description: string
  datacenterenvironment: string
  // Rank among the functions of one question, from functions.ordr. The API
  // already sorts by it; no client code should sort on it.
  order: number
}
export type FismaQuestion = {
  questionid: number
  question: string
  notesprompt: string
  pillar: questionPillar
  function: FismaFunction
}

export type QuestionOption = {
  description: string
  functionid: number
  functionoptionid: number
  optionname: string
  score: number
}

export type questionPillar = {
  pillar: string
  pillarid: number
  order: number
}

export type LastEditedBy = {
  userid: string
  name: string
  email: string
  role?: UserRole
}

/**
 * The answer's review state for its data call (scores.status): 'not_started'
 * = carried forward and untouched this cycle; 'done' = saved or confirmed
 * this cycle. The same persisted fact the Data Call Progress count reads, so
 * badges derived from it cannot disagree with the fraction.
 */
export type ScoreStatus = 'not_started' | 'done'

export type QuestionScores = {
  scoreid: number
  fismasystemid: number
  datecalculated: number
  notes: string
  functionoptionid: number
  datacallid: number
  // Optional: a backend that does not serve it degrades to no carried-forward
  // badges rather than badging everything.
  status?: ScoreStatus
  // Present when fetched with ?include=functionoption; functionid maps the
  // row back to its question.
  functionoption?: QuestionOption
  last_edited_at?: string | null
  last_edited_by?: LastEditedBy | null
  notes_is_ai_summary?: boolean
}

export type Question = {
  questionid: number
  question: string
  notesprompt: string
  description: string
  pillar: string
  function: string
}

export type SystemDetailsModalProps = {
  open: boolean
  onClose: () => void
  system: FismaSystemType | null
}

export type EmailModalProps = {
  openModal: boolean
  closeModal: () => void
}

export type SentEmailDialogProps = {
  openModal: boolean
  closeModal: () => void
  emails: string[]
  group: string
}

export type editSystemModalProps = {
  title: string
  open: boolean
  onClose: (data: FismaSystemType) => void
  system: FismaSystemType | null
  mode: string
  // Datacenter-environment and OpDiv vocabularies for the dropdowns. Passed
  // from Title because the modal renders outside the Outlet and can't read
  // context. Optional so tests can omit them; production callers pass both.
  datacenterEnvironments?: DataCenterEnvironment[]
  opdivs?: OpDiv[]
}

export type datacallModalProps = {
  open: boolean
  onClose: () => void
  // Existing calls, to name the one the new call carries answers from.
  datacalls?: datacall[]
}

export type ScoreData = {
  datacallid: number
  fismasystemid: number
  systemscore: number
}

export type ScoreTier =
  | 'Optimal'
  | 'Advanced'
  | 'Initial'
  | 'Traditional'
  | 'Not Assessed'

export type PillarScore = {
  pillarid: number
  pillar: string
  score: number
  tier?: ScoreTier
}

export type ScoreAggregate = {
  datacallid: number
  fismasystemid: number
  systemscore: number
  systemtier?: ScoreTier
  pillarscores?: PillarScore[]
}

// Per-system score lookup shape passed from Home.tsx down to the list
// views. Carries the authoritative tier string alongside the numeric
// score so downstream cells do not have to re-derive a tier label from
// the number. `tier` is optional to keep the type honest during the
// brief cutover window when an older backend has not yet shipped tier
// strings.
export type SystemScoreEntry = {
  score: number
  tier?: ScoreTier
}

// One system's questionnaire progress within a data call, as returned by
// GET /scores/progress. "Updated" counts answers genuinely touched this
// cycle - answers pre-populated from the previous data call do not count
// until a user saves them, so a carried-over untouched questionnaire reads
// as not updated (ztmf#299).
export type ScoreProgress = {
  fismasystemid: number
  questionsexpected: number
  // Distinct applicable questions with an answer at all, any status (ztmf#437).
  // The completion signal a closed call needs: imported/carried answers are
  // answered but never "updated this cycle".
  questionsanswered: number
  questionsupdated: number
  lastupdatedat?: string | null
  updatedsincestart: boolean
}

export type QuestionChoice = {
  label: string
  value: number
  // Maturity score (1-4) of this answer option. Carried so the radio group can
  // match an option against a ZTMF Insight's suggested/prior score for badging.
  score?: number
  defaultChecked?: boolean
}
export type users = {
  assignedfismasystems: number[]
  assignedopdivids?: number[] | null
  email: string
  fullname: string
  role: UserRole
  userid: string
  deleted?: boolean
  isNew?: boolean
  identity_provider?: 'okta' | 'entra'
  // Most recent recorded activity (incl. sign-ins), list endpoint only.
  // null = no activity recorded since tracking began (2026-08-06), which for
  // older accounts is NOT the same as "never signed in" - keep any empty-state
  // wording neutral. /users/current always returns null for this field.
  last_seen?: string | null
  // Time-boxed access expiry, RFC3339. A backend CHECK constrains it to
  // SYSTEM_DELEGATE rows, so it is null for every other role - absence means
  // "does not expire", not "expiry unknown".
  access_expires_at?: string | null
}

/** How often a data call's series runs. Picks the trend series it joins. */
export type DatacallCadence = 'annual' | 'quarterly'

export type datacall = {
  datacallid: number
  // Free-text title. Display only: nothing reads a year or cadence out of it.
  datacall: string
  datecreated: string
  deadline: string
  // Four-digit fiscal year the call belongs to, e.g. 2026.
  fiscal_year: number
  cadence: DatacallCadence
  // Absent until the API pins calls to a version (ztmf-misc#397).
  questionnaire_versionid?: number
}

export type QuestionnaireVersion = {
  versionid: number
  label: string
  state: 'draft' | 'published' | 'archived'
  parent_versionid: number | null
  createdat: string
  publishedat: string | null
}

export type FormValidType = {
  [key: string]: boolean
}

export type FormValidHelperText = {
  [key: string]: string
}

export type FismaTableProps = {
  scores: Record<number, SystemScoreEntry>
  /**
   * Currently selected row ids (fismasystemid). When provided alongside
   * onSelectionChange, the table renders selection checkboxes. The parent
   * owns the state so other actions (e.g. Export CSV) can read it.
   */
  selectedRows?: number[]
  /** Called when the user toggles row selection. */
  onSelectionChange?: (ids: number[]) => void
  // Per-system questionnaire progress for the active data call, keyed by
  // fismasystemid. Optional so the table degrades to a dash column if
  // the progress fetch fails - score display must not depend on it.
  progress?: Record<number, ScoreProgress>
  // Which active data call(s) each system has scores in, keyed by
  // fismasystemid, so per-row actions target the system's own call.
  systemCallMap?: Record<number, number[]>
  // The single call chosen for each system's dashboard row (most-recently-updated),
  // used so Pillar Scores opens on the same call the table is displaying.
  chosenCallMap?: Record<number, number>
  /** Controls the "Not updated only" filter when set; uncontrolled otherwise. */
  notUpdatedOnly?: boolean
  onNotUpdatedOnlyChange?: (value: boolean) => void
}

export type ThemeColor =
  | 'primary'
  | 'secondary'
  | 'error'
  | 'warning'
  | 'info'
  | 'success'

export type ThemeSkin = 'filled' | 'light' | 'light-static'

// One CFACTS roster entry. The pipeline drops null keys from
// the payload, so any of the three fields can be absent on a given entry.
export type EnrichmentContact = {
  role?: string | null
  name?: string | null
  email?: string | null
}

export type SystemEnrichmentType = {
  fisma_uuid: string
  fisma_acronym: string
  authorization_package_name: string | null
  // CFACTS-reported data center environment (ztmf#239). Provisional payload
  // key: absent until the ztmf-insights pipeline ships the field.
  data_center_environment?: string | null
  primary_isso_name: string | null
  primary_isso_email: string | null
  // Full CFACTS role-labeled roster. Absent on systems with no
  // CFACTS roster and on payloads synced before the pipeline shipped the key,
  // in which case the primary_isso_* pair above is the fallback display.
  contacts?: EnrichmentContact[] | null
  is_active: boolean | null
  is_retired: boolean | null
  is_decommissioned: boolean | null
  lifecycle_phase: string | null
  component_acronym: string | null
  division_name: string | null
  group_acronym: string | null
  group_name: string | null
  ato_expiration_date: string | null
  decommission_date: string | null
  last_modified_date: string | null
  synced_at: string
}

export type ScoreDiffSide = {
  scoreid: number
  functionoptionid: number
  optionname: string
  score: number
  notes: string | null
  notes_is_ai_summary?: boolean
}

export type ScoreDiffEntry = {
  fismasystemid: number
  functionid: number
  // The question's identity across questionnaire versions (ztmf-misc#395).
  root_functionid: number
  pillarid: number | null
  pillar: string | null
  function: string
  question: string
  from: ScoreDiffSide | null
  to: ScoreDiffSide | null
  changed_at?: string
  changed_by?: {
    userid: string
    name: string
    email: string
    role: string
  }
}

// ── ZTMF Insights (GET /api/v1/insights) ───────────────────────────────
// Evidence-backed maturity suggestion per system x question, synced daily
// from Snowflake. The endpoint returns [] for every "should not show" case
// (OpDiv not enabled, caller not entitled, not yet synced), so the UI is
// driven purely off row presence - see InsightsPanel.
//
// `payload` is an opaque, additive document owned by the pipeline. Treat
// every key as optional and render defensively; the string index signature
// keeps forward-added keys type-safe without an API change here.

// One affected host for a Hardenize finding. `domain` is always present;
// `detail` (specific error text) is present ~half the time and may be plain
// text or a stringified JSON object.
export type InsightHardenizeInstance = {
  domain?: string
  detail?: string
}

// One structured finding, shared across all sources (Kion / SecurityHub /
// Hardenize). title/description/remediation are seeded from the findings
// dictionary and may be null; instances is Hardenize-only (affected domains).
export type InsightFinding = {
  id?: string
  title?: string
  description?: string
  remediation?: string
  severity?: string
  nist_controls?: string
  // Maturity tier (1-4) of the check. Present on passing-check entries
  // (`{source}_passing`); the tier that failed/passed is what drives the score.
  level?: number | null
  instances?: InsightHardenizeInstance[]
}

export type InsightFindings = {
  kion?: InsightFinding[]
  sechub?: InsightFinding[]
  hardenize?: InsightFinding[]
}

export type InsightPayload = {
  // The suggestion
  suggested_score?: number | null
  suggested_label?: string | null
  evidence_sources?: string | null
  score_floor_source?: string | null
  score_direction?: string | null

  // Prior self-reported score (for comparison)
  last_score?: number | null
  last_score_label?: string | null
  last_score_date?: string | null
  last_score_notes?: string | null
  last_datacall?: string | null

  // Per-source suggested scores + availability flags
  has_kion_data?: boolean
  kion_suggested_score?: number | null
  kion_suggested_label?: string | null
  kion_remediation?: string | null

  has_sechub_data?: boolean
  sechub_suggested_score?: number | null
  sechub_suggested_label?: string | null
  sechub_remediation?: string | null

  has_hardenize_data?: boolean
  hardenize_suggested_score?: number | null
  hardenize_suggested_label?: string | null
  hardenize_remediation?: string | null

  cfacts_suggested_score?: number | null
  cfacts_suggested_label?: string | null
  cfacts_auth_methods?: string | null
  cfacts_reasoning?: string | null

  ars_maturity?: number | string | null
  ars_control_score?: number | null
  ars_controls_total?: number | null
  ars_controls_satisfied?: number | null
  // The actual ARS control IDs behind the counts. Additive passthrough from the
  // pipeline; may be undefined (before it ships / on non-ARS questions), null,
  // or []. `ars_satisfied_controls` length == `ars_controls_satisfied`.
  ars_satisfied_controls?: string[] | null
  // Applicable-but-not-satisfied controls (applicable − satisfied). Informational,
  // rendered greyed - distinct from `ars_failing_controls` (explicit fails).
  // satisfied + not_satisfied == ars_controls_total when the pipeline emits them.
  ars_not_satisfied_controls?: string[] | null
  ars_failing_controls?: string[] | null

  findings?: InsightFindings
  // Passing checks per source (counterpart to the failing-only `findings`).
  // Same InsightFinding shape (id, nist_controls, description, level); severity
  // omitted (a pass isn't a severity event). Kion is live; sechub/hardenize land
  // later in the identical shape.
  kion_passing?: InsightFinding[]
  sechub_passing?: InsightFinding[]
  hardenize_passing?: InsightFinding[]

  // FIPS maturity baseline (ztmf-ui#547). `fips_ceiling` is the highest maturity
  // tier this system's FIPS impact level needs (Low→2, Moderate→3, High/HVA→4);
  // an answer option scoring above it is "above baseline" - warned but still
  // selectable. `fips_impact_level` drives the "FIPS LOW" badge / divider text.
  // Fallback for a system with no FIPS on file: level null + ceiling 4, so the
  // rule (score > ceiling) warns on nothing and the UI never breaks.
  fips_impact_level?: 'Low' | 'Moderate' | 'High' | null
  fips_ceiling?: number | null

  // Additive: the pipeline may add keys at any time.
  [key: string]: unknown
}

export type Insight = {
  fismasystemid: number
  questionid: number
  payload: InsightPayload
  synced_at: string
}

// ── Score revisions (GET /api/v1/scores/{scoreid}/revisions) ───────────
// Append-only answer history (ztmf-misc#391). A revision records both sides
// of one change, so the drawer can show before → after without reconstructing
// anything client-side.
//
// Undo is head-only: the server marks every other row `undoable: false` and
// supplies the `reason` verbatim. The client renders that string and never
// re-derives the policy, which is what keeps one copy of the rules.

/** What produced a revision. 'translate' is reserved for ztmf-misc#397. */
export type ScoreRevisionKind =
  | 'create'
  | 'update'
  | 'confirm'
  | 'undo'
  | 'translate'

/**
 * One side of a change. Deliberately NOT ScoreDiffSide: that type requires
 * optionname and score, which a revision omits when the catalog row it named
 * has since been deleted - score_revisions carries no FK to the catalog so
 * that history survives its edits.
 */
export type ScoreRevisionSide = {
  functionoptionid: number
  optionname?: string
  score?: number
  notes: string | null
  notes_is_ai_summary: boolean
  status: ScoreStatus
}

export type ScoreRevision = {
  revisionid: number
  scoreid: number
  revision_no: number
  kind: ScoreRevisionKind
  createdat: string
  actor?: LastEditedBy
  /** null exactly when kind is 'create' - there is no earlier value. */
  prev: ScoreRevisionSide | null
  new: ScoreRevisionSide
  undoes_revisionid?: number
  undoable: boolean
  /** Present exactly when undoable is false. Rendered verbatim. */
  reason?: string
}

/**
 * The head is projected separately from the list because it is the only part
 * the strip reads: its revisionid is the optimistic-concurrency token and its
 * kind decides the button label.
 */
export type ScoreRevisionHead = {
  revisionid: number
  revision_no: number
  kind: ScoreRevisionKind
  undoable: boolean
  reason?: string
}

export type ScoreHistory = {
  scoreid: number
  fismasystemid: number
  datacallid: number
  /** null when the answer has no recorded history (e.g. carried forward). */
  head: ScoreRevisionHead | null
  revisions: ScoreRevision[]
}

export type ScoreUndoResult = {
  score: QuestionScores
  revision: ScoreRevision
  head: ScoreRevisionHead
}

/** A decoder ring control mapped to a question's ZTMM functions (ztmf-misc#446). */
export type QuestionControl = {
  controlNumber: string
  oscalId: string | null
  title: string
  parentControlNumber: string | null
  maturities: string[]
  baselines: string[]
  /** CISA's KEY, SUPPORTING or INFORMATIVE; only catalogs with CISA's mapping (NIST) carry it. */
  designation?: string | null
  /** CISA marks it If Applicable: it counts only where relevant to the system's scope. */
  ifApplicable?: boolean
  href?: string
}

/**
 * One question's controls, as the controls card shows them, picked from
 * {@link SystemControls}. status is ok, stale (decoder ring is down; its last
 * copy), unavailable (down, nothing cached) or disabled (not configured).
 */
export type QuestionControls = {
  status: 'ok' | 'stale' | 'unavailable' | 'disabled'
  catalogKey?: string
  catalogLabel?: string
  /** The catalog's Decoder Ring as browsers reach it; absent when there's nothing to show. */
  publicUrl?: string
  /** Linked to ZTMM functions this catalog doesn't cover (e.g. NIST has no Governance). */
  notInCatalog?: boolean
  controls: QuestionControl[]
}

/**
 * GET /fismasystems/{id}/controls?functionid=…: several functions' controls
 * from the system's catalog, read once. Keyed by functionid.
 */
export type SystemControls = {
  status: QuestionControls['status']
  catalogKey?: string
  catalogLabel?: string
  publicUrl?: string
  functions: Record<
    string,
    { notInCatalog?: boolean; controls: QuestionControl[] }
  >
}
