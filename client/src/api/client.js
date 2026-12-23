import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  withCredentials: true,
  timeout: 20000,
});

// Store JWT in memory instead of localStorage to reduce XSS exposure
let _accessToken = null;
export const setAccessToken = (token) => { _accessToken = token; };
export const clearAccessToken = () => { _accessToken = null; };

api.interceptors.request.use((config) => {
  if (_accessToken) config.headers.Authorization = `Bearer ${_accessToken}`;
  return config;
});

// Share a single refresh request if multiple calls fail with 401 together
let refreshing = null;
export const refreshSession = () => {
  if (!refreshing) {
    refreshing = api.post("/auth/refresh").finally(() => { refreshing = null; });
  }
  return refreshing;
};

const PUBLIC_AUTH_PATHS = [
  "/auth/refresh", "/auth/login", "/auth/register",
  "/auth/verify-otp", "/auth/resend-otp", "/auth/forgot-password", "/auth/reset-password",
];

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const config = error.config || {};
    const status = error.response?.status ?? null;
    const isPublicAuth = config.url && PUBLIC_AUTH_PATHS.some((path) => config.url.includes(path));

    // Try refreshing the access token once on 401
    if (status === 401 && !config._refreshAttempted && !isPublicAuth) {
      config._refreshAttempted = true;
      try {
        const res = await refreshSession();
        const newToken = res.data?.token;
        if (newToken) {
          _accessToken = newToken;
          config.headers.Authorization = `Bearer ${newToken}`;
          return api(config);
        }
      } catch {
        // Refresh failed; fall through to clear token
      }
      _accessToken = null;
    }

    if (status === 401 && !isPublicAuth) _accessToken = null;

    const message =
      error.response?.data?.message ||
      (status === 502 || status === 503 ? "Server is waking up, please try again." : error.message) ||
      "Something went wrong";

    const err = new Error(message);
    err.response = error.response;
    err.status = status;
    err.data = error.response?.data;
    return Promise.reject(err);
  }
);

export default api;
