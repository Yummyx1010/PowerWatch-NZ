export function shiftDays(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function monthKey(date: string): string {
  return date.slice(0, 7);
}

export function weekKey(date: string): string {
  const value = new Date(`${date}T12:00:00Z`);
  const weekday = (value.getUTCDay() + 6) % 7;
  value.setUTCDate(value.getUTCDate() - weekday);
  return value.toISOString().slice(0, 10);
}

export function seasonKey(date: string): string {
  const month = Number(date.slice(5, 7));
  const year = date.slice(0, 4);
  const season = month >= 12 || month <= 2 ? "Summer" : month <= 5 ? "Autumn" : month <= 8 ? "Winter" : "Spring";
  const seasonYear = month === 12 ? Number(year) + 1 : Number(year);
  return `${seasonYear} ${season}`;
}

export function seasonFromMonth(monthIndex: number): string {
  return monthIndex === 11 || monthIndex <= 1 ? "Summer" : monthIndex <= 4 ? "Autumn" : monthIndex <= 7 ? "Winter" : "Spring";
}
