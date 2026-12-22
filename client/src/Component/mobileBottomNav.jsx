import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/auth.jsx";
import { useCart } from "../context/cart.jsx";
import { IconStar, IconGrid, IconHeart, IconCart, IconUser } from "./icons.jsx";

const cls = (active) =>
  `relative flex min-w-[60px] flex-col items-center justify-center px-1.5 py-1.5 text-[11px] leading-tight ${
    active ? "font-semibold text-accent-600" : "font-medium text-ink-500 hover:text-ink-900"
  }`;

export default function MobileBottomNav() {
  const { user } = useAuth();
  const { cart, wishlist } = useCart();
  const { pathname } = useLocation();

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-ink-200 bg-white px-2 py-1 lg:hidden">
      <Link to="/" className={cls(pathname === "/")}>
        <IconStar size={20} />
        <span className="mt-1">Home</span>
      </Link>
      <Link to="/products" className={cls(pathname.startsWith("/products"))}>
        <IconGrid size={20} />
        <span className="mt-1">Explore</span>
      </Link>
      <Link to={user ? "/wishlist" : "/login"} className={cls(pathname === "/wishlist")}>
        <div className="relative">
          <IconHeart size={20} />
          {wishlist.length > 0 && (
            <span className="absolute -right-2 -top-1.5 grid h-4 w-4 place-items-center rounded-full bg-copper-400 text-[10px] font-bold text-white">
              {wishlist.length > 99 ? "99+" : wishlist.length}
            </span>
          )}
        </div>
        <span className="mt-1">Wishlist</span>
      </Link>
      <Link to="/cart" className={cls(pathname === "/cart")}>
        <div className="relative">
          <IconCart size={20} />
          {cart.count > 0 && (
            <span className="absolute -right-2 -top-1.5 grid h-4 w-4 place-items-center rounded-full bg-copper-400 text-[10px] font-bold text-white">
              {cart.count > 99 ? "99+" : cart.count}
            </span>
          )}
        </div>
        <span className="mt-1">Cart</span>
      </Link>
      <Link
        to={user ? "/profile" : "/login"}
        className={cls(["/profile", "/login", "/register"].includes(pathname))}
      >
        <IconUser size={20} />
        <span className="mt-1">{user ? "Account" : "Login"}</span>
      </Link>
    </nav>
  );
}
