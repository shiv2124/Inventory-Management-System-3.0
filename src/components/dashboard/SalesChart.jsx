import { Link } from 'react-router-dom';
import { money } from '../sales/salesFormatting';
import { salesSeries } from './salesSeries';

const label = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const scale = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });

export default function SalesChart({ sales, refunds, today, error, canReport }) {
  const points = salesSeries(sales, refunds, today);
  const total = points.reduce((sum, point) => sum + point.net, 0);
  const values = points.map(point => point.net);
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const range = high - low;
  const baseline = range ? -low / range * 100 : 0;
  const ticks = high && low
    ? [high, 0, low].filter(tick => !tick || Math.abs(tick) / range > 0.15)
    : [high, (high + low) / 2, low];

  return <section className="dashboard-panel sales-chart" aria-label="Net sales over seven days">
    <div className="dashboard-panel-title">
      <div><h3>Net sales</h3><p>Last 7 days · Sales less refunds</p></div>
      {canReport && <Link className="dashboard-link" to="/sales/reports">Sales reports ↗</Link>}
    </div>
    {error ? <p className="dashboard-empty">Sales data is unavailable.</p> : <>
      <strong className="sales-chart-total">{money(total)}</strong>
      <div className="sales-plot">
        {range > 0 && ticks.map(tick => <div key={tick} aria-hidden="true"
          className="sales-guide" style={{bottom: (tick - low) / range * 100 + '%'}}>
          <span>₹{scale.format(tick / 100)}</span>
        </div>)}
        {!range && <span className="sales-flat">No net sales in the last 7 days</span>}
        {points.map(({date, net}) => {
          const text = label.format(new Date(date));
          return <div key={date} className="sales-day" tabIndex={0} role="img"
            aria-label={text + ', net sales ' + money(net)}>
            <span className="sales-bar" data-negative={net < 0} style={{
              bottom: (net < 0 ? baseline + net / range * 100 : baseline) + '%',
              height: (range ? Math.abs(net) / range * 100 : 0) + '%'
            }} />
            <span className="sales-value">{money(net)}</span>
            <span className="sales-date">{date === today ? 'Today' : text}</span>
          </div>;
        })}
      </div>
    </>}
  </section>;
}
