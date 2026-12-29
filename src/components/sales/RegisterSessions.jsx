import './registerSessions.css';
import Form from '../ui/Form';
import NumberInput from '../ui/NumberInput';
import Select from '../ui/Select';
import { useEffect, useRef, useState } from 'react';
import { publishAction } from '../../hooks/actionFeedback';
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
import SalesNotice from './SalesNotice';
import { expectedCash, money, paise, when } from './salesFormatting';
import { matchesDetails } from '../../utils/detailSearch';

function advanceOnEnter(event) {
  if (event.key !== 'Enter' || event.defaultPrevented || event.nativeEvent.isComposing ||
      !event.target.matches('input:not([role="combobox"])')) return;
  event.preventDefault();
  const fields = [...event.currentTarget.querySelectorAll('input:enabled, button[type="submit"]:enabled')];
  fields[fields.indexOf(event.target) + 1]?.focus();
}

export default function RegisterSessions() {
  const { currentUser, can } = useAuth();
  const { sessions, cashMovements } = useSales();
  const uid = currentUser.uid || currentUser.id;
  const session = sessions.find(s => s.cashierUid === uid && s.status === 'OPEN');
  const task = useSalesTask();
  const [opening, setOpening] = useState(''), [register, setRegister] = useState('');
  const [counted, setCounted] = useState(''), [note, setNote] = useState('');
  const [direction, setDirection] = useState('IN'), [amount, setAmount] = useState(''), [reason, setReason] = useState('');
  const [search, setSearch] = useState(''), [status, setStatus] = useState('ALL');
  const list = usePaginatedList(sessions.filter(s => (status === 'ALL' || s.status === status) && matchesDetails(search, s.cashierName, s.registerName, s.status, when(s.createdAt), s.closedAt && when(s.closedAt), money(expectedCash(s)), s.status === 'CLOSED' && money(s.countedPaise), s.status === 'CLOSED' && money(s.differencePaise), s.closingNote)), { resetKey: JSON.stringify([search, status]), sortOptions: SALES_SORTS.slice(0, 2) });
  const [movementSaved, setMovementSaved] = useState(false);
  const firstField = useRef(null);
  const amountField = useRef(null);
  const countedField = useRef(null);
  const noteField = useRef(null);
  const canManage = can('register_manage');
  const canBill = can('pos_billing');
  const difference = session && counted !== '' ? paise(counted) - expectedCash(session) : 0;
  const mismatch = difference !== 0;

  useEffect(() => {
    if (canBill) (firstField.current ?? countedField.current)?.focus();
  }, [session?.id, canManage, canBill]);

  /* eslint-disable react-hooks/set-state-in-effect -- Return focus and consume the completed movement signal after the task unlocks. */
  useEffect(() => {
    if (movementSaved && !task.locked) {
      countedField.current?.focus();
      setMovementSaved(false);
    }
  }, [movementSaved, task.locked]);
  /* eslint-enable react-hooks/set-state-in-effect */

  function recordMovement() {
    return task.run('cashMovement', { direction, amountPaise: paise(amount), reason }, () => {
      setAmount('');
      setReason('');
      setMovementSaved(true);
    });
  }

  function closeRegister() {
    if (mismatch && !note.trim()) {
      noteField.current?.focus();
      return;
    }
    return task.run('closeRegister', { countedPaise: paise(counted), note }, () => {
      setCounted('');
      setNote('');
    });
  }

  return <div ref={node => list.attachTop(node)} tabIndex={-1} className="page outline-none"><PageHeader title="Register Sessions" subtitle="Open your till, record authorized cash movements and reconcile the drawer at closing." /><SalesNotice task={task} hideSuccess={task.notice === 'Register opened.'} />
    {canBill && <Card className="register-summary p-5 space-y-4">
      {!session ? <Form onKeyDown={advanceOnEnter} onSubmit={() => task.run('openRegister', { openingPaise: paise(opening), registerName: register }, () => publishAction('Register opened.', { path: '/sales/pos' }))}>
        <fieldset disabled={task.locked} className="register-fields">
          <label className="text-xs"><span className="field-label">Register name</span><Input ref={firstField} required maxLength={80} value={register} onChange={e => setRegister(e.target.value)} /></label>
          <label className="text-xs"><span className="field-label">Opening cash (₹)</span><NumberInput  min="0" step="0.01" required value={opening} onChange={e => setOpening(e.target.value)} /></label>
          <div className="register-action"><Button type="submit">Open register</Button></div>
        </fieldset>
      </Form> : <>
        <h2 className="panel-title">Open register · {session.registerName}</h2>
        <dl className="register-totals">
          {[
            ['Opening cash', session.openingPaise],
            ['Cash sales', session.cashSalesPaise],
            ['Cash refunds', session.cashRefundsPaise],
            ['Expected cash', expectedCash(session)],
          ].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{money(amount)}</dd></div>)}
        </dl>
        {canManage && <section>
          <h3 className="text-xs font-semibold mb-2">Record cash added or removed outside a sale</h3>
          <Form onKeyDown={advanceOnEnter} onSubmit={recordMovement}>
            <fieldset disabled={task.locked} className="register-fields register-movement">
              <label className="text-xs"><span className="field-label">Cash movement</span><Select ref={firstField} aria-label="Cash movement" onSelectAndNext={() => amountField.current?.focus()} className="form-input" value={direction} onChange={e => setDirection(e.target.value)}><option value="IN">Cash in</option><option value="OUT">Cash out</option></Select></label>
              <label className="text-xs"><span className="field-label">Amount (₹)</span><NumberInput ref={amountField} required min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} /></label>
              <label className="text-xs"><span className="field-label">Reason</span><Input required maxLength={250} placeholder="Change for the till or bank deposit" value={reason} onChange={e => setReason(e.target.value)} /></label>
              <div className="register-action"><Button type="submit" variant="secondary">Record movement</Button></div>
            </fieldset>
          </Form>
        </section>}
        <Form className="border-t border-slate-200 pt-4" onKeyDown={advanceOnEnter} onSubmit={closeRegister}>
          {mismatch && <p id="cash-difference" role="status" className="mb-3 rounded-lg bg-amber-50 px-4 py-3 text-xs text-amber-800">
            Expected {money(expectedCash(session))}. Counted {money(paise(counted))}.{' '}
            <strong>{money(Math.abs(difference))} {difference > 0 ? 'over' : 'short'}.</strong>{' '}
            Recount cash, verify movements or explain the difference.
          </p>}
          <fieldset disabled={task.locked} className="register-fields">
            <label className="text-xs"><span className="field-label">Counted cash (₹)</span><NumberInput ref={countedField} required min="0" step="0.01" value={counted} onChange={e => setCounted(e.target.value)} /></label>
            <label className="text-xs"><span className="field-label">Closing note / difference reason</span><Input ref={noteField} aria-required={mismatch} aria-describedby={mismatch ? 'cash-difference' : undefined} maxLength={250} placeholder="Required if the cash differs" value={note} onChange={e => setNote(e.target.value)} /></label>
            <div className="register-action"><Button type="submit">Close & reconcile register</Button></div>
          </fieldset>
        </Form>
        {cashMovements.filter(m => m.sessionId === session.id).map(m => <p className="text-xs text-slate-500" key={m.id}>{when(m.createdAt)} · Cash {m.direction.toLowerCase()} {money(m.amountPaise)} · {m.reason}</p>)}
      </>}
    </Card>}
    <ListPanel><ListToolbar><SearchInput placeholder="Search register or cashier..." value={search} onChange={e => setSearch(e.target.value)} onClear={() => setSearch('')} /><div className="toolbar-controls"><FilterSelect label="Register status" value={status} onChange={setStatus} options={['ALL','OPEN','CLOSED'].map(value => ({value,label:value === 'ALL' ? 'All sessions' : value}))} /><SortSelect list={list} /></div></ListToolbar><TableScroll><Table><thead><tr><th>Register / Cashier</th><th>Opened</th><th>Status</th><th>Expected</th><th>Counted / Difference</th><th>Closing note</th></tr></thead><tbody>{list.items.map(s => <tr key={s.id}><td>{s.registerName}<br />{s.cashierName}</td><td>{when(s.createdAt)}{s.closedAt && <><br />Closed {when(s.closedAt)}</>}</td><td>{s.status}</td><td>{money(expectedCash(s))}</td><td>{s.status === 'CLOSED' ? <>{money(s.countedPaise)}<br /><span className={s.differencePaise ? 'text-rose-600' : 'text-emerald-600'}>{money(s.differencePaise)}</span></> : '—'}</td><td>{s.closingNote || '—'}</td></tr>)}</tbody></Table></TableScroll>{!list.total && <p className="panel-empty">No register sessions match.</p>}<Pagination list={list} label="sessions" /></ListPanel>
  </div>;
}
