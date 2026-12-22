import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import api from "../../api/client.js";
import Loader from "../loader.jsx";
import { useToast } from "../../context/toast.jsx";

const BLANK = { name: "", brand: "", category: "", description: "", price: "", mrp: "", countInStock: "", isFeatured: false, status: "active" };
const DEFAULT_BENEFITS = ["Free delivery in 3–5 business days", "1 year manufacturer warranty", "7-day easy returns", "100% secure payment"];
const toRows = (obj) => {
  const entries = Object.entries(obj || {}).map(([key, value]) => ({ key, value }));
  return entries.length ? entries : [{ key: "", value: "" }];
};
const toObj = (rows) => Object.fromEntries(rows.filter((r) => r.key.trim()).map((r) => [r.key.trim(), r.value]));

export default function ProductForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();

  const [form, setForm] = useState(BLANK);
  const [sku, setSku] = useState("");
  const [specs, setSpecs] = useState([{ key: "", value: "" }]);
  const [attrs, setAttrs] = useState([{ key: "", value: "" }]);
  const [benefits, setBenefits] = useState(DEFAULT_BENEFITS);
  const [catAttrs, setCatAttrs] = useState([]);
  const [files, setFiles] = useState([]);
  const [existingImages, setExistingImages] = useState([]);
  const [removeImages, setRemoveImages] = useState([]);
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!form.category) return;
    api.get("/products/category-attributes", { params: { category: form.category } }).then((res) => setCatAttrs(res.data.attributes || []));
  }, [form.category]);

  useEffect(() => {
    if (!editing) return;
    api
      .get(`/products/${id}`)
      .then(({ data: { product: p } }) => {
        setForm({
          name: p.name,
          brand: p.brand || "",
          category: p.category,
          description: p.description || "",
          price: p.price,
          mrp: p.mrp || "",
          countInStock: p.countInStock,
          isFeatured: p.isFeatured,
          status: p.status || "active",
        });
        setSku(p.sku || "");
        setSpecs(toRows(p.specs));
        setAttrs(toRows(p.attributes));
        setBenefits(p.benefits || []);
        setExistingImages(
          (p.images || []).map((url) => ({
            url,
            id: String(url).match(/\/image\/([a-f0-9]{24})(?:$|\?)/i)?.[1] || url,
          }))
        );
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [id, editing, toast]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setRow = (setter, i, field, val) => setter((rows) => rows.map((r, idx) => (idx === i ? { ...r, [field]: val } : r)));
  const toggleRemove = (imgId) => setRemoveImages((l) => (l.includes(imgId) ? l.filter((x) => x !== imgId) : [...l, imgId]));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      fd.append("specs", JSON.stringify(toObj(specs)));
      fd.append("attributes", JSON.stringify(toObj(attrs)));
      fd.append("benefits", JSON.stringify(benefits.map((b) => b.trim()).filter(Boolean)));
      files.forEach((f) => fd.append("images", f));
      if (removeImages.length) fd.append("removeImages", JSON.stringify(removeImages));
      if (editing) await api.put(`/products/${id}`, fd);
      else await api.post("/products", fd);
      toast.success(editing ? "Product updated" : "Product created");
      navigate("/admin/products");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loader />;

  return (
    <div className="mx-auto max-w-3xl">
      <span className="eyebrow">{editing ? "Edit" : "Create"}</span>
      <h2 className="mb-5 text-2xl font-bold text-ink-900">{editing ? "Edit Product" : "New Product"}</h2>

      <form className="card space-y-5 p-5 sm:p-6" onSubmit={submit}>
        {editing && sku && <div><label className="label">SKU</label><input className="input" value={sku} readOnly disabled /></div>}
        <div><label className="label">Name</label><input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} required /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">Brand</label><input className="input" value={form.brand} onChange={(e) => set("brand", e.target.value)} /></div>
          <div><label className="label">Category</label><input className="input" value={form.category} placeholder="e.g. Smartphones" onChange={(e) => set("category", e.target.value)} required /></div>
        </div>
        <div><label className="label">Description</label><textarea className="textarea" value={form.description} onChange={(e) => set("description", e.target.value)} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">Price (₹)</label><input className="input" type="number" value={form.price} onChange={(e) => set("price", e.target.value)} required /></div>
          <div><label className="label">MRP (₹)</label><input className="input" type="number" value={form.mrp} onChange={(e) => set("mrp", e.target.value)} /></div>
          <div><label className="label">Stock</label><input className="input" type="number" value={form.countInStock} onChange={(e) => set("countInStock", e.target.value)} required /></div>
          <div>
            <label className="label">Status</label>
            <select className="select" value={form.status} onChange={(e) => set("status", e.target.value)}>
              <option value="active">Active</option>
              <option value="draft">Draft</option>
              <option value="out_of_stock">Out of stock</option>
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-ink-900">
          <input type="checkbox" checked={form.isFeatured} onChange={(e) => set("isFeatured", e.target.checked)} />
          Featured on homepage
        </label>

        {catAttrs.length > 0 && (
          <div className="border-t border-ink-100 pt-5">
            <h3 className="mb-1 text-2xs font-bold uppercase tracking-wider text-ink-400">Category attributes</h3>
            <p className="text-sm text-ink-500">Suggested: {catAttrs.join(", ")}</p>
          </div>
        )}

        {[
          ["Product attributes", attrs, setAttrs, "+ Add attribute"],
          ["Specifications", specs, setSpecs, "+ Add spec"],
        ].map(([title, rows, setter, btnLabel]) => (
          <div key={title} className="border-t border-ink-100 pt-5">
            <h3 className="mb-3 text-2xs font-bold uppercase tracking-wider text-ink-400">{title}</h3>
            <div className="space-y-2.5">
              {rows.map((row, i) => (
                <div className="flex items-center gap-2" key={i}>
                  <input className="input" placeholder="Key" value={row.key} onChange={(e) => setRow(setter, i, "key", e.target.value)} />
                  <input className="input" placeholder="Value" value={row.value} onChange={(e) => setRow(setter, i, "value", e.target.value)} />
                  <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={() => setter((r) => r.filter((_, idx) => idx !== i))}>✕</button>
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-outline btn-sm mt-3" onClick={() => setter((r) => [...r, { key: "", value: "" }])}>{btnLabel}</button>
          </div>
        ))}

        <div className="border-t border-ink-100 pt-5">
          <h3 className="mb-2 text-2xs font-bold uppercase tracking-wider text-ink-400">Benefits / assurances</h3>
          <div className="space-y-2.5">
            {benefits.map((row, i) => (
              <div className="flex items-center gap-2" key={i}>
                <input className="input" placeholder="e.g. Free delivery in 3–5 business days" value={row} onChange={(e) => setBenefits((r) => r.map((x, idx) => (idx === i ? e.target.value : x)))} />
                <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={() => setBenefits((r) => r.filter((_, idx) => idx !== i))}>✕</button>
              </div>
            ))}
          </div>
          <button type="button" className="btn btn-outline btn-sm mt-3" onClick={() => setBenefits((r) => [...r, ""])}>+ Add benefit</button>
        </div>

        {editing && existingImages.length > 0 && (
          <div className="border-t border-ink-100 pt-5">
            <h3 className="mb-3 text-2xs font-bold uppercase tracking-wider text-ink-400">Current images</h3>
            <div className="flex flex-wrap gap-3">
              {existingImages.map((img) => {
                const removed = removeImages.includes(img.id);
                return (
                  <div key={img.id} className={`relative h-28 w-28 overflow-hidden rounded border bg-white ${removed ? "border-danger opacity-40" : "border-ink-200"}`}>
                    <img src={img.url} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} className="h-full w-full object-contain p-1" />
                    <button type="button" className="btn btn-danger btn-sm absolute right-1 top-1 !px-2 !py-1" onClick={() => toggleRemove(img.id)}>{removed ? "↺" : "✕"}</button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="border-t border-ink-100 pt-5">
          <label className="label">{editing ? "Add more images" : "Product images"}</label>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => setFiles(Array.from(e.target.files))}
            className="block w-full text-sm text-ink-600 file:mr-3 file:rounded file:border-0 file:bg-accent-500 file:px-4 file:py-2 file:text-xs file:font-semibold file:uppercase file:text-white hover:file:bg-accent-600"
          />
          {files.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-3">
              {files.map((file, i) => (
                <div key={`${file.name}-${i}`} className="w-28">
                  <div className="h-28 w-28 overflow-hidden rounded border border-ink-200 bg-white">
                    <img src={URL.createObjectURL(file)} alt="" className="h-full w-full object-contain p-1" />
                  </div>
                  <p className="mt-1 truncate text-2xs text-ink-500" title={file.name}>{file.name}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-ink-100 pt-5">
          <button className="btn" disabled={saving}>{saving ? "Saving..." : editing ? "Update product" : "Create product"}</button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate("/admin/products")}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
