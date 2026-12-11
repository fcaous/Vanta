import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCode, checkEmail, checkPassword, checkUsername, normalizeUsername, suggestUsername, USERNAME_RE } from "./validate";

test("usernames", () => {
  assert.equal(checkUsername("mira_v"), null);
  assert.equal(checkUsername("@Mira.V"), null);
  assert.equal(normalizeUsername(" @Mira.V "), "mira.v");
  assert.ok(checkUsername("ab"));
  assert.ok(checkUsername("a".repeat(21)));
  assert.ok(checkUsername("has space"));
  assert.ok(checkUsername("_lead"));
  assert.ok(checkUsername("trail."));
  assert.ok(checkUsername("Admin"));
  assert.ok(checkUsername("vanta"));
  assert.ok(checkUsername("émile"));
  // client rule and the regex the database/edge function use must agree
  for (const u of ["abc", "a_b", "a.b", "x".repeat(20), "9lives", "ab_", "_ab", "a b"]) {
    assert.equal(checkUsername(u) === null || checkUsername(u) === "That username isn't available.", USERNAME_RE.test(u), u);
  }
});

test("passwords", () => {
  assert.equal(checkPassword("correct horse battery"), null);
  assert.ok(checkPassword("short"));
  assert.ok(checkPassword("password123"));
  assert.ok(checkPassword("aaaaaaaaaa"));
  assert.ok(checkPassword("x".repeat(80)));
  assert.ok(checkPassword("miravale99", { username: "miravale99" }));
  assert.ok(checkPassword("miravale99", { email: "MiraVale99@x.com" }));
});

test("email and code", () => {
  assert.equal(checkEmail(" a@b.co "), null);
  assert.ok(checkEmail("nope"));
  assert.equal(checkCode("123 456"), null);
  assert.ok(checkCode("12345"));
  assert.ok(checkCode("12a456"));
});

test("suggestions are always valid", () => {
  for (const s of ["Eli Park", "eli.park@gmail.com", "😀", "ab", "Ünïcode Nämé", "___x___", "A".repeat(40)]) {
    assert.equal(checkUsername(suggestUsername(s)), null, s);
  }
});
