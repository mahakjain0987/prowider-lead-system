import { z } from "zod";
import { isUniqueViolation, transaction } from "../core/db";
import { AppError } from "../core/http";
import { log } from "../core/log";
import { insertLead } from "../repositories/leads";
import { allocate } from "./allocation";
import { deliverNotifications } from "./notifications";

const text = (label: string, min: number, max: number) =>
  z.string().trim().min(min, `${label} must be at least ${min} characters`).max(max, `${label} is too long`);

export const leadSchema = z.strictObject({
  name: text("Name", 2, 80),
  // Accepts "+91 98765 43210" style input and stores the 10 digits, so duplicates cannot hide behind formatting.
  mobile: z.string().max(20)
    .transform((v) => v.replace(/[\s-]/g, "").replace(/^(\+91|0)(?=\d{10}$)/, ""))
    .pipe(z.string().regex(/^\d{10}$/, "Enter a 10-digit mobile number")),
  city: text("City", 2, 60),
  serviceId: z.number().int().min(1, "Select a service").max(3, "Select a service"),
  description: text("Description", 5, 1000),
});

/** Lead and allocation commit together; notifications go out only after the commit. */
export async function createLead(input: z.infer<typeof leadSchema>) {
  let outcome;
  try {
    outcome = await transaction(async (client) => {
      const leadId = await insertLead(client, input);
      return { leadId, ...(await allocate(client, leadId, input.serviceId)) };
    });
  } catch (error) {
    if (isUniqueViolation(error, "leads_mobile_service_unique")) {
      throw new AppError(409, "DUPLICATE_LEAD", "This mobile number has already submitted an enquiry for this service");
    }
    throw error;
  }
  // The lead is already saved: a delivery problem is recorded for retry, never surfaced as a failed submission.
  await deliverNotifications({ leadId: outcome.leadId }).catch((error) =>
    log("error", "notification delivery error", { leadId: outcome.leadId, error: String(error) }));
  return outcome;
}
