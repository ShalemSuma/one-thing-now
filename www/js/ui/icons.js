// Inline stroke icons (24px grid). No icon font, so the app stays small and works offline.
const c = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

const PATHS = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  leaf: 'M5 19c0-8.5 6-14 15-14 0 9-6 15-14 15H5zM5 19l8-8',
  search: `${c(11, 11, 7)}M20 20l-4-4`,
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 18l-6-6 6-6',
  chevron: 'M6 9l6 6 6-6',
  more: `${c(5, 12, 1)}${c(12, 12, 1)}${c(19, 12, 1)}`,
  pencil: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  folderplus: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10v6M9 13h6',
  right: 'M9 6l6 6-6 6',
  left: 'M15 6l-6 6 6 6',
  swap: 'M4 8h13l-3-3M20 16H7l3 3',
  right: 'M9 6l6 6-6 6',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4',
  today: `M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8 3v4M16 3v4${c(12, 14, 2.5)}`,
  sunrise: `${c(12, 12, 4)}M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4`,
  week: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4M7 14h2M11 14h2M15 14h2M7 17h2M11 17h2',
  inbox: 'M3 13l3-8h12l3 8v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 13h5l1.5 2.5h5L16 13h5',
  all: 'M4 6h2M10 6h10M4 12h2M10 12h10M4 18h2M10 18h10',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  hash: 'M5 9h14M5 15h14M10 4L8 20M16 4l-2 16',
  flag: 'M5 21V4M5 4h12l-2.5 4.5L17 13H5',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 2.5 8 2.5 8h-17S6 15 6 9zM10 20.5a2.2 2.2 0 0 0 4 0',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
  mic: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3',
  send: 'M12 19V5M6 11l6-6 6 6',
  target: `${c(12, 12, 9)}${c(12, 12, 5)}${c(12, 12, 1)}`,
  tasks: 'M4 5h4v4H4zM4 15h4v4H4zM11 7h9M11 17h9',
  list: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  note: 'M5 3h14v12l-6 6H5zM13 21v-6h6M9 8h6M9 12h3',
  moon: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z',
  settings: `M4 7h9M17 7h3M4 17h3M11 17h9${c(15, 7, 2)}${c(9, 17, 2)}`,
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  sparkles: 'M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9zM18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z',
  play: 'M8 5l11 7-11 7z',
  stop: 'M7 7h10v10H7z',
  scissors: `${c(6, 6, 3)}${c(6, 18, 3)}M8.5 8l11.5 12M8.5 16L20 4`,
  briefcase: 'M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2',
  heart: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z',
  clock: `${c(12, 12, 9)}M12 7v5l3 2`,
  timer: `${c(12, 13, 8)}M12 9v4l2.5 1.5M10 2h4M19 6l-1.5 1.5`,
  key: `${c(8, 15, 4)}M11 12l9-9M17 6l3 3`,
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  upload: 'M12 15V3M7 8l5-5 5 5M5 21h14',
  tag: `M3 12V4h8l10 10-8 8z${c(7.5, 7.5, 1)}`,
  wave: 'M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2',
};

/** SVG markup for an icon; decorative unless a label is given. */
export function icon(name, size = 22, label = '') {
  const a = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" ${a}><path d="${PATHS[name] || ''}"/></svg>`;
}
