/**
 * Frontend Production Environment Variable Validation
 *
 * Validates that required environment variables (e.g. BACKEND_API_URL)
 * are present and properly formatted before building for production.
 */

function validateProductionEnv(env = process.env, options = {}) {
  const { throwError = false, exitOnError = true, silent = false } = options;
  const isProd = options.isProduction !== undefined ? options.isProduction : env.NODE_ENV === "production";
  const errors = [];

  if (isProd) {
    const backendApiUrl = env.BACKEND_API_URL || env.NEXT_PUBLIC_BACKEND_API_URL;
    if (!backendApiUrl || !backendApiUrl.trim()) {
      errors.push("BACKEND_API_URL is required in production builds but is missing or empty. Set BACKEND_API_URL (e.g., 'https://your-backend.onrender.com/api') in your deployment environment.");
    } else {
      try {
        const parsed = new URL(backendApiUrl.trim());
        if (!["http:", "https:"].includes(parsed.protocol)) {
          errors.push(`BACKEND_API_URL '${backendApiUrl}' must use http: or https: protocol.`);
        }
      } catch {
        errors.push(`BACKEND_API_URL '${backendApiUrl}' is not a valid absolute URL.`);
      }
    }

    const siteUrl = env.NEXT_PUBLIC_SITE_URL;
    if (siteUrl && siteUrl.trim()) {
      try {
        const parsed = new URL(siteUrl.trim());
        if (!["http:", "https:"].includes(parsed.protocol)) {
          errors.push(`NEXT_PUBLIC_SITE_URL '${siteUrl}' must use http: or https: protocol.`);
        }
      } catch {
        errors.push(`NEXT_PUBLIC_SITE_URL '${siteUrl}' is not a valid absolute URL.`);
      }
    }
  }

  if (errors.length > 0) {
    const diagnostic = [
      "============================================================",
      "FATAL: Frontend Production Build Environment Validation Failed!",
      "------------------------------------------------------------",
      ...errors.map((err) => `  ✖ ${err}`),
      "============================================================",
    ].join("\n");

    if (!silent) {
      console.error(diagnostic);
    }

    if (exitOnError) {
      process.exit(1);
    }

    if (throwError) {
      const err = new Error("Frontend production environment validation failed");
      err.errors = errors;
      throw err;
    }

    return { valid: false, errors };
  }

  return { valid: true, errors: [] };
}

module.exports = {
  validateProductionEnv,
};
