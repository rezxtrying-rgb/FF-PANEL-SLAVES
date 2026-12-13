'use client';

import Image from 'next/image';

import { useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  ChevronRight,
  Clock3,
  CodeXml,
  Crown,
  ExternalLink,
  Headset,
  History,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  MessageSquarePlus,
  Plus,
  ReceiptText,
  RefreshCw,
  Send,
  ShieldCheck,
  Store,
  TicketPercent,
  Unlink,
  UserRound,
  UsersRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { money, toPaise, vipThreshold } from '@/lib/catalog-types';
import type { Deposit, Tab, Viewer } from '@/lib/model';
import {
  Button,
  Copy,
  Dialog,
  Empty,
  ErrorLine,
  Field,
  formatDate,
  ImageField,
  initials,
  Password,
  SearchBox,
  shortId,
  Status,
  Title,
  useOrigin,
  useStore,
  useTask,
} from './shared';

function Payment({ amount, close }: { amount: number; close: () => void }) {
  const { state, request, go } = useStore();
  const [uploading, setUploading] = useState(false);
  const [proof, setProof] = useState('');
  const [generated, setGenerated] = useState('');
  const [done, setDone] = useState(false);
  const task = useTask();
  const uri = `upi://pay?pa=${encodeURIComponent(state.upi)}&pn=FF%20PANEL%20SLAVES&am=${(amount / 100).toFixed(2)}&cu=INR`;
  useEffect(() => {
    if (!state.qr && state.upi) void QRCode.toDataURL(uri, { width: 400, margin: 2 }).then(setGenerated);
  }, [uri, state.qr, state.upi]);
  const qr = state.qr || generated;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reference = new FormData(e.currentTarget).get('reference');
    void task.run(async () => {
      await request('deposit', { amount, proof, reference });
      setDone(true);
    });
  }
  return (
    <Dialog
      title={done ? 'Deposit Submitted' : 'Payment Verification'}
      icon={Wallet}
      close={close}
      locked={task.busy}
    >
      {done ? (
        <div className="empty compact">
          <Clock3 />
          <h2>Verification pending</h2>
          <p>Your wallet will update when your {money(amount)} payment has been verified.</p>
          <Button onClick={() => go('history')}>View History</Button>
        </div>
      ) : (
        <form className="form-stack" onSubmit={submit}>
          <div className="pay-block">
            <p>
              Pay <strong>{money(amount)}</strong> via UPI
            </p>
            {qr ? (
              <Image unoptimized alt="UPI payment QR code" src={qr} width={200} height={200} />
            ) : (
              <LoaderCircle className="spin" />
            )}
            {state.upi && (
              <>
                <div className="row center">
                  <b>{state.upi}</b>
                  <Copy value={state.upi} small />
                </div>
                <a className="link" href={uri}>
                  Open UPI app <ArrowRight size={15} />
                </a>
              </>
            )}
          </div>
          <Field
            label="UPI transaction ID / UTR"
            hint="Use the reference number on your successful payment receipt."
          >
            <input
              name="reference"
              placeholder="Enter the transaction ID"
              autoComplete="off"
              minLength={6}
              maxLength={40}
              required
            />
          </Field>
          <ImageField
            uploading={setUploading}
            label="Payment screenshot (optional)"
            value={proof}
            set={setProof}
            privateFile
          />
          <ErrorLine message={task.error} />
          <Button type="submit" className="big" busy={task.busy} disabled={uploading}>
            <ShieldCheck size={18} /> Submit for Verification
          </Button>
        </form>
      )}
    </Dialog>
  );
}
function DepositRows({ items }: { items: Deposit[] }) {
  return (
    <div className="list">
      {items.map((item) => (
        <div className="data-row" key={item.id}>
          <div className="list-icon">
            <ReceiptText />
          </div>
          <div className="row-main">
            <b>{money(item.amount)}</b>
            <small>
              UTR {item.reference} · {formatDate(item.createdAt)}
            </small>
            {item.note && <small>{item.note}</small>}
          </div>
          <Status value={item.status} />
        </div>
      ))}
    </div>
  );
}
function Recharge({ user }: { user: Viewer }) {
  const { state, go } = useStore();
  const [custom, setCustom] = useState('');
  const [payment, setPayment] = useState(0);
  const [error, setError] = useState('');
  const deposits = state.deposits.filter((d) => d.userId === user.id);
  const remainingForVip = Math.max(0, vipThreshold - user.deposited);
  function select(value: number) {
    setCustom(String(value));
    if (!Number.isFinite(value) || value < 1 || value > 10000)
      return setError('Enter an amount between ₹1 and ₹10,000.');
    if (!state.upi && !state.qr)
      return setError('UPI recharges are temporarily unavailable. Please contact support.');
    setError('');
    setPayment(toPaise(value));
  }
  return (
    <div className="wallet-page">
      <form
        className="panel form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          select(Number(custom));
        }}
      >
        <div className="wallet-balance">
          <Wallet />
          <p>Current Available Balance</p>
          <b>{money(user.balance)}</b>
        </div>
        {!user.vip && (
          <div className="notice">
            <Crown size={16} />
            <span>
              Deposit <b>{money(remainingForVip)}</b>+ to automatically upgrade to <b>VIP Reseller</b> and
              unlock wholesale prices! Deposits below ₹50 stay on normal user pricing.
            </span>
          </div>
        )}
        <div className="field">
          <span>Select Quick Amount</span>
          <div className="amounts">
            {[50, 100, 200, 500, 1000, 2000].map((n) => (
              <Button key={n} tone="muted" onClick={() => select(n)}>
                ₹{n}
              </Button>
            ))}
          </div>
        </div>
        <Field label="Or Custom Amount (₹)">
          <input
            type="number"
            required
            inputMode="decimal"
            min="1"
            max="10000"
            step="0.01"
            placeholder="e.g. 50"
            value={custom}
            onChange={(e) => {
              setCustom(e.target.value);
              setError('');
            }}
          />
        </Field>
        <ErrorLine message={error} />
        <Button type="submit" className="big">
          <Plus /> PAY VIA UPI
        </Button>
        <p className="secure-note">
          <ShieldCheck size={14} /> Your balance updates after payment verification.
        </p>
        {error && (
          <Button tone="muted" onClick={() => go('support')}>
            Contact Support
          </Button>
        )}
      </form>
      {deposits.length > 0 && (
        <section className="panel">
          <div className="panel-heading">
            <h2>Recent deposits</h2>
            <button className="link" onClick={() => go('history')}>
              History <ChevronRight size={15} />
            </button>
          </div>
          <DepositRows items={deposits.slice(0, 5)} />
        </section>
      )}
      {payment > 0 && <Payment amount={payment} close={() => setPayment(0)} />}
    </div>
  );
}
function Keys({ user }: { user: Viewer }) {
  const { state, details, go } = useStore();
  const [query, setQuery] = useState('');
  const mine = state.orders.filter((o) => o.userId === user.id);
  const rows = mine.filter((o) =>
    (o.name + ' ' + o.id + ' ' + o.duration).toLowerCase().includes(query.toLowerCase()),
  );
  if (!mine.length)
    return (
      <Empty icon={KeyRound} title="No keys purchased yet" text="Your keys will appear here after checkout.">
        <Button onClick={() => go('shop')}>
          Go to Store <ArrowRight size={16} />
        </Button>
      </Empty>
    );
  return (
    <div className="stack">
      <SearchBox value={query} set={setQuery} placeholder="Search by product or order ID..." />
      <div className="key-grid">
        {rows.map((order) => (
          <section key={order.id} className="panel key-card">
            <div className="row between">
              <small>#{shortId(order.id)}</small>
              <Status value={order.status} />
            </div>
            <h2>{order.name}</h2>
            <p>
              {order.duration} · {formatDate(order.createdAt)} IST
            </p>
            {order.license ? (
              <div className="copy-box">
                <code>{order.license}</code>
                <Copy label="Copy key" value={order.license} small />
              </div>
            ) : (
              <p>{order.note || 'Waiting for confirmation.'}</p>
            )}
            <div className="row between">
              <strong>{money(order.amount)}</strong>
              <button className="link" onClick={() => details(order)}>
                Order details <ChevronRight size={15} />
              </button>
            </div>
          </section>
        ))}
      </div>
      {!rows.length && <p className="muted">No keys match that search.</p>}
    </div>
  );
}
function Ledger({ user }: { user: Viewer }) {
  const { state, go, details } = useStore();
  const [filter, setFilter] = useState('All');
  const entries = state.entries.filter((e) => e.userId === user.id);
  const deposits = state.deposits.filter((e) => e.userId === user.id);
  const summary = entries.filter(
    (e) =>
      filter === 'All' ||
      (filter === 'Orders' && ['purchase', 'refund'].includes(e.kind)) ||
      (filter === 'Adjustments' && e.kind === 'adjustment'),
  );
  const pending = deposits.filter((d) => d.status !== 'approved');
  return (
    <div className="stack">
      <div className="panel stat-strip">
        <div>
          <small>Wallet Balance</small>
          <strong>{money(user.balance)}</strong>
        </div>
        <div>
          <small>Deposited</small>
          <b>{money(user.deposited)}</b>
        </div>
        <div>
          <small>Orders</small>
          <b>{state.orders.filter((o) => o.userId === user.id).length}</b>
        </div>
        <Button onClick={() => go('wallet')}>
          <Plus size={16} />
          Add Funds
        </Button>
      </div>
      <div className="chips">
        {['All', 'Orders', 'Deposits', 'Adjustments'].map((name) => (
          <button key={name} onClick={() => setFilter(name)} aria-pressed={filter === name}>
            {name}
          </button>
        ))}
      </div>
      {filter === 'All' && pending.length > 0 && (
        <section className="panel">
          <h2>Deposit requests</h2>
          <DepositRows items={pending} />
        </section>
      )}
      {filter === 'Deposits' && deposits.length ? (
        <section className="panel">
          <DepositRows items={deposits} />
        </section>
      ) : summary.length ? (
        <section className="panel list ledger">
          {summary.map((item) => {
            const order = state.orders.find((o) => o.id === item.reference);
            return (
              <div className="data-row" key={item.id}>
                <div className={'list-icon ' + (item.amount < 0 ? 'negative' : '')}>
                  {item.amount < 0 ? <ArrowUpRight /> : <ArrowDownLeft />}
                </div>
                <div className="row-main">
                  <b>{item.label}</b>
                  <small>
                    {formatDate(item.createdAt)} IST · {item.kind}
                  </small>
                  {order && (
                    <button className="link" onClick={() => details(order)}>
                      View order #{shortId(order.id)} <ChevronRight size={13} />
                    </button>
                  )}
                </div>
                <div className="row-end">
                  <strong className={item.amount < 0 ? 'negative' : ''}>
                    {item.amount < 0 ? '−' : '+'}
                    {money(Math.abs(item.amount))}
                  </strong>
                  <small>Balance {money(item.balance)}</small>
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <Empty
          icon={History}
          title="No transactions here yet"
          text="Your purchases and wallet activity will appear here."
        />
      )}
    </div>
  );
}
export function SecurityForm() {
  const { request } = useStore();
  const task = useTask();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    void task.run(async () => {
      await request('password', fields);
      form.reset();
    });
  }
  return (
    <form onSubmit={submit} className="form-stack">
      <Password name="current" label="Current Password" autoComplete="current-password" />
      <Password
        name="next"
        label="New Password"
        placeholder="At least 6 characters"
        autoComplete="new-password"
      />
      <Password name="confirm" label="Confirm New Password" autoComplete="new-password" />
      <ErrorLine message={task.error} />
      <Button type="submit" busy={task.busy}>
        Change Password
      </Button>
    </form>
  );
}
function ManualVerification({ user }: { user: Viewer }) {
  const { state, request } = useStore();
  const task = useTask();
  const pending = state.requests.some(
    (r) => r.userId === user.id && r.kind === 'verification' && r.status === 'pending',
  );
  if (pending) return <Status value="pending" />;
  return (
    <>
      <Button
        tone="muted"
        className="small"
        busy={task.busy}
        onClick={() =>
          task.run(async () => {
            await request('request-verify');
          })
        }
      >
        <ShieldCheck size={15} />
        Request Verification
      </Button>
      <ErrorLine message={task.error} />
    </>
  );
}
function TelegramCard({ user }: { user: Viewer }) {
  const { state, request, refresh, notify } = useStore();
  const task = useTask();
  const [prefs, setPrefs] = useState(() => ({
    purchases: user.tgPrefs.purchases,
    deposits: user.tgPrefs.deposits,
    lowBalance: user.tgPrefs.lowBalance,
    lowBalanceThreshold: String(user.tgPrefs.lowBalanceThreshold / 100),
  }));
  const [linkUrl, setLinkUrl] = useState('');
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const botName = state.botUsername ? `@${state.botUsername}` : '';
  function connect() {
    void task.run(async () => {
      const res = await request('tg-link');
      if (res.linkUrl) {
        setLinkUrl(res.linkUrl);
        window.open(res.linkUrl, '_blank', 'noopener,noreferrer');
      }
    });
  }
  function savePrefs() {
    void task.run(async () => {
      await request('tg-prefs', {
        purchases: prefs.purchases,
        deposits: prefs.deposits,
        lowBalance: prefs.lowBalance,
        lowBalanceThreshold: Number(prefs.lowBalanceThreshold) || 30,
      });
    });
  }
  return (
    <section className="tg-card">
      <div className="tg-header">
        <div className="row">
          <div className="tg-icon">
            <Send size={20} />
          </div>
          <div>
            <div className="tg-title">
              <span>Telegram Bot Alerts</span>
              {botName && <span className="tg-badge">{botName}</span>}
            </div>
            <small>Instant key delivery, balance, history &amp; live alerts</small>
          </div>
        </div>
        <span className={`tg-status ${user.tgConnected ? 'on' : ''}`}>
          <i /> {user.tgConnected ? 'Connected' : 'Not Connected'}
        </span>
      </div>
      {user.tgConnected ? (
        <div className="form-stack">
          <div className="tg-box">
            <div className="row between tg-linked-head">
              <b className="row">
                <span className="tg-dot" />
                {user.tgUsername || user.tgFirstName || 'Connected User'}
              </b>
              {user.tgChatId && <small>Chat ID: {user.tgChatId}</small>}
            </div>
            <div className="tg-prefs-label">Live Bot Notification Preferences</div>
            <div className="tg-prefs">
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={prefs.purchases}
                  onChange={(e) => setPrefs({ ...prefs, purchases: e.target.checked })}
                />
                <span>
                  <b>Instant Key Purchase Delivery</b>
                  <small>Receive purchased keys in Telegram with 1-tap copy.</small>
                </span>
              </label>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={prefs.deposits}
                  onChange={(e) => setPrefs({ ...prefs, deposits: e.target.checked })}
                />
                <span>
                  <b>Wallet Top-Up Receipts</b>
                  <small>Instant receipt &amp; updated balance when deposits are verified.</small>
                </span>
              </label>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={prefs.lowBalance}
                  onChange={(e) => setPrefs({ ...prefs, lowBalance: e.target.checked })}
                />
                <span>
                  <b>Low Balance Warning</b>
                  <small>Alert when your balance drops below the threshold.</small>
                </span>
              </label>
              {prefs.lowBalance && (
                <div className="tg-threshold row">
                  <small>Warn below (₹):</small>
                  <input
                    type="number"
                    min="1"
                    max="100000"
                    value={prefs.lowBalanceThreshold}
                    onChange={(e) => setPrefs({ ...prefs, lowBalanceThreshold: e.target.value })}
                  />
                  {[15, 30, 50, 100].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="btn btn-muted small"
                      onClick={() => setPrefs({ ...prefs, lowBalanceThreshold: String(n) })}
                    >
                      ₹{n}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <small>
            Bot commands: <code>/balance</code> · <code>/history</code> · <code>/keys</code> ·{' '}
            <code>/profile</code>
          </small>
          <div className="row">
            <Button className="small" busy={task.busy} onClick={savePrefs}>
              Save Preferences
            </Button>
            {state.botUsername && (
              <a
                className="btn btn-muted small"
                href={`https://t.me/${state.botUsername}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={14} /> Open Bot
              </a>
            )}
            <Button tone="danger" className="small" onClick={() => setConfirmUnlink(true)}>
              <Unlink size={14} /> Disconnect
            </Button>
          </div>
          <ErrorLine message={task.error} />
        </div>
      ) : (
        <div className="form-stack">
          <div className="tg-box">
            <p className="tg-intro">
              Connect your account to our official Telegram Bot {botName && <b>{botName}</b>} in 1 click. Tap{' '}
              <b>Start</b> inside Telegram to link your account and get:
            </p>
            <ul className="tg-benefits">
              <li>
                <b>💰 Live Balance &amp; History:</b> Check <code>/balance</code> and <code>/history</code>{' '}
                anytime
              </li>
              <li>
                <b>⚡ Instant Key Delivery:</b> Keys sent straight to your Telegram with 1-tap copy
              </li>
              <li>
                <b>📥 Top-Up Receipts:</b> Real-time confirmation when deposits are approved
              </li>
              <li>
                <b>👤 Account Details:</b> View your tier, orders &amp; invite code with <code>/profile</code>
              </li>
            </ul>
          </div>
          {state.botUsername ? (
            <>
              <Button className="block tg-connect-btn" busy={task.busy} onClick={connect}>
                <Send size={16} /> Connect Telegram Bot (1-Click)
              </Button>
              {linkUrl && (
                <a className="link" href={linkUrl} target="_blank" rel="noopener noreferrer">
                  Didn&apos;t open? Tap here to launch {botName} and press Start <ExternalLink size={13} />
                </a>
              )}
              <Button
                tone="muted"
                className="block small"
                onClick={() =>
                  void refresh()
                    .then(() => notify('Connection status refreshed.'))
                    .catch(() => notify('Could not refresh status.', 'error'))
                }
              >
                <RefreshCw size={14} /> Already clicked Start? Refresh Status
              </Button>
            </>
          ) : (
            <small>Telegram bot is not connected by the store owner yet.</small>
          )}
          <ErrorLine message={task.error} />
        </div>
      )}
      {confirmUnlink && (
        <Dialog title="Disconnect Telegram?" icon={Unlink} close={() => setConfirmUnlink(false)}>
          <div className="form-stack">
            <p>You will stop receiving instant key delivery and balance alerts on Telegram.</p>
            <ErrorLine message={task.error} />
            <div className="row stretch">
              <Button tone="muted" onClick={() => setConfirmUnlink(false)}>
                Cancel
              </Button>
              <Button
                tone="danger"
                busy={task.busy}
                onClick={() =>
                  task.run(async () => {
                    await request('tg-unlink');
                    setConfirmUnlink(false);
                  })
                }
              >
                Disconnect
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}
function UserRequestsPanel({ user }: { user: Viewer }) {
  const { state, request } = useStore();
  const task = useTask();
  const mine = state.requests.filter((r) => r.userId === user.id);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    void task.run(async () => {
      await request('submit-request', fields);
      form.reset();
    });
  }
  return (
    <details className="panel disclosure">
      <summary>
        <MessageSquarePlus size={18} />
        Account Requests ({mine.length})
      </summary>
      <div className="form-stack" style={{ marginTop: 15 }}>
        <p className="muted">
          Submit a manual request (account detail change, verification, or issue). All requests are reviewed
          directly by the store admin.
        </p>
        <form className="form-stack" onSubmit={submit}>
          <Field label="Subject">
            <input name="subject" required minLength={3} maxLength={100} placeholder="e.g. Change my email" />
          </Field>
          <Field label="Details">
            <textarea
              name="message"
              required
              minLength={5}
              maxLength={1000}
              rows={2}
              placeholder="Write what you need help with..."
            />
          </Field>
          <ErrorLine message={task.error} />
          <Button type="submit" busy={task.busy}>
            Submit Request
          </Button>
        </form>
        {mine.length > 0 && (
          <div className="list">
            {mine.map((r) => (
              <div className="data-row" key={r.id}>
                <div className="row-main">
                  <b>{r.subject}</b>
                  <small>
                    {r.kind} · {formatDate(r.createdAt)}
                  </small>
                  {r.reply && <small>Reply: {r.reply}</small>}
                </div>
                <Status value={r.status} />
              </div>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}
function Profile({ user }: { user: Viewer }) {
  const { state, go, request } = useStore();
  const task = useTask();
  const logout = useTask();
  const total = state.orders
    .filter((o) => o.userId === user.id && o.status === 'delivered')
    .reduce((sum, o) => sum + o.amount, 0);
  const links: [Tab, string, LucideIcon][] = [
    ['shop', 'Shop', Store],
    ['keys', 'My Keys', KeyRound],
    ['wallet', 'Recharge Wallet', Wallet],
    ['history', 'Wallet History', History],
    ['referral', 'Invite Friends', UsersRound],
    ['vip', 'Reseller VIP', Crown],
    ['api', 'Reseller API', CodeXml],
    ['support', 'Support', Headset],
  ];
  return (
    <div className="profile-grid">
      <div className="stack">
        <section className="panel profile-panel">
          <div className="avatar">{initials(user.username)}</div>
          <h2>
            {user.username}
            {user.verified && <BadgeCheck size={18} />}
          </h2>
          <p>{user.email}</p>
          <small>
            #{shortId(user.id)} ·{' '}
            {user.vip ? 'VIP Reseller' : user.verified ? 'Verified Customer' : 'Normal Customer'}
          </small>
          {!user.verified && <ManualVerification user={user} />}
          <div className="two-stats">
            <div>
              Wallet Balance<strong>{money(user.balance)}</strong>
            </div>
            <div>
              Total Spent<strong>{money(total)}</strong>
            </div>
          </div>
          <Button className="block" onClick={() => go('wallet')}>
            <Plus size={16} /> Recharge Wallet
          </Button>
        </section>
        {!user.vip && (
          <form
            className="panel form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              const code = new FormData(e.currentTarget).get('code');
              void task.run(async () => {
                await request('coupon', { code });
              });
            }}
          >
            <h2>
              <TicketPercent />
              Coupon Code
            </h2>
            <p className="muted">Redeem a promo code to unlock VIP reseller pricing.</p>
            <div className="row">
              <input name="code" className="fit" required placeholder="Enter coupon code" maxLength={40} />
              <Button type="submit" busy={task.busy}>
                Redeem
              </Button>
            </div>
            <ErrorLine message={task.error} />
          </form>
        )}
        <TelegramCard user={user} />
        <UserRequestsPanel user={user} />
        <details className="panel disclosure">
          <summary>
            <LockKeyhole size={18} />
            Security & Change Password
          </summary>
          <SecurityForm />
        </details>
      </div>
      <section className="panel account-nav">
        <h3>Account Navigation</h3>
        {links.map(([tab, title, Icon]) => (
          <button onClick={() => go(tab)} key={title}>
            <Icon size={18} />
            {title}
            <ChevronRight size={16} />
          </button>
        ))}
        <Button
          className="block"
          tone="danger"
          busy={logout.busy}
          onClick={() =>
            logout.run(async () => {
              await request('logout');
            })
          }
        >
          <LogOut size={16} />
          Sign Out
        </Button>
        <ErrorLine message={logout.error} />
      </section>
    </div>
  );
}
function Referral({ user }: { user: Viewer }) {
  const { state } = useStore();
  const origin = useOrigin();
  const count = state.referrals.filter((r) => r.qualified).length;
  return (
    <div className="stack">
      <section className="panel stat-strip">
        <div>
          <small>Total Invited</small>
          <b>{state.referrals.length}</b>
        </div>
        <div>
          <small>Qualified (₹50+)</small>
          <strong>{count}</strong>
        </div>
        <div>
          <small>Pending</small>
          <b>{state.referrals.length - count}</b>
        </div>
      </section>
      <section className="panel form-stack">
        <h2>Your invite code: {user.invite}</h2>
        <p className="muted">
          Share your link. A friend qualifies once ₹50 has been added through verified deposits.
        </p>
        <div className="copy-box">
          <code>
            {origin}/signup?ref={user.invite}
          </code>
          <Copy value={origin + '/signup?ref=' + user.invite} label="Copy link" />
        </div>
      </section>
      <section className="panel">
        <h2>My Referral Network</h2>
        {state.referrals.map((ref) => (
          <div className="data-row" key={ref.username}>
            <div className="row-main">
              <b>{ref.username}</b>
              <small>{formatDate(ref.createdAt)}</small>
            </div>
            <Status value={ref.qualified ? 'qualified' : 'pending'} />
          </div>
        ))}
        {!state.referrals.length && <p className="muted intro">No invitations accepted yet.</p>}
      </section>
    </div>
  );
}
const titles: Record<string, [LucideIcon, string, string, string]> = {
  keys: [KeyRound, 'My Delivered', 'Keys', 'Find your purchased license keys and copy them instantly.'],
  wallet: [Wallet, 'Recharge', 'Wallet', 'Add funds via UPI and submit your payment for verification.'],
  history: [History, 'Wallet', 'History', 'Track purchases, deposits, refunds and balance changes.'],
  profile: [UserRound, 'My', 'Profile', 'Manage your account, membership and security.'],
  referral: [UsersRound, 'Referral', 'Network', 'Invite friends and see who has joined.'],
};
export default function AccountPages() {
  const {
    tab,
    state: { user },
    sign,
    go,
  } = useStore();
  const [Icon, first, second, description] = titles[tab];
  return (
    <div className="sub-page">
      <Title icon={Icon} accent={first} description={description}>
        {second}
      </Title>
      {!user ? (
        <>
          <Empty
            icon={Icon}
            title={`Sign in to ${tab === 'wallet' ? 'recharge your wallet' : tab === 'profile' ? 'view your profile' : tab === 'keys' ? 'view your keys' : 'view your history'}`}
            text="Use your FF PANEL SLAVES account to continue."
          >
            <div className="row center">
              <Button onClick={() => sign('login', tab)}>Sign In</Button>
              <Button tone="muted" onClick={() => sign('register', tab)}>
                Create Account
              </Button>
            </div>
          </Empty>
          {tab === 'profile' && (
            <div className="row center intro">
              <Button tone="muted" onClick={() => go('support')}>
                <Headset size={16} />
                Support
              </Button>
              <Button tone="goldline" onClick={() => go('vip')}>
                <Crown size={16} />
                Reseller VIP
              </Button>
            </div>
          )}
        </>
      ) : tab === 'wallet' ? (
        <Recharge user={user} />
      ) : tab === 'keys' ? (
        <Keys user={user} />
      ) : tab === 'history' ? (
        <Ledger user={user} />
      ) : tab === 'profile' ? (
        <Profile user={user} />
      ) : (
        <Referral user={user} />
      )}
    </div>
  );
}
