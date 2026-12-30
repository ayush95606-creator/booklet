const MINIMUM_DELIVERY_RUPEES = 10;
const RUPEES_PER_KILOMETRE = 2;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_SIZE = 250;
const ROUTE_ERROR_MESSAGE = "We couldn't estimate a driving route for those PIN codes. Check both PIN codes and try again, or contact Booklet.";

type DeliveryQuote = {
  distanceKm: number;
  deliveryFee: number;
};

type CachedQuote = DeliveryQuote & { expiresAt: number };
const quoteCache = new Map<string, CachedQuote>();

export class DeliveryQuoteError extends Error {
  constructor() {
    super(ROUTE_ERROR_MESSAGE);
    this.name = "DeliveryQuoteError";
  }
}

export const deliveryRouteErrorMessage = ROUTE_ERROR_MESSAGE;

export function calculateDeliveryFee(distanceMeters: number) {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) {
    throw new RangeError("Distance must be a non-negative number of metres.");
  }
  const wholeKilometres = Math.ceil(distanceMeters / 1000);
  return Math.max(MINIMUM_DELIVERY_RUPEES, wholeKilometres * RUPEES_PER_KILOMETRE);
}

export async function getDrivingDistanceQuote(pickupPincode: string, deliveryPincode: string): Promise<DeliveryQuote> {
  if (!/^\d{6}$/.test(pickupPincode) || !/^\d{6}$/.test(deliveryPincode)) {
    throw new DeliveryQuoteError();
  }

  const cacheKey = `${pickupPincode}:${deliveryPincode}`;
  const cached = quoteCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    const { distanceKm, deliveryFee } = cached;
    return { distanceKm, deliveryFee };
  }
  if (cached) quoteCache.delete(cacheKey);

  const apiUrl = process.env.MANUS_API_URL?.replace(/\/+$/, "");
  const apiKey = process.env.MANUS_API_KEY;
  if (!apiUrl || !apiKey) {
    console.error("[Booklet delivery] Maps service configuration is unavailable.");
    throw new DeliveryQuoteError();
  }

  const params = new URLSearchParams({
    origin: `${pickupPincode}, India`,
    destination: `${deliveryPincode}, India`,
    mode: "driving",
    region: "IN",
    key: apiKey,
  });

  try {
    const response = await fetch(`${apiUrl}/v1/maps/proxy/maps/api/directions/json?${params}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`Maps proxy returned HTTP ${response.status}.`);

    const result = await response.json() as {
      status?: string;
      routes?: Array<{ legs?: Array<{ distance?: { value?: number } }> }>;
    };
    const distanceMeters = result.routes?.[0]?.legs?.[0]?.distance?.value;
    if (result.status !== "OK" || typeof distanceMeters !== "number" || !Number.isFinite(distanceMeters) || distanceMeters < 0) {
      throw new Error(`Maps route status: ${result.status ?? "missing"}.`);
    }

    const quote: DeliveryQuote = {
      distanceKm: Math.ceil(distanceMeters / 1000),
      deliveryFee: calculateDeliveryFee(distanceMeters),
    };
    if (quoteCache.size >= CACHE_MAX_SIZE) quoteCache.delete(quoteCache.keys().next().value!);
    quoteCache.set(cacheKey, { ...quote, expiresAt: Date.now() + CACHE_TTL_MS });
    return quote;
  } catch (error) {
    console.error("[Booklet delivery] Distance lookup failed.", error instanceof Error ? error.name : "unknown error");
    throw new DeliveryQuoteError();
  }
}
