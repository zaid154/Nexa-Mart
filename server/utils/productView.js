const resolveImageUrl = (req, product, image) => {
  if (image.url) return image.url;
  if (image._id && product._id) {
    return `${req.protocol}://${req.get("host")}/api/products/${product._id}/image/${image._id}`;
  }
  return null;
};

export const buildImageUrls = (req, product) => {
  const urls = [];
  for (const image of product.images || []) {
    const url = resolveImageUrl(req, product, image);
    if (url) urls.push(url);
  }
  return urls;
};

const buildMediaList = (req, product) => {
  const media = [];
  for (const image of product.images || []) {
    const url = resolveImageUrl(req, product, image);
    if (!url) continue;

    media.push({
      _id: image._id ? String(image._id) : null,
      url,
      width: image.width || null,
      height: image.height || null,
      srcset: image.srcset || null,
      srcsetAvif: image.srcsetAvif || null,
    });
  }
  return media;
};

const mapToObject = (mapValue) => {
  if (!mapValue) return {};
  if (mapValue instanceof Map) return Object.fromEntries(mapValue);
  return typeof mapValue === "object" ? mapValue : {};
};

export const productToView = (req, product) => {
  if (!product) return null;
  const plainProduct = product.toObject ? product.toObject() : product;
  const { images, specs, attributes, variants, ...rest } = plainProduct;

  return {
    ...rest,
    images: buildImageUrls(req, product),
    media: buildMediaList(req, product),
    specs: mapToObject(specs),
    attributes: mapToObject(attributes),
    variants: [],
  };
};
