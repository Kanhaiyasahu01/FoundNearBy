import { randomBytes } from "node:crypto";
import {
  decryptSecret,
  encryptSecret,
  parseSecretKey,
} from "@/lib/secret-box";

const key = randomBytes(32);

describe("secret box", () => {
  it("round-trips a secret", () => {
    const sealed = encryptSecret("1//refresh-token", key);
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("refresh-token");
    expect(decryptSecret(sealed, key)).toBe("1//refresh-token");
  });

  it("uses a fresh IV so equal inputs encrypt differently", () => {
    expect(encryptSecret("same", key)).not.toBe(encryptSecret("same", key));
  });

  it("rejects tampering, a wrong key and malformed input without throwing", () => {
    const sealed = encryptSecret("secret", key);
    const [version, iv, tag, data] = sealed.split(".");
    const flipped = `${version}.${iv}.${tag}.${data.slice(0, -2)}AA`;

    expect(decryptSecret(flipped, key)).toBeNull();
    expect(decryptSecret(sealed, randomBytes(32))).toBeNull();
    expect(decryptSecret("garbage", key)).toBeNull();
    expect(decryptSecret(`${sealed}.extra`, key)).toBeNull();
    expect(decryptSecret("v2.a.b.c", key)).toBeNull();
  });

  it("accepts only a 32-byte base64 key", () => {
    expect(parseSecretKey(randomBytes(32).toString("base64"))).toHaveLength(32);
    expect(parseSecretKey(randomBytes(16).toString("base64"))).toBeNull();
    expect(parseSecretKey("")).toBeNull();
    expect(parseSecretKey(undefined)).toBeNull();
  });
});
