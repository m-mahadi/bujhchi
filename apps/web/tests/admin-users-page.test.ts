import { afterEach, describe, expect, it, vi } from "vitest";

const { notFoundMock } = vi.hoisted(() => ({
  notFoundMock: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("next/navigation", () => ({
  notFound: notFoundMock,
}));

import AdminUsersPage from "../src/app/admin/users/page";

describe("AdminUsersPage", () => {
  const originalAdminCreation = process.env.ADMIN_ALLOW_ADMIN_CREATION;

  afterEach(() => {
    if (originalAdminCreation === undefined) {
      delete process.env.ADMIN_ALLOW_ADMIN_CREATION;
    } else {
      process.env.ADMIN_ALLOW_ADMIN_CREATION = originalAdminCreation;
    }
  });

  it("404s when admin creation is disabled", () => {
    delete process.env.ADMIN_ALLOW_ADMIN_CREATION;
    notFoundMock.mockClear();

    expect(() => AdminUsersPage()).toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });
});
