import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import api from "../api/client.js";
import ProductCard from "./productCard.jsx";
import { formatINR, formatDate } from "../utils/format.js";
import { useCart } from "../context/cart.jsx";
import { useAuth } from "../context/auth.jsx";
import { useToast } from "../context/toast.jsx";
import { onProductImageError, PRODUCT_IMAGE_PLACEHOLDER } from "../utils/productImage.js";

const COLOR_NAMES = ["Graphite", "Silver", "Rose Gold", "Midnight Blue"];

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const { cart, addToCart, updateCartItem, removeFromCart, addToWishlist, removeFromWishlist, inWishlist } = useCart();

  const [product, setProduct] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [updatingQty, setUpdatingQty] = useState(false);
  const [selectedImage, setSelectedImage] = useState("");
  const [qty, setQty] = useState(1);
  const [swatchIdx, setSwatchIdx] = useState(0);
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: "" });
  const [submitting, setSubmitting] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [eligibility, setEligibility] = useState({ eligible: false, checked: false, reason: "" });

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .get(`/products/${id}`)
      .then((res) => {
        if (!active) return;
        const prod = res.data?.product || res.data;
        setProduct(prod);
        setSelectedImage(prod?.images?.[0] || prod?.image || "");
        setReviews(res.data?.reviews || []);
        if (prod?.category) {
          api
            .get("/products", { params: { category: prod.category, limit: 5 } })
            .then((r) => active && setRelated((r.data?.products || []).filter((p) => p._id !== prod._id).slice(0, 4)))
            .catch(() => {});
        }
      })
      .catch((err) => active && toast.error(err.message || "Failed to load product"))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    if (!user || !id) {
      setEligibility({ eligible: false, checked: true, reason: "Please sign in to write a review." });
      return;
    }
    api
      .get(`/products/${id}/review-eligibility`)
      .then((res) => {
        const d = res.data || {};
        setEligibility({ eligible: Boolean(d.eligible), checked: true, reason: d.reason || "", existingReview: d.existingReview || null });
        if (d.existingReview) setReviewForm({ rating: d.existingReview.rating || 5, comment: d.existingReview.comment || "" });
      })
      .catch(() =>
        setEligibility({ eligible: false, checked: true, reason: "Only customers who have received delivery of this product can rate or review." })
      );
  }, [id, user]);

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-7xl items-center justify-center px-4 py-16">
        <div className="spinner" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="card mx-auto my-16 max-w-md p-8 text-center">
        <h2 className="text-xl font-bold text-slate-900">Product Not Found</h2>
        <p className="mt-2 text-sm text-slate-500">The product you are looking for does not exist.</p>
        <Link to="/products" className="btn mt-4">Browse Products</Link>
      </div>
    );
  }

  const price = product.price ?? 0;
  const mrp = product.mrp > price ? product.mrp : Math.round(price * 1.35);
  const discount = mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;
  const maxStock = product.countInStock ?? 99;
  const inStock = (product.countInStock ?? 0) > 0;
  const isWished = inWishlist(product._id);
  const cartItem = (cart?.items || []).find((i) => String(i.product?._id || i.product?.id || i.product) === String(product._id));
  const inCart = Boolean(cartItem);
  const cartQty = cartItem?.quantity || 0;

  const images = [...(product.images || []), product.image].filter((img, i, arr) => img && arr.indexOf(img) === i);
  const baseColor = product.attributes?.Color || "Standard";
  const colorNames = [baseColor, ...COLOR_NAMES];
  const swatches = (images.length ? images : [PRODUCT_IMAGE_PLACEHOLDER]).map((image, i) => ({
    name: colorNames[i % colorNames.length],
    image,
  }));
  const activeColor = swatches[swatchIdx]?.name || baseColor;
  const mainImg = selectedImage || images[0] || PRODUCT_IMAGE_PLACEHOLDER;
  const secondImg = images[1] || images[0] || PRODUCT_IMAGE_PLACEHOLDER;
  const hasBrandPrefix = product.brand && product.name?.toLowerCase().startsWith(product.brand.toLowerCase());
  const actionTitle = `${product.brand && !hasBrandPrefix ? `${product.brand} ` : ""}${product.name} (${activeColor})`;
  const specs = product.specs && typeof product.specs === "object" ? Object.entries(product.specs) : [];

  const changeQty = async (delta) => {
    if (!inCart) {
      setQty((q) => Math.max(1, Math.min(maxStock, q + delta)));
      return;
    }
    if (!user) return navigate("/login");
    if (updatingQty) return;
    if (delta > 0 && cartQty >= maxStock) return toast.error(`Only ${maxStock} items available in stock`);
    setUpdatingQty(true);
    try {
      if (cartQty + delta > 0) await updateCartItem(product._id, cartQty + delta);
      else {
        await removeFromCart(product._id);
        toast.success("Removed from cart");
        setQty(1);
      }
    } catch (err) {
      toast.error(err.message || "Could not update quantity");
    } finally {
      setUpdatingQty(false);
    }
  };

  const onAddToCart = async () => {
    if (!user) return navigate("/login");
    if (inCart) return navigate("/cart");
    setAdding(true);
    try {
      await addToCart(product._id, qty);
      toast.success("Added to cart!");
    } catch (err) {
      toast.error(err.message || "Could not add to cart");
    } finally {
      setAdding(false);
    }
  };

  const onBuyNow = async () => {
    if (!user) return navigate("/login");
    try {
      if (!inCart) await addToCart(product._id, qty);
      navigate("/checkout");
    } catch (err) {
      toast.error(err.message || "Failed to initiate checkout");
    }
  };

  const onToggleWish = async () => {
    if (!user) return navigate("/login");
    try {
      if (isWished) {
        await removeFromWishlist(product._id);
        toast.success("Removed from wishlist");
      } else {
        await addToWishlist(product._id);
        toast.success("Saved to wishlist");
      }
    } catch (err) {
      toast.error(err.message || "Wishlist error");
    }
  };

  const onShare = () => {
    if (navigator.share) return navigator.share({ title: product.name, url: window.location.href }).catch(() => {});
    navigator.clipboard.writeText(window.location.href);
    toast.success("Product link copied to clipboard!");
  };

  const onSubmitReview = async (e) => {
    e.preventDefault();
    if (!user) return navigate("/login");
    if (!eligibility.eligible) return toast.error(eligibility.reason || "Only delivered buyers can review.");
    setSubmitting(true);
    try {
      const res = await api.post(`/products/${product._id}/reviews`, reviewForm);
      const rev = res.data?.review || res.data;
      setReviews((prev) => [rev, ...prev.filter((r) => String(r._id) !== String(rev._id) && String(r.user) !== String(user._id))]);
      setShowReviewForm(false);
      toast.success(res.data?.message || "Review submitted successfully!");
    } catch (err) {
      toast.error(err.message || "Could not submit review");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-paper py-3">
      <div className="mx-auto max-w-[1360px] px-3 sm:px-4 lg:px-6">
        <div className="panel p-3 sm:p-4">
          <nav className="mb-2.5 flex flex-wrap items-center gap-1 text-xs text-ink-400">
            <Link to="/" className="hover:text-accent-500">Home</Link>
            <span>/</span>
            <Link to={`/products?category=${encodeURIComponent(product.category || "")}`} className="hover:text-accent-500">
              {product.category || "Products"}
            </Link>
            {product.brand && (
              <>
                <span>/</span>
                <Link to={`/products?brand=${encodeURIComponent(product.brand)}`} className="hover:text-accent-500">{product.brand}</Link>
              </>
            )}
            <span>/</span>
            <span className="max-w-md truncate font-medium text-ink-900">{product.name} ({activeColor})</span>
          </nav>

          <div className="grid items-stretch gap-4 lg:grid-cols-12 xl:gap-6">
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:col-span-7">
              {[mainImg, secondImg].map((src, i) => (
                <div key={i} className="relative flex h-[250px] items-center justify-center overflow-hidden rounded-lg bg-[#f0f2f5] p-3 sm:h-[290px] lg:h-[320px]">
                  <img src={src} alt={product.name} onError={onProductImageError} className="max-h-full max-w-full object-contain mix-blend-multiply" />
                  {i === 1 && (
                    <div className="absolute right-2.5 top-2.5 z-10 flex flex-col gap-1.5">
                      <button type="button" onClick={onToggleWish} title={isWished ? "Remove from wishlist" : "Add to wishlist"} className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white">
                        <svg className={`h-3.5 w-3.5 ${isWished ? "fill-[#ff4343] text-[#ff4343]" : "fill-none stroke-slate-700"}`} viewBox="0 0 24 24" strokeWidth="2">
                          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                        </svg>
                      </button>
                      <button type="button" onClick={onShare} title="Share product link" className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700">
                        <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                        </svg>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-col justify-between gap-2.5 lg:col-span-5">
              <div className="panel flex items-center justify-between p-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 text-xs font-extrabold uppercase tracking-wider text-slate-900 sm:text-sm">{product.brand || "NexaMart"}</span>
                  <span className="text-slate-300">|</span>
                  <div className="truncate text-xs">
                    <span className="block truncate font-semibold text-slate-900">{product.name}</span>
                    <span className="block text-2xs text-slate-500">Starting From {formatINR(price)}</span>
                  </div>
                </div>
                <img src={mainImg} alt="" onError={onProductImageError} className="ml-2 h-8 w-8 shrink-0 object-contain" />
              </div>

              <div>
                <h1 className="line-clamp-2 text-base font-bold leading-snug text-slate-900">{product.name}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {product.rating > 0 && <span className="rating-pill">{Number(product.rating).toFixed(1)} ★</span>}
                  <span className="text-xs text-slate-500">{reviews.length > 0 ? `(${reviews.length} Ratings & Reviews)` : "No reviews yet"}</span>
                  <span className={`badge ${inStock ? "badge-success" : "badge-danger"}`}>{inStock ? "In Stock" : "Out of Stock"}</span>
                </div>
                <div className="price-row mt-2">
                  <span className="text-2xl font-bold text-slate-900">{formatINR(price)}</span>
                  {mrp > price && (
                    <>
                      <span className="price-mrp">{formatINR(mrp)}</span>
                      <span className="price-off">{discount}% off</span>
                    </>
                  )}
                </div>
              </div>

              <div>
                <p className="mb-1 text-xs text-slate-600">Selected Color: <strong className="text-slate-900">{activeColor}</strong></p>
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                  {swatches.map((s, idx) => (
                    <button
                      key={idx}
                      type="button"
                      title={s.name}
                      onClick={() => { setSwatchIdx(idx); if (s.image) setSelectedImage(s.image); }}
                      className={`flex h-[54px] w-[44px] shrink-0 items-center justify-center rounded border bg-white p-1 ${
                        swatchIdx === idx ? "border-2 border-ink-900" : "border-slate-200 hover:border-slate-400"
                      }`}
                    >
                      <img src={s.image || PRODUCT_IMAGE_PLACEHOLDER} alt={s.name} onError={onProductImageError} className="h-full w-full object-contain mix-blend-multiply" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="panel p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="truncate text-xs font-bold text-slate-900">{actionTitle}</h3>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-2xs font-medium text-slate-500">Qty:</span>
                    <div className="flex items-center rounded border border-slate-300 bg-white">
                      <button type="button" disabled={updatingQty || (inCart ? cartQty <= 0 : qty <= 1)} onClick={() => changeQty(-1)} className="px-2 py-0.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40" title="Decrease quantity">−</button>
                      <span className="min-w-[20px] border-x border-slate-200 px-2 py-0.5 text-center text-xs font-bold text-slate-900">{inCart ? (updatingQty ? "..." : cartQty) : qty}</span>
                      <button type="button" disabled={updatingQty || (inCart ? cartQty >= maxStock : qty >= maxStock)} onClick={() => changeQty(1)} className="px-2 py-0.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40" title="Increase quantity">+</button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button type="button" onClick={onAddToCart} disabled={!inStock || adding} title={inCart ? "Go to Cart" : "Add to Cart"} className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                    </svg>
                    {inCart && <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">{cartQty}</span>}
                  </button>
                  <button type="button" onClick={inCart ? () => navigate("/cart") : onAddToCart} disabled={!inStock || adding} className="flex h-11 flex-1 flex-col justify-center rounded border border-slate-300 bg-white px-3 text-left hover:bg-slate-50 disabled:opacity-50">
                    <span className="text-xs font-bold leading-tight text-slate-900">{inCart ? "Go to Cart" : "Add to Cart"}</span>
                    <span className="text-2xs text-slate-500">{inCart ? `${cartQty} in cart` : `${maxStock} available`}</span>
                  </button>
                  <button type="button" onClick={onBuyNow} disabled={!inStock} className="flex h-11 flex-1 shrink-0 flex-col items-center justify-center rounded bg-[#ffc200] px-3 text-slate-900 hover:bg-[#f5b800] disabled:opacity-50">
                    <span className="text-xs font-bold leading-tight">Buy now</span>
                    <span className="text-2xs font-bold">at {formatINR(price)}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <section className="mt-6 space-y-4 border-t border-slate-200 pt-5">
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-900 sm:text-sm">Product Description</h3>
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">{product.description || "No description provided for this product."}</p>
            </div>
            {specs.length > 0 && (
              <div>
                <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-900 sm:text-sm">Specifications</h3>
                <div className="divide-y divide-slate-100 overflow-hidden rounded border border-slate-200">
                  {specs.map(([k, v]) => (
                    <div key={k} className="grid grid-cols-12 text-xs">
                      <div className="col-span-4 bg-slate-50 p-2.5 font-medium text-slate-500 sm:col-span-3">{k}</div>
                      <div className="col-span-8 p-2.5 font-medium text-slate-800 sm:col-span-9">{String(v)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="mt-6 space-y-3.5 border-t border-slate-200 pt-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 sm:text-sm">Customer Reviews ({reviews.length})</h3>
              {user && eligibility.eligible && (
                <button type="button" onClick={() => setShowReviewForm((s) => !s)} className="btn btn-sm">
                  {showReviewForm ? "Cancel" : eligibility.existingReview ? "Edit Review" : "Rate Product"}
                </button>
              )}
            </div>

            {!eligibility.eligible && eligibility.checked && (
              <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                {user ? (
                  <>Only verified customers whose orders have been <strong>Delivered</strong> can rate and review this product.</>
                ) : (
                  <>Please <Link to="/login" className="font-semibold text-accent-600 hover:underline">sign in</Link> with an account whose orders have been Delivered to rate and review this product.</>
                )}
              </div>
            )}

            {showReviewForm && user && eligibility.eligible && (
              <form onSubmit={onSubmitReview} className="flex max-w-xl flex-col gap-2.5 rounded border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">{eligibility.existingReview ? "Edit Your Review" : "Write a Review"}</h4>
                  <span className="badge badge-success">✓ Verified Delivery</span>
                </div>
                <select value={reviewForm.rating} onChange={(e) => setReviewForm({ ...reviewForm, rating: Number(e.target.value) })} className="select w-48">
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>{n} ★</option>
                  ))}
                </select>
                <textarea rows={3} required value={reviewForm.comment} onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })} placeholder="Share your honest feedback about this product..." className="textarea" />
                <button type="submit" disabled={submitting} className="btn btn-buy btn-sm self-start">
                  {submitting ? "Submitting..." : "Submit Review"}
                </button>
              </form>
            )}

            {reviews.length === 0 ? (
              <p className="py-3 text-xs text-slate-400">No reviews yet for this product.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {reviews.map((r, i) => (
                  <div key={r._id || i} className="flex flex-col gap-1 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rating-pill">{r.rating || 5} ★</span>
                      <span className="text-xs font-bold text-slate-800">{r.name || "Certified Buyer"}</span>
                      <span className="text-2xs font-semibold text-success">✓ Certified Buyer</span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600">{r.comment}</p>
                    <span className="text-2xs text-slate-400">Reviewed on {formatDate(r.createdAt || new Date())}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {related.length > 0 && (
          <div className="panel mt-4 p-3 sm:p-4">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-900 sm:text-sm">Similar Products</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {related.map((p) => <ProductCard key={p._id} product={p} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
