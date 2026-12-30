import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import type { CustomerIdentity } from "../customerAuth";
import { getCustomerFromRequest } from "../customerAuth";
import { sdk } from "./sdk";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  customer: CustomerIdentity | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;
  let customer: CustomerIdentity | null = null;

  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch (error) {
    // Authentication is optional for public procedures.
    user = null;
  }

  try {
    customer = await getCustomerFromRequest(opts.req);
  } catch {
    customer = null;
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
    customer,
  };
}
