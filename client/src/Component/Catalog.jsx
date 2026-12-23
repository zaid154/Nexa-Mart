import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../api/client.js";
import ProductCard from "./productCard.jsx";

const DEFAULT_CATS = ["All", "Smartphones", "Laptops", "Audio", "Smartwatches", "Accessories", "Tablets", "Cameras"];
const PRICE_RANGES = [
  { label: "All Prices", min: 0, max: Infinity },
  { label: "Under ₹2,000", min: 0, max: 2000 },
  { label: "₹2,000 to ₹10,000", min: 2000, max: 10000 },
  { label: "₹10,000 to ₹30,000", min: 10000, max: 30000 },
  { label: "Above ₹30,000", min: 30000, max: Infinity },
];

export default function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCategory = searchParams.get("category") || "All";
  const activeBrand = searchParams.get("brand") || "All";
  const activeSearch = searchParams.get("keyword") || searchParams.get("search") || "";
  const activeSort = searchParams.get("sort") || "recommended";
  const activePage = Number(searchParams.get("page")) || 1;
  const activeFeatured = searchParams.get("featured") || "";

  const [products, setProducts] = useState([]);
  const [brands, setBrands] = useState([]);
  const [categories, setCategories] = useState(DEFAULT_CATS);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [priceIdx, setPriceIdx] = useState(0);
  const [minRating, setMinRating] = useState(0);

  useEffect(() => {
    let active = true;
    api
      .get("/products/filters")
      .then((res) => {
        if (!active) return;
        const apiCats = res.data?.categories || [];
        if (apiCats.length) setCategories(["All", ...apiCats.sort()]);
        setBrands(["All", ...(res.data?.brands || []).sort()]);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const range = PRICE_RANGES[priceIdx];
    const params = { page: activePage, limit: 12, sort: activeSort };
    if (activeCategory !== "All") params.category = activeCategory;
    if (activeBrand !== "All") params.brand = activeBrand;
    if (activeSearch) params.keyword = activeSearch;
    if (activeFeatured === "true") params.featured = "true";
    if (range?.min > 0) params.minPrice = range.min;
    if (range?.max < Infinity) params.maxPrice = range.max;
    if (minRating > 0) params.rating = minRating;

    api
      .get("/products", { params })
      .then((res) => {
        if (!active) return;
        const list = res.data?.products || [];
        const count = res.data?.total || list.length;
        setProducts(list);
        setTotal(count);
        setTotalPages(res.data?.pages || Math.ceil(count / 12) || 1);
      })
      .catch(() => active && setProducts([]))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [activeCategory, activeBrand, activeSearch, activeFeatured, activeSort, activePage, priceIdx, minRating]);

  const updateParam = (key, val) => {
    const next = new URLSearchParams(searchParams);
    if (key === "search" || key === "keyword") {
      next.delete("search");
      next.delete("keyword");
      if (val) next.set("keyword", val);
    } else if (val && val !== "All") next.set(key, val);
    else next.delete(key);
    if (key !== "page") next.set("page", "1");
    setSearchParams(next);
  };

  const toPageOne = () => {
    if (activePage === 1) return;
    const next = new URLSearchParams(searchParams);
    next.set("page", "1");
    setSearchParams(next);
  };

  const resetAll = () => { setPriceIdx(0); setMinRating(0); setSearchParams({}); };

  return (
    <div className="mx-auto max-w-[1360px] px-3 py-4 sm:px-4 lg:px-6">
      {activeSearch && (
        <div className="mb-4 flex items-center justify-between rounded border border-accent-100 bg-accent-50 p-3 text-sm text-accent-700">
          <span>Search results for <strong>"{activeSearch}"</strong> ({total} items found)</span>
          <button type="button" onClick={() => updateParam("keyword", "")} className="text-xs font-bold underline">Clear Search</button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        <aside className="panel flex flex-col gap-5 self-start p-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">Filters</h2>
            <button type="button" onClick={resetAll} className="text-xs font-semibold text-accent-600 hover:underline">Reset All</button>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">Category</h3>
            <div className="flex flex-col gap-1">
              {categories.map((cat) => (
                <button key={cat} type="button" onClick={() => updateParam("category", cat)} className={`rounded px-2 py-1 text-left text-xs font-medium ${activeCategory === cat ? "bg-accent-50 font-bold text-accent-700" : "text-slate-600 hover:bg-slate-50"}`}>
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {brands.length > 1 && (
            <div className="border-t border-slate-100 pt-3">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">Brand</h3>
              <select value={activeBrand} onChange={(e) => updateParam("brand", e.target.value)} aria-label="Filter by brand" className="select py-1.5 text-xs">
                {brands.map((b) => <option key={b} value={b}>{b === "All" ? "All Brands" : b}</option>)}
              </select>
            </div>
          )}

          <div className="border-t border-slate-100 pt-3">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">Price Range</h3>
            <div className="flex flex-col gap-1.5">
              {PRICE_RANGES.map((r, i) => (
                <label key={r.label} className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input type="radio" name="priceRange" checked={priceIdx === i} onChange={() => { setPriceIdx(i); toPageOne(); }} className="accent-accent-500" />
                  {r.label}
                </label>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">Customer Rating</h3>
            <div className="flex flex-col gap-1.5">
              {[4, 3].map((stars) => (
                <label key={stars} className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input type="radio" name="minRating" checked={minRating === stars} onChange={() => { setMinRating(minRating === stars ? 0 : stars); toPageOne(); }} className="accent-accent-500" />
                  {stars}★ &amp; above
                </label>
              ))}
            </div>
          </div>
        </aside>

        <section className="flex flex-col gap-4 md:col-span-3">
          <div className="panel flex flex-wrap items-center justify-between gap-3 p-3.5">
            <span className="text-xs font-medium text-slate-600">
              {loading ? "Loading products..." : <>Showing <strong className="text-slate-900">{products.length}</strong> of {total} products</>}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Sort By:</span>
              <select value={activeSort} onChange={(e) => updateParam("sort", e.target.value)} className="select w-auto py-1.5 text-xs">
                <option value="recommended">Featured / Popular</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="rating">Highest Rated</option>
                <option value="newest">Newest Arrivals</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => <div key={i} className="panel h-72 p-4" />)}
            </div>
          ) : products.length === 0 ? (
            <div className="panel flex flex-col items-center p-12 text-center">
              <p className="text-base font-bold text-slate-800">No products found</p>
              <p className="mt-1 text-xs text-slate-500">Try adjusting or resetting your filter criteria.</p>
              <button type="button" onClick={resetAll} className="btn btn-sm mt-4">Clear All Filters</button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {products.map((p) => <ProductCard key={p._id} product={p} />)}
            </div>
          )}

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-center gap-2">
              <button type="button" disabled={activePage <= 1} onClick={() => updateParam("page", String(activePage - 1))} className="btn btn-outline btn-sm">&larr; Prev</button>
              <span className="px-2 text-xs font-medium text-slate-600">Page {activePage} of {totalPages}</span>
              <button type="button" disabled={activePage >= totalPages} onClick={() => updateParam("page", String(activePage + 1))} className="btn btn-outline btn-sm">Next &rarr;</button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
