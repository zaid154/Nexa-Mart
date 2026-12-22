import { useState, useRef, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/auth.jsx";
import { useCart } from "../context/cart.jsx";
import SearchBar from "./searchBar.jsx";
import Logo from "./logo.jsx";
import {
  IconHeart,
  IconCart,
  IconUser,
  IconMenu,
  IconClose,
  IconMapPin,
  IconChevron,
  IconBox,
  IconGrid,
  IconLogout,
  IconTag,
  IconStar,
} from "./icons.jsx";
import { lookupPincode, isValidIndianPincode } from "../utils/address.js";

const menuItem =
  "flex items-center gap-2.5 rounded px-3 py-2 text-sm text-ink-700 hover:bg-ink-50 hover:text-ink-900";

export default function Navbar() {
  const { user, logout, isAdmin } = useAuth();
  const { cart, wishlist } = useCart();
  const navigate = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [location, setLocation] = useState("Select delivery location");

  const loginRef = useRef(null);
  const moreRef = useRef(null);

  const syncLocation = () => {
    try {
      const city = localStorage.getItem("nexamart_city");
      const pin = localStorage.getItem("nexamart_pincode");
      if (pin && isValidIndianPincode(pin)) {
        const info = lookupPincode(pin);
        if (city || info.valid) {
          setLocation(`${city || info.city} ${pin}`);
          return;
        }
      }
      if (user?.address?.postalCode) {
        setLocation(`${user.address.city || "Delivery"} ${user.address.postalCode}`);
        return;
      }
    } catch {}
    setLocation("Select delivery location");
  };

  useEffect(() => {
    syncLocation();
    window.addEventListener("pincode-changed", syncLocation);
    return () => window.removeEventListener("pincode-changed", syncLocation);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    const onOutside = (e) => {
      if (loginRef.current && !loginRef.current.contains(e.target)) setLoginOpen(false);
      if (moreRef.current && !moreRef.current.contains(e.target)) setMoreOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    await logout();
    setLoginOpen(false);
    setMenuOpen(false);
    navigate("/");
  };

  const pickPincode = () => {
    const fallback = localStorage.getItem("nexamart_pincode") || user?.address?.postalCode || "400001";
    const input = window.prompt("Enter your 6-digit Delivery Pincode:", fallback);
    if (!input) return;
    const clean = input.trim().replace(/\D/g, "");
    if (!isValidIndianPincode(clean)) {
      alert("Please enter a valid 6-digit Indian PIN code.");
      return;
    }
    const info = lookupPincode(clean);
    localStorage.setItem("nexamart_pincode", clean);
    setLocation(`${info.city} ${clean}`);
    window.dispatchEvent(new Event("pincode-changed"));
  };

  const closeMenu = () => setMenuOpen(false);

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-accent-600 bg-accent-500">
        <div className="mx-auto flex h-[64px] max-w-[1280px] items-center gap-2 px-2 sm:gap-4 sm:px-6">
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <Logo variant="light" />
            <Link
              to="/products?featured=true"
              className="hidden items-center gap-1.5 rounded border border-accent-400 bg-accent-600 px-3 py-1 text-xs font-semibold text-white hover:bg-accent-700 md:flex"
            >
              <IconTag size={13} />
              <span>Top Offers</span>
            </Link>
          </div>

          <button
            type="button"
            onClick={pickPincode}
            className="hidden shrink-0 items-center gap-1.5 text-xs text-white xl:flex"
            title="Set delivery address"
          >
            <IconMapPin size={15} className="text-yellow-300" />
            <div className="text-left leading-tight">
              <span className="block text-[10px] text-accent-100">Delivery to</span>
              <span className="font-semibold underline underline-offset-2">{location} &rsaquo;</span>
            </div>
          </button>

          <SearchBar className="min-w-0 flex-1" />

          <nav className="ml-auto hidden items-center gap-4 lg:flex" aria-label="Main navigation">
            <Link
              to="/cart"
              className="flex items-center gap-2 rounded px-3 py-1.5 text-sm font-semibold text-white hover:bg-accent-600"
            >
              <div className="relative">
                <IconCart size={20} />
                {cart.count > 0 && (
                  <span className="absolute -right-2 -top-2 grid h-4 w-4 place-items-center rounded-full bg-yellow-400 text-[10px] font-bold text-ink-900">
                    {cart.count}
                  </span>
                )}
              </div>
              <span>Cart</span>
            </Link>

            <div className="relative" ref={moreRef}>
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                className="flex items-center gap-1 rounded px-3 py-1.5 text-sm font-semibold text-white hover:bg-accent-600"
              >
                <span>More</span>
                <IconChevron size={14} />
              </button>

              {moreOpen && (
                <div
                  className="absolute right-0 top-full z-50 mt-2 w-48 rounded border border-ink-200 bg-white p-1 text-ink-800"
                  onClick={() => setMoreOpen(false)}
                >
                  <Link to="/products" className={menuItem}>All Products</Link>
                  <Link to="/page/about" className={menuItem}>About NexaMart</Link>
                  <Link to="/page/contact" className={menuItem}>Customer Care</Link>
                </div>
              )}
            </div>

            <div className="relative" ref={loginRef}>
              {user ? (
                <button
                  type="button"
                  onClick={() => setLoginOpen((v) => !v)}
                  className="flex items-center gap-2 rounded px-2 py-1 text-sm font-semibold text-white hover:bg-accent-600"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-bold uppercase text-accent-600">
                    {user.name.charAt(0)}
                  </span>
                  <span>{user.name.split(" ")[0]}</span>
                  <IconChevron size={14} />
                </button>
              ) : (
                <Link
                  to="/login"
                  onMouseEnter={() => setLoginOpen(true)}
                  className="rounded bg-white px-5 py-1.5 text-sm font-bold text-accent-600 hover:bg-yellow-300 hover:text-ink-900"
                >
                  Login
                </Link>
              )}

              {loginOpen && (
                <div
                  className="absolute right-0 top-full z-50 mt-2 w-56 rounded border border-ink-200 bg-white p-1 text-ink-800"
                  onClick={() => setLoginOpen(false)}
                >
                  {user ? (
                    <div className="border-b border-ink-100 px-3 py-2 text-xs font-bold text-ink-900">
                      {user.name}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between border-b border-ink-100 px-3 py-2 text-xs font-semibold">
                      <span>New Customer?</span>
                      <Link to="/register" className="font-bold text-accent-600 hover:underline">
                        Sign Up
                      </Link>
                    </div>
                  )}
                  <Link to={user ? "/profile" : "/login"} className={menuItem}>
                    <IconUser size={16} /> Profile
                  </Link>
                  <Link to={user ? "/orders" : "/login"} className={menuItem}>
                    <IconBox size={16} /> Orders
                  </Link>
                  <Link to={user ? "/wishlist" : "/login"} className={`${menuItem} justify-between`}>
                    <span className="flex items-center gap-2.5">
                      <IconHeart size={16} /> Wishlist
                    </span>
                    {wishlist.length > 0 && (
                      <span className="rounded-full bg-accent-500 px-2 py-0.5 text-[10px] font-bold text-white">
                        {wishlist.length}
                      </span>
                    )}
                  </Link>
                  {isAdmin && (
                    <Link to="/admin" className={`${menuItem} font-semibold text-accent-600`}>
                      <IconGrid size={16} /> Admin
                    </Link>
                  )}
                  {user && (
                    <button
                      type="button"
                      onClick={handleLogout}
                      className={`${menuItem} w-full text-left font-medium text-danger hover:bg-red-50 hover:text-danger`}
                    >
                      <IconLogout size={16} /> Logout
                    </button>
                  )}
                </div>
              )}
            </div>
          </nav>

          <button
            type="button"
            className="ml-auto grid h-10 w-10 place-items-center rounded text-white hover:bg-accent-600 lg:hidden"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
          >
            {menuOpen ? <IconClose /> : <IconMenu />}
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-x-0 bottom-0 top-[64px] z-40 overflow-y-auto bg-white px-5 py-5 lg:hidden">
          <div className="flex flex-col divide-y divide-ink-100">
            <button
              type="button"
              onClick={pickPincode}
              className="flex items-center gap-2 py-3 text-sm font-semibold text-accent-600"
            >
              <IconMapPin size={16} />
              <span>{location}</span>
            </button>
            <Link to="/" className="flex items-center gap-3 py-3 font-semibold text-ink-900" onClick={closeMenu}>
              <IconStar size={17} /> Home
            </Link>
            <Link to="/products" className="flex items-center gap-3 py-3 font-semibold text-ink-900" onClick={closeMenu}>
              <IconBox size={17} /> All Products
            </Link>
            <Link to="/cart" className="flex items-center justify-between py-3 font-semibold text-ink-900" onClick={closeMenu}>
              <span className="flex items-center gap-3">
                <IconCart size={17} /> Cart
              </span>
              {cart.count > 0 && (
                <span className="rounded-full bg-yellow-400 px-2 py-0.5 text-xs font-bold text-ink-900">
                  {cart.count}
                </span>
              )}
            </Link>
            {user ? (
              <>
                <Link to="/profile" className="flex items-center gap-3 py-3 text-ink-700" onClick={closeMenu}>
                  <IconUser size={17} /> Profile
                </Link>
                <Link to="/orders" className="flex items-center gap-3 py-3 text-ink-700" onClick={closeMenu}>
                  <IconBox size={17} /> Orders
                </Link>
                <Link to="/wishlist" className="flex items-center gap-3 py-3 text-ink-700" onClick={closeMenu}>
                  <IconHeart size={17} /> Wishlist ({wishlist.length})
                </Link>
                {isAdmin && (
                  <Link to="/admin" className="flex items-center gap-3 py-3 font-semibold text-accent-600" onClick={closeMenu}>
                    <IconGrid size={17} /> Admin
                  </Link>
                )}
                <button type="button" className="flex items-center gap-3 py-3 text-left font-semibold text-danger" onClick={handleLogout}>
                  <IconLogout size={17} /> Logout
                </button>
              </>
            ) : (
              <Link to="/login" className="btn mt-4" onClick={closeMenu}>
                Sign in
              </Link>
            )}
          </div>
        </div>
      )}
    </>
  );
}
