import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api/apiClient.js";
import { IconSearch } from "./icons.jsx";
import { useSettings } from "../context/settingsContext.jsx";
import { formatINR } from "../utils/formatUtils.js";
import { onProductImageError, PRODUCT_IMAGE_PLACEHOLDER } from "../utils/productImageUtils.js";

const RECENT_KEY = "nexamart_recent_searches";
const getRecent = () => {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch { return []; }
};
const saveRecent = (term) => {
  const next = [term, ...getRecent().filter((v) => v !== term)].slice(0, 5);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
};

export default function SearchBar({ categories = [], className = "", onNavigate }) {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState(getRecent);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef(null);

  const q = term.trim();
  const live = q.length >= 2;

  useEffect(() => {
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  useEffect(() => {
    if (!live) { setResults([]); setLoading(false); return; }
    const ctrl = new AbortController();
    setLoading(true);
    const id = setTimeout(() => {
      api
        .get("/products", { params: { keyword: q, limit: 5 }, signal: ctrl.signal })
        .then((res) => setResults(res.data?.products || []))
        .catch((err) => { if (err?.code !== "ERR_CANCELED") setResults([]); })
        .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    }, 250);
    return () => { clearTimeout(id); ctrl.abort(); };
  }, [q, live]);

  const suggestions = [
    ...recent.map((label) => ({ type: "recent", label })),
    ...(settings.search.popularSearches || []).filter((s) => !recent.includes(s)).map((label) => ({ type: "popular", label })),
    ...categories.slice(0, 4).map((label) => ({ type: "category", label })),
  ].slice(0, 8);

  const list = live ? results.map((product) => ({ type: "product", product })) : suggestions;

  const closeAndReset = () => {
    setOpen(false);
    setTerm("");
    setActive(-1);
    onNavigate?.();
  };

  const go = (value, isCategory = false) => {
    if (!value) return;
    if (!isCategory) { saveRecent(value); setRecent(getRecent()); }
    closeAndReset();
    navigate(`/products?${isCategory ? "category" : "keyword"}=${encodeURIComponent(value)}`);
  };

  const goProduct = (product) => {
    if (q) { saveRecent(q); setRecent(getRecent()); }
    closeAndReset();
    navigate(`/products/${product._id}`);
  };

  const onKeyDown = (e) => {
    if (!open) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, list.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, -1)); }
    else if (e.key === "Escape") setOpen(false);
    else if (e.key === "Enter" && active >= 0 && list[active]) {
      e.preventDefault();
      const item = list[active];
      item.type === "product" ? goProduct(item.product) : go(item.label, item.type === "category");
    }
  };

  const show = open && (live || suggestions.length > 0);

  return (
    <div className={`relative ${className}`.trim()} ref={wrapRef}>
      <form className="relative flex items-center" onSubmit={(e) => { e.preventDefault(); go(q); }} role="search">
        <span className="pointer-events-none absolute left-3 text-slate-400"><IconSearch size={16} /></span>
        <input
          className="h-10 w-full rounded border border-slate-200 bg-white pl-9 pr-20 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
          type="search"
          placeholder={settings.search.placeholder}
          value={term}
          onChange={(e) => { setTerm(e.target.value); setActive(-1); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          aria-label="Search products"
          aria-expanded={show}
        />
        <button type="submit" className="absolute right-1 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800">
          Search
        </button>
      </form>

      {show && (
        <ul className="absolute inset-x-0 top-full z-30 mt-1 rounded border border-slate-200 bg-white p-1" role="listbox">
          {live ? (
            <>
              {loading ? (
                <li className="px-3 py-2.5 text-xs text-slate-500">Searching...</li>
              ) : results.length === 0 ? (
                <li className="px-3 py-2.5 text-xs text-slate-500">No matches for "{q}"</li>
              ) : (
                results.map((p, i) => (
                  <li key={p._id} role="option" aria-selected={i === active}>
                    <button
                      type="button"
                      className={`flex w-full items-center gap-3 rounded px-2.5 py-2 text-left hover:bg-slate-50 ${i === active ? "bg-slate-50" : ""}`}
                      onMouseDown={(e) => { e.preventDefault(); goProduct(p); }}
                    >
                      <img src={p.images?.[0] || PRODUCT_IMAGE_PLACEHOLDER} alt={p.name} onError={onProductImageError} className="h-8 w-8 rounded border border-slate-100 object-contain" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-slate-900">{p.name}</p>
                        {p.brand && <p className="truncate text-[11px] text-slate-500">{p.brand}</p>}
                      </div>
                      <span className="text-xs font-semibold text-slate-900">{formatINR(p.price)}</span>
                    </button>
                  </li>
                ))
              )}
              <li className="mt-1 border-t border-slate-100 pt-1">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded px-3 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  onMouseDown={(e) => { e.preventDefault(); go(q); }}
                >
                  <IconSearch size={13} />
                  <span className="truncate">View all results for "{q}"</span>
                </button>
              </li>
            </>
          ) : (
            suggestions.map((s, i) => (
              <li key={`${s.type}-${s.label}`} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  className={`flex w-full items-center gap-2.5 rounded px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 ${i === active ? "bg-slate-50" : ""}`}
                  onMouseDown={(e) => { e.preventDefault(); go(s.label, s.type === "category"); }}
                >
                  <IconSearch size={13} className="text-slate-400" />
                  <span className="truncate">{s.label}</span>
                  {s.type !== "recent" && <span className="ml-auto text-[10px] uppercase text-slate-400">{s.type}</span>}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
