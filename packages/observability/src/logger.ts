import pino, { type Logger } from "pino";
import { getCorrelationContext } from "./correlation";

export function createLogger(service: string): Logger {
  return pino({
    name: service,
    level: process.env.NODE_ENV === "test" ? "silent" : "info",
    mixin() {
      const ctx = getCorrelationContext();
      return {
        service,
        correlationId: ctx?.correlationId,
        workspaceId: ctx?.workspaceId,
        actor: ctx?.actor,
      };
    },
  });
}

export const rootLogger = createLogger("brandtopost");
