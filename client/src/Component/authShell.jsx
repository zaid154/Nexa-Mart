import Logo from "./logo.jsx";
import { IconCheckSmall, IconLockSmall, IconCart, IconUser, IconShield } from "./icons.jsx";

const ICONS = {
  bag: IconCart,
  user: IconUser,
  lock: IconLockSmall,
  otp: IconShield,
};

const Steps = ({ labels, active }) => (
  <ol className="mb-7 flex items-center gap-2">
    {labels.map((label, i) => {
      const done = i < active;
      const current = i === active;
      const dot = done ? "bg-success text-white" : current ? "bg-accent-500 text-white" : "bg-ink-100 text-ink-400";

      return (
        <li key={label} className="flex flex-1 items-center gap-2">
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-2xs font-bold ${dot}`}>
            {done ? <IconCheckSmall size={11} /> : i + 1}
          </span>
          <span className={`truncate text-2xs font-semibold uppercase tracking-wide ${current ? "text-ink-900" : "text-ink-400"}`}>
            {label}
          </span>
          {i < labels.length - 1 && (
            <span className={`h-px flex-1 ${done ? "bg-success" : "bg-ink-200"}`} />
          )}
        </li>
      );
    })}
  </ol>
);

export default function AuthShell({
  heading,
  subheading,
  bullets = [],
  illustration = "bag",
  steps = null,
  activeStep = 0,
  footer,
  children,
}) {
  const Icon = ICONS[illustration] || IconCart;

  return (
    <div className="w-full max-w-[880px]">
      <div className="grid overflow-hidden rounded border border-ink-200 bg-white md:grid-cols-[340px_1fr]">
        <div className="hidden flex-col justify-between bg-accent-600 px-8 py-9 text-white md:flex">
          <div>
            <Logo to={null} variant="light" tagline={false} />
            <h2 className="mt-7 text-2xl font-bold leading-tight">{heading}</h2>
            {subheading && <p className="mt-3 text-sm leading-relaxed text-accent-100">{subheading}</p>}

            {bullets.length > 0 && (
              <ul className="mt-6 space-y-3">
                {bullets.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-white">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-accent-500">
                      <IconCheckSmall size={10} />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="my-8 flex justify-center">
            <div className="flex h-28 w-28 items-center justify-center rounded-full border border-accent-400 bg-accent-500 text-white">
              <Icon size={44} />
            </div>
          </div>

          <p className="flex items-center gap-2 text-2xs text-accent-100">
            <IconLockSmall size={13} />
            Details are sent over an encrypted connection.
          </p>
        </div>

        <div className="flex flex-col">
          <div className="bg-accent-600 px-7 py-6 text-white md:hidden">
            <Logo to={null} variant="light" tagline={false} />
            <h2 className="mt-4 text-xl font-bold leading-tight">{heading}</h2>
            {subheading && <p className="mt-1.5 text-sm text-accent-100">{subheading}</p>}
          </div>

          <div className="flex-1 px-7 py-8 sm:px-10">
            {steps && <Steps labels={steps} active={activeStep} />}
            {children}
          </div>

          {footer && (
            <div className="border-t border-ink-100 px-7 py-5 text-center sm:px-10">
              <p className="text-sm font-semibold text-accent-600">{footer}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
