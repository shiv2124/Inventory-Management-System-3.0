import Icon from '../ui/Icon';
import './dashboard.css';

export default function MetricButton({ label, value, detail, icon, tone, onClick }) {
  return <button type="button" className="dashboard-metric" onClick={onClick}>
    <div className="dashboard-metric-top"><span>{label}</span><span className={`dashboard-icon ${tone}`}><Icon name={icon} /></span></div>
    <strong>{value}</strong><small>{detail}</small>
  </button>;
}
