import { day } from '../sales/salesFormatting.js';

export function salesSeries(sales, refunds, today) {
  const end = Date.parse(today + 'T12:00:00+05:30');
  const days = Array.from({length: 7}, (_, index) => {
    const date = new Date(end - (6 - index) * 86400000);
    return { date: day(date), net: 0 };
  });
  const byDate = new Map(days.map(point => [point.date, point]));
  for (const [records, sign] of [[sales, 1], [refunds, -1]]) {
    for (const record of records) {
      const point = record.createdAt && byDate.get(day(record.createdAt));
      if (point) point.net += sign * Number(record.totalPaise || 0);
    }
  }
  return days;
}
