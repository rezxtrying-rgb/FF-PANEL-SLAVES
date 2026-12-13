'use client';

import Image from 'next/image';

import { useState } from 'react';
import {
  ArrowRight,
  Boxes,
  CircleDollarSign,
  ClipboardList,
  CreditCard,
  Inbox,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Plug,
  ReceiptText,
  Settings2,
  ShoppingBag,
  Store,
  Users,
  Wallet,
} from 'lucide-react';
import { money } from '@/lib/catalog-types';
import type { Deposit, Purchase, UserRequestItem } from '@/lib/model';
import { Brand } from './navigation';
import {
  Button,
  Dialog,
  Empty,
  ErrorLine,
  Field,
  formatDate,
  SearchBox,
  shortId,
  Status,
  Title,
  useStore,
  useTask,
} from './shared';
import { SecurityForm } from './account';
import CatalogManager from './manage-catalog';
import UsersManager from './manage-users';
import { Connections, Payments } from './manage-settings';

const sections = [
  ['Overview', LayoutDashboard],
  ['Products', Boxes],
  ['Users', Users],
  ['Deposits', CircleDollarSign],
  ['Requests', Inbox],
  ['Orders', ClipboardList],
  ['Payments', CreditCard],
  ['Integrations', Plug],
] as const;
type Section = (typeof sections)[number][0];

function Review({ row, close }: { row: Deposit; close: () => void }) {
  const { state, request } = useStore();
  const task = useTask();
  const [note, setNote] = useState('');
  const user = state.management?.users.find((member) => member.id === row.userId);
  const payment = state.deposits.find((d) => d.id === row.id) || row;
  function decide(approve: boolean) {
    void task.run(async () => {
      await request('review', { id: row.id, approve, note });
      close();
    });
  }
  return (
    <Dialog title="Deposit Review" icon={Wallet} close={close} locked={task.busy}>
      <div className="form-stack">
        <div className="summary">
          <div>
            Customer <b>{user?.email || shortId(row.userId)}</b>
          </div>
          <div>
            Amount <strong>{money(row.amount)}</strong>
          </div>
          <div>
            UPI reference <b>{row.reference}</b>
          </div>
          <div>
            Submitted <b>{formatDate(row.createdAt)}</b>
          </div>
          <div>
            Status <Status value={payment.status} />
          </div>
        </div>
        {row.proof ? (
          <a href={row.proof} target="_blank" rel="noopener noreferrer">
            <Image
              unoptimized
              width={400}
              height={400}
              className="proof"
              alt="Payment screenshot"
              src={row.proof}
            />
          </a>
        ) : (
          <p className="muted">No receipt uploaded.</p>
        )}
        {payment.status === 'pending' ? (
          <>
            <p className="notice">
              Check that the amount and transaction ID match a credit in your UPI account before approving.
            </p>
            <Field label="Note to customer">
              <input
                maxLength={180}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional review note"
              />
            </Field>
            <ErrorLine message={task.error} />
            <div className="row stretch">
              <Button tone="danger" disabled={task.busy} onClick={() => decide(false)}>
                Reject
              </Button>
              <Button busy={task.busy} onClick={() => decide(true)}>
                Approve & Credit
              </Button>
            </div>
          </>
        ) : (
          <p className="muted">{payment.note}</p>
        )}
      </div>
    </Dialog>
  );
}
function Deposits({ preview = false }: { preview?: boolean }) {
  const { state } = useStore();
  const [filter, setFilter] = useState('pending');
  const [row, setRow] = useState<Deposit | null>(null);
  const customers = state.management!.users;
  const list = state.deposits.filter((d) => filter === 'all' || d.status === filter);
  return (
    <section className="panel stack">
      <div className="panel-heading">
        <h2>
          <ReceiptText />
          {preview ? 'Pending deposits' : 'Deposit requests'}
        </h2>
        {!preview && (
          <select value={filter} aria-label="Deposit status" onChange={(e) => setFilter(e.target.value)}>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="all">All deposits</option>
          </select>
        )}
      </div>
      {list.length ? (
        <div className="list">
          {list.slice(0, preview ? 4 : undefined).map((dep) => {
            const name = customers.find((u) => u.id === dep.userId)?.username;
            return (
              <div className="data-row" key={dep.id}>
                <div className="row-main">
                  <b>
                    {name || shortId(dep.userId)} · {money(dep.amount)}
                  </b>
                  <small>
                    {dep.reference} · {formatDate(dep.createdAt)}
                  </small>
                </div>
                {!preview && <Status value={dep.status} />}
                <Button
                  tone={dep.status === 'pending' ? 'green' : 'muted'}
                  className="small"
                  onClick={() => setRow(dep)}
                >
                  {dep.status === 'pending' ? 'Review' : 'Details'}
                </Button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="muted">No {filter === 'all' ? '' : filter} requests.</p>
      )}
      {row && <Review row={row} close={() => setRow(null)} />}
    </section>
  );
}
function Resolve({ order, close }: { order: Purchase; close: () => void }) {
  const { request } = useStore();
  const task = useTask();
  const [refund, setRefund] = useState(false);
  return (
    <Dialog title="Review Order" icon={KeyRound} close={close} locked={task.busy}>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const license = new FormData(e.currentTarget).get('license');
          void task.run(async () => {
            if (!refund && !String(license || '').trim()) throw Error('Enter a license first.');
            await request('resolve', { id: order.id, license: refund ? '' : license });
            close();
          });
        }}
      >
        <h3>
          {order.name} · {order.duration}
        </h3>
        <small>#{order.id}</small>
        <p className="notice">
          Confirm delivery with the provider before resolving this order. Never issue a second purchase.
        </p>
        <div className="auth-tabs">
          <button type="button" className={!refund ? 'active' : ''} onClick={() => setRefund(false)}>
            Deliver
          </button>
          <button type="button" className={refund ? 'active' : ''} onClick={() => setRefund(true)}>
            Refund
          </button>
        </div>
        {refund ? (
          <p>Credit {money(order.amount)} back to this customer’s wallet?</p>
        ) : (
          <Field label="Confirmed license key">
            <input autoComplete="off" name="license" maxLength={2000} required />
          </Field>
        )}
        <ErrorLine message={task.error} />
        <Button tone={refund ? 'danger' : 'green'} type="submit" busy={task.busy}>
          {refund ? 'Confirm Refund' : 'Deliver Key'}
        </Button>
      </form>
    </Dialog>
  );
}
function Orders({ preview = false }: { preview?: boolean }) {
  const { state } = useStore();
  const [query, set] = useState('');
  const [resolve, setResolve] = useState<Purchase | null>(null);
  const users = state.management!.users;
  const list = state.orders
    .filter((o) =>
      `${o.id} ${o.name} ${o.status} ${users.find((u) => u.id === o.userId)?.username || ''}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .slice(0, preview ? 4 : undefined);
  return (
    <section className="panel stack">
      <div className="panel-heading">
        <h2>
          <ShoppingBag />
          {preview ? 'Recent orders' : 'Order history'}
        </h2>
      </div>
      {!preview && (
        <SearchBox value={query} set={set} placeholder="Search order, status, customer or product..." />
      )}
      {list.length ? (
        <div className="list">
          {list.map((order) => (
            <div className="data-row" key={order.id}>
              <div className="row-main">
                <b>
                  {order.name} · {order.duration}
                </b>
                <small>
                  #{shortId(order.id)} · {users.find((u) => u.id === order.userId)?.username || 'Store owner'}{' '}
                  · {formatDate(order.createdAt)}
                </small>
              </div>
              <div className="row-end">
                <b>{money(order.amount)}</b>
                <Status value={order.status} />
              </div>
              {(order.status === 'review' || order.status === 'pending') && (
                <Button className="small" onClick={() => setResolve(order)}>
                  Resolve
                </Button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">No orders to display.</p>
      )}
      {resolve && <Resolve order={resolve} close={() => setResolve(null)} />}
    </section>
  );
}
function ReviewRequest({ row, close }: { row: UserRequestItem; close: () => void }) {
  const { state, request } = useStore();
  const task = useTask();
  const [reply, setReply] = useState('');
  const user = state.management?.users.find((m) => m.id === row.userId);
  const current = state.requests.find((r) => r.id === row.id) || row;
  function decide(approve: boolean) {
    void task.run(async () => {
      await request('review-request', { id: row.id, approve, reply });
      close();
    });
  }
  return (
    <Dialog title="Review User Request" icon={Inbox} close={close} locked={task.busy}>
      <div className="form-stack">
        <div className="summary">
          <div>
            Customer <b>{user ? `${user.username} (${user.email})` : shortId(row.userId)}</b>
          </div>
          <div>
            Type <b style={{ textTransform: 'capitalize' }}>{row.kind}</b>
          </div>
          <div>
            Subject <b>{row.subject}</b>
          </div>
          <div>
            Submitted <b>{formatDate(row.createdAt)}</b>
          </div>
          <div>
            Status <Status value={current.status} />
          </div>
        </div>
        {row.message && <p className="muted">{row.message}</p>}
        {current.status === 'pending' ? (
          <>
            {row.kind === 'verification' && (
              <p className="notice">Approving this request will immediately mark the user as Verified.</p>
            )}
            <Field label="Reply note (optional)">
              <input
                maxLength={300}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Visible to the customer"
              />
            </Field>
            <ErrorLine message={task.error} />
            <div className="row stretch">
              <Button tone="danger" disabled={task.busy} onClick={() => decide(false)}>
                Reject
              </Button>
              <Button busy={task.busy} onClick={() => decide(true)}>
                {row.kind === 'verification' ? 'Approve & Verify' : 'Approve'}
              </Button>
            </div>
          </>
        ) : (
          current.reply && <p className="muted">Reply: {current.reply}</p>
        )}
      </div>
    </Dialog>
  );
}
function Requests() {
  const { state } = useStore();
  const [filter, setFilter] = useState('pending');
  const [row, setRow] = useState<UserRequestItem | null>(null);
  const users = state.management!.users;
  const list = state.requests.filter((r) => filter === 'all' || r.status === filter);
  return (
    <section className="panel stack">
      <div className="panel-heading">
        <h2>
          <Inbox />
          User Requests &amp; Verification
        </h2>
        <select value={filter} aria-label="Request status" onChange={(e) => setFilter(e.target.value)}>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="all">All requests</option>
        </select>
      </div>
      {list.length ? (
        <div className="list">
          {list.map((req) => {
            const name = users.find((u) => u.id === req.userId)?.username;
            return (
              <div className="data-row" key={req.id}>
                <div className="row-main">
                  <b>
                    {req.subject} · {name || shortId(req.userId)}
                  </b>
                  <small>
                    {req.kind} · {formatDate(req.createdAt)}
                  </small>
                </div>
                <Status value={req.status} />
                <Button
                  tone={req.status === 'pending' ? 'green' : 'muted'}
                  className="small"
                  onClick={() => setRow(req)}
                >
                  {req.status === 'pending' ? 'Review' : 'Details'}
                </Button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="muted">No {filter === 'all' ? '' : filter} requests.</p>
      )}
      {row && <ReviewRequest row={row} close={() => setRow(null)} />}
    </section>
  );
}
function Overview({ open }: { open: (s: Section) => void }) {
  const { state } = useStore();
  const stats = [
    ['Users', 'Customers', state.management!.users.length, Users],
    ['Products', 'Products', state.products.length, Boxes],
    ['Deposits', 'Pending deposits', state.deposits.filter((d) => d.status === 'pending').length, Wallet],
    [
      'Orders',
      'Delivered sales',
      money(state.orders.filter((o) => o.status === 'delivered').reduce((sum, o) => sum + o.amount, 0)),
      ShoppingBag,
    ],
  ] as const;
  return (
    <div className="stack">
      <div className="office-stats">
        {stats.map(([tab, title, value, Icon]) => (
          <button key={tab} className="panel" onClick={() => open(tab)}>
            <Icon />
            <span>{title}</span>
            <b>{value}</b>
            <ArrowRight size={17} />
          </button>
        ))}
      </div>
      <div className="split">
        <Deposits preview />
        <Orders preview />
      </div>
      <div className="panel stack">
        <h2>
          <Settings2 />
          Store settings
        </h2>
        <div className="list">
          <div className="data-row">
            <div className="row-main">
              <b>Payment collection</b>
              <small>
                {state.upi || (state.qr ? 'Custom QR configured' : 'Add a UPI ID or QR to receive deposits.')}
              </small>
            </div>
            <Button tone="muted" onClick={() => open('Payments')}>
              Payments <ArrowRight size={15} />
            </Button>
          </div>
          <div className="data-row">
            <div className="row-main">
              <b>License provider & Telegram</b>
              <small>
                {state.management!.providerEnabled
                  ? 'API delivery enabled'
                  : 'API delivery off · Local key inventory available'}
              </small>
            </div>
            <Button tone="muted" onClick={() => open('Integrations')}>
              Integrations <ArrowRight size={15} />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
export default function Management({ viewShop }: { viewShop: () => void }) {
  const { state, request } = useStore();
  const [current, set] = useState<Section>('Overview');
  const logout = useTask();
  const [password, setPassword] = useState(false);
  if (!state.management || !state.user?.admin) return null;
  const count = state.deposits.filter((p) => p.status === 'pending').length;
  const reqCount = state.requests.filter((r) => r.status === 'pending').length;
  return (
    <div className="office">
      <header className="top-nav">
        <div className="wrap nav-content">
          <Brand onClick={() => set('Overview')} />
          <div className="nav-actions">
            <Button tone="muted" onClick={viewShop}>
              <Store size={16} />
              <span>View Shop</span>
            </Button>
            <button
              title="Change password"
              aria-label="Change password"
              className="icon-button"
              onClick={() => setPassword(true)}
            >
              <KeyRound size={19} />
            </button>
            <button
              className="icon-button"
              title="Sign Out"
              aria-label="Sign Out"
              onClick={() =>
                logout.run(async () => {
                  await request('logout');
                })
              }
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap main-content stack">
        <Title icon={LayoutDashboard} accent="Control">
          Center
        </Title>
        <nav className="chips office-nav" aria-label="Management">
          {sections.map(([name, Icon]) => (
            <button key={name} onClick={() => set(name)} aria-pressed={current === name}>
              <Icon size={16} />
              {name}
              {name === 'Deposits' && count > 0 && <b>{count}</b>}
              {name === 'Requests' && reqCount > 0 && <b>{reqCount}</b>}
            </button>
          ))}
        </nav>
        <ErrorLine message={logout.error} />
        {current === 'Overview' ? (
          <Overview open={set} />
        ) : current === 'Products' ? (
          <CatalogManager />
        ) : current === 'Users' ? (
          <UsersManager />
        ) : current === 'Deposits' ? (
          <Deposits />
        ) : current === 'Requests' ? (
          <Requests />
        ) : current === 'Orders' ? (
          <Orders />
        ) : current === 'Payments' ? (
          <Payments />
        ) : current === 'Integrations' ? (
          <Connections />
        ) : (
          <Empty title="No section selected" icon={LayoutDashboard} />
        )}
      </main>
      {password && (
        <Dialog title="Change Password" icon={KeyRound} close={() => setPassword(false)}>
          <SecurityForm />
        </Dialog>
      )}
    </div>
  );
}
