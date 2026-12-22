import Form from '../ui/Form';
import NumberInput from '../ui/NumberInput';
import Select from '../ui/Select';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useSales } from '../../hooks/useSales';
import useSalesTask from '../../hooks/useSalesTask';
import usePaginatedList from '../../hooks/usePaginatedList';
import { SALES_SORTS } from '../../data/listSortOptions';
import PageHeader from '../patterns/PageHeader';
import ListToolbar from '../patterns/ListToolbar';
import ListPanel from '../patterns/ListPanel';
import SearchInput from '../ui/SearchInput';
import FilterSelect from '../ui/FilterSelect';
import Pagination, { SortSelect } from '../ui/Pagination';
import Table, { TableScroll } from '../ui/Table';
import Input from '../ui/Input';
import Button from '../ui/Button';
import Card from '../ui/Card';
import FieldHint from '../ui/FieldHint';
import SalesNotice from './SalesNotice';
import { expectedCash, money, paise, when } from './salesFormatting';
import { matchesDetails } from '../../utils/detailSearch';

export default function RegisterSessions() {
  const navigate = useNavigate();
  const { currentUser, can } = useAuth();
  const { sessions, cashMovements } = useSales();
  const uid = currentUser.uid || currentUser.id;
  const session = sessions.find(s => s.cashierUid === uid && s.status === 'OPEN');
  const task = useSalesTask();
  const [opening, setOpening] = useState(''), [register, setRegister] = useState('Main counter');
  const [counted, setCounted] = useState(''), [note, setNote] = useState('');
  const [direction, setDirection] = useState('IN'), [amount, setAmount] = useState(''), [reason, setReason] = useState('');
  const [search, setSearch] = useState(''), [status, setStatus] = useState('ALL');
  const list = usePaginatedList(sessions.filter(s => (status === 'ALL' || s.status === status) && matchesDetails(search, s.cashierName, s.registerName, s.status, when(s.createdAt), s.closedAt && when(s.closedAt), money(expectedCash(s)), s.status === 'CLOSED' && money(s.countedPaise), s.status === 'CLOSED' && money(s.differencePaise), s.closingNote)), { resetKey: JSON.stringify([search, status]), sortOptions: SALES_SORTS.slice(0, 2) });
  return <div ref={node => list.attachTop(node)} tabIndex={-1} className="page outline-none"><PageHeader title="Register Sessions" subtitle="Open your till, record authorized cash movements and reconcile the drawer at closing." /><SalesNotice task={task} />
    {can('pos_billing') && <Card className="p-4 space-y-4">
      {!session ? <Form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); task.run('openRegister', { openingPaise: paise(opening), registerName: register }, () => navigate('/sales/pos')); }}><fieldset disabled={task.locked} className="flex flex-wrap items-end gap-3"><label className="text-xs"><span className="field-label">Register name <FieldHint>Counter name shown to the cashier and in the session history.</FieldHint></span><Input required maxLength={80} value={register} onChange={e => setRegister(e.target.value)} /></label><label className="text-xs"><span className="field-label">Opening cash (₹) <FieldHint>Starting cash placed in the drawer before selling begins.</FieldHint></span><NumberInput  min="0" step="0.01" required value={opening} onChange={e => setOpening(e.target.value)} /></label><div className="page-form-actions"><Button type="submit">Open register</Button></div></fieldset></Form> : <>
        <h2 className="panel-title">Your open register: {session.registerName}</h2><div className="flex flex-wrap gap-5 text-xs"><span>Opening {money(session.openingPaise)}</span><span>Cash sales {money(session.cashSalesPaise)}</span><span>Cash refunds {money(session.cashRefundsPaise)}</span><strong>Expected cash {money(expectedCash(session))}</strong></div>
        {can('register_manage') && <Form onSubmit={e => { e.preventDefault(); task.run('cashMovement', { direction, amountPaise: paise(amount), reason }, () => { setAmount(''); setReason(''); }); }}><fieldset disabled={task.locked} className="flex flex-wrap gap-3 items-end"><label className="text-xs"><span className="field-label">Cash movement <FieldHint>Cash added to or removed from the drawer outside a sale.</FieldHint></span><Select className="form-input" value={direction} onChange={e => setDirection(e.target.value)}><option value="IN">Cash in</option><option value="OUT">Cash out</option></Select></label><label className="text-xs"><span className="field-label">Amount (₹) <FieldHint>Value of this cash movement.</FieldHint></span><NumberInput required  min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} /></label><label className="text-xs"><span className="field-label">Reason <FieldHint>Why the cash was moved, such as change float or bank deposit.</FieldHint></span><Input required maxLength={250} value={reason} onChange={e => setReason(e.target.value)} /></label><div className="page-form-actions"><Button type="submit" variant="secondary" title="Save a non-sale cash movement">Record movement</Button></div></fieldset></Form>}
        <Form onSubmit={e => { e.preventDefault(); task.run('closeRegister', { countedPaise: paise(counted), note }, () => { setCounted(''); setNote(''); }); }}><fieldset disabled={task.locked} className="flex flex-wrap gap-3 items-end"><label className="text-xs"><span className="field-label">Counted cash (₹) <FieldHint>Physical cash counted in the drawer at closing.</FieldHint></span><NumberInput required  min="0" step="0.01" value={counted} onChange={e => setCounted(e.target.value)} /></label><label className="text-xs"><span className="field-label">Closing note / difference reason <FieldHint>Explain why counted cash differs from expected cash.</FieldHint></span><Input required={counted !== '' && paise(counted) !== expectedCash(session)} maxLength={250} value={note} onChange={e => setNote(e.target.value)} /></label><div className="page-form-actions"><Button type="submit" title="Close this till and save the expected-versus-counted cash result">Close & reconcile register</Button></div></fieldset></Form>
        {cashMovements.filter(m => m.sessionId === session.id).map(m => <p className="text-xs text-slate-500" key={m.id}>{when(m.createdAt)} · Cash {m.direction.toLowerCase()} {money(m.amountPaise)} · {m.reason}</p>)}
      </>}
    </Card>}
    <ListPanel><ListToolbar><SearchInput placeholder="Search register or cashier..." value={search} onChange={e => setSearch(e.target.value)} onClear={() => setSearch('')} /><div className="toolbar-controls"><FilterSelect label="Register status" value={status} onChange={setStatus} options={['ALL','OPEN','CLOSED'].map(value => ({value,label:value === 'ALL' ? 'All sessions' : value}))} /><SortSelect list={list} /></div></ListToolbar><TableScroll><Table><thead><tr><th>Register / Cashier</th><th>Opened</th><th>Status</th><th>Expected</th><th>Counted / Difference</th><th>Closing note</th></tr></thead><tbody>{list.items.map(s => <tr key={s.id}><td>{s.registerName}<br />{s.cashierName}</td><td>{when(s.createdAt)}{s.closedAt && <><br />Closed {when(s.closedAt)}</>}</td><td>{s.status}</td><td>{money(expectedCash(s))}</td><td>{s.status === 'CLOSED' ? <>{money(s.countedPaise)}<br /><span className={s.differencePaise ? 'text-rose-600' : 'text-emerald-600'}>{money(s.differencePaise)}</span></> : '—'}</td><td>{s.closingNote || '—'}</td></tr>)}</tbody></Table></TableScroll>{!list.total && <p className="panel-empty">No register sessions match.</p>}<Pagination list={list} label="sessions" /></ListPanel>
  </div>;
}
