// Who is visiting, and what really limits each of them. The browser enforces all of this.
export const FAMILY = {
  grandma: {
    name: 'Grandma', patience: 100, phone: false, blur: 1.9, contrast: 0.88, shake: [3.5, 5],
    labels: { made_it: 'She made it', made_it_unknowingly: 'She did it, but nobody told her', thinks_so: "She thinks she did it. She didn't.", gave_up: 'She gave up' },
    closer: 'She leans in close.', done: 'She puts her glasses down.', quit: 'She closes the lid and goes to make tea.', out: 'That was her last bit of patience.',
  },
  teen: {
    name: 'The teen', patience: 60, phone: true, blur: 0, contrast: 1, shake: [1, 1.5],
    skims: 15, // blocks with more words than this are a gray scribble until read properly
    slow: 4, // patience per second a page takes to load, after the first
    cost: { squint: 6, wait: 8 }, nothing: 9,
    labels: { made_it: 'They made it', made_it_unknowingly: 'They did it, but nobody told them', thinks_so: "They think they did it. They didn't.", gave_up: 'They left' },
    closer: 'They stop and actually read it.', done: 'They lock the phone.', quit: 'They swipe the page away.', out: "They're already looking at something else.",
  },
  dad: {
    name: 'Dad', patience: 90, phone: true, blur: 0, contrast: 1, shake: [3, 6],
    stretch: 4, // extra for anything his thumb can't comfortably reach
    typing: 8, // one patience for every so many letters typed with one thumb
    baby: [3, 8, 14], // after these steps he puts the phone down, and the page has to load again
    labels: { made_it: 'He made it', made_it_unknowingly: 'He did it, but nobody told him', thinks_so: "He thinks he did it. He didn't.", gave_up: 'He gave up' },
    closer: 'He holds the phone up close.', done: 'He pockets the phone.', quit: 'He puts the phone down. The baby wins.', out: 'He has no hands and no patience left.',
  },
};
export const whoIs = (id = 'grandma') => FAMILY[id] ?? FAMILY.grandma;
// One right thumb on a phone held low: the top fifth and the far top corner are a stretch.
export const outOfReach = (x, y, view) => y < view.height * 0.2 || (x < view.width * 0.25 && y < view.height * 0.38);
