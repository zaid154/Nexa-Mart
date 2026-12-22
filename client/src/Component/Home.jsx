import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/client.js";
import ProductCard from "./productCard.jsx";
import { IconTruck, IconShield, IconRefresh, IconCreditCard } from "./icons.jsx";

const CATEGORIES = [
  { name: "Smartphones", image: "/images/products/iphone-13-pro/1.webp", path: "/products?category=Smartphones" },
  { name: "Laptops", image: "/images/products/apple-macbook-pro-14-inch-space-grey/1.webp", path: "/products?category=Laptops" },
  { name: "Audio", image: "/images/products/apple-airpods-max-silver/1.webp", path: "/products?category=Audio" },
  { name: "Smartwatches", image: "/images/products/apple-watch-series-4-gold/1.webp", path: "/products?category=Smartwatches" },
  { name: "Accessories", image: "/images/products/apple-magsafe-battery-pack/1.webp", path: "/products?category=Accessories" },
  { name: "Tablets", image: "/images/products/ipad-mini-2021-starlight/1.webp", path: "/products?category=Tablets" },
];

const SLIDES = [
  {
    tag: "Featured",
    title: "Flagship Smartphones",
    subtitle: "iPhone 13 Pro, Galaxy S series, and 5G devices.",
    cta: "Shop Smartphones",
    link: "/products?category=Smartphones",
    image: "/images/banners/phone.jpg",
  },
  {
    tag: "Work",
    title: "Performance Laptops",
    subtitle: "MacBook Pro, Dell XPS 13, and ZenBook.",
    cta: "Shop Laptops",
    link: "/products?category=Laptops",
    image: "/images/banners/laptop.jpg",
  },
  {
    tag: "Audio",
    title: "Audio & Wearables",
    subtitle: "AirPods Max, studio headphones, and smartwatches.",
    cta: "Shop Audio",
    link: "/products?category=Audio",
    image: "/images/banners/headphones.jpg",
  },
];

export default function Home() {
  const [featured, setFeatured] = useState([]);
  const [newest, setNewest] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setSlide((i) => (i + 1) % SLIDES.length), 5000);
    return () => clearInterval(t);
  }, []);

  const load = (isCancelled = () => false) => {
    setLoading(true);
    setLoadError(false);
    Promise.all([
      api.get("/products", { params: { limit: 8, sort: "rating" } }),
      api.get("/products", { params: { limit: 4, sort: "newest" } }),
    ])
      .then(([featRes, newRes]) => {
        if (isCancelled()) return;
        setFeatured(featRes.data?.products || []);
        setNewest(newRes.data?.products || []);
      })
      .catch(() => {
        if (!isCancelled()) setLoadError(true);
      })
      .finally(() => {
        if (!isCancelled()) setLoading(false);
      });
  };

  useEffect(() => {
    let cancelled = false;
    load(() => cancelled);
    return () => { cancelled = true; };
  }, []);

  const active = SLIDES[slide];

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-6">
      <section className="panel p-4">
        <div className="flex items-center justify-around gap-4 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => (
            <Link key={cat.name} to={cat.path} className="group flex min-w-[76px] flex-col items-center gap-2 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-slate-200 bg-slate-50 p-2.5 group-hover:border-accent-500">
                <img src={cat.image} alt={cat.name} className="h-full w-full object-contain" loading="lazy" />
              </div>
              <span className="text-xs font-semibold text-slate-700 group-hover:text-accent-600">{cat.name}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="relative overflow-hidden rounded border border-slate-800 bg-slate-900 p-6 text-white sm:p-10">
        <div className="flex flex-col items-center justify-between gap-6 md:flex-row">
          <div className="max-w-lg space-y-3">
            <span className="inline-block rounded border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-200">
              {active.tag}
            </span>
            <h2 className="text-2xl font-bold leading-tight sm:text-4xl">{active.title}</h2>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">{active.subtitle}</p>
            <div className="pt-1">
              <Link to={active.link} className="inline-flex items-center gap-2 rounded bg-copper-500 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-copper-600">
                {active.cta} →
              </Link>
            </div>
          </div>

          <img src={active.image} alt={active.title} className="hidden h-48 w-72 shrink-0 rounded border border-slate-700 object-cover md:block sm:w-80" />
        </div>

        <div className="mt-5 flex items-center justify-center gap-2 md:mt-0 md:absolute md:bottom-3 md:left-1/2 md:-translate-x-1/2">
          {SLIDES.map((s, i) => (
            <button
              key={s.title}
              type="button"
              onClick={() => setSlide(i)}
              aria-label={`Slide ${i + 1}`}
              className={`h-2 rounded-full ${i === slide ? "w-6 bg-white" : "w-2 bg-slate-500 hover:bg-slate-300"}`}
            />
          ))}
        </div>
      </section>

      <section className="panel grid grid-cols-2 gap-4 divide-y divide-slate-100 px-6 py-4 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 text-accent-600">
            <IconTruck size={18} />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-900">Free Delivery</h4>
            <p className="text-[11px] text-slate-500">On eligible orders</p>
          </div>
        </div>
        <div className="flex items-center gap-3 pt-3 lg:pl-6 lg:pt-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 text-emerald-700">
            <IconShield size={18} />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-900">Genuine Products</h4>
            <p className="text-[11px] text-slate-500">Brand warranty</p>
          </div>
        </div>
        <div className="flex items-center gap-3 pt-3 lg:pl-6 lg:pt-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-700">
            <IconRefresh size={18} />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-900">7-Day Returns</h4>
            <p className="text-[11px] text-slate-500">Easy return requests</p>
          </div>
        </div>
        <div className="flex items-center gap-3 pt-3 lg:pl-6 lg:pt-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 text-amber-700">
            <IconCreditCard size={18} />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-900">Secure Payments</h4>
            <p className="text-[11px] text-slate-500">Razorpay, UPI &amp; COD</p>
          </div>
        </div>
      </section>

      <section className="panel space-y-5 p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Top Rated Electronics</h2>
            <p className="text-xs text-slate-500">Highest rated items in the catalog</p>
          </div>
          <Link to="/products?sort=rating" className="text-xs font-semibold text-accent-600 hover:underline">
            View all →
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-64 border border-slate-200" />
            ))}
          </div>
        ) : loadError ? (
          <div className="rounded border border-slate-200 bg-slate-50 py-10 text-center text-xs text-slate-600">
            <p>Unable to load products right now.</p>
            <button type="button" onClick={() => load()} className="btn btn-outline btn-sm mt-3">
              Try again
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {featured.map((p) => (
              <ProductCard key={p._id} product={p} />
            ))}
          </div>
        )}
      </section>

      {newest.length > 0 && (
        <section className="panel space-y-5 p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">New Arrivals</h2>
              <p className="text-xs text-slate-500">Latest additions to the catalog</p>
            </div>
            <Link to="/products?sort=newest" className="text-xs font-semibold text-accent-600 hover:underline">
              Browse new →
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {newest.map((p) => (
              <ProductCard key={p._id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
