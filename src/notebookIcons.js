// Static paths only. The surrounding control supplies the localized name.
const icons = {
    search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
    select: '<path d="m2 6 2 2 4-5m3 3h10M2 15l2 2 4-5m3 3h10M11 20h7"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/>',
    back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
    today: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/><circle cx="8" cy="15" r="1" fill="currentColor"/>',
    all: '<rect x="5" y="3" width="16" height="18" rx="3"/><path d="M3 8h4m-4 4h4m-4 4h4m4-8h6m-6 4h4"/>',
    done: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    settings: '<path d="M10 2h4l.6 2.4 2 .8 2.2-1.1 2.5 3.2-1.6 1.9.4 2.1 2 1.3-1 4-2.6.1-1.4 1.6.4 2.3-3.6 1.7L12 20.5l-1.9 1.8-3.6-1.7.4-2.3-1.4-1.6-2.6-.1-1-4 2-1.3.4-2.1-1.6-1.9 2.5-3.2 2.2 1.1 2-.8Z"/><circle cx="12" cy="12" r="3.3"/>',
    bell: '<path d="M18 9a6 6 0 0 0-12 0c0 5-2 6-3 8h18c-1-2-3-3-3-8Zm-8 11q2 3 4 0M12 2v1"/>',
    note: '<path d="M14 21H6q-3 0-3-3V6q0-3 3-3h12q3 0 3 3v8l-7 7Zm0 0v-5q0-2 2-2h5M8 8h8m-8 4h4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    pin: '<path d="m15 3 6 6m-5-5-6 5-4 1-1 1 8 8 1-1 1-4 5-6M9 15l-6 6"/>',
    filter: '<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>'
};

export function icon(name, size = 21) {
    return `<svg aria-hidden="true" focusable="false" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}
