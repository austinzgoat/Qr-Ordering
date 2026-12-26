/** Dates are plain days like "2027-01-31", counted in UTC so that no clock change can skip or repeat one. */
export const plusDays = (date: string, days: number) => new Date(Date.parse(date) + days * 24 * 3600_000).toISOString().slice(0, 10);
