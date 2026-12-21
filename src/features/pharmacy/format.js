export const label = value => (value || '').replaceAll('_', ' ').toLowerCase().replace(/^./, c => c.toUpperCase());
export const date = value => value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not yet available';
