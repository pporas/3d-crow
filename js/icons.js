// 버튼 아이콘 (24×24, 선 그림)
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  lie: svg('<path d="M3 18V8"/><path d="M3 14h18v4"/><path d="M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.6"/>'),
  sleep: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/><path d="M15 4h4l-4 4h4"/>'),
  wake: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'),
  desk: svg('<path d="M3 11h18"/><path d="M5 11v9M19 11v9"/><path d="M14 11V8l3-4 2 1.5"/><path d="M16 4.5l3.5 2"/><path d="M7 8h4"/>'),
  water: svg('<path d="M4 10h10v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z"/><path d="M14 12l5-4"/><path d="M19 8l1.5 1"/><path d="M6 10a3 3 0 0 1 6 0"/><path d="M21 13v1.5M19.5 15.5v1.5"/>'),
  book: svg('<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/>'),
  wave: svg('<path d="M7 13c-2-1-3-3.5-2-6 2.5 0 4.5 1.5 5.5 4"/><path d="M10.5 11c0-3 1.5-5.5 4-7 1 2.5.5 5.5-1.5 7.5"/><circle cx="12" cy="16" r="4.5"/><path d="M12 15.5l1.6.8-1.6.8"/>'),
  coin: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="5"/><path d="M12 9.5v5"/>'),
  fixcam: svg('<path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3"/><path d="M8.5 11.5 12 8.5l3.5 3v4.5h-7z"/>'),
  wander: svg('<path d="M7 20c-1.5 0-2.5-1.2-2.2-3l.6-3.5c.3-1.6 2.6-1.6 2.9 0l.4 3.2c.2 1.8-.4 3.3-1.7 3.3z"/><path d="M16.5 12c-1.4 0-2.3-1.2-2-2.9l.6-3.4c.3-1.6 2.5-1.6 2.8 0l.3 3.1c.2 1.8-.4 3.2-1.7 3.2z"/>'),
};
