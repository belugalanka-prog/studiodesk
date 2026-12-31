// One small line-icon set (24×24, inherits the text colour).
const P = {
  home: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', clients: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 15c1.9.8 3 2.6 3 5',
  projects: 'M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z', tasks: 'M4 4h16v16H4zM8 12l3 3 5-6', quote: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h4', invoice: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  services: 'M4 12V5a1 1 0 0 1 1-1h7l8 8-8 8zM8 8h.01', payments: 'M3 6h18v12H3zM3 10h18M7 15h3', expenses: 'M4 5h13v3M4 5v13a1 1 0 0 0 1 1h15V8H5a1 1 0 0 1-1-1.5M16 13.5h.01', calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  files: 'M7 3h7l5 5v13H7zM14 3v5h5', messages: 'M4 5h16v11H9l-5 4z', reports: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6', audit: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  business: 'M4 20V8l8-4 8 4v12zM9 20v-5h6v5M9 10h.01M15 10h.01', profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5', bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4', theme: 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z',
  portfolio: 'M3 5h18v14H3zM10 9l5 3-5 3z',
  signout: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', menu: 'M4 7h16M4 12h16M4 17h16', close: 'M6 6l12 12M18 6 6 18', switch: 'M8 9l4-4 4 4M8 15l4 4 4-4', check: 'M5 12l5 5 9-10', alert: 'M12 4 2.8 20h18.4zM12 10v4M12 17h.01', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', profit: 'M4 17l5-5 4 4 7-8M15 8h5v5'
};
export const icon = name => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[name] || P.files}"/></svg>`;
