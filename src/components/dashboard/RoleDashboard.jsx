import {useNavigate} from 'react-router-dom';
import {useAuth} from '../../context/AuthContext';
import {useData} from '../../context/DataContext';
import {useSales} from '../../hooks/useSales';
import {useShop} from '../../hooks/useShop';
import PageHeader from '../patterns/PageHeader';
import Icon from '../ui/Icon';
import Button from '../ui/Button';
import {isApprovedPR,prAllocation} from '../../utils/prAllocation';
import {day} from '../sales/salesFormatting';
import './dashboard.css';
import SalesChart from './SalesChart';
import MetricButton from './MetricButton';
export default function RoleDashboard(){
 const {can}=useAuth(),{shop}=useShop(),data=useData(),{sales=[],refunds=[],error}=useSales(),go=useNavigate();
 const products=data.products.filter(p=>p.status==='ACTIVE'),today=day(),out=products.filter(p=>Number(p.stockQuantity)<=0),low=products.filter(p=>Number(p.stockQuantity)>0&&Number(p.stockQuantity)<=Number(p.reorderLevel??10));
 const healthy=products.length-low.length-out.length,incoming=data.purchaseOrders.filter(p=>['ORDERED','PARTIALLY_RECEIVED'].includes(p.status)),ready=data.purchaseRequisitions.filter(p=>isApprovedPR(p)&&prAllocation(p,data.purchaseOrders).remaining>0);
 const pendingPR=data.purchaseRequisitions.filter(p=>p.status==='PENDING_APPROVAL'),pendingPO=data.purchaseOrders.filter(p=>p.status==='PENDING_APPROVAL');
 const pricing=products.filter(p=>Number(p.pricingPendingQuantity)>0);
 const metrics=[can('products_view')&&['Active products',products.length,'SKUs in your catalog','package','/items/products','blue'],can('stock_view')&&['Need replenishment',low.length+out.length,`${out.length} out of stock · ${low.length} running low`,'alert','/inventory/stock','amber'],(can('grn_view')||can('purchases_view'))&&['Expected deliveries',incoming.length,'Ordered or partially received','truck',can('grn_view')?'/purchases/inward':'/purchases/orders','violet']].filter(Boolean);
 const tasks=[can('pr_approve')&&['Review purchase requests',pendingPR.length,'Stock requests awaiting a decision','/purchases/requisitions','clipboard'],can('po_approve')&&['Approve purchase orders',pendingPO.length,'Check quantities and supplier costs','/purchases/orders','cart'],can('po_create')&&['Prepare supplier orders',ready.length,'Approved requests ready for purchasing','/purchases/orders','building'],can('pricing_approve')&&['Review received stock pricing',pricing.length,'Resolve pricing before stock goes on sale','/items/products/pricing','tag'],['approve_catalog','products_approve','categories_approve','subcategories_approve','brands_approve','approve_staff','approve_roles'].some(p=>can(p))&&['Review store proposals',data.pendingApprovalsCount,'Catalog, staff and role requests','/approvals','shield']].filter(Boolean);
 const showSales=can('selling_price_view') && (can('sales_view') || can('reports_view'));
 return <div className="page dashboard"><PageHeader title="Store overview" subtitle={`${shop.name} · ${new Date().toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',weekday:'long',day:'numeric',month:'long'})}`} actions={<>{can('pos_billing')&&<Button onClick={()=>go('/sales/pos')}><Icon name="credit-card"/> Open POS</Button>}{can('pr_create')&&<Button variant="secondary" onClick={()=>go('/purchases/requisitions')}>Purchase requests ↗</Button>}</>}/>
 <div className="dashboard-metrics">{metrics.map(([label,value,detail,icon,path,tone])=><MetricButton key={label} label={label} value={value} detail={detail} icon={icon} tone={tone} onClick={()=>go(path)}/>)}</div>
 {(showSales || can('stock_view')) && <div className="dashboard-columns">
   {showSales && <SalesChart sales={sales} refunds={refunds} today={today} error={error} canReport={can('reports_view')} />}
 {can('stock_view')&&<section className="dashboard-panel"><div className="dashboard-panel-title"><div><h3>Inventory health</h3><p>{products.length} active products by stock level</p></div><button className="dashboard-link" onClick={()=>go('/inventory/stock')}>View stock ↗</button></div><div className="dashboard-health"><strong>{products.length?Math.round(healthy/products.length*100):0}%</strong><span>products above reorder level</span></div><div className="dashboard-health-bar" aria-label={`${healthy} healthy, ${low.length} low, ${out.length} out of stock`}>{[[healthy,'healthy'],[low.length,'low'],[out.length,'out']].map(([n,t])=><span key={t} className={t} style={{flex:n}}/>)}</div><div className="dashboard-legend">{[[healthy,'Healthy','healthy'],[low.length,'Low stock','low'],[out.length,'Out of stock','out']].map(([n,label,t])=><div key={label}><i className={t}/><span>{label}</span><b>{n}</b></div>)}</div></section>}
 </div>}
 <div className="dashboard-columns"><section className="dashboard-panel"><div className="dashboard-panel-title"><div><h3>Action centre</h3></div><span className="dashboard-chip">{tasks.reduce((n,t)=>n+t[1],0)} pending</span></div>{tasks.map(([title,count,note,path,icon])=><button key={title} onClick={()=>go(path)} className="dashboard-row"><span className="dashboard-row-icon"><Icon name={icon}/></span><span><b>{title}</b><small>{note}</small></span><strong>{count}</strong><span aria-hidden="true">›</span></button>)}{!tasks.length&&<p className="dashboard-empty">Open the tools available to your role using the navigation.</p>}</section>
 {can('stock_view')&&<section className="dashboard-panel"><div className="dashboard-panel-title"><div><h3>Replenishment watchlist</h3><p>Lowest physical stock first</p></div><button className="dashboard-link" onClick={()=>go('/inventory/stock')}>View all ↗</button></div>{[...out,...low].sort((a,b)=>Number(a.stockQuantity)-Number(b.stockQuantity)).slice(0,5).map(p=><button className="dashboard-row" key={p.id} onClick={()=>go('/inventory/stock?product='+encodeURIComponent(p.id))}><span className="dashboard-row-icon"><Icon name="package"/></span><span><b>{p.name}</b><small>{p.sku||'No SKU'} · Reorder at {p.reorderLevel??10}</small></span><span className="dashboard-chip">{p.stockQuantity||0} {p.unit}</span></button>)}{!out.length&&!low.length&&<p className="dashboard-empty">Your stock levels are healthy.</p>}</section>}
 </div></div>;
}
