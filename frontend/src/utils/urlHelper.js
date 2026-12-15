export const getFileUrl = (path) => {
  if (!path) return '';
  if (path.startsWith('http')) return path;

  // Use Render backend URL or Vite proxy API URL base
  const BASE_URL = (import.meta.env.VITE_API_URL || 'https://tegronlearnify-2.onrender.com/api').replace(/\/api$/, '');

  if (path.startsWith('/')) {
    return `${BASE_URL}${path}`;
  }
  return `${BASE_URL}/${path}`;
};

// Cover images: ask Cloudinary for a resized, auto-compressed version
// (WebP/AVIF where supported) instead of the full-size original.
export const getImageUrl = (path, width = 600) => {
  const url = getFileUrl(path);
  if (!/res\.cloudinary\.com\/.+\/image\/upload\//.test(url) || /\/upload\/[^/]*(w_|q_|f_)/.test(url)) return url;
  return url.replace('/image/upload/', `/image/upload/f_auto,q_auto,c_limit,w_${width}/`);
};

// Hide the placeholder author ("-") used for books added without one
export const hasAuthor = (author) => Boolean(author && author.trim() && author.trim() !== '-');
