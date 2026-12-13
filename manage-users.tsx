'use client';

import { useState, type FormEvent } from 'react';
import { BadgeCheck, ChevronRight, Save, Trash2, UserRound, Users, Wallet } from 'lucide-react';
import { money, toPaise, type Rules } from '@/lib/catalog-types';
import type { Customer } from '@/lib/model';
import {
  Button,
  Copy,
  Dialog,
  ErrorLine,
  Field,
  formatDate,
  initials,
  SearchBox,
  shortId,
  Status,
  useStore,
  useTask,
} from './shared';

function EditDetails({ user, onDeleted }: { user: Customer; onDeleted: () => void }) {
  const { request } = useStore();
  const task = useTask();
  const [confirmDelete, setConfirmDelete] = useState(false);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = new FormData(form);
    void task.run(async () => {
      await request('account', {
        id: user.id,
        username: fields.get('username'),
        email: fields.get('email'),
        suspended: fields.has('suspended'),
        granted: fields.has('granted'),
        verified: fields.has('verified'),
        deposited: toPaise(String(fields.get('deposited') || '0')),
        newPassword: String(fields.get('newPassword') || ''),
        unlinkTelegram: fields.has('unlinkTelegram'),
      });
      const pw = form.elements.namedItem('newPassword') as HTMLInputElement | null;
      if (pw) pw.value = '';
    });
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <div className="copy-box">
        <code>{user.id}</code>
        <Copy value={user.id} label="Copy user ID" small />
      </div>
      <div className="row stretch">
        <Field label="Username">
          <input name="username" required minLength={3} maxLength={30} defaultValue={user.username} />
        </Field>
        <Field label="Email">
          <input name="email" type="email" required defaultValue={user.email} />
        </Field>
      </div>
      <div className="row stretch">
        <Field label="Reset Password (optional)" hint="Leave blank to keep current password.">
          <input
            name="newPassword"
            type="password"
            minLength={6}
            maxLength={128}
            autoComplete="new-password"
            placeholder="Set a new password"
          />
        </Field>
        <Field label="Total Deposited (₹)" hint="₹50+ unlocks VIP Reseller automatically.">
          <input
            name="deposited"
            type="number"
            min="0"
            step="0.01"
            required
            defaultValue={(user.deposited / 100).toFixed(2)}
          />
        </Field>
      </div>
      <div className="row">
        <label className="toggle">
          <input name="verified" type="checkbox" defaultChecked={user.verified} /> Verified
        </label>
        <label className="toggle">
          <input name="granted" type="checkbox" defaultChecked={user.granted} /> Grant VIP Reseller
        </label>
        <label className="toggle">
          <input name="suspended" type="checkbox" defaultChecked={user.suspended} /> Suspend account
        </label>
      </div>
      {user.tgConnected && (
        <div className="row between summary" style={{ flexDirection: 'row' }}>
          <small>
            Telegram: <b>{user.tgUsername || user.tgFirstName || 'Linked'}</b> (Chat {user.tgChatId})
          </small>
          <label className="toggle">
            <input name="unlinkTelegram" type="checkbox" /> Unlink
          </label>
        </div>
      )}
      <small>
        Joined {formatDate(user.createdAt)} · Verified deposits: {money(user.deposited)} ·{' '}
        {user.vip ? 'VIP Reseller' : 'Normal Customer'} · Invite: {user.invite}
      </small>
      <ErrorLine message={task.error} />
      {confirmDelete ? (
        <div className="form-stack">
          <p className="notice">
            Permanently delete {user.username} along with their orders, deposits, requests, and wallet
            history? This cannot be undone.
          </p>
          <div className="row between">
            <Button tone="muted" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button
              tone="danger"
              busy={task.busy}
              onClick={() =>
                task.run(async () => {
                  await request('delete-account', { id: user.id });
                  onDeleted();
                })
              }
            >
              Delete Permanently
            </Button>
          </div>
        </div>
      ) : (
        <div className="row between">
          <Button tone="danger" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={15} /> Delete User
          </Button>
          <Button type="submit" busy={task.busy}>
            Save Account
          </Button>
        </div>
      )}
    </form>
  );
}
function EditWallet({ user }: { user: Customer }) {
  const { state, request } = useStore();
  const task = useTask();
  const [direction, setDirection] = useState('add');
  const [asDeposit, setAsDeposit] = useState(true);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = new FormData(form);
    void task.run(async () => {
      await request('adjust', {
        id: user.id,
        amount: toPaise(String(fields.get('amount'))) * (direction === 'add' ? 1 : -1),
        note: fields.get('note'),
        asDeposit: direction === 'add' && asDeposit,
      });
      form.reset();
    });
  }
  return (
    <div className="stack">
      <form className="form-stack" onSubmit={submit}>
        <div className="summary">
          <div>
            Wallet balance<strong>{money(user.balance)}</strong>
          </div>
          <div>
            Total deposited<b>{money(user.deposited)}</b>
          </div>
        </div>
        <div className="row stretch">
          <Field label="Operation">
            <select value={direction} onChange={(e) => setDirection(e.target.value)}>
              <option value="add">Add funds</option>
              <option value="deduct">Deduct funds</option>
            </select>
          </Field>
          <Field label="Amount (₹)">
            <input type="number" step="0.01" min="0.01" required name="amount" />
          </Field>
        </div>
        {direction === 'add' && (
          <label className="toggle">
            <input type="checkbox" checked={asDeposit} onChange={(e) => setAsDeposit(e.target.checked)} />
            Count as deposit (₹50+ auto-upgrades to VIP Reseller)
          </label>
        )}
        <Field label="Reason">
          <input name="note" maxLength={160} placeholder="Visible in wallet history" />
        </Field>
        <ErrorLine message={task.error} />
        <Button type="submit" busy={task.busy} tone={direction === 'add' ? 'green' : 'danger'}>
          <Wallet size={17} />
          {direction === 'add' ? 'Credit' : 'Debit'} Wallet
        </Button>
      </form>
      <div className="list">
        <h3>Wallet activity</h3>
        {state.entries
          .filter((e) => e.userId === user.id)
          .map((e) => (
            <div className="data-row" key={e.id}>
              <div className="row-main">
                <b>{e.label}</b>
                <small>{formatDate(e.createdAt)}</small>
              </div>
              <strong className={e.amount < 0 ? 'negative' : ''}>{money(e.amount)}</strong>
            </div>
          ))}
      </div>
    </div>
  );
}
type DraftPrices = Record<string, Record<string, string>>;
function UserPricing({ user }: { user: Customer }) {
  const { state, request } = useStore();
  const task = useTask();
  const [query, set] = useState('');
  const [active, select] = useState(state.products[0]?.id || '');
  const [hidden, hide] = useState<string[]>(() =>
    Object.keys(user.rules).filter((id) => user.rules[id].hidden),
  );
  const [values, update] = useState<DraftPrices>(() =>
    Object.fromEntries(
      Object.entries(user.rules).map(([id, rule]) => [
        id,
        Object.fromEntries(Object.entries(rule.prices).map(([d, p]) => [d, String(p / 100)])),
      ]),
    ),
  );
  const product = state.products.find((p) => p.id === active);
  const list = state.products.filter((p) =>
    (p.pid + ' ' + p.name).toLowerCase().includes(query.toLowerCase()),
  );
  function save() {
    void task.run(async () => {
      const overrides: Rules = {};
      for (const item of state.products) {
        const prices: Record<string, number> = {};
        for (const [duration, value] of Object.entries(values[item.id] || {})) {
          if (!value.trim()) continue;
          const amount = toPaise(value);
          if (!Number.isSafeInteger(amount) || amount < 1)
            throw Error(`Check the price for ${item.name} · ${duration}.`);
          prices[duration] = amount;
        }
        if (hidden.includes(item.id) || Object.keys(prices).length)
          overrides[item.id] = { hidden: hidden.includes(item.id), prices };
      }
      await request('pricing', { id: user.id, overrides });
    });
  }
  return (
    <div className="stack">
      <p className="muted">
        Only {user.username} sees these changes. Uncheck a product to hide it. Leave a price blank to restore
        its normal rate.
      </p>
      <div className="pricing-grid">
        <div className="stack small-gap">
          <SearchBox value={query} set={set} placeholder="Find a product..." />
          <div className="row">
            <button className="link" onClick={() => hide([])}>
              Show all
            </button>
            <button className="link" onClick={() => hide(state.products.map((p) => p.id))}>
              Hide all
            </button>
          </div>
          <div className="pricing-products">
            {list.map((p) => (
              <div key={p.id} className={p.id === active ? 'selected' : ''}>
                <input
                  type="checkbox"
                  aria-label={'Show ' + p.name}
                  checked={!hidden.includes(p.id)}
                  onChange={(e) =>
                    hide(e.target.checked ? hidden.filter((i) => i !== p.id) : [...hidden, p.id])
                  }
                />
                <button onClick={() => select(p.id)}>
                  {p.name}
                  <ChevronRight size={13} />
                </button>
              </div>
            ))}
            {!list.length && <small>No matches</small>}
          </div>
        </div>
        <div className="personal-rates">
          {product && (
            <>
              <h3>{product.name}</h3>
              <small>
                PID {product.pid} · {hidden.includes(active) ? 'Hidden' : 'Visible'} · Price in ₹
              </small>
              {product.plans.map((p) => (
                <label key={p.duration}>
                  {p.duration}
                  <input
                    aria-label={`Custom price ${p.duration}`}
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={values[active]?.[p.duration] || ''}
                    placeholder={money(user.vip ? (p.vipPrice ?? p.price) : p.price)}
                    onChange={(e) =>
                      update({ ...values, [active]: { ...values[active], [p.duration]: e.target.value } })
                    }
                  />
                </label>
              ))}
              <button className="link" onClick={() => update({ ...values, [active]: {} })}>
                Reset product rates
              </button>
            </>
          )}
        </div>
      </div>
      <ErrorLine message={task.error} />
      <Button busy={task.busy} onClick={save}>
        <Save size={16} />
        Save Personal Catalog
      </Button>
    </div>
  );
}
function CustomerDialog({ user, close }: { user: Customer; close: () => void }) {
  const [tab, setTab] = useState('Details');
  const { state } = useStore();
  const history = state.orders.filter((o) => o.userId === user.id);
  return (
    <Dialog title={user.username} icon={UserRound} wide close={close}>
      <div className="auth-tabs">
        {['Details', 'Wallet', 'Pricing', 'Orders'].map((t) => (
          <button onClick={() => setTab(t)} key={t} className={tab === t ? 'active' : ''}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Details' ? (
        <EditDetails user={user} onDeleted={close} />
      ) : tab === 'Wallet' ? (
        <EditWallet user={user} />
      ) : tab === 'Pricing' ? (
        <UserPricing user={user} />
      ) : (
        <div className="list">
          {history.map((order) => (
            <div className="data-row" key={order.id}>
              <div className="row-main">
                <b>
                  {order.name} · {order.duration}
                </b>
                <small>
                  #{shortId(order.id)} · {formatDate(order.createdAt)}
                </small>
              </div>
              <div className="row-end">
                <b>{money(order.amount)}</b>
                <Status value={order.status} />
              </div>
            </div>
          ))}
          {!history.length && <p className="muted">No orders for this user.</p>}
        </div>
      )}
    </Dialog>
  );
}
export default function UsersManager() {
  const { state } = useStore();
  const [query, set] = useState('');
  const [filter, setFilter] = useState('All');
  const [id, edit] = useState('');
  const users = state.management!.users;
  const list = users.filter((u) => {
    const match = (u.username + ' ' + u.email + ' ' + u.id).toLowerCase().includes(query.toLowerCase());
    if (!match) return false;
    if (filter === 'Unverified') return !u.verified;
    if (filter === 'Verified') return u.verified;
    if (filter === 'VIP') return u.vip;
    if (filter === 'Suspended') return u.suspended;
    return true;
  });
  const member = users.find((u) => u.id === id);
  return (
    <section className="panel stack">
      <h2>
        <Users />
        User Accounts ({users.length})
      </h2>
      <SearchBox value={query} set={set} placeholder="Search by user ID, email or username..." />
      <div className="chips">
        {['All', 'Unverified', 'Verified', 'VIP', 'Suspended'].map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f}
          </button>
        ))}
      </div>
      <div className="list">
        {list.map((user) => (
          <div className="data-row" key={user.id}>
            <div className="avatar small hide-phone">{initials(user.username)}</div>
            <div className="row-main">
              <b className="row" style={{ gap: 5 }}>
                {user.username}
                {user.verified && <BadgeCheck size={15} style={{ color: 'var(--green)' }} />}
              </b>
              <small>
                {user.email} · #{shortId(user.id)}
                {user.tgConnected ? ` · TG ${user.tgUsername || 'linked'}` : ''}
              </small>
            </div>
            <div className="row-end">
              <strong>{money(user.balance)}</strong>
              <small>
                {user.suspended
                  ? 'Suspended'
                  : user.vip
                    ? 'VIP Reseller'
                    : user.verified
                      ? 'Verified'
                      : 'Unverified'}
              </small>
            </div>
            <Button className="small" tone="muted" onClick={() => edit(user.id)}>
              Manage <ChevronRight size={15} />
            </Button>
          </div>
        ))}
        {!list.length && (
          <p className="muted">{query ? 'No matching customers.' : 'No registered customers yet.'}</p>
        )}
      </div>
      {member && <CustomerDialog user={member} close={() => edit('')} />}
    </section>
  );
}
