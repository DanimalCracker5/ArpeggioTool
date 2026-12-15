/**
 * Feature tiers: architecture only.
 *
 * Every feature is free today and nothing here charges, tracks or shows ads.
 * This file exists so that, if the app ever offers optional paid extras,
 * the decision lives in one place instead of being scattered through the UI.
 * Rules agreed for any future use:
 *   - Anything that works today stays free (no taking features away).
 *   - Your data is never locked: export and backup are always free.
 *   - No ads, no selling data, no account required for local use.
 */

export type Tier = "free" | "supporter";

export type FeatureId =
  | "library"
  | "explorers"
  | "practice-log"
  | "jam-studio"
  | "recording"
  | "export-wav"
  | "backup"
  | "drive-backup";

/** Every current feature is in the free tier. */
const TIER_OF: Readonly<Record<FeatureId, Tier>> = {
  library: "free",
  explorers: "free",
  "practice-log": "free",
  "jam-studio": "free",
  recording: "free",
  "export-wav": "free",
  backup: "free",
  "drive-backup": "free",
};

/** The user's tier. There is no billing, so this is always "free". */
export function currentTier(): Tier {
  return "free";
}

export function hasFeature(id: FeatureId, tier: Tier = currentTier()): boolean {
  return TIER_OF[id] === "free" || tier === "supporter";
}
