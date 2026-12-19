/**
 * Small line pictograms used inside board components (24 × 24, stroked).
 * Add an entry here and it becomes available to every component and template.
 */
export const PICTOGRAMS: Record<string, string> = {
  browser: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 9h18M6.5 6.5h.01M9.5 6.5h.01',
  server: 'M4 4h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 13h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1zM7 7.5h.01M7 16.5h.01',
  gateway: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4M12 4v4M12 16v4',
  service: 'M12 2.5l8 4.6v9.8l-8 4.6-8-4.6V7.1zM12 12l8-4.9M12 12v9.5M12 12L4 7.1',
  database: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  cache: 'M13 2L4 14h7l-1 8 9-12h-7z',
  queue: 'M3 6h4v12H3zM10 6h4v12h-4zM17 6h4v12h-4z',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9s1.3-6.4 3.8-9z',
  cloud: 'M7 18.5a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9.5z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20.5c0-3.3 3.6-6 8-6s8 2.7 8 6',
  mobile: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  lock: 'M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM8 11V7a4 4 0 0 1 8 0v4',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5h.01',
  note: 'M5 3h10l4 4v14H5zM15 3v4h4M8 12h8M8 16h5',
  warning: 'M12 3.5l9.5 17h-19zM12 10v5M12 18h.01',
  idea: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.300 1 2.100h5c0-.8.4-1.600 1-2.100A6 6 0 0 0 12 3z',
  table: 'M4 5h16v14H4zM4 10h16M10 5v14',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
};

export const CARD_ACCENTS: Record<string, { color: string; icon: string }> = {
  info: { color: '#5b8def', icon: 'info' },
  note: { color: '#eaa93b', icon: 'note' },
  warning: { color: '#f0708e', icon: 'warning' },
  code: { color: '#9b7bff', icon: 'code' },
};
