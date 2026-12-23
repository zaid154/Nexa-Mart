import { v2 as cloudinary } from "cloudinary";

let isConfigured = false;

export const isCloudinaryEnabled = () =>
  Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );

const configureCloudinary = () => {
  if (isConfigured) return;
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  isConfigured = true;
};

// Streams a Multer memory buffer directly to Cloudinary (no temp disk file needed).
export const uploadImageBuffer = (
  buffer,
  folder = `${process.env.CLOUDINARY_FOLDER || "Nexa Mart"}/products`
) => {
  if (!isCloudinaryEnabled()) return Promise.resolve(null);
  configureCloudinary();

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      { folder, resource_type: "image" },
      (err, result) => (err ? reject(err) : resolve(result))
    );
    uploadStream.end(buffer);
  });
};
