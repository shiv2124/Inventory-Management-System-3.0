import {useId,useRef,useState} from 'react';
import {useData} from '../../context/DataContext';
import {useAuth} from '../../context/AuthContext';
import {useModalFocusTrap} from '../../hooks/useModalFocusTrap';
import {joinReceivingOrders} from '../../services/liveInventory';
import PODetailsModal from '../purchases/PODetailsModal';
import GRNDetailsModal from '../purchases/GRNDetailsModal';
import ModalPortal from '../ui/ModalPortal';
import ModalCloseButton from '../ui/ModalCloseButton';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import {Link} from 'react-router-dom';
import {stockAdjustmentReference} from '../../services/stockAdjustmentReference';

function MissingDocument({label,onClose}) {
  const ref=useRef(null),title=useId();
  useModalFocusTrap(true,onClose,ref);
  return <ModalPortal onClose={onClose}><div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4"><section ref={ref} role="dialog" aria-modal="true" aria-labelledby={title} className="receipt-missing-dialog"><header><h2 id={title}>{label}</h2><ModalCloseButton onClick={onClose}/></header><p>This document is not available in the records allowed for your role. Its stock reference has been retained.</p></section></div></ModalPortal>;
}

// Use existing snapshots; source documents open above the current page/modal.
export default function ReceiptDocuments({layer}) {
  const {purchaseOrders=[],stockCostOrders=[],goodsReceipts=[]}=useData(),{can}=useAuth();
  const [opened,setOpened]=useState(null);
  const close=()=>setOpened(null);
  const publicOrder=purchaseOrders.find(order=>order.id===layer.poId);
  const privateOrder=can('products_view_cost')?stockCostOrders.find(order=>order.id===layer.poId):null;
  const order=publicOrder?joinReceivingOrders([publicOrder],privateOrder?[privateOrder]:[])[0]:privateOrder;
  const receipt=goodsReceipts.find(record=>record.id===layer.grnId);
  const adjustment=stockAdjustmentReference(layer);
  if(adjustment)return <div className="receipt-document-buttons">
    {can('stock_ledger_view')?<Link className="button-secondary" to={'/inventory/ledger?'+new URLSearchParams({product:layer.productId||'',movement:adjustment.id})}><Icon name="clipboard"/>{adjustment.number}</Link>:<span>{adjustment.number}</span>}
  </div>;
  return <div className="receipt-document-buttons">
    {layer.grnId&&(can('grn_view')?<Button variant="secondary" size="small" onClick={()=>setOpened('GRN')}><Icon name="clipboard"/>{layer.grnNumber||'View GRN'}</Button>:<span>{layer.grnNumber||'GRN reference restricted'}</span>)}
    {layer.poId&&can('purchases_view')&&<Button variant="secondary" size="small" onClick={()=>setOpened('PO')}><Icon name="clipboard"/>{layer.poNumber||'View PO'}</Button>}
    {!layer.grnId&&!layer.poId&&<span>Source not recorded</span>}
    {opened==='PO'&&(order?<PODetailsModal po={order} onClose={close}/>:<MissingDocument label={layer.poNumber||'Purchase order unavailable'} onClose={close}/>)}
    {opened==='GRN'&&(receipt?<GRNDetailsModal receipt={receipt} onClose={close}/>:<MissingDocument label={layer.grnNumber||'Goods receipt unavailable'} onClose={close}/>)}
  </div>;
}
