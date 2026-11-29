// traits.js — the look of EMBER FIST v2, decided from the seed before a
// single pixel is drawn. Traits are a pure function of the hash: same hash,
// same fighters, same stage, on any machine. The tables are written first
// (rarity before code), each axis nameable in five seconds of looking.
//
// KAIRO — crimson flame striker: tall, lean, headband tails, open gi.
// SENKA — teal storm grappler: broad, heavy belt, topknot, storm wrap.

import { streamFor, rollWeighted, rollPick, rollInt } from './rng.js';

export const KAIRO_TRAITS = {
  GiHue: [['Crimson', 55], ['Ember Red', 30], ['Blood Orange', 15]],
  Headband: [['Long Tails', 50], ['Short Knot', 35], ['Twin Tails', 15]],
  Aura: [['Flame Wreath', 45], ['Ember Sparks', 35], ['Inferno Crown', 20]],
  Stance: [['Forward Lean', 60], ['Upright', 40]],
};

export const SENKA_TRAITS = {
  WrapHue: [['Storm Teal', 55], ['Deep Jade', 30], ['Thunder Grey', 15]],
  Belt: [['Heavy Rope', 50], ['Studded Leather', 35], ['Chain Links', 15]],
  Motif: [['Lightning Bolt', 45], ['Storm Cloud', 35], ['Twin Waves', 20]],
  Build: [['Broad Shoulders', 60], ['Thick Arms', 40]],
};

export const STAGE_TRAITS = {
  Dusk: [['Ember Dusk', 50], ['Violet Dusk', 30], ['Blood Moon', 20]],
  Torches: [['Twin Flames', 55], ['Four Braziers', 30], ['Lantern Row', 15]],
  Clouds: [['Low Drift', 50], ['High Wisps', 35], ['Storm Front', 15]],
  Embers: [['Sparse Drift', 40], ['Thick Swarm', 40], ['Firefly Calm', 20]],
};

function tableFeatures(rnd, table) {
  const out = {};
  for (const [axis, entries] of Object.entries(table)) {
    out[axis] = rollWeighted(rnd, entries);
  }
  return out;
}

export function fighterFeatures(hash) {
  const kairo = tableFeatures(streamFor(hash, 'kairo-traits'), KAIRO_TRAITS);
  const senka = tableFeatures(streamFor(hash, 'senka-traits'), SENKA_TRAITS);
  return { KAIRO: kairo, SENKA: senka };
}

export function stageFeatures(hash) {
  const feats = tableFeatures(streamFor(hash, 'stage-traits'), STAGE_TRAITS);
  const r = streamFor(hash, 'stage-layout');
  feats.torchCount = feats.Torches === 'Four Braziers' ? 4 : feats.Torches === 'Lantern Row' ? 6 : 2;
  feats.emberCount = feats.Embers === 'Thick Swarm' ? 90 : feats.Embers === 'Sparse Drift' ? 40 : 18;
  feats.cloudCount = feats.Clouds === 'Storm Front' ? 9 : feats.Clouds === 'Low Drift' ? 6 : 4;
  feats.moonPhase = rollPick(r, ['Crescent', 'Half', 'Full']);
  feats.windDrift = rollInt(r, -14, 14);
  return feats;
}

// Fixed hashes for the four screenshot scenarios, so every shot is a
// reproducible render of a named seed — the same seed always draws the same
// frame, and the dossier's screenshots can be re-taken byte for byte.
export const SHOT_SEEDS = {
  clash: 'emberfist-shot-clash-01',
  ember: 'emberfist-shot-ember-02',
  ko: 'emberfist-shot-ko-03',
  sweep: 'emberfist-shot-sweep-04',
};
