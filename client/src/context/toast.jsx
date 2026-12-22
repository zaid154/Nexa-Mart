import { createContext, useContext, useState } from "react";

const ToastContext = createContext(null);
export const useToast = () => useContext(ToastContext);

let nextId = 0;
const DOTS = {
  success: "bg-accent-400",
  error: "bg-danger",
  info: "bg-copper-400",
};

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const remove = (id) => setToasts((list) => list.filter((t) => t.id !== id));

  const show = (message, type = "info") => {
    const id = ++nextId;
    setToasts((list) => [...list, { id, message, type }]);
    setTimeout(() => remove(id), 3500);
  };

  const toast = {
    success: (m) => show(m, "success"),
    error: (m) => show(m, "error"),
    info: (m) => show(m, "info"),
  };

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => remove(t.id)}
            className="pointer-events-auto flex min-w-[240px] max-w-sm cursor-pointer items-center gap-3 rounded border border-ink-700 bg-ink-900 px-4 py-3 text-sm font-medium text-white"
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${DOTS[t.type] || DOTS.info}`} />
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
