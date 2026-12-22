export interface EmailSender {
  send(message: { providerId: number; leadId: string }): Promise<void>;
}

export function simulatedSender(shouldFail: boolean): EmailSender {
  return {
    async send() {
      if (shouldFail) throw new Error("Simulated email delivery failure");
    },
  };
}
