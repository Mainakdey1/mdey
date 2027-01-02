// Pixel-art sprites for the Stardew-style portfolio page.
//
// Each sprite is a small ASCII grid: one character = one pixel, mapped through
// STARDEW_PALETTE ("." is transparent). The portfolio component run-length
// merges the rows into <rect>s: icons are stamped inline next to headings and
// chips, while the hero landscape mounts its sprites once in <defs> and places
// them across the scene. Everything here is original art.

export const STARDEW_PALETTE: Record<string, string> = {
  k: "#3b2412", // dark outline
  b: "#7a4b2b", // wood dark
  h: "#a5683a", // wood light
  y: "#f4c64f", // gold
  Y: "#c98f2b", // gold dark
  w: "#fbf1d9", // cream / paper
  W: "#e3cfa4", // cream shade
  r: "#d9583d", // red
  R: "#f08055", // red light
  d: "#9c3829", // red dark
  g: "#5c9a3f", // leaf
  G: "#8cc65a", // leaf light
  e: "#3a7234", // leaf dark
  t: "#2c5a33", // leaf deep
  s: "#f2c79c", // skin
  S: "#d49a6a", // skin shade
  n: "#4a6da3", // blue
  N: "#7aa3d6", // blue light
  p: "#8b5aa8", // purple
  P: "#b98bd0", // purple light
  c: "#8fd0f2", // sky blue
  C: "#f4fbff", // near white
  o: "#e8963c", // orange
  x: "#6b7683", // slate
  X: "#a9b4c0", // light slate
  m: "#e88fae", // pink
};

function art(source: string): string[] {
  return source
    .split("\n")
    .map((line) => line.replace(/[\s.]+$/, ""));
}

export const STARDEW_SPRITES: Record<string, string[]> = {
  /* ---- UI icons ---------------------------------------------------------- */

  heart: art(`
.kkk...kkk
krrrk.krrrk
krRrrkrrrrk
krRrrrrrrrk
krrrrrrrrdk
.krrrrrrdk
..krrrrdk
...krrdk
....kdk
.....k
`),

  star: art(`
.....k.....
....kyk....
....kyk....
...kyyyk...
kkkkkykkkkk
kyyyyyyyyyk
.kyyyyyyyk.
..kyyyyk...
..kyyyyk...
.kyyk.kyyk.
.kYk...kYk.
`),

  coin: art(`
..kkkkk..
.kyyyyyk.
kyyYyyyYk
kyyYyyyYk
kYYYYYYYk
kyyYyyyYk
kyyYyyyYk
.kyyyyyk.
..kkkkk..
`),

  sprout: art(`
...kk..
..kGgk.
k.kGgk.
kGkGgk.
kGGgggk
.kgggk.
..kbk..
...k...
`),

  book: art(`
..kkkkkkkkkk..
.kbbbbbbbbbbk.
.kbhhbbbbbbbk.
.kbhbbbbbbbbk.
.kbhbbbbbbbbk.
.kbhbbbbbbbbk.
.kbhbbbbbbbbk.
.kbhbbbbbbbyk.
.kbhhhhhhhbyk.
.kbbbbbbbbbbk.
..kbbbbbbbbk..
...kkkkkkkk...
`),

  pickaxe: art(`
.......kkk....
......kXXXk...
.....kXXXXXk..
kk..kXXXXXk...
kXkkXXXXXk....
.kXXXXXXk.....
..kXXXXk......
...kXXk.......
...khXk.......
..khkXk.......
..khk.k.......
.khk..........
.kbk..........
..k...........
`),

  gem: art(`
....kkk....
...kNNNk...
..kNWNNNk..
.kNWnnnNNk.
kNWnnnnnNNk
kNnnnnnnnNk
.knnnnnnnk.
..knnnnnk..
...knnnk...
....knk....
.....k.....
`),

  bubble: art(`
.kkkkkkkkkk.
kwwwwwwwwwwk
kwwwwwwwwwwk
kwwkkkwwwwwk
kwwwwwwwwwwk
kwwkkkkkwwwk
kwwwwwwwwwwk
.kwwwwwwwwk.
..kkkwwkkk..
....kwk.....
....kk......
`),

  gear: art(`
....kkkk....
..kkXXXXkk..
.kXXXXXXXXk.
.kXXkkkkXXk.
kXXk....kXXk
kXXk....kXXk
kXXk....kXXk
.kXXkkkkXXk.
.kXXXXXXXXk.
..kkXXXXkk..
....kkkk....
`),

  cylinder: art(`
..kkkkkkkk..
.kNNNNNNNNk.
kNWNNNNNNNNk
kNNNNNNNNNNk
.knnnnnnnnk.
.kNNNNNNNNk.
kNWNNNNNNNNk
kNNNNNNNNNNk
.knnnnnnnnk.
.kNNNNNNNNk.
..kkkkkkkk..
`),

  cloudIcon: art(`
....kkkk....
..kkCCCCkk..
.kCCCCCCCCk.
kCCCCCCCCCCk
kCCCCCCCCCCk
.kCCCCCCCCk.
..kkkkkkkk..
`),

  medal: art(`
.rr......rr.
krrk....krrk
krrk....krrk
.krrk..krrk.
..krrkkrrk..
...krrrrk...
..kkkkkkkk..
.kyyyyyyyyk.
kyyyyYYyyyYk
kyyyYCCYyyYk
kyyyYCCYyyYk
kyyyyYYyyyYk
.kyyyyyyyyk.
..kkkkkkkk..
`),

  quill: art(`
........kk..
.......kCk..
......kCCk..
.....kCCWk..
....kCCWk...
...kCCWk....
..kCCWk.....
.kCCWk......
.kCWk.......
kCWk........
kCk.........
kkk.........
kbk.........
kbk.........
..k.........
`),

  envelope: art(`
.kkkkkkkkkkkkkk.
kwwwwwwwwwwwwwwk
kwkwwwwwwwwwwkwk
kwwkwwwwwwwwkwwk
kwwwkwwwwwwkwwwk
kwwwwkwwwwkwwwwk
kwwwwwkrrkwwwwwk
kwwwwwwrrwwwwwwk
kwwwwwwwwwwwwwwk
kWWWWWWWWWWWWWWk
.kkkkkkkkkkkkkk.
`),

  house: art(`
.....kkkk.....
....krrrrk....
...krrrrrrk...
..krrrrrrrrk..
.kkkkkkkkkkkk.
.kbbbbbbbbbbk.
.kbwkwwwwkwbk.
.kbwkwwwwkwbk.
.kbwwwwkkwwbk.
.kbwwwwkbwwbk.
.kWWWWWkbWWWk.
.kkkkkkkkkkkk.
`),

  sproutIcon: art(`
......kk..
.....kGgk.
..k..kGgk.
.kGk.kGgk.
.kGgkGggk.
..kGGgggk.
...kgggk..
....kbk...
....kbk...
.....k....
`),

  /* ---- Hero scenery ------------------------------------------------------ */

  sun: art(`
.......kkkkkk.......
.....kkYYYYYYkk.....
...kkYYyyyyyyYYkk...
..kYYyyyyyyyyyyYYk..
.kYyyyyYYYYYYyyyyYk.
.kYyyyYYYYYYYYyyyYk.
kYyyyYYYYYYYYYYyyyYk
kYyyyYYYYYYYYYYyyyYk
kYyyyYYYYYYYYYYyyyYk
kYyyyYYYYYYYYYYyyyYk
kYyyyyYYYYYYYYyyyyYk
kYyyyyyyyyyyyyyyyyYk
kYyyyyyyyyyyyyyyyyYk
kYyyyyyyyyyyyyyyyyYk
kYyyyyyyyyyyyyyyyyYk
kYyyyyyyyyyyyyyyyyYk
.kYyyyyyyyyyyyyyyYk.
.kYyyyyyyyyyyyyyyYk.
..kYyyyyyyyyyyyyYk..
...kkYyyyyyyyyYkk...
.....kkYYYYYYkk.....
.......kkkkkk.......
`),

  "cloud-a": art(`
..............XXXXXXXXX..............
............XCCCCCCCCCCCX............
.........XXXCCCCCCCCCCCCCCCXXX.......
.......XXCCCCCCCCCCCCCCCCCCCCCXX.....
.....XXCCCCCCCCCCCCCCCCCCCCCCCCCXX...
....XCCCCCCCCCCCCCCCCCCCCCCCCCCCCCX..
..XXCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCX.
.XXCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCX.
.XCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCX
..XWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWX.
...XXWWWWWWWWWWWWWWWWWWWWWWWWWWWWXX..
.....XXXWWWWWWWWWWWWWWWWWWWWWWXXX....
........XXXXXXXXXXXXXXXXXXXXX........
`),

  "cloud-b": art(`
.........XXXXXXX.........
.......XXCCCCCCCXX.......
.....XXCCCCCCCCCCCXX.....
...XXCCCCCCCCCCCCCCCXX...
..XCCCCCCCCCCCCCCCCCCCX..
.XXCCCCCCCCCCCCCCCCCCCCX.
.XCCCCCCCCCCCCCCCCCCCCCCX
..XWWWWWWWWWWWWWWWWWWWWX.
...XXWWWWWWWWWWWWWWWWXX..
.....XXXWWWWWWWWWWXXX....
........XXXXXXXXXX.......
`),

  tree: art(`
........kkkkkkkk........
......kkGGggggggkk......
....kkGGGGggggggggkk....
...kGGGGggggggggggggk...
..kGGGgggggeggggggggk...
.kGGgggggggggggggggggk..
.kGgggggggggggggggeggk..
kGggggggggggggggggggggk.
kgggggggggggggggggggggk.
kgggggggggggggggggggggk.
kggggeggggggggggggggggk.
.kggggggggggggggggggggk.
.kgggggggggggggggggggk..
..kgggggggggggggggggk...
...kkgggggggggggggkk....
.....kkkgggggggkkk......
........kkbkkk..........
.........kbk............
.........kbk............
.........kbk............
........kkbkk...........
........kbkbk...........
........kkbkk...........
.........kkk............
`),

  pine: art(`
......kk......
.....kGgk.....
....kGGggk....
...kGGggggk...
....kGgggk....
...kGGggggk...
..kGGGgggggk..
...kGggggk....
..kGGggggggk..
.kGGGgggggggk.
..kGggggggk...
.kGGggggggggk.
kGGGgggggggggk
.kkggggggggkk.
...kbbbbbk....
....kbbk......
....kbbk......
....kbbk......
...kkbbkk.....
...kkkkkk.....
`),

  chicken: art(`
...k...kk.
..krk.kwwk
..kwwwwwwk
..kwwwwwwk
.kwwwwwwwk
.kwwwwwwwk
..kwwwwk..
...kyk....
...kyk....
`),

  fence: art(`
.kk....kk....kk.
khhk..khhk..khhk
khhk..khhk..khhk
kkkkkkkkkkkkkkkk
khhk..khhk..khhk
khhk..khhk..khhk
kkkkkkkkkkkkkkkk
khhk..khhk..khhk
khhk..khhk..khhk
.kk....kk....kk.
`),

  pond: art(`
....kkkkkkkkkkkkkkkkkk....
..kkNNNNNNNNNNNNNNNNNNkk..
.kNNNNNNNNNNNNNNNNNNNNNNk.
kNNNNNGGGNNNNNNNccNNNNNNNk
kNNNNGGgGGNNNNNccccNNNNNNk
kNNNNGGGGGNNNNNNccNNNNNNNk
kNNNNNGGGNNNNNNNNNNNNNnNNk
kNNNNNNNNNNNGGGNNNNNNnnNNk
kNNNNNNNNNNGGgGGNNNNNnnNNk
.kNNNNNNNNNNGGGNNNNNNNNNk.
..kkNNNNNNNNNNNNNNNNNNkk..
....kkkkkkkkkkkkkkkkkk....
`),

  flowersRed: art(`
.r.r..
rrRrr.
.rrr..
..k...
.kGk..
..k...
`),

  flowersYellow: art(`
.y.y..
yyYyy.
.yyy..
..k...
.kGk..
..k...
`),

  tuft: art(`
.k.k.
.kGk.
.kGk.
`),

  /* ---- Farmer portrait --------------------------------------------------- */

  farmer: art(`
.....kkkkkkkkkk.....
...kkYYYYYYYYYYkk...
..kYYYyyyyyyyyYYYk..
.kYYYYYYYYYYYYYYYYk.
.kYkkkkkkkkkkkkkkYk.
.kkbbbbbbbbbbbbbbkk.
..kbbbbbbbbbbbbbbk..
..kbbssssssssssbbk..
..kbssksssssskssbk..
..kbssksssssskssbk..
..kbsssssssssksssbk.
..kbsssssksssssssbk.
..kbsssssssssssssbk.
...kbssssssssssbk...
....kkbbbbbbbbkk....
......kkkkkkkk......
....kkrrrrrrrrkk....
...krrrrrRrrrrrrk...
..krrrrrrRrrrrrrrk..
..krrrrrrrrrrrrrrk..
.kwwrrrrrrrrrrrrwwk.
.kwwkkkkkkkkkkkkwwk.
`),

  /* ---- Little valley walker (4-frame front-facing walk cycle) ------------- */

  walker0: art(`
....kkkkkk....
..kkYyyyyYkk..
.kYyyyyyyyyYk.
kYYYYYYYYYYYYk
.kkbbbbbbbbkk.
..kbssssssbk..
..kbskssksbk..
..kbssssssbk..
...kssssssk...
.krrrrrrrrrrk.
ksrrnnnnnnrrsk
ksrrnnnnnnrrsk
.krrnnnnnnrrk.
..knnnnnnnnk..
..knnk..knnk..
..knnk..knnk..
..knnk..kbbk..
..knnk..kkkk..
..kbbk........
..kkkk........
`),

  walker1: art(`
....kkkkkk....
..kkYyyyyYkk..
.kYyyyyyyyyYk.
kYYYYYYYYYYYYk
.kkbbbbbbbbkk.
..kbssssssbk..
..kbskssksbk..
..kbssssssbk..
...kssssssk...
.krrrrrrrrrrk.
ksrrnnnnnnrrsk
ksrrnnnnnnrrsk
.krrnnnnnnrrk.
..knnnnnnnnk..
..knnk..knnk..
..knnk..knnk..
..knnk..knnk..
..knnk..knnk..
..kbbk..kbbk..
..kkkk..kkkk..
`),

  walker2: art(`
....kkkkkk....
..kkYyyyyYkk..
.kYyyyyyyyyYk.
kYYYYYYYYYYYYk
.kkbbbbbbbbkk.
..kbssssssbk..
..kbskssksbk..
..kbssssssbk..
...kssssssk...
.krrrrrrrrrrk.
ksrrnnnnnnrrsk
ksrrnnnnnnrrsk
.krrnnnnnnrrk.
..knnnnnnnnk..
..knnk..knnk..
..knnk..knnk..
..kbbk..knnk..
..kkkk..knnk..
........kbbk..
........kkkk..
`),

  walker3: art(`
....kkkkkk....
..kkYyyyyYkk..
.kYyyyyyyyyYk.
kYYYYYYYYYYYYk
.kkbbbbbbbbkk.
..kbssssssbk..
..kbskssksbk..
..kbssssssbk..
...kssssssk...
.krrrrrrrrrrk.
ksrrnnnnnnrrsk
ksrrnnnnnnrrsk
.krrnnnnnnrrk.
..knnnnnnnnk..
..knnk..knnk..
..knnk..knnk..
..knnk..knnk..
..knnk..knnk..
..kbbk..kbbk..
..kkkk..kkkk..
`),
};
