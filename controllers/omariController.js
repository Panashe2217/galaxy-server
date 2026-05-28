/**
 * omariController.js
 * Proxies calls to the O'mari Merchant REST API (v1.3.0).
 * Handles: auth → request (OTP submit) → query → void
 *
 * The O'mari API requires the "reference" field to be a valid UUID.
 * The frontend generates crypto.randomUUID() for each transaction and
 * passes it here — we forward it as-is.
 */

const OMARI_API_URL =
  process.env.OMARI_API_URL ||
  'https://omari.v.co.zw/uat/vsuite/omari/api/merchant/api/payment';

const OMARI_KEY = process.env.OMARI_KEY || '';

const TIMEOUT_MS = 25_000; // 25 seconds

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Fetch with a hard timeout so the server never hangs waiting for Omari. */
const fetchWithTimeout = (url, options) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  return fetch(url, { ...options, signal: controller.signal }).finally(() =>
    clearTimeout(timer)
  );
};

const omariHeaders = () => ({
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${OMARI_KEY}`,
  'X-Merchant-Key': OMARI_KEY,   // kept as fallback — some API versions use this
});

const sendError = (res, status, message, extra = {}) =>
  res.status(status).json({ error: true, message, ...extra });

// ─── Route handlers ──────────────────────────────────────────────────────────

/**
 * POST /api/omari/auth
 * Body: { msisdn, reference (UUID), amount, currency?, channel? }
 */
exports.auth = async (req, res) => {
  if (!OMARI_KEY) {
    return sendError(res, 500, 'OMARI_KEY is not configured on the server.');
  }

  const { msisdn, reference, amount, currency = 'USD', channel = 'WEB' } = req.body;

  if (!msisdn || !reference || amount == null) {
    return sendError(res, 400, 'auth requires: msisdn, reference, amount');
  }

  console.log(`[omari] auth → msisdn=${msisdn} ref=${reference} amount=${amount}`);

  try {
    const upstream = await fetchWithTimeout(`${OMARI_API_URL}/auth`, {
      method: 'POST',
      headers: omariHeaders(),
      body: JSON.stringify({ msisdn, reference, amount, currency, channel }),
    });

    const data = await upstream.json().catch(() => ({
      error: true,
      message: 'Non-JSON response from O\'mari',
    }));

    console.log(`[omari] auth ← status=${upstream.status} body=${JSON.stringify(data)}`);

    // 401 = bad/expired merchant key
    if (upstream.status === 401) {
      return sendError(res, 401, "O'mari API rejected the merchant key. Please contact support.");
    }

    // responseCode 091 = Omari's own internal timeout (wallet network unreachable)
    if (data?.responseCode === '091' || data?.message === 'Timeout') {
      return sendError(
        res,
        504,
        "O'mari could not reach the mobile wallet network. Please check the number is correct and try again.",
        { responseCode: '091' }
      );
    }

    return res.status(upstream.ok ? 200 : upstream.status).json(data);
  } catch (err) {
    if (err.name === 'AbortError') {
      console.error('[omari] auth timed out after 25 s');
      return sendError(res, 504, "O'mari did not respond in time. Please try again.");
    }
    console.error('[omari] auth error:', err);
    return sendError(res, 502, "Failed to reach O'mari API. Please try again.");
  }
};

/**
 * POST /api/omari/request
 * Body: { msisdn, reference (UUID), otp }
 */
exports.request = async (req, res) => {
  if (!OMARI_KEY) {
    return sendError(res, 500, 'OMARI_KEY is not configured on the server.');
  }

  const { msisdn, reference, otp } = req.body;

  if (!msisdn || !reference || !otp) {
    return sendError(res, 400, 'request requires: msisdn, reference, otp');
  }

  console.log(`[omari] request → msisdn=${msisdn} ref=${reference}`);

  try {
    const upstream = await fetchWithTimeout(`${OMARI_API_URL}/request`, {
      method: 'POST',
      headers: omariHeaders(),
      body: JSON.stringify({ msisdn, reference, otp }),
    });

    const data = await upstream.json().catch(() => ({
      error: true,
      message: 'Non-JSON response from O\'mari',
    }));

    console.log(`[omari] request ← status=${upstream.status} body=${JSON.stringify(data)}`);
    if (upstream.status === 401) {
      return sendError(res, 401, "O'mari API rejected the merchant key. Please contact support.");
    }
    return res.status(upstream.ok ? 200 : upstream.status).json(data);
  } catch (err) {
    if (err.name === 'AbortError') {
      console.error('[omari] request timed out after 25 s');
      return sendError(res, 504, "O'mari did not respond in time. Please try again.");
    }
    console.error('[omari] request error:', err);
    return sendError(res, 502, "Failed to reach O'mari API. Please try again.");
  }
};

/**
 * POST /api/omari/query
 * Body: { reference (UUID) }
 */
exports.query = async (req, res) => {
  if (!OMARI_KEY) {
    return sendError(res, 500, 'OMARI_KEY is not configured on the server.');
  }

  const { reference } = req.body;

  if (!reference) {
    return sendError(res, 400, 'query requires: reference');
  }

  console.log(`[omari] query → ref=${reference}`);

  try {
    const upstream = await fetchWithTimeout(
      `${OMARI_API_URL}/query/${encodeURIComponent(reference)}`,
      { method: 'GET', headers: omariHeaders() }
    );

    const data = await upstream.json().catch(() => ({
      error: true,
      message: 'Non-JSON response from O\'mari',
    }));

    console.log(`[omari] query ← status=${upstream.status} body=${JSON.stringify(data)}`);
    if (upstream.status === 401) {
      return sendError(res, 401, "O'mari API rejected the merchant key. Please contact support.");
    }
    return res.status(upstream.ok ? 200 : upstream.status).json(data);
  } catch (err) {
    if (err.name === 'AbortError') {
      console.error('[omari] query timed out after 25 s');
      return sendError(res, 504, "O'mari did not respond in time. Please try again.");
    }
    console.error('[omari] query error:', err);
    return sendError(res, 502, "Failed to reach O'mari API. Please try again.");
  }
};

/**
 * POST /api/omari/void
 * Body: { reference (UUID) }
 */
exports.void = async (req, res) => {
  if (!OMARI_KEY) {
    return sendError(res, 500, 'OMARI_KEY is not configured on the server.');
  }

  const { reference } = req.body;

  if (!reference) {
    return sendError(res, 400, 'void requires: reference');
  }

  console.log(`[omari] void → ref=${reference}`);

  try {
    const upstream = await fetchWithTimeout(`${OMARI_API_URL}/void`, {
      method: 'POST',
      headers: omariHeaders(),
      body: JSON.stringify({ reference }),
    });

    const data = await upstream.json().catch(() => ({
      error: true,
      message: 'Non-JSON response from O\'mari',
    }));

    console.log(`[omari] void ← ${JSON.stringify(data)}`);
    return res.status(upstream.ok ? 200 : upstream.status).json(data);
  } catch (err) {
    if (err.name === 'AbortError') {
      console.error('[omari] void timed out after 25 s');
      return sendError(res, 504, "O'mari did not respond in time. Please try again.");
    }
    console.error('[omari] void error:', err);
    return sendError(res, 502, "Failed to reach O'mari API. Please try again.");
  }
};
