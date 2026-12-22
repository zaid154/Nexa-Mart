import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { IconShield } from "./icons.jsx";
import { useCart } from "../context/cart.jsx";
import { useAuth } from "../context/auth.jsx";
import { useToast } from "../context/toast.jsx";
import { useCommerce } from "../context/settings.jsx";
import { formatINR } from "../utils/format.js";
import { onProductImageError, PRODUCT_IMAGE_PLACEHOLDER } from "../utils/productImage.js";

export default function CartPage() {
  const { cart, loading, updateCartItem, removeFromCart, addToWishlist, appliedCoupon, applyCoupon, removeCoupon } = useCart();
  const { user } = useAuth();
  const commerce = useCommerce();
  const navigate = useNavigate();
  const toast = useToast();
  const [couponInput, setCouponInput] = useState("");
  const [couponError, setCouponError] = useState("");
  const [applying, setApplying] = useState(false);

  if (loading) return <div className="flex justify-center py-16"><div className="spinner" /></div>;

  if (!user) {
    return (
      <div className="panel mx-auto my-16 max-w-md p-8 text-center">
        <h2 className="text-lg font-bold text-slate-900">Please Sign In</h2>
        <p className="mt-1 text-xs text-slate-500">Sign in to view your cart items and saved products.</p>
        <Link to="/login" className="btn btn-sm mt-4">Sign In</Link>
      </div>
    );
  }

  if (!cart?.items?.length) {
    return (
      <div className="panel mx-auto my-16 max-w-md p-8 text-center">
        <h2 className="text-lg font-bold text-slate-900">Your Cart is Empty</h2>
        <p className="mt-1 text-xs text-slate-500">Explore our latest electronics deals and add items to your cart.</p>
        <Link to="/products" className="btn btn-sm mt-5">Start Shopping</Link>
      </div>
    );
  }

  const freeAt = commerce.freeShippingThreshold ?? 5000;
  const fee = commerce.shippingFee ?? 99;
  const subtotal = cart.subtotal || 0;
  const couponDiscount = Math.min(appliedCoupon?.discount || 0, subtotal);
  const net = Math.max(0, subtotal - couponDiscount);
  const shipping = net >= freeAt || subtotal === 0 ? 0 : fee;
  const total = net + shipping;
  const mrpTotal = cart.items.reduce((s, i) => s + (i.product?.mrp || i.unitPrice || i.product?.price || 0) * i.quantity, 0);
  const productDiscount = Math.max(0, mrpTotal - subtotal);
  const savings = productDiscount + couponDiscount;

  const run = async (fn, msg, fallback) => {
    try { await fn(); if (msg) toast.success(msg); } catch (err) { toast.error(err.message || fallback); }
  };

  const onApplyCoupon = async (e) => {
    e.preventDefault();
    setCouponError("");
    setApplying(true);
    try {
      const res = await applyCoupon(couponInput);
      setCouponInput("");
      toast.success(res.message || `Coupon ${res.code} applied`);
    } catch (err) {
      setCouponError(err.message || "Invalid coupon code");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="w-full pb-8">
      <h1 className="mb-4 text-xl font-bold text-slate-900 sm:text-2xl">
        Shopping Cart ({cart.items.length} {cart.items.length === 1 ? "item" : "items"})
      </h1>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="panel divide-y divide-slate-100 lg:col-span-8">
          {cart.items.map((item) => {
            const p = item.product || {};
            const price = item.unitPrice || p.price || 0;
            const img = p.images?.[0] || p.image || PRODUCT_IMAGE_PLACEHOLDER;
            return (
              <div key={item._id || p._id} className="flex flex-col items-start gap-4 p-4 sm:flex-row sm:gap-5">
                <Link to={`/products/${p._id}`} className="flex h-24 w-24 shrink-0 items-center justify-center rounded border border-slate-100 bg-slate-50 p-2">
                  <img src={img} alt={p.name} onError={onProductImageError} className="max-h-full max-w-full object-contain" />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link to={`/products/${p._id}`} className="line-clamp-2 text-sm font-bold text-slate-900 hover:text-accent-600">{p.name}</Link>
                  <div className="price-row mt-2">
                    <span className="text-base font-bold text-slate-900">{formatINR(price)}</span>
                    {p.mrp > price && <span className="price-mrp">{formatINR(p.mrp)}</span>}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3">
                    <div className="flex items-center rounded border border-slate-300">
                      <button type="button" onClick={() => (item.quantity <= 1 ? run(() => removeFromCart(p._id), "Item removed from cart", "Failed to remove item") : run(() => updateCartItem(p._id, item.quantity - 1), "", "Failed to update quantity"))} className="px-2.5 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-100">-</button>
                      <span className="px-2.5 py-0.5 text-xs font-bold text-slate-800">{item.quantity}</span>
                      <button type="button" onClick={() => run(() => updateCartItem(p._id, item.quantity + 1), "", "Failed to update quantity")} className="px-2.5 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-100">+</button>
                    </div>
                    <button type="button" onClick={() => run(async () => { await addToWishlist(p._id); await removeFromCart(p._id); }, "Moved to wishlist", "Could not move to wishlist")} className="text-xs font-semibold text-slate-600 hover:text-accent-600">Save for Later</button>
                    <button type="button" onClick={() => run(() => removeFromCart(p._id), "Item removed from cart", "Failed to remove item")} className="text-xs font-semibold text-danger hover:underline">Remove</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:col-span-4">
          <div className="panel space-y-4 p-5">
            <h2 className="border-b border-slate-100 pb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Price Details</h2>
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between text-slate-600"><span>Price ({cart.items.length} items)</span><span className="font-semibold">{formatINR(mrpTotal > subtotal ? mrpTotal : subtotal)}</span></div>
              {productDiscount > 0 && <div className="flex justify-between text-emerald-600"><span>Discount</span><span className="font-semibold">−{formatINR(productDiscount)}</span></div>}
              {couponDiscount > 0 && <div className="flex justify-between text-emerald-600"><span>Coupon ({appliedCoupon.code})</span><span className="font-semibold">−{formatINR(couponDiscount)}</span></div>}
              <div className="flex justify-between text-slate-600"><span>Delivery Charges</span><span className="font-semibold text-emerald-600">{shipping === 0 ? "FREE" : formatINR(shipping)}</span></div>
              <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-bold text-slate-900"><span>Total Amount</span><span className="text-accent-600">{formatINR(total)}</span></div>
            </div>

            <div className="border-t border-slate-100 pt-3">
              {appliedCoupon ? (
                <div className="flex items-center justify-between gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
                  <span className="truncate font-bold text-emerald-800">{appliedCoupon.code} (−{formatINR(couponDiscount)})</span>
                  <button type="button" onClick={() => { removeCoupon(); setCouponError(""); toast.info("Coupon removed"); }} className="shrink-0 font-bold text-danger hover:underline">Remove</button>
                </div>
              ) : (
                <form onSubmit={onApplyCoupon} className="space-y-1.5">
                  <div className="flex gap-2">
                    <input value={couponInput} onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); setCouponError(""); }} placeholder="Enter coupon code" className="input min-w-0 flex-1 py-1.5 text-xs uppercase" />
                    <button type="submit" disabled={applying || !couponInput.trim()} className="rounded bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{applying ? "..." : "Apply"}</button>
                  </div>
                  {couponError && <p className="text-2xs font-medium text-danger">{couponError}</p>}
                </form>
              )}
            </div>

            {savings > 0 && <div className="rounded border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">You will save {formatINR(savings)} on this order</div>}
            {net < freeAt && <p className="rounded border border-slate-100 bg-slate-50 p-2.5 text-2xs text-slate-500">Add items worth <strong>{formatINR(freeAt - net)}</strong> more for <strong>FREE Delivery</strong>.</p>}

            <button type="button" onClick={() => navigate("/checkout")} className="btn btn-buy w-full py-3">Proceed to Checkout</button>
          </div>

          <div className="flex items-center gap-3 px-2 text-slate-500">
            <IconShield size={24} className="shrink-0 text-slate-400" />
            <p className="text-2xs leading-relaxed">Safe and Secure Payments. 100% Authentic products. Easy 7-day returns.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
