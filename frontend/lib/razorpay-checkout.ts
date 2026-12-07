export interface RazorpayCheckoutHandlerPayload {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: { color?: string };
  handler: (response: RazorpayCheckoutHandlerPayload) => void;
  modal?: {
    ondismiss?: () => void;
    escape?: boolean;
    backdropclose?: boolean;
  };
}

let scriptPromise: Promise<boolean> | null = null;

export function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if ((window as any).Razorpay) return Promise.resolve(true);

  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean((window as any).Razorpay));
    script.onerror = () => {
      scriptPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return scriptPromise;
}

export async function openRazorpayCheckoutModal(
  options: RazorpayCheckoutOptions,
  onPaymentFailed?: (reason: string) => void,
): Promise<boolean> {
  const loaded = await loadRazorpayCheckoutScript();
  if (!loaded || typeof window === "undefined" || !(window as any).Razorpay) {
    return false;
  }

  const RazorpayCtor = (window as any).Razorpay;
  const rzp = new RazorpayCtor(options);

  if (typeof rzp.on === "function" && onPaymentFailed) {
    rzp.on("payment.failed", (resp: any) => {
      const desc =
        resp?.error?.description ||
        resp?.error?.reason ||
        "Payment failed at Razorpay checkout";
      onPaymentFailed(String(desc));
    });
  }

  rzp.open();
  return true;
}
