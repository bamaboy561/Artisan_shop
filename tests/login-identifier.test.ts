import assert from "node:assert/strict";
import test from "node:test";

import { parseLoginIdentifier } from "../features/auth/login-identifier";

test("email is recognised and lower-cased", () => {
  assert.deepEqual(parseLoginIdentifier("  Ivan@Mail.KG "), {
    kind: "email",
    email: "ivan@mail.kg",
  });
});

test("Kyrgyz numbers in any common form become 996XXXXXXXXX", () => {
  for (const raw of ["0700 123 456", "+996 (700) 12-34-56", "700123456", "996700123456"]) {
    assert.deepEqual(parseLoginIdentifier(raw), {
      kind: "phone",
      phone: "996700123456",
    });
  }
});

test("garbage is rejected", () => {
  for (const raw of ["", "ivan", "ivan@", "12345", "0700abc456"]) {
    assert.equal(parseLoginIdentifier(raw), null);
  }
});
