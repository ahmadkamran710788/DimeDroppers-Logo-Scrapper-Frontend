import axios, { AxiosRequestConfig, AxiosResponse } from "axios";
import toast from "react-hot-toast";
import { config } from "@/config";

const BASE_URL = config.apiUrl;

const apiCache = new Map<string, ApiResponse<unknown>>();

interface ApiCallParams {
  endpoint: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Body for POST/PUT/PATCH, query params for GET. Pass a FormData to upload a file. */
  data?: Record<string, unknown> | FormData;
  headers?: Record<string, string>;
  showSuccessToast?: boolean;
  successMessage?: string;
  /**
   * Bypass the in-memory GET cache (both read and write). Required for polling:
   * the job status changes server-side between identical requests, so a cached
   * value would pin the UI on "running" forever.
   */
  skipCache?: boolean;
  /**
   * Suppress the automatic error toast and let the caller decide what to say.
   * Required for polling: the same failure recurs on every tick, so the default
   * toast-per-error turns one dead job into a toast every few seconds.
   */
  silent?: boolean;
}

interface ApiResponse<T = unknown> {
  success: boolean;
  data: T | null;
  status: number | null;
  message: string;
}

const getCookie = (name: string) => {
  if (typeof document === "undefined") return null;
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(";").shift();
  return null;
};

export default async function apiCall<T = unknown>({
  endpoint,
  method,
  data,
  headers,
  showSuccessToast = false,
  successMessage,
  skipCache = false,
  silent = false,
}: ApiCallParams): Promise<ApiResponse<T>> {
  const isFormData = typeof FormData !== "undefined" && data instanceof FormData;
  const cacheKey = `${method}:${endpoint}:${isFormData ? "form" : JSON.stringify(data || {})}`;

  if (method === "GET" && !skipCache && apiCache.has(cacheKey)) {
    return apiCache.get(cacheKey) as ApiResponse<T>;
  }

  try {
    const token = getCookie("authtoken");

    const axiosConfig: AxiosRequestConfig = {
      url: `${BASE_URL}${endpoint}`,
      method,
      headers: {
        // Omit Content-Type for FormData: the browser must set it itself so the
        // multipart boundary is included. Setting it by hand corrupts the upload.
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    };

    if (data && ["POST", "PUT", "PATCH"].includes(method)) {
      axiosConfig.data = data;
    }

    if (data && method === "GET" && !isFormData) {
      axiosConfig.params = data;
    }

    const response: AxiosResponse<T> = await axios(axiosConfig);

    if (showSuccessToast) {
      toast.success(successMessage || "Request successful");
    }

    const result = {
      success: true,
      data: response.data,
      status: response.status,
      message: successMessage || "Request successful",
    };

    if (method === "GET" && !skipCache) {
      apiCache.set(cacheKey, result);
    } else if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      // A mutation invalidates everything we might have cached.
      apiCache.clear();
    }

    return result;
  } catch (error: unknown) {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      // FastAPI puts HTTPException messages in `detail`.
      const backendMessage =
        typeof error.response?.data?.detail === "string" ? error.response.data.detail : "";

      let errorMessage: string;

      switch (status) {
        case 400:
          errorMessage = backendMessage || "Invalid request. Please check your input.";
          break;
        case 401:
          errorMessage = "Session expired. Please login again.";
          break;
        case 403:
          errorMessage = "You don't have permission to perform this action.";
          break;
        case 404:
          errorMessage = backendMessage || "The requested resource was not found.";
          break;
        case 409:
          errorMessage = backendMessage || "This resource is not ready yet.";
          break;
        case 413:
          errorMessage = backendMessage || "That file is too large.";
          break;
        case 422:
          errorMessage = backendMessage || "We couldn't read that file. Check the columns and try again.";
          break;
        case 429:
          errorMessage = backendMessage || "A job is already running. Please try again shortly.";
          break;
        case 500:
          errorMessage = "Something went wrong. Please try again later.";
          break;
        case 502:
        case 503:
        case 504:
          errorMessage = "Server is currently unavailable. Please try again later.";
          break;
        default:
          errorMessage = "Something went wrong. Please try again.";
      }

      if (!silent) toast.error(errorMessage);

      return {
        success: false,
        data: error.response?.data || null,
        status: status || null,
        message: errorMessage,
      };
    }

    if (error instanceof Error && error.message === "Network Error") {
      if (!silent) toast.error("Please check your network and try again.");
      return {
        success: false,
        data: null,
        status: null,
        message: "Please check your network and try again.",
      };
    }

    if (!silent) toast.error("An unexpected error occurred. Please try again.");
    return {
      success: false,
      data: null,
      status: null,
      message: "An unexpected error occurred. Please try again.",
    };
  }
}
