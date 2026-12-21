import {useId,useRef,useState,useEffect} from 'react';
import {Link} from 'react-router-dom';
import usePricingViews from '../../hooks/usePricingViews';
import {useAuth} from '../../context/AuthContext';
import {usePageDataScope} from '../../context/PageDataScope';
import {useData} from '../../context/DataContext';
import {useModalFocusTrap} from '../../hooks/useModalFocusTrap';
import {attentionProducts,attentionDestination} from '../../services/stockPresentation';
import {canViewPricing} from '../../services/pricingView';
import {PRICING_PATH} from '../../config/pricingNavigation';
import Icon from '../ui/Icon';
import Badge from '../ui/Badge';

export default function StockNotifications({onOpen}){
  const {can}=useAuth(),rows=usePricingViews(),entries=attentionProducts(rows,can);
  const [open,setOpen]=useState(false),wrapper=useRef(null),panel=useRef(null),trigger=useRef(null),id=useId();
  const {setNotificationsOpen}=usePageDataScope();
  const {stockBadgeCount}=useData();
  useEffect(()=>{setNotificationsOpen(open);return()=>setNotificationsOpen(false);},[open,setNotificationsOpen]);
  const count=open?entries.length:stockBadgeCount;
  function close(){setOpen(false);trigger.current?.focus();}
  useModalFocusTrap(open,close,panel);
  useEffect(()=>{if(!open)return;function outside(event){if(!wrapper.current?.contains(event.target))setOpen(false);}document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[open]);
  if(!can('stock_view')&&!canViewPricing(can))return null;
  return <div ref={wrapper} className="stock-notification"><button ref={trigger} type="button" className="stock-notification-trigger" aria-label={`Stock notifications: ${count} ${count===1?'product needs':'products need'} attention`} aria-expanded={open} aria-controls={id} aria-haspopup="dialog" onClick={()=>{if(!open)onOpen?.();setOpen(value=>!value);}}><Icon name="bell"/>{count>0&&<span>{count}</span>}</button>
    {open&&<section ref={panel} id={id} role="dialog" aria-modal="false" aria-label="Stock notifications" className="stock-notification-panel"><header><div><h2>Notifications</h2><p>{entries.length} {entries.length===1?'product needs':'products need'} attention</p></div><button type="button" className="button-ghost button-small" aria-label="Close notifications" onClick={close}><Icon name="x"/></button></header><p className="stock-help px-5">Active issues clear when the required checks pass.</p><div className="stock-notification-items">{!entries.length?<p className="panel-empty">No stock issues require attention.</p>:entries.map(({product,issues})=>{
      const actions=[...new Map(issues.map(issue=>attentionDestination(product.id,issue,can)).filter(Boolean).map(action=>[action.to,action])).values()];
      return <article key={product.id}><h3>{product.name}</h3><div className="stock-issue-badges">{issues.map(issue=><Badge key={issue.key} tone={issue.tone}>{issue.quantity} {product.unit||'pcs'} · {issue.label}</Badge>)}</div><div className="stock-notification-actions">{actions.map(action=><Link key={action.to} to={action.to} onClick={()=>setOpen(false)}>{action.label} <span aria-hidden="true">↗</span></Link>)}</div></article>;
    })}</div><footer><span>Only issues permitted for your role.</span>{canViewPricing(can)&&<Link to={PRICING_PATH} onClick={()=>setOpen(false)}>Pricing worklist ↗</Link>}</footer></section>}
  </div>;
}
