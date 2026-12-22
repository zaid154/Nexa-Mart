import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/auth.jsx";
import { useCart } from "../context/cart.jsx";
import { useToast } from "../context/toast.jsx";
import QuantityStepper from "./quantityStepper.jsx";

export const findCartLine = (cart, productId) =>
  (cart?.items || []).find(
    (item) => String(item.product?._id || item.product?.id || item.product) === String(productId)
  ) || null;

export default function CartQuantity({ productId, max, size = "sm", variant = "default", onEmpty }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { cart, addToCart, updateCartItem, removeFromCart } = useCart();
  const [busy, setBusy] = useState(false);

  const line = findCartLine(cart, productId);
  const qty = line ? line.quantity : 0;

  const apply = async (next) => {
    if (!user) return navigate("/login");
    if (busy) return;
    setBusy(true);
    try {
      if (next <= 0) {
        await removeFromCart(productId);
        onEmpty?.();
      } else if (next > qty) {
        await addToCart(productId, next - qty);
      } else {
        await updateCartItem(productId, next);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (variant === "button") {
    const atMax = typeof max === "number" && qty >= max;
    const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
    const stepBtn =
      "flex h-6 w-6 items-center justify-center rounded bg-white text-sm font-bold text-[#ff9f00] hover:bg-amber-50 disabled:opacity-50 sm:h-7 sm:w-7";

    return (
      <div
        onClick={stop}
        className={`flex h-8 w-full select-none items-center justify-between rounded bg-[#ff9f00] px-1.5 text-white sm:h-9 ${busy ? "opacity-75" : ""}`}
      >
        <button type="button" onClick={(e) => { stop(e); apply(qty - 1); }} disabled={busy} aria-label="Decrease quantity" className={stepBtn}>
          −
        </button>
        <span className="text-xs font-bold uppercase tracking-wide">{qty} in cart</span>
        <button type="button" onClick={(e) => { stop(e); apply(qty + 1); }} disabled={busy || atMax} aria-label="Increase quantity" className={stepBtn}>
          +
        </button>
      </div>
    );
  }

  return <QuantityStepper value={qty} min={0} max={max} onChange={apply} size={size} busy={busy} />;
}
