import { isCloudinaryEnabled, uploadImageBuffer } from "../config/cloudinary.js";

export const processUploadedFiles = async (files = []) => {
  const images = [];
  const useCloudinary = isCloudinaryEnabled();

  for (const file of files) {
    if (useCloudinary) {
      const result = await uploadImageBuffer(file.buffer);
      images.push({ url: result.secure_url, publicId: result.public_id });
    } else {
      if (file.buffer.length > 2 * 1024 * 1024) {
        throw new Error("Image exceeds 2MB limit for database storage. Configure Cloudinary for larger uploads.");
      }
      images.push({ data: file.buffer, contentType: file.mimetype });
    }
  }

  return images;
};
