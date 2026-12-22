import { Link } from "react-router-dom";

export const LOGO_URL = import.meta.env.VITE_LOGO_URL || "/logo.png";

export function Logo({ to = "/", variant = "dark", tagline = true, className = "" }) {
  const light = variant === "light";

  const inner = (
    <span className="flex items-center gap-2">
      <img src="/logo.png" alt="NexaMart" className="h-8 w-8 rounded object-contain sm:h-9 sm:w-9" />
      <span className="flex flex-col justify-center">
        <span className="flex items-center gap-1">
          <span className={`text-xl font-black italic sm:text-2xl ${light ? "text-yellow-400" : "text-accent-500"}`}>
            NexaMart
          </span>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${light ? "bg-yellow-400 text-accent-700" : "bg-accent-500 text-white"}`}>
            Plus
          </span>
        </span>
        {tagline && (
          <span className={`text-[10px] font-medium italic tracking-wide ${light ? "text-accent-100" : "text-ink-400"}`}>
            Explore <span className={`font-bold ${light ? "text-yellow-300" : "text-copper-400"}`}>Plus</span>
          </span>
        )}
      </span>
    </span>
  );

  const cls = `flex shrink-0 items-center ${className}`;
  return to === null ? (
    <span className={cls}>{inner}</span>
  ) : (
    <Link to={to} aria-label="Home" className={cls}>{inner}</Link>
  );
}

export default Logo;
