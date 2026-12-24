var GAMEPLAN_MODS = {
  Balanced: {
    mmaOnly: false,
    forwardSpeedMult: 1,
    lateralSpeedMult: 1,
    jabSpeedMult: 1,
    powerSpeedMult: 1,
    powerDmgMult: 1,
    kickDmgMult: 1,
    takedownMult: 1,
    bodyDrainMult: 1,
    counterDmgMult: 1,
    slipWindowBonusSec: 0,
    punchStaminaMult: 1,
    staminaRegenMult: 1,
    guardAbsorbBonus: 0,
    knockbackMult: 1,
    kdForceMult: 1
  },
  Pressure: {
    mmaOnly: false,
    forwardSpeedMult: 1.14,
    lateralSpeedMult: 0.92,
    jabSpeedMult: 1.04,
    powerSpeedMult: 1.05,
    powerDmgMult: 1.02,
    kickDmgMult: 1.04,
    takedownMult: 1.1,
    bodyDrainMult: 1.18,
    counterDmgMult: 1,
    slipWindowBonusSec: 0,
    punchStaminaMult: 0.88,
    staminaRegenMult: 1,
    guardAbsorbBonus: 0.02,
    knockbackMult: 1.04,
    kdForceMult: 1.1
  },
  Outbox: {
    mmaOnly: false,
    // M6: kicks leaving boxing exposed Outbox's untouchable speed loop
    // (150/150 vs Balanced) — speed edges trimmed so stick-and-move pays
    // for its spacing in volume, not invulnerability.
    forwardSpeedMult: 1.04,
    lateralSpeedMult: 1.08,
    jabSpeedMult: 1.08,
    powerSpeedMult: 0.98,
    powerDmgMult: 0.9,
    kickDmgMult: 1.12,
    takedownMult: 0.9,
    bodyDrainMult: 0.96,
    counterDmgMult: 1,
    slipWindowBonusSec: 0.08,
    punchStaminaMult: 0.94,
    staminaRegenMult: 1.08,
    guardAbsorbBonus: 0,
    knockbackMult: 0.96,
    kdForceMult: 0.85
  },
  Counter: {
    mmaOnly: false,
    forwardSpeedMult: 0.92,
    lateralSpeedMult: 1.06,
    jabSpeedMult: 1.05,
    powerSpeedMult: 1.04,
    powerDmgMult: 0.98,
    kickDmgMult: 1,
    takedownMult: 1,
    bodyDrainMult: 1,
    counterDmgMult: 1.18,
    slipWindowBonusSec: 0.35,
    punchStaminaMult: 0.96,
    staminaRegenMult: 1.04,
    guardAbsorbBonus: 0.06,
    knockbackMult: 1,
    kdForceMult: 1.05
  },
  Headhunter: {
    mmaOnly: false,
    forwardSpeedMult: 1,
    lateralSpeedMult: 0.96,
    jabSpeedMult: 0.96,
    powerSpeedMult: 0.95,
    powerDmgMult: 1.16,
    kickDmgMult: 1.12,
    takedownMult: 0.85,
    bodyDrainMult: 1.04,
    counterDmgMult: 1.06,
    slipWindowBonusSec: 0,
    punchStaminaMult: 1.16,
    staminaRegenMult: 0.9,
    guardAbsorbBonus: -0.02,
    knockbackMult: 1.12,
    kdForceMult: 2.2
  },
  Grappler: {
    mmaOnly: true,
    forwardSpeedMult: 1.1,
    lateralSpeedMult: 0.96,
    jabSpeedMult: 0.98,
    powerSpeedMult: 0.95,
    powerDmgMult: 0.88,
    kickDmgMult: 0.9,
    takedownMult: 1.28,
    bodyDrainMult: 1.05,
    counterDmgMult: 0.95,
    slipWindowBonusSec: 0,
    punchStaminaMult: 1.08,
    staminaRegenMult: 1.06,
    guardAbsorbBonus: 0.02,
    knockbackMult: 0.95,
    kdForceMult: 1
  }
};
var STYLE_BEHAVIOR = {
  Balanced: {
    aggression: 0.6,
    clinchAppetite: 0,
    preferredDistMult: 0.78,
    guardChance: 0.12,
    retreatChance: 0.4,
    bodyWork: 0.5,
    counterPunishChance: 0.3,
    cadenceGap: 10,
    lateralRatio: 0.3,
    moveBias: {}
  },
  // "Cut off the ring, dig hooks to the ribs, drown opponents in volume."
  Pressure: {
    aggression: 0.82,
    clinchAppetite: 0,
    preferredDistMult: 0.7,
    guardChance: 0.06,
    retreatChance: 0.25,
    bodyWork: 0.8,
    counterPunishChance: 0.2,
    cadenceGap: 6,
    lateralRatio: 0.12,
    moveBias: { leadHook: 1.5, rearHook: 1.4, leadUppercut: 1.3, hookBody: 2.6, bodyKick: 1.5, knee: 1.3, jab: 0.9 }
  },
  // "Control distance with a snapping jab, perimeter kicks, clean cardio."
  Outbox: {
    aggression: 0.5,
    clinchAppetite: 0,
    preferredDistMult: 0.86,
    guardChance: 0.18,
    retreatChance: 0.55,
    bodyWork: 0.3,
    counterPunishChance: 0.4,
    cadenceGap: 14,
    lateralRatio: 0.55,
    moveBias: { jab: 2, legKick: 1.6, headKick: 1.2, leadHook: 0.6, rearHook: 0.5, leadUppercut: 0.6, rearUppercut: 0.5, hookBody: 0.5 }
  },
  // "Bait leads behind a tight shell, slip clean, punish openings."
  Counter: {
    aggression: 0.38,
    clinchAppetite: 0,
    preferredDistMult: 0.78,
    guardChance: 0.28,
    retreatChance: 0.45,
    // M7-c matrix: 0.85 punish was an automatic answer to every telegraphed
    // power shot — dialed to 0.65 so the punish is a window, not a wall.
    bodyWork: 0.4,
    counterPunishChance: 0.5,
    cadenceGap: 14,
    lateralRatio: 0.4,
    moveBias: { cross: 1.4, rearHook: 1.3, leadUppercut: 1.2, jab: 0.8 }
  },
  // "Sit down on heavy power shots and head kicks" — patient, not busy:
  // bombs cost 15-23 stamina each with 0.9 regen, so high aggression just
  // gasses it into passivity (M3 probe: 0% KO, 12% wins). Sit-down means
  // fewer, cleaner, heavier commitments.
  Headhunter: {
    // M7-c matrix: patient sparse bombs telegraphed into fast counter/out
    // styles and the archetype lost to everyone (3% vs Counter) — sit-down
    // power needs enough volume and range commitment to make opponents
    // respect it (aggression 0.45->0.52, closer preferred range, busier).
    aggression: 0.52,
    preferredDistMult: 0.8,
    guardChance: 0.14,
    retreatChance: 0.3,
    bodyWork: 0.35,
    counterPunishChance: 0.35,
    cadenceGap: 12,
    lateralRatio: 0.15,
    moveBias: { cross: 1.7, rearHook: 1.8, rearUppercut: 1.6, headKick: 1.8, jab: 0.7, legKick: 0.6 }
  },
  // "Level-change into shots..." — v0: pressure + knee/elbow volume; the
  // takedown/ground slice replaces this stopgap later.
  Grappler: {
    aggression: 0.7,
    clinchAppetite: 0.4,
    preferredDistMult: 0.72,
    guardChance: 0.1,
    retreatChance: 0.2,
    bodyWork: 0.7,
    counterPunishChance: 0.3,
    cadenceGap: 8,
    lateralRatio: 0.2,
    moveBias: { knee: 2, leadElbow: 1.6, rearElbow: 1.4, bodyKick: 1.3, headKick: 0.6, legKick: 1.2 }
  }
};
var DEFAULT_STYLE = "Balanced";
function styleLegalFor(style, discipline) {
  return !GAMEPLAN_MODS[style].mmaOnly || discipline === "mma";
}

// public surface (recovered from the bundle)
export {
  GAMEPLAN_MODS,
  STYLE_BEHAVIOR,
  DEFAULT_STYLE,
  styleLegalFor,
};
