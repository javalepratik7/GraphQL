// src/services/format.js
// DateTime fields arrive as ISO strings ("2026-10-01T09:00:00.000Z"), step 2's scalar.
const dateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export const formatDate = (iso) => (iso ? dateFormat.format(new Date(iso)) : '');
