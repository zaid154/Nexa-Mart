import { createContext, useContext, useState, useCallback, useRef } from "react";

const ConfirmContext = createContext(() => Promise.resolve(true));
export const useConfirm = () => useContext(ConfirmContext);

export const ConfirmProvider = ({ children }) => {
  const [modal, setModal] = useState(null);
  const resolveRef = useRef(null);

  const confirm = useCallback((options) => {
    const opts = typeof options === "string" ? { message: options } : options || {};
    setModal({
      title: opts.title || "Confirm Action",
      message: opts.message || "Are you sure you want to proceed?",
      confirmLabel: opts.confirmLabel || "Confirm",
      cancelLabel: opts.cancelLabel || "Cancel",
    });
    return new Promise((resolve) => {
      resolveRef.current = resolve;
    });
  }, []);

  const close = (ok) => {
    setModal(null);
    resolveRef.current?.(ok);
    resolveRef.current = null;
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="w-full max-w-sm rounded border border-slate-200 bg-white p-5">
            <h3 className="text-base font-semibold text-slate-900">{modal.title}</h3>
            <p className="mt-2 text-sm text-slate-600">{modal.message}</p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => close(false)}
                className="rounded border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {modal.cancelLabel}
              </button>
              <button
                type="button"
                onClick={() => close(true)}
                className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                {modal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};
