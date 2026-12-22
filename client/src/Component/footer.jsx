import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/client.js";
import { SocialIcon } from "./socialIcon.jsx";
import { useSettings } from "../context/settings.jsx";

const SOCIALS = [
  { key: "instagram", label: "Instagram" },
  { key: "twitter", label: "Twitter / X" },
  { key: "facebook", label: "Facebook" },
  { key: "youtube", label: "YouTube" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "github", label: "GitHub" },
];

const POLICY_SLUGS = ["privacy", "terms", "shipping", "returns", "refund", "cancellation"];
const colTitle = "mb-3 text-2xs font-medium uppercase tracking-wider text-ink-300";
const colLink = "block py-1 text-[13px] text-ink-100 hover:text-white hover:underline";

const PaymentTag = ({ label }) => (
  <span className="grid h-5 w-9 place-items-center rounded bg-white text-[9px] font-bold uppercase text-ink-800">
    {label}
  </span>
);

export default function Footer() {
  const { settings } = useSettings();
  const site = settings.site;
  const social = settings.social || {};
  const storefront = settings.storefront || {};

  const [pages, setPages] = useState([]);

  useEffect(() => {
    api.get("/pages").then((res) => setPages(res.data.pages || [])).catch(() => {});
  }, []);

  const activeSocial = SOCIALS.filter((item) => social[item.key]);
  const companyPages = pages.filter((p) => !POLICY_SLUGS.includes(p.slug));
  const policyPages = pages.filter((p) => POLICY_SLUGS.includes(p.slug));
  const year = new Date().getFullYear();
  const brand = site.name || "NexaMart";
  const email = site.supportEmail || "support@nexamart.com";
  const tagline =
    storefront.footerTagline ||
    "Electronics storefront with verified reviews, Razorpay checkout, and order tracking.";

  return (
    <footer className="mt-auto bg-footer text-ink-100">
      <div className="mx-auto w-full max-w-[1280px] px-4 py-10 sm:px-6">
        <div className="grid gap-8 md:grid-cols-3 lg:grid-cols-5">
          <div>
            <h4 className={colTitle}>About</h4>
            <Link to="/page/about" className={colLink}>About Us</Link>
            <Link to="/page/contact" className={colLink}>Contact Us</Link>
            <Link to="/products" className={colLink}>All Products</Link>
            <Link to="/products?featured=true" className={colLink}>Featured</Link>
          </div>

          <div>
            <h4 className={colTitle}>Help</h4>
            <Link to="/orders" className={colLink}>Track Order</Link>
            <Link to="/page/shipping" className={colLink}>Shipping</Link>
            <Link to="/page/returns" className={colLink}>Returns</Link>
            <a href={`mailto:${email}`} className={colLink}>Customer Care</a>
          </div>

          <div>
            <h4 className={colTitle}>Policy</h4>
            {policyPages.length > 0 ? (
              policyPages.map((p) => (
                <Link key={p.slug} to={`/page/${p.slug}`} className={colLink}>{p.title}</Link>
              ))
            ) : (
              <>
                <Link to="/page/terms" className={colLink}>Terms of Use</Link>
                <Link to="/page/privacy" className={colLink}>Privacy Policy</Link>
              </>
            )}
            {companyPages.slice(0, 2).map((p) => (
              <Link key={p.slug} to={`/page/${p.slug}`} className={colLink}>{p.title}</Link>
            ))}
          </div>

          <div>
            <h4 className={colTitle}>Social</h4>
            <div className="flex flex-wrap gap-2">
              {activeSocial.length === 0 ? (
                <span className="text-[13px] text-ink-400">None configured</span>
              ) : (
                activeSocial.map((item) => (
                  <a
                    key={item.key}
                    href={social[item.key]}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={item.label}
                    className="grid h-9 w-9 place-items-center rounded border border-ink-600 text-ink-200 hover:border-white hover:text-white"
                  >
                    <SocialIcon name={item.key} size={17} />
                  </a>
                ))
              )}
            </div>
          </div>

          <div className="md:col-span-3 lg:col-span-1 lg:border-l lg:border-ink-700 lg:pl-8">
            <h4 className={colTitle}>Contact</h4>
            <p className="max-w-xs text-[13px] leading-relaxed text-ink-200">
              {brand} — Portfolio Project by Mohd Zaid
            </p>
            <a href={`mailto:${email}`} className="mt-2 block text-[13px] text-white hover:underline">
              {email}
            </a>
            <p className="mt-3 max-w-xs text-[13px] leading-relaxed text-ink-300">{tagline}</p>
          </div>
        </div>
      </div>

      <div className="border-t border-ink-700">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col items-center justify-between gap-4 px-4 py-4 text-center text-[13px] sm:flex-row sm:px-6 sm:text-left">
          <div className="flex flex-wrap items-center justify-center gap-4 sm:justify-start">
            <Link to="/products?featured=true" className="hover:underline">Featured</Link>
            <Link to="/page/contact" className="hover:underline">Help Center</Link>
          </div>

          <div className="flex items-center gap-2">
            <PaymentTag label="UPI" />
            <PaymentTag label="Visa" />
            <PaymentTag label="MC" />
            <PaymentTag label="Rupay" />
            <PaymentTag label="COD" />
          </div>

          <div className="flex flex-col items-center gap-1.5 text-ink-200 sm:flex-row sm:gap-3">
            <span>&copy; {year} {brand}</span>
            <span className="hidden text-ink-500 sm:inline">|</span>
            <span>
              Built by{" "}
              <a href="https://github.com/zaid154" target="_blank" rel="noopener noreferrer" className="font-semibold text-white hover:underline">
                Mohd Zaid
              </a>
              {" ("}
              <a href="https://github.com/zaid154" target="_blank" rel="noopener noreferrer" className="hover:text-white hover:underline">GitHub</a>
              {" · "}
              <a href="https://www.linkedin.com/in/mohd-zaid-794090231/" target="_blank" rel="noopener noreferrer" className="hover:text-white hover:underline">LinkedIn</a>
              {")"}
            </span>
          </div>
        </div>
        <div className="border-t border-ink-800 py-2 text-center text-2xs text-ink-400">
          Demo portfolio storefront — no real charges or shipments.
        </div>
      </div>
    </footer>
  );
}
