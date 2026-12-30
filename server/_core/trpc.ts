import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { applyRateLimitHeaders, directPeerIdentity, serverRateLimiter } from "./rateLimit";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const rateLimitedPublicProcedure = (scope: string, limit: number, windowMs: number) =>
  publicProcedure.use(t.middleware(({ ctx, next }) => {
    const decision = serverRateLimiter.consume(scope, directPeerIdentity(ctx.req), limit, windowMs);
    applyRateLimitHeaders(ctx.res, decision, limit, windowMs);
    if (!decision.allowed) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many requests. Please wait a little and try again." });
    }
    return next();
  }));

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

const requireCustomer = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.customer) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Sign in with your verified mobile number or email address to continue." });
  }

  return next({
    ctx: {
      ...ctx,
      customer: ctx.customer,
    },
  });
});

export const customerProcedure = t.procedure.use(requireCustomer);

export const rateLimitedCustomerProcedure = (scope: string, limit: number, windowMs: number) =>
  customerProcedure.use(t.middleware(({ ctx, next }) => {
    const decision = serverRateLimiter.consume(scope, directPeerIdentity(ctx.req), limit, windowMs);
    applyRateLimitHeaders(ctx.res, decision, limit, windowMs);
    if (!decision.allowed) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many requests. Please wait a little and try again." });
    }
    return next();
  }));

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
