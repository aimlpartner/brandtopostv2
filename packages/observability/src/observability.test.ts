import { beforeEach, describe, expect, it } from "vitest";
import {
  captureClassifiedError,
  clearCapturedIncidents,
  getCapturedIncidents,
  getCorrelationContext,
  getCorrelationId,
  withCorrelationContext,
} from "./index";

describe("@brandtopost/observability", () => {
  beforeEach(() => {
    clearCapturedIncidents();
  });

  it("propagates correlationId and workspaceId across async boundaries", async () => {
    const observed = await withCorrelationContext(
      {
        correlationId: "corr_test_123",
        workspaceId: "ws_abc",
        actor: "user:u1",
      },
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return {
          id: getCorrelationId(),
          ctx: getCorrelationContext(),
        };
      }
    );

    expect(observed.id).toBe("corr_test_123");
    expect(observed.ctx?.workspaceId).toBe("ws_abc");
    expect(observed.ctx?.actor).toBe("user:u1");
  });

  it("records classified errors with active correlationId", () => {
    withCorrelationContext(
      { correlationId: "corr_err_99", workspaceId: "ws_99" },
      () => {
        captureClassifiedError({
          error: new Error("Upstream rate limit"),
          category: "QUOTA",
        });
      }
    );

    const incidents = getCapturedIncidents();
    expect(incidents).toHaveLength(1);
    expect(incidents[0]?.correlationId).toBe("corr_err_99");
    expect(incidents[0]?.category).toBe("QUOTA");
  });
});
