import assert from "node:assert/strict";
import { test } from "node:test";
import {
  WHATSAPP_REGEX,
  formatWhatsApp,
  safeEmail,
  safeFacebookUrl,
  safeInstagramUrl,
  safeMailtoUrl,
  whatsappUrl,
} from "../lib/contact.ts";

test("whatsappUrl e WHATSAPP_REGEX aceitam apenas números válidos e rejeitam URLs maliciosas", () => {
  assert.equal(WHATSAPP_REGEX.test(""), true);
  assert.equal(WHATSAPP_REGEX.test("5515999999999"), true);
  assert.equal(whatsappUrl("5515999999999"), "https://wa.me/5515999999999");
  assert.equal(formatWhatsApp("5515999998888"), "+55 (15) 99999-8888");

  for (const invalid of ["", "05515999999999", "123", "javascript:alert(1)", "5515999999999/../../evil"]) {
    assert.equal(whatsappUrl(invalid), "");
  }
});

test("safeInstagramUrl e safeFacebookUrl bloqueiam protocolos inválidos, domínios falsos e userinfo", () => {
  assert.equal(
    safeInstagramUrl("https://www.instagram.com/sallstudio/"),
    "https://www.instagram.com/sallstudio/",
  );
  assert.equal(
    safeInstagramUrl("https://instagram.com/sallstudio"),
    "https://instagram.com/sallstudio",
  );
  assert.equal(
    safeFacebookUrl("https://m.facebook.com/sallstudio"),
    "https://m.facebook.com/sallstudio",
  );

  for (const badInstagram of [
    "",
    "http://instagram.com/sallstudio",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "https://instagram.com.evil.com/sallstudio",
    "https://instagram.com@evil.com/sallstudio",
    "https://user:pass@instagram.com/sallstudio",
    "https://instagram.com:8443/sallstudio",
    "https://facebook.com/sallstudio",
  ]) {
    assert.equal(safeInstagramUrl(badInstagram), "");
  }

  for (const badFacebook of [
    "",
    "http://www.facebook.com/sallstudio",
    "javascript:alert(1)",
    "https://facebook.com.evil.com/sallstudio",
    "https://user@facebook.com/sallstudio",
    "https://facebook.com:444/sallstudio",
    "https://instagram.com/sallstudio",
  ]) {
    assert.equal(safeFacebookUrl(badFacebook), "");
  }
});

test("safeEmail e safeMailtoUrl validam e-mails e impedem injeção de parâmetros", () => {
  assert.equal(safeEmail(" contato@sallstudio.com.br "), "contato@sallstudio.com.br");
  assert.equal(
    safeMailtoUrl("contato@sallstudio.com.br", "Envio de projeto"),
    "mailto:contato@sallstudio.com.br?subject=Envio%20de%20projeto",
  );
  assert.equal(
    safeMailtoUrl("a+b@example.com", "Teste"),
    "mailto:a%2Bb@example.com?subject=Teste",
  );

  for (const badEmail of [
    "",
    "sem-arroba",
    "contato@localhost",
    "contato@sallstudio.com?bcc=evil@example.com",
    "contato@sallstudio.com\r\nbcc:evil@example.com",
    "javascript:alert(1)@example.com",
    "a@-bad.com",
    "a@bad-.com",
  ]) {
    assert.equal(safeEmail(badEmail), "");
    assert.equal(safeMailtoUrl(badEmail, "Envio de projeto"), "");
  }
});
