'use client';

import Image from 'next/image';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type ReactNode,
  type InputHTMLAttributes,
} from 'react';
import {
  AlertCircle,
  Check,
  Copy as CopyIcon,
  Eye,
  EyeOff,
  ImagePlus,
  LoaderCircle,
  Search,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { Result, StoreState, Tab, Purchase } from '@/lib/model';
import type { Plan, Product } from '@/lib/catalog-types';

export type AppServices = {
  state: StoreState;
  tab: Tab;
  go: (tab: Tab, group?: string) => void;
  sign: (mode: 'login' | 'register', next?: Tab) => void;
  buy: (product: Product, plan: Plan) => void;
  details: (order: Purchase) => void;
  request: (action: string, data?: object) => Promise<Result>;
  refresh: () => Promise<void>;
  notify: (message: string, kind?: 'ok' | 'error') => void;
};
export const StoreContext = createContext<AppServices | null>(null);
export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw Error('Store is not ready');
  return ctx;
}
const subscribeOrigin = () => () => {};
export function useOrigin() {
  return useSyncExternalStore(
    subscribeOrigin,
    () => window.location.origin,
    () => '',
  );
}
export function useTask() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  async function run(action: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to continue. Try again.');
    } finally {
      setBusy(false);
      active.current = false;
    }
  }
  return { run, busy, error, setError };
}
export function ErrorLine({ message }: { message: string }) {
  return message ? (
    <div role="alert" className="error-message">
      <AlertCircle size={17} />
      <span>{message}</span>
    </div>
  ) : null;
}
export function Button({
  busy,
  children,
  className = '',
  tone = 'green',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean;
  tone?: 'green' | 'muted' | 'gold' | 'goldline' | 'danger' | 'plain';
}) {
  return (
    <button
      type="button"
      {...props}
      className={`btn btn-${tone} ${className}`}
      disabled={props.disabled || busy}
      aria-busy={busy}
    >
      {busy ? <LoaderCircle className="spin" size={17} /> : null}
      {children}
    </button>
  );
}
export function Title({
  icon: Icon,
  accent,
  children,
  description,
}: {
  icon: LucideIcon;
  accent: string;
  children?: ReactNode;
  description?: string;
}) {
  return (
    <div className="section-title">
      <h1>
        <Icon aria-hidden="true" />
        <span>
          <b>{accent}</b>
          {children && <> {children}</>}
        </span>
      </h1>
      {description && <p>{description}</p>}
    </div>
  );
}
export function Dialog({
  title,
  icon: Icon,
  close,
  children,
  wide = false,
  locked = false,
}: {
  title: string;
  icon?: LucideIcon;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const outside = useRef(false);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={`dialog ${wide ? 'wide' : ''}`}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) close();
      }}
      onPointerDown={(e) => {
        outside.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (outside.current && e.target === e.currentTarget && !locked) close();
      }}
    >
      <div className="dialog-inner">
        <header className="dialog-header">
          <h2>
            {Icon && <Icon size={21} />} {title}
          </h2>
          <button type="button" disabled={locked} onClick={close} className="icon-button" aria-label="Close">
            <X size={21} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function Field({ label, hint, children }: { label: ReactNode; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Password({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label htmlFor={'pw-' + props.name}>{label}</label>
      <div className="inset-field">
        <input
          type={show ? 'text' : 'password'}
          name={props.name}
          id={'pw-' + props.name}
          minLength={6}
          maxLength={128}
          required
          {...props}
        />
        <button
          aria-label={show ? 'Hide password' : 'Show password'}
          type="button"
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </div>
  );
}
export function SearchBox({
  value,
  set,
  placeholder,
  shortcut = false,
}: {
  value: string;
  set: (s: string) => void;
  placeholder: string;
  shortcut?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!shortcut) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key === '/' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !document.querySelector('dialog[open]') &&
        !(event.target as Element)?.closest('input,textarea,select,[contenteditable]')
      ) {
        event.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcut]);
  return (
    <div className="search">
      <Search size={19} strokeWidth={2.2} />
      <input
        ref={ref}
        aria-label={placeholder}
        type="search"
        value={value}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        placeholder={placeholder}
        onChange={(e) => set(e.target.value)}
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            set('');
            ref.current?.focus();
          }}
        >
          <X size={17} />
        </button>
      ) : shortcut ? (
        <kbd>/</kbd>
      ) : null}
    </div>
  );
}
export function Copy({
  value,
  label = 'Copy',
  small = false,
}: {
  value: string;
  label?: string;
  small?: boolean;
}) {
  const [done, setDone] = useState(false);
  const { notify } = useStore();
  async function copy() {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(value);
      else throw Error();
    } catch {
      const field = document.createElement('textarea');
      field.value = value;
      field.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      (document.querySelector('dialog[open]') || document.body).append(field);
      field.select();
      const ok = document.execCommand('copy');
      field.remove();
      if (!ok) {
        notify('Select the text to copy it manually.', 'error');
        return;
      }
    }
    setDone(true);
    setTimeout(() => setDone(false), 1800);
  }
  return (
    <button
      type="button"
      className={small ? 'icon-button' : 'btn btn-muted small'}
      aria-label={done ? 'Copied' : label}
      onClick={copy}
    >
      {done ? <Check size={16} /> : <CopyIcon size={16} />}
      {!small && (done ? 'Copied' : label)}
    </button>
  );
}
export function Empty({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="panel empty">
      <Icon size={35} />
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}
export function ImageField({
  value,
  set,
  label,
  privateFile = false,
  uploading,
}: {
  value: string;
  set: (v: string) => void;
  label: string;
  privateFile?: boolean;
  uploading: (busy: boolean) => void;
}) {
  const task = useTask();
  async function upload(file: File) {
    if (file.size > 5 * 1024 * 1024) throw Error('Maximum file size: 5 MB.');
    const data = new FormData();
    data.append('file', file);
    if (privateFile) data.append('private', 'yes');
    const res = await fetch('/api/media', { method: 'POST', body: data });
    const result = await res.json();
    if (!res.ok) throw Error(result.message || 'Upload failed.');
    set(result.url);
  }
  return (
    <div className="image-field">
      <span>{label}</span>
      <div className="row">
        {(value.startsWith('https://') ||
          value.startsWith('/api/media/') ||
          value.startsWith('/images/')) && (
          <a href={value} target="_blank" rel="noopener noreferrer">
            <Image
              unoptimized
              width={83}
              height={47}
              src={value}
              className="upload-preview"
              alt="Uploaded preview"
            />
          </a>
        )}
        <label className="btn btn-muted small upload-button">
          {task.busy ? <LoaderCircle size={17} className="spin" /> : <ImagePlus size={17} />}
          {task.busy ? 'Uploading…' : value ? 'Replace image' : 'Upload image'}
          <input
            type="file"
            disabled={task.busy}
            aria-label={label}
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file)
                void task.run(async () => {
                  uploading(true);
                  try {
                    await upload(file);
                  } finally {
                    uploading(false);
                  }
                });
              e.target.value = '';
            }}
          />
        </label>
        {value && (
          <button
            type="button"
            className="icon-button danger"
            aria-label="Remove image"
            onClick={() => set('')}
          >
            <Trash2 size={16} />
          </button>
        )}
        {!privateFile && (
          <input
            placeholder="Or paste an HTTPS image URL"
            className="image-link"
            disabled={task.busy}
            aria-label={label + ' URL'}
            value={value}
            onChange={(e) => set(e.target.value)}
          />
        )}
      </div>
      <ErrorLine message={task.error} />
    </div>
  );
}
export function Status({ value }: { value: string }) {
  return <span className={`status status-${value.toLowerCase()}`}>{value}</span>;
}
export function formatDate(value: string) {
  return new Date(value).toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}
export function initials(s: string) {
  return s.slice(0, 2).toUpperCase();
}
export function shortId(s: string) {
  return s.slice(0, 8).toUpperCase();
}
