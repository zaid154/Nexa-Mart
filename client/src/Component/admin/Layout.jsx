import { NavLink, Outlet } from "react-router-dom";
import Logo from "../logo.jsx";
import {
  IconGrid,
  IconBox,
  IconCart,
  IconRefresh,
  IconUser,
  IconStar,
  IconShield,
  IconList,
} from "../icons.jsx";

const NAV = [
  { to: "/admin", end: true, label: "Dashboard", icon: IconGrid },
  { to: "/admin/products", label: "Products", icon: IconBox },
  { to: "/admin/orders", label: "Orders", icon: IconCart },
  { to: "/admin/returns", label: "Returns", icon: IconRefresh },
  { to: "/admin/users", label: "Users", icon: IconUser },
  { to: "/admin/coupons", label: "Coupons", icon: IconStar },
  { to: "/admin/pages", label: "Pages", icon: IconList },
  { to: "/admin/settings", label: "Settings", icon: IconShield },
  { to: "/admin/logs", label: "Logs", icon: IconList },
];

const linkCls = ({ isActive }) =>
  `relative flex shrink-0 items-center gap-2.5 whitespace-nowrap border-l-2 px-4 py-2.5 text-sm transition-colors ${
    isActive
      ? "border-accent-500 bg-accent-50 font-semibold text-accent-600"
      : "border-transparent text-ink-600 hover:bg-ink-50 hover:text-ink-900"
  }`;

export default function AdminLayout() {
  return (
    <div className="flex-1">
      <header className="sticky top-0 z-40 border-b border-ink-200 bg-white">
        <div className="mx-auto flex w-full max-w-[1380px] flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-baseline gap-3">
            <Logo tagline={false} />
            <span className="text-sm font-medium text-ink-500">Admin</span>
          </div>
          <NavLink
            to="/"
            className="rounded border border-ink-200 px-4 py-1.5 text-sm font-semibold text-ink-700 hover:border-ink-400 hover:text-ink-900"
          >
            ← Back to store
          </NavLink>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1380px] flex-col gap-4 px-4 pb-16 pt-4 sm:px-6 lg:flex-row">
        <aside className="shrink-0 lg:w-56" aria-label="Admin navigation">
          <div className="card py-2 lg:sticky lg:top-[76px]">
            <p className="hidden px-4 pb-2 pt-1.5 text-2xs font-bold uppercase tracking-wider text-ink-400 lg:block">
              Menu
            </p>
            <nav className="flex overflow-x-auto lg:flex-col">
              {NAV.map(({ to, end, label, icon: Icon }) => (
                <NavLink key={to} to={to} end={end} className={linkCls}>
                  <Icon size={18} />
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
