// Device quality tiers (ARCHITECTURE.md §10). Phase 0 uses a quick heuristic;
// later phases add a GPU benchmark and live frame-time adaptation.

export type Tier = 'ultra' | 'high' | 'low'

export interface QualitySettings {
  tier: Tier
  maxDpr: number
  shadows: boolean
  transmission: boolean
}

const SETTINGS: Record<Tier, QualitySettings> = {
  ultra: { tier: 'ultra', maxDpr: 2, shadows: true, transmission: true },
  high: { tier: 'high', maxDpr: 2, shadows: true, transmission: true },
  low: { tier: 'low', maxDpr: 1, shadows: false, transmission: false },
}

export function detectTier(): Tier {
  const params = new URLSearchParams(location.search)
  const forced = params.get('tier')
  if (forced === 'ultra' || forced === 'high' || forced === 'low') return forced

  const ua = navigator.userAgent
  const isTv = /SMART-TV|SmartTV|Tizen|Web0S|webOS|AFT[A-Z]|CrKey|BRAVIA|Roku|GoogleTV|Android TV/i.test(ua)
  if (isTv) return 'low'

  const cores = navigator.hardwareConcurrency ?? 4
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || matchMedia('(pointer: coarse)').matches

  if (cores <= 4 || memory <= 2) return 'low'
  if (isMobile) return 'high'
  return 'ultra'
}

export function qualityFor(tier: Tier): QualitySettings {
  return SETTINGS[tier]
}

/** Television browsers (or ?tv): lean-back layout for a remote control. */
export function isTv() {
  if (typeof navigator === 'undefined') return false
  if (new URLSearchParams(location.search).has('tv')) return true
  return /SMART-TV|SmartTV|Tizen|Web0S|webOS|AFT[A-Z]|CrKey|BRAVIA|Roku|GoogleTV|Android TV/i.test(navigator.userAgent)
}
