// Styles the sounds here can honestly play. The third entry is a playing guide only Claude sees.
const FIRST = [
  ['late-night jazz', 'smoky trios, brushed drums, muted trumpet'], ['swing', 'walking bass, riffing horns, bounce'], ['bossa nova', 'nylon guitar, hush, sunlight'],
  ['samba', 'hand percussion, joy at speed'], ['soul', 'warm bass, horns, slow burn'], ['funk', 'tight sixteenths, muted guitar, stabs'], ['disco', 'four on the floor, strings, octave bass'],
  ['afrobeat', 'interlocking grooves, long horn lines'], ['latin', 'congas, montuno piano, brass'], ['reggae & dub', 'offbeat chop, deep bass, space'], ['lo-fi', 'dusty piano, lazy drums, short loops'],
  ['blues', 'harmonica, guitar, twelve bars'], ['folk', 'fingerpicking, violin, open air'], ['bluegrass', 'banjo rolls, upright bass, quick feet'], ['celtic', 'recorder, frame drum, reels and airs'],
  ['chamber', 'strings and winds in close conversation'], ['baroque', 'harpsichord, counterpoint, dance forms'], ['minimalism', 'patterns that shift by one note'], ['solo piano', 'one player, one room'],
  ['cinematic', 'strings, timpani, slow reveals'], ['ambient', 'bowed vibes, glass, long tails'], ['tango', 'accordion, violin, sharp turns'], ['café waltz', 'accordion, guitar, three in a bar'],
  ['levantine', 'darbuka, modal melody, ornaments'], ['southeast asian', 'zither, chimes, pentatonic calm'], ['spy & library', 'vibes, bass, muted menace'], ['storybook', 'ocarina, kalimba, small adventures'], ['gospel', 'organ, choir hum, claps, lift'],
  ['shibuya kei', 'lounge pop, harpsichord, jet-set chords', 'Bright, witty 60s lounge collaged with club music, usually 110 to 140 bpm. Major sevenths and ninths, sudden key changes. Harpsichord, vibraphone, nylon guitar, flute, pizzicato and brass stabs meet square and pluck synth hooks, vocoder-like fm blips, a 909 or a chopped break ([loop]) with bossa rimshots. Catchy lead tunes in unison doublings. Sample-collage moments: a part vanishes, a filter shuts, a new texture jump-cuts in.'],
  ['jungle', 'chopped breaks, deep bass, dub space', '160 to 174 bpm. The break is the lead: write one or two funk breaks as [loop]s at 130 to 145 bpm with ghost notes, and play their slices re-ordered, a different chop almost every bar across at least a 4-bar phrase, with stutters, a reversed or down-tuned copy and light drive. Reinforce with a tuned snare if needed. Bass in half time: long syncopated reese or sine sub notes that slide. Above it pad washes, rave stabs (supersaw chords, short, echo), fm bells, and a human voice from a recorded instrument such as vibraphone or muted trumpet. Beatless intro with a filter opening, a real drop, a breakdown, a second drop with new edits.'],
  ['jazz fusion', 'electric grooves, big chords, fast hands', '95 to 135 bpm, or odd meters such as 7/8. Slash chords, sus and quartal voicings, side-slips and modulations; a tight unison head for guitar, sax or vibraphone with syncopated hits the whole band catches; busy ghost-noted drums; melodic short or electric bass; one real solo that builds, then the head returns.'],
  ['breakcore', 'breaks at breaking point, music-box heart', '180 to 220 bpm. Violently edited breaks: [loop]s sliced at 16 and 32 steps, ~stut, ~rev, ratchets, snare rushes climbing through tuned copies, sudden silences, gabber kicks in bursts, zaps, glitches, crush and drive, an acid line that loses its temper. Against it something slow, fragile and tuneful in half time: harpsichord, music-box kalimba or glockenspiel, strings, solo violin, piano, or a naive square-wave tune. Never two identical drum bars in a row. Contrast is everything: include a beatless passage and a final collapse.'],
  ['house', 'warm chords, 909, all night', '118 to 126 bpm. 909 kick on every beat, open hat offbeats, claps, shuffled percussion, ducked saw or pad chords in sevenths and ninths, a short round bass, piano or organ stabs. Filters open over long stretches; parts enter and leave every 8 bars.'],
  ['techno', 'pulse, pressure, small changes', '126 to 138 bpm. Driving 909 kick, rumbling sine under it, one hypnotic fm or pluck figure whose filter never stops moving, x(5,16) percussion. Change by subtraction and slow sweeps, with one strange event.'],
  ['acid', 'a squelching line that takes over', '120 to 135 bpm. One or two acid lines with accents, slides and octave jumps, cutoff and res moving through the whole track, 808 or 909 drums, claps, hardly any harmony.'],
  ['uk garage', 'shuffled drums, clipped chords, sub', '130 to 135 bpm, swing 16 around 0.5. Two-step kick that skips beat three, crisp snare on 2 and 4, ghosted hats, warping sine or reese bass answers, chopped organ or fm chords.'],
  ['idm', 'intricate beats, tender melodies', '90 to 160 bpm, odd turns welcome. Detailed glitch, rim and 808 programming with ratchets, ~thin and ~rot, under soft pad, triangle and fm melodies in wistful modes.'],
  ['chiptune', 'square waves, big tunes', '130 to 170 bpm. Two square leads, triangle bass, noise drums, fast arp chords at rate .125, key changes and a tune you cannot shake off.'],
];
/** Every genre under its heading, in the order they're shown. A bare name is described above. */
const ALL = `
# Pop
synth-pop | bright synths, machine drums, clean hooks | 105 to 125 bpm. Saw and square hooks over 808 or 909 drums, eighth-note synth bass, a verse that holds back and a chorus that opens an octave up.
dream pop | blurred chords, slow glow, soft drums | 80 to 110 bpm. Pads and echoing guitar smear together, simple bass, half-hidden melody on triangle or flute, hall reverb, sevenths that never quite settle.
city pop | night drives, slick bass, major sevenths | 95 to 118 bpm. Slapped or popping electric bass, funk guitar, bright keys, brass answers, major seventh and ninth chords with a lift of key near the end.
shibuya kei
indie pop | jangly, small and sincere | 110 to 140 bpm. Clean guitar arpeggios, glockenspiel or keys on the hook, tambourine, an unfussy backbeat and a tune that does the singing.
j-pop | big tunes, quick chord changes | 120 to 170 bpm. Chords change every two beats, IV-V-iii-vi motion with borrowed turns, strings, piano and busy bass, a last chorus up a key.
k-pop | sharp drums, sudden turns, a huge chorus | 100 to 130 bpm. Contrasting sections with their own groove, tight sub bass, syncopated stabs, a drop to almost nothing before the last chorus.
hyperpop | sugar, distortion, too much of everything | 140 to 175 bpm. Pitched bells and supersaw hooks against driven 808s, crushed drums, sudden cuts, a very sweet tune underneath.
chanson | a story told at a small table | 80 to 120 bpm, often in 3 or 6. Accordion, piano, upright bass and a speaking melody full of pickups and pauses, minor turning to major.
# Rock
indie rock | driving guitars, plain spoken hooks | 120 to 150 bpm. Two funk or jazz guitar parts with light drive that interlock, picked electric bass, a live kit that pushes, dynamics between verse and chorus.
classic rock | riffs, organ, a loose heavy kit | 85 to 130 bpm. One strong blues-scale riff on driven guitar doubled by bass, organ underneath, big fills, a solo that tells a story.
surf rock | twang, tom rolls, salt water | 140 to 175 bpm. Fast picked guitar melody in minor with echo, tom-heavy drums, walking eighth bass, dramatic stops.
psychedelic rock | drones, swirl, long corridors | 80 to 125 bpm. Modal riffs over a drone, organ, echoing guitar, reversed breaks, sections that dissolve and return changed.
progressive rock | suites, odd meters, big keyboards | Odd meters where every part marks the same grouping. Organ and synth themes that come back transformed, flute, unison runs, clear chapters.
post-rock | patient builds, wide skies | 70 to 130 bpm. Clean guitar figures layered one by one, glockenspiel and strings, no solo; quiet for a long time, then a driven full-band peak.
post-punk | bass out front, cold guitars | 125 to 155 bpm. Melodic electric bass carries the tune, brittle chopped guitar, dry tight drums with sixteenth hats, minor keys.
punk | short, fast, no spare parts | 165 to 200 bpm. Driven guitar and bass in locked eighths, straight kick and snare, three or four chords, a shout-along tune; under two and a half minutes.
shoegaze | a wall of guitars with a tune inside | 85 to 120 bpm. Heavily driven guitar chords with pads and hall reverb, simple steady drums, a gentle high melody almost buried.
math rock | tapped guitars, meters that trip | Meters such as 7/8 or 5/4, the kit and bass spelling out the same count. Clean interlocking guitar arpeggios, sudden stops, a singable line on top.
grunge | quiet, then very loud | 85 to 125 bpm. Murky clean verse, driven chorus with bass and guitar in octaves, heavy backbeat, flat-side chords.
metal | heavy riffs, double kick, precision | 100 to 190 bpm. Low driven guitar and bass in exact unison, palm-muted sixteenths matched by the kick, a half-time section, harmonised twin leads.
# Soul, funk & R&B
soul
funk
disco
r&b | smooth chords, deep pocket, late hour | 65 to 95 bpm. Ninth chords on keys, round bass, crisp backbeat with ghost notes, a melody with bends and room to breathe.
neo soul | behind-the-beat drums, jazz chords | 75 to 95 bpm, swing 16 lightly. Dusty kit, warm electric bass with fills, extended chords that slide by semitone, a guitar or sax that half speaks.
motown | tambourine, melodic bass, joy | 110 to 130 bpm. Bass lines that sing, snare or tambourine on every beat, baritone sax, strings, vibraphone doubling the hook.
p-funk | squelch, chants, one big groove | 90 to 108 bpm. Everything lands hard on the one. Gliding synth bass, horns, claps, layers that join and leave over a single vamp.
gospel
# Hip hop & beats
lo-fi
boom bap | dusty breaks, one perfect loop | 84 to 96 bpm. A chopped break with kick and snare front and centre, upright bass, a short piano, horn or vibes phrase that repeats with small changes.
jazz rap | upright bass, brushed samples, easy walk | 85 to 98 bpm. Walking or looping upright bass, muted trumpet or vibraphone phrases, warm keys, a relaxed break.
g-funk | whining lead, slow roll, low sun | 88 to 100 bpm. High gliding sine or square lead, rolling synth bass, clap on the backbeat, funk guitar, minor vamp.
trap | rattling hats, long 808s, empty space | 130 to 150 bpm in half time. Tuned gliding 808 bass that matches the kick, hat ratchets, clap on beat 3, one dark bell or string figure.
drill | sliding bass, skipping hats | 138 to 146 bpm. Sliding 808 notes, hats in threes across the bar, snare on 3 then late on 4, sparse minor piano or strings.
phonk | cowbells, tape grit, midnight engines | 120 to 160 bpm. 808 cowbell melody, driven bass and kick, crushed drums, a dark two-bar phrase that keeps shifting.
trip hop | slow breaks, smoke, menace | 70 to 95 bpm. A slow chopped break, sub bass, minor strings or tremolo guitar, vibraphone, space around everything.
# House & techno
house
deep house | round bass, hazy chords, patience | 116 to 123 bpm. Off-beat minor ninth stabs, soft 909, warm sub, a slow filter over long phrases, vibes or sax very sparingly.
chicago house | drum machines, raw piano, sweat | 120 to 126 bpm. 909 with claps and open hats, bouncing synth bass, octave piano riff, organ stabs, rough and direct.
french house | filtered loops, disco glitter | 118 to 128 bpm. A two- or four-bar disco phrase of strings, bass and guitar looped while the cutoff opens and shuts, heavy duck.
afro house | layered hand drums, slow spells | 118 to 124 bpm. Congas, shakers and log-like toms interlock over soft kick, marimba or kalimba ostinato, minor pads.
amapiano | log drum bass, shakers, airy keys | 110 to 115 bpm. Syncopated tuned low drum lines carry the bass, constant shaker, jazzy keys, kick used lightly, long build.
techno
detroit techno | machine soul, strings over steel | 124 to 135 bpm. Minor seventh synth chords in parallel, 909 swing, syncopated fm bass, string pads with real melancholy.
dub techno | one chord, endless echo | 115 to 125 bpm. A single minor stab through echo and moving filter, soft kick, sub, hiss-like hats, change so slow it's felt, not heard.
acid
trance | rolling bass, soaring arps, release | 132 to 142 bpm. Off-beat rolling bass, sixteenth arpeggios, a long breakdown on pads and one emotional theme, then everything back together.
italo disco | arpeggios, romance, neon | 108 to 125 bpm. Octave-jumping sequenced bass, bright saw lead in minor, 808 toms and claps, unashamed melody.
hardcore | rave stabs, pounding kick | 160 to 180 bpm. Gabber kick on every beat, hoover-like reese, frantic rave stabs, a happy or haunted breakdown.
# Bass & breaks
jungle
drum & bass | rolling breaks, heavy low end | 170 to 176 bpm. Kick on 1 and the and of 3, snare firm on 2 and 4 under chopped hats, reese or sub that phrases in twos and fours, pads above.
liquid drum & bass | rolling and warm, jazz at speed | 170 to 175 bpm. Clean rolling two-step with a light chopped break, warm sub, ninth chords on keys, sax, vibes or strings with long lines.
breakcore
breakbeat | funky breaks, big bass, sunshine | 125 to 138 bpm. A steady chopped funk break with strong backbeat, fat synth bass riff, stabs, drops and rebuilds.
uk garage
grime | icy squares, hard angles | 138 to 142 bpm. Square-wave riffs, clipped 808 drums with gaps, low sliding bass, strings in fourths, eight-bar switches.
dubstep | half-time weight, dread and space | 138 to 142 bpm in half time. Snare on 3, moving sub and reese lines, dub echoes, sparse percussion.
future garage | rain, crackle, soft swing | 130 to 138 bpm. Two-step skeleton with rim and shaker, blurred pads, sub, small pitched melodies in long reverb.
footwork | triplet kicks, racing feet | 158 to 162 bpm. Rapid 808 kicks and toms in threes against a half-time clap, short jazzy phrases repeated and flipped.
# Electronic & experimental
electro | robot funk, 808 snap | 115 to 132 bpm. Syncopated 808 kick, crisp snare, square or saw bass riff, cold arps, minor key.
idm
ambient
downtempo | slow grooves for late rooms | 80 to 105 bpm. Easy break or 808, warm bass, one lyrical instrument, pads, gradual layering.
synthwave | neon highways, gated drums | 84 to 118 bpm. Eighth-note saw bass, big snare, slow brass-like pads, heroic lead, arpeggio through a filter.
vaporwave | slowed-down malls, dreamlike loops | 60 to 90 bpm. Smooth jazz phrases slowed, detuned and looped, electric keys, sax, big reverb, strange edits.
chiptune
industrial | machines, metal, threat | 90 to 135 bpm. Driven kick, gong and anvil-like hits, crushed bass sequence, bleak drones, relentless pattern.
dark ambient | low drones, distant metal | Almost no pulse. Cellos, sub drones, bowed metal and gong, dissonance held and slowly shaded.
# Jazz
late-night jazz
swing
bebop | fast heads, faster changes | 180 to 260 bpm. Unison sax and trumpet head full of chromatic turns, walking bass, ride cymbal, rapid ii-V motion, short inventive solos.
hard bop | blues, church and a loud horn section | 120 to 220 bpm. Riff-based minor or blues head in harmony, call and response, strong walking bass, solos that build.
cool jazz | light touch, long lines | 90 to 160 bpm. Soft horns in counterpoint, brushes, understated lyrical solos, plenty of silence.
modal jazz | one scale, open space | 100 to 160 bpm. Eight or sixteen bars per mode, quartal piano, bass pedal points, long searching solos.
spiritual jazz | chants, bells, rising heat | 80 to 140 bpm. Bass ostinato, harp or bells, tenor sax rising from prayer to cry, layered hand percussion.
jazz fusion
latin jazz | clave, congas, blazing horns | 100 to 220 bpm. Every part agrees with the clave. Montuno piano, tumbao bass, congas, horn heads, percussion break.
big band | sections shouting at each other | 110 to 200 bpm. Saxes, trumpets and trombones as three choirs, shout chorus, walking bass, kit setting up every hit.
new orleans brass | street parades, tumbling horns | 95 to 200 bpm. Low brass bass line, second-line snare and bass drum, trumpet lead with clarinet and trombone weaving around it.
ragtime | striding left hand, syncopated right | 80 to 105 bpm in 2/4. Solo piano or small band, oom-pah left hand, syncopated tune, AABBACCDD form.
jazz manouche | racing strings, no drums needed | 120 to 240 bpm. Two nylon or jazz guitars, one pumping chords on every beat, solo violin, upright bass, minor sixth chords.
smooth jazz | polished sax, easy evenings | 80 to 105 bpm. Soprano-like alto sax tune, electric keys, clean guitar, light backbeat, gentle key change.
# Folk, country & blues
folk
bluegrass
celtic
country | twang, stories, a steady train | 85 to 130 bpm. Alternating root-fifth bass, brushed train beat, acoustic picking, solo violin fills between phrases of the tune.
americana | dusty roads, slow gold light | 70 to 110 bpm. Fingerpicked guitar, harmonica, organ far back, brushed kit, open chords.
blues
medieval | drones, pipes, stone halls | Modal, often in 3 or 6. Recorders, harp, frame drum, open fifths and drones, dance pieces with repeated strains.
nordic folk | fiddles, frost, long dusk | 80 to 125 bpm, often in 3 with an uneven lilt. Solo violin with drone, harp or zither, low strings, minor with a raised fourth.
# Latin & Caribbean
bossa nova
samba
latin
salsa | clave, piano, brass, no sitting down | 160 to 210 bpm. 2-3 or 3-2 clave kept throughout, tumbao bass ahead of the beat, piano montuno, congas, trumpet and trombone calls.
son cubano | guitars, bongos, warm evenings | 100 to 160 bpm. Clave, guitar arpeggio riffs, bongos, muted trumpet, verses then a call-and-response montuno.
mambo | brass riffs stacked to the ceiling | 170 to 200 bpm. Saxes hold a riff, trumpets answer high above, congas and timbale-like toms, sudden stops.
bolero | slow, moonlit, devoted | 70 to 100 bpm. Nylon guitar, soft bongos and maracas-like shaker, violins, a long aching tune.
cumbia | shuffling scraper, accordion, hips | 85 to 110 bpm. Shaker in long-short-short, off-beat keys, root-fifth bass, accordion or clarinet melody.
bachata | picked guitars, sweet trouble | 120 to 140 bpm. Arpeggiated lead guitar, bongo with accent on 4, bass skipping beat 2, minor tune.
merengue | quick two-step, dizzy saxes | 130 to 165 bpm. Two-beat pulse, rapid interlocking sax riffs, scraper on sixteenths, simple chords.
reggaeton | dembow and low-slung bass | 88 to 100 bpm. The dembow kick and snare pattern throughout, sub bass, sparse pluck or bell hook in minor.
baile funk | drum chants, raw and fast | 128 to 150 bpm. Tamborzao-style 808 and conga pattern, bare bass, tiny loud melodic hook, breaks.
forró | accordion, zabumba, dust | 95 to 130 bpm. Accordion lead in mixolydian, low drum syncopated against a triangle-like chime, dancing bass.
choro | nimble tunes, weeping and laughing | 80 to 130 bpm in 2/4. Flute or clarinet lead with constant sixteenths, nylon guitar bass runs, rondo form.
andean | pipes, plucked strings, thin air | 80 to 120 bpm. Recorder and ocarina melodies in pentatonic minor, strummed small guitar, deep frame drum.
mariachi | trumpets, violins, big heart | 90 to 180 bpm, often 3/4 against 6/8. Trumpets in thirds, violins, strummed guitar, bass on 1 and 3.
tango
flamenco | handclaps, flying fingers, fire | Twelve-beat or 4/4 cycles, Phrygian harmony. Nylon guitar rasgueado and runs, claps, cajon, silence as drama.
reggae & dub
ska | up-strokes and sprinting horns | 120 to 165 bpm. Guitar and piano on every off-beat, walking bass, tenor sax, trumpet and trombone tune.
dancehall | sparse riddims, sharp snap | 90 to 110 bpm. Three-three-two kick and snare, synth bass, one stabbing hook, lots of air.
calypso & soca | steel-bright tunes, carnival legs | 100 to 160 bpm. Marimba or chimes play the bright tune, syncopated kick, brass hits, major key.
# Africa, Middle East & Asia
afrobeat
afrobeats | easy bounce, bright guitars | 98 to 112 bpm. Three-two kick and rim pattern, short guitar licks, soft synth bass, shaker, simple warm hook.
highlife | sparkling guitars, brass, palm shade | 105 to 130 bpm. Two or three interlocking clean guitar lines, bell pattern on claves, horns in thirds, major key.
desert blues | rolling guitars, open horizon | 85 to 125 bpm. Pentatonic guitar riff over a drone, claps on the off-beat, loping 6/8 or 4/4, long vamp.
ethio-jazz | five-note scales, smoky horns | 85 to 120 bpm. Ethiopian pentatonic modes, vibraphone, sax and trumpet unison, organ, rolling 6/8 or slinky 4/4.
kora & mbira | rippling strings, circling patterns | 80 to 130 bpm. Harp and kalimba interlocking in threes against twos, a melody emerging from the pattern.
levantine
arabic classical | ornamented strings, deep modes | Maqam-like modes such as Hijaz and Nahawand. Unison violins with ornaments, zither, darbuka, a free solo then a composed dance.
persian classical | plucked poetry, patient melody | Zither, frame drum and violin in long modal phrases. Free-time opening, then a lively 6/8.
anatolian rock | fuzz, odd meters, old melodies | 95 to 135 bpm, 4/4 or 9/8 as 2+2+2+3 marked by all. Driven guitar and organ play folk tunes over a funk kit.
klezmer | laughing clarinet, wedding feet | 90 to 180 bpm. Clarinet and violin with bends, accordion chords, tuba-like bass, Freygish scale, speeding up.
balkan brass | racing horns, uneven feet | 120 to 200 bpm, 4/4, 7/8 or 9/8 with the whole band marking the grouping. Trumpets in thirds, trombone off-beats, big drum.
indian classical | one raga, slow dawn to blaze | One scale and drone throughout. Free zither and flute opening, then a rhythmic cycle on hand drums with growing speed.
bollywood | strings, dhol, bright spectacle | 95 to 135 bpm. Unison violins answer the tune, layered hand drums, sudden key and scene changes.
southeast asian
gamelan | shimmering bronze, nested cycles | Marimba, vibraphone, glockenspiel and gongs. Low gongs mark long cycles, each higher part twice as fast, five-note scales.
japanese traditional | zither, flute, meaningful silence | Zither and flute in In or Yo scales, big drum strokes, free breathing time, few notes.
chinese traditional | flowing zither, silk and river | Zither, flute and solo violin in major pentatonic, slides and tremolo, landscape-like pacing.
# Classical & film
chamber
baroque
classical | balance, wit, clean phrases | Balanced four-bar phrases, sonata or rondo form, strings with oboes and flutes, clear cadences and good surprises.
romantic | sweeping strings, wide feeling | Expressive long melodies, chromatic harmony, swelling dynamics, piano or violin leading an orchestra.
solo piano
string quartet | four voices, one argument | Two violins, viola and cello only. Equal parts, imitation, contrasting movements of mood inside one piece.
minimalism
modern classical | felt piano, strings, stillness | 60 to 100 bpm. Repeating piano figure, slow string swells, light pulses, one emotional turn.
waltz | ballrooms, spinning, chandeliers | 150 to 190 bpm in 3/4. Bass on one, chords on two and three, chain of contrasting tunes, a slow introduction, a rush at the end.
café waltz
sacred & choral | hushed voices in high vaults | Slow. Wordless choir, organ, bells, suspensions that resolve gently, cathedral reverb.
cinematic
epic orchestral | drums, brass, impossible mountains | 70 to 150 bpm. Low string ostinato, massed drums, brass theme, choir, one long climb with a quiet middle.
film noir | wet streets, lonely trumpet | 55 to 85 bpm. Muted trumpet or alto sax, brushes, upright bass, minor chords with added tones, strings in shadow.
spy & library
storybook
video game | towns, dungeons, boss fights | Any tempo that suits one clear place or scene. A strong loopable theme with variations, light orchestral or chip colours.
musical theatre | overtures, patter, showstoppers | 90 to 150 bpm. A character tune that grows from quiet verse to full-band finish, tempo turns, key lift.
lullaby | music boxes, dim lamps | 55 to 80 bpm, often 3/4 or 6/8. Kalimba, glockenspiel, soft harp, a tiny tune, gentler with each verse.
`;
export const GENRES = []; let group = '';
for (const line of ALL.trim().split('\n')) {
  if (line.startsWith('# ')) { group = line.slice(2); continue; }
  let [name, about, how] = line.split(' | '); if (!about) [, about, how] = FIRST.find(f => f[0] === name); GENRES.push({ name, about, how, group });
}
