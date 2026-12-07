/**
 * Provider-neutral payment provider interface.
 * Concrete adapters (Razorpay first, Stripe later) implement these methods
 * so registration, approval, reconciliation, and webhook workers stay provider-agnostic.
 */
export class PaymentProvider {
  constructor(name) {
    this.name = name;
  }

  getPublicConfig() {
    throw new Error(`${this.name}: getPublicConfig() must be implemented`);
  }

  isConfigured() {
    return false;
  }

  async createPayment(_input) {
    throw new Error(`${this.name}: createPayment() must be implemented`);
  }

  async verifyBrowserCallback(_input) {
    throw new Error(`${this.name}: verifyBrowserCallback() must be implemented`);
  }

  verifyWebhook(_rawBody, _headers) {
    throw new Error(`${this.name}: verifyWebhook() must be implemented`);
  }

  async fetchPayment(_providerPaymentId) {
    throw new Error(`${this.name}: fetchPayment() must be implemented`);
  }

  async fetchOrder(_providerOrderId) {
    throw new Error(`${this.name}: fetchOrder() must be implemented`);
  }

  async fetchOrderPayments(_providerOrderId) {
    throw new Error(`${this.name}: fetchOrderPayments() must be implemented`);
  }

  normalizeEvent(_verifiedWebhook) {
    throw new Error(`${this.name}: normalizeEvent() must be implemented`);
  }

  async refund(_input) {
    throw new Error(`${this.name}: refund() must be implemented`);
  }
}

export default PaymentProvider;
