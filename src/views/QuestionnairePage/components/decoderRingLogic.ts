// Non-component logic for DecoderRingControls (ztmf-misc#446), kept apart from
// the component so fast refresh keeps working.
import type { QuestionControl, QuestionControls } from '@/types'
import {
  maturityTargetFor,
  requirementFor,
  type SystemControlProfile,
} from '../fipsBaseline'

export const titleCase = (m: string) => m.charAt(0) + m.slice(1).toLowerCase()

// "Baseline" already names the FIPS maturity ceiling on this page (#764), so a
// control's ARS baselines are worded as the systems it is required for.
// Supplemental (ARS) and Privacy (NIST) are not kinds of system: ARS lists
// Supplemental controls for tailoring, and NIST's Privacy baseline applies to
// systems that process PII, which ZTMF does not record. Neither counts as required.
export const SUPPLEMENTAL = 'Supplemental'
export const PRIVACY = 'Privacy'

// With the system's FIPS level and HVA flag known, the controls it needs; the
// rest stay a click away. Unknown, every control counts as needed.
export function neededControls(
  controls: QuestionControl[],
  systemProfile: SystemControlProfile | null
): QuestionControl[] {
  return systemProfile
    ? controls.filter(
        (c) => requirementFor(c.baselines, systemProfile) !== 'not-required'
      )
    : controls
}

export const DECODER_RING_ABOUT =
  "Decoder Ring is CMS's lookup tool that maps security controls (CMS ARS and NIST SP 800-53) to the CISA Zero Trust Maturity Model. These are the controls it maps to this question's Zero Trust function."

/**
 * Why there are no controls to list, or null when there are: decoder ring
 * unreachable, or nothing mapped.
 */
export function controlsStatusNote(
  data: QuestionControls | undefined
): string | null {
  // A failed refetch keeps the last answer, so this is a failure only with no
  // data at all; decoder ring trouble itself arrives as a status, not an error.
  if (!data || data.status === 'unavailable')
    return "Decoder Ring isn't responding, so controls can't be shown."
  if (data.controls.length === 0)
    return data.notInCatalog
      ? `${data.catalogLabel ?? 'This catalog'} doesn't map this question's Zero Trust function.`
      : 'No controls are mapped to this question yet.'
  return null
}

const MATURITY_RANK: Record<string, number> = {
  TRADITIONAL: 1,
  INITIAL: 2,
  ADVANCED: 3,
  OPTIMAL: 4,
}

/**
 * The controls behind the maturity a system has yet to reach on a question:
 * those it surely needs that Decoder Ring tags above the current score and up to the
 * maturity its FIPS level expects. Empty at or above that, or when the FIPS
 * level is unknown. A tag says the control supports that level of the ZTMM
 * function, not that CISA requires it to get there.
 * @param controls - The question's controls.
 * @param systemProfile - The system's FIPS level and HVA flag.
 * @param score - The question's answer, 1 (Traditional) to 4 (Optimal); 0 for
 * not assessed.
 */
export function nextLevelControls(
  controls: QuestionControl[],
  systemProfile: SystemControlProfile | null,
  score: number
): Set<string> {
  if (!systemProfile) return new Set()
  const target = maturityTargetFor(systemProfile.level)
  return new Set(
    controls
      // Only what the system surely needs: a control that hinges on PII or an
      // unrecorded HVA flag is not a gap to point at.
      .filter((c) => requirementFor(c.baselines, systemProfile) === 'required')
      .filter((c) =>
        c.maturities.some((m) => {
          const rank = MATURITY_RANK[m] ?? 0
          return rank > score && rank <= target
        })
      )
      .map((c) => c.controlNumber)
  )
}

/**
 * Decoder Ring's export of exactly these controls, as its file (xlsx) or its
 * export page with them picked, to choose the format and what goes in.
 * enhancements=without keeps a picked base control from bringing all of its
 * enhancements along.
 */
export function exportUrls(
  publicUrl: string,
  controls: QuestionControl[]
): { file: string; page: string } {
  const params = new URLSearchParams({
    pick: controls.map((c) => c.controlNumber).join(','),
    enhancements: 'without',
  })
  return {
    file: `${publicUrl}/api/export?${params}&format=xlsx`,
    page: `${publicUrl}/export?${params}`,
  }
}
