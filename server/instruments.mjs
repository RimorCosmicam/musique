// What each folder of recordings is, and how it should be played.
// oct: octaves to add to the file name to reach sounding pitch (middle C = C4 = 60).
// by: who plays it, in players.mjs. Without one the recording simply plays.
// kind: 'sustain' loops for as long as the note is held; 'pluck' rings and dies away.
export const MELODIC = {
  piano:        { by: 'keys', dir: 'Keys/Upright Piano', oct: 0, kind: 'pluck', release: .28, gain: 1.0, range: [28, 103], hint: 'warm upright; chords, arpeggios, melody' },
  harpsichord:  { by: 'keys', dir: 'Keys/Harpsichord (lute stop)', oct: 1, kind: 'pluck', release: .15, gain: .6, range: [34, 86], hint: 'dry, lute-like pluck' },
  organ:        { lag: 0.026, dir: 'Keys/Renaissance Organ', oct: 1, kind: 'sustain', attack: .03, release: .25, gain: .5, range: [36, 88], hint: 'small wooden organ; pads, drones' },
  accordion:    { lag: 0.038, by: 'bellows', dir: 'Keys/Button Accordion', oct: -1, kind: 'sustain', attack: .03, release: .12, gain: 0.61, range: [48, 86], hint: 'reedy; chords or tunes' },
  nylon_guitar: { by: 'fingers', dir: 'Guitars and Plucked/Nylon Guitar', oct: 0, kind: 'pluck', release: .2, gain: .95, strum: .014, range: [40, 83], hint: 'fingerpicking, bossa comping' },
  jazz_guitar:  { by: 'fingers', dir: 'Guitars and Plucked/Jazz Electric Guitar', oct: 0, kind: 'pluck', release: .15, gain: .85, strum: .011, range: [36, 86], hint: 'clean, round electric; comping, solos' },
  funk_guitar:  { by: 'fingers', dir: 'Guitars and Plucked/Muted Funk Guitar', oct: -1, kind: 'pluck', release: .06, gain: .6, range: [40, 80], hint: 'palm-muted staccato; tight 16th riffs' },
  banjo:        { by: 'fingers', dir: 'Guitars and Plucked/Guitar Banjo', oct: -1, kind: 'pluck', release: .15, gain: .6, strum: .01, range: [38, 72], hint: 'rolls, folk picking' },
  harp:         { by: 'fingers', dir: 'Guitars and Plucked/Concert Harp', oct: 0, kind: 'pluck', release: .9, gain: .8, strum: .025, range: [30, 98], hint: 'glissandi, arpeggios' },
  zither:       { by: 'fingers', dir: 'Guitars and Plucked/Dan Tranh Zither', oct: 1, kind: 'pluck', release: .5, gain: .65, range: [48, 86], hint: 'bright, singing Vietnamese zither' },
  electric_bass:{ by: 'fingers', dir: 'Bass/Electric Bass/Long', oct: -1, kind: 'pluck', release: .08, gain: 1.15, range: [26, 60], hint: 'growly fingered bass' },
  short_bass:   { by: 'fingers', dir: 'Bass/Electric Bass/Short', oct: -1, kind: 'pluck', release: .05, gain: 1.05, range: [26, 60], hint: 'staccato electric bass; funk, disco' },
  upright_bass: { by: 'fingers', dir: 'Bass/Upright Bass (plucked)', oct: 0, kind: 'pluck', release: .1, gain: 1.2, range: [24, 57], hint: 'walking lines, folk, jazz' },
  trumpet:      { lag: 0.012, by: 'trumpet', dir: 'Brass/Trumpet and Trombone/Trumpet - long', oct: 1, kind: 'sustain', attack: .02, release: .15, gain: 0.81, range: [54, 86], hint: 'open trumpet; held notes, melodies' },
  trumpet_short:{ lag: 0.019, dir: 'Brass/Trumpet and Trombone/Trumpet - short', oct: 1, kind: 'pluck', release: .08, gain: .6, range: [54, 84], hint: 'stabs' },
  muted_trumpet:{ lag: 0.032, by: 'mute', dir: 'Brass/Muted Trumpet', oct: 1, kind: 'sustain', attack: .025, release: .18, gain: 0.53, range: [56, 84], hint: 'smoky harmon mute; late-night melodies' },
  trombone:     { lag: 0.047, by: 'trombone', dir: 'Brass/Trumpet and Trombone/Tenor Trombone - long', oct: 1, kind: 'sustain', attack: .03, release: .18, gain: 0.81, range: [38, 68], hint: 'warm low brass' },
  trombone_short:{ lag: 0.015, dir: 'Brass/Trumpet and Trombone/Tenor Trombone - short', oct: 1, kind: 'pluck', release: .08, gain: .6, range: [34, 68], hint: 'stabs' },
  flute:        { lag: 0.039, by: 'flute', dir: 'Winds/Flute', oct: 1, kind: 'sustain', attack: .04, release: .2, gain: 0.68, range: [60, 98], hint: 'airy melodies, counter-lines' },
  clarinet:     { lag: 0.060, by: 'clarinet', dir: 'Winds/Clarinet', oct: 1, kind: 'sustain', attack: .035, release: .18, gain: 0.81, range: [50, 88], hint: 'liquid; melodies, low harmony' },
  oboe:         { lag: 0.031, by: 'oboe', dir: 'Winds/Oboe', oct: 1, kind: 'sustain', attack: .035, release: .18, gain: 0.57, range: [58, 88], hint: 'plaintive solos' },
  bassoon:      { lag: 0.021, by: 'bassoon', dir: 'Winds/Bassoon', oct: 1, kind: 'sustain', attack: .03, release: .15, gain: 0.81, range: [34, 72], hint: 'woody bass lines, dry wit' },
  tenor_sax:    { lag: 0.056, by: 'sax', dir: 'Winds/Tenor Saxophone/Long', oct: 1, kind: 'sustain', attack: .025, release: .16, gain: .8, range: [44, 82], hint: 'husky, vocal lead; whispers, growls and cries' },
  // The same player on a smaller and a larger horn: notes borrowed from lower or higher on the tenor move its whole resonance.
  alto_sax:     { lag: 0.042, by: 'sax', from: 'tenor_sax', shift: -4, kind: 'sustain', attack: .02, release: .14, gain: .75, range: [49, 85], hint: 'brighter, more pleading; cries up high' },
  bari_sax:     { lag: 0.074, by: 'sax', from: 'tenor_sax', shift: 5, kind: 'sustain', attack: .03, release: .16, gain: .88, range: [36, 69], hint: 'huge, gruff; low riffs and growls' },
  sax_short:    { lag: 0.014, dir: 'Winds/Tenor Saxophone/Short', oct: 1, kind: 'pluck', release: .07, gain: .6, range: [44, 82], hint: 'riffs, stabs' },
  recorder:     { lag: 0.014, by: 'recorder', dir: 'Winds/Recorder/Soprano', oct: 1, kind: 'sustain', attack: .03, release: .12, gain: 0.48, range: [72, 98], hint: 'high, innocent' },
  tenor_recorder:{ lag: 0.024, by: 'recorder', dir: 'Winds/Recorder/Tenor', oct: 1, kind: 'sustain', attack: .03, release: .15, gain: 0.53, range: [60, 84], hint: 'soft, hollow' },
  ocarina:      { lag: 0.029, by: 'recorder', dir: 'Winds/Ocarina', oct: 1, kind: 'sustain', attack: .035, release: .16, gain: 0.45, range: [69, 87], hint: 'round, storybook' },
  harmonica:    { lag: 0.048, by: 'harmonica', dir: 'Winds/Harmonica', oct: 1, kind: 'sustain', attack: .03, release: .14, gain: 0.49, range: [48, 91], hint: 'lonesome; bluesy or folk' },
  violins:      { lag: 0.042, by: 'section', dir: 'Strings/String Sections/Violins', oct: 1, kind: 'sustain', attack: .06, skip: .16, release: .4, gain: 0.41, range: [55, 93], hint: 'section pads, soaring lines' },
  violas:       { lag: 0.064, by: 'section', dir: 'Strings/String Sections/Violas', oct: 1, kind: 'sustain', attack: .06, skip: .1, release: .4, gain: 0.46, range: [48, 86], hint: 'inner harmony' },
  cellos:       { lag: 0.086, by: 'section', dir: 'Strings/String Sections/Cellos', oct: 1, kind: 'sustain', attack: .06, skip: .05, release: .4, gain: 0.50, range: [36, 76], hint: 'low pads, singing tenor lines' },
  solo_violin:  { lag: 0.083, by: 'violin', dir: 'Strings/Solo Violin/Long', oct: 0, kind: 'sustain', attack: .05, release: .25, gain: 0.51, range: [55, 96], hint: 'expressive lead' },
  violin_spiccato:{ lag: 0.022, dir: 'Strings/Solo Violin/Short', oct: 1, kind: 'pluck', release: .08, gain: .5, range: [55, 93], hint: 'bouncing ostinatos' },
  pizz_violin:  { dir: 'Strings/Pizzicato/Violin', oct: 0, kind: 'pluck', release: .2, gain: .6, range: [55, 94], hint: 'light plucks' },
  pizz_cello:   { lag: 0.009, dir: 'Strings/Pizzicato/Cellos', oct: 1, kind: 'pluck', release: .25, gain: .8, range: [36, 74], hint: 'plucked bass lines, pulse' },
  vibraphone:   { by: 'mallets', dir: 'Mallets and Bells/Vibraphone', oct: 1, kind: 'pluck', release: .7, gain: .65, range: [50, 90], hint: 'glowing chords, jazz' },
  bowed_vibes:  { dir: 'Mallets and Bells/Glasses and Bowed Vibraphone/Bowed vibraphone', oct: 1, kind: 'sustain', attack: .25, release: 1.2, gain: .45, range: [52, 92], hint: 'ghostly pad' },
  wine_glasses: { dir: 'Mallets and Bells/Glasses and Bowed Vibraphone/Wine glasses', oct: 1, kind: 'sustain', attack: .35, release: 1.4, gain: .35, range: [68, 90], hint: 'glass shimmer, ambient' },
  marimba:      { by: 'mallets', dir: 'Mallets and Bells/Marimba', oct: 1, kind: 'pluck', release: .4, gain: .8, range: [43, 93], hint: 'woody patterns' },
  kalimba:      { by: 'mallets', dir: 'Mallets and Bells/Kalimba', oct: 1, kind: 'pluck', release: .5, gain: .7, range: [45, 86], hint: 'thumb piano; gentle loops' },
  glockenspiel: { by: 'mallets', dir: 'Mallets and Bells/Glockenspiel', oct: 1, kind: 'pluck', release: .8, gain: .3, range: [77, 108], hint: 'sparkle; use sparingly' },
  hand_chimes:  { by: 'mallets', dir: 'Mallets and Bells/Hand Chimes', oct: 1, kind: 'pluck', release: 1.0, gain: .5, range: [58, 98], hint: 'soft pure bells' },
  tubular_bells:{ by: 'mallets', dir: 'Mallets and Bells/Tubular Bells', oct: 1, kind: 'pluck', release: 1.5, gain: .45, inharmonic: true, range: [58, 79], hint: 'big moments only' },
  choir_ah:     { lag: 0.037, by: 'voice', dir: 'Voice/Singer (ah)', oct: -1, kind: 'sustain', attack: .07, release: .3, gain: 0.68, range: [36, 60], hint: 'a low solo voice on "ah"; hums, drones, harmony' },
};

const kit = 'Drums/Drum Kit/', perc = 'Drums/Hand Percussion/', big = 'Drums/Timpani, Cymbal Swells and Gong/';
export const DRUMS = {
  kick:        { dir: kit + 'Kick', gain: 1.5, pan: 0, verb: .04 },
  snare:       { dir: kit + 'Snare', match: /center/, gain: .95, pan: .04 },
  sidestick:   { dir: kit + 'Snare', match: /crossstick/, gain: .6, pan: .04 },
  rimshot:     { dir: kit + 'Snare', match: /rimshot/, gain: .9, pan: .04 },
  hat:         { dir: kit + 'Hi-hat', match: /closed/, gain: 0.42, pan: .22, choke: 'hat' },
  hat_half:    { dir: kit + 'Hi-hat', match: /half/, gain: 0.4, pan: .22, choke: 'hat' },
  hat_open:    { dir: kit + 'Hi-hat', match: /open/, gain: 0.42, pan: .22, choke: 'hat' },
  hat_pedal:   { dir: kit + 'Hi-hat', match: /pedal/, gain: 0.36, pan: .22, choke: 'hat' },
  ride:        { dir: kit + 'Ride', match: /ride_ride/, gain: 0.46, pan: -.25 },
  ride_bell:   { dir: kit + 'Ride', match: /bell/, gain: 0.42, pan: -.25 },
  crash:       { dir: kit + 'Crash', gain: .5, pan: -.3 },
  tom_high:    { dir: kit + 'High tom', gain: .9, pan: -.15 },
  tom_low:     { dir: kit + 'Low tom', gain: 1.0, pan: .2 },
  brush_snare: { dir: 'Drums/Brushes and Extra Snare/Snare hits', gain: 0.75, pan: .04 },
  brush_stir:  { dir: 'Drums/Brushes and Extra Snare/Stir', gain: 0.42, pan: .05, choke: 'stir' },
  bass_drum:   { dir: perc + 'Bass Drum 1', gain: 1.3, pan: 0 },
  shaker:      { dir: perc + 'Shaker, Small', gain: .26, pan: -.3 },
  tambourine:  { dir: perc + 'Tambourine 1', gain: .34, pan: .32 },
  cabasa:      { dir: perc + 'Cabasa', gain: .28, pan: .35 },
  conga_high:  { dir: perc + 'Conga', match: /^Quinto_HitN/, gain: .7, pan: -.2 },
  conga:       { dir: perc + 'Conga', match: /^Conga_HitN/, gain: .75, pan: -.12 },
  conga_low:   { dir: perc + 'Conga', match: /^Tumba_HitN/, gain: .85, pan: -.05 },
  conga_mute:  { dir: perc + 'Conga', match: /^Conga_HitFM|^Quinto_HitFM/, gain: .6, pan: -.15 },
  bongo_high:  { dir: perc + 'Bongos', match: /^BongoH/, gain: .55, pan: .25 },
  bongo_low:   { dir: perc + 'Bongos', match: /^BongoL/, gain: .6, pan: .2 },
  cajon_bass:  { dir: perc + 'Cajon', match: /hit1/, gain: 1.15, pan: 0 },
  cajon_slap:  { dir: perc + 'Cajon', match: /hit2/, gain: .75, pan: .03 },
  cajon_tap:   { dir: perc + 'Cajon', match: /hit3/, gain: .5, pan: .06 },
  darbuka_dum: { dir: perc + 'Darbuka', match: /_1_/, gain: .95, pan: 0 },
  darbuka_tek: { dir: perc + 'Darbuka', match: /_[23]_/, gain: .6, pan: .1 },
  frame_drum:  { dir: perc + 'Frame Drum', match: /HDrumL_Hit_/, gain: 1.0, pan: 0 },
  frame_tap:   { dir: perc + 'Frame Drum', match: /HDrumS_Hit/, gain: .7, pan: -.1 },
  claps:       { dir: perc + 'Claps', match: /^Clap/, gain: .5, pan: 0 },
  claves:      { dir: perc + 'Claves', gain: .3, pan: -.35 },
  woodblock:   { dir: perc + 'Woodblock', gain: .32, pan: .35 },
  timpani:     { dir: big + 'Timpani 1', gain: 1.0, pan: 0, verb: .3 },
  cymbal_swell:{ dir: big + 'Suspended Cymbal 1', gain: .45, pan: 0, verb: .3 },
  gong:        { dir: big + 'Gong 1', match: /gong_(f|mf|p|2)/, gain: .6, pan: 0, verb: .3 },
};

const PC = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
export function noteToMidi(s) {
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(s);
  if (!m) return null;
  return PC[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const midiToNote = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
