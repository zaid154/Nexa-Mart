import { v2 as cloudinary } from "cloudinary";

let configured = false;

export const isCloudinaryEnabled = () =>
  Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );

const getCloudinary = () => {
  if (!isCloudinaryEnabled()) return null;
  if (!configured) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
    configured = true;
  }
  return cloudinary;
};

export const uploadImageBuffer = async (
  buffer,
  folder = `${process.env.CLOUDINARY_FOLDER || "Nexa Mart"}/products`
) => {
  const cld = getCloudinary();
  if (!cld) return null;
  return new Promise((resolve, reject) => {
    const stream = cld.uploader.upload_stream(
      { folder, resource_type: "image" },
      (err, result) => (err ? reject(err) : resolve(result))
    );
    stream.end(buffer);
  });
};
