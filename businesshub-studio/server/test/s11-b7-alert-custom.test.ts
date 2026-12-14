import { expect, it, vi } from "vitest";
import type { Repository } from "../src/db/repository.js";
import { dispatchCustomSpendAlerts, type SpendAlertSinks } from "../src/modules/ai/acceptance.js";

it("deduplicates independent wrappers per repository while retrying failed channels", async () => {
  const actor = { tenantId: "tenant", userId: "owner" };
  let threshold = 80;
  const makeRepo = () => ({ customAi: async () => ({ rows: [
    { local_day: "2026-01-01", threshold, total_usd_micros: 8 },
  ] }) }) as unknown as Repository;
  const repo = makeRepo();
  const otherRepo = makeRepo();
  const inApp = vi.fn<SpendAlertSinks["modal"]>(async () => {});
  const modal = vi.fn<SpendAlertSinks["modal"]>(async () => {});
  const wrappers = (): SpendAlertSinks => ({
    "in-app": async (route, display) => inApp(route, display),
    modal: async (route, display) => modal(route, display),
  });
  const dispatch = (target: Repository) => dispatchCustomSpendAlerts(target, actor, wrappers());

  await Promise.all([dispatch(repo), dispatch(repo), dispatch(repo)]);
  await dispatch(repo);
  expect.soft(inApp).toHaveBeenCalledTimes(1);
  expect.soft(modal).toHaveBeenCalledTimes(1);
  expect.soft(inApp).toHaveBeenCalledWith({ ...actor, localDay: "2026-01-01", threshold: 80, channel: "in-app" },
    { totalSpendUsd: 0.000008 });
  await dispatch(otherRepo);
  expect.soft(inApp).toHaveBeenCalledTimes(2);
  expect.soft(modal).toHaveBeenCalledTimes(2);

  threshold = 100;
  inApp.mockClear();
  modal.mockClear();
  modal.mockRejectedValueOnce(new Error("channel offline"));
  await expect(dispatch(repo)).rejects.toThrow("channel offline");
  await dispatch(repo);
  await dispatch(repo);
  expect.soft(inApp).toHaveBeenCalledTimes(1);
  expect.soft(modal).toHaveBeenCalledTimes(2);
});
