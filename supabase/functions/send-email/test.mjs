import { strict as assert } from "node:assert";
import { render, isKind } from "./templates.ts";
for (const k of ["signup", "recovery", "magiclink", "email", "invite", "email_change", "reauthentication"]) {
  assert.ok(isKind(k));
  const m = render(k, "482913");
  assert.match(m.html, /482 913/);
  assert.match(m.text, /482 913/);
  assert.ok(m.subject.length > 5);
}
assert.equal(isKind("nope"), false);
assert.ok(!render("signup", "<script>").html.includes("<script>"));
console.log("templates ok");
