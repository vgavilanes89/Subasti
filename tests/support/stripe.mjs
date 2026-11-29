// Stands in for the Stripe library: records what the app asks for.
export const calls = [];
let counter = 0;

export default class Stripe {
  constructor() {
    this.paymentIntents = {
      create: async (params) => {
        counter += 1;
        const intent = { id: `pi_test_${counter}`, client_secret: `pi_test_${counter}_secret` };
        calls.push({ type: 'paymentIntent', params, intent });
        return intent;
      },
    };
    this.refunds = {
      create: async (params) => {
        calls.push({ type: 'refund', params });
        return { id: 're_test' };
      },
    };
    this.webhooks = {
      // The signature "valid" stands for a genuine message from Stripe.
      constructEvent: (raw, signature) => {
        if (signature !== 'valid') throw new Error('bad signature');
        return JSON.parse(raw.toString());
      },
    };
  }
}
