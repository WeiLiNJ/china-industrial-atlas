import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ind2, Ind4 } from '../lib/types';

type Props = {
  level: 'ind2' | 'ind4';
  inds2: Ind2[];
  inds4: Ind4[];
  value: number;
  onChange: (code: number) => void;
};

export default function IndustryPicker({ level, inds2, inds4, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const parentName = useMemo(() => {
    const m = new Map<number, string>();
    inds2.forEach((d) => m.set(d.code, d.name));
    return m;
  }, [inds2]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (level === 'ind2') {
      return inds2
        .filter((d) => !q || d.name.toLowerCase().includes(q) || String(d.code).includes(q))
        .map((d) => ({ code: d.code, name: d.name, parent: '' }));
    }
    return inds4
      .map((d) => ({ code: d.code, name: d.name, parent: parentName.get(d.ind) ?? '' }))
      .filter(
        (d) =>
          !q ||
          d.name.toLowerCase().includes(q) ||
          String(d.code).includes(q) ||
          d.parent.toLowerCase().includes(q),
      );
  }, [level, inds2, inds4, parentName, query]);

  const current = useMemo(() => {
    if (level === 'ind2') {
      const d = inds2.find((x) => x.code === value);
      return d ? { code: d.code, name: d.name, parent: '' } : null;
    }
    const d = inds4.find((x) => x.code === value);
    return d ? { code: d.code, name: d.name, parent: parentName.get(d.ind) ?? '' } : null;
  }, [level, inds2, inds4, parentName, value]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  return (
    <div className="picker" ref={wrapRef}>
      <button
        type="button"
        className={`picker-trigger ${open ? 'open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="code-chip">{current?.code ?? '—'}</span>
        <span className="picker-name">{current?.name ?? '请选择行业'}</span>
        <span className="picker-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div className="picker-pop">
          <div className="picker-search">
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={level === 'ind2' ? '搜索二位数行业名称或代码…' : '搜索四位数行业 / 代码 / 所属大类…'}
              aria-label="搜索行业"
            />
            <span className="picker-count">{items.length}</span>
          </div>
          <ul className="picker-list" role="listbox">
            {items.map((d) => (
              <li key={d.code}>
                <button
                  type="button"
                  role="option"
                  aria-selected={d.code === value}
                  className={`picker-item ${d.code === value ? 'selected' : ''}`}
                  onClick={() => {
                    onChange(d.code);
                    setOpen(false);
                  }}
                >
                  <span className="code-chip small">{d.code}</span>
                  <span className="picker-item-name">{d.name}</span>
                  {d.parent ? <span className="picker-item-parent">{d.parent}</span> : null}
                </button>
              </li>
            ))}
            {items.length === 0 ? <li className="picker-empty">没有匹配的行业</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
