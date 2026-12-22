import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { formatINR } from "../utils/format.js";
import { useCart } from "../context/cart.jsx";
import { useAuth } from "../context/auth.jsx";
import { useToast } from "../context/toast.jsx";
import { IconCart, IconHeart, IconStar } from "./icons.jsx";
import { onProductImageError, PRODUCT_IMAGE_PLACEHOLDER } from "../utils/productImage.js";

const stepBtn =
  "flex h-6 w-6 items-center justify-center rounded bg-white text-sm font-bold text-[#ff9f00] hover:bg-amber-50 disabled:opacity-50 sm:h-7 sm:w-7";

export default function ProductCard({ product, showBrand = true }) {
  const { cart, addToCart, updateCartItem, removeFromCart, addToWishlist, removeFromWishlist, inWishlist } = useCart();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const isWished = inWishlist(product._id);
  const stock = product.countInStock;
  const cartLine = (cart?.items || []).find(
    (item) => String(item.product?._id || item.product?.id || item.product) === String(product._id)
  );
  const qty = cartLine?.quantity || 0;
  const [busy, setBusy] = useState(false);

  const changeQty = async (next) => {
    if (!user) return navigate("/login");
    if (busy) return;
    setBusy(true);
    try {
      if (next <= 0) await removeFromCart(product._id);
      else if (next > qty) await addToCart(product._id, next - qty);
      else await updateCartItem(product._id, next);
      if (qty === 0 && next > 0) toast.success("Added to cart");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  const image = product.media?.[0]?.url || product.images?.[0] || PRODUCT_IMAGE_PLACEHOLDER;
  const discount = product.mrp > product.price ? Math.round(((product.mrp - product.price) / product.mrp) * 100) : 0;
  const outOfStock = stock === 0;

  const toggleWishlist = async () => {
    if (!user) return navigate("/login");
    try {
      if (isWished) { await removeFromWishlist(product._id); toast.info("Removed from wishlist"); }
      else { await addToWishlist(product._id); toast.success("Added to wishlist"); }
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="group flex flex-col justify-between rounded border border-slate-200 bg-white p-3 transition-colors hover:border-slate-300 sm:p-4">
      <div>
        <div className="relative flex aspect-square items-center justify-center overflow-hidden bg-white p-2 sm:p-3">
          <Link to={`/products/${product._id}`} className="block h-full w-full">
            <img src={image} alt={product.name} loading="lazy" onError={onProductImageError} className="h-full w-full object-contain mix-blend-multiply" />
          </Link>
          <button type="button" onClick={toggleWishlist} aria-label={isWished ? "Remove from wishlist" : "Add to wishlist"} className="absolute right-2 top-2 z-10 rounded-full border border-slate-200 bg-white p-1.5 text-ink-600 hover:text-copper-600">
            <IconHeart size={16} filled={isWished} className={isWished ? "text-copper-600" : ""} />
          </button>
          {outOfStock ? (
            <span className="badge absolute bottom-2 left-2 bg-ink-100 text-[10px] text-ink-600 sm:text-xs">Out of stock</span>
          ) : stock <= 5 ? (
            <span className="badge badge-warning absolute bottom-2 left-2 text-[10px] sm:text-xs">Only {stock} left</span>
          ) : null}
        </div>
        <div className="pt-2.5">
          {showBrand && product.brand && <span className="text-[10px] font-medium uppercase text-ink-400 sm:text-xs">{product.brand}</span>}
          <h3 className="line-clamp-2 text-xs font-medium text-ink-900 group-hover:text-copper-600 sm:text-sm">
            <Link to={`/products/${product._id}`}>{product.name}</Link>
          </h3>
        </div>
      </div>

      <div className="pt-2">
        <div className="flex items-center gap-2">
          {product.rating > 0 && <div className="rating-pill text-[10px] sm:text-xs"><span>{product.rating.toFixed(1)}</span><IconStar size={10} /></div>}
          {product.numReviews > 0 && <span className="text-[10px] text-ink-500 sm:text-xs">({product.numReviews})</span>}
        </div>
        <div className="price-row mt-0.5 gap-1.5">
          <span className="text-sm font-bold text-ink-900 sm:text-lg">{formatINR(product.price)}</span>
          {discount > 0 && (
            <>
              <span className="price-mrp text-[10px] sm:text-xs">{formatINR(product.mrp)}</span>
              <span className="price-off text-[10px] sm:text-xs">{discount}% off</span>
            </>
          )}
        </div>
        <span className="text-[11px] font-medium text-success sm:text-xs">Free delivery</span>

        {!outOfStock && (
          <div className="relative z-20 mt-2">
            {qty > 0 ? (
              <div onClick={stop} className={`flex h-8 w-full select-none items-center justify-between rounded bg-[#ff9f00] px-1.5 text-white sm:h-9 ${busy ? "opacity-75" : ""}`}>
                <button type="button" onClick={(e) => { stop(e); changeQty(qty - 1); }} disabled={busy} aria-label="Decrease quantity" className={stepBtn}>−</button>
                <span className="text-xs font-bold uppercase tracking-wide">{qty} in cart</span>
                <button type="button" onClick={(e) => { stop(e); changeQty(qty + 1); }} disabled={busy || (typeof stock === "number" && qty >= stock)} aria-label="Increase quantity" className={stepBtn}>+</button>
              </div>
            ) : (
              <button type="button" onClick={() => changeQty(1)} disabled={busy} className="btn btn-cart btn-sm h-8 w-full gap-1.5 sm:h-9">
                <IconCart size={14} />
                {busy ? "Adding..." : "Add to cart"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
